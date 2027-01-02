import { previousProof } from '../../shared/revision.ts';
import { create } from 'zustand';
import { canAutoSchedule, computeDepStatus, wouldCreateCycle } from '../../shared/dag.ts';
import type {
  ArtworkState,
  ComfyHealth,
  FrameStyleId,
  Job,
  JobKind,
  JobLane,
  MainPresetId,
  RoomIndex,
  StudioRuntimeMode,
} from '../../shared/types.ts';
import * as api from '../api/client.ts';
import { clearCloudState, loadCloudState, prepareArtworkUpload, saveCloudState } from './cloudDb.ts';

export type WorkspaceView = 'kanban' | 'board' | 'desks' | 'dag' | 'crew';
export type ModalId =
  | null
  | 'new-job'
  | 'review'
  | 'artwork'
  | 'search'
  | 'settings'
  | 'more';

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

const DEFAULT_ARTWORK: ArtworkState = {
  custom: false,
  title: '鹤舞朝阳',
  filename: 'hewu.jpg',
  previewUrl: '/api/artwork/current',
  updatedAt: new Date().toISOString(),
};

function enrichJobs(jobs: Job[]): Job[] {
  return jobs.map((job) => {
    const { depStatus, blockedBy } = computeDepStatus(jobs, job.id);
    return {
      ...job,
      depStatus,
      blockedBy,
    };
  });
}

// A dispatch response is a pre-execution snapshot. An SSE update may
// already have advanced this job while the HTTP response was in flight.
function mergeDispatchJob(current: Job[], before: Job[], result: Job): Job[] {
  const startedWith = before.find(j => j.id === result.id);
  const now = current.find(j => j.id === result.id);
  if (!startedWith || !now || now.updatedAt !== startedWith.updatedAt ||
    now.status !== startedWith.status || now.lane !== startedWith.lane) return current;
  return enrichJobs(current.map(j => j.id === result.id ? result : j));
}

let sseCleanup: (() => void) | null = null;
const cloudActiveRuns = new Map<number, AbortController>();
let cloudQueue: number[] = [];
let cloudGeneration = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

interface StudioStore {
  initialized: boolean;
  loading: boolean;
  mode: StudioRuntimeMode;
  autoSchedule: boolean;
  artwork: ArtworkState;
  jobs: Job[];
  comfy: ComfyHealth | null;
  activeView: WorkspaceView;
  crewDemo: boolean;
  crewPaint: boolean;
  filterKind: JobKind | null;
  mobileLane: JobLane;
  sidebarOpen: boolean;
  selectedJobId: number | null;
  activeModal: ModalId;
  toast: ToastNotice | null;
  recentApprovedIds: number[];
  startingComfy: boolean;

  setActiveView: (view: WorkspaceView, demo?: boolean, paint?: boolean) => void;
  setFilterKind: (kind: JobKind | null) => void;
  setMobileLane: (lane: JobLane) => void;
  setSidebarOpen: (open: boolean) => void;
  openJobDetail: (id: number | null) => void;
  openModal: (modal: ModalId) => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
  clearToast: () => void;

  bootstrap: () => Promise<void>;
  refreshState: () => Promise<void>;
  createJob: (input: {
    title: string;
    kind: JobKind;
    room?: RoomIndex;
    size?: number;
    duration?: number;
    callout?: string;
    frameStyle?: FrameStyleId;
    preset?: MainPresetId;
    note?: string;
    dependsOn?: number[];
    runNow?: boolean;
  }) => Promise<Job | null>;
  updateJob: (id: number, patch: Partial<Job>) => Promise<Job | null>;
  connectDependencies: (sourceId: number, targetId: number) => Promise<void>;
  removeDependency: (sourceId: number, targetId: number) => Promise<void>;
  runJob: (id: number) => Promise<void>;
  cancelJob: (id: number) => Promise<void>;
  approveJob: (id: number) => Promise<void>;
  rejectJob: (id: number, reason: string, rerun: boolean) => Promise<void>;
  approveAll: () => Promise<void>;
  runPendingQueue: () => Promise<void>;
  toggleAutoSchedule: () => Promise<void>;
  uploadArtwork: (file: File) => Promise<void>;
  resetArtwork: () => Promise<void>;
  exportApprovedZip: () => Promise<void>;
  resetWorkspace: () => Promise<void>;
  refreshComfy: () => Promise<void>;
  startLocalComfy: () => Promise<void>;
}

export const useStudioStore = create<StudioStore>((set, get) => {
  const persistCloud = () => {
    const s = get();
    if (s.mode !== 'vercel-cloud') return;
    void saveCloudState({
      autoSchedule: s.autoSchedule,
      artwork: s.artwork,
      jobs: s.jobs,
      updatedAt: new Date().toISOString(),
    });
  };

  const flashApproved = (id: number) => {
    set((s) => ({
      recentApprovedIds: s.recentApprovedIds.includes(id)
        ? s.recentApprovedIds
        : [...s.recentApprovedIds, id],
    }));
    setTimeout(() => {
      set((s) => ({ recentApprovedIds: s.recentApprovedIds.filter((x) => x !== id) }));
    }, 1800);
  };

  const pumpCloudQueue = () => {
    const s = get();
    if (s.mode !== 'vercel-cloud') return;
    const MAX_CONCURRENCY = 2;

    if (s.autoSchedule) {
      for (const job of s.jobs) {
        if (
          canAutoSchedule(job) &&
          (job.blockedBy?.length ?? 0) === 0 &&
          !cloudActiveRuns.has(job.id) &&
          !cloudQueue.includes(job.id)
        ) {
          cloudQueue.push(job.id);
        }
      }
    }

    // Reflect pending cloud slots in the public queue just like the local scheduler.
    if (cloudQueue.some(id=>s.jobs.find(job=>job.id===id)?.status!=='queued')) {
      set(st=>({jobs:st.jobs.map(j=>cloudQueue.includes(j.id)?{...j,status:'queued',nodeLabel:'排队中'}:j)}));
    }
    while (cloudActiveRuns.size < MAX_CONCURRENCY && cloudQueue.length > 0) {
      const nextId = cloudQueue.shift()!;
      const cur = get().jobs.find((j) => j.id === nextId);
      if (!cur || cur.lane >= 3) continue;
      if (cur.blockedBy?.length) {
        set(st=>({jobs:st.jobs.map(j=>j.id===nextId?{...j,status:'idle',nodeLabel:'等待前置'}:j)}));
        continue;
      }
      void executeCloudJob(nextId);
    }
  };

  const executeCloudJob = async (id: number) => {
    const startState = get();
    const job = startState.jobs.find((j) => j.id === id);
    if (!job || cloudActiveRuns.has(id)) return;
    const ac = new AbortController();
    const runGen = cloudGeneration;
    cloudActiveRuns.set(id, ac);

    const isStale = () => ac.signal.aborted || runGen !== cloudGeneration;

    const setJobFields = (patch: Partial<Job>) => {
      if (isStale()) return;
      set((st) => ({
        jobs: enrichJobs(st.jobs.map((j) => (j.id === id ? { ...j, ...patch, updatedAt: new Date().toISOString() } : j))),
      }));
    };

    setJobFields({
      lane: 1,
      progress: 0,
      status: 'running',
      nodeLabel: '已提交云端渲染，等待结果',
      error: null,
      queued: false,
    });

    try {
      const stateNow = get();
      const refCandidate =
        job.kind === 4
          ? stateNow.jobs.find((j) => j.kind !== 4 && j.artifact?.url && j.coreRoi)
          : undefined;
      const result = await api.renderCloudJob(
        {
          job: {
            id: job.id,
            title: job.title,
            kind: job.kind,
            room: job.room,
            size: job.size,
            duration: job.duration,
            callout: job.callout,
            frameStyle: job.frameStyle,
            preset: job.preset,
            note: job.note,
          },
          artworkDataUrl: stateNow.artwork.custom ? stateNow.artwork.dataUrl ?? null : null,
          artworkTitle: stateNow.artwork.title,
          referenceDataUrl: refCandidate?.artifact?.url?.startsWith('data:') ? refCandidate.artifact.url : null,
          referenceCoreRoi: refCandidate?.coreRoi ?? null,
          referenceTitle: refCandidate?.title,
        },
        ac.signal,
      );

      if (isStale()) return;
      setJobFields({
        lane: 3,
        progress: 100,
        status: 'awaiting_review',
        nodeLabel: result.qa.passed
          ? `保真 ${result.qa.fidelityScore} 分 · 待审核`
          : `保真警告 (${result.qa.fidelityScore} 分)`,
        previousProof: previousProof(job,result.artifact),
        artifact: result.artifact,
        coreRoi: result.coreRoi,
        qa: result.qa,
        lastRun: result.lastRun,
        runCount: (job.runCount || 0) + 1,
        error: null,
      });
      persistCloud();
      get().showToast(`「${job.title}」已完成生成，进入待审核`, 'success');
    } catch (err) {
      if (isStale()) return;
      const message = err instanceof Error ? err.message : '云端渲染失败';
      setJobFields({
        lane: 0,
        progress: 0,
        status: 'failed',
        nodeLabel: '执行失败',
        error: message,
      });
      persistCloud();
      get().showToast(`「${job.title}」失败：${message}`, 'error');
    } finally {
      if (cloudActiveRuns.get(id) === ac) {
        cloudActiveRuns.delete(id);
      }
      if (runGen === cloudGeneration) {
        pumpCloudQueue();
      }
    }
  };

  return {
    initialized: false,
    loading: true,
    mode: 'local',
    autoSchedule: false,
    artwork: DEFAULT_ARTWORK,
    jobs: [],
    comfy: null,
    activeView: (() => {
      const view = typeof window === 'undefined' ? null : new URLSearchParams(location.search).get('view');
      return view === 'crew' || view === 'kanban' || view === 'desks' || view === 'dag' ? view : 'board';
    })(),
    crewDemo: typeof window !== 'undefined' && ['demo','paint'].some(key=>new URLSearchParams(window.location.search).get(key)==='1'),
    crewPaint: typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('paint') === '1',
    filterKind: null,
    mobileLane: 3,
    sidebarOpen: false,
    selectedJobId: null,
    activeModal: null,
    toast: null,
    recentApprovedIds: [],
    startingComfy: false,

    setActiveView: (activeView, demo, paint) => {
      const crewPaint = activeView === 'crew' && Boolean(paint);
      const crewDemo = activeView === 'crew' && (crewPaint || (demo ?? !get().jobs.some(j => j.lane === 1 || j.lane === 2 || j.status === 'queued')));
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (activeView === 'board') url.searchParams.delete('view');
        else url.searchParams.set('view',activeView);
        if (activeView !== 'board') {
          url.searchParams.delete('job');
          url.searchParams.delete('peers');
        }
        if (activeView !== 'crew') {
          url.searchParams.delete('follow');
          url.searchParams.delete('wide');
        }
        if (crewPaint) url.searchParams.set('paint', '1');
        else url.searchParams.delete('paint');
        if (crewDemo) url.searchParams.set('demo', '1');
        else url.searchParams.delete('demo');
        window.history.replaceState(window.history.state, '', url);
      }
      set({ activeView, crewDemo, crewPaint });
    },
    setFilterKind: (filterKind) => set({ filterKind }),
    setMobileLane: (mobileLane) => set({ mobileLane }),
    setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
    openJobDetail: (selectedJobId) => set({ selectedJobId }),
    openModal: (activeModal) => set({ activeModal }),

    showToast: (text, tone = 'info') => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toast: { id: Date.now(), text, tone } });
      toastTimer = setTimeout(() => {
        set({ toast: null });
      }, 3600);
    },
    clearToast: () => set({ toast: null }),

    bootstrap: async () => {
      if (get().initialized) return;
      set({ loading: true });
      try {
        const remote = await api.fetchStudioState();
        if (remote.mode === 'vercel-cloud') {
          const cached = await loadCloudState();
          const hydratedJobs = cached?.jobs?.length
            ? cached.jobs.map((j) =>
                j.lane === 1 || j.lane === 2 || j.status === 'queued'
                  ? { ...j, queued:false, lane: 0 as JobLane, progress: 0, status: 'idle', nodeLabel: '等待重新执行' }
                  : j,
              )
            : remote.jobs;

          set({
            initialized: true,
            loading: false,
            mode: 'vercel-cloud',
            autoSchedule: cached?.autoSchedule ?? remote.autoSchedule,
            artwork: cached?.artwork ?? remote.artwork,
            jobs: enrichJobs(hydratedJobs),
            comfy: remote.comfy,
          });
          return;
        }

        // Local mode with real SSE
        set({
          initialized: true,
          loading: false,
          mode: 'local',
          autoSchedule: remote.autoSchedule,
          artwork: remote.artwork,
          jobs: enrichJobs(remote.jobs),
          comfy: remote.comfy,
        });

        if (sseCleanup) sseCleanup();
        sseCleanup = api.subscribeStudioEvents((ev) => {
          if (ev.type === 'comfy.status' && ev.comfy) {
            set({ comfy: ev.comfy });
          } else if (ev.type === 'orchestrator.mode' && typeof ev.autoSchedule === 'boolean') {
            set({ autoSchedule: ev.autoSchedule });
          } else if (ev.type === 'artwork.updated' && ev.artwork) {
            set({ artwork: ev.artwork });
          } else if (ev.type === 'job.progress' && ev.id) {
            set((st) => ({
              jobs: st.jobs.map((j) =>
                j.id === ev.id
                  ? {
                      ...j,
                      lane: ev.lane ?? j.lane,
                      progress: ev.progress ?? j.progress,
                      nodeLabel: ev.nodeLabel ?? j.nodeLabel,
                    }
                  : j,
              ),
            }));
          } else if ((ev.type === 'job.updated' || ev.type === 'job.created') && ev.job) {
            const incoming = ev.job;
            const prev = get().jobs.find((j) => j.id === incoming.id);
            if (prev && prev.lane !== 4 && incoming.lane === 4) {
              flashApproved(incoming.id);
            }
            set((st) => {
              const exists = st.jobs.some((j) => j.id === incoming.id);
              const nextList = exists
                ? st.jobs.map((j) => (j.id === incoming.id ? incoming : j))
                : [...st.jobs, incoming];
              return { jobs: enrichJobs(nextList) };
            });
          } else if (ev.type === 'state.sync' && ev.jobs) {
            set({
              jobs: enrichJobs(ev.jobs),
              ...(ev.artwork ? { artwork: ev.artwork } : {}),
            });
          }
        });
      } catch (err) {
        set({ initialized: true, loading: false });
        get().showToast(err instanceof Error ? err.message : '初始化工作台失败', 'error');
      }
    },

    refreshState: async () => {
      const remote = await api.fetchStudioState();
      if (remote.mode === 'local') {
        set({
          autoSchedule: remote.autoSchedule,
          artwork: remote.artwork,
          jobs: enrichJobs(remote.jobs),
          comfy: remote.comfy,
        });
      } else {
        set({ comfy: remote.comfy });
      }
    },

    createJob: async (input) => {
      const s = get();
      try {
        if (s.mode === 'local') {
          const { job } = await api.createLocalJob(input);
          set((st) => ({
            jobs: enrichJobs([...st.jobs.filter((j) => j.id !== job.id), job]),
          }));
          get().showToast(`已创建任务 #${job.id}「${job.title}」`, 'success');
          return job;
        }

        const nextId = Math.max(1000, ...s.jobs.map((j) => j.id)) + 1;
        const cleanDeps = [...new Set((input.dependsOn ?? []).filter((d) => s.jobs.some((j) => j.id === d)))];
        const newJob: Job = {
          id: nextId,
          title: input.title.trim(),
          kind: input.kind,
          lane: 0,
          room: input.room ?? 0,
          size: input.size ?? 44,
          duration: input.duration ?? 15,
          callout: (input.callout ?? '非遗麦秆画').trim() || '非遗麦秆画',
          frameStyle: input.frameStyle ?? 'walnut',
          preset: input.preset ?? 'studio',
          note: (input.note ?? '').trim(),
          dependsOn: cleanDeps,
          progress: 0,
          status: 'idle',
          nodeLabel: '等待调度',
          error: null,
          artifact: null,
          coreRoi: null,
          qa: null,
          lastRun: null,
          runCount: 0,
          approvedAt: null,
          updatedAt: new Date().toISOString(),
        };
        set((st) => ({ jobs: enrichJobs([...st.jobs, newJob]) }));
        persistCloud();
        get().showToast(`已创建任务 #${newJob.id}「${newJob.title}」`, 'success');
        if (input.runNow) {
          void get().runJob(newJob.id);
        }
        return newJob;
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '创建任务失败', 'error');
        return null;
      }
    },

    updateJob: async (id, patch) => {
      const s = get();
      const target = s.jobs.find((j) => j.id === id);
      if (!target) return null;

      if (patch.dependsOn !== undefined) {
        if (wouldCreateCycle(s.jobs, id, patch.dependsOn)) {
          get().showToast('不能设置自身或形成循环的前置依赖', 'error');
          return null;
        }
      }

      try {
        if (s.mode === 'local') {
          const { job } = await api.updateLocalJob(id, patch);
          set((st) => ({
            jobs: enrichJobs(st.jobs.map((j) => (j.id === id ? job : j))),
          }));
          get().showToast(`已保存「${job.title}」参数`, 'success');
          return job;
        }

        const kindChanged = patch.kind !== undefined && patch.kind !== target.kind;
        const paramChanged =
          (patch.title !== undefined && patch.title !== target.title) ||
          kindChanged ||
          (patch.room !== undefined && patch.room !== target.room) ||
          (patch.size !== undefined && patch.size !== target.size) ||
          (patch.duration !== undefined && patch.duration !== target.duration) ||
          (patch.callout !== undefined && patch.callout !== target.callout) ||
          (patch.frameStyle !== undefined && patch.frameStyle !== target.frameStyle) ||
          (patch.preset !== undefined && patch.preset !== target.preset) ||
          (patch.note !== undefined && patch.note !== target.note);

        const nextJob: Job = {
          ...target,
          ...patch,
          ...(kindChanged ? { previousProof: null, artifact: null, qa: null, coreRoi: null } : {}),
          ...(target.lane === 4 && paramChanged
            ? { lane: 3 as JobLane, status: 'modified_needs_review', approvedAt: null }
            : {}),
          updatedAt: new Date().toISOString(),
        };
        set((st) => ({
          jobs: enrichJobs(st.jobs.map((j) => (j.id === id ? nextJob : j))),
        }));
        persistCloud();
        get().showToast(
          target.lane === 4 && paramChanged
            ? `参数已变更，「${nextJob.title}」退回待审核`
            : `已保存「${nextJob.title}」参数`,
          'success',
        );
        return nextJob;
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '更新任务失败', 'error');
        return null;
      }
    },

    connectDependencies: async (sourceId, targetId) => {
      const s = get();
      const target = s.jobs.find((j) => j.id === targetId);
      if (!target) return;
      if (target.dependsOn.includes(sourceId)) return;
      const nextDeps = [...target.dependsOn, sourceId];
      if (wouldCreateCycle(s.jobs, targetId, nextDeps)) {
        get().showToast(`无法连线 #${sourceId} → #${targetId}：会形成循环依赖`, 'error');
        return;
      }
      await get().updateJob(targetId, { dependsOn: nextDeps });
    },

    removeDependency: async (sourceId, targetId) => {
      const target = get().jobs.find((j) => j.id === targetId);
      if (!target) return;
      const nextDeps = target.dependsOn.filter((d) => d !== sourceId);
      await get().updateJob(targetId, { dependsOn: nextDeps });
    },

    runJob: async (id) => {
      const s = get();
      const job = s.jobs.find((j) => j.id === id);
      if (!job) return;
      try {
        if (s.mode === 'local') {
          const { job: updated } = await api.runLocalJob(id);
          set(st => ({ jobs: mergeDispatchJob(st.jobs, s.jobs, updated) }));
          get().showToast(`已提交「${job.title}」至本地 ComfyUI 队列`, 'info');
          return;
        }
        if ((job.blockedBy?.length ?? 0) > 0) {
          get().showToast(`前置任务 #${job.blockedBy!.join(', #')} 尚未完成`, 'error');
          return;
        }
        // Reset lane to 0 ('queued') when re-running an already-generated job (lane 3/4) so pumpCloudQueue executes it cleanly
        set((st) => ({
          jobs: enrichJobs(
            st.jobs.map((j) =>
              j.id === id
                ? {
                    ...j,
                    lane: 0 as JobLane,
                    progress: 0,
                    status: 'queued',
                    error: null,
                    approvedAt: null,
                    nodeLabel: '排队等待云端渲染…',
                  }
                : j,
            ),
          ),
        }));
        if (!cloudQueue.includes(id) && !cloudActiveRuns.has(id)) {
          cloudQueue.push(id);
        }
        pumpCloudQueue();
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '提交生成失败', 'error');
      }
    },

    cancelJob: async (id) => {
      const s = get();
      try {
        if (s.mode === 'local') {
          const { job } = await api.cancelLocalJob(id);
          set((st) => ({
            jobs: enrichJobs(st.jobs.map((j) => (j.id === id ? job : j))),
          }));
          get().showToast(`已取消任务 #${id}`, 'info');
          return;
        }
        cloudQueue = cloudQueue.filter((q) => q !== id);
        const activeCtrl = cloudActiveRuns.get(id);
        if (activeCtrl) {
          activeCtrl.abort();
          cloudActiveRuns.delete(id);
        }
        set((st) => ({
          jobs: enrichJobs(
            st.jobs.map((j) =>
              j.id === id ? { ...j, lane: 0 as JobLane, progress: 0, status: 'cancelled', nodeLabel: '已取消' } : j,
            ),
          ),
        }));
        persistCloud();
        get().showToast(`已取消任务 #${id}`, 'info');
        pumpCloudQueue();
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '取消失败', 'error');
      }
    },

    approveJob: async (id) => {
      const s = get();
      const job = s.jobs.find((j) => j.id === id);
      if (!job) return;
      try {
        if (s.mode === 'local') {
          const { job: updated } = await api.approveLocalJob(id);
          flashApproved(id);
          set((st) => ({
            jobs: enrichJobs(st.jobs.map((j) => (j.id === id ? updated : j))),
          }));
          get().showToast(`已采用「${updated.title}」`, 'success');
          return;
        }
        if (!job.artifact) {
          get().showToast('请先生成成品后再采用', 'error');
          return;
        }
        flashApproved(id);
        set((st) => ({
          jobs: enrichJobs(
            st.jobs.map((j) =>
              j.id === id
                ? {
                    ...j,
                    lane: 4 as JobLane,
                    progress: 100,
                    status: 'approved',
                    approvedAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  }
                : j,
            ),
          ),
        }));
        persistCloud();
        get().showToast(`已采用「${job.title}」`, 'success');
        pumpCloudQueue();
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '采用失败', 'error');
      }
    },

    rejectJob: async (id, reason, rerun) => {
      const s = get();
      try {
        if (s.mode === 'local') {
          const { job } = await api.rejectLocalJob(id, { reason, rerun });
          set(st => ({ jobs: mergeDispatchJob(st.jobs, s.jobs, job) }));
          get().showToast(rerun ? '已退回并重新排队生成' : '已退回至待制作', 'info');
          return;
        }
        set((st) => ({
          jobs: enrichJobs(
            st.jobs.map((j) =>
              j.id === id
                ? {
                    ...j,
                    lane: 0 as JobLane,
                    progress: 0,
                    status: 'rework',
                    note: reason.trim()
                      ? `${j.note}\n[审核意见] ${reason.trim()}`.slice(0, 240)
                      : j.note,
                    approvedAt: null,
                    nodeLabel: '等待重做',
                  }
                : j,
            ),
          ),
        }));
        persistCloud();
        if (rerun) {
          void get().runJob(id);
        }
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '退回失败', 'error');
      }
    },

    approveAll: async () => {
      const s = get();
      try {
        if (s.mode === 'local') {
          const res = await api.approveAllLocalJobs();
          for (const j of res.jobs) flashApproved(j.id);
          await get().refreshState();
          get().showToast(`已批量采用 ${res.approvedCount} 项方案`, 'success');
          return;
        }
        const candidates = s.jobs.filter((j) => j.lane === 3 && j.artifact);
        if (candidates.length === 0) {
          get().showToast('当前没有可采用的待审核成品', 'info');
          return;
        }
        for (const c of candidates) flashApproved(c.id);
        set((st) => ({
          jobs: enrichJobs(
            st.jobs.map((j) =>
              j.lane === 3 && j.artifact
                ? { ...j, lane: 4 as JobLane, status: 'approved', approvedAt: new Date().toISOString() }
                : j,
            ),
          ),
        }));
        persistCloud();
        get().showToast(`已批量采用 ${candidates.length} 项方案`, 'success');
        pumpCloudQueue();
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '批量采用失败', 'error');
      }
    },

    runPendingQueue: async () => {
      const s = get();
      try {
        if (s.mode === 'local') {
          const res = await api.runLocalQueue();
          if (res.state) {
            set(st => ({
              autoSchedule: res.state.autoSchedule,
              jobs: st.jobs === s.jobs ? enrichJobs(res.state.jobs) : st.jobs,
            }));
          }
          const startedCount = Array.isArray(res.started) ? res.started.length : 0;
          get().showToast(
            startedCount > 0 ? `已按 DAG 调度 ${startedCount} 项待制作任务` : '当前无可立即调度的任务（可能被前置依赖阻塞）',
            startedCount > 0 ? 'success' : 'info',
          );
          return;
        }
        const ready = s.jobs.filter(
          (j) => canAutoSchedule(j) && !j.blockedBy?.length && !cloudActiveRuns.has(j.id) && !cloudQueue.includes(j.id),
        );
        if (ready.length === 0) {
          get().showToast('当前没有可立即调度的待制作任务', 'info');
          return;
        }
        for (const r of ready) {
          if (!cloudQueue.includes(r.id)) cloudQueue.push(r.id);
        }
        get().showToast(`已按 DAG 调度 ${ready.length} 项云端任务`, 'success');
        pumpCloudQueue();
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '调度失败', 'error');
      }
    },

    toggleAutoSchedule: async () => {
      const s = get();
      const next = !s.autoSchedule;
      try {
        if (s.mode === 'local') {
          await api.setLocalOrchestratorMode(next);
          set({ autoSchedule: next });
        } else {
          set({ autoSchedule: next });
          persistCloud();
          if (next) pumpCloudQueue();
        }
        get().showToast(next ? '已开启 Orca 自动编排调度' : '已切换为手动触发调度', 'info');
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '切换失败', 'error');
      }
    },

    uploadArtwork: async (file) => {
      const s = get();
      try {
        const prepared = await prepareArtworkUpload(file, 1100);
        if (s.mode === 'local') {
          const { artwork } = await api.uploadLocalArtwork(file.name, prepared.dataUrl);
          set({ artwork });
          get().showToast(`已锁定新画芯「${artwork.title}」`, 'success');
          return;
        }
        const title = file.name.replace(/\.[^.]+$/, '') || '自定义麦秆画';
        const artwork: ArtworkState = {
          custom: true,
          title,
          filename: file.name,
          width: prepared.width,
          height: prepared.height,
          previewUrl: prepared.dataUrl,
          dataUrl: prepared.dataUrl,
          updatedAt: new Date().toISOString(),
        };
        set({ artwork });
        persistCloud();
        get().showToast(`已锁定新画芯「${title}」，后续渲染自动使用此原作`, 'success');
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '上传画芯失败', 'error');
      }
    },

    resetArtwork: async () => {
      const s = get();
      try {
        if (s.mode === 'local') {
          const { artwork } = await api.resetLocalArtwork();
          set({ artwork });
          get().showToast('已恢复默认原作「鹤舞朝阳」', 'info');
          return;
        }
        set({ artwork: { ...DEFAULT_ARTWORK, updatedAt: new Date().toISOString() } });
        persistCloud();
        get().showToast('已恢复默认原作「鹤舞朝阳」', 'info');
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '恢复默认画芯失败', 'error');
      }
    },

    exportApprovedZip: async () => {
      const s = get();
      const approved = s.jobs.filter((j) => j.lane === 4 && j.artifact?.url);
      if (approved.length === 0) {
        get().showToast('暂无已采用成品，请先生成并采用方案', 'error');
        return;
      }
      try {
        let blob: Blob;
        if (s.mode === 'local') {
          const res = await fetch('/api/export');
          if (!res.ok) {
            const err = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(err.error || '导出失败');
          }
          blob = await res.blob();
        } else {
          blob = await api.exportCloudZip({
            project: s.artwork.title || '鹤舞朝阳',
            items: approved.map((j) => ({
              id: j.id,
              title: j.title,
              filename: j.artifact!.filename || `${j.id}_${j.title}.jpg`,
              url: j.artifact!.url,
              qa: j.qa,
              workflow: j.lastRun?.workflowName ?? null,
            })),
          });
        }
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `${s.artwork.title || '鹤舞朝阳'}-已采用交付包.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
        get().showToast(`已打包导出 ${approved.length} 项已采用成品 ZIP`, 'success');
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '导出 ZIP 失败', 'error');
      }
    },

    resetWorkspace: async () => {
      const s = get();
      try {
        if (s.mode === 'local') {
          const next = await api.resetLocalWorkspace();
          set({
            autoSchedule: next.autoSchedule,
            artwork: next.artwork,
            jobs: enrichJobs(next.jobs),
            selectedJobId: null,
          });
        } else {
          cloudGeneration += 1;
          for (const ac of cloudActiveRuns.values()) ac.abort();
          cloudActiveRuns.clear();
          await clearCloudState();
          cloudQueue = [];
          const remote = await api.fetchStudioState();
          set({
            autoSchedule: remote.autoSchedule,
            artwork: remote.artwork,
            jobs: enrichJobs(remote.jobs),
            selectedJobId: null,
          });
        }
        get().showToast('已重置工作台至初始 10 项麦秆画任务', 'info');
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '重置失败', 'error');
      }
    },

    refreshComfy: async () => {
      try {
        const comfy = await api.fetchComfyStatus();
        set({ comfy });
      } catch {
        // ignore
      }
    },

    startLocalComfy: async () => {
      set({ startingComfy: true });
      try {
        const comfy = await api.requestStartLocalComfy();
        set({ comfy, startingComfy: false });
        get().showToast(comfy.online ? '本地 ComfyUI 已启动就绪' : 'ComfyUI 启动超时，请检查日志', comfy.online ? 'success' : 'error');
      } catch (err) {
        set({ startingComfy: false });
        get().showToast(err instanceof Error ? err.message : '启动失败', 'error');
      }
    },
  };
});
