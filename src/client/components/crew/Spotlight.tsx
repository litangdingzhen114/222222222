import { ArrowLeft, ArrowRight, ArrowUpRight, Check, FolderOpen, Image as ImageIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { MEMBERS } from '../../../shared/constants.ts';
import type { Job } from '../../../shared/types.ts';
import { FLIGHT } from './Circuit.tsx';
import { SOURCE } from './frames.ts';
import { CloseUp, Editing } from './CloseUp.tsx';
import { Media } from './Media.tsx';
import { editors, jobLabel, liveDesk, nameOf, samples, thumbnail, type Desk, type Exchange } from './collaboration.ts';
import { nodeJobs } from './direction.ts';
import { Face, tone } from './Station.tsx';

interface Props {
  id: number;
  title: string;
  source: string;
  demo: boolean;
  time: number;
  reduced: boolean;
  auto: boolean;
  desks: Desk[];
  jobs: Job[];
  events: Exchange[];
  busy: number[];
  label: string;
  guest?: number;
  open: (id: number, jobId?: number) => void;
  jobId?: number;
  close: () => void;
  select: (jobId: number) => void;
  artwork: () => void;
}

function Transfer({ id, events, time }: Pick<Props, 'id' | 'events' | 'time'>) {
  const event = events.find(e => e.media && e.to != null && (e.to === id || e.from === id)
    && e.at <= time && time - e.at < FLIGHT);
  if (!event?.media) return null;
  const incoming = event.to === id;
  const partner = incoming ? event.from : event.to!;
  const row = editors.filter(n => n !== id).indexOf(partner);
  const elapsed = (time - event.at) / FLIGHT;
  const t = elapsed * elapsed * (3 - 2 * elapsed);
  const p = incoming ? 1 - t : t;
  const arc = Math.sin(Math.PI * p);
  // Editors sit in the right-hand strip. Other handoffs go to the team below.
  const y = row < 0 ? 106 : (row + .5) * (100 / 3);
  return <div aria-hidden="true" className="lens-transfer" style={{
    '--travel': p, '--destination': row < 0 ? (partner + .5) * 100/7 + '%' : 'calc(100% - clamp(58px, 10.5cqw, 106px))',
    top: (46 + (y - 46)*p - 15*arc)+'%',
    scale: Math.min(1, arc*3.6), rotate: (-10 + p*19)+'deg',
  } as CSSProperties}>
    <Media src={event.media}/><Face id={event.from} size={19}/>
  </div>;
}

function Dispatch({ desks, open, demo }: Pick<Props,'desks'|'open'|'demo'>) {
  return <div className="lens-dispatch">
    {desks.map((d,i) => (
      <button key={d.id} style={tone(d.id)} onClick={() => open(d.id)}
        data-ready={!demo || d.busy || d.progress > 0} aria-label={'切换到'+nameOf(d.id)}>
        <Face id={d.id} size={21}/>
        <div><b>{nameOf(d.id)}</b><small>{d.label}</small></div>
        {d.progress === 100 ? <Check size={15}/> : <span>{d.busy ? Math.floor(d.progress)+'%' : '0'+(i+1)}</span>}
        <i style={{width: d.progress+'%'}}/>
      </button>
    ))}
  </div>;
}

function Delivery({ demo, jobs, events, source, open, select }: Pick<Props, 'demo'|'jobs'|'events'|'source'|'open'|'select'>) {
  const files = demo
    ? (events.some(e => e.to === 6) ? editors.map(id => ({
      image: samples[id], title: ['','方形主图','客厅场景','工艺详情','竖屏样片'][id], inspect: () => open(id),
    })) : [])
    : jobs.filter(j => j.lane === 4).map(j => ({
      image: thumbnail(j) || source, title: j.title, inspect: () => select(j.id),
    }));
  if (!files.length) return <div className="lens-empty"><FolderOpen size={42}/><span>作品通过人工审核后，会在这里汇总。</span></div>;
  return <div className="lens-delivery" data-count={files.length}>
    {files.map((item,i) => <button key={i} onClick={item.inspect} style={{animationDelay: Math.min(i, 5)*.13+'s'}}>
      <img src={item.image} alt=""/>
      <span>{item.title}</span>
    </button>)}
  </div>;
}

export function Spotlight({
  id, jobId, source, title, jobs, demo, time, desks, events, open, close, busy, guest, label, select, reduced, auto, artwork,
}: Props) {
  const options = demo ? [] : nodeJobs(id, jobs);
  const manual = options.find(j => j.id === jobId);
  const station = desks.find(d => d.id === id);
  const recent = events.find(e => e.from === id || e.to === id);
  const inspected = options.find(j => j.lane === 2 || (j.kind === 4 && j.lane === 1))
    ?? options.find(j => j.id === recent?.jobId && j.qa) ?? options.find(j => j.qa);
  const selected = auto ? options.find(j => j.id === recent?.jobId) : manual;
  const job = selected ?? (id === 5 ? inspected ?? options[0] : station?.job);
  const current = selected && station ? liveDesk(id, [selected], source) : station;
  const action = selected ? jobLabel(selected) : label;
  const hold = () => { if (auto) open(id); };
  const original = id === SOURCE;
  const member = original ? '原作画芯' : nameOf(id);
  const qaImage = demo ? events.find(e => e.to === 5)?.media : thumbnail(job);
  const message = original || (job && job.id !== recent?.jobId) ? undefined : recent;
  const detail = job?.artifact?.width && job.artifact.height
    ? `${job.artifact.width} × ${job.artifact.height} px` : job?.artifact ? jobLabel(job) : '原作预览';
  const clip = id === 4 && demo ? '/assets/samples/sample-1004.mp4' :
    job?.artifact?.type === 'video' ? job.artifact.url : undefined;
  const common = { onInspect: hold, reduced };
  const status = job && id === 5 && job.qa && job.lane >= 3
    ? `保真 ${job.qa.fidelityScore}% · ${job.qa.passed ? '已通过' : '需复核'}` : action;

  return (
    <section className="lens" style={tone(id)} aria-label={member+'详情'}>
      <div className="lens-bar">
        <button onClick={close} aria-label="关闭工位详情" className="lens-back" title="关闭工位详情 (Esc)">
          <ArrowLeft size={16}/><span>返回</span>
        </button>
        <span className="lens-name">
          {original ? <ImageIcon size={18}/> : <Face id={id} size={22}/>}
          {member}
        </span>
        <span title={status} className="lens-status">{status}</span>
        {!demo && (job || original || id === 6) && (
          <button className="lens-task" onClick={() => job ? select(job.id) : artwork()}>
            {job ? '任务详情' : '作品档案'}<ArrowUpRight size={13}/>
          </button>
        )}
      </div>

      <div key={id} className="lens-body">
        {id === 0 || original ? (
          <div className="lens-split" data-source={original}>
            <div className="lens-art">
              <CloseUp key={source} image={source} label="原作" {...common}/>
              <span className="lens-tag">{title}</span>
            </div>
            {!original && <Dispatch desks={desks} open={open} demo={demo}/>}
          </div>
        ) : id === 5 ? (
          <div className="lens-compare" data-scanning={busy.includes(5)}>
            <div className="lens-art">
              <CloseUp image={source} label="原作" {...common}/>
              <span className="lens-tag">原作画芯</span>
            </div>
            <div className="lens-art">
              {qaImage ? <CloseUp key={qaImage} image={qaImage} label="送检作品" {...common}
                overlay={<i className="lens-scan"/>}/> :
                <div className="lens-empty">等待送检</div>}
              {qaImage && <span className="lens-tag">{job ? job.title : '送检作品'}</span>}
            </div>
          </div>
        ) : id === 6 ? (
          <Delivery {...{demo, jobs, events, source, open, select}}/>
        ) : current && (
          <div className="lens-work">
            <CloseUp key={clip || current.image} image={current.image} video={clip}
              label={clip ? '视频' : '作品'} {...common}
              overlay={!reduced && <Editing desk={current} guest={guest} demo={demo}/>}/>
            <div className="lens-partners">
              {desks.filter(d => d.id !== id).map(d =>
                <button key={d.id} onClick={() => open(d.id)} aria-label={'切换到'+nameOf(d.id)}
                  style={tone(d.id)} data-partner={guest === d.id || (message?.from === id && message.to === d.id)}>
                  <Media src={d.image}/>
                  <span><Face id={d.id} size={15}/>{nameOf(d.id)}</span>
                  <i style={{width:d.progress+'%'}}/>
                </button>
              )}
            </div>
            {!reduced && !manual && <Transfer id={id} events={events} time={time}/>}
          </div>
        )}
      </div>

      <div className="lens-note">
        {options.length > 1 && job && <select aria-label="查看其他任务" value={job.id}
          onChange={e => open(id, Number(e.target.value))}>
          {options.map(j => <option key={j.id} value={j.id}>#{j.id} {j.title}</option>)}
        </select>}
        {message ? (
          <div className="lens-line" key={message.text + message.at} title={message.text}>
            <span><Face id={message.from} size={17}/>{nameOf(message.from)}
              {message.to != null && <><ArrowRight size={12}/><Face id={message.to} size={17}/>{nameOf(message.to)}</>}</span>
            <p>{message.text}</p>
          </div>
        ) : <p>{job ? (options.length > 1 ? detail : job.title + ' · ' + detail) : original ? title : MEMBERS[id].role}</p>}
      </div>
      <div className="lens-team" role="group" aria-label="选择工位">
        {MEMBERS.map(m => <button key={m.index} aria-label={'查看'+m.name} title={m.name}
          aria-pressed={id === m.index} data-working={busy.includes(m.index)} style={tone(m.index)}
          onClick={() => open(m.index)}>
          <Face id={m.index} size={21}/><span>{m.name}</span>
        </button>)}
      </div>
    </section>
  );
}
