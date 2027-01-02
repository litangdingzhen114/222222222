import {channels, operations, pathCount, stack} from './crane.ts';
import {clamp, defs, field, finish, layers, loop, opMarkup, phaseAt, round, xy, type Op, type Pt} from './score.ts';

export const code=(i:number)=>String(i+1).padStart(2,'0');
export const idOf=(op:Op)=>'P'+String(op.index+1).padStart(3,'0');
export type Options={pin:number|null;hidden:number[];guides:boolean;pointers:boolean;wire:boolean};
export type Report={
  phase:number;count:number;step:number;progress:number;focus:number;active:Op;coords:Pt;closed:boolean;heads:Op[];
  completed:number[];history:Op[];timeline:Op[];
};
export const initial:Options={pin:null,hidden:[],guides:true,pointers:true,wire:false};
const walk=[0,1,2,3,4,5,6,1,2,4,3,5,6,1,4,3];
const totals:number[]=[];
let n=0;
for(const op of operations) totals.push(n+=op.marks.length);

export function sample(time:number,options:Options):Report {
  const valid=(id:number)=>!options.hidden.includes(id);
  const heads=channels.map(ops=>ops.findLast(op=>op.at<=time)??ops[0]);
  const completed=heads.map((op,i)=>channels[i].indexOf(op)+(op.until<=time?1:0));
  const auto=walk[Math.floor(time/1.95)%walk.length];
  const focus=options.pin??(valid(auto) && heads[auto].at<=time?auto:heads.findIndex(o=>valid(o.agent)&&o.at<=time));
  const active=heads[focus<0?0:focus];
  const index=operations.findLastIndex(o=>o.at<=time);
  const count=totals[index]??0;
  const scoped=options.pin==null?operations:channels[options.pin];
  const activePos=Math.max(0,scoped.indexOf(active));
  const history=operations.slice(0,index+1).filter(o=>options.pin==null||o.agent===options.pin).slice(-12).reverse();
  // CAD-style centered timeline window: 4 completed steps above + active step + 4 upcoming steps below
  const startIdx=Math.max(0,Math.min(Math.max(0,scoped.length-9),activePos-4));
  const timeline=scoped.slice(startIdx,startIdx+9);
  return {
    phase:phaseAt(time),count,step:Math.max(1,index+1),
    progress:time>=finish?100:Math.min(99.9,Math.floor(count/pathCount*1000)/10),
    focus:active.agent,active,heads,closed:time>=finish,completed,history,timeline,coords:[0,0] as Pt,
  };
}

const frameId='straw-vector-composition';
export const sourceId=frameId;
const cursorDefs=layers.map(({color},i)=>`<g data-index="${i}" style="display:none" stroke="${color}" fill="none">
  <circle class="v-pulse" r="11" stroke-width="1.4" opacity="0"/>
  <circle class="v-ring" r="6.2" stroke-width="1.15" opacity=".45"/>
  <path d="M-12 0H-4M4 0H12M0 -12V-4M0 4V12" stroke-width="1.5"/>
  <circle r="3" stroke-width="1.25" fill="#0d1118"/>
  <g class="vector-tag"><rect x="9" y="-11" width="58" height="17" rx="3.5" fill="${color}" stroke="#0b0f16" stroke-width=".7"/><text x="38" y="1" stroke="none" fill="#0a0f16" text-anchor="middle" font-family="ui-monospace,SFMono-Regular,monospace" font-weight="700" font-size="8.5">${code(i)} · PEN</text></g></g>`).join('');
const body=stack.map(op=>opMarkup(op).replace('<g ','<g style="display:none" ')).join('');
export const composition=`${defs}<g id="${frameId}" stroke-linecap="round" stroke-linejoin="round">
  <path fill="#F8F8F4" d="M0 0H627V627H0Z"/>
  <g class="v-grid" stroke="#8a94a0" stroke-width=".55" opacity=".24"><path d="M104.5 0V627M209 0V627M313.5 0V627M418 0V627M522.5 0V627M0 104.5H627M0 209H627M0 313.5H627M0 418H627M0 522.5H627"/></g>
  <g class="v-base" opacity="0">${field}</g>
  <g class="v-work">${body}</g>
  <g class="v-handles" fill="#F7FAFF" stroke-width="1.15"><path fill="none"/><path fill="none" stroke-dasharray="3.5 2.5"/>
  <rect width="6.5" height="6.5"/><rect width="6.5" height="6.5"/><circle r="3"/><circle r="3"/></g>
  <g class="v-pointers">${cursorDefs}</g></g>`;

function alpha(time:number,op:Op,opts:Options) {
  if(time<op.at || opts.hidden.includes(op.agent))return 0;
  if(op.role==='guide')return opts.guides?1-clamp((time-9.2)/2.1):0;
  if(op.role==='draft')return 1-clamp((time-9.5)/2.2);
  if(op.role==='check')return opts.guides?1-clamp((time-11.2)/0.85):0;
  return 1;
}

export function mountScene(svg:SVGSVGElement,zoom:SVGSVGElement) {
  const nodes=Array.from(svg.querySelectorAll<SVGGElement>('[data-id]')).sort((a,b)=>Number(a.dataset.id)-Number(b.dataset.id));
  const paint=nodes.map(g=>Array.from(g.children) as SVGPathElement[]);
  const pointers=Array.from(svg.querySelectorAll<SVGGElement>('[data-index]'));
  const handles=svg.querySelector<SVGGElement>('.v-handles')!;
  const [arc,arms,start,end,c1,c2]=Array.from(handles.children);
  const base=svg.querySelector<SVGGElement>('.v-base')!;
  const grid=svg.querySelector<SVGGElement>('.v-grid')!;
  const work=svg.querySelector<SVGGElement>('.v-work')!;
  const lengths=new WeakMap<SVGPathElement,number>();
  function length(el:SVGPathElement){
    if(!lengths.has(el))lengths.set(el,el.getTotalLength());
    return lengths.get(el)!;
  }
  const cache=operations.map(()=>({opacity:0,t:-1}));
  function update(op:Op,time:number,opts:Options) {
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
    const t=clamp((time-op.at)/(op.until-op.at));
    if(t===last.t)return;
    last.t=t;
    const paths=paint[op.index];
    paths.forEach((p,i)=>{
      if(t===1){
        p.removeAttribute('style');return;
      }
      const m=op.marks[i];
      const u=clamp(t*(1+.31*(paths.length-1))-.31*i);
      if(!u){p.style.opacity='0';return;}
      p.style.opacity=String(m.opacity);
      if(m.fill!=='none'){
        p.style.fillOpacity=String(clamp((u-.28)/.72));
        if(m.stroke==='none' && op.until-op.at>.18){
          p.style.stroke=layers[op.agent].color;
          p.style.strokeWidth='1.1';
        }
      }
      const len=length(p);
      p.style.strokeDasharray=`${len*u} ${len+1}`;
    });
  }
  let lastId=-1, lastTime=-1, center:Pt=[313,313];
  function frame(time:number,opts:Options) {
    const result=sample(time,opts);
    const {active,focus,closed}=result;
    const fade=clamp((time-loop+.65)/.65);
    svg.style.opacity=String(1-fade);
    work.classList.toggle('v-wire',opts.wire);
    // Clean drafting paper during Stage 1 (0..5.4s), then smooth linen ground reveal in Stage 2A (5.4..7.6s)
    base.style.opacity=opts.wire?'0':String(clamp((time-5.4)/2.2));
    grid.style.display=opts.guides && time<9.6?'':'none';
    for(const op of operations)update(op,time,opts);
    handles.style.display='none';
    for(const op of result.heads){
      const i=op.agent, primary=i===focus;
      const cursor=pointers[i];
      const t=clamp((time-op.at)/(op.until-op.at));
      const visible=opts.pointers && !closed && alpha(time,op,opts)>.05 && (t<1 || primary);
      cursor.style.display=visible?'':'none';
      if(!primary && !visible)continue;
      const path=paint[op.index][0];
      if(!cache[op.index].opacity)continue;
      const tip=path.getPointAtLength(length(path)*Math.min(1,t*(1+.31*(op.marks.length-1))));
      const x=round(tip.x), y=round(tip.y);
      const cx=clamp(x,10,617), cy=clamp(y,10,617);
      const pulse=cursor.children[0] as SVGCircleElement;
      const tag=cursor.lastElementChild as SVGGElement;
      const tagRect=tag.firstElementChild as SVGRectElement;
      const tagText=tag.lastElementChild as SVGTextElement;
      if(primary){
        const wave=(time*2.2)%1;
        pulse.setAttribute('r',String(round(7+wave*13)));
        pulse.setAttribute('opacity',String(round((1-wave)*0.85)));
        tagRect.setAttribute('width','62');
        tagText.setAttribute('x','40');
        tagText.textContent=`${code(i)} · ${op.action}`;
        tag.setAttribute('transform',`translate(${cx>544?-80:0} ${cy<22?18:cy>602?-16:0})`);
      }else{
        pulse.setAttribute('opacity','0');
        tagRect.setAttribute('width','22');
        tagText.setAttribute('x','20');
        tagText.textContent=code(i);
        tag.setAttribute('transform',`translate(${cx>588?-40:0} ${cy<22?18:cy>602?-16:0})`);
      }
      cursor.setAttribute('transform',`translate(${cx} ${cy})`);
      if(!primary)continue;
      result.coords=[x,y];
      if(op.handles && opts.guides && !closed){
        const [a,b,c,d]=op.handles;
        handles.style.display='';
        handles.setAttribute('stroke',layers[i].color);
        arc.setAttribute('d',`M${xy(a)}C${xy(b)} ${xy(c)} ${xy(d)}`);
        arms.setAttribute('d',`M${xy(a)}L${xy(b)}M${xy(d)}L${xy(c)}`);
        for(const [j,node] of [start,end,c1,c2].entries()){
          const [u,v]=[a,d,b,c][j];
          node.setAttribute('transform',`translate(${u-(j<2?3.25:0)} ${v-(j<2?3.25:0)})`);
        }
      }
    }
    const focusPoint=active.handles?active.handles[3]:result.coords;
    const dt=time-lastTime;
    const f=lastId===focus && dt>0 ? Math.min(1,dt*8):1;
    center=[0,1].map(j=>center[j]+(focusPoint[j]-center[j])*f) as Pt;
    lastId=focus;lastTime=time;
    const w=168,h=87;
    zoom.setAttribute('viewBox',`${clamp(center[0]-w/2,0,627-w)} ${clamp(center[1]-h/2,0,627-h)} ${w} ${h}`);
    return result;
  }
  return frame;
}
