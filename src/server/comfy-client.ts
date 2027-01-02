import crypto from 'node:crypto';
import type { ComfyHealth, ComfyWorkflowGraph, WorkflowNodeTrace } from '../shared/types.js';

export interface ComfyOutputImage {
  filename: string;
  subfolder?: string;
  type?: string;
  buffer: Buffer;
}

export interface ComfyExecuteProgress {
  progress?: number;
  nodeId?: string;
  nodeLabel?: string;
  promptId?: string | null;
}

export interface ComfyExecuteResult {
  promptId: string;
  outputs: Record<string, ComfyOutputImage[]>;
  trace: WorkflowNodeTrace[];
  elapsedMs: number;
}

export class ComfyClient {
  readonly baseUrl: string;

  constructor({ baseUrl = process.env.COMFY_URL || 'http://127.0.0.1:8188' }: { baseUrl?: string } = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  get wsUrl(): string {
    return this.baseUrl.replace(/^http/, 'ws');
  }

  async checkHealth(timeoutMs = 2500): Promise<ComfyHealth> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const [statsRes, queueRes] = await Promise.all([
        fetch(`${this.baseUrl}/system_stats`, { signal: controller.signal }),
        fetch(`${this.baseUrl}/queue`, { signal: controller.signal }).catch(() => null),
      ]);
      if (!statsRes.ok) {
        return { online: false, url: this.baseUrl, error: `HTTP ${statsRes.status}` };
      }
      const stats = (await statsRes.json()) as {
        system?: { comfyui_version?: string; python_version?: string; ram_total?: number; ram_free?: number };
        devices?: Array<{ name?: string }>;
      };
      const queue = queueRes?.ok
        ? ((await queueRes.json()) as { queue_running?: unknown[]; queue_pending?: unknown[] })
        : null;
      return {
        online: true,
        url: this.baseUrl,
        version: stats?.system?.comfyui_version || 'local',
        pythonVersion: (stats?.system?.python_version || '').split(' ')[0],
        ramTotalGb: stats?.system?.ram_total ? Number((stats.system.ram_total / 1e9).toFixed(1)) : null,
        ramFreeGb: stats?.system?.ram_free ? Number((stats.system.ram_free / 1e9).toFixed(1)) : null,
        device: stats?.devices?.[0]?.name || 'cpu',
        queueRunning: queue?.queue_running?.length ?? 0,
        queuePending: queue?.queue_pending?.length ?? 0,
      };
    } catch (err) {
      const e = err as { name?: string; message?: string };
      return {
        online: false,
        url: this.baseUrl,
        error: e?.name === 'AbortError' ? '连接超时' : e?.message || '未启动',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async uploadImage(filename: string, buffer: Buffer, mime = 'image/png'): Promise<{ name: string; subfolder?: string; type?: string }> {
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(buffer)], { type: mime }), filename);
    form.append('type', 'input');
    form.append('overwrite', 'true');

    const res = await fetch(`${this.baseUrl}/upload/image`, { method: 'POST', body: form });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`ComfyUI 上传素材失败 (${res.status}): ${text.slice(0, 180)}`);
    }
    return (await res.json()) as { name: string; subfolder?: string; type?: string };
  }

  async queuePrompt(promptGraph: ComfyWorkflowGraph, clientId: string): Promise<{ prompt_id: string }> {
    const res = await fetch(`${this.baseUrl}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: promptGraph, client_id: clientId }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      prompt_id?: string;
      error?: { message?: string };
      node_errors?: Record<string, unknown>;
    };
    if (!res.ok || payload.error || (payload.node_errors && Object.keys(payload.node_errors).length > 0)) {
      const detail =
        payload?.error?.message || JSON.stringify(payload?.node_errors || payload).slice(0, 260);
      throw new Error(`ComfyUI 工作流校验失败: ${detail}`);
    }
    return { prompt_id: payload.prompt_id || '' };
  }

  async getHistory(promptId: string): Promise<{
    status?: { status_str?: string; completed?: boolean; messages?: unknown[] };
    outputs?: Record<string, { images?: Array<{ filename: string; subfolder?: string; type?: string }> }>;
  } | null> {
    const res = await fetch(`${this.baseUrl}/history/${encodeURIComponent(promptId)}`);
    if (!res.ok) throw new Error(`读取 ComfyUI 历史失败 (${res.status})`);
    const all = (await res.json()) as Record<string, unknown>;
    return (all[promptId] as ReturnType<ComfyClient['getHistory']> extends Promise<infer T> ? T : never) || null;
  }

  async fetchOutputImage({ filename, subfolder = '', type = 'output' }: { filename: string; subfolder?: string; type?: string }): Promise<Buffer> {
    const qs = new URLSearchParams({ filename, subfolder, type });
    const res = await fetch(`${this.baseUrl}/view?${qs.toString()}`);
    if (!res.ok) throw new Error(`下载 ComfyUI 输出失败 (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async interrupt(): Promise<void> {
    await fetch(`${this.baseUrl}/interrupt`, { method: 'POST' }).catch(() => {});
  }

  async executeGraph(
    promptGraph: ComfyWorkflowGraph,
    {
      nodeLabels = {},
      onProgress,
      timeoutMs = 90000,
      signal,
    }: {
      nodeLabels?: Record<string, string>;
      onProgress?: (patch: ComfyExecuteProgress) => void;
      timeoutMs?: number;
      signal?: AbortSignal;
    } = {},
  ): Promise<ComfyExecuteResult> {
    const startedAt = Date.now();
    const clientId = `straw-${crypto.randomUUID()}`;
    const totalNodes = Math.max(1, Object.keys(promptGraph).length);
    const trace: WorkflowNodeTrace[] = [];
    const seenNodes = new Set<string>();
    let currentTrace: WorkflowNodeTrace | null = null;
    let promptId: string | null = null;

    const emit = (patch: ComfyExecuteProgress) => {
      try {
        onProgress?.(patch);
      } catch {
        // ignore callback errors
      }
    };

    const finishCurrentTrace = () => {
      if (currentTrace && !currentTrace.finishedAt) {
        currentTrace.finishedAt = Date.now();
        currentTrace.durationMs = Math.max(1, currentTrace.finishedAt - (currentTrace.startedAt || startedAt));
      }
      currentTrace = null;
    };

    let ws: WebSocket | null = null;
    let wsReady = false;
    let doneResolve!: (reason: string) => void;
    let doneReject!: (err: Error) => void;
    const completionPromise = new Promise<string>((resolve, reject) => {
      doneResolve = resolve;
      doneReject = reject;
    });

    const onAbort = () => {
      void this.interrupt();
      doneReject(new Error('任务已取消'));
    };
    if (signal) {
      if (signal.aborted) throw new Error('任务已取消');
      signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      ws = new WebSocket(`${this.wsUrl}/ws?clientId=${encodeURIComponent(clientId)}`);
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 2500);
        ws!.addEventListener(
          'open',
          () => {
            wsReady = true;
            clearTimeout(t);
            resolve();
          },
          { once: true },
        );
        ws!.addEventListener(
          'error',
          () => {
            clearTimeout(t);
            resolve();
          },
          { once: true },
        );
      });

      if (wsReady) {
        ws.addEventListener('message', (event) => {
          if (typeof event.data !== 'string') return;
          let msg: { type?: string; data?: Record<string, unknown> };
          try {
            msg = JSON.parse(event.data) as { type?: string; data?: Record<string, unknown> };
          } catch {
            return;
          }
          const data = msg.data || {};
          if (promptId && data.prompt_id && data.prompt_id !== promptId) return;

          if (msg.type === 'execution_cached' && Array.isArray(data.nodes)) {
            for (const nid of data.nodes) {
              const id = String(nid);
              if (!seenNodes.has(id)) {
                seenNodes.add(id);
                const node = promptGraph[id];
                trace.push({
                  nodeId: id,
                  classType: node?.class_type || 'Unknown',
                  label: nodeLabels[id] || node?.class_type || id,
                  cached: true,
                  durationMs: 0,
                });
              }
            }
          } else if (msg.type === 'executing') {
            finishCurrentTrace();
            if (data.node === null) {
              doneResolve('ws_complete');
              return;
            }
            const id = String(data.node);
            seenNodes.add(id);
            const node = promptGraph[id];
            const label = nodeLabels[id] || node?.class_type || `节点 ${id}`;
            currentTrace = {
              nodeId: id,
              classType: node?.class_type || 'Unknown',
              label,
              cached: false,
              startedAt: Date.now(),
              durationMs: 0,
            };
            trace.push(currentTrace);
            const pct = Math.min(92, Math.max(12, Math.round((seenNodes.size / totalNodes) * 88)));
            emit({ progress: pct, nodeId: id, nodeLabel: label, promptId });
          } else if (msg.type === 'progress' && Number(data.max) > 0) {
            const frac = Number(data.value) / Number(data.max);
            const base = Math.round(((seenNodes.size - 1) / totalNodes) * 88);
            const pct = Math.min(92, Math.max(12, Math.round(base + (frac * 88) / totalNodes)));
            emit({ progress: pct, nodeId: String(data.node || ''), promptId });
          } else if (msg.type === 'execution_error') {
            finishCurrentTrace();
            doneReject(
              new Error(
                `ComfyUI 节点 ${String(data.node_type || data.node_id)} 执行失败: ${String(
                  data.exception_message || '未知错误',
                )}`,
              ),
            );
          }
        });
      }

      const queued = await this.queuePrompt(promptGraph, clientId);
      promptId = queued.prompt_id;
      emit({ progress: 10, nodeLabel: '已提交 ComfyUI 队列', promptId });

      const deadline = Date.now() + timeoutMs;
      const pollLoop = (async () => {
        while (Date.now() < deadline) {
          if (signal?.aborted) return;
          const hist = await this.getHistory(promptId!).catch(() => null);
          if (hist) {
            if (hist.status?.status_str === 'error') {
              const errMsg = JSON.stringify(hist.status.messages || []).slice(0, 260);
              doneReject(new Error(`ComfyUI 执行出错: ${errMsg}`));
              return;
            }
            if (hist.status?.completed || (hist.outputs && Object.keys(hist.outputs).length > 0)) {
              doneResolve('history_complete');
              return;
            }
          }
          await new Promise((r) => setTimeout(r, 260));
        }
        doneReject(new Error(`ComfyUI 执行超时 (${Math.round(timeoutMs / 1000)}s)`));
      })();

      await Promise.race([completionPromise, pollLoop.then(() => completionPromise)]);
      finishCurrentTrace();

      let history = null;
      for (let i = 0; i < 12; i++) {
        history = await this.getHistory(promptId);
        if (history?.outputs && Object.keys(history.outputs).length > 0) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      if (!history?.outputs) {
        throw new Error('ComfyUI 已完成但未返回图像输出');
      }

      if (trace.length === 0) {
        for (const [id, node] of Object.entries(promptGraph)) {
          trace.push({
            nodeId: id,
            classType: node.class_type,
            label: nodeLabels[id] || node.class_type,
            cached: false,
            durationMs: Math.max(1, Math.round((Date.now() - startedAt) / totalNodes)),
          });
        }
      }

      const outputs: Record<string, ComfyOutputImage[]> = {};
      for (const [nodeId, outObj] of Object.entries(history.outputs)) {
        if (!Array.isArray(outObj.images) || outObj.images.length === 0) continue;
        outputs[nodeId] = [];
        for (const img of outObj.images) {
          const buf = await this.fetchOutputImage(img);
          outputs[nodeId]!.push({ ...img, buffer: buf });
        }
      }

      emit({ progress: 95, nodeLabel: '正在整理 ComfyUI 输出', promptId });

      return {
        promptId,
        outputs,
        trace,
        elapsedMs: Date.now() - startedAt,
      };
    } finally {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (ws && ws.readyState < 2) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    }
  }
}
