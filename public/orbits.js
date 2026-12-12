// All coordinates are CSS pixels. Card positions refer to their centres.
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const tau=2*Math.PI;

// Each entry specifies an anchor followed by the width and height of its card.
// The inner shoulders follow the disc, the outer ones follow the frame.
function landscape(w,h,r){
  const shoulder=(r+(w/2-r)*.135)/w;
  return [
    [.81,.464,.98,1.03],
    [.5-shoulder,.196,.99,1.035],
    [.5+shoulder*.98,.80,1.06,.98],
    [.5+shoulder*1.06,.244,.95,1.02],
    [.5-shoulder*1.1,.768,.91,.98],
    [.49,.116,.875,.90],
    [.526,.877,.94,.96],
    [.098,.294,.84,.90],
    [.918,.705,.86,.91],
    [.103,.847,1.02,1.04],
    [.875,.138,.865,.89],
    [.19,.109,.77,.82],
    [.668,.437,.76,.82],
    [.88,.904,.85,.83],
    [.353,.902,.79,.78],
    [.609,.107,.8,.84],
    [.23,.645,.72,.78],
    [.929,.341,.82,.89],
    [.07,.612,.88,.89],
    [.63,.689,.74,.81],
    [.382,.298,.79,.82],
    [.063,.096,.79,.78],
    [.951,.518,.84,.87],
    [.399,.70,.75,.76]
  ];
}

function portrait(){
  return [
    [.845,.463,1.04,1.06],
    [.182,.472,.99,1.03],
    [.753,.279,.92,.98],
    [.221,.704,1,1.02],
    [.225,.283,.95,1.01],
    [.797,.69,.96,1.05],
    [.49,.825,1.04,1.055],
    [.865,.895,.82,.86],
    [.143,.117,.81,.86],
    [.14,.90,.93,.91],
    [.867,.113,.85,.88],
    [.49,.259,.93,.90],
    [.334,.889,.85,.91],
    [.687,.902,.89,.95]
  ];
}

export function arrange(w,h,total,dock='left'){
  const cards=[];
  const cx=w/2,cy=h*.49,r=Math.min(w*.174,h*.228);
  const count=clamp(Math.floor(total)||0,0,24);
  const pad=Math.min(14,w/4,h/4);
  const buffer=clamp(r*.14,8,20);
  const room=cx-r-pad-buffer;
  const top=room<174&&cy-r-buffer-pad>=50;
  const unit=clamp(Math.sqrt(w*h/44),54,137);
  const density=1-.015*Math.max(0,count-11);
  const base=top?Math.min(unit,w*.17):Math.min(unit,h*.217);
  const size=Math.min(base,Math.max(55,base*density));

  // A shallow stage can keep a narrower callout beside the centre. A tall
  // phone view has enough space to put the full callout above the centre.
  const dw=Math.max(0,Math.min(top?w*.53:room,clamp(unit*2.45,190,318)));
  const dh=Math.max(0,Math.min(top?cy-r-buffer-pad:h-2*pad,clamp(unit*.94,65,110)));
  const detail={
    x:top?cx:pad+dw/2+Math.max(0,room-dw)*.37,
    y:top?pad+dh/2:cy,
    w:dw,h:dh
  };
  if(!top&&room>=dw&&w>=690){
    if(dock.includes('right'))detail.x=w-detail.x;
    if(dock.includes('upper'))detail.y=Math.max(pad+dh/2,h*.235);
    if(dock.includes('lower'))detail.y=Math.min(h-40-dh/2,h*.68);
  }
  const result={cx,cy,r,cards,detail};
  if(!count||w<150||h<120)return result;

  const gap=clamp(size*.105,6,13);
  const occupied=[detail];
  function free(x,y,a,b){
    if(x-a/2<94&&y+b/2>h-36)return false; // controls
    const dx=Math.max(0,Math.abs(x-cx)-a/2);
    const dy=Math.max(0,Math.abs(y-cy)-b/2);
    if(dx*dx+dy*dy<(r+buffer)**2)return false;
    for(const box of occupied){
      if(Math.abs(box.x-x)<(box.w+a)/2+gap&&Math.abs(box.y-y)<(box.h+b)/2+gap)return false;
    }
    return true;
  }

  // Probe near the art-directed anchor first. Only compact if that part of
  // the orbit is crowded. A deterministic spiral keeps resize cost bounded.
  function place([u,v,sw,sh],index){
    const reach=index<11?.58:1.55;
    for(const scale of [1,.89,.76]){
      const a=Math.round(size*sw*scale),b=Math.round(size*sh*scale);
      if(a<38||b<36||a+2*pad>w||b+2*pad>h)break;
      const x0=clamp(u*w,pad+a/2,w-pad-a/2);
      const y0=clamp(v*h,pad+b/2,h-pad-b/2);
      for(let ring=0;ring<=6;ring++){
        const radius=reach*size*ring/6;
        const steps=ring?ring*7:1;
        for(let j=0;j<steps;j++){
          const angle=tau*(j/steps+ring*.113);
          const x=x0+radius*Math.cos(angle),y=y0+radius*Math.sin(angle);
          if(x-a/2<pad||y-b/2<pad||x+a/2>w-pad||y+b/2>h-pad)continue;
          if(free(x,y,a,b))return {x,y,w:a,h:b};
        }
      }
    }
  }
  const anchors=top?portrait():landscape(w,h,r);
  for(let i=0;i<anchors.length&&cards.length<count;i++){
    const box=place(anchors[i],i);
    if(box){cards.push(box);occupied.push(box)}
  }
  return result;
}
