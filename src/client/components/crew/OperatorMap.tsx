import { ArrowRight, ArrowUpRight, Braces, Check, Cpu, GitFork, LockKeyhole, Scan } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { WorkflowRun } from '../../../shared/types.ts';
import { fetchLocalJobWorkflow } from '../../api/client.ts';
import { isBusy } from './collaboration.ts';
import { formatMs, operators, sampleOperators, type Operator, type RunRow } from './execution.ts';

interface Props {
  row: RunRow;
  rows: RunRow[];
  local: boolean;
  choose: (row: RunRow) => void;
  details: (id: number) => void;
}

function Graph({ ops, row, choose }: Pick<Props,'row'|'choose'> & {ops: Operator[]}) {
  const [locked, lock] = useState<string>();
  const [hover, point] = useState<string>();
  const demo = !row.job;
  const current = row.progress <= 0 ? -1 : Math.min(ops.length-1, Math.floor(ops.length * row.progress/100));
  const slowest = ops.reduce((best, op) => (op.durationMs ?? 0) > (best.durationMs ?? 0) ? op : best);
  const active = ops.find(o => o.nodeId === (hover ?? locked)) ?? (demo ? ops[Math.max(0,current)] : slowest);
  const columns = ops[ops.length-1].column + 1;
  const depth = Math.max(...ops.map(op => ops.filter(o => o.column === op.column).length));
  const positions = ops.map(op => ({
    x: 7 + op.column*86 / Math.max(1, columns-1), y: 100 * op.row,
  }));
  const seen = (i: number) => demo ? i <= current : ops[i].durationMs != null;
  const edge = (i: number) => ops[i].inputs.includes(active.nodeId) || active.inputs.includes(ops[i].nodeId);
  return <>
    <div className="op-scroll">
      <div className="op-map" style={{minWidth: columns * 38, minHeight: depth * 21+4}} onPointerLeave={() => point(undefined)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {ops.flatMap((op,i) => op.inputs.map((input, k) => {
            const j = ops.findIndex(o => o.nodeId === input);
            if (j < 0) return null;
            const a = positions[j], b = positions[i], mid = (a.x + b.x)/2;
            return <path key={i+'-'+k} d={`M${a.x} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`}
              data-used={seen(i)} data-near={active === op || ops[j] === active}
              data-flow={demo && current === i && row.state === 'active'} vectorEffect="non-scaling-stroke"/>;
          }))}
        </svg>
        {ops.map((o,i) => (
          <button key={o.nodeId+'-'+i} style={{left:positions[i].x+'%',top:positions[i].y+'%'}}
            data-type={o.category} data-used={seen(i)} data-near={edge(i)} data-active={active === o}
            data-current={demo && row.state === 'active' && current === i}
            aria-label={'节点 '+o.nodeId+' '+o.classType} aria-pressed={locked === o.nodeId}
            title={[o.label, ...o.params].join('\n')}
            onPointerEnter={() => point(o.nodeId)} onFocus={() => point(o.nodeId)} onBlur={() => point(undefined)}
            onClick={() => { choose(row); lock(locked === o.nodeId ? undefined : o.nodeId); }}>
            {o.nodeId === 'ffmpeg' ? 'FF' : o.nodeId}
          </button>
        ))}
      </div>
    </div>
    <div className="op-description" title={[active.label,...active.params].join(' · ')}>
      <Braces size={13}/><strong>{active.classType}</strong>
      <span>{active.label === active.classType ? active.params.join(' · ') : active.label.split(' · ').at(-1)}</span>
      <b>{demo ? seen(ops.indexOf(active)) ? current === ops.indexOf(active) && row.state === 'active' ? '执行中' : '已执行' : '待执行'
        : active.cached ? '缓存命中' : formatMs(active.durationMs)}</b>
    </div>
  </>;
}

export function OperatorMap({row, rows, choose, local, details}: Props) {
  const {job} = row;
  const run = job && job.lane >= 3 ? job.lastRun : undefined;
  const [loaded, load] = useState<WorkflowRun | null>();
  const [attempt, retry] = useState(0);
  const prompt = run?.promptId;
  const id = job?.id;
  const needGraph = local && !!run && !run.graph;
  useEffect(() => {
    load(undefined);
    if (!needGraph || id == null) return;
    let alive = true;
    void fetchLocalJobWorkflow(id).then(({lastRun}) => {
      if (alive) load(lastRun?.promptId === prompt && lastRun?.graph ? lastRun : null);
    }).catch(() => { if (alive) load(null); });
    return () => { alive = false; };
  },[id, prompt, needGraph, attempt]);
  const full = needGraph && loaded?.promptId === prompt && loaded ? loaded : run;
  const ops = useMemo(() => !job ? sampleOperators[row.agent] : full ? operators(full) : [], [full, row.agent, !!job]);
  const downstream = rows.filter(r => r.dependencies.includes(row.id));
  const inputs = rows.filter(r => row.dependencies.includes(r.id));
  const related = (other: RunRow) => (
    <button key={other.id} data-waiting={row.blocked.includes(other.id)} title={other.title}
      onClick={() => choose(other)}>{other.code}</button>
  );
  return <section aria-label="执行节点" className="op-inspector">
    <div className="op-heading">
      <Cpu size={14}/><b>{row.code}</b>
      <span>{!job ? '演示流程' : run?.workflowName || row.title}</span>
      {full && <small>{full.nodeCount} 节点 · {formatMs(full.elapsedMs)}</small>}
      {needGraph && loaded === null && <button onClick={() => retry(n=>n+1)}>重载连线</button>}
      {job && <button className="op-details" onClick={() => details(job.id)}>任务详情<ArrowUpRight size={12}/></button>}
    </div>
    {ops.length > 0 ? <Graph key={row.code+prompt} ops={ops} row={row} choose={choose}/> :
      <div className="op-reason">
        {row.issue ? <LockKeyhole size={16}/> : <Scan size={16}/>}
        <span>{row.issue || (job && isBusy(job) ? (job.nodeLabel || row.status)+' · '+Math.round(row.progress)+'%'
          : row.state === 'waiting' ? '等待调度，执行后显示节点记录' : '本次任务没有节点记录')}</span>
        {row.blocked.map(id => {
          const parent = inputs.find(d=>d.id === id);
          return parent && <button key={id} onClick={() => choose(parent)}>{parent.code} {parent.title}<ArrowUpRight size={12}/></button>;
        })}
      </div>}
    <div className="op-refs">
      <GitFork size={13}/><span>上游</span>
      {inputs.length ? inputs.map(related) : <span>原作</span>}
      <ArrowRight size={12}/><span>下游</span>
      {downstream.length ? downstream.map(related) : <span>无</span>}
      {job?.qa && job.lane >= 3 && <strong title={job.qa.summary} data-pass={job.qa.passed}>
        {job.qa.passed && <Check size={12}/>}保真 {job.qa.fidelityScore}%
      </strong>}
    </div>
  </section>;
}
