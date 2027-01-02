import {
  AlertTriangle, ArrowRight, CheckCheck, ChevronDown, ChevronUp, CircuitBoard,
  FolderOpen, GitBranch, ListTree, ScrollText,
} from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { nameOf, samples, type Exchange } from './collaboration.ts';
import { formatMs, type RunRow } from './execution.ts';
import { Face, tone } from './Station.tsx';
import { OperatorMap } from './OperatorMap.tsx';

type Page = 'tasks' | 'events' | 'attention' | 'nodes';
interface Props {
  rows: RunRow[];
  selected?: RunRow;
  choose: (r: RunRow) => void;
  demo: boolean;
  local: boolean;
  events: Exchange[];
  details: (id: number) => void;
  split: boolean;
  expanded: boolean;
  expand: (value: boolean) => void;
  resize: (height?: number) => void;
  review: () => void;
  artwork: () => void;
}
const stamp = new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});

function RunLine({row, pick, selected}: {row:RunRow; pick:()=>void; selected:boolean}) {
  const {job,code,title,agent,status,progress,state} = row;
  const latest = job && job.lane >= 3 ? job.lastRun : undefined;
  return (
    <button className="run-line" aria-pressed={selected} onClick={pick} style={tone(agent)}
      title={[title, row.issue ?? job?.nodeLabel ?? status].join(' · ')}>
      <code>{code}</code>
      <span className="run-title"><Face id={agent} size={15}/><b>{title}</b></span>
      <span className="run-state" data-state={state}><i/>{status}</span>
      <span className="run-cells" aria-hidden="true">
        {Array.from({length:12},(_,i) => <i key={i} data-ok={progress>i*100/12}/>)}
      </span>
      <code>{latest ? formatMs(latest.elapsedMs) : row.blocked.length ? '↳ #'+row.blocked[0] : Math.floor(progress)+'%'}</code>
      <span className="run-metric">{!job ? nameOf(agent) : job.qa && job.lane >= 3 ? job.qa.fidelityScore+'%' : '—'}</span>
    </button>
  );
}

function Events({events, rows, demo, choose}: Pick<Props,'events'|'rows'|'demo'|'choose'>) {
  if (!events.length) return <div className="run-empty">本次会话还没有新的交接</div>;
  return events.map((e,i) => {
    const task = rows.find(r => demo ? samples[r.agent] === e.media || r.agent === e.from || r.agent === e.to : r.id === e.jobId);
    return (
      <button key={[e.at,e.jobId,e.from,e.to,e.text].join('-')} className="run-event"
        onClick={() => { if (task) choose(task); }} disabled={!task} style={tone(e.from)}>
        <code>{demo ? 'E'+String(events.length-i).padStart(2,'0') : stamp.format(e.at)}</code>
        <span><Face id={e.from} size={14}/>{nameOf(e.from)}
          {e.to != null && <><ArrowRight size={11}/>{nameOf(e.to)}</>}
        </span>
        <span title={e.text}>{e.text}</span>
      </button>
    );
  });
}

function Divider({resize}: Pick<Props,'resize'>) {
  const drag = useRef<{ y: number; h: number; pointer: number } | null>(null);
  function move(e: PointerEvent) {
    const from = drag.current;
    if (from?.pointer === e.pointerId) resize(from.h + from.y - e.clientY);
  }
  return <div className="run-divider" role="separator" tabIndex={0} aria-label="调整执行台高度"
    aria-orientation="horizontal" title="上下拖动调整执行台，双击还原"
    onPointerDown={e => {
      if (e.button || !e.isPrimary) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = {y:e.clientY,h:e.currentTarget.parentElement!.offsetHeight,pointer:e.pointerId};
    }}
    onPointerMove={move} onPointerUp={move} onLostPointerCapture={() => { drag.current = null; }}
    onDoubleClick={() => resize()}
    onKeyDown={e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      resize(e.currentTarget.parentElement!.offsetHeight + (e.key === 'ArrowUp' ? 16 : -16));
    }}/>;
}

export function RunDock({rows,selected,demo,local,events,details,choose,split,expanded,expand,review,artwork,resize}:Props) {
  const [page, show] = useState<Page>('tasks');
  const tab = split && page === 'nodes' ? 'tasks' : page;
  const attention = rows.filter(r => r.issue);
  const tabs = [
    ['tasks', ListTree, '执行队列', rows.length],
    ['events', ScrollText, '交接日志', events.length],
    ['attention', AlertTriangle, '异常', attention.length],
    ['nodes', CircuitBoard, '节点', null],
  ] as const;
  const jump = (row: RunRow) => {
    choose(row);
    if (!split) show('nodes');
  };
  return (
    <section className="run-dock" data-split={split} data-open={expanded} aria-label="协作执行台">
      {expanded && <Divider resize={resize}/>}
      <div className="run-toolbar">
        {tabs.map(([key,Icon,title,count]) => key === 'nodes' && split ? null : (
          <button key={key} aria-pressed={expanded && tab === key} data-alert={key === 'attention' && count !== 0}
            onClick={() => {
              show(key);
              expand(true);
              if (key === 'attention' && split && !selected?.issue && attention[0]) choose(attention[0]);
            }}>
            <Icon size={14}/>{title}{count != null && <code>{count}</code>}
          </button>
        ))}
        <span/>
        {!demo && <>
          <button onClick={review} aria-label="审核作品"><CheckCheck size={15}/><span>审核</span></button>
          <button onClick={artwork} aria-label="查看成品"><FolderOpen size={15}/><span>成品</span></button>
        </>}
        <button aria-label={expanded ? '收起执行台' : '展开执行台'} title={expanded ? '收起执行台' : '展开执行台'}
          aria-expanded={expanded} onClick={() => expand(!expanded)}>{expanded ? <ChevronDown size={16}/> : <ChevronUp size={16}/>}</button>
      </div>
      {expanded && <div className="run-panels">
        {tab !== 'nodes' && <div className="run-list" key={tab}>
          {tab === 'events' ? <Events {...{events, rows, demo}} choose={jump}/> : <>
            <div className="run-columns">
              <span>编号</span><span>任务</span><span>状态</span><span>进度</span><span>{demo ? '完成度' : '执行'}</span><span>{demo ? '工位' : '保真'}</span>
            </div>
            {(tab === 'attention' ? attention : rows).map(row =>
              <RunLine key={row.id} row={row} selected={row.id === selected?.id} pick={() => jump(row)}/>
            )}
            {tab === 'attention' && !attention.length && <div className="run-empty">暂无阻塞、失败或待复核任务</div>}
            {tab === 'tasks' && !rows.length && <div className="run-empty">尚无制作任务</div>}
          </>}
        </div>}
        {(split || tab === 'nodes') && (selected
          ? <OperatorMap key={selected.code} row={selected} {...{local,rows,choose,details}}/>
          : <div className="run-empty"><GitBranch size={15}/>等待执行任务</div>)}
      </div>}
    </section>
  );
}
