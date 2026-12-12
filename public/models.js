import {renderMap} from './modelmap.js';
import {$,el,span,btn,choice,row,icon,logo,modal,close,actions,api,notify,field,link,guard} from './ui.js';
let defs=[],selected=[],local=new Map();
const pref=id=>localStorage.getItem('nb-model-'+id);
const same=(a,b)=>a.id===b.id&&a.model===b.model;
const available=()=>defs.flatMap(d=>d.env?(d.auth?[{...d,model:pref(d.id)||d.model}]:[]):(local.get(d.id)||[]).map(model=>({...d,model})));
export const currentModels=()=>selected.slice();
const configured={session:'이번 실행만',env:'환경 변수',saved:'Windows에 저장됨'};
const sites={openai:'https://platform.openai.com/api-keys',anthropic:'https://platform.claude.com/settings/keys',gemini:'https://aistudio.google.com/apikey'};

function render(){
  const all=available();
  selected=selected.filter(m=>all.some(n=>same(n,m)));
  if(!selected.length&&all.length)selected=[all[0]];
  const m=selected[0];
  const container=$('providers');container.replaceChildren();
  for(const d of defs){
    if(d.id==='lmstudio'&&!local.get(d.id)?.length)continue;
    const b=btn('',()=>details(d),'flat');
    const count=local.get(d.id)?.length;
    const ready=d.env?d.auth:count;
    const state=d.env?(d.auth?'키 설정됨':'키 입력'):(count?'연결됨':local.has(d.id)?'연결 설정':'확인 중');
    b.append(logo(d.id),d.name,span('','fill'),el('small',ready?'connected':'',state),span('','dot'+(ready?' good':'')));
    container.append(b);
  }
  if(m){
    $('model').replaceChildren(logo(m.id),span(m.model+(selected.length>1?' 외 '+(selected.length-1)+'개':''),'ell fill'),icon('chevron-down'));
    $('model').title=selected.map(n=>n.name+' · '+n.model).join('\n');
  }else $('model').replaceChildren(icon('cpu'),span('모델 연결','fill ell'),icon('chevron-down'));
  $('compare').classList.toggle('on',selected.length>1);
  const external=selected.filter(m=>m.env);
  $('privacy').replaceChildren(icon(external.length?'cloud':'shield-check'),external.length?'외부 전송 전 내용을 확인합니다':m?'이 PC의 로컬 모델로 처리합니다':'AI 연결 설정에서 모델을 선택하세요');
  if(!$('aiMap').hidden)drawMap();
  document.dispatchEvent(new Event('nb-models'));
}

async function refresh(d){
  local.delete(d.id);render();
  try{local.set(d.id,(await api('models',{provider:d.id})).models)}
  catch{local.set(d.id,[])}
  render();
}
export function pick(compare=false){
  const pool=available();
  if(!pool.length)return settings();
  const chosen=selected.slice();
  function update(){
    modal(compare?'모델 비교':'모델 선택',el('p','',compare?'같은 질문을 보낼 모델을 2~3개 선택하세요. 로컬 모델은 메모리를 고려해 차례로 실행합니다.':'사용할 모델을 선택하세요. 설정에서 서비스와 모델 이름을 바꿀 수 있습니다.'),
    ...pool.map(m=>choice(m.model,m.name+' · '+(m.env?'클라우드':'로컬'),logo(m.id),()=>{
      if(!compare){selected=[m];render();close();return}
      const index=chosen.findIndex(n=>same(n,m));
      if(index>=0)chosen.splice(index,1);
      else if(chosen.length<3)chosen.push(m);
      else return notify('모델은 3개까지 선택할 수 있습니다.');
      update();
    },chosen.some(n=>same(n,m)))));
    const buttons=[btn('연결 설정',settings,'flat','settings'),span('','fill')];
    if(compare)buttons.push(btn('단일 모델',()=>{selected=chosen.slice(0,1);render();close()},'box'),btn('비교 적용',()=>{
      if(chosen.length<2)return notify('두 모델 이상 선택하세요.');selected=chosen;render();close();
    },'primary'));
    actions(...buttons);
  }
  update();
}
export function settings(){
  modal('AI 연결 설정',el('p','','이 PC에 설치한 모델을 찾거나 클라우드 서비스의 API 키를 등록하세요. Obsidian 비밀번호는 입력하지 마세요.'),
    ...defs.map(d=>choice(d.name,d.env?(configured[d.auth]||'API 키 필요')+' · '+(pref(d.id)||d.model):(local.get(d.id)?.length||0)+'개 모델 · 127.0.0.1:'+(d.id==='ollama'?'11434':'1234'),logo(d.id),()=>details(d))));
  actions(btn('닫기',close));
}
function details(d){
  if(!d.env){
    const pool=available().filter(m=>m.id===d.id);
    modal(d.name+' 연결',el('p','',pool.length?'사용할 로컬 대화 모델을 선택하세요.':d.id==='ollama'?'Ollama를 실행하고 대화 모델을 설치한 뒤 다시 찾아보세요.':'LM Studio의 로컬 서버를 1234 포트에서 시작하고 모델을 불러오세요.'),
      ...pool.map(m=>choice(m.model,'이 PC에서 실행',logo(d.id),()=>{selected=[m];render();close()},selected.some(n=>same(m,n)))));
    actions(btn('모든 서비스',settings,'flat'),span('','fill'),btn('다시 찾기',async e=>{
      const target=e.currentTarget;target.disabled=true;await refresh(d);if(target.isConnected)details(d);
    },'box','refresh-cw'));return;
  }
  const model=field('모델 ID',pref(d.id)||d.model);
  const key=field(d.auth?'새 키를 입력하면 기존 키가 바뀝니다':'API 키','','password');
  key.autocomplete='new-password';
  const remember=el('input');remember.type='checkbox';remember.checked=d.auth==='saved';
  const label=el('label','row');label.append(remember,'Windows 사용자 계정으로 암호화해 저장');
  const help=el('p');help.append('클라우드 이용 요금이 발생할 수 있습니다. ',link(d.name+' API 키 관리 ↗',sites[d.id]));
  modal(d.name+' 설정',help,el('h3','','모델 ID'),model,el('h3','','API 키'+(d.auth?' · '+configured[d.auth]:'')),key,label,el('p','','저장 옵션을 끄고 새 키를 입력하면 서버를 닫을 때까지 사용합니다. 전송 시 질문과 자료를 확인할 수 있습니다.'));
  const save=btn('저장 후 선택',async()=>{
    const id=model.value.trim();
    if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/.test(id))return notify('올바른 모델 ID를 입력하세요.');
    if(!key.value.trim()&&!d.auth)return notify('API 키를 입력하세요.');
    save.disabled=true;
    try{
      if(key.value.trim())defs=(await api('key',{provider:d.id,key:key.value.trim(),remember:remember.checked})).providers;
      localStorage.setItem('nb-model-'+d.id,id);
      selected=[available().find(m=>m.id===d.id)];render();close();notify('모델을 선택했습니다. 첫 질문 때 API 인증을 확인합니다.');
    }finally{save.disabled=false}
  },'primary');
  const buttons=[btn('모든 서비스',settings,'flat'),span('','fill')];
  if(['session','saved'].includes(d.auth))buttons.push(btn('키 삭제',async()=>{
    defs=(await api('key',{provider:d.id,key:''})).providers;render();settings();
  }));
  actions(...buttons,save);
}
export function startModels(providers){
  defs=providers;render();
  $('settings').onclick=$('manage').onclick=settings;
  $('model').onclick=()=>pick(false);$('compare').onclick=()=>pick(true);
  for(const d of defs.filter(n=>!n.env))refresh(d);
}


export function services(){
  return defs.map(d=>{
    const selectedHere=selected.filter(m=>m.id===d.id);
    const count=local.get(d.id)?.length;
    const status=selectedHere.length?('선택 '+selectedHere.length):d.env?(d.auth?'키 설정됨':'키 필요'):count?(count+'개 모델'):local.has(d.id)?'대기':'확인 중';
    return {id:d.id,name:d.name,status,ready:!!(d.auth||count),selected:!!selectedHere.length};
  });
}
export function providerSettings(id){const d=defs.find(p=>p.id===id);if(d)details(d)}
export function drawMap(){
  renderMap({host:$('aiMap'),defs,selected,local,pick,details,vaultName:$('vaultName').textContent});
}

