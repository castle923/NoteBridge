import {$,el,span,btn,choice,row,icon,modal,close,actions,api,notify,field,link,guard,markdown,glyph} from './ui.js';
import {colorMap,setGraph,canvasFile} from './graph.js';
import {startModels,drawMap,settings,pick} from './models.js';
import {createHub} from './hub.js';
import {initChat,focusSource,toggleRef,attached,resetChat,hasContent} from './chat.js';
const main=document.querySelector('main');
let vault,active='',reading=false,graph,loading=0,searchIndex=0,queryTimer,hub;
const folded=new Set();
const noteAt=path=>vault?.list.find(n=>n.path===path);
const lookup=name=>{
  const s=name.toLowerCase().replace(/\.md$/,'');
  const exact=vault.list.find(n=>n.path.toLowerCase()===s+'.md');
  if(exact)return exact.path;
  const match=vault.list.filter(n=>n.title.toLowerCase()===s);
  return match.length===1?match[0].path:null;
};
function panels(){
  main.classList.remove('showLeft','showRight');
}
function openChat(){
  main.classList.remove('wide','hideRight','showLeft');
  if(innerWidth<=760)main.classList.add('showRight');
}
function tree(){
  const files=$('files');files.replaceChildren();
  const map=colorMap(vault.list),groups=new Map();
  const make=(n,nested=false)=>{
    const b=btn('',()=>activate(n.path,true),'file'+(nested?' nested':'')+(n.path===active?' picked':''),'file-text');
    b.append(span(n.title,'ell'));b.title=n.path;b.dataset.note=n.path;
    return b;
  };
  for(const n of vault.list){
    const folder=n.path.includes('/')?n.path.split('/')[0]:'';
    if(!groups.has(folder))groups.set(folder,[]);
    groups.get(folder).push(n);
  }
  function appendGroup(notes,nested){
    const list=notes.slice().sort((a,b)=>a.title.localeCompare(b.title,'ko'));
    let start=0;
    function more(){
      const b=btn('더 보기',()=>{b.remove();more()},'flat','chevron-down');
      for(const n of list.slice(start,start+200))files.append(make(n,nested));
      start+=200;
      if(start<list.length)files.append(b);
    }
    more();
  }
  if(!vault.list.length)files.append(el('div','empty','마크다운 노트가 없습니다. 새 노트를 작성해 보세요.'),btn('새 노트',()=>makeNote(),'box','plus'));
  if(groups.has(''))appendGroup(groups.get(''),false);
  for(const [folder,tint] of map){
    const list=groups.get(folder);if(!list)continue;
    const closed=folded.has(folder);
    const b=btn('',()=>{closed?folded.delete(folder):folded.add(folder);tree()},'folder');
    b.append(icon(closed?'chevron-right':'chevron-down'),icon('folder'),span(folder,'ell fill'),el('small','',list.length));
    b.style.setProperty('--tint',tint);b.setAttribute('aria-expanded',!closed);
    files.append(b);
    if(!closed)appendGroup(list,true);
  }
}
async function search(){
  const id=++searchIndex,query=$('query').value.trim();
  if(!query)return tree();
  $('files').replaceChildren(el('div','empty','노트 검색 중…'));
  const {list}=await api('search',{id:vault.id,query});
  if(searchIndex!==id)return;
  $('files').replaceChildren(...list.map(n=>{
    const b=btn('',()=>{clearSearch();return activate(n.path,true)},'hit');
    b.append(span(n.title,'ell'),el('small','',n.snippet||n.path));return b;
  }));
  if(!list.length)$('files').append(el('div','empty','검색 결과가 없습니다.'));
}
function clearSearch(){
  clearTimeout(queryTimer);searchIndex++;$('query').value='';tree();
}
function details(){
  const n=noteAt(active),box=$('details');
  if(!n){box.replaceChildren(span('보관함에 첫 노트를 추가하세요.','fill'),btn('새 노트',()=>makeNote(),'box','plus'));return}
  const tile=el('div','sheet');tile.append(icon('file-text'));
  const name=el('div','fill ell');name.title=n.path;
  name.append(el('strong','ell',n.title),el('div','meta ell',`연결 ${graph?.near?.length||0}개  ·  ${(n.size/1024).toFixed(1)} KB`));
  const added=attached(n.path);
  const read=btn(reading?'그래프':'노트 열기',()=>activate(n.path,!reading),'box',reading?'network':'book-open');
  const ref=btn(added?'참고 중':'참고 추가',()=>toggleRef(n.path),'box addref',added?'check':'plus');
  ref.title=added?'AI 참고 노트에서 빼기':'AI 참고 노트에 추가하기';
  box.replaceChildren(tile,name,read,ref);
}
async function activate(path,read=reading){
  const seq=++loading;
  const old=active;active=path||'';reading=!!read&&!!active;
  if(reading)hub.exit();
  panels();
  $('mapTab').classList.remove('on');$('aiMap').hidden=true;
  $('readTab').classList.toggle('on',reading);$('graphTab').classList.toggle('on',!reading);
  $('reader').hidden=!reading;$('graphView').hidden=reading;
  $('export').disabled=!active||reading;$('readTab').disabled=!active;
  if(old!==active||!old)focusSource(old,active);
  for(const b of $('files').querySelectorAll('[data-note]'))b.classList.toggle('picked',b.dataset.note===active);
  if(reading){
    $('reader').replaceChildren(el('p','empty','노트를 읽는 중…'));
    api('read',{id:vault.id,path:active}).then(({content,uri})=>{
      if(seq!==loading)return;
      const head=el('div','readerhead');head.append(span(active,'fill'),link('Obsidian에서 열기 ↗',uri));
      $('reader').replaceChildren(head,markdown(content,lookup,activate));$('reader').scrollTop=0;
    }).catch(e=>{if(seq===loading)$('reader').replaceChildren(el('p','error',e.message))});
  }
  const data=await api('graph',{id:vault.id,path:active});
  if(seq!==loading)return;
  graph=data;details();
  const canvas=setGraph(vault.list,graph,guard(activate),()=>makeNote());
  hub.render(vault,graph,canvas);
}
async function change(v,path){
  resetChat(true);panels();active='';vault=v;folded.clear();
  $('vaultName').textContent=v.name;$('vault').title=v.root;
  $('demo').hidden=!v.sample;clearSearch();
  const direct=noteAt(path);
  const target=direct?.path||noteAt(v.focus)?.path||v.list[0]?.path;
  await activate(target,!!direct);
  if(path&&!direct)notify('요청한 노트를 찾지 못했습니다. 폴더를 확인하세요.');
}
async function reload(newPath){
  const result=await api('list',{id:vault.id});
  vault.list=result.list;
  clearSearch();
  await activate(newPath||noteAt(active)?.path||vault.list[0]?.path,newPath?true:reading);
}
function makeNote(title='',contents='',answer=false){
  const name=field('노트 제목',title),text=field('내용을 입력하거나 붙여 넣으세요. [[다른 노트]]로 연결할 수 있습니다.',contents,'area');
  const info=el('p','',vault.name+'의 NoteBridge 폴더에 새 파일로 저장합니다. 같은 이름이 있으면 번호가 붙습니다.'+(answer?' 저장 전에 답변의 링크와 내용을 확인하세요.':''));
  modal(answer?'답변을 노트로 저장':'새 노트 작성',name,text,info);
  const submit=btn('새 노트 저장',async()=>{
    if(!name.value.trim()||!text.value.trim())return notify('제목과 내용을 입력하세요.');
    submit.disabled=true;
    try{
      const {path}=await api('save',{id:vault.id,title:name.value.trim(),content:text.value});
      close();await reload(path);notify('새 노트를 저장했습니다. '+path);
    }finally{submit.disabled=false}
  },'primary','save');
  actions(btn('취소',close),submit);name.focus();
}

async function connect(root='',requested='',fromImport=false){
  const locations=await api('locations');
  if(fromImport)root=locations.imported||'';
  const input=field('예: C:\\Users\\이름\\Documents\\My Vault',root);
  const pickFolder=btn('찾아보기',async()=>{
    pickFolder.disabled=true;
    try{const result=await api('browse');if(result.root)input.value=result.root}finally{pickFolder.disabled=false}
  },'box','folder-open');
  const explanation=el('p','','마크다운(.md) 파일이 있는 폴더를 선택하세요. 앱에서 동기화를 사용 중이면 이 PC에 내려받은 폴더를 연결하세요.');
  const extra=el('details');extra.append(el('summary','','Obsidian 계정으로 가져오기'));
  const how=el('p');
  how.append('이 PC에서 데스크톱 Sync를 사용한다면 ',link('Obsidian 열기','obsidian://choose-vault'),'에서 로그인하고 동기화한 뒤 위에서 폴더를 선택하세요. ',link('공식 앱 설치 ↗','https://obsidian.md/download'));
  const help=el('p','','데스크톱 Sync를 사용하지 않고 유료 구독이 있다면 공식 Headless 도구로 한 번 내려받을 수 있습니다. 먼저 원본을 백업하세요. 별도 계정 창에서 로그인하며 원격에 업로드하지 않습니다.');
  extra.append(how,help,btn('공식 로그인 창 열기',async e=>{
    const self=e.currentTarget;self.disabled=true;
    try{await api('sync');extra.append(el('p','','열린 창에서 로그인하세요. 가져오기가 끝나면 새 탭에서 폴더를 확인할 수 있습니다.'))}finally{setTimeout(()=>self.disabled=false,3000)}
  },'box','cloud-download'));
  if(!locations.folders.length&&!root)extra.open=true;
  const rows=[explanation,row(input,pickFolder)];
  if(requested)rows.push(el('p','','열 노트 · '+requested));
  if(hasContent())rows.push(el('p','error','보관함을 바꾸면 현재 대화와 작성 중인 질문이 지워집니다.'));
  const options=[...new Set([locations.imported,...locations.folders,locations.last])].filter(p=>p&&p!==locations.sample);
  if(options.length){
    rows.push(el('h3','','발견한 보관함'));
    for(const p of options)rows.push(choice(p.split(/[\\/]/).at(-1),p,'folder',()=>{input.value=p;input.focus()}));
  }
  rows.push(extra);
  modal(fromImport?'가져온 보관함 확인':'보관함 연결',...rows);
  async function apply(sample){
    const path=input.value.trim().replace(/^"(.*)"$/,'$1');
    if(!sample&&!path)return notify('보관함 폴더를 지정하세요.');
    folderBtn.disabled=demoBtn.disabled=true;
    try{
      const v=await api('connect',{root:path,sample});
      close();await change(v,!sample&&root===path?requested:'');
    }finally{folderBtn.disabled=demoBtn.disabled=false}
  }
  const demoBtn=btn('예시 열기',()=>apply(true),'flat');
  const folderBtn=btn('폴더 연결',()=>apply(false),'primary','folder-input');
  actions(demoBtn,span('','fill'),btn('취소',close),folderBtn);
  input.onkeydown=e=>{if(e.key==='Enter')folderBtn.click()};
}
async function fragment(){
  const hash=location.hash.slice(1);
  if(!hash)return;
  history.replaceState(null,'',location.pathname);
  if(hash==='import')return connect('','',true);
  if(!hash.startsWith('obsidian?'))return;
  const p=new URLSearchParams(hash.slice(9));
  const root=p.get('root')||'';
  if(!/^[a-z]:[\\/]/i.test(root))return notify('이 PC의 보관함 경로를 확인하세요.');
  return connect(root,p.get('path')||'');
}
function bind(){
  initChat({doc:()=>vault,activate:guard(activate),lookup,makeNote,onRefs:details,related:()=>graph?.near||[]});
  function workspace(){
    hub.exit();panels();
    if(main.classList.contains('wide'))$('expand').click();
  }
  function searchNotes(){
    workspace();main.classList.remove('hideLeft','showRight');
    if(innerWidth<=1020)main.classList.add('showLeft');
    $('query').focus();$('query').select();
  }
  function chat(task){
    workspace();openChat();
    if(Number.isInteger(task)){
      if(active&&!attached(active))toggleRef(active);
      document.querySelectorAll('[data-task]')[task].click();
    }
    $('question').focus();
  }
  hub=createHub({
    workspace,chat,settings,search:searchNotes,
    compare:()=>{chat();pick(true)},
    map:()=>{workspace();$('mapTab').click()},
    graph:()=>{workspace();$('graphTab').click()},
    focus:guard(path=>activate(path,false)),read:guard(path=>{workspace();return activate(path,true)}),
    connect:guard(()=>connect()),create:()=>makeNote(),
    refresh:guard(async()=>{await reload();notify('보관함을 새로 읽었습니다.')}),
    export:()=>{canvasFile();notify('내려받은 .canvas 파일을 보관함에 넣어 열 수 있습니다.')}
  });
  $('runtime').onclick=()=>{
    modal('로컬 서버',el('h3','',vault.name),el('p','',vault.root),
      el('p','','이 PC에서만 열리는 서버입니다. 종료하면 모든 탭의 연결이 끊기고 세션용 키가 지워집니다. 대화와 입력은 필요한 경우 먼저 노트에 저장하세요.'));
    actions(btn('닫기',close),btn('서버 종료',async()=>{
      await api('stop',{confirm:true});
      close();
      const done=el('div','finished');done.append(icon('shield-check'),el('h2','','NoteBridge를 종료했습니다.'),el('p','','다시 사용하려면 Start.cmd를 실행하세요.'));
      document.body.replaceChildren(done);
    },'box','square'));
  };
  $('new').onclick=()=>makeNote();
  $('mapTab').onclick=()=>{
    panels();
    $('graphTab').classList.remove('on');$('readTab').classList.remove('on');$('mapTab').classList.add('on');
    $('graphView').hidden=$('reader').hidden=true;$('export').disabled=true;
    $('aiMap').hidden=false;drawMap();
  };
  $('vault').onclick=$('connect').onclick=guard(()=>connect());
  $('refresh').onclick=guard(async()=>{await reload();notify('노트 목록을 새로 고쳤습니다.')});
  $('query').oninput=()=>{clearTimeout(queryTimer);queryTimer=setTimeout(guard(search),180)};
  $('readTab').onclick=guard(()=>activate(active,true));$('graphTab').onclick=guard(()=>activate(active,false));
  $('export').onclick=()=>{canvasFile();notify('내려받은 .canvas 파일을 보관함에 넣어 열 수 있습니다.')};
  $('left').onclick=()=>main.classList.toggle('hideLeft');$('right').onclick=()=>main.classList.toggle('hideRight');
  $('expand').onclick=()=>{const wide=main.classList.toggle('wide');glyph($('expand'),wide?'minimize-2':'maximize',wide?'원래 크기로':'그래프 크게 보기')};
  $('mobileLeft').onclick=()=>{main.classList.remove('showRight');main.classList.toggle('showLeft')};
  $('mobileRight').onclick=openChat;$('shade').onclick=$('closeChat').onclick=panels;
  window.onhashchange=guard(fragment);
  document.addEventListener('keydown',e=>{
    if($('dialog').open)return;
    if(e.key==='Escape'){panels();if(main.classList.contains('wide'))$('expand').click()}
    if(e.key.toLowerCase()==='k'&&(e.ctrlKey||e.metaKey)){
      e.preventDefault();searchNotes();
    }
  });
}
guard(async()=>{
  const data=await api('state');
  bind();startModels(data.providers);await change(data.data);
  if(data.warning)notify(data.warning);
  await fragment();
})();
