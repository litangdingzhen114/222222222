import { Link2, Play, Plus } from 'lucide-react';
import { useState } from 'react';
import { CATEGORIES, FRAME_STYLES, MAIN_PRESETS, ROOMS, SUGGESTIONS } from '../../../shared/constants.ts';
import type { FrameStyleId, Job, JobKind, MainPresetId, RoomIndex } from '../../../shared/types.ts';
import { ResponsiveSheet } from './ResponsiveSheet.tsx';

export interface NewJobModalProps {
  existingJobs: Job[];
  onClose: () => void;
  onCreate: (input: {
    title: string;
    kind: JobKind;
    room: RoomIndex;
    size: number;
    duration: number;
    callout: string;
    frameStyle: FrameStyleId;
    preset: MainPresetId;
    note: string;
    dependsOn: number[];
    runNow: boolean;
  }) => Promise<Job | null>;
}

export function NewJobModal({ existingJobs, onClose, onCreate }: NewJobModalProps) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<JobKind>(1);
  const [room, setRoom] = useState<RoomIndex>(2);
  const [size, setSize] = useState(44);
  const [duration, setDuration] = useState(15);
  const [callout, setCallout] = useState('非遗麦秆画');
  const [frameStyle, setFrameStyle] = useState<FrameStyleId>('walnut');
  const [preset, setPreset] = useState<MainPresetId>('studio');
  const [note, setNote] = useState(SUGGESTIONS[1] ?? '');
  const [dependsOn, setDependsOn] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const handleKindChange = (nextKind: JobKind) => {
    setKind(nextKind);
    setNote(SUGGESTIONS[nextKind] ?? '');
  };

  const toggleDep = (id: number) => {
    setDependsOn((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submit = async (runNow: boolean) => {
    const cleanTitle = title.trim() || `${CATEGORIES[kind]}方案`;
    setSubmitting(true);
    const created = await onCreate({
      title: cleanTitle,
      kind,
      room,
      size,
      duration,
      callout: callout.trim() || '非遗麦秆画',
      frameStyle,
      preset,
      note: note.trim(),
      dependsOn,
      runNow,
    });
    setSubmitting(false);
    if (created) onClose();
  };

  return (
    <ResponsiveSheet
      title="新建麦秆画制作任务"
      subtitle="选择工作流与前置依赖，提交后自动交由对应 Agent 与 ComfyUI / 云端引擎执行"
      maxWidthClass="md:max-w-[680px]"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submit(false)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#3d3d45] bg-[#24252a] px-4 text-xs font-semibold text-white hover:bg-[#2e3036]"
          >
            <Plus className="h-4 w-4" />
            仅加入待制作
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submit(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#ff7e17] px-4 text-xs font-semibold text-[#111] shadow-[0_4px_14px_rgba(255,126,23,0.3)] hover:bg-[#ff9138]"
          >
            <Play className="h-4 w-4 fill-current" />
            创建并立即生成
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[#a4a4ac]">任务标题</span>
          <input
            type="text"
            autoFocus
            maxLength={32}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：奶油客厅大尺寸鎏金框挂画"
            className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#121315] px-3.5 text-sm text-white outline-none focus:border-[#82d1af]"
          />
        </label>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[#a4a4ac]">工作流类型</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {CATEGORIES.map((c, idx) => (
              <button
                key={c}
                type="button"
                onClick={() => handleKindChange(idx as JobKind)}
                className={`min-h-[42px] rounded-xl border px-2 text-xs font-medium transition ${
                  kind === idx
                    ? 'border-[#82d1af] bg-[#1b2e24] text-[#9ae6c6]'
                    : 'border-[#2e2e34] bg-[#141517] text-[#b4b4bc] hover:border-[#4b4b52]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {kind === 0 && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#a4a4ac]">构图预设</span>
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as MainPresetId)}
                className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#121315] px-3 text-xs text-white outline-none focus:border-[#82d1af]"
              >
                {MAIN_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {(kind === 0 || kind === 1 || kind === 3) && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#a4a4ac]">画框样式</span>
              <select
                value={frameStyle}
                onChange={(e) => setFrameStyle(e.target.value as FrameStyleId)}
                className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#121315] px-3 text-xs text-white outline-none focus:border-[#82d1af]"
              >
                {FRAME_STYLES.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {(kind === 1 || kind === 3) && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#a4a4ac]">室内场景</span>
              <select
                value={room}
                onChange={(e) => setRoom(Number(e.target.value) as RoomIndex)}
                className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#121315] px-3 text-xs text-white outline-none focus:border-[#82d1af]"
              >
                {ROOMS.map((r, i) => (
                  <option key={r} value={i}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          )}

          {(kind === 1 || kind === 3) && (
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs text-[#a4a4ac]">
                <span>挂画尺寸比例</span>
                <span className="font-mono text-[#82d1af]">{size}%</span>
              </div>
              <input
                type="range"
                min={32}
                max={62}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                className="mt-2 h-2 w-full accent-[#82d1af]"
              />
            </label>
          )}

          {(kind === 2 || kind === 3) && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#a4a4ac]">主卖点标题</span>
              <input
                type="text"
                maxLength={12}
                value={callout}
                onChange={(e) => setCallout(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#323238] bg-[#121315] px-3 text-xs text-white outline-none focus:border-[#82d1af]"
              />
            </label>
          )}

          {kind === 3 && (
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs text-[#a4a4ac]">
                <span>短视频时长</span>
                <span className="font-mono text-[#c0b0ff]">{duration}s</span>
              </div>
              <input
                type="range"
                min={10}
                max={30}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="mt-2 h-2 w-full accent-[#9e87ff]"
              />
            </label>
          )}
        </div>

        {/* Multi-select dependencies */}
        <div className="space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#a4a4ac]">
            <Link2 className="h-3.5 w-3.5 text-[#f2b476]" />
            前置依赖（可多选，等待前置任务出图后再启动）
          </span>
          <div className="flex max-h-[110px] flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[#2c2c32] bg-[#121315] p-2">
            {existingJobs.map((j) => {
              const selected = dependsOn.includes(j.id);
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => toggleDep(j.id)}
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11.5px] font-medium transition ${
                    selected
                      ? 'border-[#f2b476] bg-[#302315] text-[#ffd19c]'
                      : 'border-[#2f2f35] bg-[#1a1b1f] text-[#b4b4bc] hover:border-[#4e4e58]'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-75">#{j.id}</span>
                  <span className="max-w-[120px] truncate">{j.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[#a4a4ac]">创作说明</span>
          <textarea
            rows={2}
            maxLength={240}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full resize-none rounded-xl border border-[#323238] bg-[#121315] p-3 text-xs text-white outline-none focus:border-[#82d1af]"
          />
        </label>
      </div>
    </ResponsiveSheet>
  );
}
