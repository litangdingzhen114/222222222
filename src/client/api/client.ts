import type { CreateJobInput, RejectJobInput, UpdateJobInput } from '../../shared/schemas.ts';
import type {
  ArtworkState,
  CloudRenderResult,
  ComfyHealth,
  CoreRoi,
  Job,
  StudioEvent,
  StudioStateResponse,
  WorkflowRun,
} from '../../shared/types.ts';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

export function fetchStudioState(): Promise<StudioStateResponse> {
  return apiJson<StudioStateResponse>('/api/state', { method: 'GET' });
}

export function fetchComfyStatus(): Promise<ComfyHealth> {
  return apiJson<ComfyHealth>('/api/comfy/status', { method: 'GET' });
}

export function requestStartLocalComfy(): Promise<ComfyHealth> {
  return apiJson<ComfyHealth>('/api/comfy/start', { method: 'POST', body: '{}' });
}

export function createLocalJob(payload: Partial<CreateJobInput> & { title: string; kind: number }): Promise<{ job: Job }> {
  return apiJson<{ job: Job }>('/api/jobs', { method: 'POST', body: JSON.stringify(payload) });
}

export function updateLocalJob(id: number, patch: UpdateJobInput): Promise<{ job: Job }> {
  return apiJson<{ job: Job }>(`/api/jobs/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function runLocalJob(id: number): Promise<{ job: Job }> {
  return apiJson<{ job: Job }>(`/api/jobs/${id}/run`, { method: 'POST', body: '{}' });
}

export function cancelLocalJob(id: number): Promise<{ job: Job }> {
  return apiJson<{ job: Job }>(`/api/jobs/${id}/cancel`, { method: 'POST', body: '{}' });
}

export function approveLocalJob(id: number): Promise<{ job: Job }> {
  return apiJson<{ job: Job }>(`/api/jobs/${id}/approve`, { method: 'POST', body: '{}' });
}

export function rejectLocalJob(id: number, payload: Partial<RejectJobInput>): Promise<{ job: Job }> {
  return apiJson<{ job: Job }>(`/api/jobs/${id}/reject`, { method: 'POST', body: JSON.stringify(payload) });
}

export function approveAllLocalJobs(): Promise<{ approvedCount: number; jobs: Job[] }> {
  return apiJson<{ approvedCount: number; jobs: Job[] }>('/api/jobs/approve-all', { method: 'POST', body: '{}' });
}

export function runLocalQueue(): Promise<{ started: number[]; state: StudioStateResponse }> {
  return apiJson<{ started: number[]; state: StudioStateResponse }>('/api/jobs/run-queue', {
    method: 'POST',
    body: '{}',
  });
}

export function setLocalOrchestratorMode(autoSchedule: boolean): Promise<{ autoSchedule: boolean }> {
  return apiJson<{ autoSchedule: boolean }>('/api/orchestrator/mode', {
    method: 'POST',
    body: JSON.stringify({ autoSchedule }),
  });
}

export function uploadLocalArtwork(filename: string, dataUrl: string): Promise<{ artwork: ArtworkState }> {
  return apiJson<{ artwork: ArtworkState }>('/api/artwork', {
    method: 'POST',
    body: JSON.stringify({ filename, dataUrl }),
  });
}

export function resetLocalArtwork(): Promise<{ artwork: ArtworkState }> {
  return apiJson<{ artwork: ArtworkState }>('/api/artwork/reset', { method: 'POST', body: '{}' });
}

export function resetLocalWorkspace(): Promise<StudioStateResponse> {
  return apiJson<StudioStateResponse>('/api/reset', { method: 'POST', body: '{}' });
}

export async function fetchLocalJobWorkflow(id: number): Promise<{ id: number; title: string; lastRun: WorkflowRun | null }> {
  const result = await apiJson<{ id: number; title: string; lastRun: WorkflowRun | null }>(`/api/jobs/${id}/workflow`, {
    method: 'GET',
  });
  // Older persisted runs predate nodeCount. The trace may include FFmpeg
  // or cache events, so count the actual ComfyUI graph when available.
  const run = result.lastRun;
  if (run && run.nodeCount == null) run.nodeCount = Object.keys(run.graph ?? {}).length;
  return result;
}

export function renderCloudJob(
  payload: {
    job: Pick<Job, 'id' | 'title' | 'kind' | 'room' | 'size' | 'duration' | 'callout' | 'frameStyle' | 'preset' | 'note'>;
    artworkDataUrl?: string | null;
    artworkTitle?: string;
    referenceDataUrl?: string | null;
    referenceCoreRoi?: CoreRoi | null;
    referenceTitle?: string;
  },
  signal?: AbortSignal,
): Promise<CloudRenderResult> {
  return apiJson<CloudRenderResult>('/api/render', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export async function exportCloudZip(payload: {
  project: string;
  items: Array<{
    id: number;
    title: string;
    filename: string;
    url: string;
    qa?: unknown;
    workflow?: string | null;
  }>;
}): Promise<Blob> {
  const res = await fetch('/api/export', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || '导出交付包失败');
  }
  return res.blob();
}

export function subscribeStudioEvents(onEvent: (ev: StudioEvent) => void): () => void {
  const es = new EventSource('/api/events');
  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as StudioEvent;
      onEvent(parsed);
    } catch {
      // ignore malformed frames
    }
  };
  return () => es.close();
}
