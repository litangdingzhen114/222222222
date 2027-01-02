import { ArrowRight, MessagesSquare, X, CornerDownRight } from 'lucide-react';
import { motion } from 'motion/react';
import { memo, useEffect, useRef } from 'react';
import type { Job } from '../../../shared/types.ts';
import { jobLabel, nameOf, owner, REVIEW, thumbnail, type Exchange } from './collaboration.ts';
import { Media } from './Media.tsx';
import { Face, tone } from './Station.tsx';

const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

interface Props {
  demo: boolean;
  focused: number | null;
  jobs: Job[];
  events: Exchange[];
  clear: () => void;
  select: (id: number) => void;
}

export const Activity = memo(function Activity({ demo, focused, jobs, events, clear, select }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const Entry = demo ? motion.div : motion.button;
  const visible = events.filter(e => focused == null || e.from === focused || e.to === focused);
  const seen = new Set(visible.map(e => e.jobId));
  const current: Exchange[] = demo ? [] : jobs.filter(j => !seen.has(j.id) && (focused == null ||
    focused === owner(j) || (focused === 5 && j.lane >= 2) || (focused === 0 && j.lane === 0)
    || (focused === REVIEW && j.lane === 3) || (focused === 6 && j.lane === 4)))
    .sort((a,b) => Number(b.lane === 1 || b.lane === 2) - Number(a.lane === 1 || a.lane === 2) ||
      (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .map(j => ({
      at: 0, snapshot: true, from: j.lane === 2 ? 5 : j.lane === 4 ? 6 : owner(j),
      text: j.title + ' · ' + jobLabel(j), jobId: j.id, media: thumbnail(j),
    }));
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [focused, demo && events.length === 1]);
  return (
    <aside className="crew-activity">
      <div className="crew-activity-title">
        <MessagesSquare size={16}/><b>{focused == null ? '协作动态' : nameOf(focused)}</b>
        {focused != null ? <button onClick={clear} aria-label="查看全部动态">全部 <X size={13}/></button> :
          !demo && <small>点击查看任务</small>}
      </div>
      <div className="crew-stream" ref={ref}>
        {[...visible, ...current].map((e,i) => (
          <Entry
            key={[e.at, e.from, e.to, e.jobId, e.text].join('-')}
            layout={demo ? "position" : false}
            initial={i === 0 && !e.snapshot ? { opacity: 0, y: -10 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: .27 }}
            className="crew-entry"
            onClick={demo ? undefined : () => e.jobId !== undefined && select(e.jobId)}
            style={tone(e.from)}
          >
            <span className="crew-speaker">
              <Face id={e.from} size={18}/><b>{nameOf(e.from)}</b>
              {e.to != null && <><ArrowRight size={11}/><span>{nameOf(e.to)}</span></>}
              {!demo && <time>{e.snapshot ? '当前状态' : clock.format(e.at)}</time>}
            </span>
            <span className="crew-bubble">
              {e.media && <Media src={e.media}/>}
              <span>{e.jobId != null && <small>#{e.jobId} </small>}{e.text}</span>
            </span>
          </Entry>
        ))}
        {!visible.length && !current.length && (
          <div className="crew-empty"><CornerDownRight size={16}/>等待新的协作动态</div>
        )}
      </div>
    </aside>
  );
});
