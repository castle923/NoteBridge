import {createGem} from './gem.js';

const tau=2*Math.PI;
function seeded(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function context(canvas,w,h){
  const ratio=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.floor(w*ratio);canvas.height=Math.floor(h*ratio);
  const c=canvas.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);return c;
}
function line(g,p,q,color,width=.6){
  g.strokeStyle=color;g.lineWidth=width;
  g.beginPath();g.moveTo(p.x,p.y);g.lineTo(q.x,q.y);g.stroke();
}
function point(g,x,y,r,c){
  g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
}
function ring(g,x,y,r,c,width,from=0,to=tau){
  g.strokeStyle=c;g.lineWidth=width;g.beginPath();g.arc(x,y,r,from,to);g.stroke();
}
function mist(c,x,y,r,color){
  const grad=c.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,color);grad.addColorStop(1,'#150a2e00');
  c.fillStyle=grad;c.fillRect(x-r,y-r,2*r,2*r);
}
function polar(x,y,r,t){return {x:x+r*Math.cos(t),y:y+r*Math.sin(t)}}

// The dense light rays are an ornamental projection of the files. Only the
// fine path-to-path overlay and the miniature Canvas plot encode wiki links.
export function lightField(base,flow,crystal){
  const gem=createGem(crystal);
  let ctx,geo,settings,width,height,particles=[],seconds=0,raf=0,last=0;
  let visible=false,hot=-1;
  function compose(w,h,shape,cfg){
    width=w;height=h;geo=shape;settings=cfg;particles=[];
    const g=context(base,w,h);ctx=context(flow,w,h);
    const {cx,cy,r,cards}=shape, rnd=seeded(314159),radius=t=>polar(cx,cy,r,t);
    const dia=Math.ceil(r*1.16);
    const bitmap=Math.ceil(dia*Math.min(2.5,devicePixelRatio*1.5));
    if(crystal.width!==bitmap||crystal.height!==bitmap)crystal.width=crystal.height=bitmap;
    crystal.style.width=crystal.style.height=dia+'px';
    const density=cfg.density/70;
    const brightness=cfg.glow/72;
    const pink=(a,l=73)=>`hsla(${321+cfg.hue},100%,${l}%,${Math.min(1,a*brightness)})`;
    const purple=(a,l=74)=>`hsla(${258+cfg.hue*.3},96%,${l}%,${a})`;
    const polarAt=(a,d)=>polar(cx,cy,d,a);
    function packet(p,q,index,fast=false){
      particles.push({p,q,index,offset:rnd(),v:(.045+rnd()*.14)*(fast?1.5:1),w:.35+rnd()*.85,amp:.35+.65*rnd()});
    }
    g.fillStyle='#090815';g.fillRect(0,0,w,h);
    mist(g,cx,cy,Math.max(.57*w,h*.7),purple(.14,37));
    mist(g,cx,cy,r*2.22,pink(.135,49));
    const dots=Array.from({length:Math.min(420,Math.round(w*h/1900))},()=>({x:w*rnd(),y:h*rnd()}));
    for(const [i,p]of dots.entries()){
      const limit=Math.min(155,w*.22);
      const closest=[];
      for(let j=i+1;j<dots.length&&closest.length<4;j++){
        const q=dots[j];if((p.x-q.x)**2+(p.y-q.y)**2<limit*limit)closest.push(q);
      }
      for(const q of closest)line(g,p,q,purple(.033+rnd()*.098),.55);
      const size=.35+rnd()*1.26;
      if(i%4===1)ring(g,p.x,p.y,size+.6,purple(.36),.6);else point(g,p.x,p.y,size,purple(.16+rnd()*.4));
      if(i%8===0)mist(g,p.x,p.y,8,purple(.13));
    }
    for(let i=0;i<w*h/370;i++){
      const x=w*rnd(),y=h*rnd(),s=rnd()*.96+.18;
      point(g,x,y,s,purple(rnd()*.45+.09,86));
      if(i%47===0){line(g,{x:x-3,y},{x:x+3,y},purple(.45),.6);line(g,{x,y:y-3},{x,y:y+3},purple(.45),.6)}
    }
    const strands=document.createElement('canvas'),light=context(strands,w,h);
    const arcCount=Math.round(210*density);
    for(let i=0;i<arcCount;i++){
      const a=rnd()*tau,tilt=(rnd()-.5)*1.75;
      const p=polarAt(a,r*(1.03+rnd()*.52)),q=polarAt(a+tilt,r*(1.09+rnd()*.63));
      line(light,p,q,pink(.065+rnd()*.29,68+rnd()*23),.25+rnd()*.54);
      if(i%7===0)packet(p,q,-1);
    }
    // The triangular outer fans fold into the edge of the inner disc.
    for(let i=0;i<26;i++){
      const a=(i+rnd()*.58)*tau/26;
      const tip=polarAt(a,r*(1.26+rnd()*.54));
      const split=(.20+rnd()*.30)*(i%2===0?1:-1);
      for(let j=0;j<17*density;j++){
        const q=polarAt(a+split+rnd()*.16,r*(1.01+rnd()*.11));
        line(light,tip,q,pink(j===0?.94:rnd()*.37+.105,j%4===0?91:69),j===0?.9:.48);
        if(j===1)packet(q,tip,-1);
      }
      point(light,tip.x,tip.y,.95,pink(.74,90));
    }
    cards.forEach((n,index)=>{
      const angle=Math.atan2(n.y-cy,n.x-cx),d=Math.hypot(n.x-cx,n.y-cy);
      const arclen=Math.min(1.15,.38+(d/r-1)*.34);
      const fan=n.kind==='folder'?28:Math.round(66*Math.min(1,14/cards.length));
      const p={x:n.x-Math.cos(angle)*n.w*.32,y:n.y-Math.sin(angle)*n.h*.28};
      const m=Math.floor(fan*density);
      for(let i=0;i<m;i++){
        const bias=i%3===0?-1:1;
        const spread=(rnd()-.5)*2;
        const a=angle+arclen*(spread*.61+bias*.31);
        const q=polarAt(a,r*(.92+rnd()*.38));
        const origin={x:p.x+(rnd()-.5)*9,y:p.y+(rnd()-.5)*9};
        const lightness=65+rnd()*25,fade=.12+.48*rnd()**2;
        line(light,origin,q,pink(fade,lightness),.32+rnd()*.55);
        if(i%6===0){
          packet(q,origin,index);
          const edge=rnd()*.84;
          point(light,q.x+(origin.x-q.x)*edge,q.y+(origin.y-q.y)*edge,.45+rnd()*.75,pink(.48,90));
        }
      }
      mist(light,p.x,p.y,Math.max(20,n.w*.7),pink(.23,64));
      const spike=polarAt(angle+(rnd()-.5)*.6,Math.min(d-.12*r,r*(1.68+rnd()*.45)));
      for(let i=0;i<28*density;i++){
        line(light,spike,polarAt(angle+(rnd()-.5)*1.66,r*(1.01+rnd()*.21)),pink(.13+rnd()*.19,74+rnd()*13),.48);
      }
    });
    const byPath=new Map(cards.filter(n=>n.path).map((p,i)=>[p.path,p]));
    for(const [a,b] of cfg.links){
      const p=byPath.get(a),q=byPath.get(b);if(!p||!q)continue;
      line(light,p,q,purple(.32,84),.65);
      if(a===cfg.focus||b===cfg.focus){
        line(light,p,q,pink(.32,85),.9);
        packet(p,q,-1,true);
      }
    }
    g.save();g.globalCompositeOperation='screen';
    g.filter='blur(8px)';g.globalAlpha=.52;g.drawImage(strands,0,0,w,h);
    g.filter='blur(1.8px)';g.globalAlpha=.37;g.drawImage(strands,0,0,w,h);
    g.filter='none';g.globalAlpha=.98;g.drawImage(strands,0,0,w,h);g.restore();
    // Engraved iris and dial.
    const drum=g.createRadialGradient(cx,cy,r*.09,cx,cy,r);
    drum.addColorStop(0,'#35256c');drum.addColorStop(.46,'#221944');drum.addColorStop(.83,'#100e23');drum.addColorStop(1,'#100d21');
    point(g,cx,cy,r*1.024,'#080612');
    ring(g,cx,cy,r*1.024,pink(.71,77),.9);
    point(g,cx,cy,r,drum);
    mist(g,cx,cy,r*.89,purple(.28,62));
    for(let i=0;i<340;i++){
      const t=rnd()*tau;
      const a=polarAt(t,r*(.08+rnd()*.28)),b=polarAt(t+(rnd()-.5)*.25,r*(.48+rnd()*.5));
      line(g,a,b,purple(.025+rnd()*.085,81),.55);
      if(i%3===0)point(g,b.x,b.y,rnd()*.88,purple(.23+rnd()*.36,84));
    }
    for(let i=0;i<180;i++){
      const a=i/180*tau;
      const p=polarAt(a,r*(i%15===0?.9:i%5===0?.936:.957));
      line(g,p,radius(a),i%15===0?pink(.86,81):purple(i%5===0?.54:.27),i%15===0?1.25:.6);
    }
    for(const [factor,alpha,stroke] of [[1,.85,1.3],[.97,.45,.65],[.92,.25,.55],[.66,.18,.62]])ring(g,cx,cy,r*factor,purple(alpha),stroke);
    for(let i=0;i<9;i++){
      const a=i/9*tau+.13;
      ring(g,cx,cy,r*.993,i%2===0?pink(.65):purple(.69),2,a,a+.28);
    }
    ring(g,cx,cy,r*1.011,pink(.95,81),1.4,-1.19,-.18);
    ring(g,cx,cy,r*1.011,purple(.95,85),1.3,2.76,4.02);
    for(const a of[-.75,.81,2.34,3.93]){
      const p=polarAt(a,r*.96);
      point(g,p.x,p.y,2.1,'#e5d8ff');
    }
    paint();wake();
  }
  function paint(){
    if(!geo)return;
    const {cx,cy,r,cards}=geo;
    const c=ctx;c.clearRect(0,0,width,height);
    c.save();c.globalCompositeOperation='lighter';
    c.beginPath();c.rect(0,0,width,height);c.arc(cx,cy,r*1.025,0,tau,true);c.clip('evenodd');
    const tint=`hsl(${320+settings.hue},100%,77%)`;
    for(const obj of particles){
      const {p,q,index,v,w,offset,amp}=obj;
      const t=(offset+seconds*v)%1;
      const x=p.x+(q.x-p.x)*t,y=p.y+(q.y-p.y)*t;
      const gain=index===hot&&hot!==-1?1.55:1;
      c.globalAlpha=Math.min(.94,amp*gain*Math.sin(t*Math.PI)*settings.glow/77);
      line(c,{x:x-(q.x-p.x)*.033,y:y-(q.y-p.y)*.033},{x,y},tint,w*.93);
      point(c,x,y,w*gain*1.21,'#ffe2fc');
    }
    if(hot>=0&&cards[hot]){
      const n=cards[hot];
      c.globalAlpha=.62;
      const angle=Math.atan2(n.y-cy,n.x-cx);
      for(let i=-4;i<=4;i++)line(c,n,polar(cx,cy,r,angle+i*.053),tint,.75);
    }
    c.restore();c.save();
    for(let i=0;i<3;i++){
      const a=i*tau/3+seconds*.25;
      const p=polar(cx,cy,r*.994,a);
      ring(c,cx,cy,r*.994,tint,1.6,a-.14,a);point(c,p.x,p.y,1.84,'#fff4ff');
      mist(c,p.x,p.y,8,'#ffb3f189');
    }
    c.restore();gem.draw(seconds,1,settings.hue*.16);
  }
  function frame(now){
    raf=0;
    if(!geo||!visible||document.hidden||!settings.playing||!settings.speed)return;
    if(now-last>30){
      const dt=Math.min(now-last,65)/1000;
      last=now;
      seconds+=dt*settings.speed/50;
      paint();
    }
    raf=requestAnimationFrame(frame);
  }
  function wake(){
    cancelAnimationFrame(raf);raf=0;
    if(visible&&settings?.playing&&settings?.speed&&!document.hidden){
      last=performance.now();raf=requestAnimationFrame(frame);
    }
  }
  const seen=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;wake()});
  seen.observe(base);
  document.addEventListener('visibilitychange',wake);
  return {compose,hot(i){hot=i;paint()},animate(cfg){settings=cfg;wake()}};
}
