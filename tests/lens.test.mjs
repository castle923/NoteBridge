import test from 'node:test';
import assert from 'node:assert/strict';
import {indexVault,visibleCards,digest} from '../public/lens.js';
import {arrange} from '../public/orbits.js';

const list=Array.from({length:30},(_,i)=>({title:'노트'+i,path:'그룹'+(i%3)+'/노트'+i+'.md',size:100+i}));
test('빈 보관함에서도 가짜 자료와 수치를 만들지 않는다',()=>{
  const index=indexVault({list:[]},{edges:[],indexed:0});
  assert.equal(index.total,0);
  assert.equal(index.focus,undefined);
  assert.deepEqual(visibleCards(index,8),[]);
});
test('제한된 화면에서도 선택과 관련 노트를 유지하고 링크 수와 용량을 계산한다',()=>{
  const active=list.at(-1).path;
  const graph={indexed:10,active,edges:[[active,list[4].path],[list[1].path,active],[active,'gone.md']]};
  const index=indexVault({list},graph);
  assert.equal(index.total,list.reduce((n,file)=>n+file.size,0));
  assert.equal(index.partial,true);assert.equal(index.links.length,2);
  assert.equal(index.rank[0],list.at(-1));
  const items=visibleCards(index,3);
  assert.equal(items.length,3);
  assert.deepEqual(new Set(items.map(v=>v.note)),new Set([list.at(-1),list[1],list[4]]));
});
test('미리보기는 노트 본문을 사용하고 YAML, 코드 블록, URL과 임베드는 제외한다',()=>{
  const text='---\nstatus: draft\n---\n# 제목\n[[폴더/이름|별명]] 시험\n```json\n{}\n```\n![[image.png]]\n[문서](https://example.org/)';
  const {sample,lines}=digest(text);
  assert.equal(sample,'별명 시험 문서');
  assert.deepEqual(lines,[5,2]);
  assert.equal(digest('글'.repeat(30000)).sample.length,235);
});
test('순서가 바뀌어도 설명 상자가 수정이나 파일을 가리지 않는다',()=>{
  for(const [w,h] of [[824,553],[1440,548],[1080,980],[1280,428],[390,440],[701,340]]){
    for(const place of ['left','lower-left','upper-left','right','upper-right','lower-right']){
      const {detail,cards,r,cx,cy}=arrange(w,h,14,place);
      assert.ok(cards.length>=11);
      assert.ok(Math.hypot(Math.max(0,Math.abs(detail.x-cx)-detail.w/2),Math.max(0,Math.abs(detail.y-cy)-detail.h/2))>r);
      for(const b of cards){
        assert.ok(Math.abs(b.x-detail.x)>(detail.w+b.w)/2||Math.abs(b.y-detail.y)>(detail.h+b.h)/2);
      }
    }
  }
});
