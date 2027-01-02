import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createStudioApp, normalizeVercelRequest } from '../src/server/app.ts';
import { ensureSourceAssets, getDataDirs } from '../src/server/assets.ts';
import type { ComfyClient } from '../src/server/comfy-client.ts';
import { safeDecodePathname } from '../src/server/local-entry.ts';
import { StudioOrchestrator } from '../src/server/orchestrator.ts';
import type { Job } from '../src/shared/types.ts';

async function withTempDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'straw-review-fix-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const mockComfy = {
  baseUrl: 'http://mock-comfy',
  checkHealth: async () => ({ online: true, url: 'http://mock-comfy', version: '0.50.0', device: 'cpu' }),
} as unknown as ComfyClient;

test('Review Fix #1, #2, #3, #4, #8: run-queue returns started[], kind updates & invalidates approval, failed status unified, 404 on missing job, empty export returns 400', async () => {
  await withTempDir(async (dir) => {
    let failNext = false;
    const dirs = getDataDirs(dir);
    const orch = new StudioOrchestrator({
      comfy: mockComfy,
      dataDir: dir,
      executor: async ({ job, onProgress }) => {
        onProgress?.({ progress: 25, nodeLabel: '合成中' });
        if (failNext) {
          throw new Error('模拟 ComfyUI 执行失败');
        }
        const src = await ensureSourceAssets(dir);
        const outPath = path.join(dirs.artifactsDir, `job-${job.id}-mock.png`);
        await writeFile(outPath, await readFile(src.defaultPaintingPath));
        return {
          promptId: `mock-${job.id}`,
          workflowName: 'mock-workflow',
          graph: { '1': { class_type: 'SaveImage', inputs: {} } },
          nodeLabels: { '1': 'Mock' },
          trace: [{ nodeId: '1', classType: 'SaveImage', label: 'Mock', durationMs: 12 }],
          elapsedMs: 12,
          artifact: {
            type: 'image',
            filename: path.basename(outPath),
            url: `/artifacts/${path.basename(outPath)}`,
            path: outPath,
            width: 625,
            height: 625,
          },
          coreRoi: { left: 0, top: 0, width: 625, height: 625 },
        };
      },
    });
    await orch.init();
    const app = createStudioApp({ mode: 'local', orchestrator: orch, comfy: mockComfy, dataDir: dir });

    // Missing job -> 404 (Important #8)
    const missingRes = await app.request('http://local/api/jobs/99999/approve', { method: 'POST' });
    assert.equal(missingRes.status, 404);

    // POST /api/jobs/run-queue must include started: number[] (Critical #1)
    const rqRes = await app.request('http://local/api/jobs/run-queue', { method: 'POST' });
    assert.equal(rqRes.status, 200);
    const rqBody = (await rqRes.json()) as { started?: number[]; state?: { autoSchedule: boolean } };
    assert.ok(Array.isArray(rqBody.started), 'run-queue must return started array');
    assert.ok(rqBody.started!.length > 0);
    await orch.waitForIdle();

    // Update kind on approved job invalidates approval & clears artifact (Important #3)
    const appRes = await app.request('http://local/api/jobs/1001/approve', { method: 'POST' });
    assert.equal(appRes.status, 200);
    const kindPatch = await app.request('http://local/api/jobs/1001', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 2 }),
    });
    assert.equal(kindPatch.status, 200);
    const kindBody = (await kindPatch.json()) as { job: Job };
    assert.equal(kindBody.job.kind, 2);
    assert.equal(kindBody.job.lane, 3);
    assert.equal(kindBody.job.artifact, null);

    // Failed job sets unified status === 'failed' & runNow starts immediately (Critical #4 & Important #2)
    failNext = true;
    const createdFail = await app.request('http://local/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '失败测试任务', kind: 0, runNow: true }),
    });
    assert.equal(createdFail.status, 201);
    const { job: createdJob } = (await createdFail.json()) as { job: Job };
    await orch.waitForIdle();
    const afterFail = orch.getJob(createdJob.id)!;
    assert.equal(afterFail.status, 'failed');
    assert.match(afterFail.error || '', /模拟 ComfyUI 执行失败/);
    failNext = false;

    // Reject with reason appends cleanly (Important #1)
    const rejRes = await app.request('http://local/api/jobs/1002/reject', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: '请微调画框暖色', rerun: false }),
    });
    assert.equal(rejRes.status, 200);
    const { job: rejJob } = (await rejRes.json()) as { job: Job };
    assert.match(rejJob.note, /\[审核意见\] 请微调画框暖色/);

    // Approve one job, then delete its artifact file from disk -> GET /api/export must return 400 (Important #8)
    await app.request('http://local/api/jobs/1003/approve', { method: 'POST' });
    for (const j of orch.state.jobs) {
      if (j.lane === 4 && j.artifact?.path) {
        await unlink(j.artifact.path).catch(() => {});
      }
    }
    const emptyExportRes = await app.request('http://local/api/export');
    assert.equal(emptyExportRes.status, 400);

    await orch.setAutoSchedule(false);
    await orch.waitForIdle();
  });
});

test('Review Fix #5: cancelJob during in-flight executor prevents stale completion from moving job to lane 3', async () => {
  await withTempDir(async (dir) => {
    let releaseExec!: () => void;
    const execGate = new Promise<void>((r) => {
      releaseExec = r;
    });
    let startedExec!: () => void;
    const startedPromise = new Promise<void>((r) => {
      startedExec = r;
    });
    const dirs = getDataDirs(dir);

    const orch = new StudioOrchestrator({
      comfy: mockComfy,
      dataDir: dir,
      executor: async ({ job }) => {
        startedExec();
        await execGate;
        const src = await ensureSourceAssets(dir);
        const outPath = path.join(dirs.artifactsDir, `job-${job.id}-late.png`);
        await writeFile(outPath, await readFile(src.defaultPaintingPath));
        return {
          promptId: 'late',
          workflowName: 'mock',
          graph: { '1': { class_type: 'SaveImage', inputs: {} } },
          nodeLabels: { '1': 'Mock' },
          trace: [],
          elapsedMs: 10,
          artifact: {
            type: 'image',
            filename: path.basename(outPath),
            url: `/artifacts/${path.basename(outPath)}`,
            path: outPath,
            width: 625,
            height: 625,
          },
          coreRoi: { left: 0, top: 0, width: 625, height: 625 },
        };
      },
    });
    await orch.init();
    const job = await orch.createJob({
      title: '取消竞态测试',
      kind: 0,
      room: 0,
      size: 50,
      duration: 15,
      callout: '麦秆为羽',
      frameStyle: 'walnut',
      preset: 'studio',
      dependsOn: [],
      runNow: true,
    });
    await startedPromise;
    await orch.cancelJob(job.id);
    releaseExec();
    await orch.waitForIdle();

    const finalJob = orch.getJob(job.id)!;
    assert.equal(finalJob.lane, 0, 'cancelled job must remain in lane 0 even if executor resolves later');
    assert.equal(finalJob.status, 'cancelled');
  });
});

test('Review Fix #6, #7, #9: safeDecodePathname handles malformed URI, normalizeVercelRequest preserves extra query params, corrupt referenceDataUrl returns Chinese 400', async () => {
  // Important #6
  assert.equal(safeDecodePathname('/%E0%A4%A'), null);
  assert.equal(safeDecodePathname('/assets/%E9%B9%A4.png'), '/assets/鹤.png');

  // Important #9
  const req = new Request('https://www.hailin.store/api/index?__path=jobs/1001/workflow&foo=1&bar=2', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hello: 'world' }),
  });
  const normalized = normalizeVercelRequest(req);
  const parsedUrl = new URL(normalized.url);
  assert.equal(parsedUrl.pathname, '/api/jobs/1001/workflow');
  assert.equal(parsedUrl.searchParams.get('foo'), '1');
  assert.equal(parsedUrl.searchParams.get('bar'), '2');
  assert.equal(parsedUrl.searchParams.get('__path'), null);
  assert.deepEqual(await normalized.json(), { hello: 'world' });

  // Important #7
  const cloudApp = createStudioApp({ mode: 'cloud' });
  const badRefRes = await cloudApp.request('https://www.hailin.store/api/render', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      job: { id: 1005, title: '画芯质检', kind: 4 },
      referenceDataUrl: 'data:image/png;base64,bm90LWEtdmFsaWQtcG5n',
    }),
  });
  assert.equal(badRefRes.status, 400);
  const errBody = (await badRefRes.json()) as { error: string };
  assert.match(errBody.error, /参考图片格式无效/);
});
