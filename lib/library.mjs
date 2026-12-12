import {promises as fs} from 'node:fs';
import path from 'node:path';
import {wikiLinks} from './vault.mjs';

const examples=[
  ['세컨드 브레인','아이디어가 흩어지지 않도록 한곳에 기록하고, 매주 실행할 일을 정리한다. 이번 주에는 독서 노트를 자동으로 분류하는 작은 실험을 시작한다.\n\n## 이번 주 목표\n- 월요일에 읽을 자료 3개를 고른다.\n- 수요일에 자동 분류 결과 10개를 검토한다.\n- 금요일 오후 4시에 회고를 작성한다.\n\n## 길잡이\n- 프로젝트 · [[지식 관리 시스템]], [[AI 자동화]], [[주간 회고]]\n- 리서치 · [[생성형 AI]], [[프롬프트 설계]], [[로컬 LLM]], [[독서 노트]]\n- 아이디어 · [[생각의 연결]], [[콘텐츠 기획]], [[아침 루틴]]\n\n#지식관리 #개인프로젝트'],
  ['프로젝트/지식 관리 시스템','한 주에 메모 10개를 뽑아 프로젝트와 관련 있는 순서로 정리한다. 노트 제목은 한 가지 생각을 담는 문장으로 쓴다.\n\n참고 자료 · [[생각의 연결]]과 [[독서 노트]]\n\n#시스템'],
  ['프로젝트/AI 자동화','이번 실험은 독서 메모의 자동 분류다. 직접 태그를 단 10개 중 8개 이상 일치하면 다음 주에 대상을 30개로 늘린다. 모델은 [[로컬 LLM]]을 우선 사용한다. 결과가 애매하면 [[프롬프트 설계]]를 다시 검토한다.'],
  ['프로젝트/주간 회고','매주 금요일 오후 4시에 20분 동안 진행한다.\n\n## 돌아볼 질문\n1. 이번 주 가장 쓸모 있었던 노트는 무엇이었나?\n2. [[AI 자동화]]는 실제로 시간을 줄여 줬나?\n3. 다음 주에는 어떤 일을 멈출까?\n\n#회고'],
  ['리서치/생성형 AI','같은 질문을 서로 다른 모델에 전달한 뒤 답변의 근거와 빠진 내용을 비교한다. 자료에 없는 주장은 따로 검증한다.\n\n관련 실험 · [[프롬프트 설계]], [[로컬 LLM]]'],
  ['리서치/프롬프트 설계','모델이 읽을 자료, 목적, 원하는 결과 형식을 분리해서 쓴다. 답변에 출처가 필요하면 노트 제목과 근거 문장을 요청한다.\n\n적용할 곳 · [[콘텐츠 기획]]'],
  ['리서치/로컬 LLM','개인 정보가 담긴 노트는 PC에서 실행하는 모델로 처리한다. 응답 시간과 정확도를 함께 기록해 [[생성형 AI]] 비교 실험에 더한다.\n\n#프라이버시'],
  ['리서치/독서 노트','책을 읽은 다음에는 저자의 주장 한 문장, 내 생각 한 문장, 적용할 일 한 가지를 적는다. 매주 월요일 자료 세 개를 고른다.\n\n[[아침 루틴]]과 함께 실험한다.'],
  ['아이디어/생각의 연결','새로운 아이디어를 기록한 뒤 이미 적어 둔 노트 두 개를 찾아 연결한다. 공통점 하나와 차이점 하나를 써 두면 글의 윤곽이 보인다.\n\n다음 단계 · [[콘텐츠 기획]]'],
  ['아이디어/콘텐츠 기획','독서 메모를 기사로 발전시키는 과정을 짧은 글로 소개한다. 첫 글은 [[지식 관리 시스템]]을 만들 때 겪은 시행착오와 실제 사례를 담는다.'],
  ['아이디어/아침 루틴','아침 8시부터 15분 동안 전날의 메모를 읽는다. 오늘 실행할 한 가지를 고르고 금요일 [[주간 회고]]에서 결과를 확인한다.']
];
export const sampleNote=examples[0][0]+'.md';
export async function sampleVault(dir){
  const root=path.join(dir,'나의 지식 정원');
  await fs.mkdir(root,{recursive:true});
  const sentinel=path.join(dir,'sample-ready');
  if(await fs.stat(sentinel).catch(()=>null))return root;
  for(const [name,content] of examples){
    const dest=path.join(root,name+'.md');
    await fs.mkdir(path.dirname(dest),{recursive:true});
    await fs.writeFile(dest,'# '+path.basename(name)+'\n\n'+content+'\n',{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e});
  }
  await fs.writeFile(sentinel,'1');
  return root;
}

function makeResolver(list){
  const norm=s=>s.normalize('NFC').toLowerCase().replace(/\.md$/i,'');
  const byPath=new Map(),byName=new Map();
  for(const n of list){
    byPath.set(norm(n.path),n.path);
    const key=norm(n.title);
    byName.set(key,byName.has(key)?null:n.path);
  }
  return (source,link)=>{
    const key=norm(link);
    return byPath.get(norm(path.posix.join(path.posix.dirname(source),key)))||byPath.get(key)||byName.get(key);
  }
}
export async function graph(vault,list,focus){
  const resolve=makeResolver(list);
  const paths=new Set(list.map(n=>n.path));
  const active=paths.has(focus)?focus:list[0]?.path;
  const indexed=new Set(),edges=[],unique=new Set(),near=new Set();
  let skipped=0;
  async function collect(src){
    if(!src||indexed.has(src))return;
    indexed.add(src);
    let content;
    try{content=await vault.read(src)}catch{skipped++;return}
    for(const link of wikiLinks(content)){
      const target=resolve(src,link);
      if(!target||target===src)continue;
      if(src===active)near.add(target);
      if(target===active)near.add(src);
      const key=[src,target].sort().join('\0');
      if(!unique.has(key)&&edges.length<5000){edges.push([src,target]);unique.add(key)}
    }
  }
  await collect(active);
  const scan=[...new Set([...near,...paths])].slice(0,350);
  for(let i=0;i<scan.length;i+=10)await Promise.all(scan.slice(i,i+10).map(collect));
  return {active,edges,near:[...near],indexed:indexed.size,skipped};
}
