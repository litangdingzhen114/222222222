import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GET as vercelGET, POST as vercelPOST } from '../api/index.ts';
import { createStudioApp } from '../src/server/app.ts';
import { ensureSourceAssets } from '../src/server/assets.ts';
import { ComfyClient } from '../src/server/comfy-client.ts';
import { StudioOrchestrator } from '../src/server/orchestrator.ts';
import type { ExecuteWorkflowOptions, WorkflowExecutionResult } from '../src/server/workflows.ts';

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'straw-api-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('Hono local app enforces multi-dep preservation, DAG cycle rejection (400), approval invalidation, and artwork validation', async () => {
  await withTempDir(async (dir) => {
    const sources = await ensureSourceAssets(dir);
    const fakeComfy = {
      baseUrl: 'http://mock-comfy',
      async checkHealth() {
        return { online: true, url: 'http://mock-comfy', version: '0.50.0-mock', device: 'cpu' };
      },
    } as unknown as ComfyClient;

    const mockExecutor = async ({ job, onProgress }: ExecuteWorkflowOptions): Promise<WorkflowExecutionResult> => {
      onProgress?.({ progress: 50, nodeLabel: 'MockNode' });
      return {
        workflowName: 'mock-wf',
        promptId: `mock-${job.id}`,
        graph: { '1': { class_type: 'SaveImage', inputs: {} } },
        nodeLabels: { '1': 'Mock Save' },
        trace: [{ nodeId: '1', classType: 'SaveImage', label: 'Mock Save', durationMs: 5 }],
        elapsedMs: 12,
        artifact: {
          type: 'image',
          filename: 'painting-default.png',
          path: sources.defaultPaintingPath,
          url: '/api/artwork/current',
          width: 625,
          height: 625,
        },
        coreRoi: null,
      };
    };

    const orchestrator = new StudioOrchestrator({ comfy: fakeComfy, dataDir: dir, executor: mockExecutor });
    await orchestrator.init();
    const app = createStudioApp({ mode: 'local', orchestrator, comfy: fakeComfy, dataDir: dir });

    // Create 2 upstream tasks and 1 downstream task with 2 dependencies
    const r1 = await app.request('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '前置主图A', kind: 0 }),
    });
    assert.equal(r1.status, 201);
    const { job: up1 } = (await r1.json()) as { job: { id: number } };

    const r2 = await app.request('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '前置场景B', kind: 1, room: 1, dependsOn: [up1.id] }),
    });
    assert.equal(r2.status, 201);
    const { job: up2 } = (await r2.json()) as { job: { id: number } };

    const r3 = await app.request('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '多依赖视频C', kind: 3, dependsOn: [up1.id, up2.id] }),
    });
    assert.equal(r3.status, 201);
    const { job: down } = (await r3.json()) as { job: { id: number; dependsOn: number[]; blockedBy: number[] } };
    assert.deepEqual(down.dependsOn, [up1.id, up2.id]);
    assert.deepEqual(down.blockedBy, [up1.id, up2.id]);

    // Cycle rejection: making up1 depend on down must fail with 400
    const cycRes = await app.request(`/api/jobs/${up1.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dependsOn: [down.id] }),
    });
    assert.equal(cycRes.status, 400);

    // Run up1 -> transitions 0 -> 1 -> 2 -> 3
    const runRes = await app.request(`/api/jobs/${up1.id}/run`, { method: 'POST' });
    assert.equal(runRes.status, 202);
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && orchestrator.getJob(up1.id)?.lane !== 3) {
      await new Promise((r) => setTimeout(r, 30));
    }
    assert.equal(orchestrator.getJob(up1.id)?.lane, 3);

    // Approve up1 -> lane 4; editing note reverts to lane 3
    const appRes = await app.request(`/api/jobs/${up1.id}/approve`, { method: 'POST' });
    assert.equal(appRes.status, 200);
    assert.equal(((await appRes.json()) as { job: { lane: number } }).job.lane, 4);

    const editRes = await app.request(`/api/jobs/${up1.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: '修改要求后需重审' }),
    });
    assert.equal(editRes.status, 200);
    assert.equal(((await editRes.json()) as { job: { lane: number } }).job.lane, 3);

    // Corrupt artwork upload returns 400
    const badArt = await app.request('/api/artwork', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ filename: 'bad.png', dataUrl: 'data:image/png;base64,bm90YW5pbWFnZQ==' }),
    });
    assert.equal(badArt.status, 400);
  });
});

test('Vercel api/index.ts normalizes ?__path= rewrite and serves state, cloud render, and UTF-8 ZIP export', async () => {
  const stRes = await vercelGET(new Request('https://www.hailin.store/api/index?__path=state'));
  assert.equal(stRes.status, 200);
  const st = (await stRes.json()) as { mode: string; jobs: Array<{ id: number; lastRun?: { graph?: unknown } }> };
  assert.equal(st.mode, 'vercel-cloud');
  assert.equal(st.jobs.length, 10);
  assert.ok(st.jobs[0]?.lastRun?.graph, 'pre-rendered sample #1001 should include graph for React Flow canvas');

  const renRes = await vercelPOST(
    new Request('https://www.hailin.store/api/index?__path=render', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ job: { id: 3001, title: '书房实测', kind: 1, room: 1, size: 46, frameStyle: 'gold' } }),
    }),
  );
  assert.equal(renRes.status, 200);
  const rendered = (await renRes.json()) as { artifact: { url: string }; qa: { fidelityScore: number } };
  assert.ok(rendered.artifact.url.startsWith('data:image/'));
  assert.ok(rendered.qa.fidelityScore >= 94);

  const zipRes = await vercelPOST(
    new Request('https://www.hailin.store/api/index?__path=export', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        project: '鹤舞朝阳',
        items: [
          { id: 1001, title: '方形商品主图', filename: '1001_方形商品主图.jpg', url: '/assets/samples/sample-1001.jpg' },
          { id: 3001, title: '书房实测', filename: '3001_书房实测.jpg', url: rendered.artifact.url },
        ],
      }),
    }),
  );
  assert.equal(zipRes.status, 200);
  assert.equal(zipRes.headers.get('content-type'), 'application/zip');
  const bytes = Buffer.from(await zipRes.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  assert.ok(bytes.length > 150000);
});

test('Live local ComfyUI v0.50.0 executes all 5 workflows via TypeScript orchestrator', async (t) => {
  const comfy = new ComfyClient();
  const health = await comfy.checkHealth(2000);
  if (!health.online) {
    t.skip(`Local ComfyUI offline at ${comfy.baseUrl}`);
    return;
  }
  await withTempDir(async (dir) => {
    const orch = new StudioOrchestrator({ comfy, dataDir: dir });
    await orch.init();
    const waitReady = async (id: number, timeout = 90000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const j = orch.getJob(id)!;
        if (j.status === 'error' || j.status === 'failed') throw new Error(`Job #${id} failed: ${j.error}`);
        if (j.lane === 3) return j;
        await new Promise((r) => setTimeout(r, 150));
      }
      throw new Error(`Job #${id} timed out`);
    };

    for (const id of [1001, 1002, 1003, 1004, 1005]) {
      await orch.enqueueJob(id);
      const done = await waitReady(id);
      assert.ok(done.artifact?.path);
      if (id === 1002) {
        assert.ok(done.coreRoi?.width);
        assert.deepEqual(orch.getPublicJob(done).coreRoi, done.coreRoi);
      }
      assert.ok((await stat(done.artifact.path)).size > 10000);
      assert.ok((done.qa?.fidelityScore ?? 0) >= 94);
      if (id === 1004) assert.equal(done.artifact.type, 'video');
    }

    const before = orch.getJob(1002)!.artifact!.url;
    await orch.updateJob(1002,{size:42});
    await orch.enqueueJob(1002);
    const rerun = await waitReady(1002);
    assert.notEqual(rerun.artifact?.url,before);
    await orch.waitForIdle();
    const restored=new StudioOrchestrator({comfy,dataDir:dir});
    await restored.init();
    assert.deepEqual(restored.getJob(1002)?.previousProof, {url:before,runCount:1});
  });
});
