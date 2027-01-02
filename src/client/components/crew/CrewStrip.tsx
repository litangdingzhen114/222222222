import { ArrowUpRight, Radio } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { MEMBERS, workerIndexForJob } from '../../../shared/constants.ts';
import type { Job } from '../../../shared/types.ts';
import { useStudioStore } from '../../store/useStudioStore.ts';
import { AgentBot } from '../icons/AgentBot.tsx';
import { changes, isBusy, nameOf, type Exchange } from './collaboration.ts';

export function useExchanges() {
  const [events, setEvents] = useState<Exchange[]>([]);
  useEffect(() => useStudioStore.subscribe((next, prev) => {
    if (!prev.initialized || prev.artwork.updatedAt !== next.artwork.updatedAt ||
      (prev.jobs !== next.jobs && next.jobs.every(j => j.status === 'idle') && prev.jobs.some(j => j.runCount))) {
      setEvents(current => current.length ? [] : current);
      return;
    }
    if (next.jobs === prev.jobs) return;
    const added = changes(prev.jobs, next.jobs, Date.now());
    if (added.length) {
      setEvents(current => [...added.reverse(), ...current].slice(0, 64));
      if (next.activeView === 'crew' && next.crewDemo &&
        next.jobs.some(j => isBusy(j) && !prev.jobs.some(old => old.id === j.id && isBusy(old)))) {
        next.setActiveView('crew', false);
      }
    }
  }), []);
  return events;
}

interface StripProps {
  jobs: Job[];
  events: Exchange[];
  onOpen: (demo: boolean) => void;
}

export function CrewStrip({ jobs, events, onOpen }: StripProps) {
  const working = jobs.filter(isBusy);
  const active = new Set(working.map(workerIndexForJob));
  const last = events[0];
  const demo = !last && !active.size && !jobs.some(j => j.status === 'queued');
  return (
    <button
      type="button" onClick={() => onOpen(demo)}
      className="group flex w-full items-center gap-2.5 rounded-xl border border-[#303336] bg-gradient-to-r from-[#181c1c] to-[#141517] px-3 py-2 text-left text-xs transition hover:border-[#53705f]"
    >
      <Radio size={17} className="shrink-0 text-[#82d1af]" />
      <strong className="shrink-0 font-semibold">协作现场</strong>
      <span className="flex min-w-0 items-center -space-x-1.5 sm:space-x-1.5">
        {MEMBERS.map(m => (
          <span key={m.index} className="grid size-6 shrink-0 place-items-center rounded-full bg-[#28292b] ring-2 ring-[#181c1c]">
            <AgentBot botId={m.botId} size={16} active={active.has(m.index)} />
          </span>
        ))}
      </span>
      <motion.span
        key={last?.at ?? 'ready'} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }}
        className="hidden min-w-0 truncate text-[#aaadb3] sm:block"
      >
        {last ? `${nameOf(last.from)}${last.to != null ? ' → ' + nameOf(last.to) : ''} · ${last.text}`
          : active.size ? `${working.length} 项任务进行中` : '7 位 Agent · 从画芯分发到成品交付'}
      </motion.span>
      <span className="ml-auto flex shrink-0 items-center gap-1 text-[#92ddbb]">
        {demo ? '查看演示' : '查看实时'} <ArrowUpRight size={14} className="hidden transition group-hover:translate-x-0.5 sm:block" />
      </span>
    </button>
  );
}
