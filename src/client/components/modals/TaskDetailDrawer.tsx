import {
  Check,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  Link2,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Square,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  CATEGORIES,
  FRAME_STYLES,
  MAIN_PRESETS,
  MEMBERS,
  ROOMS,
  STAGES,
  workerIndexForJob,
} from '../../../shared/constants.ts';
import { wouldCreateCycle } from '../../../shared/dag.ts';
import type {
  ArtworkState,
  FrameStyleId,
  Job,
  JobKind,
  MainPresetId,
  RoomIndex,
  StudioRuntimeMode,
  WorkflowRun,
} from '../../../shared/types.ts';
import { fetchLocalJobWorkflow } from '../../api/client.ts';
import { AgentBot } from '../icons/AgentBot.tsx';
import { VisualPreview } from '../preview/VisualPreview.tsx';
import { ResponsiveSheet } from './ResponsiveSheet.tsx';

const ComfyNodeGraph = lazy(() => import('../graph/ComfyNodeGraph.tsx'));

export interface TaskDetailDrawerProps {
  job: Job;
  allJobs: Job[];
  artwork: ArtworkState;
  mode: StudioRuntimeMode;
  onClose: () => void;
  onSave: (id: number, patch: Partial<Job>) => Promise<Job | null>;
  onRun: (id: number) => Promise<void>;
  onCancel: (id: number) => Promise<void>;
  onApprove: (id: number) => Promise<void>;
  onReject: (id: number, note: string, rerun: boolean) => Promise<void>;
}

type PreviewTab = 'real' | 'draft' | 'graph';

export function TaskDetailDrawer({
  job,
  allJobs,
  artwork,
  mode,
  onClose,
  onSave,
  onRun,
  onCancel,
  onApprove,
  onReject,
}: TaskDetailDrawerProps) {
  const [tab, setTab] = useState<PreviewTab>(job.artifact ? 'real' : 'draft');
  const [title, setTitle] = useState(job.title);
  const [kind, setKind] = useState<JobKind>(job.kind);
  const [room, setRoom] = useState<RoomIndex>(job.room);
  const [size, setSize] = useState(job.size);
  const [duration, setDuration] = useState(job.duration);
  const [callout, setCallout] = useState(job.callout);
  const [frameStyle, setFrameStyle] = useState<FrameStyleId>(job.frameStyle);
  const [preset, setPreset] = useState<MainPresetId>(job.preset);
  const [note, setNote] = useState(job.note);
  const [dependsOn, setDependsOn] = useState<number[]>(job.dependsOn);
  const [fullWorkflowRun, setFullWorkflowRun] = useState<WorkflowRun | null>(job.lastRun ?? null);
  const [saving, setSaving] = useState(false);

  // Sync when switching to another job or when job finishes running
  useEffect(() => {
    setTitle(job.title);
    setKind(job.kind);
    setRoom(job.room);
    setSize(job.size);
    setDuration(job.duration);
    setCallout(job.callout);
    setFrameStyle(job.frameStyle);
    setPreset(job.preset);
    setNote(job.note);
    setDependsOn(job.dependsOn);
    setFullWorkflowRun(job.lastRun ?? null);
  }, [job.id, job.updatedAt]);

  // In local mode, fetch full ComfyUI Workflow Graph JSON when user opens the node-graph tab
  useEffect(() => {
    if (tab !== 'graph') return;
    if (fullWorkflowRun?.graph) return;
    if (mode !== 'local' || !job.lastRun) return;
    let active = true;
    void fetchLocalJobWorkflow(job.id)
      .then((res) => {
        if (active && res.lastRun) setFullWorkflowRun(res.lastRun);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tab, mode, job.id, job.lastRun, fullWorkflowRun?.graph]);

  const draftPreviewJob: Job = useMemo(
    () => ({
      ...job,
      title,
      kind,
      room,
      size,
      duration,
      callout,
      frameStyle,
      preset,
      note,
      dependsOn,
    }),
    [job, title, kind, room, size, duration, callout, frameStyle, preset, note, dependsOn],
  );

  const member = MEMBERS[workerIndexForJob(draftPreviewJob)] ?? MEMBERS[1]!;
  const isWorking = job.lane === 1 || job.lane === 2;
  const blockedCount = job.blockedBy?.length ?? 0;

  const isDirty =
    title.trim() !== job.title ||
    kind !== job.kind ||
    room !== job.room ||
    size !== job.size ||
    duration !== job.duration ||
    callout.trim() !== job.callout ||
    frameStyle !== job.frameStyle ||
    preset !== job.preset ||
    note.trim() !== job.note ||
    JSON.stringify([...dependsOn].sort()) !== JSON.stringify([...job.dependsOn].sort());

  const toggleDependency = (depId: number) => {
    const next = dependsOn.includes(depId)
      ? dependsOn.filter((x) => x !== depId)
      : [...dependsOn, depId];
    if (wouldCreateCycle(allJobs, job.id, next)) return;
    setDependsOn(next);
  };

  const commitEdits = async (): Promise<boolean> => {
    if (!isDirty) return true;
    setSaving(true);
    const updated = await onSave(job.id, {
      title: title.trim() || job.title,
      kind,
      room,
      size,
      duration,
      callout: callout.trim() || '非遗麦秆画',
      frameStyle,
      preset,
      note: note.trim(),
      dependsOn,
    });
    setSaving(false);
    return Boolean(updated);
  };

  const handleSaveAndRun = async () => {
    const ok = await commitEdits();
    if (!ok) return;
    await onRun(job.id);
  };

  const depCandidates = allJobs.filter((other) => other.id !== job.id);

  return (
    <ResponsiveSheet
      title={`#${job.id} ${job.title}`}
      subtitle={`${CATEGORIES[job.kind]} · ${STAGES[job.lane]} · 负责人 ${member.name}`}
      maxWidthClass="md:max-w-[1040px]"
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            {job.artifact?.url && (
              <a
                href={job.artifact.url}
                download={job.artifact.filename || `${job.id}_${job.title}.jpg`}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#383840] bg-[#222327] px-3 text-xs font-medium text-[#e4e4e7] transition hover:border-[#555] hover:text-white sm:flex-none sm:px-3.5"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>下载</span>
              </a>
            )}
            {job.lane === 3 && (
              <button
                type="button"
                onClick={() => {
                  const freshReason = note.trim() !== job.note.trim() ? note.trim() : '';
                  void onReject(job.id, freshReason, true);
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#6e463a] bg-[#2b1d19] px-3 text-xs font-medium text-[#f7b19c] transition hover:bg-[#382520] sm:flex-none sm:px-3.5"
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>退回重做</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isDirty && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void commitEdits()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#44444c] bg-[#26272c] px-3 text-xs font-semibold text-white transition hover:bg-[#313238] sm:px-3.5"
              >
                <Save className="h-4 w-4 shrink-0" />
                <span>保存</span>
              </button>
            )}

            {isWorking ? (
              <button
                type="button"
                onClick={() => void onCancel(job.id)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#8f4444] bg-[#361c1c] px-3.5 text-xs font-semibold text-[#ffb3b3] hover:bg-[#472323] sm:flex-none sm:px-4"
              >
                <Square className="h-3.5 w-3.5 shrink-0 fill-current" />
                <span>停止生成</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={blockedCount > 0 || saving}
                onClick={() => void handleSaveAndRun()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#ff7e17] px-3 text-xs font-semibold text-[#111] shadow-[0_4px_14px_rgba(255,126,23,0.3)] transition hover:bg-[#ff9138] disabled:opacity-45 sm:flex-none sm:px-4"
              >
                <Play className="h-4 w-4 shrink-0 fill-current" />
                <span className="truncate">{job.artifact ? '重新生成' : '提交生成'}</span>
              </button>
            )}

            {job.lane === 3 && job.artifact && (
              <button
                type="button"
                onClick={() => void onApprove(job.id)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#82d1af] px-3 text-xs font-bold text-[#0c1c14] shadow-[0_4px_14px_rgba(130,209,175,0.35)] transition hover:bg-[#99e0c1] sm:flex-none sm:px-4"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>采用方案</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Visual Preview / ComfyUI Node Graph + QA Fidelity */}
        <div className="flex flex-col gap-3 lg:col-span-7">
          {/* Preview Mode Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#2c2c31] bg-[#121315] p-1">
            {(
              [
                { id: 'real', label: job.artifact ? '实出成品' : '实出成品 (未生成)', icon: Eye },
                { id: 'draft', label: '实时参数草图', icon: Sliders },
                { id: 'graph', label: 'ComfyUI 节点画布', icon: Cpu },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition ${
                  tab === id
                    ? 'bg-[#28292e] text-white shadow'
                    : 'text-[#96969e] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          {/* Preview Canvas */}
          {tab === 'graph' ? (
            <Suspense
              fallback={
                <div className="flex h-[320px] items-center justify-center rounded-xl border border-[#2d2d32] bg-[#0e100f] text-xs text-[#8d8d95]">
                  正在加载 ComfyUI 节点连线画布…
                </div>
              }
            >
              <ComfyNodeGraph lastRun={fullWorkflowRun} />
            </Suspense>
          ) : (
            <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#303036] bg-[#0e1012] sm:aspect-[16/11]">
              <VisualPreview
                job={tab === 'draft' ? draftPreviewJob : job}
                artwork={artwork}
                preferReal={tab === 'real'}
                interactiveVideo
                showBadge
              />
            </div>
          )}

          {/* Quantified Artwork Fidelity Strip */}
          {job.qa && (
            <div
              className={`rounded-2xl border p-3.5 ${
                job.qa.passed
                  ? 'border-[#33664e] bg-[#14231c]'
                  : 'border-[#8f4444] bg-[#2a1717]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#82d1af]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>原作画芯保真质检：{job.qa.passed ? '通过' : '需复核'}</span>
                </div>
                <span className="font-mono text-sm font-bold text-white">
                  {job.qa.fidelityScore} / 100
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[#c7d7cf]">{job.qa.summary}</p>
              <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-[#9ab4a7]">
                <span>PSNR {job.qa.psnr} dB</span>
                <span>MAE {job.qa.meanAbsError}</span>
                <span>色差 Δ {job.qa.colorShift}</span>
                <span>分辨率 {job.qa.dimensions}</span>
              </div>
            </div>
          )}

          {/* Assigned Agent Banner */}
          <div className="flex items-center gap-3 rounded-xl border border-[#2a2a2f] bg-[#151618] px-3.5 py-2.5 text-xs">
            <AgentBot botId={member.botId} size={22} tileSize={36} active={isWorking} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-white">
                {member.name} · {member.role}
              </div>
              <div className="truncate text-[#92929c]">
                {job.error ? `错误：${job.error}` : job.nodeLabel || '就绪，修改参数后点击提交生成'}
              </div>
            </div>
            {job.runCount > 0 && (
              <span className="rounded-md bg-white/6 px-2 py-1 font-mono text-[11px] text-[#9e9ea6]">
                已运行 {job.runCount} 次
              </span>
            )}
          </div>
        </div>

        {/* Right: Parameters & Multi-dependency Editor */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Title */}
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#a4a4ac]">任务标题</span>
            <input
              type="text"
              maxLength={32}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#121315] px-3 text-sm text-white outline-none focus:border-[#82d1af]"
            />
          </label>

          {/* Workflow Category */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#a4a4ac]">所属工作流</span>
            <div className="grid grid-cols-3 gap-1.5">
              {CATEGORIES.map((cLabel, i) => {
                const k = i as JobKind;
                return (
                  <button
                    key={cLabel}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`min-h-[40px] rounded-xl border px-2 text-xs font-medium transition ${
                      kind === k
                        ? 'border-[#82d1af] bg-[#1b2e24] text-[#9ae6c6]'
                        : 'border-[#2e2e34] bg-[#141517] text-[#a6a6ae] hover:border-[#4b4b52]'
                    }`}
                  >
                    {cLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Image Preset (kind === 0) */}
          {kind === 0 && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#a4a4ac]">主图构图预设</span>
              <div className="grid grid-cols-1 gap-1.5">
                {MAIN_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPreset(p.id)}
                    className={`flex min-h-[40px] items-center justify-between rounded-xl border px-3 text-xs font-medium transition ${
                      preset === p.id
                        ? 'border-[#82d1af] bg-[#1b2e24] text-[#9ae6c6]'
                        : 'border-[#2e2e34] bg-[#141517] text-[#b4b4bc] hover:border-[#4c4c54]'
                    }`}
                  >
                    <span>{p.label}</span>
                    {preset === p.id && <Check className="h-3.5 w-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Frame Style (kind 0, 1, 3) */}
          {(kind === 0 || kind === 1 || kind === 3) && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#a4a4ac]">装裱画框样式</span>
              <div className="grid grid-cols-2 gap-1.5">
                {FRAME_STYLES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFrameStyle(f.id)}
                    className={`min-h-[40px] rounded-xl border px-3 text-xs font-medium transition ${
                      frameStyle === f.id
                        ? 'border-[#f2b476] bg-[#2e2216] text-[#ffd19c]'
                        : 'border-[#2e2e34] bg-[#141517] text-[#b4b4bc] hover:border-[#4c4c54]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Room Selector + Hanging Ratio (kind 1 or 3) */}
          {(kind === 1 || kind === 3) && (
            <>
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#a4a4ac]">室内挂画场景</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {ROOMS.map((rLabel, idx) => (
                    <button
                      key={rLabel}
                      type="button"
                      onClick={() => setRoom(idx as RoomIndex)}
                      className={`min-h-[40px] rounded-xl border px-2 text-xs font-medium transition ${
                        room === idx
                          ? 'border-[#82d1af] bg-[#1b2e24] text-[#9ae6c6]'
                          : 'border-[#2e2e34] bg-[#141517] text-[#b4b4bc] hover:border-[#4c4c54]'
                      }`}
                    >
                      {rLabel}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#a4a4ac]">挂画占墙比例</span>
                  <span className="font-mono text-[#82d1af]">{size}%</span>
                </div>
                <input
                  type="range"
                  min={32}
                  max={62}
                  value={size}
                  onChange={(e) => setSize(Number(e.target.value))}
                  className="h-2 w-full accent-[#82d1af]"
                />
              </label>
            </>
          )}

          {/* Callout Copy (kind 2 or 3) */}
          {(kind === 2 || kind === 3) && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#a4a4ac]">中文主卖点文案（不遮挡画芯）</span>
              <input
                type="text"
                maxLength={12}
                value={callout}
                onChange={(e) => setCallout(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#121315] px-3 text-sm text-white outline-none focus:border-[#82d1af]"
              />
            </label>
          )}

          {/* Video Duration (kind 3) */}
          {kind === 3 && (
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#a4a4ac]">成片时长</span>
                <span className="font-mono text-[#c0b0ff]">{duration} 秒</span>
              </div>
              <input
                type="range"
                min={10}
                max={30}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="h-2 w-full accent-[#9e87ff]"
              />
            </label>
          )}

          {/* Multi-select DAG Dependencies (fixing single-select truncation bug!) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#a4a4ac]">
                <Link2 className="h-3.5 w-3.5 text-[#f2b476]" />
                前置依赖任务（支持多选，自动防环）
              </span>
              {dependsOn.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDependsOn([])}
                  className="text-[11px] text-[#8d8d95] hover:text-white"
                >
                  清空
                </button>
              )}
            </div>
            <div className="flex max-h-[124px] flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[#2c2c32] bg-[#121315] p-2">
              {depCandidates.map((cand) => {
                const selected = dependsOn.includes(cand.id);
                const candidateNext = selected
                  ? dependsOn.filter((x) => x !== cand.id)
                  : [...dependsOn, cand.id];
                const cyclic = !selected && wouldCreateCycle(allJobs, job.id, candidateNext);
                return (
                  <button
                    key={cand.id}
                    type="button"
                    disabled={cyclic}
                    title={cyclic ? '选择此任务会形成循环依赖' : `${cand.title} (${STAGES[cand.lane]})`}
                    onClick={() => toggleDependency(cand.id)}
                    className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11.5px] font-medium transition ${
                      selected
                        ? 'border-[#f2b476] bg-[#302315] text-[#ffd19c]'
                        : cyclic
                          ? 'cursor-not-allowed border-[#26262b] bg-[#161618] text-[#55555d] line-through'
                          : 'border-[#2f2f35] bg-[#1a1b1f] text-[#b4b4bc] hover:border-[#4e4e58]'
                    }`}
                  >
                    <span className="font-mono text-[10.5px] opacity-75">#{cand.id}</span>
                    <span className="max-w-[110px] truncate">{cand.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Note */}
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#a4a4ac]">创作备注 / 退回修改说明</span>
            <textarea
              rows={2}
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：突出麦秆自然金色反光，文案不要压住鹤尾…"
              className="w-full resize-none rounded-xl border border-[#323238] bg-[#121315] p-3 text-xs leading-relaxed text-white outline-none focus:border-[#82d1af]"
            />
          </label>
        </div>
      </div>
    </ResponsiveSheet>
  );
}
