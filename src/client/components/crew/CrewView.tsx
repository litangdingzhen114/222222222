import {
  ChevronRight, Cpu, FolderOpen, GitFork, Maximize2, Minimize2, Paintbrush, Radio, RotateCcw, ScanEye, Users,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { lazy, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ArtworkState, ComfyHealth, Job } from '../../../shared/types.ts';
import { Activity } from './Activity.tsx';
import { Circuit, FLIGHT, place } from './Circuit.tsx';
import {
  demoDesk, duration, editors, isBusy, liveDesk, nameOf, owner, REVIEW, samples, script, thumbnail, type Exchange,
} from './collaboration.ts';
import { useFrames } from './FrameHandles.tsx';
import { SOURCE } from './frames.ts';
import { Media } from './Media.tsx';
import { Face, Quality, Station, tone } from './Station.tsx';
import { Spotlight } from './Spotlight.tsx';
import { setViewFlag, useCamera } from './useCamera.ts';
import { chooseRow, liveRows, materialLinks, pinnedJobs, sampleRows } from './execution.ts';
import { RunDock } from './RunDock.tsx';
import './crew.css';
import './spotlight.css';
import './frames.css';
import './engineering.css';

interface CrewProps {
  jobs: Job[];
  artwork: ArtworkState;
  events: Exchange[];
  demo: boolean;
  paint: boolean;
  comfy: ComfyHealth | null;
  local: boolean;
  onSettings: () => void;
  onSetMode: (demo: boolean, paint: boolean) => void;
  onSelectJob: (id: number) => void;
  onReview: () => void;
  onArtwork: () => void;
}

function useClock(demo: boolean, last: number, reduced: boolean) {
  const [time, setTime] = useState(() => demo ? 0 : Date.now());

  useEffect(() => {
    if (!demo) setTime(Date.now());
    if (reduced || (!demo && Date.now() - last > 3900)) return;
    let prev = performance.now();
    let request: number;
    const tick = (now: number) => {
      if (now - prev >= 1000 / 30) {
        const delta = Math.min(now - prev, 240);
        setTime(t => demo ? (t + delta) % duration : Date.now());
        prev = now;
      }
      if (demo || Date.now() - last < 3900) request = requestAnimationFrame(tick);
      else setTime(Date.now());
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [demo, last, reduced]);

  return demo && reduced ? 7000 : time;
}

const Atelier = lazy(() => import('./atelier/Atelier.tsx'));

export default function CrewView(props: CrewProps) {
  const reduced = !!useReducedMotion();
  const painting = props.paint;
  const choose = (mode: 'live' | 'demo' | 'paint') => {
    setViewFlag('paint', mode === 'paint');
    props.onSetMode(mode !== 'live', mode === 'paint');
  };
  const busy = props.jobs.filter(isBusy).length;
  const modes = <div className="crew-switch">
    <button aria-pressed={!props.demo} onClick={() => choose('live')}><span/>实时任务{props.demo && busy > 0 && ` (${busy})`}</button>
    <button aria-pressed={props.demo && !painting} onClick={() => choose('demo')}><Users size={14}/>协作演示</button>
    <button aria-pressed={painting} onClick={() => choose('paint')}><Paintbrush size={14}/>矢量共绘</button>
  </div>;
  return painting ? <Atelier reduced={reduced}>{modes}</Atelier>
    : <Stations {...props} reduced={reduced}>{modes}</Stations>;
}

function Stations({ jobs, artwork, events, demo, onSelectJob, onReview, onArtwork, comfy, local, onSettings, reduced, children }: CrewProps & { reduced:boolean; children:ReactNode }) {
  const time = useClock(demo, demo ? 0 : events[0]?.at ?? 0, reduced);
  const { inspected, focused, jobId, clear, open, track, auto, wide, widen } = useCamera(demo, reduced, time, jobs, events);
  const [dock, setDock] = useState<boolean>();
  const [dockHeight, setDockHeight] = useState<number>();
  const [dependencies, showDependencies] = useState(false);
  const [size, resize] = useState({ width: 0, height: 0 });
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize({
      width: entry.contentRect.width, height: entry.contentRect.height,
    }));
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  const small = size.width < 730;
  const { boxes, handles, resizing, reset, changed } = useFrames(size);
  const source = demo ? samples[0] : artwork.previewUrl;
  const live = useMemo(() => demo ? [] : liveRows(jobs), [demo, jobs]);
  const pinned = useMemo(() => pinnedJobs(live, jobId, dependencies), [live, jobId, dependencies]);
  const desks = editors.map(id => {
    const job = pinned.get(id);
    return demo ? demoDesk(id, time) : liveDesk(id, job ? [job] : jobs, source);
  });
  const cueCount = demo ? script.filter(e => time >= e.at).length : 0;
  const log = useMemo(() => demo ? script.slice(0, cueCount).reverse() : events, [demo, events, cueCount]);
  const filter = focused === SOURCE ? null : focused;
  const latest = log.find(e => filter == null || e.from === filter || e.to === filter);
  const rows = demo ? sampleRows(desks) : live;
  const paneId = desks.find(d => d.id === inspected)?.job?.id;
  const selected = chooseRow(rows, inspected, jobId ?? (auto ? log.find(e => e.to === inspected || e.from === inspected)?.jobId : paneId));
  // Demo dependencies only change when a handoff is announced, not on each animation frame.
  const linkTime = demo ? log[0]?.at ?? 0 : 0;
  const links = useMemo(() => dependencies
    ? materialLinks(demo ? sampleRows(editors.map(id => demoDesk(id,linkTime))) : live, linkTime, jobId)
    : undefined, [dependencies, demo, live, linkTime, jobId]);
  const expanded = dock ?? (size.width >= 580 && window.innerHeight >= (wide ? 665 : 775));
  const toggle = (id: number) => focused === id ? clear() : open(id);
  const running = jobs.filter(isBusy);
  const verifying = running.find(j => j.lane === 2 || j.kind === 4);
  const reviewing = jobs.filter(j => j.lane === 3);
  const approved = jobs.filter(j => j.lane === 4);
  const waiting = jobs.filter(j => j.lane === 0);
  const voted = demo && time >= 26600;
  const inbox = demo ? (voted ? [] : log.filter(e => e.to === REVIEW)) : reviewing;
  const reviewCount = inbox.length;
  const previews = inbox.map(item => 'lane' in item ? thumbnail(item) : item.media)
    .filter((url): url is string => !!url).slice(0, 2);
  const reviewLabel = voted ? '已确认' : reviewCount ? reviewCount + ' 件待审' : '暂无待审';
  const qaActive = demo ? time >= 7700 && time < 24800 : !!verifying;
  const checking = demo
    ? desks.filter(d => d.label === '已送检').map(d => d.id)
    : running.filter(j => j.lane === 2).map(owner);
  const delivery = demo ? voted && time < 28400 : log.some(e => e.to === 6 && time - e.at < FLIGHT);
  const planning = demo ? time < 4500 : jobs.some(j => j.status === 'queued');
  const working = demo ? desks.filter(d => d.busy).map(d => d.id) :
    editors.filter(id => running.some(j => j.lane === 1 && owner(j) === id));
  if (qaActive) working.push(5);
  if (planning) working.push(0);
  if (delivery) working.push(6);
  const qaMedia = demo ? log.find(e => e.to === 5)?.media : thumbnail(verifying || reviewing[0]);
  const files = demo ? (voted ? samples.slice(1) : []) : approved.map(thumbnail).filter((u): u is string => !!u);
  const delivered = demo ? files.length : approved.length;
  const info = demo ? (planning ? '拆解商品需求' : time < 10400 ? '同步构图与画框'
    : time < 16300 ? '汇总制作进度' : time < 24800 ? '协调返工与复检' : '汇总成品清单')
    : `${waiting.length} 待制作 · ${waiting.filter(j => j.blockedBy?.length).length} 等待前置`;
  const qaLabel = demo ? qaActive ? (time >= 22000 ? '复核画芯边界' : '比对原作细节') : time < 7700 ? '等待送检' : '4 项已核对'
    : verifying ? `#${verifying.id} · ${Math.round(verifying.progress)}%` : '等待送检';

  const guest = (id: number) => log.find(e => e.to === id && e.from !== 0 && e.from !== REVIEW
    && time - e.at >= FLIGHT * .75 && time - e.at < 3400)?.from;
  const rest = reviewCount ? '等待人工审核' : (!waiting.length || demo) && delivered ? '已整理成品' : '等待任务';
  const label = inspected === SOURCE ? (demo ? '鹤舞朝阳' : artwork.title)
    : inspected === 0 ? info : inspected === 5 ? qaLabel
    : inspected === 6 ? (delivered ? delivered + ' 件已采用' : '等待审核')
    : desks.find(d => d.id === inspected)?.label ?? '';
  const props = (id: number) => {
    const active = working.includes(id);
    const landing = log.some(e => e.to === id && time - e.at > FLIGHT * .72 && time - e.at < FLIGHT + 340);
    return {
      style: { ...place(boxes[id]), ...tone(id) },
      'data-active': active, 'data-arrival': landing, 'aria-pressed': focused === id,
      'data-tracked': auto && inspected === id,
      'data-side': small && boxes[id][3]*size.height/100 < 205 &&
        boxes[id][2]*size.width/100 > Math.max(215, 1.65*boxes[id][3]*size.height/100),
      'aria-label': nameOf(id) + '工位',
      title: '点击查看' + nameOf(id) + '详情，拖动边框调整大小',
      onClick: () => toggle(id),
      className: `crew-node ${editors.includes(id) ? 'crew-window' : 'crew-node-row'}`,
    };
  };
  return (
    <section aria-label="多 Agent 协作现场" className="crew-view" data-wide={wide} data-console={expanded}
      style={dockHeight == null ? undefined : { '--preferred': dockHeight+'px' } as CSSProperties}>
      <div className="crew-header">
        <h2><Radio size={18}/>协作现场</h2>
        <span className="crew-stat">7 位 Agent <i/> {working.length ? working.length+' 位工作中' : rest}</span>
        {!demo && <button className="engine-info" data-online={!local || Boolean(comfy?.online)} title="打开引擎与编排设置" onClick={onSettings}>
          <Cpu size={14}/>{local ? (comfy ? (comfy.online ? 'ComfyUI 在线' : 'ComfyUI 离线') : 'ComfyUI 连接中') : (comfy?.online ? '远程 ComfyUI 在线' : '云端引擎 在线')}
        </button>}
        <div className="crew-tools">
          {changed && <button title="还原工位布局" aria-label="还原工位布局" onClick={reset}><RotateCcw size={15}/></button>}
          <button aria-label="素材依赖" aria-pressed={dependencies} className="wire-toggle"
            title="查看工位间的素材依赖，选中任务可单独查看上下游" onClick={() => showDependencies(!dependencies)}>
            <GitFork size={15}/><span>依赖</span>
          </button>
          {!reduced && <button aria-pressed={auto} className="crew-follow" onClick={track}
            title={auto ? '退出跟拍' : '在画布中标出当前协作工位'}>
            <ScanEye size={16}/>{auto ? '跟拍中' : '跟拍'}
          </button>}
          <button aria-label={wide ? '退出大屏' : '放大画布'} title={wide ? '退出大屏' : '放大画布'}
            onClick={() => widen(!wide)}>{wide ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}</button>
        </div>
        {children}
      </div>

      <div className="crew-composition">
        <div className="crew-canvas" data-demo={demo}>
          <div ref={stage} className="crew-stage" data-small={small} data-sizing={resizing}>
            <div className="crew-overview">
              {size.width > 0 && <Circuit {...size} boxes={boxes} links={links} demo={demo} small={small} events={log} time={time} focused={inspected ?? focused} busy={working} checking={checking} reduced={reduced}/>}
              <button className="crew-input" aria-label="原作画芯" aria-pressed={focused === SOURCE} style={place(boxes[SOURCE])} onClick={() => toggle(SOURCE)}>
                <Media src={source} alt="原作画芯"/>
                <span className="crew-copy"><small>{demo ? '演示原作' : '当前原作'}</small><b>{demo ? '鹤舞朝阳' : artwork.title}</b></span>
              </button>
              <button {...props(0)}>
                <Face id={0} size={32}/><span className="crew-copy"><b>创意策划</b><small>{info}</small></span>
                <span className="crew-dispatch">
                  {desks.map(d => <i key={d.id} data-ready={demo ? time > script[d.id].at : !!d.job} style={tone(d.id)}/>)}
                </span>
              </button>
              {!small && <div className="crew-summary" style={{top: boxes[0][1]+'%'}}>
                <small>{links ? '工位间素材依赖' : demo ? '示例任务' : '实时任务'}</small>
                <b>{links ? `${links.length} 条连线 · ${links.filter(l => l.state === 'blocked').length} 条阻塞` : `${demo ? desks.filter(d => d.busy).length : running.length} 项进行中 · ${reviewCount} 项待审`}</b>
              </div>}
              {desks.map(d => (
                <button key={d.id} {...props(d.id)}>
                  <Station desk={d} guest={guest(d.id)} source={source} demo={demo} reduced={reduced}/>
                </button>
              ))}
              <button {...props(5)}>
                <Quality image={qaMedia || source} label={qaLabel} />
              </button>
              <button className="crew-gate" style={place(boxes[REVIEW])}
                aria-label={demo ? '筛选审核动态' : '打开审核队列，' + reviewLabel}
                aria-pressed={demo ? focused === REVIEW : undefined}
                onClick={() => demo ? (focused === REVIEW ? clear() : open(REVIEW)) : onReview()}>
                {previews.length > 0 && <span className="crew-proofs" aria-hidden="true">
                  {previews.map((src, i) => <img src={src} alt="" key={i}/>)}
                </span>}
                <span className="crew-review-label">{reviewLabel}<ChevronRight size={13}/></span>
              </button>
              <button {...props(6)}>
                <Face id={6} size={30}/>
                <span className="crew-copy"><b>交付助理</b><small>{delivery ? '整理成品' : delivered ? `${delivered} 件已采用` : '等待审核'}</small></span>
                <span className="crew-files"><FolderOpen size={26}/>
                  {files.slice(0,3).map((url,i) => <img src={url} alt="" key={i} style={{ rotate: (i-1)*13+'deg', left: 6+i*5 }}/>)}
                </span>
              </button>
              {size.width > 0 && handles}
            </div>
          </div>
          {latest ? (
            <div className="crew-ticker" key={latest.at + latest.text} style={tone(latest.from)}>
              <Face id={latest.from} size={16}/>
              <b>{nameOf(latest.from)}{latest.to != null && ' → ' + nameOf(latest.to)}</b>
              <span>{latest.text}</span>
            </div>
          ) : (
            <div className="crew-ticker" style={tone(filter ?? 0)}>
              <Face id={filter ?? 0} size={16}/>
              <b>{filter == null ? '协作动态' : nameOf(filter)}</b>
              <span>{filter != null ? '等待该成员的协作消息' : '等待任务交接'}</span>
            </div>
          )}
          <RunDock {...{rows,selected,demo,local,expanded}} expand={setDock} events={log} resize={setDockHeight}
            split={size.width >= 804} details={onSelectJob} review={onReview} artwork={onArtwork}
            choose={r => open(r.agent, r.id)}/>
        </div>
        {inspected != null && (!auto || !small && !wide) ? (
          <aside className="crew-details">
            <Spotlight id={inspected} jobId={jobId} title={demo ? '鹤舞朝阳' : artwork.title}
              events={log} time={time} busy={working} close={clear} guest={guest(inspected)} label={label}
              select={onSelectJob} artwork={onArtwork} {...{source, demo, reduced, auto, desks, jobs, open}}/>
          </aside>
        ) : <Activity jobs={jobs} demo={demo} focused={filter} events={log} clear={clear} select={onSelectJob}/>}
      </div>
    </section>
  );
}
