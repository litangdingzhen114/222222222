// Measured in artboard units. All marks, including the construction drawing
// and revised contours, are pure SVG paths.
export const side = 627;
export const finish = 28;
export const loop = 33.5;
export type Pt = [number, number];
export const clamp = (n:number, a=0, b=1) => Math.max(a,Math.min(n,b));
export const round = (n:number) => Math.round(n*100)/100;
export const xy = ([x,y]:Pt) => round(x)+' '+round(y);
export const mix = (a:Pt,b:Pt,t:number):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export const sequence=(n:number,fn:(t:number,i:number)=>void)=>{for(let i=0;i<n;i++)fn(i/(n-1||1),i);};
export function random(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
export const layers = [
  ['天光','日轮','#EAA63B'],['远翼','初级飞羽','#A185EF'],['近翼','次级飞羽','#389AEB'],
  ['头颈','喙与丹顶','#EA6D68'],['躯干','胸腹与尾羽','#00AD94'],['芦苇','穗与叶片','#87B65B'],['水纹','流线与倒影','#37BACE'],
].map(([name,part,color])=>({name,part,color}));

export const phases = [
  {at:0,title:'结构起稿',note:'飞行轴线与关节位置'},
  {at:2.14,title:'轮廓草图',note:'分解飞羽、颈线与尾羽'},
  {at:5.4,title:'铺大色块',note:'分离明暗面与前后遮挡'},
  {at:9.15,title:'调整轮廓',note:'移动锚点，修整翼根与颈线'},
  {at:11.4,title:'分层精绘',note:'从外侧飞羽到内层覆羽'},
  {at:21.85,title:'纤维与高光',note:'沿羽轴铺设麦丝'},
  {at:finish,title:'矢量成稿',note:'已完成全部可见图层'},
];
export const phaseAt=(time:number)=>phases.findLastIndex(p=>p.at<=time);

export type Paint = {d:string;fill:string;stroke:string;width:number;opacity:number};
export type Role = 'guide'|'draft'|'check'|'art';
export type Handles=[Pt,Pt,Pt,Pt];
export type Changes=Partial<Record<number,{paths:string[];handles?:Handles}>>;
export interface Op {
  agent:number; title:string; action:string; at:number; until:number; level:number;
  role:Role; marks:Paint[]; index:number; edit?:Revision; handles?:Handles;
}
export const ink=(d:string,stroke:string,width=1,opacity=1):Paint=>({d,stroke,width,opacity,fill:'none'});
export const solid=(d:string,fill:string,stroke='none',width=.7,opacity=1):Paint=>({d,fill,stroke,width,opacity});
export function circle(x:number,y:number,r:number,ry=r){
  return `M${xy([x-r,y])}a${round(r)} ${round(ry)} 0 1 0 ${round(2*r)} 0a${round(r)} ${round(ry)} 0 1 0 ${round(-2*r)} 0Z`;
}
export class Drawing {
  ops:Op[]=[];
  batch(agent:number,level:number,start:number,end:number,title:string,action:string,items:Paint[][],role:Role='art') {
    const dt=(end-start)/items.length;
    const result=items.map((marks,i):Op=>({
      agent,title:items.length>1?title+' '+String(i+1).padStart(2,'0'):title,action,role,level,marks,
      at:start+i*dt,until:start+(i+.98)*dt,index:-1,
    }));
    this.ops.push(...result);
    return result;
  }
}

export interface Revision {
  target:Op;
  from:Pt;
  to:Pt;
  reshape:(at:Pt)=>string;
}
export function revisedShape(op:Op,time:number) {
  const edit=op.edit!;
  const t=clamp((time-op.at)/(op.until-op.at));
  // Leave time to select the anchor and inspect it after dropping.
  const u=clamp((t-.12)/.76);
  const p=mix(edit.from,edit.to,u*u*(3-2*u));
  return {d:u===1?edit.target.marks[0].d:edit.reshape(p),p};
}

export function describeOp(op:Op) {
  if(op.edit)return xy(op.edit.from)+' → '+xy(op.edit.to);
  return op.marks[0].d;
}

export const palettes:Record<string,string[]>={
  sky:['#061C23','#0C3638','#0A2A2D','#041B22'],
  disk:['#EAAC49','#FBD982','#CC812B','#A3531C'],
  pearl:['#F5D899','#FFF5CC','#F4D699','#C08948'],
  pale:['#EBC478','#FFEBB0','#EAC384','#B27A34'],
  gold:['#E4AC50','#FFD684','#CD883A','#88501F'],
  bronze:['#B67733','#EBA64C','#A55B23','#643819'],
  umber:['#663218','#A96B34','#552C1B','#2F1D18'],
  sable:['#182426','#41291A','#221D19','#0C1E21'],
  red:['#DD311B','#E97437','#AC200C','#821D16'],
};
export const mat=(name:string)=>'url(#grain-'+name+')';
export const defs='<defs>'+Object.entries(palettes).map(([name,colors])=>
  '<linearGradient id="grain-'+name+'" x1="0" y1="0" x2="'+(name==='disk'?'.23':'.65')+'" y2="1">'+
  colors.map((color,i)=>'<stop offset="'+i/3+'" stop-color="'+color+'"/>').join('')+
  '</linearGradient>').join('')+
  '<pattern id="linen" patternUnits="userSpaceOnUse" width="4" height="4"><path d="M0 0H4M0 2H4" stroke="#D7EDB9" stroke-width=".32" opacity=".09"/><path d="M1 0V4M3 0V4" stroke="#030811" stroke-width=".6" opacity=".19"/></pattern></defs>';
export const field = '<path d="M0 0H627V627H0Z" fill="'+mat('sky')+'"/><path d="M0 0H627V627H0Z" fill="url(#linen)"/>';
export const pathMarkup = (m:Paint)=>`<path d="${m.d}" fill="${m.fill}" stroke="${m.stroke}" stroke-width="${m.width}" opacity="${m.opacity}"/>`;
export function opMarkup(op:Op,changes?:Changes){
  const paths=changes?.[op.index]?.paths;
  return '<g data-id="'+op.index+'">'+op.marks.map((m,i)=>pathMarkup(paths?{...m,d:paths[i]}:m)).join('')+'</g>';
}
export const byDepth=(a:Op,b:Op)=>a.level-b.level || a.at-b.at;
export type Offsets=Partial<Record<number,Pt>>;
export function transform(offset?:Pt){
  return offset?'translate('+xy(offset)+')':'';
}
export function svgFile(ops:Op[],hidden:number[]=[],offsets:Offsets={},changes:Changes={}){
  const content=ops.filter(o=>o.role==='art' && !hidden.includes(o.agent)).sort(byDepth);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 627 627" width="1881" height="1881" stroke-linejoin="round" stroke-linecap="round"><title>鹤舞朝阳 · 麦秆画矢量习作</title>${defs}${field}${content.map(op=>offsets[op.agent]?'<g transform="'+transform(offsets[op.agent])+'">'+opMarkup(op,changes)+'</g>':opMarkup(op,changes)).join('')}</svg>`;
}
