import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORIES, MEMBERS, STAGES, workerIndexForJob } from '../../../shared/constants.ts';
import type { Job } from '../../../shared/types.ts';
import { AgentBot } from '../icons/AgentBot.tsx';
import { ResponsiveSheet } from './ResponsiveSheet.tsx';

export interface SearchModalProps {
  jobs: Job[];
  onClose: () => void;
  onSelectJob: (id: number) => void;
}

export function SearchModal({ jobs, onClose, onSelectJob }: SearchModalProps) {
  const [query, setQuery] = useState('');

  const matched = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter((j) => {
      const m = MEMBERS[workerIndexForJob(j)];
      const hay = `#${j.id} ${j.title} ${CATEGORIES[j.kind]} ${STAGES[j.lane]} ${j.note} ${j.callout} ${m?.name ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [jobs, query]);

  return (
    <ResponsiveSheet
      title="全局搜索"
      subtitle="按编号、标题、工作流、阶段或负责 Agent 快速定位任务"
      maxWidthClass="md:max-w-[620px]"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-[#36363d] bg-[#111214] px-3.5">
          <Search className="h-4 w-4 shrink-0 text-[#8e8e96]" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入关键词，例如：1004、玄关、短视频、分镜导演…"
            className="min-h-[46px] w-full bg-transparent text-sm text-white outline-none placeholder:text-[#6f6f78]"
          />
        </div>

        <div className="max-h-[55dvh] space-y-1.5 overflow-y-auto">
          {matched.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#7d7d85]">未找到匹配「{query}」的任务</div>
          ) : (
            matched.map((job) => {
              const member = MEMBERS[workerIndexForJob(job)] ?? MEMBERS[1]!;
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectJob(job.id);
                  }}
                  className="flex min-h-[54px] w-full items-center gap-3 rounded-xl border border-transparent bg-[#151619] px-3 py-2 text-left transition hover:border-[#42424b] hover:bg-[#1e1f24]"
                >
                  <AgentBot botId={member.botId} size={20} tileSize={34} active={job.lane === 1 || job.lane === 2} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">
                      <span className="mr-1.5 font-mono text-xs text-[#8d8d95]">#{job.id}</span>
                      {job.title}
                    </div>
                    <div className="truncate text-xs text-[#92929c]">
                      {CATEGORIES[job.kind]} · {member.name}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      job.lane === 4
                        ? 'bg-[#1c3127] text-[#82d1af]'
                        : job.lane === 3
                          ? 'bg-[#302214] text-[#f2b476]'
                          : 'bg-white/6 text-[#a4a4ac]'
                    }`}
                  >
                    {STAGES[job.lane]}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </ResponsiveSheet>
  );
}
