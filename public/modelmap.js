import {el, span, btn, icon, logo} from './ui.js';
import {createGem} from './gem.js';

const handles = new WeakMap();
const tau = Math.PI * 2;
const two = n => String(n).padStart(2, '0');
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

// Reserve a strip for the telemetry and the model picker above and below the constellation.
function positions(w,h) {
  const compact = w < 430;
  const p = h < 430 ? 7 : 13;
  const top = h < 430 ? 30 : 43;
  const inner = h - top - (h < 430 ? 44 : 62);
  const cardW = Math.min(w * .30, clamp(w * .268, 111, 185));
  const cardH = clamp(inner * .246, 65, compact ? 106 : 122);
  const radius = Math.min(w * .161,inner * .206,146);
  const x = w/2, y = top + inner * .45;
  const nearX = Math.max(cardW/2+p, w * (compact ? .194 : .228));
  const farX = Math.max(cardW/2+p, w * .151);
  const north = top + Math.max(cardH/2+p,inner * .165);
  const south = top + inner - cardH/2 - p;
  const side = top + inner * .62;
  return {
    x,y,radius,cardW,cardH,
    pins:[[nearX,north],[w-nearX,north],[farX,side],[x,south],[w-farX,side]],
  };
}

function drawNetwork(ctx,w,h,geometry,services,focus) {
  const {x,y,radius:r,pins} = geometry;
  let seed=71;
  const rnd = () => ((seed=Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296;
  const moving=[];
  const segment = (ax,ay,bx,by,color,thickness=.65) => {
    ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(bx,by);
    ctx.strokeStyle=color;ctx.lineWidth=thickness;ctx.stroke();
  };
  const point = (angle,length) => [x+Math.cos(angle)*length,y+Math.sin(angle)*length];
  const arc = (size,color,weight,start=0,end=tau) => {
    ctx.beginPath();ctx.arc(x,y,size,start,end);
    ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.stroke();
  };
  ctx.clearRect(0,0,w,h);
  const stars=[];
  for(let i=0;i<Math.min(700,w*h/745);i++) {
    const px=rnd()*w,py=rnd()*h,size=rnd()**3*1.5+.35;
    ctx.fillStyle='rgba(204,181,255,'+(.12+rnd()*.58)+')';ctx.fillRect(px,py,size,size);
    for(const [sx,sy] of stars.slice(-16)) {
      if((sx-px)**2+(sy-py)**2<9700)segment(px,py,sx,sy,'#9675db24');
    }
    stars.push([px,py]);
  }
  ctx.globalCompositeOperation='lighter';
  // Two interlaced shells of filaments, concentrated at the rim of the crystal lens.
  for(let i=0;i<440;i++){
    const angle=rnd()*tau;
    const p=point(angle,r*(1.02+rnd()**2*.66));
    const q=point(angle+.05+rnd()*.85,r*(1.02+rnd()**2*.59));
    segment(...p,...q,i%4?'#df65cb40':'#fa93cd59',.52+rnd()*.5);
  }
  services.forEach(({active,ready},index)=>{
    const [cx,cy]=pins[index],angle=Math.atan2(cy-y,cx-x);
    const accent=active||focus===index;
    const rgb=active?'255,85,177':focus===index?'221,177,255':ready?'179,134,255':'149,112,201';
    const factor=accent?1.34:ready?.7:.36;
    for(let j=0;j<100;j++) {
      const skew=rnd()-.5;
      const offset=skew*1.53+(j%3-1)*.26;
      const [px,py]=point(angle+offset,r*(1+rnd()*.26));
      const spread=(rnd()-.5)*geometry.cardH*.65;
      const tx=cx-Math.sin(angle)*spread,ty=cy+Math.cos(angle)*spread;
      segment(px,py,tx,ty,'rgba('+rgb+','+factor*(.1+rnd()*.33)+')',.5+rnd()*.46);
      if((active||focus===index)&&j%6===0) {
        moving.push({x:px,y:py,dx:tx-px,dy:ty-py,offset:rnd(),pace:.165+.3*rnd()});
      } else if(j%7===0) {
        const pos=.1+rnd()*.75;
        const sx=px+(tx-px)*pos,sy=py+(ty-py)*pos;
        ctx.fillStyle=accent?'#fff4f8':'#dbb5ffaa';ctx.fillRect(sx,sy,1.5,1.5);
      }
    }
  });
  ctx.globalCompositeOperation='source-over';
  const lens=ctx.createRadialGradient(x,y,0,x,y,r);
  lens.addColorStop(0,'#532b79');lens.addColorStop(.51,'#21163d');lens.addColorStop(1,'#0b0919');
  ctx.fillStyle=lens;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
  arc(r,'#b28dd5',1.1);
  arc(r-4,'#9d85bc69',.8);
  arc(r+4,'#c785ed77',.7);
  for(let i=0;i<96;i++) {
    const angle=i*tau/96;
    segment(...point(angle,r-5),...point(angle,r-(i%8?8:12)),i%8?'#9870c975':'#eedbfcbe');
  }
  for(const [i,[cx,cy]] of pins.entries()) {
    const angle=Math.atan2(cy-y,cx-x);
    const [px,py]=point(angle,r);
    const c=services[i].active?'#ff70bf':'#b49ce7';
    arc(r+1,c,1.8,angle-.122,angle+.122);
    ctx.fillStyle='#0e0b18';ctx.fillRect(px-3,py-3,6,6);
    ctx.strokeStyle=c;ctx.lineWidth=1;ctx.strokeRect(px-2.5,py-2.5,5,5);
  }
  return moving;
}

function paintPulse(ctx,paths,t,w,h) {
  ctx.clearRect(0,0,w,h);
  ctx.lineWidth=1.15;
  for(const p of paths) {
    const progress=(t*p.pace+p.offset)%1;
    const x=p.x+progress*p.dx,y=p.y+progress*p.dy;
    const dx=p.dx*Math.min(.046,progress),dy=p.dy*Math.min(.046,progress);
    ctx.strokeStyle='#ff99d0c7';
    ctx.beginPath();ctx.moveTo(x-dx,y-dy);ctx.lineTo(x,y);ctx.stroke();
    ctx.fillStyle='#fff5ff';ctx.fillRect(x-.9,y-.9,1.8,1.8);
  }
}

function serviceCard(d,i,selected,local,details){
  const models=selected.filter(m=>m.id===d.id).map(m=>m.model);
  const active=!!models.length, quantity=local.get(d.id)?.length||0;
  const ready=d.env?!!d.auth:quantity>0;
  const state=active?'선택됨':d.env?(d.auth?'키 설정됨':'키 필요'):ready?'연결됨':local.has(d.id)?'연결 대기':'확인 중';
  const detail=active?models.join(' · '):d.env?'클라우드 API':quantity?'모델 '+quantity+'개':'이 PC에서 실행';
  const card=btn('',()=>details(d),'serviceNode mmService'+(active?' live':''));
  card.title=d.name+' · '+detail+' · '+state;
  card.setAttribute('aria-label',card.title+' · 연결 설정 열기');
  card.setAttribute('aria-pressed',String(active));
  const paper=span('','mmPaper');
  const index=span(two(i+1)+' / '+(d.env?'CLOUD':'LOCAL'),'mmIndex');
  const name=span('','mmName');name.append(logo(d.id),el('strong','',d.name));
  const status=span('','mmStatus');
  status.append(span(state,'serviceState'),icon('arrow-up-right'));
  paper.append(index,name,span(detail,'ell mmSubtitle'),status);
  card.append(paper);
  return {active,ready,card};
}

// Calling renderMap again replaces the whole map. A hidden workspace keeps no active animation.
export function renderMap({host,defs,selected,local,pick,details,vaultName}){
  handles.get(host)?.();
  const mount=el('div','mmShell');
  const field=el('canvas','mmField'),pulse=el('canvas','mmField');
  const crystal=el('canvas','mmCrystal');
  for(const c of [field,pulse,crystal]) c.setAttribute('aria-hidden','true');
  const counts=el('div','mmTelemetry');
  const locals=defs.filter(d=>!d.env).reduce((sum,d)=>sum+(local.get(d.id)?.length||0),0);
  counts.append(span('AI / NETWORK'),span('로컬 모델 '+two(locals)),span('선택 '+two(selected.length)));
  const core=btn('',()=>pick(false),'vaultCore mmCore');
  core.setAttribute('aria-label',vaultName+' · 모델 선택');core.title=vaultName+' · 모델 선택';
  core.append(crystal,span(vaultName,'ell'),el('small','','모델 선택'));
  const services=defs.map((d,i)=>serviceCard(d,i,selected,local,details));
  const compare=btn(selected.length>1?'비교 설정 · '+selected.length+'개 선택':'여러 모델 비교',()=>pick(true),'box','git-compare-arrows');
  compare.id='mapCompare';
  mount.append(field,pulse,counts,core,...services.map(s=>s.card),compare);
  host.replaceChildren(mount);
  const gem=createGem(crystal);
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const paused=()=>media.matches||document.documentElement.dataset.paused==='true';
  const base=field.getContext('2d'),motion=pulse.getContext('2d');
  let w,h,layout,paths=[],hover=-1,frame=0,lastTime=0,onScreen=true,ended=false;
  function highlight(index){
    hover=index;
    if(!layout||ended)return;
    paths=drawNetwork(base,w,h,layout,services,index);
    if(!paused())paintPulse(motion,paths,performance.now()/1000,w,h);
  }
  function animate(now){
    if(ended)return;
    if(!mount.isConnected)return dispose();
    if(document.hidden||host.hidden||!onScreen||!w||!h||paused())return;
    if(now-lastTime>=1000/30){
      gem.draw(now/1000,1,0);
      paintPulse(motion,paths,now/1000,w,h);
      lastTime=now;
    }
    frame=requestAnimationFrame(animate);
  }
  function restart(){
    cancelAnimationFrame(frame);
    if(ended||!w||!h||document.hidden||host.hidden||!onScreen)return;
    gem.draw(performance.now()/1000,paused()?0:1,0);
    if(paused())motion.clearRect(0,0,w,h);
    else frame=requestAnimationFrame(animate);
  }
  function resize(){
    w=mount.clientWidth;h=mount.clientHeight;
    if(!w||!h||ended)return;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    for(const c of [field,pulse]){
      c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);
      c.getContext('2d').setTransform(ratio,0,0,ratio,0,0);
    }
    layout=positions(w,h);
    const {radius:r,x,y,cardW,cardH,pins}=layout;
    const place=(element,px,py,width,height)=>Object.assign(element.style,{
      width:width+'px',height:height+'px',left:px+'px',top:py+'px'
    });
    place(core,x,y,2*r,2*r);
    const size=Math.round(r*1.18);
    crystal.style.width=crystal.style.height=size+'px';
    if(crystal.width!==Math.round(size*ratio)||crystal.height!==Math.round(size*ratio))crystal.width=crystal.height=Math.round(size*ratio);
    services.forEach(({card},i)=>place(card,...pins[i],cardW,cardH));
    mount.classList.toggle('mmDense',cardH<95||cardW<109);
    mount.classList.toggle('mmSmall',r<82);
    highlight(hover);
    restart();
  }
  services.forEach(({card},i)=>{
    card.onpointerenter=card.onfocus=()=>highlight(i);
    card.onpointerleave=card.onblur=()=>highlight(-1);
  });
  const sizeObserver=new ResizeObserver(resize);
  const visibleObserver=new IntersectionObserver(([entry])=>{
    if(!mount.isConnected)return dispose();
    onScreen=entry.isIntersecting;restart();
  });
  function dispose(){
    if(ended)return;
    ended=true;
    cancelAnimationFrame(frame);
    sizeObserver.disconnect();visibleObserver.disconnect();
    document.removeEventListener('visibilitychange',restart);
    document.removeEventListener('hud-motion',restart);
    media.removeEventListener('change',restart);
    gem.dispose();
    handles.delete(host);
  }
  handles.set(host,dispose);
  media.addEventListener('change',restart);
  document.addEventListener('visibilitychange',restart);
  document.addEventListener('hud-motion',restart);
  sizeObserver.observe(mount);visibleObserver.observe(mount);
  resize();
  return dispose;
}
