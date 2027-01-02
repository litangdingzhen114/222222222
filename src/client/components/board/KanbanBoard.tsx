import { Play, Sparkles, X } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, STAGES } from '../../../shared/constants.ts';
import type { Job, JobKind, JobLane } from '../../../shared/types.ts';
import { TaskCard } from './TaskCard.tsx';

export interface KanbanBoardProps {
  jobs: Job[];
  filterKind: JobKind | null;
  mobileLane: JobLane;
  recentApprovedIds: number[];
  onClearFilter: () => void;
  onSelectMobileLane: (lane: JobLane) => void;
  onSelectJob: (id: number) => void;
  onRunPending: () => void;
}

export function KanbanBoard({
  jobs,
  filterKind,
  mobileLane,
  recentApprovedIds,
  onClearFilter,
  onSelectMobileLane,
  onSelectJob,
  onRunPending,
}: KanbanBoardProps) {
  const tabletScrollerRef = useRef<HTMLDivElement | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const filteredJobs = filterKind === null ? jobs : jobs.filter((j) => j.kind === filterKind);
  const lanes: Job[][] = [[], [], [], [], []];
  for (const job of filteredJobs) {
    lanes[job.lane]?.push(job);
  }
  const pendingReadyCount = jobs.filter((j) => j.lane === 0 && (j.blockedBy?.length ?? 0) === 0).length;

  const scrollTabletToLane = (idx: number) => {
    const el = tabletScrollerRef.current;
    if (!el) return;
    const child = el.children[idx] as HTMLElement | undefined;
    child?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  };

  return (
    <section aria-label="多 Agent 任务看板" className="flex min-w-0 flex-col gap-3">
      {/* Active workflow filter chip & mobile dispatch strip */}
      {(filterKind !== null || pendingReadyCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {filterKind !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#82d1af]/40 bg-[#1a2c24] px-3 py-1 text-xs font-medium text-[#82d1af]">
                <Sparkles className="h-3.5 w-3.5" />
                仅看工作流：{CATEGORIES[filterKind]}
                <button
                  type="button"
                  onClick={onClearFilter}
                  aria-label="清除筛选"
                  className="ml-1 rounded-full p-0.5 hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>
          {pendingReadyCount > 0 && (
            <button
              type="button"
              onClick={onRunPending}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#468364]/70 bg-[#1c3127] px-3.5 text-xs font-semibold text-[#82d1af] transition hover:bg-[#234032] md:hidden"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              调度待制作 ({pendingReadyCount})
            </button>
          )}
        </div>
      )}

      {/* Tablet lane jump pills (md..lg only) */}
      <div className="hidden items-center gap-2 overflow-x-auto pb-1 no-scrollbar md:flex xl:hidden">
        {STAGES.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => scrollTabletToLane(i)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              i === 3
                ? 'border-[#a5703d]/80 bg-[#291f14] text-[#f2b476]'
                : 'border-[#303034] bg-[#1a1a1c] text-[#d2d2d6] hover:border-[#555]'
            }`}
          >
            {label}
            <span className="ml-1.5 opacity-70">{lanes[i]!.length}</span>
          </button>
        ))}
      </div>

      {/* Mobile 5-lane segmented pill switcher (< md) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar md:hidden" role="tablist" aria-label="任务阶段">
        {STAGES.map((label, idx) => {
          const laneIdx = idx as JobLane;
          const active = mobileLane === laneIdx;
          const count = lanes[laneIdx]!.length;
          return (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectMobileLane(laneIdx)}
              className={`relative flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-medium transition ${
                active
                  ? laneIdx === 3
                    ? 'text-[#ffcf99]'
                    : 'text-white'
                  : 'border border-[#2b2b2f] bg-[#171719] text-[#9e9ea6]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-lane-active"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className={`absolute inset-0 rounded-xl border ${
                    laneIdx === 3
                      ? 'border-[#b5804a] bg-[#312214]'
                      : 'border-[#4a4a52] bg-[#26262a]'
                  }`}
                />
              )}
              <span className="relative z-10">{label}</span>
              <span
                className={`relative z-10 rounded-full px-1.5 py-0.5 text-[11px] ${
                  active ? 'bg-white/15 text-white' : 'bg-white/5 text-[#8a8a92]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <LayoutGroup id="studio-kanban">
        {isMobile ? (
          /* Mobile single-column active lane (< md) — exclusively mounted so layoutId never collides */
          <div className="flex flex-col gap-3">
            <AnimatePresence mode="popLayout">
              {lanes[mobileLane]!.length === 0 ? (
                <motion.div
                  key="empty-mobile"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex min-h-[160px] items-center justify-center rounded-2xl border border-dashed border-[#2d2d31] bg-[#151517] text-sm text-[#7d7d85]"
                >
                  当前「{STAGES[mobileLane]}」暂无任务
                </motion.div>
              ) : (
                lanes[mobileLane]!.map((job) => (
                  <TaskCard
                    key={job.id}
                    job={job}
                    isRecentlyApproved={recentApprovedIds.includes(job.id)}
                    onSelect={onSelectJob}
                  />
                ))
              )}
            </AnimatePresence>
          </div>
        ) : (
          /* Tablet (snap horizontal) + Desktop (5 equal columns) */
          <div
            ref={tabletScrollerRef}
            className="flex gap-2.5 snap-x snap-mandatory overflow-x-auto pb-2 xl:grid xl:grid-cols-5 xl:overflow-visible xl:pb-0 2xl:gap-3"
          >
            {STAGES.map((label, idx) => {
              const laneJobs = lanes[idx]!;
              const isReview = idx === 3;
              const isActiveLane = idx === 1 || idx === 2;

              return (
                <div
                  key={label}
                  className={`flex h-[440px] w-[280px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border xl:h-[484px] xl:w-auto xl:min-w-0 ${
                    isReview
                      ? 'border-[#a5703d]/80 bg-gradient-to-b from-[#281e13] to-[#1e160e]'
                      : 'border-[#2c2c30] bg-gradient-to-b from-[#1c1c1e] to-[#18181a]'
                  }`}
                >
                  <div className="flex h-11 shrink-0 items-center justify-between px-3.5">
                    <div className="flex items-center gap-2">
                      {isActiveLane && laneJobs.length > 0 && (
                        <span className="relative flex h-2 w-2">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#82d1af] opacity-75" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-[#82d1af]" />
                        </span>
                      )}
                      <h2
                        className={`whitespace-nowrap text-[14px] font-semibold tracking-tight ${
                          isReview ? 'text-[#f2b476]' : 'text-[#ededee]'
                        }`}
                      >
                        {label}
                      </h2>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-xs ${
                        isReview ? 'bg-[#f2b476]/15 text-[#f2b476]' : 'bg-white/6 text-[#8c8c94]'
                      }`}
                    >
                      {laneJobs.length}
                    </span>
                  </div>

                  <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-2.5 pb-3 pt-0.5">
                    <AnimatePresence mode="popLayout">
                      {laneJobs.length === 0 ? (
                        <motion.div
                          key={`empty-${idx}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="my-auto py-10 text-center text-xs text-[#6f6f76]"
                        >
                          暂无任务
                        </motion.div>
                      ) : (
                        laneJobs.map((job) => (
                          <TaskCard
                            key={job.id}
                            job={job}
                            isRecentlyApproved={recentApprovedIds.includes(job.id)}
                            onSelect={onSelectJob}
                          />
                        ))
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </LayoutGroup>
    </section>
  );
}
