import {el,span,btn,icon,logo} from './ui.js';
import {units,two} from './lens.js';

export const pages=[
  ['VAULT','보관함','folder-open'],
  ['LINKS','연결 순위','share-2'],
  ['DISPLAY','화면 설정','sliders-horizontal'],
  ['MODELS','AI 연결','cpu'],
  ['FILES','최근 노트','files'],
  ['PREVIEW','선택한 노트','book-open'],
  ['CANVAS','링크 지도','workflow'],
  ['ASSISTANT','AI 대화','sparkles']
];
export function tinyMap(index,open){
  const map=btn('',open,'net-preview');
  map.title='전체 그래프 보기';map.setAttribute('aria-label',map.title);
  const ns='http://www.w3.org/2000/svg';
  const node=(type,values)=>{
    const n=document.createElementNS(ns,type);
    for(const [k,v]of Object.entries(values))n.setAttribute(k,v);
    return n;
  };
  const svg=node('svg',{viewBox:'0 0 220 80',preserveAspectRatio:'xMidYMid meet'});
  const {near,focus,rank,links}=index;
  if(!focus){map.append('노트 없음');return map}
  const points=[[109,39],[68,13],[155,11],[199,31],[155,66],[63,68],[19,40],[28,11],[190,68],[103,72],[113,9],[40,52],[176,48]];
  const set=[...new Set([focus,...near,...rank])].slice(0,points.length);
  const loc=new Map(set.map((n,i)=>[n.path,points[i]]));
  for(const [a,b]of links){
    if(!loc.has(a)||!loc.has(b))continue;
    const [x1,y1]=loc.get(a),[x2,y2]=loc.get(b);
    svg.append(node('path',{d:`M${x1},${y1} L${x2},${y2}`,class:a===focus.path||b===focus.path?'direct':''}));
  }
  for(const [i,n]of set.entries()){
    const [x,y]=points[i],width=i===0?34:23;
    const rect=node('rect',{x:x-width/2,y:y-4.8,width,height:9.6,class:i===0?'here':''});
    const title=node('title',{});title.textContent=n.title;rect.append(title);
    const label=node('text',{x,y:y+1.9,'text-anchor':'middle'});label.textContent=n.title.slice(0,i===0?6:4);
    svg.append(rect,label);
  }
  map.append(svg);return map;
}

const line=(title,count,go,fill,emphasis=false)=>{
  const b=btn('',go,'readout'+(emphasis?' lit':''));
  b.title=title;b.append(span(title,'ell'));
  if(fill!=null){
    const bar=el('span','meter'),ink=el('b');
    ink.style.width=(Math.min(1,fill)*100)+'%';bar.append(ink);b.append(bar);
  }
  b.append(el('small','',count));return b;
};
const arrowLabel=(name,fn,ic)=>{
  const b=btn('',fn,'command-key');b.append(icon(ic),span(name,'ell'),icon('arrow-up-right'));return b;
};

export function makeDials(host,ctrl,options){
  const tiles=pages.map(([en,ko],i)=>{
    const tile=el('section','instrument'),title=btn('',()=>ctrl.page(i,true),'instrument-title');
    title.title=ko+' 설명 보기';
    title.append(span(two(i+1),'serial'),el('strong','',en),span('/','slash'),span(ko,'ko'),span('','fill'),span('','light'));
    const body=el('div','instrument-body');tile.append(title,body);host.append(tile);
    return {tile,body};
  });
  function updateModels(services){
    const list=tiles[3].body;list.replaceChildren();
    for(const d of services){
      const b=btn('',()=>ctrl.provider(d.id),'readout model-line'+(d.selected?' lit':''));
      b.append(logo(d.id),span(d.name,'ell'),span(d.status,d.ready?'status-enabled':'status-wait'));
      b.title=d.name+' 연결 설정';list.append(b);
    }
  }
  function controls(){
    const body=tiles[2].body;
    for(const [id,label,min,max] of [['glow','밝기',15,105],['density','밀도',8,110],['speed','속도',0,100]]){
      const track=el('label','hud-range'),range=el('input'),out=el('output');
      range.type='range';range.min=min;range.max=max;range.value=options[id];range.setAttribute('aria-label',label);
      function show(){range.style.setProperty('--p',(range.value-min)/(max-min)*100+'%');out.textContent=id==='speed'?(range.value/50).toFixed(1)+'×':range.value}
      range.oninput=()=>{show();ctrl.setting(id,+range.value)};show();track.append(label,range,out);body.append(track);
    }
    const colors=el('div','palettes');
    for(const [name,hue]of [['라벤더',-51],['하늘',-104],['민트',-151],['살구',64],['로즈',0]]){
      const sw=btn('',()=>{ctrl.setting('hue',hue);choose()},'swatch');
      sw.setAttribute('aria-label',name);sw.title=name;sw.dataset.hue=hue;
      sw.style.background=`hsl(${321+hue} 92% 73%)`;colors.append(sw);
    }
    function choose(){for(const b of colors.children)b.setAttribute('aria-pressed',+b.dataset.hue===options.hue)}
    choose();body.append(colors);
  }
  controls();
  function update(index,vault){
    const {list,folders,rank,related,focus,near}=index;
    const jump=note=>()=>ctrl.select(note.path);
    for(const i of[0,1,4,5,6,7])tiles[i].body.replaceChildren();
    const root=tiles[0].body;
    const tree=line(vault.name,list.length.toLocaleString('ko'),ctrl.connect,null,true);
    tree.prepend(icon('folder-open'));root.append(tree);
    for(const [key,files]of folders.slice(0,4)){
      const item=line(key||'최상위',files.length,()=>ctrl.folder(key,files));
      item.prepend(icon('chevron-right'));root.append(item);
    }
    if(!folders.length)root.append(arrowLabel('폴더 연결',ctrl.connect,'folder-input'));
    const max=rank.length?related.get(rank[0].path).length||1:1;
    for(const n of rank.slice(0,5)){
      const val=related.get(n.path).length;
      tiles[1].body.append(line(n.title,val,jump(n),val/max,n===focus));
    }
    for(const n of list.slice(0,5)){
      const b=line(n.title+'.md',units(n.size),jump(n),null,n===focus);
      b.title=n.path;b.prepend(icon('file-text'));tiles[4].body.append(b);
    }
    const preview=tiles[5].body;
    if(focus){
      const b=btn('',()=>ctrl.read(focus.path),'read-preview');
      b.append(el('strong','ell',focus.title),span('내용 읽는 중…','preview-text'),span(`${units(focus.size)} · ${near.length}개 연결   ↗`,'preview-stat'));
      preview.append(b);
    }else for(const i of [1,4,5])tiles[i].body.append(arrowLabel('새 노트 만들기',ctrl.create,'plus'));
    const canvas=tiles[6].body;
    canvas.append(tinyMap(index,ctrl.graph));
    const dl=btn('',ctrl.export,'canvas-download');
    dl.append(span(`${index.canvas.nodes} nodes · ${index.canvas.links} links`,'ell'),icon('download'));dl.disabled=!focus;
    dl.title='Obsidian Canvas 내보내기';dl.setAttribute('aria-label',dl.title);canvas.append(dl);
    const prompt=tiles[7].body;
    prompt.append(arrowLabel('핵심 요약',()=>ctrl.chat(0),'text-quote'),arrowLabel('할 일 추출',()=>ctrl.chat(1),'list-checks'),
      arrowLabel('모델 비교',ctrl.compare,'git-compare-arrows'),arrowLabel('AI에 질문하기',()=>ctrl.chat(),'sparkles'));
  }
  return {update,updateModels,highlight(i){tiles.forEach(({tile},j)=>tile.classList.toggle('on',i===j))},
    snippet(value){const p=tiles[5].body.querySelector('.preview-text');if(p)p.textContent=value||'내용이 비어 있거나 미리볼 수 없는 노트입니다.'}
  };
}
