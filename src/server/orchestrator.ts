import { EventEmitter } from 'node:events';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { SUGGESTIONS } from '../shared/constants.js';
import { computeDepStatus, wouldCreateCycle } from '../shared/dag.js';
import type { CreateJobInput, UpdateJobInput } from '../shared/schemas.js';
import type {
  ArtworkState,
  ComfyHealth,
  FrameStyleId,
  Job,
  JobKind,
  MainPresetId,
  QaReport,
  RoomIndex,
  StudioEvent,
  StudioStateResponse,
} from '../shared/types.js';
import {
  type DataDirs,
  ensureSourceAssets,
  fileExists,
  getActivePaintingPath,
  getDataDirs,
  saveCustomArtwork,
  verifyArtworkFidelity,
} from './assets.js';
import type { ComfyClient } from './comfy-client.js';
import { type ExecuteWorkflowOptions, type WorkflowExecutionResult, executeJobWorkflow } from './workflows.js';

export class StudioHttpError extends Error {
  status: 400 | 404 | 500;
  constructor(status: 400 | 404 | 500, message: string) {
    super(message);
    this.status = status;
  }
}

interface PersistedState {
  version: number;
  autoSchedule: boolean;
  concurrency: number;
  artwork: ArtworkState;
  jobs: Job[];
  updatedAt: string;
}

const DEFAULT_JOBS_SPEC: ReadonlyArray<{
  id: number;
  title: string;
  kind: JobKind;
  room?: RoomIndex;
  size?: number;
  duration?: number;
  callout?: string;
  frameStyle?: FrameStyleId;
  preset?: MainPresetId;
  dependsOn: number[];
}> = [
  { id: 1001, title: '方形商品主图', kind: 0, room: 0, preset: 'studio', frameStyle: 'walnut', dependsOn: [] },
  { id: 1002, title: '奶油客厅挂画', kind: 1, room: 2, size: 50, frameStyle: 'walnut', dependsOn: [1001] },
  { id: 1003, title: '工艺细节展示', kind: 2, room: 0, callout: '麦秆为羽', dependsOn: [1001] },
  { id: 1004, title: '15 秒竖屏分镜', kind: 3, room: 2, duration: 15, frameStyle: 'walnut', dependsOn: [1001, 1002] },
  { id: 1005, title: '原作画芯核对', kind: 4, room: 0, dependsOn: [1001] },
  { id: 1006, title: '麦秆纹理特写', kind: 0, room: 0, preset: 'macro', frameStyle: 'none', dependsOn: [] },
  { id: 1007, title: '墨绿书房搭配', kind: 1, room: 1, size: 46, frameStyle: 'gold', dependsOn: [1001] },
  { id: 1008, title: '暖光玄关场景', kind: 1, room: 0, size: 52, frameStyle: 'walnut', dependsOn: [1001] },
  { id: 1009, title: '鹤翼局部展示', kind: 2, room: 0, callout: '金羽织光', dependsOn: [1006] },
  { id: 1010, title: '原作正面图', kind: 0, room: 0, preset: 'clean', frameStyle: 'none', dependsOn: [] },
];

export function createDefaultState(): PersistedState {
  const now = new Date().toISOString();
  return {
    version: 2,
    autoSchedule: false,
    concurrency: 2,
    artwork: {
      custom: false,
      title: '鹤舞朝阳',
      filename: 'hewu.jpg',
      previewUrl: '/api/artwork/current',
      updatedAt: now,
    },
    jobs: DEFAULT_JOBS_SPEC.map((spec) => ({
      id: spec.id,
      title: spec.title,
      kind: spec.kind,
      lane: 0,
      room: spec.room ?? 0,
      size: spec.size ?? 50,
      duration: spec.duration ?? 15,
      callout: spec.callout ?? '麦秆为羽',
      frameStyle: spec.frameStyle ?? 'walnut',
      preset: spec.preset ?? 'studio',
      note: SUGGESTIONS[spec.kind] ?? '',
      dependsOn: [...spec.dependsOn],
      progress: 0,
      status: 'idle',
      nodeLabel: '',
      error: null,
      artifact: null,
      coreRoi: null,
      qa: null,
      lastRun: null,
      runCount: 0,
      approvedAt: null,
      updatedAt: now,
    })),
    updatedAt: now,
  };
}

export type WorkflowExecutor = (opts: ExecuteWorkflowOptions) => Promise<WorkflowExecutionResult>;

export class StudioOrchestrator extends EventEmitter {
  comfy: ComfyClient;
  readonly dirs: DataDirs;
  readonly executor: WorkflowExecutor;
  state!: PersistedState;
  readonly runningJobs = new Map<number, AbortController>();
  readonly manualQueue: number[] = [];
  private saveQueue: Promise<void> = Promise.resolve();
  private pumping = false;

  constructor({
    comfy,
    dataDir,
    executor = executeJobWorkflow,
  }: {
    comfy: ComfyClient;
    dataDir?: string;
    executor?: WorkflowExecutor;
  }) {
    super();
    this.comfy = comfy;
    this.dirs = getDataDirs(dataDir);
    this.executor = executor;
  }

  async init(): Promise<PersistedState> {
    await ensureSourceAssets(this.dirs.dataDir);
    await this.loadState();
    let recovered = false;
    for (const job of this.state.jobs) {
      if (job.lane === 1 || job.lane === 2) {
        job.lane = 0;
        job.progress = 0;
        job.status = 'idle';
        job.nodeLabel = '';
        recovered = true;
      }
    }
    if (recovered) await this.saveState();
    return this.state;
  }

  async loadState(): Promise<void> {
    if (await fileExists(this.dirs.statePath)) {
      try {
        const raw = await readFile(this.dirs.statePath, 'utf8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && Array.isArray(parsed.jobs)) {
          this.state = parsed;
          return;
        }
      } catch {
        // fallback to defaults
      }
    }
    this.state = createDefaultState();
    await this.saveState();
  }

  saveState(): Promise<void> {
    this.state.updatedAt = new Date().toISOString();
    const snapshot = JSON.stringify(this.state, null, 2);
    const tmpPath = `${this.dirs.statePath}.tmp`;
    this.saveQueue = this.saveQueue
      .then(async () => {
        await mkdir(this.dirs.dataDir, { recursive: true });
        await writeFile(tmpPath, snapshot, 'utf8');
        await rename(tmpPath, this.dirs.statePath);
      })
      .catch(() => {});
    return this.saveQueue;
  }

  broadcast(event: StudioEvent): void {
    this.emit('event', { ...event, timestamp: Date.now() });
  }

  getJob(id: number): Job | null {
    return this.state.jobs.find((j) => j.id === Number(id)) ?? null;
  }

  getPublicJob(job: Job): Job {
    const { depStatus, blockedBy } = computeDepStatus(this.state.jobs, job.id);
    const { coreRoi: _omitRoi, ...rest } = job;
    return {
      ...rest,
      depStatus,
      blockedBy,
      queued: this.manualQueue.includes(job.id),
      lastRun: job.lastRun
        ? {
            promptId: job.lastRun.promptId,
            workflowName: job.lastRun.workflowName,
            elapsedMs: job.lastRun.elapsedMs,
            nodeCount: job.lastRun.graph ? Object.keys(job.lastRun.graph).length : job.lastRun.nodeCount || 0,
            trace: job.lastRun.trace || [],
            finishedAt: job.lastRun.finishedAt,
          }
        : null,
    };
  }

  getPublicState(comfyHealth: ComfyHealth | null = null): StudioStateResponse {
    return {
      mode: 'local',
      version: this.state.version,
      autoSchedule: this.state.autoSchedule,
      concurrency: this.state.concurrency,
      artwork: this.state.artwork,
      jobs: this.state.jobs.map((j) => this.getPublicJob(j)),
      runningCount: this.runningJobs.size,
      queuedIds: [...this.manualQueue],
      comfy: comfyHealth,
      updatedAt: this.state.updatedAt,
    };
  }

  areDependenciesSatisfied(job: Job): boolean {
    if (!Array.isArray(job.dependsOn) || job.dependsOn.length === 0) return true;
    return job.dependsOn.every((depId) => {
      const dep = this.getJob(depId);
      return !dep || dep.lane >= 3;
    });
  }

  async createJob(input: CreateJobInput): Promise<Job> {
    const nextId =
      this.state.jobs.length > 0 ? Math.max(...this.state.jobs.map((j) => j.id)) + 1 : 1001;
    const validDepIds = [...new Set((input.dependsOn || []).filter((depId) => Boolean(this.getJob(depId))))];

    if (wouldCreateCycle(this.state.jobs, nextId, validDepIds)) {
      throw new Error('前置依赖存在循环引用，请重新选择');
    }

    const kind = input.kind as JobKind;
    const now = new Date().toISOString();
    const job: Job = {
      id: nextId,
      title: input.title,
      kind,
      lane: 0,
      room: input.room as RoomIndex,
      size: input.size,
      duration: input.duration,
      callout: input.callout || '麦秆为羽',
      frameStyle: input.frameStyle,
      preset: input.preset,
      note: input.note?.trim() || SUGGESTIONS[kind] || '',
      dependsOn: validDepIds,
      progress: 0,
      status: 'idle',
      nodeLabel: '',
      error: null,
      artifact: null,
      coreRoi: null,
      qa: null,
      lastRun: null,
      runCount: 0,
      approvedAt: null,
      updatedAt: now,
    };

    this.state.jobs.unshift(job);
    await this.saveState();
    const pub = this.getPublicJob(job);
    this.broadcast({ type: 'job.created', job: pub });

    if (input.runNow) {
      await this.enqueueJob(job.id);
    } else if (this.state.autoSchedule) {
      this.schedulePump();
    }
    return this.getPublicJob(job);
  }

  async updateJob(id: number, patch: UpdateJobInput): Promise<Job> {
    const job = this.getJob(id);
    if (!job) throw new StudioHttpError(404, `任务 #${id} 不存在`);
    if (this.runningJobs.has(job.id)) {
      throw new StudioHttpError(400, '任务正在 ComfyUI 中执行，请先等待完成或取消');
    }

    let paramsChanged = false;
    if (patch.dependsOn !== undefined) {
      const cleaned = [...new Set(patch.dependsOn.filter((depId) => Boolean(this.getJob(depId))))];
      if (cleaned.includes(job.id) || wouldCreateCycle(this.state.jobs, job.id, cleaned)) {
        throw new StudioHttpError(400, '不能设置自身或形成循环的前置依赖');
      }
      job.dependsOn = cleaned;
    }

    if (patch.title !== undefined && patch.title !== job.title) {
      job.title = patch.title;
      paramsChanged = true;
    }
    if (patch.kind !== undefined && patch.kind !== job.kind) {
      job.kind = patch.kind as JobKind;
      job.artifact = null;
      job.qa = null;
      job.coreRoi = null;
      paramsChanged = true;
    }
    if (patch.note !== undefined && patch.note !== job.note) {
      job.note = patch.note;
      paramsChanged = true;
    }
    if (patch.callout !== undefined && patch.callout !== job.callout) {
      job.callout = patch.callout;
      paramsChanged = true;
    }
    if (patch.room !== undefined && patch.room !== job.room) {
      job.room = patch.room as RoomIndex;
      paramsChanged = true;
    }
    if (patch.size !== undefined && patch.size !== job.size) {
      job.size = patch.size;
      paramsChanged = true;
    }
    if (patch.duration !== undefined && patch.duration !== job.duration) {
      job.duration = patch.duration;
      paramsChanged = true;
    }
    if (patch.frameStyle !== undefined && patch.frameStyle !== job.frameStyle) {
      job.frameStyle = patch.frameStyle;
      paramsChanged = true;
    }
    if (patch.preset !== undefined && patch.preset !== job.preset) {
      job.preset = patch.preset;
      paramsChanged = true;
    }

    if (paramsChanged && job.lane === 4) {
      job.lane = 3;
      job.approvedAt = null;
      job.status = 'modified_needs_review';
    }
    job.updatedAt = new Date().toISOString();
    await this.saveState();
    this.broadcast({ type: 'job.updated', job: this.getPublicJob(job) });

    if (patch.runNow) {
      await this.enqueueJob(job.id);
    }
    return this.getPublicJob(job);
  }

  async approveJob(id: number): Promise<Job> {
    const job = this.getJob(id);
    if (!job) throw new StudioHttpError(404, `任务 #${id} 不存在`);
    if (job.lane !== 3) throw new StudioHttpError(400, '仅「待审核」状态的任务可以采用');
    job.lane = 4;
    job.status = 'approved';
    job.approvedAt = new Date().toISOString();
    job.updatedAt = job.approvedAt;
    await this.saveState();
    const pub = this.getPublicJob(job);
    this.broadcast({ type: 'job.updated', job: pub });
    if (this.state.autoSchedule) this.schedulePump();
    return pub;
  }

  async approveAll(): Promise<Job[]> {
    const updated: Job[] = [];
    const now = new Date().toISOString();
    for (const job of this.state.jobs) {
      if (job.lane === 3) {
        job.lane = 4;
        job.status = 'approved';
        job.approvedAt = now;
        job.updatedAt = now;
        updated.push(this.getPublicJob(job));
      }
    }
    if (updated.length > 0) {
      await this.saveState();
      this.broadcast({ type: 'state.sync', jobs: this.state.jobs.map((j) => this.getPublicJob(j)) });
      if (this.state.autoSchedule) this.schedulePump();
    }
    return updated;
  }

  async rejectJob(id: number, { reason = '', rerun = false } = {}): Promise<Job> {
    const job = this.getJob(id);
    if (!job) throw new StudioHttpError(404, `任务 #${id} 不存在`);
    if (this.runningJobs.has(job.id)) throw new StudioHttpError(400, '任务正在执行中');
    job.lane = 0;
    job.progress = 0;
    job.status = 'rework';
    job.approvedAt = null;
    if (reason.trim()) job.note = `${job.note}\n[审核意见] ${reason.trim()}`.slice(0, 240);
    job.updatedAt = new Date().toISOString();
    await this.saveState();
    this.broadcast({ type: 'job.updated', job: this.getPublicJob(job) });
    if (rerun) await this.enqueueJob(job.id);
    return this.getPublicJob(job);
  }

  async cancelJob(id: number): Promise<Job | null> {
    const jobId = Number(id);
    const qIdx = this.manualQueue.indexOf(jobId);
    if (qIdx !== -1) this.manualQueue.splice(qIdx, 1);
    const ac = this.runningJobs.get(jobId);
    if (ac) ac.abort();
    const job = this.getJob(jobId);
    if (job && (job.lane === 1 || job.lane === 2 || job.status === 'queued')) {
      job.lane = 0;
      job.progress = 0;
      job.status = 'cancelled';
      job.nodeLabel = '已手动取消';
      job.updatedAt = new Date().toISOString();
      await this.saveState();
      this.broadcast({ type: 'job.updated', job: this.getPublicJob(job) });
    }
    return job ? this.getPublicJob(job) : null;
  }

  async enqueueJob(id: number): Promise<Job> {
    const job = this.getJob(id);
    if (!job) throw new StudioHttpError(404, `任务 #${id} 不存在`);
    if (this.runningJobs.has(job.id)) return this.getPublicJob(job);

    job.lane = 0;
    job.progress = 0;
    job.status = 'queued';
    job.error = null;
    job.nodeLabel = '排队等待 ComfyUI 执行';
    job.approvedAt = null;
    job.updatedAt = new Date().toISOString();

    if (!this.manualQueue.includes(job.id)) {
      this.manualQueue.push(job.id);
    }
    await this.saveState();
    const pub = this.getPublicJob(job);
    this.broadcast({ type: 'job.updated', job: pub });
    this.schedulePump();
    return pub;
  }

  async setAutoSchedule(enabled: boolean): Promise<{ autoSchedule: boolean }> {
    this.state.autoSchedule = Boolean(enabled);
    await this.saveState();
    this.broadcast({ type: 'orchestrator.mode', autoSchedule: this.state.autoSchedule });
    if (this.state.autoSchedule) this.schedulePump();
    return { autoSchedule: this.state.autoSchedule };
  }

  async runPendingQueue(): Promise<{ started: number[]; state: StudioStateResponse }> {
    const readyIds = this.state.jobs
      .filter(
        (j) =>
          j.lane === 0 &&
          j.status !== 'failed' &&
          j.status !== 'cancelled' &&
          !this.runningJobs.has(j.id) &&
          this.areDependenciesSatisfied(j),
      )
      .map((j) => j.id);
    this.state.autoSchedule = true;
    await this.saveState();
    this.broadcast({ type: 'orchestrator.mode', autoSchedule: true });
    this.schedulePump();
    return { started: readyIds, state: this.getPublicState() };
  }

  async waitForIdle(timeoutMs = 10000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (this.runningJobs.size > 0 || this.manualQueue.length > 0) {
      if (Date.now() > deadline) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    await this.saveQueue;
  }

  async replaceArtwork(buffer: Buffer, filename: string): Promise<ArtworkState> {
    const artwork = await saveCustomArtwork(buffer, filename, this.dirs.dataDir);
    this.state.artwork = artwork;
    await this.saveState();
    this.broadcast({ type: 'artwork.updated', artwork });
    return artwork;
  }

  async resetArtwork(): Promise<ArtworkState> {
    const sources = await ensureSourceAssets(this.dirs.dataDir);
    await rm(sources.customPaintingPath, { force: true });
    this.state.artwork = {
      custom: false,
      title: '鹤舞朝阳',
      filename: 'hewu.jpg',
      previewUrl: '/api/artwork/current',
      updatedAt: new Date().toISOString(),
    };
    await this.saveState();
    this.broadcast({ type: 'artwork.updated', artwork: this.state.artwork });
    return this.state.artwork;
  }

  async resetWorkspace(): Promise<StudioStateResponse> {
    for (const ac of this.runningJobs.values()) ac.abort();
    this.runningJobs.clear();
    this.manualQueue.length = 0;
    this.state = createDefaultState();
    await this.saveState();
    this.broadcast({
      type: 'state.sync',
      jobs: this.state.jobs.map((j) => this.getPublicJob(j)),
      artwork: this.state.artwork,
      autoSchedule: this.state.autoSchedule,
    });
    return this.getPublicState();
  }

  schedulePump(): void {
    if (this.pumping) return;
    this.pumping = true;
    queueMicrotask(async () => {
      try {
        await this.pumpQueue();
      } finally {
        this.pumping = false;
      }
    });
  }

  private async pumpQueue(): Promise<void> {
    const limit = Math.max(1, this.state.concurrency || 2);
    while (this.runningJobs.size < limit) {
      let nextJob: Job | null = null;

      while (this.manualQueue.length > 0 && !nextJob) {
        const cid = this.manualQueue.shift()!;
        const cand = this.getJob(cid);
        if (cand && !this.runningJobs.has(cand.id)) nextJob = cand;
      }

      if (!nextJob && this.state.autoSchedule) {
        nextJob =
          this.state.jobs.find(
            (j) =>
              j.lane === 0 &&
              j.status !== 'failed' &&
              j.status !== 'error' &&
              j.status !== 'cancelled' &&
              !this.runningJobs.has(j.id) &&
              this.areDependenciesSatisfied(j),
          ) ?? null;
      }

      if (!nextJob) break;
      this.startJobExecution(nextJob);
    }
  }

  private findReferenceJobForQa(currentJob: Job): Job | null {
    for (const depId of currentJob.dependsOn || []) {
      const dep = this.getJob(depId);
      if (dep?.artifact?.path && dep.kind !== 4) return dep;
    }
    return (
      this.state.jobs
        .filter((j) => j.id !== currentJob.id && j.kind !== 4 && Boolean(j.artifact?.path))
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0] ?? null
    );
  }

  private startJobExecution(job: Job): void {
    const ac = new AbortController();
    this.runningJobs.set(job.id, ac);

    void (async () => {
      try {
        job.lane = 1;
        job.progress = 4;
        job.status = 'running';
        job.error = null;
        job.nodeLabel = '连接本地 ComfyUI 服务…';
        job.updatedAt = new Date().toISOString();
        await this.saveState();
        this.broadcast({ type: 'job.updated', job: this.getPublicJob(job) });

        const health = await this.comfy.checkHealth(3000);
        if (ac.signal.aborted) return;
        if (!health.online) {
          throw new Error(`本地 ComfyUI 未启动 (${this.comfy.baseUrl})，请先在设置中启动 ComfyUI`);
        }

        const referenceJob = job.kind === 4 ? this.findReferenceJobForQa(job) : null;
        const result = await this.executor({
          job,
          artwork: this.state.artwork,
          comfy: this.comfy,
          dataDir: this.dirs.dataDir,
          referenceJob,
          signal: ac.signal,
          onProgress: ({ progress, nodeLabel }) => {
            if (ac.signal.aborted) return;
            if (typeof progress === 'number') job.progress = Math.max(job.progress, Math.min(99, progress));
            if (nodeLabel) job.nodeLabel = nodeLabel;
            this.broadcast({
              type: 'job.progress',
              id: job.id,
              lane: job.lane,
              progress: job.progress,
              nodeLabel: job.nodeLabel,
            });
          },
        });
        if (ac.signal.aborted) return;

        job.lane = 2;
        job.progress = 28;
        job.status = 'verifying';
        job.nodeLabel = '素材质检 · 核对画芯原作保真度';
        job.artifact = result.artifact;
        job.coreRoi = result.coreRoi || null;
        job.lastRun = {
          promptId: result.promptId,
          workflowName: result.workflowName,
          graph: result.graph,
          nodeLabels: result.nodeLabels,
          nodeCount: Object.keys(result.graph).length,
          trace: result.trace,
          elapsedMs: result.elapsedMs,
          finishedAt: new Date().toISOString(),
        };
        job.runCount = (job.runCount || 0) + 1;
        job.updatedAt = new Date().toISOString();
        await this.saveState();
        this.broadcast({ type: 'job.updated', job: this.getPublicJob(job) });

        let qaReport: QaReport;
        if (result.qaOverride) {
          qaReport = { ...result.qaOverride, checkedAt: new Date().toISOString() };
        } else {
          const paintingPath = await getActivePaintingPath(this.state.artwork, this.dirs.dataDir);
          const inspectPath =
            result.artifact.type === 'video' ? result.artifact.verifyPlatePath! : result.artifact.path!;

          let originalForCompare = paintingPath;
          let tempCropPath: string | null = null;
          if (result.cropSourceRoi) {
            tempCropPath = path.join(this.dirs.artifactsDir, `tmp-crop-${job.id}-${Date.now()}.png`);
            await sharp(paintingPath).extract(result.cropSourceRoi).png().toFile(tempCropPath);
            originalForCompare = tempCropPath;
          }

          job.progress = 68;
          this.broadcast({
            type: 'job.progress',
            id: job.id,
            lane: job.lane,
            progress: 68,
            nodeLabel: '素材质检 · 像素色差与尺寸核验',
          });

          try {
            qaReport = {
              ...(await verifyArtworkFidelity({
                originalPath: originalForCompare,
                renderedPath: inspectPath,
                roi: result.coreRoi,
              })),
              checkedAt: new Date().toISOString(),
            };
          } finally {
            if (tempCropPath) await rm(tempCropPath, { force: true }).catch(() => {});
          }
        }

        if (ac.signal.aborted) return;
        job.qa = qaReport;
        job.lane = 3;
        job.progress = 100;
        job.status = 'awaiting_review';
        job.nodeLabel = qaReport.summary;
        job.updatedAt = new Date().toISOString();
        await this.saveState();
        this.broadcast({ type: 'job.updated', job: this.getPublicJob(job) });
      } catch (err) {
        if (ac.signal.aborted) return;
        const msg = err instanceof Error ? err.message : '执行失败';
        job.lane = 0;
        job.progress = 0;
        job.status = 'failed';
        job.error = msg;
        job.nodeLabel = msg;
        job.updatedAt = new Date().toISOString();
        await this.saveState();
        this.broadcast({ type: 'job.updated', job: this.getPublicJob(job) });
      } finally {
        this.runningJobs.delete(job.id);
        this.schedulePump();
      }
    })();
  }
}
