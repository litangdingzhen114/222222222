// Measured in artboard units. All marks, including the construction drawing
// and observe-and-correct overlays, are pure SVG paths.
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
  {at:0,step:'1/4',title:'阶段 1/4: 画草稿，确定大形和比例',note:'批次 1A: 绘制动态飞行轴线、日轮比例圆与双翼骨架草图'},
  {at:5.4,step:'2/4',title:'阶段 2/4: 铺大色块，建立明暗关系',note:'批次 2A: 由后向前铺设深青织布底、日轮主色与双翼暗面大色块'},
  {at:9.15,step:'2/4',title:'阶段 2/4: 观察与修改 — 修整剪影镂空与结构衔接',note:'观察修正 #1: 校对鹤颈反曲线与日轮切线，收紧翼根负空间，压暗草稿线'},
  {at:11.4,step:'3/4',title:'阶段 3/4: 逐步细化结构、羽片曲率与光影层次',note:'批次 3A: 分层排布双翼飞羽、胸腹层羽、芦苇穗粒与水波流线'},
  {at:21.85,step:'4/4',title:'阶段 4/4: 纤维刻线、高光描金与细节收尾',note:'批次 4A: 叠加日轮横向麦丝、羽片切面纤维、丹顶高光与瞳孔点睛'},
  {at:finish,step:'4/4',title:'绘制完成：鹤舞朝阳（非遗麦秆画）高精度矢量 SVG',note:'全部图层矢量合成完成，支持放大检查每根羽轴并导出独立 SVG'},
];
export const phaseAt=(time:number)=>phases.findLastIndex(p=>p.at<=time);

export type Paint = {d:string;fill:string;stroke:string;width:number;opacity:number};
export type Role = 'guide'|'draft'|'check'|'art';
export interface Op {
  agent:number; title:string; action:string; at:number; until:number; level:number;
  role:Role; marks:Paint[]; index:number; handles?:[Pt,Pt,Pt,Pt];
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

export function batchNote(op:Op,closed:boolean,totalPaths:number,artPaths:number):string {
  if(closed) return `总计 ${totalPaths} 个 SVG 绘图元素（可见精绘元素 ${artPaths} 个 + 结构草稿与校对元素 ${totalPaths-artPaths} 个）`;
  const layer=layers[op.agent]?.name??'';
  if(op.role==='guide') return `批次 1A: ${layer}图层建立红蓝结构轴线与几何体块比例约束`;
  if(op.role==='draft') return `批次 1B: 沿结构骨架勾勒${layer}外轮廓草稿线（${op.title}）`;
  if(op.role==='check') return `观察修正 #${op.agent+1}: 检视${op.title}，修整剪影镂空与曲线衔接，压暗底层草稿线`;
  if(op.at<9.15) return `批次 2A: 由后向前铺设${layer}大色块与主暗面（${op.title}）`;
  if(op.at<21.85) return `批次 3${op.agent<3?'A':'B'}: 细化${layer}羽片与形态路径，精确控制三阶贝塞尔弧度（${op.title}）`;
  return `批次 4A: 绘制${layer}麦秆切面纤维、金色反光与最终精修（${op.title}）`;
}

export function describeOp(op:Op):string {
  const layer=layers[op.agent]?.name??'';
  switch(op.action){
    case 'GUIDE': return `在「${layer}」图层绘制红蓝结构约束线，锁定画面比例与构图轴线。`;
    case 'PEN': return `沿比例骨架勾画「${op.title}」轮廓路径，校准起止锚点坐标。`;
    case 'VERIFY': return `执行视觉观察修正：校验「${op.title}」剪影边界与邻接曲率。`;
    case 'ELLIPSE': return `生成正圆日轮矢量面并叠加金色渐变，建立背景主光源。`;
    case 'CLOSE': return `闭合「${op.title}」大色块轮廓，分离前景受光与背光暗部层次。`;
    case 'FILL': return `填充「${op.title}」基底受光面，对齐麦秆暖金明暗过渡。`;
    case 'CURVE': return `绘制「${op.title}」连续贝塞尔走势线，保持鹤颈与水流张力。`;
    case 'JOIN': return `精确咬合「${op.title}」上下轮廓节点并补齐高光棱线。`;
    case 'BEZIER': return `拉出「${op.title}」三阶贝塞尔羽片曲线，同步铺设羽轴与暗面压边。`;
    case 'ARRAY': return `沿主茎曲线阵列排布「${op.title}」，逐粒错开角度增强自然疏密。`;
    case 'OFFSET': return `生成「${op.title}」平行偏移流线，塑造水波叠层流动感。`;
    case 'HATCH': return `排布「${op.title}」麦秆纤维细密刻线，模拟非遗烫烙与自然反光。`;
    case 'INLAY': return `沿日轮外晕与天光铺设细碎金箔点缀，收束画面氛围。`;
    case 'STROKE': return `描摹「${op.title}」金色亮边棱线，强化剪影清晰度。`;
    case 'DETAIL': return `精修「${op.title}」眼睑轮廓与高光点睛，完成整幅矢量成稿。`;
    default: return `在「${layer}」图层执行 ${op.action} 操作（${op.title}）。`;
  }
}

export function callSyntax(op:Op,coords:Pt):string {
  const fn=op.action.toLowerCase();
  const x=round(coords[0]).toFixed(1), y=round(coords[1]).toFixed(1);
  if(op.handles){
    const [,b,c]=op.handles;
    return `${fn}(x=${x}, y=${y}, c1=[${round(b[0])},${round(b[1])}], c2=[${round(c[0])},${round(c[1])}])`;
  }
  return `${fn}(x=${x}, y=${y}, marks=${op.marks.length}, layer="${layers[op.agent]?.name??''}")`;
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
export const opMarkup = (op:Op)=>'<g data-id="'+op.index+'">'+op.marks.map(pathMarkup).join('')+'</g>';
export const byDepth=(a:Op,b:Op)=>a.level-b.level || a.at-b.at;
export function svgFile(ops:Op[],hidden:number[]=[]){
  const content=ops.filter(o=>o.role==='art' && !hidden.includes(o.agent)).sort(byDepth);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 627 627" width="1881" height="1881" stroke-linejoin="round" stroke-linecap="round"><title>鹤舞朝阳 · 麦秆画矢量习作</title>${defs}${field}${content.map(opMarkup).join('')}</svg>`;
}
