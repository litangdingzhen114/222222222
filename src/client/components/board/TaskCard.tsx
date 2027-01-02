import { AlertCircle, CheckCircle2, Film, Link2, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { CATEGORIES, MEMBERS, workerIndexForJob } from '../../../shared/constants.ts';
import type { Job } from '../../../shared/types.ts';
import { AgentBot } from '../icons/AgentBot.tsx';

export interface TaskCardProps {
  job: Job;
  isRecentlyApproved: boolean;
  onSelect: (id: number) => void;
}

export function TaskCard({ job, isRecentlyApproved, onSelect }: TaskCardProps) {
  const member = MEMBERS[workerIndexForJob(job)] ?? MEMBERS[1]!;
  const isWorking = job.lane === 1 || job.lane === 2;
  const isApproval = job.lane === 3;
  const isApproved = job.lane === 4;
  const isError = (job.status === 'failed' || job.status === 'error') && Boolean(job.error);
  const blockedCount = job.blockedBy?.length ?? 0;

  const progressPct = Math.round(Math.max(6, Math.min(100, job.progress || 0)));

  return (
    <motion.button
      type="button"
      layout
      layoutId={`task-card-${job.id}`}
      onClick={() => onSelect(job.id)}
      initial={{ opacity: 0, scale: 0.96, y: 8 }}
      animate={{
        opacity: 1,
        scale: 1,
        y: 0,
        boxShadow: isRecentlyApproved
          ? [
              '0 0 0px rgba(130,209,175,0)',
              '0 0 30px rgba(130,209,175,0.52)',
              '0 0 0px rgba(130,209,175,0)',
            ]
          : '0 4px 14px rgba(0,0,0,0.28)',
      }}
      exit={{ opacity: 0, scale: 0.94 }}
      whileHover={{ y: -2, transition: { duration: 0.16 } }}
      whileTap={{ scale: 0.985 }}
      transition={{
        layout: { type: 'spring', stiffness: 360, damping: 28, mass: 0.85 },
        boxShadow: { duration: 1.4, ease: 'easeOut' },
      }}
      className={`@container group relative flex w-full shrink-0 flex-col gap-2 overflow-hidden rounded-[14px] border px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#82d1af] ${
        isError
          ? 'border-[#824040] bg-[#2a1b1b] hover:border-[#b85a5a]'
          : isApproval
            ? 'border-[#b5804a]/80 bg-gradient-to-b from-[#362619] to-[#2b1e14] hover:border-[#f2b476]'
            : isApproved
              ? 'border-[#335a47]/80 bg-gradient-to-b from-[#1e2722] to-[#1c211e] hover:border-[#82d1af]'
              : 'border-[#38383c] bg-gradient-to-b from-[#28282b] to-[#232326] hover:border-[#6a6a70]'
      }`}
    >
      {/* Row 1: Title + compact single-line status pill */}
      <div className="flex w-full min-w-0 items-center justify-between gap-1.5">
        <span
          title={job.title}
          className={`min-w-0 flex-1 truncate text-[14px] font-semibold leading-snug tracking-tight ${
            isApproval ? 'text-[#f6c48d]' : 'text-[#f4f4f3]'
          }`}
        >
          {job.title}
        </span>

        {isError ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#7d3636] bg-[#351b1b] px-1.5 py-0.5 text-[10.5px] leading-tight text-[#ff9c9c]">
            <AlertCircle className="h-3 w-3 shrink-0" />
            失败
          </span>
        ) : job.artifact?.type === 'video' ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#544b8f] bg-[#23223b] px-1.5 py-0.5 text-[10.5px] leading-tight text-[#c0b0ff]">
            <Film className="h-3 w-3 shrink-0" />
            MP4
          </span>
        ) : job.qa ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#35674e] bg-[#1c3127] px-1.5 py-0.5 text-[10.5px] leading-tight text-[#82d1af]">
            {isApproved ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <Sparkles className="h-3 w-3 shrink-0" />}
            {job.qa.fidelityScore}分
          </span>
        ) : blockedCount > 0 ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#6f5232] bg-[#2a241b] px-1.5 py-0.5 text-[10.5px] leading-tight text-[#f2b476]">
            <Link2 className="h-3 w-3 shrink-0" />
            等{blockedCount}项
          </span>
        ) : null}
      </div>

      {/* Row 2: Agent bot + full Agent name + wide-only category pill + job ID (strictly single-line, never wraps) */}
      <div className="flex w-full min-w-0 items-center gap-1.5 text-[12px] leading-tight text-[#d1d1d4]">
        <AgentBot botId={member.botId} size={18} active={isWorking} />
        <span className="min-w-0 flex-1 truncate font-medium">{member.name}</span>
        <span className="hidden shrink-0 whitespace-nowrap rounded bg-white/7 px-1.5 py-0.5 text-[10.5px] leading-none text-[#a6a6ae] @[215px]:inline-flex">
          {CATEGORIES[job.kind]}
        </span>
        <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[#84848c]">#{job.id}</span>
      </div>

      {/* Row 3: Live status text + optional dependency badge */}
      <div className="flex w-full min-w-0 items-center justify-between gap-2 text-[11.5px] leading-snug">
        <span
          title={isError ? job.error || '' : job.nodeLabel || ''}
          className={`min-w-0 flex-1 truncate ${
            isError
              ? 'text-[#ff9c9c]'
              : isApproved
                ? 'text-[#82d1af]'
                : isApproval
                  ? 'text-[#f2b476]'
                  : isWorking
                    ? 'text-[#d9f5e8]'
                    : 'text-[#9e9ea6]'
          }`}
        >
          {isError
            ? job.error
            : job.nodeLabel || (isApproved ? '已采用 · 可打包交付' : isApproval ? '成品已生成 · 待确认' : '等待调度')}
        </span>
        {job.dependsOn.length > 0 && (
          <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] text-[#8d8d95]">
            ← #{job.dependsOn.join(',')}
          </span>
        )}
      </div>

      {/* Real-time progress bar for running / verifying tasks */}
      {isWorking && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#3f3f44]">
          <motion.div
            className="straw-progress-shimmer h-full rounded-full"
            initial={{ width: '8%' }}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />
        </div>
      )}
    </motion.button>
  );
}
