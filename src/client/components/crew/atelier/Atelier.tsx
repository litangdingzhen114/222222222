import {Crosshair, Download, Eye, EyeOff, Focus, Hand, Layers3, ListTree, Maximize2, Minimize2, Minus, MousePointer2, Pause, PenTool, Play, Plus, RotateCcw, Scan, Spline, SquarePen, Undo2, X} from 'lucide-react';
import {memo, useEffect, useRef, useState, type ReactNode, type RefObject, type CSSProperties} from 'react';
import {setViewFlag} from '../useCamera.ts';
import {artPathCount, bend, outlineOf, channels, operations, pathCount} from './crane.ts';
import {clamp, finish, layers, loop, phases, round, svgFile, type Op, type Pt} from './score.ts';
import {code,composition,idOf,initial,mountScene,sample,layerViews,lens,previews,signature,type Options} from './scene.ts';
import './atelier.css';

const Art = memo(function Art({sheet}:{sheet:RefObject<SVGSVGElement|null>}){
  return <svg ref={sheet} viewBox="0 0 627 627" className="vector-art" role="img" aria-label="鹤舞朝阳，七个图层并行绘制的 SVG"
    dangerouslySetInnerHTML={{__html:composition}}/>;
});
const Detail=memo(function Detail({detail}:{detail:RefObject<SVGSVGElement|null>}){
  return <svg ref={detail} aria-label="当前路径细节" viewBox="0 0 168 87" preserveAspectRatio="xMidYMid slice"
    dangerouslySetInnerHTML={{__html:lens}}/>;
});
const Thumbnail=memo(function Thumbnail({index,offset}:{index:number;offset?:Pt}){
  const [x,y,w,h]=layerViews[index].split(' ').map(Number);
  const box=[x+(offset?.[0]??0),y+(offset?.[1]??0),w,h].join(' ');
  return <svg className="v-thumb" viewBox={box} aria-hidden="true" dangerouslySetInnerHTML={{__html:previews[index]}}/>;
});
const colorVar=(i:number)=>({'--agent':layers[i].color} as CSSProperties);
const baseCamera={zoom:1,x:0,y:0};
type Edit=Pick<Options,'offsets'|'changes'>;
interface Gesture {
  id:number; start:Pt; origin:Pt; scale:number; layer?:number; moved?:boolean;
  knot?:{op:Op;handle:number};
}
function save({hidden,offsets,changes}:Options) {
  const blob=new Blob([svgFile(operations,hidden,offsets,changes)],{type:'image/svg+xml;charset=utf-8'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download='鹤舞朝阳'+(hidden.length?'·可见图层':'')+'.svg';
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(link.href),1500);
}
export default function Atelier({reduced,children}:{reduced:boolean;children:ReactNode}) {
  const sheet=useRef<SVGSVGElement>(null);
  const detail=useRef<SVGSVGElement>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const [wide,setWide]=useState(()=>new URLSearchParams(location.search).get('wide')==='1');
  const [paused,setPaused]=useState(reduced);
  const [opts,settings]=useState<Options>(initial);
  const [tab,selectTab]=useState<'operations'|'layers'>('layers');
  const [camera,move]=useState(baseCamera);
  const [drag,pan]=useState(false);
  const [edits,setEdits]=useState<Edit[]>([]);
  const press=useRef<Gesture>(undefined);
  const controls=useRef({time:reduced?finish:0,paused:reduced,opts,dirty:true});
  const [info,report]=useState(()=>sample(controls.current.time,opts));

  function choose(i:number) {
    settings(o=>({...o,inspect:undefined,pin:o.pin===i?null:i,hidden:o.hidden.filter(j=>j!==i)}));
  }
  function toggle(i:number) {
    settings(o=>{
      if(o.hidden.length===6 && !o.hidden.includes(i))return o;
      return {...o,inspect:undefined,pin:o.pin===i?null:o.pin,hidden:o.hidden.includes(i)?o.hidden.filter(j=>j!==i):[...o.hidden,i]};
    });
  }
  function release(){
    settings(o=>({...o,pin:null,inspect:undefined}));
  }
  function inspectOp(op:Op){
    setPaused(true);
    settings(o=>({...o,pin:op.agent,inspect:op.index,hidden:o.hidden.filter(j=>j!==op.agent)}));
  }
  function undo(){
    const edit=edits.at(-1);
    if(!edit)return;
    setEdits(list=>list.slice(0,-1));
    settings(o=>({...o,...edit}));
  }
  function playback(){
    if(paused && controls.current.time>=finish){restart();return;}
    if(paused)settings(o=>({...o,inspect:undefined}));
    setPaused(!paused);
  }
  function restart(){
    release();
    Object.assign(controls.current,{time:0,paused:false,dirty:true});
    setPaused(false);
  }
  function editFinished(){
    release();
    fit();
    Object.assign(controls.current,{time:finish,paused:true,dirty:true});
    settings(o=>({...o,wire:false,guides:true}));
    setPaused(true);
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
      if(e.defaultPrevented || document.querySelector('[role="dialog"]') ||
        (e.target instanceof Element && e.target.closest('input,textarea,[contenteditable=true]')))return;
      if((e.metaKey || e.ctrlKey) && e.key==='z' && !e.shiftKey && edits.length){
        e.preventDefault();undo();return;
      }
      if(e.key!=='Escape')return;
      if(camera.zoom!==1||drag)fit();
      else if(opts.pin!=null)release();
      else widen(false);
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[camera.zoom,drag,opts.pin,edits]);

  useEffect(()=>{
    const {frame,dispose}=mountScene(sheet.current!,detail.current!);
    const control=controls.current;
    let raf=0,last=0,visible=true,lastReport=-100;
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;});
    observer.observe(viewport.current!);
    function tick(now:number) {
      raf=requestAnimationFrame(tick);
      if(!visible || document.hidden || (control.paused && !control.dirty)){last=0;return;}
      if(last && now-last<1000/34 && !control.dirty)return;
      if(last && !control.paused)control.time=(control.time+Math.min(90,now-last)/1000)%loop;
      last=now;
      const current=frame(control.time,control.opts);
      if(control.dirty || now-lastReport>100){
        report(current);lastReport=now;
      }
      control.dirty=false;
    }
    raf=requestAnimationFrame(tick);
    return ()=>{observer.disconnect();dispose();cancelAnimationFrame(raf);};
  },[]);

  const {active,focus,phase,completed,closed}=info;
  const artVisible=closed?artPathCount-opts.hidden.reduce((sum,id)=>sum+channels[id].reduce((n,o)=>o.role==='art'?n+o.marks.length:n,0),0):0;
  const label=phases[phase]??phases[0];
  const offset=opts.offsets[focus]??[0,0];
  const state=paused?(closed?'编辑成稿':'已暂停'):closed?'成稿':info.parallel?`${info.parallel} 层并绘`:'换笔';
  const editable=opts.inspect!=null && !!active.handles && opts.guides;
  const currentPath=info.started?info.currentD:'';

  return <section aria-label="矢量共绘" className="crew-view drafting" data-wide={wide}>
    <div className="crew-header">
      <h2><PenTool size={16}/>鹤舞朝阳.svg</h2>
      <span className="crew-stat">共绘演示 <i/> {info.step} / {operations.length} 步</span>
      <div className="crew-tools">
        <button aria-label="重新绘制" onClick={restart} title="重新绘制"><RotateCcw size={15}/></button>
        <button aria-label={paused?'继续绘制':'暂停绘制'} title={paused?'继续绘制':'暂停绘制'} onClick={playback}>
          {paused?<Play size={15}/>:<Pause size={15}/>}
        </button>
        <button className="svg-edit" title="停在完整画面，点击羽片编辑" aria-label="编辑成稿" onClick={editFinished}><SquarePen size={15}/><span>编辑成稿</span></button>
        <button title="导出可见图层的完整矢量成稿" aria-label="导出成稿 SVG" onClick={()=>save(opts)} className="svg-save"><Download size={15}/><span>导出 SVG</span></button>
        <button aria-label={wide?'退出大屏':'放大画布'} title={wide?'退出大屏':'放大画布'} onClick={()=>widen(!wide)}>
          {wide?<Minimize2 size={15}/>:<Maximize2 size={15}/>}
        </button>
      </div>
      {children}
    </div>

    <div className="v-editor" data-pane={tab}>
      <section className="v-desk">
        <div className="v-headline" data-phase={phase}>
          <div className="v-head-left">
            <b>{label.title}</b>
            <span>{closed?artVisible+' 条可见成稿路径':label.note}</span>
          </div>
          <div className="v-metrics">
            <span title="包括辅助线和草图">累计路径 <strong>{info.count}</strong> / {pathCount}</span>
            <span><b>{info.progress.toFixed(1)}%</b></span>
          </div>
        </div>

        <div className="v-stage">
          <div className="v-rail" role="toolbar" aria-label="画布工具">
            <button aria-pressed={!drag} title="点击查看路径，拖动移动图层" aria-label="选择路径" onClick={()=>pan(false)}><MousePointer2/></button>
            <button aria-pressed={drag} title="平移画布" aria-label="平移画布" onClick={()=>{pan(true);if(camera.zoom===1)magnify(1.5);}}><Hand/></button>
            <i/>
            <button aria-pressed={opts.guides} aria-label="构图线与控制柄" title="构图线与控制柄" onClick={()=>settings({...opts,guides:!opts.guides})}><Spline/></button>
            <button aria-pressed={opts.pointers} aria-label="协作光标" title="协作光标" onClick={()=>settings({...opts,pointers:!opts.pointers})}><Crosshair/></button>
            <button aria-pressed={opts.wire} aria-label="轮廓视图" title="轮廓视图" onClick={()=>settings({...opts,wire:!opts.wire})}><Scan/></button>
            <span/>
            <button title="撤销编辑 (⌘Z)" aria-label="撤销编辑" disabled={!edits.length} onClick={undo}><Undo2/></button>
            <button title="放大" aria-label="放大" disabled={camera.zoom>=5} onClick={()=>magnify(1.4)}><Plus/></button>
            <button title="缩小" aria-label="缩小" disabled={camera.zoom<=1} onClick={()=>magnify(1/1.4)}><Minus/></button>
            <button title="适合窗口" aria-label="适合窗口" onClick={fit}><Focus/></button>
          </div>
          <div className="v-viewport" ref={viewport} data-pan={drag}>
            <div className="v-ticks horizontal"/><div className="v-ticks vertical"/>
            <div className="v-paper" style={{transform:`translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})`}}
              onPointerDown={e=>{
                if(!e.isPrimary || e.button!==0)return;
                const start:Pt=[e.clientX,e.clientY];
                if(drag) {
                  press.current={id:e.pointerId,start,origin:[camera.x,camera.y],scale:1};
                } else {
                  const element=e.target as Element;
                  const handle=element.getAttribute('data-knot');
                  const scale=627/sheet.current!.getBoundingClientRect().width;
                  if(handle!=null && opts.inspect!=null){
                    const op=operations[opts.inspect];
                    const origin=(opts.changes[op.index]?.handles??op.handles)?.[+handle];
                    if(!origin)return;
                    press.current={id:e.pointerId,start,origin,layer:op.agent,scale,knot:{op,handle:+handle}};
                  }else{
                    const id=element.closest('[data-id]')?.getAttribute('data-id');
                    if(id==null){release();return;}
                    const op=outlineOf(operations[+id]);
                    inspectOp(op);
                    if(op.role!=='art')return;
                    press.current={id:e.pointerId,start,origin:opts.offsets[op.agent]??[0,0],layer:op.agent,scale};
                  }
                }
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={e=>{
                const p=press.current;
                if(!p || p.id!==e.pointerId)return;
                const dx=e.clientX-p.start[0],dy=e.clientY-p.start[1];
                const layer=p.layer;
                if(layer==null){
                  const limit=e.currentTarget.offsetWidth*(camera.zoom-1)/2;
                  move({...camera,x:clamp(p.origin[0]+dx,-limit,limit),y:clamp(p.origin[1]+dy,-limit,limit)});
                  return;
                }
                if(!p.moved){
                  if(Math.hypot(dx,dy)<3)return;
                  p.moved=true;
                  setEdits(list=>[...list.slice(-49),{offsets:opts.offsets,changes:opts.changes}]);
                }
                if(p.knot){
                  const {op,handle}=p.knot;
                  const point:Pt=[round(clamp(p.origin[0]+dx*p.scale,-120,747)),round(clamp(p.origin[1]+dy*p.scale,-120,747))];
                  settings(o=>({...o,changes:bend(op,o.changes,handle,point)}));
                  return;
                }
                const position:Pt=[round(clamp(p.origin[0]+dx*p.scale,-250,250)),round(clamp(p.origin[1]+dy*p.scale,-250,250))];
                settings(o=>({...o,offsets:{...o.offsets,[layer]:position}}));
              }}
              onLostPointerCapture={()=>{press.current=undefined;}}>
              <Art sheet={sheet}/>
            </div>
          </div>
        </div>

        <div className="v-status" style={colorVar(focus)}>
          <div className="v-op-meta">
            <span className="v-live-pill"><i/>{state}</span>
            <code>{code(focus)} {layers[focus].name}</code>
            <span className="v-op-text">{editable?'拖动锚点调整羽形':info.started?active.title:'等待起笔'}</span>
            <span className="v-zoom-readout">{Math.round(camera.zoom*100)}%</span>
            <span className="v-coordinates">{info.started?`X ${info.coords[0].toFixed(1)}   Y ${info.coords[1].toFixed(1)}`:'—'}</span>
          </div>
        </div>
      </section>

      <aside className="v-inspector" style={colorVar(focus)}>
        <div className="v-active-card">
          <div className="v-inspect-top">
            <span className="v-step-label">路径检查</span>
            {opts.pin==null?<em>自动跟随</em>:<button onClick={release}>解除锁定<X size={12}/></button>}
          </div>

          <div className="v-zoom">
            <Detail detail={detail}/>
            {opts.pin!=null&&<button className="v-unpin" onClick={release} aria-label="取消锁定"><X size={13}/></button>}
          </div>

          <div className="v-props">
            <div className="v-action-line">
              <i className="v-dot"/>
              <strong>{info.started?active.action:'—'}</strong>
              <code>{info.started?idOf(active):''}</code>
              <span className="v-layer-chip">{code(focus)} {layers[focus].name}</span>
            </div>
            <code className="v-cmd" title={currentPath}>{currentPath||"尚未绘制"}</code>
            <p className="v-step-desc">{editable?'方点调整羽根和羽尖，圆点调整曲率':offset[0]||offset[1]?`图层偏移  X ${offset[0]}   Y ${offset[1]}`:'点选羽片调整曲线，拖动图形移动整层'}</p>
          </div>
        </div>

        <div className="v-tabs">
          <button aria-pressed={tab==='layers'} onClick={()=>selectTab('layers')}><Layers3 size={13}/>协作图层 (7)</button>
          <button aria-pressed={tab==='operations'} onClick={()=>selectTab('operations')}><ListTree size={13}/>操作记录</button>
        </div>

        <div className="v-log" aria-label="最近操作">
          {info.history.map(o=>{
            const sig=signature(o,info.time,opts.changes);
            return <button key={o.index} type="button" data-current={o.index===active.index}
              onClick={()=>inspectOp(o)} style={colorVar(o.agent)}
              title={o.title+' · '+sig}>
              <div className="v-log-head">
                <i className="v-dot"/>
                <span className="v-log-num">{idOf(o)}</span>
                <strong>{o.action}</strong>
                <span className="v-log-title-text">{o.title}</span>
              </div>
              <code className="v-log-sig">{sig}</code>
            </button>;
          })}
        </div>

        <div className="v-layers" data-paper={phase<3} aria-label="协作图层列表">
          {layers.map(({name},i)=>{
            const off=opts.hidden.includes(i);
            const head=info.heads[i];
            const running=info.live.includes(head);
            const title=off?'隐藏':info.time<head.at?'待绘制':completed[i]===channels[i].length?'已完成':head.title;
            return <div key={i} data-current={focus===i} data-active={running} data-off={off} style={colorVar(i)}>
              <button aria-label={name+'图层'} aria-pressed={opts.pin===i} onClick={()=>choose(i)} title={opts.pin===i?'解除锁定':'跟随'+name+'图层'}>
                <Thumbnail index={i} offset={opts.offsets[i]}/>
                <span className="v-layer-meta"><b><code>{code(i)}</code>{name}</b><span>{title}</span></span>
                <small>{completed[i]}/{channels[i].length}</small>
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
