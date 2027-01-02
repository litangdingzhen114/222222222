import {Drawing,byDepth,circle,finish,ink,mat,random,sequence,solid,xy,type Paint,type Pt,type Op,type Changes,type Handles} from './score.ts';
import {guide,landscape} from './landscape.ts';

const right:Pt[]=[[512,13],[488,6],[462,7],[433,15],[402,27],[377,47],[357,68],[342,90],[330,111],[321,130],[314,150],[310,166],[307,181],[305,198],[310,219],[312,243],[318,256]];
const left:Pt[]=[[70,166],[46,182],[47,209],[56,237],[78,264],[104,279],[129,290],[151,299],[176,304],[200,312],[209,325],[224,333],[237,342],[253,346],[269,346],[284,342]];
const back='M325 246 Q300 188 364 113 Q427 63 454 62 Q439 103 431 159 Q408 215 420 258 L383 282Z';
const near='M106 205 C178 219 240 193 389 274L302 318L230 284L106 250L95 219L157 213Z';
const chest='M457 248Q371 239 309 315L245 358L271 357L229 382L274 372L235 402L310 373L300 399Q421 345 458 267Z';
const neck='M399 259C492 254 475 221 504 159Q514 133 540 138L594 126L534 159C493 182 528 263 404 315Q433 280 399 259Z';
const leg='M347 335 Q309 382 272 406 L209 451 Q198 461 160 469 L188 459 L168 459 L204 447 L266 404 L313 354Z';
const leg2='M361 340L283 419L219 483L209 491L180 503L200 490L188 492L218 477L278 414L327 363Z';

function silhouette(d:Drawing){
  // Stage 2A (5.4..9.0): Large color masses & silhouette blocking
  d.batch(1,8,5.44,8.6,'远翼暗面色块','CLOSE',[[solid(back,mat('bronze'),'#6D432A')]]);
  d.batch(2,23,5.68,8.7,'近翼投影色块','CLOSE',[[solid(near,mat('bronze'),'#704124')]]);
  d.batch(4,9,5.52,7.15,'腿部折线','PEN',[[solid(leg,mat('gold'))],[solid(leg2,mat('gold'))]]);
  d.batch(4,17,7.2,8.9,'胸腹受光面','FILL',[[solid(chest,mat('gold'),'#764621')]]);
  d.batch(3,16,5.55,7.2,'颈部反曲线','CURVE',[[solid(neck,mat('pale'),'#895123')],
    [solid('M461 248C497 237 486 166 535 148L546 146C493 181 514 244 461 248Z',mat('sable'))],
    [solid('M502 162Q524 129 544 142Q518 162 491 204Z',mat('pearl'))]]);
  d.batch(3,18,7.25,8.2,'上下喙咬合','JOIN',[
    [solid('M535 139L598 125L536 157L543 146Z',mat('gold'),'#844317')],
    [ink('M535 147L598 125','#241E17',1.45),ink('M542 140L582 129','#FFF0AD',1.7)],
  ]);
  d.batch(3,19,8.25,9.0,'丹顶弧面','FILL',[
    [solid('M505 157Q512 133 541 138Q533 143 505 157Z',mat('red'),'#94240B')],
    [ink('M510 150Q519 139 532 139','#FF9057',1.15)],
  ]);

  // Stage 3 (11.45..21.75): Neck contour lines
  const nape:Paint[][]=[];
  sequence(19,(t,i)=>{
    nape.push([ink(`M${xy([467-22*t,248+19*t])} Q${xy([490+23*t,232+7*t])} ${xy([489+15*t,209-17*t])} T${xy([518+15*t,149+10*t])}`,i%4===1?'#FFF1BD':i%3?'#D69948':'#422A19',.48,.8)]);
  });
  d.batch(3,20,11.45,21.75,'颈部走势线','CURVE',nape);

  // Stage 4 (21.9..28.0): Final pinpoint eye gleam & leg golden edge highlights
  d.batch(3,29,21.9,finish,'眼睑与瞳光','DETAIL',[
    [ink('M506 161Q520 148 535 143L543 145','#A95A23',1.6)],
    [solid('M524 150Q531 139 540 146Q537 155 524 150Z','#613016','#F8EAAC')],
    [solid(circle(533,147.5,4.1),'#DE9B3F','#362011')],
    [solid(circle(533.7,147.5,3.35),'#13151A')],
    [solid(circle(534.8,146.2,1.24),'#FFFDEF')],
  ]);
  d.batch(4,12,27.15,27.96,'腿部棱线','STROKE',[
    [ink('M290 393L207 450L174 465M205 449L176 458','#FFDF8D',1.25)],
    [ink('M319 377L277 418L219 480L187 499M217 480L194 489','#FFDE8E',1.25)],
  ]);
}

type Quill={root:Pt;tip:Pt;w:number;bow:number;material:string};
// Both passes share the same cubic spine. Moving a handle reflows the
// shadow, shaft, highlight and the later hatching pass together.
const pairs=new Map<Op,{outline:Op;hatch:Op;quill:Quill}>();
export const outlineOf=(op:Op)=>pairs.get(op)?.outline??op;

function geometry(q:Quill,moved?:Handles) {
  const {root,tip,w,bow}=q;
  const length=Math.hypot(tip[0]-root[0],tip[1]-root[1]);
  const pt=(t:number,off:number):Pt=>[root[0]+(tip[0]-root[0])*t-(tip[1]-root[1])*off/length,root[1]+(tip[1]-root[1])*t+(tip[0]-root[0])*off/length];
  const base1=pt(.23,bow+w*.81),base2=pt(.69,bow*.93+w*.48);
  const handles:Handles=moved??[root,base1,base2,tip];
  const [a,c1,c2,b]=handles;
  const shift=(p:Pt,t:number):Pt=>[0,1].map(j=>p[j]+(c1[j]-base1[j])*(1-t)+(c2[j]-base2[j])*t) as Pt;
  const curve=(side:number)=>`M${xy(a)}C${xy(shift(pt(.23,bow+w*.81*side),0))} ${xy(shift(pt(.69,bow*.93+w*.48*side),1))} ${xy(b)}`;
  const path=curve(1)+`C${xy(shift(pt(.68,bow*.87-w*.43),1))} ${xy(shift(pt(.1,bow-w*.83),0))} ${xy(a)}Z`;
  const shadow=curve(.04)+`Q${xy(shift(pt(.48,bow*1.36-w*.65),.5))} ${xy(a)}Z`;
  return {path,shadow,curve,handles,length};
}
export function bend(op:Op,changes:Changes,handle:number,point:Pt):Changes {
  const pair=pairs.get(op);
  if(!pair || handle<0 || handle>3)return changes;
  const {quill,outline,hatch}=pair;
  const prior=changes[outline.index]?.handles??outline.handles!;
  const moved:Handles=[...prior];
  moved[handle]=point;
  if(handle===0 || handle===3){
    const i=handle===0?1:2;
    moved[i]=[0,1].map(j=>prior[i][j]+point[j]-prior[handle][j]) as Pt;
  }
  const {path,shadow,curve,handles}=geometry(quill,moved);
  return {...changes,
    [outline.index]:{handles,paths:[path,shadow,curve(.92),curve(0)]},
    [hatch.index]:{paths:hatch.marks.map((_,j)=>curve((j/(hatch.marks.length-1)-.5)*1.63))},
  };
}
function feather(q:Quill,noise:()=>number) {
  const {path,shadow,curve,length,handles}=geometry(q);
  const form=[
    solid(path,mat(q.material),'#78401F',.82),
    solid(shadow,'#632400','none',0,.14),
    ink(curve(.92),'#FFF4C1',.96,.86),
    ink(curve(0),'#FFF2AD',.75,.78),
  ];
  const grain:Paint[]=[];
  sequence(length>86?8:4,(t,i)=>{
    const off=(t-.5)*1.63;
    grain.push(ink(curve(off),i%2?'#FFFAD2':'#944417',.24+noise()*.46,.24+noise()*.4));
  });
  return {form,grain,handles};
}

function plumage(d:Drawing){
  const noise=random(675);
  const groups=new Map<number,{level:number;title:string;items:Quill[]}[]>();
  function row(agent:number,level:number,title:string,n:number,get:(t:number,i:number)=>Quill){
    const items:Quill[]=[];
    sequence(n,(t,i)=>items.push(get(t,i)));
    if(!groups.has(agent))groups.set(agent,[]);
    groups.get(agent)!.push({level,title,items});
  }
  const light=(i:number)=>i%4===0?'pale':'pearl';
  row(1,10,'远翼飞羽',right.length,(t,i)=>({
    root:[433-80*t,151+103*t],tip:right[i],w:35-t*12,bow:-26+15*t,
    material:i>13?'umber':light(i),
  }));
  row(1,11,'远翼中覆羽',14,(t,i)=>({
    root:[419-29*t,192+68*t],tip:[447-83*Math.sin(t*2.04),94+147*t],
    w:26-10*t,bow:-12,material:i>10?'gold':i%3===1?'bronze':'gold',
  }));
  row(1,12,'远翼小覆羽',13,(t,i)=>({
    root:[423-6*t,206+t*56],tip:[439-56*Math.sin(t*1.96),131+t*128],
    w:18,bow:-7,material:light(i),
  }));
  row(2,24,'近翼飞羽',left.length,(t,i)=>({
    root:[204+121*t,215+71*t],tip:left[i],w:34-11*t,bow:-18+6*t,
    material:i>9?'umber':light(i),
  }));
  row(2,25,'近翼中覆羽',13,(t,i)=>({
    root:[253+111*t,224+t*54],tip:[163+t*141,213+94*t**1.55],w:22,bow:-9,
    material:i>5?'gold':i%2?'gold':'pale',
  }));
  row(2,26,'近翼小覆羽',13,(t,i)=>({
    root:[281+99*t,231+46*t],tip:[204+114*t,211+85*t**1.6],
    w:18,bow:-8,material:light(i),
  }));
  row(4,18,'尾部镰羽',9,(t,i)=>({
    root:[360+46*t,304+3*t],tip:([[242,359],[226,382],[232,402],[261,409],[270,391],[289,391],[298,401],[312,391],[325,383]] as Pt[])[i],
    w:24,bow:-9+i,material:i%2?'gold':'pale',
  }));
  for(let j=0;j<4;j++){
    row(4,19+j,'胸腹层羽',9,(t,i)=>({
      root:[372+j*27+12*t-32*t**3,268+61*t-j*6],
      tip:[275+j*36+31*t,319+65*t-j*21],w:23-1.7*j,bow:-8+i*.42,material:i>6?'pale':light(i+j),
    }));
  }
  row(4,27,'肩羽',8,(t,i)=>({
    root:[449+21*t,253-8*t],tip:[352+54*t,272+44*t],w:19,bow:-8,material:light(i),
  }));

  // Stage 3 (11.45..21.75): Layered plumage forms; Stage 4 (21.9..27.1): Straw fiber hatching
  for(const [id,rows] of groups){
    const count=rows.reduce((a,r)=>a+r.items.length,0);
    let n=0;
    for(const row of rows){
      const items=row.items.map(q=>feather(q,noise));
      const f=n/count;
      n+=items.length;
      const t=n/count;
      const ops=d.batch(id,row.level,11.45+(21.75-11.45)*f,11.45+(21.75-11.45)*t,row.title,'BEZIER',items.map(x=>x.form));
      const fibers=d.batch(id,row.level+.1,21.9+f*5.2,21.9+t*5.2,'切面纤维','HATCH',items.map(x=>x.grain));
      ops.forEach((outline,i)=>{
        outline.handles=items[i].handles;
        const pair={outline,hatch:fibers[i],quill:row.items[i]};
        pairs.set(outline,pair);
        pairs.set(pair.hatch,pair);
      });
    }
  }
}

// Each adjustment edits one existing object. The original draft coordinates
// are used on placement. The final coordinates are also used in the export.
function refine(doc:Drawing) {
  const shapes=(id:number)=>doc.ops.filter(o=>o.agent===id && o.role==='art' && o.at<9.1);
  const edits:[number,number,Pt,Pt,string,number][]=[
    [0,0,[236,177],[260,161],'日轮对心',9.15],
    [1,0,[392,103],[454,62],'上提远翼',9.66],
    [2,0,[127,262],[95,219],'调整近翼折角',9.24],
    [3,0,[526,241],[475,221],'收紧颈部反曲线',10.06],
    [4,2,[438,394],[421,345],'调整胸腹切线',9.8],
    [5,2,[204,305],[154,342],'压低芦叶弧顶',10.28],
    [6,2,[366,596],[390,519],'拉平水波',9.38],
  ];
  for(const [id,which,from,to,title,at] of edits){
    const target=shapes(id)[which];
    const mark=target.marks[0];
    const reshape=([x,y]:Pt)=>id===0?circle(x,y,123):mark.d.replace(xy(to),xy([x,y]));
    if(reshape(from)===mark.d)throw new Error('Invalid revision for '+title);
    const [op]=doc.batch(id,84,at,at+1.03,title,'MOVE',[[]],'check');
    op.edit={target,from,to,reshape};
  }
}

// Let long marks take more time than short ones. A layer finishes a
// cluster before moving to the next, independently of the other layers.
function cadence(doc:Drawing) {
  for(let i=0;i<7;i++) for(const [from,to] of [[11.45,21.75],[21.9,i===4?27.1:27.4]]) {
    const ops=doc.ops.filter(o=>o.agent===i && o.at>=from && o.at<to && o.until<=to+.001).sort((a,b)=>a.at-b.at);
    if(ops.length<6)continue;
    const weights=ops.map(o=>{
      const h=o.handles;
      const length=h?Math.hypot(h[3][0]-h[0][0],h[3][1]-h[0][1]):o.marks[0].d.length;
      return .46+Math.sqrt(length)/14;
    });
    const span=(to-from)*.95/weights.reduce((a,b)=>a+b,0);
    let t=from+[.03,.24,.07,.42,.19,.01,.35][i];
    for(const [j,o] of ops.entries()){
      o.at=t;
      t+=span*weights[j];
      o.until=t;
    }
  }
}

const doc=new Drawing();
guide(doc);
landscape(doc);
silhouette(doc);
plumage(doc);
refine(doc);
cadence(doc);
export const operations=doc.ops.sort((a,b)=>a.at-b.at);
operations.forEach((op,i)=>op.index=i);
export const stack=[...operations].sort(byDepth);
export const pathCount=stack.reduce((n,o)=>n+o.marks.length,0);
export const artPathCount=stack.filter(o=>o.role==='art').reduce((n,o)=>n+o.marks.length,0);
export const channels=Array.from({length:7},(_,id)=>operations.filter(o=>o.agent===id));
