import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arrange} from '../public/orbits.js';

const targets=[[824,535],[1440,550],[1280,420],[650,490],[390,440]];

function checkLayout(w,h,n){
  const scene=arrange(w,h,n);
  const {cx,cy,r,cards,detail}=scene;
  const id=w+'×'+h+' ('+n+')';
  assert.ok(cards.length<=Math.min(24,n),id);
  assert.equal(cx,w/2);
  assert.equal(cy,h*.49);
  assert.equal(r,Math.min(w*.174,h*.228));
  const items=[detail,...cards];
  items.forEach((box,i)=>{
    const {x,y,w:a,h:b}=box;
    assert.ok(a>0&&b>0,id+' empty box');
    assert.ok(x-a/2>=13.999&&x+a/2<=w-13.999,id+' horizontal overflow');
    assert.ok(y-b/2>=13.999&&y+b/2<=h-13.999,id+' vertical overflow');
    if(i>0)assert.ok(x-a/2>=94||y+b/2<=h-36,id+' covered playback controls');
    const gapX=Math.max(0,Math.abs(x-cx)-a/2);
    const gapY=Math.max(0,Math.abs(y-cy)-b/2);
    assert.ok(Math.hypot(gapX,gapY)>=r+7.99,id+' central gap');
    for(const other of items.slice(0,i)){
      const dx=Math.abs(other.x-x)-(other.w+a)/2;
      const dy=Math.abs(other.y-y)-(other.h+b)/2;
      assert.ok(Math.max(dx,dy)>=5.99,id+' card overlap');
    }
  });
  return scene;
}

test('예제 11개는 기준 창 크기마다 수정 양쪽과 위아래에 균형 있게 배치된다',()=>{
  for(const [w,h] of targets){
    const {cards,cx,cy}=checkLayout(w,h,11);
    assert.equal(cards.length,11);
    for(const side of [c=>c.x<cx,c=>c.y<cy]){
      const count=cards.filter(side).length;
      assert.ok(count>=4&&count<=7,w+'×'+h);
    }
  }
});

test('기본 화면은 왼쪽 설명과 크기가 다른 파일 카드를 두고, 세로 화면은 설명을 위로 옮긴다',()=>{
  const desk=arrange(824,535,11);
  assert.ok(desk.detail.x<desk.cx&&desk.detail.w>=240&&desk.detail.h>=90);
  assert.ok(new Set(desk.cards.map(c=>c.w)).size>=5);
  const phone=arrange(390,440,11);
  assert.equal(phone.detail.x,phone.cx);
  assert.ok(phone.detail.y+phone.detail.h/2<phone.cy-phone.r);
});

test('크기 변경과 대량 노트에서도 중앙 수정과 모든 카드 사이에 여백을 둔다',()=>{
  for(const w of [320,370,390,480,538,580,631,720,824,960,1240,1600,2200]){
    for(const h of [220,280,300,390,415,490,535,720,1060]){
      for(const count of [0,1,8,11,16,24,2500])checkLayout(w,h,count);
    }
  }
  assert.equal(arrange(1440,550,3000).cards.length,24);
  assert.deepEqual(arrange(0,0,3).cards,[]);
});

test('같은 창으로 돌아오면 배치가 유지되며 24개를 넘는 입력은 배치를 바꾸지 않는다',()=>{
  for(const [w,h] of targets){
    const first=arrange(w,h,11);
    assert.deepEqual(arrange(w,h,24),arrange(w,h,2026));
    assert.deepEqual(arrange(w,h,11),first);
  }
});
