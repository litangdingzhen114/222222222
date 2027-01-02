import { type ChildProcess, spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import type { ComfyHealth, StudioEvent } from '../shared/types.js';
import { createStudioApp } from './app.js';
import { PUBLIC_DIR, ROOT_DIR, fileExists } from './assets.js';
import { ComfyClient } from './comfy-client.js';
import { StudioOrchestrator } from './orchestrator.js';

const DIST_DIR = path.join(ROOT_DIR, 'dist');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 63185);
const COMFY_URL = process.env.COMFY_URL || 'http://127.0.0.1:8188';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
};

export function safeDecodePathname(rawPathname: string): string | null {
  try {
    return decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
}

async function serveStaticFile(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
  { cacheControl = 'no-cache', downloadName = null }: { cacheControl?: string; downloadName?: string | null } = {},
): Promise<boolean> {
  let info;
  try {
    info = await stat(filePath);
    if (!info.isFile()) return false;
  } catch {
    return false;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const headers: Record<string, string | number> = {
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'cache-control': cacheControl,
  };
  if (downloadName) {
    headers['content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
  }

  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), info.size - 1) : info.size - 1;
      if (start <= end && start < info.size) {
        res.writeHead(206, {
          ...headers,
          'content-range': `bytes ${start}-${end}/${info.size}`,
          'content-length': end - start + 1,
        });
        createReadStream(filePath, { start, end }).pipe(res);
        return true;
      }
    }
  }

  res.writeHead(200, { ...headers, 'content-length': info.size });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  createReadStream(filePath).pipe(res);
  return true;
}

async function main() {
  const comfy = new ComfyClient({ baseUrl: COMFY_URL });
  const orchestrator = new StudioOrchestrator({ comfy });
  await orchestrator.init();

  const sseClients = new Set<http.ServerResponse>();
  let lastComfyHealth: ComfyHealth = await comfy.checkHealth(1500);
  let managedComfyProc: ChildProcess | null = null;

  const pushSse = (ev: StudioEvent) => {
    const payload = `data: ${JSON.stringify(ev)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  orchestrator.on('event', (ev: StudioEvent) => pushSse(ev));

  const healthTimer = setInterval(async () => {
    const next = await comfy.checkHealth(1800);
    const changed =
      next.online !== lastComfyHealth.online ||
      next.queueRunning !== lastComfyHealth.queueRunning ||
      next.queuePending !== lastComfyHealth.queuePending;
    lastComfyHealth = next;
    if (changed) pushSse({ type: 'comfy.status', comfy: next, timestamp: Date.now() });
  }, 8000);
  healthTimer.unref();

  const startLocalComfy = async (): Promise<ComfyHealth> => {
    const current = await comfy.checkHealth(1500);
    if (current.online) return current;
    const scriptPath = path.join(ROOT_DIR, 'scripts', 'comfy.sh');
    if (!(await fileExists(scriptPath))) throw new Error('找不到 scripts/comfy.sh');
    if (!managedComfyProc || managedComfyProc.exitCode !== null) {
      managedComfyProc = spawn('bash', [scriptPath], { cwd: ROOT_DIR, stdio: 'ignore', detached: true });
      managedComfyProc.unref();
    }
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 900));
      const h = await comfy.checkHealth(1500);
      if (h.online) {
        lastComfyHealth = h;
        pushSse({ type: 'comfy.status', comfy: h, timestamp: Date.now() });
        return h;
      }
    }
    lastComfyHealth = await comfy.checkHealth(1500);
    return lastComfyHealth;
  };

  const honoApp = createStudioApp({
    mode: 'local',
    orchestrator,
    comfy,
    dataDir: orchestrator.dirs.dataDir,
    startLocalComfy,
  });
  const honoListener = getRequestListener(honoApp.fetch);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
    const pathname = safeDecodePathname(url.pathname);
    if (pathname === null) {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }
    const method = req.method || 'GET';

    // Real-time SSE stream
    if (pathname === '/api/events' && method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ type: 'connected', comfy: lastComfyHealth })}\n\n`);
      sseClients.add(res);
      const keepalive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepalive);
          sseClients.delete(res);
        }
      }, 20000);
      req.on('close', () => {
        clearInterval(keepalive);
        sseClients.delete(res);
      });
      return;
    }

    // All REST API routes handled by unified Hono app
    if (pathname.startsWith('/api/')) {
      return honoListener(req, res);
    }

    // Generated artifacts with Byte-Range streaming for MP4
    if (pathname.startsWith('/artifacts/') && (method === 'GET' || method === 'HEAD')) {
      const rel = pathname.slice('/artifacts/'.length);
      if (!rel || rel.includes('..') || rel.includes('/')) {
        res.writeHead(400);
        res.end('Invalid artifact');
        return;
      }
      const download = url.searchParams.get('download') === '1' ? rel : null;
      const ok = await serveStaticFile(req, res, path.join(orchestrator.dirs.artifactsDir, rel), {
        cacheControl: 'public, max-age=31536000, immutable',
        downloadName: download,
      });
      if (!ok) {
        res.writeHead(404);
        res.end('Not Found');
      }
      return;
    }

    // Static built frontend from dist/ (with fallback to public/ for reference.html & samples)
    if (method === 'GET' || method === 'HEAD') {
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      for (const base of [DIST_DIR, PUBLIC_DIR]) {
        const resolved = path.resolve(base, rel);
        if (resolved.startsWith(base + path.sep)) {
          const isImmutable = rel.startsWith('assets/');
          const ok = await serveStaticFile(req, res, resolved, {
            cacheControl: isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
          });
          if (ok) return;
        }
      }
      // SPA fallback to dist/index.html
      if (!path.extname(rel)) {
        const ok = await serveStaticFile(req, res, path.join(DIST_DIR, 'index.html'));
        if (ok) return;
      }
    }

    res.writeHead(404);
    res.end('Not Found');
  });

  server.listen(PORT, HOST, () => {
    console.log(`[straw-studio] Hono + React workbench listening on http://${HOST}:${PORT}`);
    console.log(
      `[straw-studio] ComfyUI (${comfy.baseUrl}): ${
        lastComfyHealth.online
          ? `online v${lastComfyHealth.version} (${lastComfyHealth.device})`
          : `offline (${lastComfyHealth.error})`
      }`,
    );
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  void main();
}
