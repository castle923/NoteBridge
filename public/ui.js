import icons from './icons.js';
export const $=id=>document.getElementById(id);
export function el(tag,cls='',text=''){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!=='')n.textContent=text;
  return n;
}
export const span=(text,cls)=>el('span',cls,text);
export function icon(key){
  const i=el('i'),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.75,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}).forEach(([k,v])=>svg.setAttribute(k,v));
  for(const [type,attrs] of icons[key]||icons.info){
    const node=document.createElementNS(ns,type);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    svg.append(node);
  }
  i.append(svg);return i;
}
export function glyph(n,name,label){
  const glyph=icon(name);
  n.replaceChildren(n.tagName==='I'?glyph.firstChild:glyph);
  if(label){n.setAttribute('aria-label',label);n.title=label}
}
for(const item of document.querySelectorAll('[data-i]'))glyph(item,item.dataset.i,item.getAttribute('aria-label'));

let markId=0;
export function logo(id){
  const wrapper=el('span','logo');
  // Provider marks drawn as inline vectors. No remote icon requests.
  wrapper.innerHTML='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">'+({
    ollama:'<g stroke="#eeeef5" stroke-width="1.7" stroke-linecap="round"><path d="M5 13c-3-2-2-6-1-8q1-4 3-2l2 4q3-1 6 0l2-4q2-2 3 2c1 2 2 6-1 8a8 7 0 1 1-14 0Z"/><path d="M8 13v.7m8-.7v.7M10 17q2 2 4 0m-3-1h2"/></g>',
    lmstudio:'<path d="m2 8 10-5 10 5-10 5Z M2 12l10 5 10-5M2 16l10 5 10-5" stroke="#a994fa" stroke-width="2" stroke-linejoin="round"/>',
    anthropic:Array.from({length:12},(_,i)=>`<path fill="#eb8d63" transform="rotate(${i*30} 12 12)" d="m11 12-.6-10 2.9-.4L13 12Z"/>`).join('')+'<circle cx="12" cy="12" r="2" fill="#eb8d63"/>',
    openai:Array.from({length:6},(_,i)=>`<path d="M8.4 13.9V7.1a5.3 5.3 0 0 1 9.95-2.3l.2.5" stroke="#74d7b2" stroke-width="1.85" transform="rotate(${i*60} 12 12)"/>`).join(''),
    gemini:'<defs><linearGradient id="gem"><stop stop-color="#e993be"/><stop offset=".45" stop-color="#9288ff"/><stop offset="1" stop-color="#40bfff"/></linearGradient></defs><path d="M12 0Q12 11 24 12Q13 13 12 24Q11 13 0 12Q11 11 12 0" fill="url(#gem)"/>'
  })[id]+'</svg>';
  if(id==='gemini'){
    const paint='spectrum-'+(++markId);
    wrapper.querySelector('linearGradient').id=paint;
    wrapper.querySelector('path').setAttribute('fill','url(#'+paint+')');
  }
  return wrapper;
}
export function btn(label,fn,cls='box',symbol=''){
  const b=el('button',cls);
  if(symbol)b.append(icon(symbol));if(label)b.append(label);
  b.onclick=guard(fn);
  return b;
}
export function choice(name,info,symbol,fn,active=false){
  const b=btn('',fn,'choice'+(active?' selected':''));
  const label=el('div','fill',name);
  if(info)label.append(span(info,'sub'));
  b.append(typeof symbol==='string'?icon(symbol):symbol,label,icon(active?'check':'chevron-right'));
  return b;
}
export const row=(...children)=>{const n=el('div','row');n.append(...children);return n};
export function link(text,href){
  const a=el('a','',text);
  a.href=href;if(href.startsWith('https://')){a.target='_blank';a.rel='noreferrer noopener'}return a;
}
export function field(placeholder,value='',type='text'){
  const input=el(type==='area'?'textarea':'input','field');
  if(type!=='area')input.type=type;
  input.placeholder=placeholder;input.value=value;input.autocomplete='off';
  input.setAttribute('aria-label',placeholder);return input;
}
export function modal(title,...elements){
  $('caption').textContent=title;$('problem').hidden=true;
  $('modalBody').replaceChildren(...elements);$('actions').replaceChildren();
  if(!$('dialog').open)$('dialog').showModal();
  $('modalBody').scrollTop=0;
}
export function actions(...buttons){$('actions').replaceChildren(...buttons)}
export function close(){ $('dialog').close();$('modalBody').replaceChildren();$('actions').replaceChildren() }
$('dismiss').onclick=close;
$('dialog').oncancel=e=>{e.preventDefault();close()};
let timer;
export function notify(msg){
  if($('dialog').open){$('problem').textContent=msg;$('problem').hidden=false;return}
  $('toast').textContent=msg;$('toast').hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3600);
}
export function guard(fn){return async(...args)=>{try{return await fn(...args)}catch(e){if(e.name!=='AbortError')notify(e.message||'다시 시도해 주세요.')}}}
const csrf=document.querySelector('[name=csrf]').content;
export async function api(route,payload={},signal){
  let res;
  try{res=await fetch('/api/'+route,{method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'application/json','X-NoteBridge':csrf},signal})}
  catch(e){if(signal?.aborted)throw e;throw new Error('서버에 연결할 수 없습니다. Start.cmd를 실행하고 새로 고쳐 주세요.')}
  const data=await res.json();
  if(!res.ok)throw new Error(data.error);
  return data;
}
export function markdown(text,lookup,activate){
  const view=el('div','markdown');
  const parts=text.split('\n');
  if(parts.length>5000||text.length>200000){view.textContent=text;return view}
  let fenced=false;
  parts.forEach((line,i)=>{
    if(i)view.append('\n');
    if(line.trim().startsWith('```')){fenced=!fenced;return}
    if(fenced){view.append(el('code','',line));return}
    const h=line.match(/^(#{1,3})\s+(.+)$/);
    const parent=h?el('h'+h[1].length):view;
    if(h)view.append(parent);
    for(const t of (h?h[2]:line).split(/(\[\[[^\[\]]+\]\]|\*\*[^*]+\*\*|`[^`]+`)/g)){
      if(!t)continue;
      if(t.startsWith('[[')&&t.endsWith(']]')){
        const [name,label]=t.slice(2,-2).split('|');const target=lookup(name.split('#')[0]);
        if(target){parent.append(btn(label||name,()=>activate(target,true),'wiki'));continue}
      }
      if(t.startsWith('**')&&t.endsWith('**')&&t.length>4)parent.append(el('strong','',t.slice(2,-2)));
      else if(t.startsWith('`')&&t.endsWith('`')&&t.length>2)parent.append(el('code','',t.slice(1,-1)));
      else parent.append(t);
    }
  });
  return view;
}
