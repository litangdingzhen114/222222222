import { Monitor } from 'lucide-react';
import { motion } from 'motion/react';
import { CATEGORY_CREATIONS, MEMBERS, workerIndexForJob } from '../../../shared/constants.ts';
import type { ArtworkState, Job, JobKind } from '../../../shared/types.ts';
import { AgentBot } from '../icons/AgentBot.tsx';
import { VisualPreview } from '../preview/VisualPreview.tsx';

export interface WorkDesksProps {
  jobs: Job[];
  artwork: ArtworkState;
  onSelectJob: (id: number) => void;
}

const DESK_KINDS: readonly JobKind[] = [0, 1, 2, 3];
const WALLPAPER_CLASSES = [
  'desk-wallpaper',
  'desk-wallpaper desk-wallpaper-1',
  'desk-wallpaper desk-wallpaper-2',
  'desk-wallpaper desk-wallpaper-3',
] as const;

function pickDeskJob(jobs: Job[], kind: JobKind): Job | undefined {
  const candidates = jobs.filter((j) => j.kind === kind);
  return (
    candidates.find((j) => j.lane === 1 || j.lane === 2) ??
    candidates.find((j) => Boolean(j.artifact) && j.lane === 3) ??
    candidates.find((j) => Boolean(j.artifact) && j.lane === 4) ??
    candidates.find((j) => Boolean(j.artifact)) ??
    candidates[0]
  );
}

export function WorkDesks({ jobs, artwork, onSelectJob }: WorkDesksProps) {
  const runningCount = jobs.filter((j) => j.lane === 1 || j.lane === 2).length;

  return (
    <section aria-label="并行工作窗口" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#e8e8ea]">
          <Monitor className="h-4 w-4 text-[#a8a8b0]" />
          <span>4 个并行工作窗口</span>
          <span className="rounded-full bg-white/6 px-2 py-0.5 text-[11px] font-normal text-[#9c9ca4]">
            {runningCount > 0 ? `${runningCount} 组实时渲染中` : '实出成品实时监视'}
          </span>
        </div>
        <span className="hidden text-xs text-[#7c7c84] sm:inline">点击任意窗口进入全参数编辑与节点画布</span>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {DESK_KINDS.map((kind, idx) => {
          const job = pickDeskJob(jobs, kind);
          if (!job) return null;
          const member = MEMBERS[workerIndexForJob(job)] ?? MEMBERS[1]!;
          const isWorking = job.lane === 1 || job.lane === 2;
          const progressPct = Math.round(Math.max(6, Math.min(100, job.progress || 0)));

          return (
            <motion.div
              key={kind}
              whileHover={{ y: -3 }}
              transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              className="group flex min-w-0 flex-col"
            >
              {/* Atmospheric sunset-mountain monitor bezel */}
              <button
                type="button"
                onClick={() => onSelectJob(job.id)}
                className={`${WALLPAPER_CLASSES[idx]} w-full p-3 text-left shadow-[0_12px_28px_rgba(0,0,0,0.45)] ring-1 ring-white/10 transition hover:ring-white/30 focus-visible:outline-2 focus-visible:outline-[#82d1af]`}
              >
                <div className="relative z-10 flex aspect-[16/11] w-full flex-col overflow-hidden rounded-[11px] border border-[#3a3c42] bg-[#0f1012] transition group-hover:border-[#9eb7dc]/70">
                  {/* macOS window bar */}
                  <div className="relative flex h-7 shrink-0 items-center justify-center border-b border-white/6 bg-[#151619] px-3">
                    <div className="absolute left-2.5 flex items-center gap-1.5" aria-hidden="true">
                      <i className="h-2 w-2 rounded-full bg-[#fc5c50]" />
                      <i className="h-2 w-2 rounded-full bg-[#ffbe2f]" />
                      <i className="h-2 w-2 rounded-full bg-[#26c840]" />
                    </div>
                    <span className="max-w-[66%] truncate text-[11px] font-medium text-[#b2b2b8]">
                      {job.title}
                    </span>
                  </div>

                  {/* Real generated preview / live CSS draft */}
                  <div className="relative min-h-0 flex-1">
                    <VisualPreview job={job} artwork={artwork} preferReal showBadge />

                    {/* Signature floating agent pointer badge when active */}
                    {isWorking && (
                      <div className="monitor-agent-tag pointer-events-none absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-md bg-[#ffb217] px-2 py-1 text-[11px] font-semibold text-[#111] shadow-[0_3px_10px_rgba(0,0,0,0.5)]">
                        <span>{member.name}</span>
                        <span className="opacity-75">{progressPct}%</span>
                      </div>
                    )}
                  </div>
                </div>
              </button>

              {/* Desk caption row */}
              <div className="mt-2 flex items-center gap-2 px-1">
                <AgentBot botId={member.botId} size={20} active={isWorking} />
                <span className="truncate text-[13px] font-semibold text-[#ededee]">{member.name}</span>
                <span className="truncate text-xs text-[#8c8c94]">{CATEGORY_CREATIONS[kind]}</span>
                <span className="ml-auto shrink-0 font-mono text-[11px] text-[#787880]">#{job.id}</span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
