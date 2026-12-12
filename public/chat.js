import {$,el,span,btn,choice,row,icon,logo,modal,close,actions,api,notify,field,guard,markdown,glyph} from './ui.js';
import {currentModels,settings} from './models.js';

let doc,activate,lookup,makeNote,onRefs,controller,related;
let refs=[],history=[];
const input=$('question'),chat=$('conversation');
const scroll=()=>chat.scrollTop=chat.scrollHeight;
export const hasContent=()=>$('messages').childElementCount>0||!!input.value.trim();
export const attached=path=>refs.includes(path);
export function focusSource(previous,path){
  if(!path){refs=[];showRefs();return}
  if(refs.length===1&&refs[0]===previous)refs=[path];
  if(!previous&&refs.length===0)refs=[path];
  showRefs();
}
function showRefs(){
  const box=$('sources');box.replaceChildren();
  if(refs.length)box.append(span('참고'));
  for(const path of refs){
    const b=btn('',()=>toggleRef(path),'flat');
    b.title=path+' · 참고에서 빼기';
    b.append(icon('file-text'),span(doc().list.find(n=>n.path===path)?.title||path,'ell'),icon('x'));box.append(b);
  }
}
export function toggleRef(path){
  if(attached(path))refs=refs.filter(r=>r!==path);
  else if(refs.length>=5)return notify('참고 노트는 최대 5개까지 추가할 수 있습니다.');
  else refs.push(path);
  showRefs();onRefs();
}
export function resetChat(clearRefs=false){
  controller?.abort();controller=null;
  history=[];input.value='';autoSize();$('intro').hidden=false;$('messages').replaceChildren();
  if(clearRefs){refs=[];showRefs()}idle();
}
function idle(){
  glyph($('send'),'arrow-up','질문 보내기');$('send').disabled=false;
  $('model').disabled=$('compare').disabled=false;
}
function sourcePicker(){
  const q=field('노트 제목 또는 본문 검색'),list=el('div');
  let sequence=0;
  const update=guard(async()=>{
    const current=++sequence;
    const query=q.value.trim();
    const notes=query?(await api('search',{id:doc().id,query})).list:doc().list;
    if(current!==sequence)return;
    const near=new Set(related());
    const priority=n=>attached(n.path)?2:near.has(n.path)?1:0;
    const sorted=notes.slice().sort((a,b)=>priority(b)-priority(a));
    list.replaceChildren(...sorted.slice(0,80).map(n=>{
      const b=choice(n.title,(near.has(n.path)?'연결된 노트 · ':'')+(n.snippet||n.path),'file-text',()=>{toggleRef(n.path);update()},attached(n.path));
      b.style.marginBottom='7px';return b;
    }));
    if(!notes.length)list.append(el('p','','일치하는 노트가 없습니다.'));
    $('caption').textContent='참고 노트 · '+refs.length+'/5';
  });
  let timer;
  q.oninput=()=>{clearTimeout(timer);timer=setTimeout(update,200)};
  modal('참고 노트',q,list);
  actions(btn('모두 빼기',()=>{refs=[];showRefs();onRefs();update()},'flat'),span('','fill'),btn('완료',close,'primary'));
  update();q.focus();
}
function autoSize(){
  input.style.height='auto';input.style.height=Math.min(input.scrollHeight,140)+'px';
}
export function initChat(callbacks){
  ({doc,activate,lookup,makeNote,onRefs,related}=callbacks);
  $('attach').onclick=sourcePicker;
  input.oninput=autoSize;
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();if(!controller)guard(submit)()}
  };
  $('send').onclick=guard(()=>controller?controller.abort():submit());
  $('clear').onclick=()=>{
    if(!hasContent()){input.focus();return}
    modal('새 대화',el('p','','현재 대화와 입력 내용이 사라집니다. 저장한 노트는 그대로 유지됩니다.'));
    actions(btn('취소',close),btn('새 대화 시작',()=>{resetChat();close();input.focus()},'primary'));
  };
  for(const b of document.querySelectorAll('[data-task]'))b.onclick=()=>{
    if(!refs.length&&!input.value.trim())return notify('노트를 추가하거나 정리할 내용을 붙여 넣어 주세요.');
    input.value=(input.value.trim()?input.value.trim()+'\n\n':'')+b.dataset.task;autoSize();input.focus();
  };
}

export function excerpt(text,question,max){
  if(text.length<=max)return text;
  const terms=[...new Set(question.toLowerCase().match(/[가-힣\w]{2,}/g)||[])];
  const parts=[];
  for(let i=0;i<text.length;i+=380){
    const s=text.slice(i,i+380).toLowerCase();
    const score=terms.reduce((n,t)=>n+(s.includes(t)?2:t.length>=3&&s.includes(t.slice(0,-1))?1:0),0);
    parts.push({i,score:score+(i===0?.5:0)});
  }
  return parts.sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,Math.ceil(max/380))
    .sort((a,b)=>a.i-b.i).map(({i},j,a)=>(j&&a[j-1].i+380!==i?'\n…\n':'')+text.slice(i,i+380)).join('').slice(0,max);
}
async function submit(){
  const question=input.value.trim();
  if(!question){input.focus();return}
  const models=currentModels();if(!models.length)return settings();
  const vault=doc(),chosen=[...refs];
  const local=models.some(m=>!m.env);
  if(question.length>(local?5500:16000))return notify('긴 내용은 새 노트로 저장하고 질문에 첨부해 주세요.');
  const limit=local?Math.max(1600,6500-question.length):30000;
  const per=Math.floor(limit/(chosen.length||1));
  $('send').disabled=true;
  try{
    const notes=await Promise.all(chosen.map(async(path,i)=>{
      const {content}=await api('read',{id:vault.id,path});
      return {path,title:vault.list.find(n=>n.path===path)?.title||path,text:excerpt(content,question,per),cut:content.length>per};
    }));
    if(doc()!==vault||input.value.trim()!==question||$('dialog').open)return;
    const context=notes.map((n,i)=>`[${i+1}] ${n.title}${n.cut?' (일부 발췌)':''}\n${n.text}`).join('\n\n');
    const prior=history.slice(-2).map(t=>`질문: ${t.q}\n답변: ${t.a}`).join('\n').slice(-1200);
    const prompt=(context?'참고 노트\n'+context+'\n\n':'')+(prior?'이전 대화 일부\n'+prior+'\n\n':'')+'질문\n'+question;
    const remote=models.filter(m=>m.env);
    const go=()=>run({models,question,prompt,notes,approved:!!remote.length});
    if(remote.length){
      const review=el('details');review.open=true;
      review.append(el('summary','','전송 내용 · '+prompt.length.toLocaleString()+'자'),el('pre','',prompt));
      modal('클라우드 전송 확인',el('p','',remote.map(m=>m.name+' ('+m.model+')').join(', ')+'에 아래 내용을 보냅니다. 서비스별 API 이용료가 발생할 수 있습니다.'),review);
      actions(btn('취소',close),btn('확인하고 전송',()=>{close();return go()},'primary','cloud'));
    }else return go();
  }finally{$('send').disabled=false}
}

async function run({models,question,prompt,notes,approved}){
  if(controller)return;
  const ticket=new AbortController();controller=ticket;
  const messages=$('messages');
  $('intro').hidden=true;
  messages.append(el('div','question',question));input.value='';autoSize();
  glyph($('send'),'square','답변 중지');$('model').disabled=$('compare').disabled=true;
  const cards=models.map(m=>{
    const card=el('section','answer');
    card.append(row(logo(m.id),span(m.model,'ell'),span(m.env?'외부':'로컬','badge')),el('div','waiting','응답 대기 중…'));
    messages.append(card);return card;
  });
  scroll();
  const results=[];
  async function answer(index){
    const m=models[index],card=cards[index],indicator=card.lastChild;
    indicator.textContent='답변을 작성하고 있습니다…';
    try{
      ticket.signal.throwIfAborted();
      const {answer}=await api('ask',{provider:m.id,model:m.model,prompt,approved},ticket.signal);
      ticket.signal.throwIfAborted();
      const atEnd=chat.scrollTop+chat.clientHeight>=chat.scrollHeight-65;
      results[index]=answer;
      indicator.replaceWith(markdown(answer,lookup,activate));
      const links=el('div','links');
      notes.forEach((n,i)=>links.append(btn(`[${i+1}] ${n.title}${n.cut?' · 발췌':''}`,()=>activate(n.path,true),'flat')));
      const save=()=>makeNote('AI · '+question.replace(/\s+/g,' ').slice(0,35),
        '## 질문\n'+question+'\n\n## '+m.name+' · '+m.model+'\n'+answer+(notes.length?'\n\n## 참고 노트\n'+notes.map((n,i)=>`- [${i+1}] [[${n.path.slice(0,-3)}|${n.title}]]${n.cut?' (일부 발췌)':''}`).join('\n'):'')+'\n',true);
      const foot=row(btn('복사',async()=>{await navigator.clipboard.writeText(answer);notify('답변을 복사했습니다.')},'flat','copy'),btn('노트로 저장',save,'flat','save'));
      foot.classList.add('foot');card.append(links,foot);
      if(atEnd&&models.length===1)card.scrollIntoView({block:'nearest'});
    }catch(e){
      indicator.className='error';indicator.textContent=ticket.signal.aborted?'요청을 중지했습니다.':e.message;
      card.append(btn('질문 다시 사용',()=>{input.value=question;autoSize();input.focus()},'flat','refresh-cw'));
    }
  }
  try{
    const tasks=models.map((m,i)=>m.env?answer(i):null).filter(Boolean);
    for(let i=0;i<models.length;i++)if(!models[i].env)await answer(i);
    await Promise.all(tasks);
    const first=results.find(Boolean);
    if(first&&ticket===controller)history=[...history.slice(-1),{q:question,a:first}];
  }finally{
    if(controller===ticket){controller=null;idle()}
  }
}
