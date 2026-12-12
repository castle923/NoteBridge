export const cap=(x,a,b)=>Math.max(a,Math.min(x,b));
export const folderOf=p=>p.includes('/')?p.split('/')[0]:'';
export const two=n=>String(n).padStart(2,'0');
export const units=bytes=>bytes<1024?bytes+' B':bytes<1048576?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(1)+' MB';

export function digest(text){
  const body=text.slice(0,8192).replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,'')
    .replace(/```[\s\S]*?```/g,'').replace(/!\[\[[^\]]+\]\]/g,'')
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/https?:\/\/\S+/gi,'')
    .replace(/\[\[([^|\]#]+)(?:#[^|\]]*)?(?:\|([^\]]+))?\]\]/g,(_,name,label)=>label||name.split('/').at(-1))
    .split(/\r?\n/).filter(s=>!/^#{1,6}\s/.test(s)).map(s=>s.replace(/^\s*[-*>]+\s*/,'').replace(/[*_`]/g,'').trim()).filter(Boolean);
  return {sample:body.join(' ').slice(0,235),lines:body.slice(0,6).map(s=>s.length)};
}

export function indexVault(vault,graph){
  const list=vault.list,byPath=new Map(),groups=new Map(),related=new Map();
  for(const note of list){
    byPath.set(note.path,note);
    const dir=folderOf(note.path);
    if(!groups.has(dir))groups.set(dir,[]);
    groups.get(dir).push(note);
    related.set(note.path,[]);
  }
  const links=[];
  for(const [a,b] of graph.edges){
    if(!byPath.has(a)||!byPath.has(b)||a===b)continue;
    links.push([a,b]);related.get(a).push(byPath.get(b));related.get(b).push(byPath.get(a));
  }
  const order=(a,b)=>related.get(b.path).length-related.get(a.path).length||a.title.localeCompare(b.title,'ko');
  const rank=list.slice().sort(order);
  const folders=[...groups].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0],'ko'));
  const focus=byPath.get(graph.active)||list[0];
  const total=list.reduce((n,note)=>n+note.size,0);
  const near=focus?related.get(focus.path):[];
  const partial=graph.indexed<list.length||graph.skipped>0||graph.edges.length>=5000;
  return {list,byPath,related,rank,folders,focus,near,links,partial,total};
}
export function visibleCards(index,limit){
  const {rank,focus,near,folders}=index;
  const seen=new Set();
  const candidates=[focus,...near,...rank].filter(n=>{
    if(!n||seen.has(n.path))return false;seen.add(n.path);return true;
  }).slice(0,limit);
  if(!candidates.length)return [];
  // Stable places when a different note is selected in the same set.
  candidates.sort((a,b)=>a.path.localeCompare(b.path,'ko'));
  const items=candidates.map(note=>({kind:'note',path:note.path,note}));
  if(items.length>=4){
    const extras=folders.filter(([key])=>key).slice(0,Math.min(4,limit-items.length))
      .map(([key,files])=>({kind:'folder',key,files}));
    for(const [i,item] of extras.entries())items.splice(Math.min(3+i*4,items.length),0,item);
  }
  return items;
}
