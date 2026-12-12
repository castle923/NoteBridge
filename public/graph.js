import {createGem} from './gem.js';
const $=id=>document.getElementById(id);
const colors=['#ab8aff','#5ccee0','#f2ae7c','#74dbac','#ea8fa9','#7d9cff'];
const folder=n=>n.path.includes('/')?n.path.split('/')[0]:'기본';
const plane=$('plane'),canvas=$('links'),nodes=$('nodes');
const TAU=Math.PI*2;
let w=0,h=0,z=1,dx=0,dy=0,origin=null,layout=[],edges=[],empty=null;
let notes=[],focus,go,tint,canvasEdges=[];
const ctx=canvas.getContext('2d');
const stone=document.createElement('canvas');
stone.className='node-gem';stone.width=stone.height=300;
const gem=createGem(stone);
let gemFrame=0,visible=false,previous=0;
function animateGem(now){
  cancelAnimationFrame(gemFrame);
  if(!visible||document.hidden||!stone.isConnected)return;
  const paused=document.documentElement.dataset.paused==='true';
  if(paused||!previous||now-previous>=33){gem.draw(now/1000,paused?0:1);previous=now}
  if(!paused)gemFrame=requestAnimationFrame(animateGem);
}
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;animateGem(performance.now())}).observe(stone);
for(const event of ['visibilitychange','hud-motion'])document.addEventListener(event,()=>animateGem(performance.now()));
const hash=s=>[...s].reduce((a,c)=>(a*31+c.codePointAt(0))>>>0,7);

export function colorMap(list){
  const folders=[...new Set(list.map(folder))].filter(n=>n!=='기본').sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b,'ko'));
  function rank(s){return ['프로젝트','리서치','아이디어'].indexOf(s)<0?4:['프로젝트','리서치','아이디어'].indexOf(s)}
  return new Map([...folders,'기본'].map((name,i)=>[name,colors[name==='기본'?0:i%colors.length]]));
}

export function setGraph(list,graph,activate,create){
  const all=new Map(list.map(n=>[n.path,n]));
  tint=colorMap(list);focus=graph.active;go=activate;
  const keys=[...tint.keys()];
  const priority=new Set(graph.near);
  const sorted=list.filter(n=>n.path!==focus).sort((a,b)=>Number(priority.has(b.path))-Number(priority.has(a.path))||keys.indexOf(folder(a))-keys.indexOf(folder(b))||a.path.localeCompare(b.path,'ko'));
  notes=focus&&all.has(focus)?[all.get(focus),...sorted.slice(0,59)]:[];
  edges=graph.edges;empty=create;
  const shown=new Set(notes.map(n=>n.path));
  canvasEdges=edges.filter(([a,b])=>shown.has(a)&&shown.has(b));
  $('stats').textContent=`노트 ${list.length.toLocaleString()}  ·  연결 ${edges.length}${graph.indexed<list.length?' (일부 색인)':''}${graph.skipped?' · 제외 '+graph.skipped:''}`;
  $('stats').title='선택 노트와 최근 노트의 위키 링크를 분석합니다.';
  const legend=$('legend');legend.replaceChildren();
  for(const [name,color]of tint){
    if(legend.children.length===3)break;
    if(!notes.some(n=>folder(n)===name))continue;
    const tag=document.createElement('span'),dot=document.createElement('b');
    dot.className='dot';dot.style.background=color;
    tag.append(dot,name.length>8?name.slice(0,7)+'…':name);legend.append(tag);
  }
  fit();
  return {nodes:notes.length,links:canvasEdges.length};
}

function measure(){
  w=plane.clientWidth;h=plane.clientHeight;
  if(!w||!h)return;
  let ratio=Math.min(devicePixelRatio,2);
  canvas.width=w*ratio;canvas.height=h*ratio;canvas.style.width=w+'px';canvas.style.height=h+'px';ctx.setTransform(ratio,0,0,ratio,0,0);
  nodes.replaceChildren();
  if(!notes.length){
    layout=[];
    if(!empty)return;
    const btn=document.createElement('button');btn.className='box';btn.style.cssText='position:absolute;left:50%;top:48%;transform:translate(-50%,-50%);pointer-events:auto';
    btn.textContent='첫 노트 작성하기';btn.onclick=empty;nodes.append(btn);return;
  }
  const compact=w<480||h<420,count=Math.min(notes.length,compact?11:notes.length);
  const graphW=Math.max(180,Math.min(w-(w<440?95:135),h*1.09));
  const graphH=Math.max(130,Math.min(h-(w<760?187:152),graphW*1.07));
  const crystal=Math.max(42,Math.min(116,Math.min(graphH,graphW)*.202));
  const max=count-1;
  const ten=[[.11,-.94],[.72,-.7],[.94,-.13],[.78,.50],[.39,.94],[-.23,.85],[-.82,.67],[-.98,.06],[-.78,-.57],[-.43,-.94]];
  layout=notes.slice(0,count).map((note,i)=>{
    let x=0,y=0;
    if(i){
      const angle=(i-1)/max*TAU-Math.PI/2+.22;
      if(max===10){[x,y]=ten[i-1]}
      else if(max<=12){const r=(i%2===0?.82:.99);x=Math.cos(angle)*r;y=Math.sin(angle)*r}
      else{
        const a=(i-1)*2.3999632+.4,r=.41+.61*Math.sqrt((i-1)/max);
        x=Math.cos(a)*r;y=Math.sin(a)*r;
      }
    }
    const degree=edges.filter(e=>e.includes(note.path)).length;
    const size=i===0?crystal:Math.min(19,(max>20?6:10)+degree*1.4+(hash(note.path)%4));
    const button=document.createElement('button');
    button.className='node'+(i?'':' core');
    button.title=note.title+' · '+degree+'개 연결';
    button.setAttribute('aria-label',note.title+(i?' 중심으로 보기':' 노트 읽기'));
    const color=tint.get(folder(note));
    button.style.setProperty('--tint',color);
    const orb=i?document.createElement('span'):stone;
    if(i)orb.className='orb';else gem.draw(performance.now()/1000,document.documentElement.dataset.paused==='true'?0:1);
    const label=document.createElement('span');label.className='nlabel';label.textContent=note.title;
    button.append(orb,label);button.onclick=()=>go(note.path,!i);
    if(max>16&&i>10){
      button.onmouseenter=()=>label.hidden=false;
      button.onmouseleave=()=>label.hidden=z<1.7;
    }
    nodes.append(button);
    return {x:x*graphW/2,y:y*graphH/2,size,color,button,label,note};
  });
  draw();
}

function draw(){
  if(!layout.length)return;
  const cx=w/2+dx,cy=h*.478+dy;
  ctx.clearRect(0,0,w,h);ctx.save();ctx.translate(cx,cy);ctx.scale(z,z);
  const dot=(x,y,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill()};
  let seed=789;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const r=layout[0].size;
  const aura=ctx.createRadialGradient(0,0,0,0,0,r*2.6);
  aura.addColorStop(0,'#9359ff40');aura.addColorStop(.38,'#6e3cda17');aura.addColorStop(1,'#431ea000');
  ctx.fillStyle=aura;ctx.fillRect(-r*3,-r*3,r*6,r*6);
  for(let i=0;i<440;i++){
    const t=rand()*TAU,d=(.6+rand()**1.38*4.8)*r;
    dot(Math.cos(t)*d,Math.sin(t)*d,.27+rand()*.89,`rgba(${i%3?'181,152,255':'125,188,235'},${.16+rand()*.48})`);
  }
  for(const [rad,opacity,dashed]of [[.79,.35,0],[.88,.21,1],[1.19,.19,0],[1.55,.19,1],[2.22,.09,0],[2.94,.09,1]]){
    ctx.strokeStyle=`rgba(165,128,255,${opacity})`;
    ctx.lineWidth=.8;ctx.setLineDash(dashed?[2,6]:[]);
    ctx.beginPath();ctx.arc(0,0,rad*r,0,TAU);ctx.stroke();
    for(let i=0;i<5;i++){
      const t=rand()*TAU;dot(Math.cos(t)*rad*r,Math.sin(t)*rad*r,1.1+rand()*1.4,'#b099fd99');
    }
  }
  ctx.setLineDash([]);
  const map=new Map(layout.map(o=>[o.note.path,o]));
  for(const [a,b]of edges){
    const p=map.get(a),q=map.get(b);if(!p||!q)continue;
    const main=a===focus||b===focus;
    const gradient=ctx.createLinearGradient(p.x,p.y,q.x,q.y);
    gradient.addColorStop(0,p.color+(main?'90':'65'));gradient.addColorStop(.55,main?'#a48aff95':'#949dd449');gradient.addColorStop(1,q.color+(main?'ae':'70'));
    ctx.lineWidth=main?1.32:.9;ctx.strokeStyle=gradient;
    ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
    if(main){
      const f=.25+rand()*.52;dot(p.x+(q.x-p.x)*f,p.y+(q.y-p.y)*f,1.85,'#dfd5ffa8');
    }
  }
  ctx.restore();
  layout.forEach(({button,x,y,size,label},i)=>{
    button.style.left=cx+x*z+'px';button.style.top=cy+y*z+'px';
    button.style.setProperty('--diam',size*(i?Math.sqrt(z):z)+'px');
    label.hidden=!!(i&&(z<.6||(i>10&&layout.length>17&&z<1.7)));
  });
  $('percent').textContent=Math.round(z*100)+'%';
}
function zoom(delta,x=w/2,y=h*.478){
  const next=Math.min(3,Math.max(.4,z*delta));
  dx=(x-w/2)-(x-w/2-dx)*next/z;dy=(y-h*.478)-(y-h*.478-dy)*next/z;
  z=next;draw();
}
function fit(){dx=dy=0;z=1;measure()}
$('fit').onclick=fit;$('minus').onclick=()=>zoom(1/1.16);$('plus').onclick=()=>zoom(1.16);
plane.addEventListener('wheel',e=>{
  e.preventDefault();const rect=plane.getBoundingClientRect();zoom(e.deltaY>0?.91:1.1,e.clientX-rect.left,e.clientY-rect.top);
},{passive:false});
plane.onpointerdown=e=>{
  if(e.target.closest('button'))return;
  origin=[e.clientX-dx,e.clientY-dy];plane.setPointerCapture(e.pointerId);
};
plane.onpointermove=e=>{if(origin){dx=e.clientX-origin[0];dy=e.clientY-origin[1];draw()}};
plane.onlostpointercapture=()=>origin=null;
new ResizeObserver(measure).observe(plane);

export function canvasFile(){
  if(!notes.length)return;
  const positions=new Map(layout.map(o=>[o.note.path,o]));
  const cols=Math.ceil(Math.sqrt(notes.length));
  const circle=notes.length<=13&&layout.length===notes.length&&notes.every(n=>positions.has(n.path));
  const files=notes.map((n,i)=>{
    const p=positions.get(n.path);
    return {id:'n'+i,type:'file',file:n.path,x:circle?Math.round(p.x*4):i%cols*460,y:circle?Math.round(p.y*4):Math.floor(i/cols)*330,width:340,height:210,color:tint.get(folder(n))};
  });
  const fileId=new Map(files.map(f=>[f.file,f.id]));
  const links=canvasEdges.map(([a,b],i)=>({id:'e'+i,fromNode:fileId.get(a),toNode:fileId.get(b),toEnd:'none'}));
  const url=URL.createObjectURL(new Blob([JSON.stringify({nodes:files,edges:links},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='NoteBridge.canvas';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
