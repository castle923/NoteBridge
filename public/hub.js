import {$,el,span,btn,choice,icon,modal,actions,close,guard,api,glyph} from './ui.js';
import {arrange} from './orbits.js';
import {lightField} from './weave.js';
import {cap,digest,two,units,indexVault,visibleCards} from './lens.js';
import {makeDials,pages} from './instruments.js';
import {currentModels,services,providerSettings,pick} from './models.js';

const storageKey='nb-display-v2';
const prefersStill=matchMedia('(prefers-reduced-motion: reduce)');
function defaults(){
  let prev={};
  try{prev=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
  return {density:cap(+prev.density||70,8,110),hue:[-51,-104,-151,64,0].includes(prev.hue)?prev.hue:0,
    glow:cap(+prev.glow||72,15,105),speed:cap(Number.isFinite(prev.speed)?prev.speed:50,0,100),
    playing:!prefersStill.matches&&prev.playing!==false};
}
function place(el,box){
  Object.assign(el.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
}
function chips(shape,w,h,tags,container){
  // Treat these as labels, outside the document cards and the callout.
  const {cx,cy,r,cards,detail}=shape;
  const occupied=[...cards,detail];
  let seed=987,random=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  const count=Math.min(30,Math.floor(w*h/20800));
  const words=[...new Set(tags)];
  for(let i=0;i<Math.min(words.length,count);i++){
    const text=words[i];const width=12+[...text].reduce((n,c)=>n+(c.codePointAt(0)>255?8.7:5.5),0);
    for(let j=0;j<55;j++){
      const a=random()*Math.PI*2,dist=(1.12+random()*2.72)*r;
      const p={x:cx+Math.cos(a)*dist*Math.max(1,w/h*.86),y:cy+Math.sin(a)*dist,w:width,h:15};
      if(p.x<p.w/2+15||p.x>w-p.w/2-15||p.y<16||p.y>h-16)continue;
      if(Math.hypot(Math.max(0,Math.abs(p.x-cx)-width/2),Math.max(0,Math.abs(p.y-cy)-8))<r+4)continue;
      if(occupied.some(b=>Math.abs(b.x-p.x)<(b.w+p.w)*.5+6&&Math.abs(b.y-p.y)<(b.h+p.h)*.5+9))continue;
      occupied.push(p);const node=span(text,'web-label');node.style.left=p.x+'px';node.style.top=p.y+'px';
      container.append(node);break;
    }
  }
}

export function createHub(hooks){
  const root=$('hub'),stage=$('universe'),options=defaults(),cardsLayer=$('fileCloud');
  const field=lightField($('fabric'),$('pulses'),$('prism'));
  const controller={...hooks,select,folder,setting,page,provider:providerSettings};
  const dials=makeDials($('dials'),controller,options);
  let index,vault,shot,cycle=0,mark=performance.now(),auto=!prefersStill.matches,timer=null,arr;
  let frame=0,revision=0,loading=null,summaries=new Map();
  let dock='left';
  let edgeTime=0;
  const inView=()=>document.body.classList.contains('inHub');
  const paused=()=>!inView()||document.hidden||$('dialog').open||!options.playing;
  const palette=()=>root.style.setProperty('--pink',`hsl(${321+options.hue} 100% 73%)`);
  function persist(){try{localStorage.setItem(storageKey,JSON.stringify(options))}catch{}}
  function setting(key,num){
    options[key]=num;persist();palette();
    if(key==='speed')field.animate(options);
    else{cancelAnimationFrame(frame);frame=requestAnimationFrame(repaint)}
  }
  function motion(){
    const label=options.playing?'모션 일시정지':'모션 재생';
    glyph($('motion'),options.playing?'pause':'play',label);
    document.documentElement.dataset.paused=String(!options.playing);
    document.dispatchEvent(new Event('hud-motion'));
    field.animate(options);persist();
  }
  function updateModels(){
    const models=currentModels(),ready=services();
    const m=models[0];
    $('hubModel').textContent=m?m.model+(models.length>1?' +'+(models.length-1):''):'모델 설정';
    $('hubModel').title=m?models.map(n=>n.name+' · '+n.model).join('\n'):'AI 연결 설정';
    $('hubModel').classList.toggle('live',!!m);
    dials.updateModels(ready);
    if(index&&cycle===3)describe();
  }
  function folder(key,notes){
    modal(key||'최상위 노트',...notes.slice(0,60).map(n=>choice(n.title,n.path,'file-text',()=>{close();select(n.path)},n.path===index.focus?.path)));
    actions(btn('노트 탐색기',()=>{close();hooks.search()},'flat','search'),span('','fill'),btn('닫기',close));
  }
  function select(path){
    if(!path)return hooks.create();
    if(index.focus?.path===path)return hooks.read(path);
    page(5,true);
    hooks.focus(path);
  }
  function descriptor(i){
    const {focus:f,list,links,near,partial,folders,rank,total,related}=index;
    const name=f?.title,models=currentModels();
    const size=units(total),subtitle=partial?'색인된 연결':'연결';
    return [
      [vault.name,`노트 ${list.length}개 · ${subtitle} ${links.length}개 · ${size}`,'보관함 연결',hooks.connect],
      [rank[0]?.title||'연결된 노트 없음',rank.length?`가장 많이 연결된 노트 · ${related.get(rank[0].path).length}개 링크`:'[[노트명]]으로 노트를 연결하세요.','그래프 보기',hooks.graph],
      ['그래프 시각 설정','밝기, 선의 밀도와 움직임을 조절하세요.','화면 설정',()=>$('dials').querySelector('input').focus()],
      [models[0]?.model||'AI 서비스 연결',models.length?`선택한 모델 ${models.length}개 · ${models.some(m=>m.env)?'외부 전송 전 확인':'로컬 실행'}`:'로컬 모델이나 API 키를 설정하세요.','AI 연결 보기',hooks.map],
      [list[0]?.title||'새 노트',list.length?`최근 수정 · ${units(list[0].size)} · ${list[0].path}`:'마크다운 노트를 추가하세요.','노트 찾기',hooks.search],
      [name||'첫 노트 만들기',f?(summaries.get(f.path)?.sample||`연결 ${near.length}개 · ${units(f.size)}`):'내용을 붙여 넣고 새 노트로 저장하세요.',f?'노트 열기':'새 노트',()=>f?hooks.read(f.path):hooks.create()],
      ['Obsidian Canvas',`노트 ${index.canvas.nodes}개 · 연결 ${index.canvas.links}개. 보관함에서 열 수 있는 지도로 저장합니다.`,f?'Canvas 저장':'새 노트',f?hooks.export:hooks.create],
      ['AI 어시스턴트',f?'선택한 노트를 참고해 요약하거나 여러 모델의 답변을 비교하세요.':'내용을 붙여 넣고 질문하세요.','대화 열기',()=>hooks.chat()]
    ][i];
  }
  function describe(){
    const [name,caption,action,run]=descriptor(cycle);
    $('messageStep').textContent=two(cycle+1)+'  /  '+pages[cycle][0];
    $('messageTitle').textContent=name;$('messageText').textContent=caption;
    $('messageBody').title=name+'\n'+caption+'\n'+action;
    $('messageBody').setAttribute('aria-label',action);$('messageBody').onclick=guard(run);
    $('messageAction').textContent=action+' ↗';
    $('stepCount').textContent=two(cycle+1)+' / 08';
    dials.highlight(cycle);
    for(const el of cardsLayer.querySelectorAll('.dossier')){
      const n=el.dataset.path;
      const highlighted=cycle===0?el.dataset.folder!=null:cycle===1?index.rank.slice(0,3).some(p=>p.path===n):
        cycle===4?index.list.slice(0,3).some(p=>p.path===n):cycle===6?index.near.slice(0,3).some(p=>p.path===n):false;
      el.classList.toggle('illuminated',highlighted);
    }
    for(const [i,seg]of [...$('ticks').children].entries())seg.classList.toggle('on',cycle===i);
  }
  function playTour(){
    glyph($('sequence'),auto?'pause':'play',auto?'자동 둘러보기 정지':'자동 둘러보기 재생');
    $('hub').classList.toggle('touring',auto);
  }
  function page(n,manual=false){
    if(!index)return;
    cycle=(n+8)%8;
    if(manual)auto=false;
    playTour();mark=performance.now();edgeTime=0;
    const nextDock=['left','lower-left','right','upper-left','upper-right','left','lower-right','right'][cycle];
    if(!manual&&options.playing&&dock!==nextDock&&arr?.w>=690&&!prefersStill.matches){
      dock=nextDock;layout(true);
    }else describe();
    if(!prefersStill.matches)$('messageBody').animate([{opacity:.48,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:280});
  }
  function watch(){
    const now=performance.now();
    if(!paused()&&auto&&index&&!$('callout').matches(':hover')&&!$('dials').matches(':hover')&&!cardsLayer.querySelector('.dossier:hover')&&!root.querySelector(':focus-visible')){
      edgeTime+=Math.min(300,now-mark);
      if(edgeTime>=6700)page(cycle+1);
    }
    mark=now;
    root.style.setProperty('--elapsed',auto?Math.min(1,edgeTime/6700):1);
  }

  function renderBars(body,n){
    body.replaceChildren();
    const lines=summaries.get(n.path)?.lines||[];
    const connected=index.related.get(n.path);
    const rows=lines.length>2?lines:[...lines,...connected.map(a=>a.title.length),n.title.length,connected.length];
    const max=Math.max(1,...rows);
    for(const len of rows.slice(0,6)){
      const segment=el('b');
      segment.style.width=(17+len/max*82)+'%';body.append(segment);
    }
  }
  function populate(body,item,mode){
    const n=item.note;
    if(mode==='folder'){
      body.className='doc-folders';
      const stack=el('div');stack.append(icon('folder'),span(item.files.length+' md'));
      body.append(stack);
      for(const a of item.files.slice(0,3))body.append(span(a.title,'ell'));return;
    }
    const adjacent=index.related.get(n.path);
    if(mode==='links'&&adjacent.length){
      body.className='doc-links';
      for(const f of adjacent.slice(0,5))body.append(span('[['+f.title+']]','ell'));
    }else if(mode==='chart'){body.className='doc-bars';renderBars(body,n)}
    else if(mode==='links'||mode==='text'){
      body.className='doc-text';
      body.textContent=summaries.get(n.path)?.sample||n.title+' · '+units(n.size);
    }else{
      body.className='doc-icon';
      body.append(icon(mode==='ai'?'brain-circuit':adjacent.length>3?'network':'file-text'));
    }
  }
  function card(n,i){
    const active=n.path&&n.path===index.focus?.path;
    const b=btn('',()=>n.kind==='folder'?folder(n.key,n.files):select(n.path),'dossier'+(active?' selected':''));
    const shape=el('div','doc-glass'),tab=el('div','doc-tab ell',n.kind==='folder'?n.key+'/':n.note.title+'.md');
    b.title=n.path||n.key+'/';b.setAttribute('aria-label',b.title+(n.kind==='folder'?' 폴더 열기':active?' 노트 열기':' 선택'));
    if(n.kind==='folder')b.dataset.folder=n.key;else b.dataset.path=n.path;
    const body=el('div');
    const mode=n.kind==='folder'?'folder':n.w<70?['icon','chart','icon','links'][i%4]:active?'links':['links','text','chart','ai','links','icon','chart','text','links','text','chart'][i%11];
    populate(body,n,mode);
    shape.append(body);
    if(n.kind!=='folder'){
      const meta=el('div','doc-meta');
      meta.append(span('MD'),span('','fill'),icon('share-2'),span(index.related.get(n.path).length));
      shape.append(meta);
    }
    b.append(tab,shape,span('','pin-top'),span('','pin-side'),span('','pin-bottom'));
    place(b,n);b.style.setProperty('--size',n.w+'px');
    b.onmouseenter=()=>field.hot(i);b.onmouseleave=()=>field.hot(-1);
    if(n.note)n.update=()=>{body.replaceChildren();populate(body,n,mode)};
    return b;
  }
  function repaint(){
    if(arr&&index&&inView()){
      field.compose(arr.w,arr.h,arr,{...options,links:index.links,focus:index.focus?.path});
    }
  }
  function layout(transition=false){
    if(!index||!inView())return;
    const w=stage.clientWidth,h=stage.clientHeight;
    if(w<150||h<120)return;
    const items=visibleCards(index,w<500?11:24);
    const shape=arrange(w,h,items.length,dock);
    const previous=arr?.cards||[];
    if(shape.cards.length<items.length)items.splice(0,items.length,...visibleCards(index,shape.cards.length));
    arr={...shape,w,h,cards:shape.cards.slice(0,items.length).map((n,i)=>({...n,...items[i]}))};
    const {cx,cy,r,cards,detail}=arr;
    const core=$('hubCore');
    place(core,{x:cx,y:cy,w:r*2,h:r*2});core.style.setProperty('--radius',r+'px');
    core.title=index.focus?index.focus.title+' 열기':'노트 만들기';
    core.setAttribute('aria-label',core.title);
    $('coreLabel').textContent=index.focus?.title||'새 노트';
    $('coreCaption').textContent='OBSIDIAN VAULT';
    place($('callout'),detail);$('callout').style.setProperty('--callH',detail.h+'px');
    const labels=['[[links]]','.md','#tags','vault','graph','canvas','JSON','AI','notes','↗'];
    $('coreTags').replaceChildren(...labels.slice(0,r<90?4:8).map((tag,i)=>{
      const t=span(tag,'orbit-label');
      const a=[-1.57,-.58,.32,2.7,3.9,-.07,-2.95,.85][i];
      t.style.left=(50+39*Math.cos(a))+'%';t.style.top=(50+39*Math.sin(a))+'%';return t;
    }));
    cardsLayer.replaceChildren(...cards.map(card));
    if(transition){
      const newCards=cardsLayer.querySelectorAll('.dossier');
      cards.forEach((n,i)=>{
        const prev=previous.find(p=>p.kind===n.kind&&(n.note?n.path===p.path:n.key===p.key));
        if(!prev||Math.abs(prev.x-n.x)+Math.abs(prev.y-n.y)<2)return;
        newCards[i].animate([{translate:(prev.x-n.x)+'px '+(prev.y-n.y)+'px',opacity:.25},{translate:'0 0',opacity:1}],{duration:410,easing:'cubic-bezier(.2,.8,.2,1)'});
      });
      $('callout').animate([{opacity:0,clipPath:'inset(0 100% 0 0)'},{opacity:1,clipPath:'inset(0 0 0 0)'}],{duration:360,easing:'ease-out'});
    }
    const tabs=[...cardsLayer.querySelectorAll('.doc-tab')];
    const compact=tabs.filter(t=>t.scrollWidth>t.clientWidth);
    for(const tab of compact)tab.textContent=tab.textContent.replace(/\.md$/,'');
    const tiny=compact.filter(t=>t.scrollWidth>t.clientWidth);
    for(const tab of tiny)tab.style.fontSize='.91em';
    const terms=[...index.folders.map(([k])=>k?'#'+k:'vault'),...index.rank.map(n=>'[['+n.title.slice(0,8)+']]'),
      'markdown','backlinks','obsidian://','UTF-8','LLM','local','JSON Canvas','/#','[[]]','*.md','graph'];
    chips(arr,w,h,terms,cardsLayer);
    describe();repaint();
    fill(revision);
  }
  async function fill(serial){
    if(!inView()||!arr||!vault)return;
    const all=new Set([index.focus,...arr.cards.map(n=>n.note)]);
    const todo=[...all].filter(n=>n&&!summaries.has(n.path)&&n.size<256*1024);
    if(!todo.length){dials.snippet(summaries.get(index.focus?.path)?.sample);return}
    for(let i=0;i<todo.length;i+=4){
      if(serial!==revision||!inView())return;
      await Promise.all(todo.slice(i,i+4).map(async n=>{
        let result;
        try{
          const response=await api('read',{id:vault.id,path:n.path},loading.signal);
          result=digest(response.content);
        }catch{result={sample:'',lines:[]}}
        if(serial!==revision)return;
        summaries.set(n.path,result);arr.cards.find(v=>v.path===n.path)?.update?.();
        if(n===index.focus){dials.snippet(result.sample);if(cycle===5)describe()}
      }));
    }
    if(serial===revision)dials.snippet(summaries.get(index.focus?.path)?.sample);
  }
  function render(v,g,canvas){
    if(!v||!g)return;
    if(v.id!==vault?.id){cycle=0;dock='left';mark=performance.now();edgeTime=0}
    loading?.abort();loading=new AbortController();revision++;
    if(vault?.id!==v.id||shot!==v.list)summaries.clear();
    vault=v;shot=v.list;index=indexVault(v,g);index.canvas=canvas;
    $('heroVault').textContent=v.name;
    $('heroVault').title=v.name;
    $('sampleBadge').hidden=!v.sample;
    $('countNotes').textContent=index.list.length.toLocaleString('ko');
    $('countEdges').textContent=(index.partial?'≈ ':'')+index.links.length.toLocaleString('ko');
    $('countEdges').title=index.partial?'일부 노트의 연결만 색인되었습니다.':'위키 링크 수';
    dials.update(index,vault);updateModels();layout();
  }
  function enter(){
    document.body.classList.add('inHub');layout();mark=performance.now();
  }
  function exit(){
    document.body.classList.remove('inHub');
  }
  $('toHub').onclick=enter;
  $('hubWork').onclick=hooks.workspace;$('hubConnect').onclick=hooks.connect;
  $('hubFind').onclick=hooks.search;$('hubSettings').onclick=hooks.settings;
  $('hubModelBtn').onclick=()=>pick(false);
  $('hubName').onclick=hooks.connect;
  $('hubCore').onclick=guard(()=>index.focus?hooks.read(index.focus.path):hooks.create());
  $('hubAsk').onclick=()=>hooks.chat();
  $('hubNotes').onclick=hooks.search;$('hubLinks').onclick=hooks.graph;
  $('hubRefresh').onclick=hooks.refresh;
  $('hubExpand').onclick=()=>{
    const wide=root.classList.toggle('focused');
    glyph($('hubExpand'),wide?'minimize-2':'maximize',wide?'패널 펼치기':'그래프 크게 보기');
  };
  $('motion').onclick=()=>{options.playing=!options.playing;motion();$('motion').blur()};
  $('previous').onclick=()=>page(cycle+7,true);$('next').onclick=()=>page(cycle+1,true);
  $('sequence').onclick=()=>{auto=!auto;if(auto){edgeTime=0;options.playing=true;motion()}playTour();$('sequence').blur()};
  for(const [i,[en,ko]] of pages.entries()){
    const seg=btn('',()=>page(i,true),'tick');seg.title=two(i+1)+' '+ko;seg.setAttribute('aria-label',seg.title);
    $('ticks').append(seg);
  }
  palette();motion();playTour();
  document.addEventListener('nb-models',updateModels);
  document.addEventListener('keydown',e=>{
    if(!inView()||$('dialog').open||e.target.matches('input,textarea'))return;
    if(e.key==='ArrowLeft')page(cycle+7,true);
    if(e.key==='ArrowRight')page(cycle+1,true);
    if(e.key==='Escape'&&root.classList.contains('focused'))$('hubExpand').click();
  });
  const observer=new ResizeObserver(()=>{if(stage.clientWidth!==arr?.w||stage.clientHeight!==arr?.h){clearTimeout(timer);timer=setTimeout(layout,32)}});
  observer.observe(stage);
  setInterval(watch,100);
  return {render,enter,exit,active:inView};
}
