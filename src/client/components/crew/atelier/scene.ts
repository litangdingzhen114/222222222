import {channels,operations,pathCount,stack} from './crane.ts';
import {clamp,defs,describeOp,field,finish,layers,loop,mix,opMarkup,phaseAt,revisedShape,round,transform,xy,type Changes,type Offsets,type Op,type Pt} from './score.ts';

export const code=(i:number)=>String(i+1).padStart(2,'0');
export const idOf=(op:Op)=>'P'+String((op.edit?.target??op).index+1).padStart(3,'0');
export type Options={pin:number|null;hidden:number[];guides:boolean;pointers:boolean;wire:boolean;offsets:Offsets;changes:Changes;inspect?:number};
export const initial:Options={pin:null,hidden:[],guides:true,pointers:true,wire:false,offsets:{},changes:{}};
const cuts=[0,2,3,0,2,1,4,5,6,1,4,3];
const edits=operations.filter(o=>o.edit);
const revisions=new Map(edits.map(op=>[op.edit!.target,op]));
export function signature(op:Op,time:number,changes:Changes={}){
  if(changes[op.index])return changes[op.index]!.paths[0];
  const change=revisions.get(op);
  return change?revisedShape(change,time).d:describeOp(op);
}
const previous=new Map<Op,Op>();
for(const list of channels)list.slice(1).forEach((op,i)=>previous.set(op,list[i]));
const totals:number[]=[];
let n=0;
for(const op of operations)totals.push(n+=op.marks.length);

function progress(op:Op,time:number){
  const elapsed=clamp((time-op.at)/(op.until-op.at));
  const travel=op.edit?0:.19;
  const t=clamp((elapsed-travel)/(1-travel));
  return {draw:t*.45+t*t*(3-2*t)*.55,travel:travel?clamp(elapsed/travel):1};
}
const extent=(op:Op,t:number)=>t*(1+.31*(op.marks.length-1));
function alpha(time:number,op:Op,opts:Options) {
  if(time<op.at || opts.hidden.includes(op.agent))return 0;
  if(op.role==='guide')return opts.guides?1-clamp((time-2.6)/3.9):0;
  if(op.role==='draft')return 1-clamp((time-6.1)/5.25);
  if(op.role==='check')return time<op.until?1:0;
  return 1;
}

export function sample(time:number,opts:Options) {
  const heads=channels.map(ops=>ops.findLast(op=>op.at<=time)??ops[0]);
  const completed=heads.map((op,i)=>channels[i].indexOf(op)+(op.until<=time?1:0));
  const index=operations.findLastIndex(o=>o.at<=time);
  let count=totals[index]??0;
  const running=heads.filter(o=>time>=o.at && time<o.until);
  for(const op of running){
    const amount=extent(op,progress(op,time).draw);
    count-=op.marks.filter((_,i)=>amount<=i*.31).length;
  }
  const live=running.filter(o=>alpha(time,o,opts)>0);
  const visible=heads.filter(o=>!opts.hidden.includes(o.agent)&&o.at<=time);
  const resting=visible.filter(o=>time-o.until<.15);
  const preferred=cuts[Math.floor(time/2.4)%cuts.length];
  const auto=resting.find(o=>o.agent===preferred)??live[0]??visible.sort((a,b)=>b.at-a.at)[0]??heads.find(o=>!opts.hidden.includes(o.agent));
  const active=opts.inspect!=null?operations[opts.inspect]:opts.pin!=null?heads[opts.pin]:auto??heads[0];
  const scope=opts.pin==null?operations:channels[opts.pin];
  const history=scope.filter(o=>o.at<=time).slice(-15).reverse();
  return {
    phase:phaseAt(time),count,step:index+1,progress:time>=finish?100:Math.min(99.9,Math.floor(count/pathCount*1000)/10),
    focus:active.agent,active,heads,closed:time>=finish,completed,history,coords:[0,0] as Pt,
    time,live,currentD:active.marks[0]?.d??'',started:time>=active.at,parallel:live.length,
  };
}
// Refer to individual objects. Referencing the entire changing artboard
// forces the browser to rebuild thousands of SVG instances on each stroke.
const instance=(op:Op)=>`<use href="#straw-op-${op.index}"/>`;
const body=stack.map(op=>opMarkup(op).replace('<g ',`<g id="straw-op-${op.index}" style="display:none" `)).join('');
const cursors=layers.map(({color,name},i)=>`<g data-index="${i}" style="display:none" stroke="${color}" fill="none">
  <path d="M-9 0H-3M3 0H9M0 -9V-3M0 3V9" stroke="#13181f" stroke-opacity=".6" stroke-width="2.7"/>
  <path d="M-9 0H-3M3 0H9M0 -9V-3M0 3V9" stroke-width="1.45"/>
  <circle r="2.8" stroke-width="1.5" fill="#14191c"/>
  <g class="vector-tag" stroke="none" font-family="system-ui" font-weight="600" font-size="11" text-anchor="middle">
    <g><rect x="8" y="6" width="48" height="18" rx="2" fill="${color}"/>
      <text x="32" y="19" fill="#0d1419">${code(i)} ${name}</text></g>
    <g><rect x="8" y="6" width="20" height="15" rx="2" fill="#11171f" fill-opacity=".9"/>
      <text x="18" y="17" fill="${color}" font-size="10">${code(i)}</text></g>
  </g></g>`).join('');
export const layerViews=['103 17 316 297','273 -9 260 295','20 140 380 225','367 90 254 240','146 220 345 300','-34 245 350 422','0 404 627 275'];
export const previews=layers.map((_,i)=>stack.filter(op=>op.agent===i).map(instance).join(''));
export const lens=`<use href="#straw-ground"/><g class="v-work" stroke-linejoin="round" stroke-linecap="round">${stack.map(instance).join('')}</g>
  <use href="#straw-handles"/><path class="v-tip" d="M-6 0H6 M0 -6V6" fill="none" stroke-width="1.1"/>`;
export const composition=`${defs}<g stroke-linecap="round" stroke-linejoin="round">
  <g id="straw-ground"><path fill="#F8F8F4" d="M0 0H627V627H0Z"/>
  <g class="v-grid" stroke="#8a94a0" stroke-width=".55" opacity=".24"><path d="M104.5 0V627M209 0V627M313.5 0V627M418 0V627M522.5 0V627M0 104.5H627M0 209H627M0 313.5H627M0 418H627M0 522.5H627"/></g>
  <g class="v-base" opacity="0">${field}</g></g>
  <g class="v-work">${body}</g>
  <g id="straw-handles" class="v-handles" fill="#F7FAFF" stroke-width="1.2" style="display:none"><path fill="none"/><path fill="none" stroke-dasharray="3.5 2.5"/>
  <rect data-knot="0" width="6.5" height="6.5"/><rect data-knot="3" width="6.5" height="6.5"/><circle data-knot="1" r="3"/><circle data-knot="2" r="3"/></g>
  <g class="v-pointers">${cursors}</g></g>`;

export function mountScene(svg:SVGSVGElement,zoom:SVGSVGElement) {
  const nodes=Array.from(svg.querySelectorAll<SVGGElement>('[data-id]')).sort((a,b)=>Number(a.dataset.id)-Number(b.dataset.id));
  const paint=nodes.map(g=>Array.from(g.children) as SVGPathElement[]);
  const pointers=Array.from(svg.querySelectorAll<SVGGElement>('[data-index]'));
  const handles=svg.querySelector<SVGGElement>('.v-handles')!;
  const [arc,arms,start,end,c1,c2]=Array.from(handles.children);
  const base=svg.querySelector<SVGGElement>('.v-base')!;
  const grid=svg.querySelector<SVGGElement>('.v-grid')!;
  const work=svg.querySelector<SVGGElement>('.v-work')!;
  const detailTip=zoom.querySelector<SVGPathElement>('.v-tip')!;
  const detailWork=zoom.querySelector<SVGGElement>('.v-work')!;
  // Measuring an attached path between each pair of style writes forces
  // a document layout. Cache geometry on detached paths instead.
  const measures=new WeakMap<SVGPathElement,{path:SVGPathElement;length:number}>();
  function measure(el:SVGPathElement){
    let hit=measures.get(el);
    if(!hit){
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d',el.getAttribute('d')!);
      hit={path,length:path.getTotalLength()};
      measures.set(el,hit);
    }
    return hit;
  }
  const cache=operations.map(()=>({opacity:0,t:-1}));
  function update(op:Op,time:number,opts:Options) {
    if(op.edit)return;
    const node=nodes[op.index];
    const opacity=alpha(time,op,opts);
    const last=cache[op.index];
    if(opacity===0) {
      if(last.opacity)node.style.display='none';
      last.opacity=0;return;
    }
    if(!last.opacity)node.style.display='';
    if(last.opacity!==opacity)node.style.opacity=String(opacity);
    last.opacity=opacity;
    const t=progress(op,time).draw;
    if(t===last.t)return;
    last.t=t;
    paint[op.index].forEach((p,i)=>{
      if(t===1){p.removeAttribute('style');return;}
      const m=op.marks[i];
      const u=clamp(extent(op,t)-.31*i);
      if(!u){p.style.opacity='0';return;}
      p.style.opacity=String(m.opacity);
      if(m.fill!=='none'){
        p.style.fillOpacity=String(clamp((u-.63)/.37));
        if(m.stroke==='none' && op.until-op.at>.18){
          p.style.stroke=layers[op.agent].color;
          p.style.strokeWidth='1.1';
        }
      }
      const len=measure(p).length;
      p.style.strokeDasharray=`${len*u} ${len+1}`;
    });
  }
  function markIndex(op:Op,time:number){
    const t=extent(op,progress(op,time).draw);
    return Math.min(op.marks.length-1,Math.max(0,Math.ceil((t-1)/.31)));
  }
  function tip(op:Op,time:number):Pt {
    if(op.edit)return revisedShape(op,time).p;
    const {travel,draw}=progress(op,time);
    const t=extent(op,draw);
    const k=markIndex(op,time);
    const {path,length}=measure(paint[op.index][k]);
    const pt=path.getPointAtLength(length*clamp(t-.31*k));
    const dest:Pt=[pt.x,pt.y];
    const prev=previous.get(op);
    if(!prev || travel===1|| !cache[prev.index].opacity)return dest;
    return mix(tip(prev,prev.until),dest,travel*travel*(3-2*travel));
  }
  let lastTime=-1,lastId=-1,center:Pt=[313,313],lastOffsets:Offsets|undefined;
  let lastOptions:Options|undefined,lastResult:ReturnType<typeof sample>|undefined;
  let lastSubject:Op|undefined,target:Pt=[313,313];
  let ratio=2,penScale=1;
  const resize=new ResizeObserver(entries=>{
    for(const {target,contentRect:box} of entries){
      if(target===zoom && box.height)ratio=box.width/box.height;
      if(target===svg && box.width)penScale=clamp(627/box.width,.83,1.7);
    }
  });
  resize.observe(zoom);
  resize.observe(svg);
  const frame=(time:number,opts:Options)=>{
    const result=sample(time,opts);
    const {active,focus,closed}=result;
    if(closed && lastTime>=finish && opts===lastOptions && lastResult){
      lastTime=time;
      svg.style.opacity=String(1-clamp((time-loop+.55)/.55));
      return lastResult;
    }
    lastResult=result;
    svg.style.opacity=String(1-clamp((time-loop+.55)/.55));
    work.classList.toggle('v-wire',opts.wire);
    detailWork.classList.toggle('v-wire',opts.wire);
    base.style.opacity=opts.wire?'0':String(clamp((time-9.3)/3.1));
    grid.style.display=opts.guides && time<7.15?'':'none';
    if(lastOffsets!==opts.offsets){
      for(const [i,ops] of channels.entries()){
        if(opts.offsets[i]===lastOffsets?.[i])continue;
        for(const op of ops)nodes[op.index].setAttribute('transform',transform(opts.offsets[i]));
      }
      lastOffsets=opts.offsets;
    }
    if(lastOptions?.changes!==opts.changes){
      const old=lastOptions?.changes??{};
      for(const id of new Set([...Object.keys(old),...Object.keys(opts.changes)])){
        const op=operations[+id];
        const diff=opts.changes[op.index];
        if(diff===old[op.index])continue;
        paint[op.index].forEach((path,i)=>{
          measures.delete(path);
          path.setAttribute('d',diff?.paths[i]??op.marks[i].d);
        });
        cache[op.index].t=-1;
      }
    }
    // Patch the actual target contour, including when revisiting an earlier
    // frame, instead of drawing a second, unrelated annotation over it.
    for(const op of edits){
      const path=paint[op.edit!.target.index][0];
      const {d}=revisedShape(op,time);
      if(path.getAttribute('d')!==d){measures.delete(path);path.setAttribute('d',d);}
    }
    if(time>=lastTime && opts===lastOptions){
      // Only a handful of the 600 operations can be changing at once.
      for(const op of operations){
        if(op.at>time)break;
        if(op.until>=lastTime || (op.role!=='art' && cache[op.index].opacity))update(op,time,opts);
      }
    } else {
      for(const op of operations)update(op,time,opts);
    }
    lastOptions=opts;
    handles.style.display='none';
    handles.classList.toggle('is-editable',opts.inspect!=null && !!active.handles);
    const labels:Pt[]=[];
    detailTip.style.display='none';
    const order=[active,...result.heads.filter(o=>o.agent!==focus)];
    for(const head of order){
      const i=head.agent,primary=focus===i;
      const op=primary?active:head;
      const cursor=pointers[i];
      const visible=opts.pointers && !closed && opts.inspect==null && time<op.until && alpha(time,op,opts)>.05;
      cursor.style.display=visible?'':'none';
      if(!primary && !visible)continue;
      const [dx,dy]=opts.offsets[i]??[0,0];
      const [u,v]=tip(op,time);
      const x=round(u+dx),y=round(v+dy);
      if(visible){
        cursor.setAttribute('transform',`translate(${x} ${y}) scale(${penScale})`);
        const tag=cursor.lastElementChild as SVGGElement;
        const tx=x>627-58*penScale?(primary?-64:-36):0;
        const ty=y>627-26*penScale?-30:0;
        const point:Pt=[x+(tx+(primary?32:18))*penScale,y+(ty+14)*penScale];
        const crowded=labels.some(([a,b])=>Math.abs(point[0]-a)<40*penScale && Math.abs(point[1]-b)<19*penScale);
        tag.style.display=crowded?'none':'';
        if(!crowded)labels.push(point);
        tag.setAttribute('transform',`translate(${tx} ${ty})`);
        (tag.children[0] as SVGGElement).style.display=primary?'':'none';
        (tag.children[1] as SVGGElement).style.display=primary?'none':'';
      }
      if(!primary)continue;
      if(visible){
        detailTip.style.display='';
        detailTip.setAttribute('stroke',layers[i].color);
        detailTip.setAttribute('transform',`translate(${x} ${y})`);
      }
      result.coords=[x,y];
      const selected=(op.edit?.target??op);
      const mark=opts.inspect!=null || op.edit || time>=op.until?0:markIndex(op,time);
      const d=paint[selected.index][mark].getAttribute('d')!;
      result.currentD=d;
      if(!opts.guides || !result.started || (opts.inspect==null && (closed||time>=op.until)))continue;
      if(op.edit || op.handles || opts.inspect!=null){
        handles.style.display='';
        handles.setAttribute('transform',transform(opts.offsets[i]));
        handles.setAttribute('stroke',layers[i].color);
        arc.setAttribute('d',paint[selected.index][0].getAttribute('d')!);
        const points:Pt[]=opts.changes[op.index]?.handles??op.handles??(op.edit?[op.edit.from,[u,v] as Pt]:[]);
        arms.setAttribute('d',op.handles?`M${xy(points[0])}L${xy(points[1])}M${xy(points[3])}L${xy(points[2])}`:op.edit?`M${xy(points[0])}L${xy(points[1])}`:'');
        [start,c1,c2,end].forEach((node,j)=>{
          const point=points[j];
          node.setAttribute('visibility',point?'visible':'hidden');
          if(point){
            const size=opts.inspect!=null?penScale*1.45:1;
            const pad=j===0 || j===3?3.25*size:0;
            node.setAttribute('transform',`translate(${point[0]-pad} ${point[1]-pad}) scale(${size})`);
          }
        });
      }
    }
    // Hold on the subject while the pen moves. Only pan along strokes
    // larger than the lens. Do not whip back to the start of every hatch.
    const dt=time-lastTime;
    const subject=active.edit?.target??active;
    const [dx,dy]=opts.offsets[focus]??[0,0];
    if(lastSubject!==subject || active.edit || dt<=0 || !result.started){
      const {path,length}=measure(paint[subject.index][0]);
      const points=[0,.25,.5,.75].map(t=>path.getPointAtLength(length*t));
      target=points.reduce<Pt>(([x,y],p)=>[x+p.x/4,y+p.y/4],[0,0]);
      lastSubject=result.started?subject:undefined;
    }
    const w=clamp(105*ratio,140,236),h=w/ratio;
    const [x,y]=result.coords;
    const anchor:Pt=[clamp(target[0]+dx,x-w*.36,x+w*.36),clamp(target[1]+dy,y-h*.36,y+h*.36)];
    const factor=lastId===focus&&dt>0?1-Math.exp(-dt*5):1;
    center=mix(center,anchor,factor);
    lastId=focus;lastTime=time;
    zoom.setAttribute('viewBox',`${clamp(center[0]-w/2,0,627-w)} ${clamp(center[1]-h/2,0,627-h)} ${w} ${h}`);
    return result;
  };
  return {frame,dispose:()=>resize.disconnect()};
}
