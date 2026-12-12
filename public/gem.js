// A skewed, elongated pentagonal bipyramid with a twisted band of ten facets.
// All geometry is object-space. The backing canvas stays transparent.
const TAU = Math.PI * 2;
const {sin, cos, max, min, hypot, pow} = Math;
const dot = (u,v) => u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
const sub = (u,v) => u.map((n,i)=>n-v[i]);
const unit = v => {const d=hypot(...v);return v.map(n=>n/d)};
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];
const point = (a,b,t) => [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
const vertices = [[.117,1.205,-.025],[-.042,-1.186,.074]];
const faces = [];
const edges = new Map();
for(let i=0;i<5;i++){
  const a=i*TAU/5-.18, b=a+.61;
  vertices.push([.836*sin(a),.351+.063*cos(2*a+.5),.811*cos(a)]);
  vertices.push([.907*sin(b),-.366+.069*sin(2*b),.878*cos(b)]);
}
for(let i=0;i<5;i++){
  const p=2+i*2, q=2+((i+1)%5)*2;
  faces.push([0,p,q], [p,p+1,q], [p+1,q+1,q], [p+1,1,q+1]);
}
faces.forEach((face,k)=>face.forEach((v,i)=>{
  const w=face[(i+1)%3], key=min(v,w)*12+max(v,w);
  if(!edges.has(key))edges.set(key,{v,w,join:[]});
  edges.get(key).join.push(k);
}));
const keyLight=unit([-.45,.676,.551]);
const softbox=unit([.24,.8,.63]);
const kick=unit([.94,-.2,.28]);
const bounce=unit([-.19,-.92,.47]);
const colors=['#130c37','#241252','#49249b','#7942dc','#9d71ff','#ba98ff','#dac4ff','#f3e4ff','#fffaff','#ffffff'];

function palette(hue) {
  return colors.map(hex=>{
    const rgb=hex.slice(1).match(/../g).map(n=>parseInt(n,16));
    if(!hue)return rgb;
    const d=hue*TAU/360, a=(1-cos(d))/3, b=sin(d)/Math.sqrt(3);
    return rgb.map((c,i)=>min(255,max(0,(a+cos(d))*c+(a-b)*rgb[(i+1)%3]+(a+b)*rgb[(i+2)%3])));
  });
}
function material(palette,luma,alpha=1){
  const v=min(palette.length-1.001,max(0,luma*8));
  const i=Math.floor(v),p=palette[i],q=palette[i+1],u=v-i;
  return 'rgba('+Math.round(p[0]+u*(q[0]-p[0]))+','+Math.round(p[1]+u*(q[1]-p[1]))+','+
      Math.round(p[2]+u*(q[2]-p[2]))+','+alpha+')';
}

export function createGem(canvas) {
  const c=canvas.getContext('2d',{alpha:true});
  let lastHue, shades, fire, previous, disposed=false;
  function trace(a,b,d) {
    c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.lineTo(d[0],d[1]);c.closePath();
  }
  const rgba=(v,a)=>material(shades,v,a);
  function sparkle(p,r,brightness){
    const [x,y]=p;
    const haze=c.createRadialGradient(x,y,0,x,y,r);
    haze.addColorStop(0,rgba(1,brightness));
    haze.addColorStop(.19,rgba(.92,.7*brightness));
    haze.addColorStop(.55,rgba(.65,.2*brightness));
    haze.addColorStop(1,rgba(.45,0));
    c.fillStyle=haze;c.fillRect(x-r,y-r,2*r,2*r);
    c.fillStyle=rgba(1.14,brightness);
    for(let i=0;i<2;i++){
      const dx=(i ? .025 : 1)*r,dy=(i ? 1.26 : -.02)*r;
      c.beginPath();c.moveTo(x-dx,y-dy);c.lineTo(x-.075*dy,y+.075*dx);
      c.lineTo(x+dx,y+dy);c.lineTo(x+.075*dy,y-.075*dx);c.closePath();c.fill();
    }
  }
  function draw(seconds,motion=1,hue=0) {
    if(disposed||!c||!canvas.width||!canvas.height)return;
    const t=seconds*motion, w=canvas.width, h=canvas.height;
    if(previous&&previous.t===t&&previous.w===w&&previous.h===h&&lastHue===hue)return;
    previous={t,w,h};
    if(lastHue!==hue||!shades){shades=palette(hue);fire=palette(hue+48);lastHue=hue}
    const yaw=.147*t+.05*sin(t*.73),pitch=.08+.09*sin(.49*t),roll=.024+.067*sin(t*.35);
    const cy=cos(yaw),sy=sin(yaw),cp=cos(pitch),sp=sin(pitch),cr=cos(roll),sr=sin(roll);
    const points=vertices.map(([x,y,z])=>{
      const a=x*cy+z*sy,b=z*cy-x*sy,u=y*cp-b*sp;
      return [a*cr-u*sr,u*cr+a*sr,y*sp+b*cp];
    });
    const screen=points.map(([x,y,z])=>[1.033*x/(1-z*.101),-y/(1-z*.101)]);
    const lit=faces.map(([ia,ib,ic],index)=>{
      const a=points[ia],b=points[ib],d=points[ic];
      const normal=unit(cross(sub(b,a),sub(d,a)));
      const n=dot(a,normal)<0?normal.map(x=>-x):normal;
      const facing=n[2]-.101*dot(a,n),front=facing>0;
      const key=dot(n,keyLight),fill=dot(n,softbox);
      const rim=pow(1-Math.abs(facing),3);
      const glow=pow(max(0,dot(n,kick)),7)*.36+pow(max(0,dot(n,bounce)),10)*.32;
      const value=.224+.19*n[1]-.068*n[0]+.26*max(0,key)+.11*max(0,fill)
        +.3*pow(max(0,key),7)+.12*pow(max(0,fill),14)+.125*rim+glow;
      return {ids:[ia,ib,ic],index,n,front,rim,value};
    });
    c.save();c.resetTransform();c.clearRect(0,0,w,h);
    const scale=min(w,h)*.345;
    c.translate(.5*w,.5*h-.012*h*sin(.94*t));c.scale(scale,scale);
    c.lineJoin='round';c.lineCap='round';
    const pixel=1/scale;
    // A layer of back facets shows through the lightly tinted front panes.
    for(const front of [false,true]){
      for(const f of lit){
        if(f.front!==front)continue;
        const [a,b,d]=f.ids.map(i=>screen[i]);
        const [nx,ny]=f.n;
        const light=front?f.value:.21+.34*(.5-.5*ny)+.1*sin(f.index);
        const angle=.98+nx*1.34+ny*.38;
        const ux=cos(angle),uy=sin(angle);
        const along=v=>v[0]*ux+v[1]*uy;
        const ta=along(a),tb=along(b),td=along(d);
        const lo=min(ta,tb,td),hi=max(ta,tb,td);
        const grad=c.createLinearGradient(lo*ux,lo*uy,hi*ux,hi*uy);
        const span=.108+.064*min(1,f.rim+Math.abs(nx));
        grad.addColorStop(0,rgba(light+span));
        grad.addColorStop(.56,rgba(light));
        grad.addColorStop(1,rgba(light-span*.92));
        trace(a,b,d);
        c.fillStyle=grad;c.globalAlpha=front ? .84+.12*max(0,light-.1) : 1;c.fill();
        c.lineWidth=pixel*.86;c.strokeStyle=rgba(light+.035,.78);c.stroke();
        if(!front)continue;
        // Narrow prismatic fragments catch light along the polished cuts.
        c.globalAlpha=1;
        const spread=.115+.079*sin(f.index*3.73+t*.63);
        const split=point(b,d,spread);
        const shard=c.createLinearGradient(a[0],a[1],split[0],split[1]);
        shard.addColorStop(0,rgba(.86,.31));shard.addColorStop(.58,rgba(.72,0));
        shard.addColorStop(1,material(fire,.77,.48));
        trace(a,b,split);c.fillStyle=shard;c.fill();
        // Total internal reflection gathers a narrow strip of spectral color
        // on the far side of the stone, away from the white key light.
        const backlight=max(0,nx*.57-ny*.64);
        if(backlight>.025){
          const streak=c.createLinearGradient(lo*ux,lo*uy,hi*ux,hi*uy);
          streak.addColorStop(0,material(fire,.86,.44*backlight));
          streak.addColorStop(.22,material(fire,.5,.06*backlight));
          streak.addColorStop(.79,rgba(.6,0));
          streak.addColorStop(1,material(fire,.66,.76*backlight));
          trace(a,b,d);c.fillStyle=streak;c.fill();
        }
      }
    }
    c.globalAlpha=1;
    // The glint travels along each shared edge once; the silhouette stays sharp.
    for(const [i,{v,w:other,join}] of edges){
      const [f,g]=join.map(j=>lit[j]);if(!f.front&&!g.front)continue;
      const outer=f.front!==g.front;
      const a=screen[v],b=screen[other];
      const strength=outer ? .86 : .28+.43*Math.abs(f.value-g.value);
      const along=.5+.44*sin(.84*t+i*2.85);
      const line=c.createLinearGradient(a[0],a[1],b[0],b[1]);
      line.addColorStop(0,rgba(.98,strength*.73));
      line.addColorStop(along-.055,rgba(.78,strength*.53));
      line.addColorStop(along,rgba(1.08,strength));
      line.addColorStop(along+.055,rgba(.77,strength*.53));
      line.addColorStop(1,rgba(.95,strength*.88));
      c.beginPath();c.moveTo(...a);c.lineTo(...b);
      c.lineWidth=max(.57*pixel,outer ? .010 : .006);c.strokeStyle=line;c.stroke();
    }
    c.globalCompositeOperation='lighter';
    for(let i=2;i<screen.length;i++){
      const pulse=pow((1+cos(t*1.78+i*2.4+.79))*.5,18);
      if(points[i][2]>-.05&&pulse>.02)sparkle(screen[i],.172,.77*pulse);
    }
    sparkle(screen[0],.118,.38+.17*sin(t*2.1));
    c.restore();
  }
  return {draw,dispose(){disposed=true;previous=null;shades=null;fire=null}};
}
