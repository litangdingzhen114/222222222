import {Crosshair, Download, Eye, EyeOff, Focus, Hand, Layers3, ListTree, Maximize2, Minimize2, Minus, MousePointer2, Pause, PenTool, Play, Plus, RotateCcw, Scan, Spline, X} from 'lucide-react';
import {memo, useEffect, useRef, useState, type ReactNode, type RefObject, type CSSProperties} from 'react';
import {setViewFlag} from '../useCamera.ts';
import {artPathCount, channels, operations, pathCount} from './crane.ts';
import {batchNote, callSyntax, clamp, describeOp, finish, layers, loop, phases, svgFile, type Op, type Pt} from './score.ts';
import {code,composition,idOf,initial,mountScene,sample,sourceId,type Options} from './scene.ts';
import './atelier.css';

const Art = memo(function Art({sheet}:{sheet:RefObject<SVGSVGElement|null>}){
  return <svg ref={sheet} viewBox="0 0 627 627" className="vector-art" role="img" aria-label="鹤舞朝阳，七个图层并行绘制的 SVG"
    dangerouslySetInnerHTML={{__html:composition}}/>;
});
const colorVar=(i:number)=>({'--agent':layers[i].color} as CSSProperties);
const baseCamera={zoom:1,x:0,y:0};
function save(hidden:number[]) {
  const blob=new Blob([svgFile(operations,hidden)],{type:'image/svg+xml;charset=utf-8'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download='鹤舞朝阳'+(hidden.length?'·可见图层':'')+'.svg';
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(link.href),1500);
}
function opApproxCoords(op:Op):Pt {
  if(op.handles) return op.handles[3];
  const m=/M\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/.exec(op.marks[0]?.d||'');
  return m?[Number(m[1]),Number(m[2])]:[313.5,313.5];
}

export default function Atelier({reduced,children}:{reduced:boolean;children:ReactNode}) {
  const sheet=useRef<SVGSVGElement>(null);
  const detail=useRef<SVGSVGElement>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const [wide,setWide]=useState(()=>new URLSearchParams(location.search).get('wide')==='1');
  const [paused,setPaused]=useState(reduced);
  const [opts,settings]=useState<Options>(initial);
  const [tab,selectTab]=useState<'operations'|'layers'>('operations');
  const [camera,move]=useState(baseCamera);
  const [drag,pan]=useState(false);
  const press=useRef<{id:number;start:Pt;origin:Pt}>(undefined);
  const controls=useRef({time:reduced?finish:0,paused:reduced,opts,dirty:true});
  const [info,report]=useState(()=>sample(controls.current.time,opts));

  function choose(i:number) {
    settings(o=>({...o,pin:o.pin===i?null:i,hidden:o.hidden.filter(j=>j!==i)}));
  }
  function toggle(i:number) {
    settings(o=>{
      if(o.hidden.length===6 && !o.hidden.includes(i))return o;
      return {...o,pin:o.pin===i?null:o.pin,hidden:o.hidden.includes(i)?o.hidden.filter(j=>j!==i):[...o.hidden,i]};
    });
  }
  function restart(){
    controls.current.time=0;
    controls.current.dirty=true;
    setPaused(false);
  }
  function fit(){move(baseCamera);pan(false);}
  function magnify(delta:number){
    move(prev=>{
      const zoom=clamp(prev.zoom*delta,1,5);
      return zoom===1?baseCamera:{zoom,x:prev.x*zoom/prev.zoom,y:prev.y*zoom/prev.zoom};
    });
  }
  const widen=(value:boolean)=>{setViewFlag('wide',value);setWide(value);fit();};
  useEffect(()=>{Object.assign(controls.current,{paused,opts,dirty:true});},[paused,opts]);
  useEffect(()=>{ if(reduced)setPaused(true); },[reduced]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented || e.key!=='Escape' || document.querySelector('[role="dialog"]'))return;
      if(camera.zoom!==1||drag)fit();
      else if(opts.pin!=null)settings(o=>({...o,pin:null}));
      else widen(false);
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[camera.zoom,drag,opts.pin]);

  useEffect(()=>{
    const frame=mountScene(sheet.current!,detail.current!);
    const control=controls.current;
    let raf=0,last=0,visible=true,lastReport=-100;
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;});
    observer.observe(viewport.current!);
    function tick(now:number) {
      raf=requestAnimationFrame(tick);
      if(!visible || document.hidden || (control.paused && !control.dirty)){last=0;return;}
      if(last && now-last<1000/45 && !control.dirty)return;
      if(last && !control.paused)control.time=(control.time+Math.min(90,now-last)/1000)%loop;
      last=now;
      const current=frame(control.time,control.opts);
      if(control.dirty || now-lastReport>75){
        report(current);lastReport=now;
      }
      control.dirty=false;
    }
    raf=requestAnimationFrame(tick);
    return ()=>{observer.disconnect();cancelAnimationFrame(raf);};
  },[]);

  const {active,focus,phase,completed,closed}=info;
  const label=phases[phase]??phases[0];
  const liveSubtitle=batchNote(active,closed,pathCount,artPathCount);
  const liveNarration=closed
    ?'全部图层矢量合成完成，支持放大检查每根羽轴与麦丝，并可直接导出独立 SVG。'
    :describeOp(active);
  const activeCall=callSyntax(active,info.coords);

  return <section aria-label="矢量共绘" className="crew-view drafting" data-wide={wide}>
    <div className="crew-header">
      <h2><PenTool size={16}/>鹤舞朝阳.svg</h2>
      <span className="crew-stat">多 Agent 矢量工程台 <i/> STEP {info.step} / {operations.length}</span>
      <div className="crew-tools">
        <button aria-label="重新绘制" onClick={restart} title="重新绘制"><RotateCcw size={15}/></button>
        <button aria-label={paused?'继续绘制':'暂停绘制'} title={paused?'继续绘制':'暂停绘制'} onClick={()=>{
          if(paused && controls.current.time>=finish) restart();
          else setPaused(!paused);
        }}>
          {paused?<Play size={15}/>:<Pause size={15}/>}
        </button>
        <button title="导出可见图层的完整矢量成稿" aria-label="导出成稿 SVG" onClick={()=>save(opts.hidden)} className="svg-save"><Download size={15}/><span>导出 SVG</span></button>
        <button aria-label={wide?'退出大屏':'放大画布'} title={wide?'退出大屏':'放大画布'} onClick={()=>widen(!wide)}>
          {wide?<Minimize2 size={15}/>:<Maximize2 size={15}/>}
        </button>
      </div>
      {children}
    </div>

    <div className="v-editor" data-pane={tab}>
      <section className="v-desk">
        {/* Video 1 (YOImomos Miku SVG) + Video 2 (SOLIDWORKS) precision stage header */}
        <div className="v-headline" data-phase={phase}>
          <div className="v-head-left">
            <b>{label.title}</b>
            <span>{liveSubtitle}</span>
          </div>
          <div className="v-metrics">
            <span>SVG Elements: <strong>{info.count}</strong> / {pathCount}</span>
            <span>Progress: <b>{info.progress.toFixed(1)}%</b></span>
          </div>
          <div className="v-progress-track" aria-hidden="true"><i style={{width:`${info.progress}%`}}/></div>
        </div>

        <div className="v-stage">
          <div className="v-rail" role="toolbar" aria-label="画布工具">
            <button aria-pressed={!drag} title="选择路径" aria-label="选择路径" onClick={()=>pan(false)}><MousePointer2/></button>
            <button aria-pressed={drag} title="平移画布" aria-label="平移画布" onClick={()=>{pan(true);if(camera.zoom===1)magnify(1.5);}}><Hand/></button>
            <i/>
            <button aria-pressed={opts.guides} aria-label="构图线与控制柄" title="构图线与控制柄" onClick={()=>settings({...opts,guides:!opts.guides})}><Spline/></button>
            <button aria-pressed={opts.pointers} aria-label="协作光标" title="协作光标" onClick={()=>settings({...opts,pointers:!opts.pointers})}><Crosshair/></button>
            <button aria-pressed={opts.wire} aria-label="轮廓视图" title="轮廓视图" onClick={()=>settings({...opts,wire:!opts.wire})}><Scan/></button>
            <span/>
            <button title="放大" aria-label="放大" disabled={camera.zoom>=5} onClick={()=>magnify(1.4)}><Plus/></button>
            <button title="缩小" aria-label="缩小" disabled={camera.zoom<=1} onClick={()=>magnify(1/1.4)}><Minus/></button>
            <button title="适合窗口" aria-label="适合窗口" onClick={fit}><Focus/></button>
          </div>
          <div className="v-viewport" ref={viewport} data-pan={drag}>
            <div className="v-ticks horizontal"/><div className="v-ticks vertical"/>
            <div className="v-paper" style={{transform:`translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})`}}
              onPointerDown={e=>{
                if(!drag || e.button!==0)return;
                e.currentTarget.setPointerCapture(e.pointerId);
                press.current={id:e.pointerId,start:[e.clientX,e.clientY],origin:[camera.x,camera.y]};
              }}
              onPointerMove={e=>{
                const p=press.current;
                if(!drag || !p || p.id!==e.pointerId)return;
                const limit=e.currentTarget.offsetWidth*(camera.zoom-1)/2;
                move({...camera,x:clamp(p.origin[0]+e.clientX-p.start[0],-limit,limit),y:clamp(p.origin[1]+e.clientY-p.start[1],-limit,limit)});
              }}
              onLostPointerCapture={()=>{press.current=undefined;}}
              onClick={e=>{
                if(drag)return;
                const id=(e.target as Element).closest('[data-id]')?.getAttribute('data-id');
                if(id!=null)choose(operations[+id].agent);
                else settings({...opts,pin:null});
              }}>
              <Art sheet={sheet}/>
            </div>
          </div>
        </div>

        {/* Video 2 (CAD 1000 Hours) bottom CURRENT OPERATION narration bar */}
        <div className="v-status" style={colorVar(focus)}>
          <div className="v-op-meta">
            <em>CURRENT OPERATION</em>
            <span className="v-live-pill"><i/>{paused?'已暂停':closed?'已完成':active.role==='check'?'观察修正':'共绘中'}</span>
            <code>{code(focus)} {layers[focus].name}</code>
            <code className="v-zoom-readout">{Math.round(camera.zoom*100)}%</code>
          </div>
          <p className="v-op-text">{liveNarration}</p>
        </div>
      </section>

      {/* Video 2 (SOLIDWORKS) Right Telemetry Sidebar: ACTIVE STEP card + ALL ACTIONS centered feed + Layers */}
      <aside className="v-inspector" style={colorVar(focus)}>
        <div className="v-side-progress" aria-hidden="true"><i style={{width:`${info.progress}%`}}/></div>

        <div className="v-active-card">
          <div className="v-inspect-top">
            <span className="v-step-label">ACTIVE STEP {active.index+1}</span>
            {opts.pin==null?<em>自动跟随</em>:<button onClick={()=>settings({...opts,pin:null})}>解除锁定<X size={12}/></button>}
          </div>

          <div className="v-zoom">
            <svg ref={detail} viewBox="0 0 168 87" preserveAspectRatio="xMidYMid slice" aria-label="当前路径细节"><use href={'#'+sourceId}/></svg>
            <small>× 3.7</small>
          </div>

          <div className="v-props">
            <div className="v-action-line">
              <i className="v-dot"/>
              <strong>{active.action}</strong>
              <code>{idOf(active)}</code>
              <span className="v-layer-chip">{code(focus)} {layers[focus].name}</span>
            </div>
            <code className="v-cmd" title={activeCall}>{activeCall}</code>
            <p className="v-step-desc">{liveNarration}</p>
          </div>
        </div>

        {/* 7-Agent quick-pin bar */}
        <div className="v-agents-bar" role="group" aria-label="快速锁定 Agent 图层">
          {layers.map(({name},i)=>{
            const off=opts.hidden.includes(i);
            return <button key={i} type="button" style={colorVar(i)} data-current={focus===i} data-pinned={opts.pin===i} data-off={off}
              title={`锁定 ${code(i)} ${name}`} onClick={()=>choose(i)}>
              <i/><span>{code(i)}</span>
            </button>;
          })}
        </div>

        <div className="v-tabs">
          <button aria-pressed={tab==='operations'} onClick={()=>selectTab('operations')}><ListTree size={13}/>ALL ACTIONS</button>
          <button aria-pressed={tab==='layers'} onClick={()=>selectTab('layers')}><Layers3 size={13}/>协作图层 (7)</button>
        </div>

        {/* Centered ALL ACTIONS telemetry list (past + highlighted ACTIVE + upcoming, matching SOLIDWORKS video) */}
        <div className="v-log" aria-label="全部操作步骤">
          {info.timeline.map(o=>{
            const isCurrent=o.index===active.index;
            const isFuture=o.index>active.index && !closed;
            const coords=isCurrent?info.coords:opApproxCoords(o);
            const sig=callSyntax(o,coords);
            return <button key={o.index} type="button" data-current={isCurrent} data-future={isFuture}
              onClick={()=>{if(opts.pin!==o.agent)choose(o.agent);}} style={colorVar(o.agent)}
              title={o.title+' · '+sig}>
              <div className="v-log-head">
                <i className="v-dot"/>
                <span className="v-log-num">{o.index+1}</span>
                <strong>{o.action}</strong>
                <span className="v-log-title-text">{o.title}</span>
              </div>
              <code className="v-log-sig">{sig}</code>
            </button>;
          })}
        </div>

        {/* 7 Layers visibility & progress list */}
        <div className="v-layers" aria-label="协作图层列表">
          {layers.map(({name,part},i)=>{
            const off=opts.hidden.includes(i);
            return <div key={i} data-current={focus===i} data-off={off} style={colorVar(i)}>
              <button aria-label={name+'图层'} aria-pressed={opts.pin===i} onClick={()=>choose(i)} title={opts.pin===i?'解除锁定':'跟随'+name+'图层'}>
                <code>{code(i)}</code><b>{name}</b><span>{part}</span><small>{completed[i]}/{channels[i].length}</small>
              </button>
              <button aria-label={(off?'显示':'隐藏')+name} title={off?'显示':'隐藏'} disabled={!off&&opts.hidden.length===6} onClick={()=>toggle(i)}>
                {off?<EyeOff size={13}/>:<Eye size={13}/>}
              </button>
            </div>;
          })}
        </div>
      </aside>
    </div>
  </section>;
}
