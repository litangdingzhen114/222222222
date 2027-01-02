import { Check, Film, Maximize, MousePointer2, ScanLine } from 'lucide-react';
import type { CSSProperties } from 'react';
import { MEMBERS } from '../../../shared/constants.ts';
import { AgentBot } from '../icons/AgentBot.tsx';
import { Media } from './Media.tsx';
import { colorOf, nameOf, samples, type Desk } from './collaboration.ts';
import { demoCode, formatMs } from './execution.ts';

export const tone = (id: number) => ({ '--ink': colorOf(id) } as CSSProperties);

export function Face({ id, size = 26 }: { id: number; size?: number }) {
  return <span className="crew-face" style={tone(id)}>
    {id === 7 ? <Check size={size} /> : <AgentBot botId={MEMBERS[id].botId} size={size} />}
  </span>;
}

interface StationProps {
  guest?: number;
  desk: Desk;
  demo: boolean;
  reduced: boolean;
  source: string;
}

// Expanded frames reveal useful detail inside the same canvas. Sample stages
// deliberately use the desk's script, never timings from a different run.
function WorkSteps({desk}: {desk: Desk}) {
  const {job, sequence, progress, busy} = desk;
  const trace = job && job.lane >= 3 ? job.lastRun?.trace : undefined;
  if (sequence) {
    const current = Math.floor(progress * sequence.length / 100);
    return <span className="work-steps">
      <strong>制作工序</strong>
      {sequence.map((label,i) => (
        <span key={label} data-state={current > i ? 'done' : current === i && busy ? 'active' : 'waiting'}>
          <i/>{label}
        </span>
      ))}
    </span>;
  }
  if (!trace?.length) return null;
  return <span className="work-steps">
    <strong>节点耗时</strong>
    {trace.slice().sort((a,b) => b.durationMs-a.durationMs).slice(0,3).map((op,i) =>
      <span key={i} title={op.label}><b>{op.label.split(' · ').at(-1)}</b><code>{op.cached ? '缓存' : formatMs(op.durationMs)}</code></span>
    )}
  </span>;
}

export function Station({ desk, guest, demo, source, reduced }: StationProps) {
  const { id, busy, label, image, progress, job, count } = desk;
  const p = progress / 100;
  const moving = busy && !reduced;
  const clips = demo ? [samples[1], samples[3], samples[2]] : job?.artifact?.shots ?? [image];
  const x = 38 + Math.sin(p * 11 + id * 2) * 24;
  const y = 34 + Math.cos(p * 16 + id * 1.6) * 23;
  const guestX = moving ? 72 - x * .68 : 58;
  const slide = id === 1 ? 1 + (1 - p) * .16 : 1;
  const tool = ['','构图','透视','排版','剪辑'][id];
  const draft = !demo && !job?.artifact;
  const steps = demo ? 3 : job?.lane && job.lane >= 3 ? job.lastRun?.nodeCount : undefined;

  return (
    <>
      <span className="crew-window-title">
        <Face id={id} size={22} /><b>{nameOf(id)}</b>
        <code className="desk-code">{demo ? demoCode(id) : job && '#'+job.id}</code>
        {count && count > 1 ? <small>×{count}</small> : null}
        {busy && <span className="crew-meter"><i/><i/><i/><i/></span>}
      </span>
      <span className={`crew-preview editor-${id}`}>
        {id === 4 && demo && moving
          ? <video src="/assets/samples/sample-1004.mp4" poster={image} playsInline muted autoPlay loop />
          : <img src={image} alt="" style={moving ? {
              transform: `scale(${slide})`,
              objectPosition: id === 3 ? `50% ${p*100}%` : undefined,
            } : undefined} />}
        {id === 1 && <>
          <span className="crew-crop" style={moving ? { inset: `${8 + 6*(1-p)}% ${14+5*p}%` } : undefined}>
            <i/><i/><i/><i/>
            {moving && <span className="crosshair" style={{left:x+'%',top:y+'%'}}/>}
          </span>
          <small className="crew-tool"><Maximize size={11}/>1:1</small>
        </>}
        {id === 2 && <>
          {moving && <span className="crew-before" style={{ width: (1-p)*87 + '%' }}><i/></span>}
          <span className="crew-swatches"><i/><i/><i/><i/></span>
        </>}
        {id === 3 && <>
          {demo && <span className="crew-macro"><Media src={source}/></span>}
          {moving && <span className="crew-typeset" style={{ width: (24+39*p)+'%' }} />}
        </>}
        {id === 4 && <>
          <small className="crew-tool"><Film size={12}/>{demo ? '03 CUTS' : '分镜'}</small>
          <span className="crew-film">
            {clips.slice(0, 3).map((url, i) => <img src={url} data-cut={moving && Math.floor(p*3) === i} key={i} alt=""/>)}
          </span>
        </>}
        {guest != null && (
          <span className="crew-guest" data-left={guestX > 48} style={{
            ...tone(guest), left: guestX+'%', top: (moving ? 65 - y * .65 : 55)+'%',
          }}>
            <MousePointer2 size={17} fill="currentColor" stroke="white"/>
            <span>{nameOf(guest)}</span>
          </span>
        )}
        {draft && <small className="crew-draft">原作</small>}
        {busy && <span className="crew-pointer" style={{
          left: (moving ? (guest ? x * .54 : x) : 26) + '%', top: (moving ? (guest ? y * .54 : y) : 30) + '%',
        }}>
          <MousePointer2 size={19} fill="currentColor" stroke="white" />
          <span>{tool}</span>
        </span>}
      </span>
      <WorkSteps desk={desk}/>
      <span className="crew-caption">
        <span title={label}>{label}</span>
        <small>{busy ? Math.floor(progress)+'%' : job?.lane && job.lane >= 3 && job.qa ? job.qa.fidelityScore+'%' :
          progress === 100 ? <Check size={14}/> : '—'}</small>
      </span>
      {steps != null && steps > 0 && <span className="desk-pipeline">
        <span>{Array.from({length:Math.min(steps,24)},(_,i) => <i key={i} data-set={i < p * Math.min(steps,24)}/>)}</span>
        <code>{demo ? Math.min(3, Math.floor(p*3)+(busy ? 1 : 0))+'/3 工序' : steps+' 节点'}</code>
      </span>}
      <span className="crew-progress"><i style={{ width: progress + '%' }} /></span>
    </>
  );
}

export function Quality({ image, label }: { image: string; label: string }) {
  return (
    <>
      <Face id={5} size={30}/>
      <span className="crew-copy"><b>素材质检</b><small>{label}</small></span>
      <span className="crew-compare"><Media src={image} /><ScanLine size={18}/><i/></span>
    </>
  );
}

