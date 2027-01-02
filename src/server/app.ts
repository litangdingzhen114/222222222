import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import {
  artworkUploadSchema,
  createJobSchema,
  exportRequestSchema,
  orchestratorModeSchema,
  rejectJobSchema,
  renderRequestSchema,
  updateJobSchema,
} from '../shared/schemas.js';
import type { ComfyHealth, JobKind, RoomIndex } from '../shared/types.js';
import {
  ensureSourceAssets,
  fileExists,
  getActivePaintingPath,
  resolveSampleFile,
} from './assets.js';
import { getCloudInitialState, renderJobInCloud } from './cloud-engine.js';
import { ComfyClient } from './comfy-client.js';
import { StudioHttpError, type StudioOrchestrator } from './orchestrator.js';
import { buildZipBuffer } from './zip.js';

export interface StudioAppOptions {
  mode: 'local' | 'cloud';
  orchestrator?: StudioOrchestrator;
  comfy?: ComfyClient;
  dataDir?: string;
  startLocalComfy?: () => Promise<ComfyHealth>;
}

/**
 * Normalizes Vercel rewrite requests `/api/index?__path=foo/bar&x=1` back to `/api/foo/bar?x=1`
 * so the exact same Hono route table serves both local Node and Vercel Serverless.
 */
export function normalizeVercelRequest(request: Request): Request {
  const url = new URL(request.url);
  const rewritePath = url.searchParams.get('__path');
  if (!rewritePath) return request;
  url.searchParams.delete('__path');
  url.pathname = '/api/' + rewritePath.replace(/^\/+/, '');
  return new Request(url.toString(), request);
}

async function parseJson<T>(c: { req: { json: () => Promise<unknown> } }, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } }): Promise<T> {
  let raw: unknown = {};
  try {
    raw = await c.req.json();
  } catch {
    throw new Error('JSON 请求体格式错误');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || '请求参数校验失败');
  }
  return parsed.data;
}

export function createStudioApp({
  mode,
  orchestrator,
  comfy = new ComfyClient(),
  dataDir = mode === 'cloud' ? path.join(os.tmpdir(), 'straw-studio-cloud') : undefined,
  startLocalComfy,
}: StudioAppOptions): Hono {
  const app = new Hono();

  const getHealth = async (): Promise<ComfyHealth> => {
    if (mode === 'local') {
      return comfy.checkHealth(2000);
    }
    if (process.env.COMFY_URL) {
      const h = await new ComfyClient({ baseUrl: process.env.COMFY_URL }).checkHealth(2200);
      return { ...h, cloudEngine: true };
    }
    return {
      online: false,
      cloudEngine: true,
      url: 'Vercel Cloud Serverless (可配置 COMFY_URL 接入远程 ComfyUI)',
      version: 'Cloud 1.0',
      device: 'Vercel Node.js Fluid Compute + Sharp',
    };
  };

  app.onError((err, c) => {
    console.error('[straw-studio api error]', err);
    const status = err instanceof StudioHttpError ? err.status : 400;
    return c.json({ error: err?.message || '服务处理失败' }, status);
  });

  app.get('/api/state', async (c) => {
    const health = await getHealth();
    if (mode === 'local' && orchestrator) {
      return c.json(orchestrator.getPublicState(health));
    }
    return c.json(getCloudInitialState(health));
  });

  app.get('/api/comfy/status', async (c) => {
    return c.json(await getHealth());
  });

  app.post('/api/comfy/start', async (c) => {
    if (mode !== 'local' || !startLocalComfy) {
      return c.json({ error: '云端模式无需启动本地 ComfyUI，可配置 COMFY_URL 环境变量接入远程实例' }, 400);
    }
    const health = await startLocalComfy();
    return c.json(health, health.online ? 200 : 503);
  });

  app.get('/api/artwork/current', async () => {
    const artPath =
      mode === 'local' && orchestrator
        ? await getActivePaintingPath(orchestrator.state.artwork, orchestrator.dirs.dataDir)
        : (await ensureSourceAssets(dataDir)).defaultPaintingPath;
    const buf = await readFile(artPath);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'content-type': 'image/png',
        'cache-control': mode === 'local' ? 'no-store' : 'public, max-age=3600',
      },
    });
  });

  app.post('/api/render', async (c) => {
    const body = await parseJson(c, renderRequestSchema);
    const result = await renderJobInCloud({
      job: {
        id: body.job.id,
        title: body.job.title,
        kind: body.job.kind as JobKind,
        room: body.job.room as RoomIndex,
        size: body.job.size,
        duration: body.job.duration,
        callout: body.job.callout,
        frameStyle: body.job.frameStyle,
        preset: body.job.preset,
        note: body.job.note,
      },
      artworkDataUrl: body.artworkDataUrl ?? null,
      artworkTitle: body.artworkTitle,
      referenceDataUrl: body.referenceDataUrl ?? null,
      referenceCoreRoi: body.referenceCoreRoi ?? null,
      referenceTitle: body.referenceTitle,
      dataDir,
    });
    return c.json(result);
  });

  app.post('/api/export', async (c) => {
    const body = await parseJson(c, exportRequestSchema);
    const entries: Array<{ name: string; data: Buffer | string }> = [];
    const manifest = {
      project: body.project,
      exportedAt: new Date().toISOString(),
      items: [] as Array<Record<string, unknown>>,
    };

    for (const item of body.items) {
      let dataBuf: Buffer | null = null;
      if (item.url.startsWith('data:')) {
        const m = /^data:[^;]+;base64,(.+)$/.exec(item.url);
        if (m) dataBuf = Buffer.from(m[1]!, 'base64');
      } else if (item.url.startsWith('/assets/samples/')) {
        const samplePath = await resolveSampleFile(path.basename(item.url));
        if (samplePath) dataBuf = await readFile(samplePath);
      } else if (mode === 'local' && orchestrator && item.url.startsWith('/artifacts/')) {
        const artFile = path.join(orchestrator.dirs.artifactsDir, path.basename(item.url));
        if (await fileExists(artFile)) dataBuf = await readFile(artFile);
      }
      if (!dataBuf) continue;
      const safeName = item.filename.replace(/[\\/:*?"<>|]+/g, '_');
      entries.push({ name: safeName, data: dataBuf });
      manifest.items.push({
        id: item.id,
        title: item.title,
        file: safeName,
        qa: item.qa ?? null,
        workflow: item.workflow ?? null,
      });
    }

    if (entries.length === 0) {
      return c.json({ error: '未找到可打包的成品文件' }, 400);
    }
    entries.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });
    const zipBuf = buildZipBuffer(entries);
    return new Response(new Uint8Array(zipBuf), {
      status: 200,
      headers: {
        'content-type': 'application/zip',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${manifest.project}-已采用交付包.zip`)}`,
      },
    });
  });

  // Local orchestrator stateful endpoints
  if (mode === 'local' && orchestrator) {
    app.post('/api/artwork', async (c) => {
      const body = await parseJson(c, artworkUploadSchema);
      const b64 = body.dataUrl.slice(body.dataUrl.indexOf(',') + 1);
      const artwork = await orchestrator.replaceArtwork(Buffer.from(b64, 'base64'), body.filename);
      return c.json({ artwork });
    });

    app.post('/api/artwork/reset', async (c) => {
      const artwork = await orchestrator.resetArtwork();
      return c.json({ artwork });
    });

    app.post('/api/jobs', async (c) => {
      const body = await parseJson(c, createJobSchema);
      const job = await orchestrator.createJob(body);
      return c.json({ job }, 201);
    });

    app.patch('/api/jobs/:id', async (c) => {
      const id = Number(c.req.param('id'));
      const body = await parseJson(c, updateJobSchema);
      const job = await orchestrator.updateJob(id, body);
      return c.json({ job });
    });

    app.post('/api/jobs/:id/run', async (c) => {
      const id = Number(c.req.param('id'));
      const job = await orchestrator.enqueueJob(id);
      return c.json({ job }, 202);
    });

    app.post('/api/jobs/:id/cancel', async (c) => {
      const id = Number(c.req.param('id'));
      const job = await orchestrator.cancelJob(id);
      return c.json({ job });
    });

    app.post('/api/jobs/:id/approve', async (c) => {
      const id = Number(c.req.param('id'));
      const job = await orchestrator.approveJob(id);
      return c.json({ job });
    });

    app.post('/api/jobs/:id/reject', async (c) => {
      const id = Number(c.req.param('id'));
      const body = await parseJson(c, rejectJobSchema);
      const job = await orchestrator.rejectJob(id, body);
      return c.json({ job });
    });

    app.get('/api/jobs/:id/workflow', (c) => {
      const id = Number(c.req.param('id'));
      const job = orchestrator.getJob(id);
      if (!job) return c.json({ error: '任务不存在' }, 404);
      return c.json({ id: job.id, title: job.title, lastRun: job.lastRun, qa: job.qa, artifact: job.artifact });
    });

    app.post('/api/jobs/approve-all', async (c) => {
      const approved = await orchestrator.approveAll();
      return c.json({ approvedCount: approved.length, jobs: approved });
    });

    app.post('/api/jobs/run-queue', async (c) => {
      return c.json(await orchestrator.runPendingQueue());
    });

    app.post('/api/orchestrator/mode', async (c) => {
      const body = await parseJson(c, orchestratorModeSchema);
      return c.json(await orchestrator.setAutoSchedule(body.autoSchedule));
    });

    app.post('/api/reset', async (c) => {
      return c.json(await orchestrator.resetWorkspace());
    });

    app.get('/api/export', async (c) => {
      const approved = orchestrator.state.jobs.filter((j) => j.lane === 4 && j.artifact?.path);
      if (approved.length === 0) {
        return c.json({ error: '暂无已采用的可导出成品，请先生成并采用方案' }, 400);
      }
      const entries: Array<{ name: string; data: Buffer | string }> = [];
      const manifest = {
        project: orchestrator.state.artwork?.title || '鹤舞朝阳',
        exportedAt: new Date().toISOString(),
        items: [] as Array<Record<string, unknown>>,
      };
      for (const j of approved) {
        if (!j.artifact?.path || !(await fileExists(j.artifact.path))) continue;
        const ext = path.extname(j.artifact.filename) || '.png';
        const safeTitle = j.title.replace(/[\\/:*?"<>|\s]+/g, '_');
        const outName = `${j.id}_${safeTitle}${ext}`;
        entries.push({ name: outName, data: await readFile(j.artifact.path) });
        manifest.items.push({
          id: j.id,
          title: j.title,
          file: outName,
          workflow: j.lastRun?.workflowName ?? null,
          promptId: j.lastRun?.promptId ?? null,
          qa: j.qa ?? null,
          approvedAt: j.approvedAt ?? null,
        });
      }
      if (entries.length === 0) {
        return c.json({ error: '未找到可打包的成品文件' }, 400);
      }
      entries.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });
      const zipBuf = buildZipBuffer(entries);
      return new Response(new Uint8Array(zipBuf), {
        status: 200,
        headers: {
          'content-type': 'application/zip',
          'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${manifest.project}-已采用交付包.zip`)}`,
        },
      });
    });
  }

  return app;
}
