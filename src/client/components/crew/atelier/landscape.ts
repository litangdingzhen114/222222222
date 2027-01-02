import {circle,Drawing,ink,mat,mix,random,round,sequence,solid,xy,type Paint,type Pt} from './score.ts';

const water=[
  'M638 474 C541 454 436 458 484 478 C523 493 411 471 364 492 C301 522 421 502 403 496 C397 491 473 497 511 485 C548 469 468 462 548 464',
  'M636 481 Q540 457 523 471 C511 481 553 492 461 494 C378 496 472 503 388 511 C298 520 377 484 201 528',
  'M643 531 C434 468 390 519 251 553 Q164 572 30 539 C192 585 254 577 380 532 C508 485 559 558 643 541Z',
  'M661 542 C522 561 508 468 321 549 C214 595 148 569 29 553 Q189 608 310 570 C519 496 491 564 661 558Z',
  'M649 558 C523 595 489 489 308 573 C206 621 116 573 27 562 Q181 625 320 577 C477 516 498 601 649 568Z',
  'M642 562C537 637 482 503 340 568 C215 626 482 567 402 601 S164 545 72 624 Q122 546 336 605 C399 624 486 579 360 584 C288 586 386 536 474 564 C547 590 563 622 642 562Z',
  'M634 567 Q572 613 489 576 C371 527 310 582 393 580 C484 579 548 622 347 618 C256 615 178 563 110 621',
];
const blades:number[][]=[
  [12,637,-16,468,5,303,71,279],[8,472,5,393,54,337,139,357],[12,543,25,376,154,342,204,397],
  [-12,515,65,432,134,485,165,514],[1,602,40,525,94,474,177,524],
  [31,640,66,517,86,498,135,559],[114,642,177,497,242,531,274,564],
  [-7,645,69,409,105,367,182,366],[53,654,74,565,106,545,150,634],
  [-15,481,28,406,48,406,83,398],[-14,423,8,377,17,360,68,374],
  [3,547,15,405,100,421,130,474],[22,632,62,474,113,488,148,503],
  [90,657,145,542,181,571,215,599],[123,649,153,569,204,584,259,639],
];
const leafCenter=([x,y,a,b,h,k,u,v]:number[])=>'M'+xy([x,y])+'C'+xy([a,b])+' '+xy([h,k])+' '+xy([u,v]);

export function guide(d:Drawing){
  const frame=[
    ['M69 166L385 285L597 125','M179 502L533 148','M52 324H578 M313 31V593',circle(260,161,123)],
    ['M361 292L384 124L510 14','M306 248L334 91L433 13L509 13L438 177L418 262Z','M312 226Q386 132 450 111'],
    ['M350 293L193 225L45 182','M70 165L45 182L57 240L171 304L274 351L357 303Z','M55 237L202 230L324 291'],
    ['M421 279Q487 238 499 204L523 152L598 125',circle(525,154,23,17),'M507 151H558 M531 131V169'],
    ['M224 381L345 309L455 261','M303 378L165 468 M333 374L182 503','M285 309a97 51 -30 1 0 168 -97a97 51 -30 1 0 -168 97'],
    ['M11 626 L48 407 L141 368 M24 627 L123 451','M7 612L173 519L256 559','M27 522L53 310'],
    ['M0 524H627 M0 582H627','M97 583L316 549L457 514L631 557',circle(432,541,124,47)],
  ];
  const sketch=[
    [circle(260,161,124),'M121 161H398M260 28V294',circle(260,161,127)],
    ['M305 248Q305 145 358 69T507 12Q464 46 443 136T419 254','M329 238Q379 190 440 152M341 106Q405 97 444 133',
      'M442 151Q437 53 512 13Q470 22 449 63L487 7Q442 29 428 99Q418 60 433 15Q385 62 414 123',
      'M402 26Q374 66 392 111Q375 76 377 47Q350 92 381 138L342 90Q324 131 381 169L312 151Q326 184 381 186L305 203Q333 209 368 202L308 242'],
    ['M383 277Q281 216 220 212T70 166Q91 194 143 204Q94 200 46 182Q76 217 143 217L47 210Q98 239 137 230L56 237',
      'M56 237Q113 261 157 238L78 264Q109 277 172 243L105 279L202 242L130 291L207 260Q196 280 176 305L231 281L207 326L244 299L236 344L272 317L274 350L319 324',
      'M162 208Q243 246 310 333 M178 204Q260 231 342 315 M223 218Q291 236 367 287'],
    ['M417 251C489 259 481 201 503 161Q512 131 542 138L598 125L533 160C494 190 527 252 436 296',
      'M464 249Q489 235 501 192T542 145M506 155L541 138 M540 148L597 125',circle(533,147,4)],
    ['M452 249Q379 236 309 321L240 359L285 351L226 381L272 373L232 402L317 369L293 403Q407 363 445 288',
      'M307 375L272 408L210 448L159 468 M336 375L287 407L216 482L182 503','M296 338Q370 311 419 248 M264 381Q361 336 397 322'],
    blades.slice(0,9).map(leafCenter),water.slice(0,6),
  ];
  // Stage 1: Red action axis draws first (0.04..0.65), then blue geometric proportion cages, then pencil contours
  for(let i=0;i<7;i++){
    const t0=i===0?0.02:0.28+0.11*i;
    d.batch(i,80,t0,2.05+0.06*i,'结构约束','GUIDE',frame[i].map((p,j)=>[ink(p,j===0?'#D94B43':'#3B8AA8',j===0?1.45:1.12,.9)]),'guide');
    d.batch(i,81,2.14+0.06*i,5.32-(i%3)*0.12,'轮廓草图','PEN',sketch[i].map(p=>[ink(p,'#253136',1.34,.84),ink(p,'#7E8177',.5,.28)]),'draft');
  }

  // Stage 2B (9.15s..11.32s): Observe & Correct pass — vector verification arcs, negative-space brackets & tangent fixes
  const checks:[string,string[]][]=[
    ['日轮外缘切线校对',[circle(260,161,129),'M134 161H150M370 161H386M260 35V51']],
    ['远翼根部镂空修正',[circle(372,186,28),'M330 232Q376 150 448 84']],
    ['近翼羽缘负空间校对',[circle(220,258,32),'M92 212Q196 226 322 288']],
    ['鹤颈反曲线与喙尖校准',[circle(524,148,26),'M458 248C496 232 490 168 538 144L598 125']],
    ['胸腹轮廓与尾羽收束',[circle(342,334,30),'M234 388Q338 354 446 272']],
    ['芦苇负空间与穿插校对',[circle(98,426,28),'M18 524Q66 394 148 356']],
    ['水波流线水平度校对',[circle(414,548,30),'M72 562Q294 590 612 544']],
  ];
  checks.forEach(([title,paths],i)=>{
    d.batch(i,84,9.18+i*0.1,11.18+i*0.02,title,'VERIFY',
      paths.map((p,j)=>[ink(p,j===0?'#F0645A':'#56E0D0',j===0?1.3:1.15,.9)]),'check');
  });
}

export function landscape(d:Drawing){
  const rng=random(313);
  // Stage 2A (5.4..9.0): Base color block-in
  d.batch(0,1,5.4,8.2,'日轮主色块','ELLIPSE',[[solid(circle(260,161,123),mat('disk'),'#8C5424')],[ink(circle(260,161,126),'#C29758',.8)]]);
  d.batch(6,4,5.8,9.0,'水面外轮廓','CURVE',water.map((p,i)=>[i>1 && i<6?solid(p,mat(i%2?'gold':'pale')):ink(p,'#CD9053',1.4)]));
  const reeds=blades.map((b,i)=>{
    const [x,y,a,v,h,k,u,w]=b;
    const thickness=6+i%5*2;
    const outline=leafCenter(b)+`C${h} ${k-thickness} ${a-thickness} ${v-thickness/2} ${x-thickness} ${y}Z`;
    return [solid(outline,mat(i%3?'gold':'bronze'),'#653815',.6),ink(leafCenter(b),'#FFE8AF',1.48)];
  });
  d.batch(5,30,5.65,9.0,'芦叶轮廓色块','PEN',reeds);

  // Stage 3 (11.45..21.75): Detailed geometry, sun hatching, reed grains, water offset ribbons
  const sun:Paint[][]=[];
  sequence(44,t=>{
    const band:Paint[]=[];
    for(let j=0;j<6;j++){
      const y=(t*2-1)*118+(rng()-.5)*6, r=Math.sqrt(123*123-y*y);
      const a=-r+r*rng()*.47, b=r-r*rng()*.48;
      const at=(x:number):Pt=>[260+.977*x+.213*y,161-.213*x+.977*y];
      band.push(ink('M'+xy(at(a))+'L'+xy(at(b)),j%3?'#FFF6C9':'#82401C',.25+rng()*1.2,.15+rng()*.54));
    }
    sun.push(band);
  });
  d.batch(0,2,11.45,21.75,'日轮横向麦丝','HATCH',sun);

  const waves:Paint[][]=[];
  for(let k=0;k<3;k++)sequence(10,(t,i)=>{
    const y=k*15+t*12;
    const z=(value:number)=>round(value+y);
    const line=`M641 ${z(530)} C500 ${z(509-k*7)} 459 ${z(472+k*10)} 337 ${z(532)} S131 ${z(550)} 40 ${z(546)}`;
    waves.push([ink(line,i%3===0?'#764321':i%3===1?'#EDB756':'#FFF2BB',i%2?.63:1.5,.85)]);
  });
  d.batch(6,5,11.45,21.75,'水波偏移线','OFFSET',waves);

  const grains:Paint[][]=[];
  for(const [x,y,dx,dy] of [[12,346,53,-69],[11,386,99,-82],[46,430,145,-50]]){
    const a:Pt=[x,y],b:Pt=[x+dx*.32,y+dy-30],e:Pt=[x+dx,y+dy];
    const pt=(t:number)=>mix(mix(a,b,t),mix(b,e,t),t);
    grains.push([ink('M'+xy(a)+'Q'+xy(b)+' '+xy(e),'#FCD284',2)]);
    sequence(16,(t,i)=>{
      const p=pt(.84*t),q=pt(.84*t+.13);
      const cluster:Paint[]=[];
      for(const sign of [-1,1]){
        const tip:Pt=[q[0]+sign*(13-7*t)+5,q[1]-sign*12-3];
        cluster.push(solid(`M${xy(p)}Q${xy(q)} ${xy(tip)}Q${xy([q[0]-7,q[1]+8])} ${xy(p)}Z`,mat(i%2?'gold':'pale')),ink('M'+xy(p)+'Q'+xy(q)+' '+xy(tip),'#FFDC90',.8));
      }
      grains.push(cluster);
    });
  }
  d.batch(5,31,11.45,21.75,'编排穗粒','ARRAY',grains);

  // Stage 4 (21.9..27.4): Gold inlay, water gold edges, leaf straw fibers
  const sparks:Paint[][]=[];
  sequence(18,(_,i)=>{
    const a=i*.33;
    const band=[ink('M'+xy([260+134*Math.cos(a),161+134*Math.sin(a)])+'a134 134 0 0 1 '+xy([134*(Math.cos(a+.32)-Math.cos(a)),134*(Math.sin(a+.32)-Math.sin(a))]),'#F2CA79',.5,.56)];
    sequence(7,()=>{
      const x=rng()*620,y=rng()*483;
      if(Math.hypot(x-260,y-161)>138) band.push(solid(circle(x,y,.23+rng()*.77),'#FFDE9A','none',0,.3+rng()*.53));
    });
    sparks.push(band);
  });
  d.batch(0,3,21.9,27.4,'外晕与金箔','INLAY',sparks);

  const edges:Paint[][]=[];
  sequence(12,(t,i)=>{
    const y=t*13;
    edges.push([ink(`M629 ${477+y} C539 ${450+y} 435 ${465+y} 502 ${478+y} C548 ${488+y} 394 ${464+y} 369 ${498+y} Q363 ${504+y} 402 ${500+y}`,i%2?'#FFD982':'#AD7633',.77,.92),
      ink(`M633 ${556+y} C526 ${606+y} 484 ${522+y} 344 ${569+y} C251 ${609+y} 480 ${568+y} 386 ${598+y} Q350 ${611+y} 131 ${576+y}`,i%2?'#FFE8A6':'#A5672F',1.03,.93)]);
  });
  d.batch(6,6,21.9,27.4,'水纹描金','STROKE',edges);

  d.batch(5,32,21.9,27.4,'叶片纵向纤维','HATCH',blades.map(([x,y,a,b,h,k,u,v])=>[0,1,2,3].map(i=>
    ink(leafCenter([x-i*2,y,a-i*2,b-i,h,k-i*2.4,u,v]),i%2?'#FFE3A3':'#AB6322',.74,.8))));
}
