import test from 'node:test';
import assert from 'node:assert/strict';
import {outingPolicy,checkedOuting} from '../lib/agent/outing-plan.js';
import {enrichOuting} from '../lib/agent/outing-choice.js';
import {publicAnswer,singleStopChange} from '../lib/agent/turn-evidence.js';

const basic='明天下午三点到四点半，帮我找一家能聊天的咖啡店。两人总预算120元，';
const ret=outingPolicy(basic+'步行往返，四点半必须回到起点。',[]);
const scene=outingPolicy('第一次约会，'+basic+'别走太远，少走路。',[]);
const poi=(id,name,costPerPerson)=>({id,name,costPerPerson,source:'amap',location:[113,23],typeLabel:'咖啡店'});
const origin=poi('S','集合点'),one=poi('A','春风咖啡',33),two=poi('B','夏日咖啡',45);
const route=(from,to,minutes,mode='walking')=>({from,to,mode,result:{source:'amap',minutes,distanceKm:minutes*.05}});
const plan={stops:[{name:one.name,location:one.location,placeId:one.id,art:'coffee'}]};
function fixture(...routes){
 return {places:new Map([[one.id,one],[two.id,two]]),origins:new WeakMap([[plan,origin]]),nearby:new Map([[origin.id,[one,two]]]),routes};
}
test('往返按方向分别计时，不能复制去程、用驾车替代步行或把没查到的时间记成零',()=>{
 const outbound=route(origin,one,4);
 for(const paths of [[],[route(one,origin,3,'driving')],[route(one,origin,17)]]){
  assert.equal(checkedOuting([plan],ret,fixture(outbound,...paths)).plans.length,0);
 }
 const x=checkedOuting([plan],ret,fixture(outbound,route(one,origin,7)));
 assert.match(x.text,/16:21 回到集合点/);
 assert.match(x.text,/往返约 11 分钟/);
 assert.equal(x.plans.length,1);
});
test('比较不相加，第二家实测步行超过上限时仅留首选，比较不能改传入方案',async()=>{
 const original=structuredClone(plan);
 for(const minutes of [3,33]){
  const e=fixture(route(origin,one,3),route(origin,two,minutes));
  await enrichOuting([plan],scene,e,{});
  const x=checkedOuting([plan],scene,e);
  assert.equal(x.plans.length,minutes===3?2:1);
  if(minutes===3)assert.deepEqual(x.plans.map(p=>[p.variant,p.stops[0].placeId]),[['primary','A'],['alternative','B']]);
  assert.match(x.text,/16:13 结束/);
  assert.match(x.text,/2 人约 66 元/);
  assert.deepEqual(plan,original);
 }
});
test('返程缺失时用同一集合点反查一次，超出预算、没有核实或只有单程时不发卡片',async()=>{
 const e=fixture(route(origin,one,2));
 let n=0;
 await enrichOuting([plan],ret,e,{estimate_route:{execute:async({from,to})=>{
  n++;assert.deepEqual([from,to],['A','S']);
 }}});
 assert.equal(n,1);
 assert.equal(checkedOuting([plan],ret,e).plans.length,0);
 e.routes.push(route(one,origin,3));
 const out=checkedOuting([plan],{...ret,limit:30},e);
 assert.match(out.text,/超出预算/);
 assert.equal(out.plans.length,0);
});
test('主选缺少价格不编金额，明示不想要备选时不发起额外比较',async()=>{
 const e=fixture(route(origin,one,2));
 e.places.set('A',{...one,costPerPerson:undefined});
 const policy=outingPolicy(basic+'少走路，不要备选。',[]);
 await enrichOuting([plan],policy,e,{});
 const x=checkedOuting([plan],policy,e);
 assert.match(x.text,/费用待核实/);
 assert.equal(x.plans.length,1);
});
test('隐藏内部 ID，带其他问题或有锁定的试算不截短回答',()=>{
 assert.equal(publicAnswer('花城广场（B00140U6L3），步行 5 分钟。'),'花城广场，步行 5 分钟。');
 assert.equal(singleStopChange({question:'去掉第二站，试算后解释交通安排'}),'');
 const stops=[one,two].map(place=>({place:{...place,ticketLocked:true}}));
 assert.equal(singleStopChange({question:'去掉第二站，试算时间',plan:{stops,workspace:{days:[{}]}}}),'');
});
import {keepIdeaGrounded} from '../lib/agent/outing-input.js';
test('仅聊思路时不把周末说成今天，不替无路线的亲子活动保证返程',()=>{
 const input='周末想带孩子出去玩，孩子容易累，先给我一个思路';
 for(const answer of ['今天玩两个小时','16点前能回','周末一定能准时返回']){
  const reply=keepIdeaGrounded(input,answer,{window:'14:00–16:00'});
  assert.match(reply,/周末14:00–16:00/);
  assert.match(reply,/还没算/);
 }
 assert.equal(keepIdeaGrounded(input,'可以去**公园**坐一会儿。',{}),'可以去公园坐一会儿。');
});
test('模型分别提交两家店时，只把同一起点的单站比较放在一起，避免重复整段提醒',()=>{
 const e=fixture(route(origin,one,3),route(origin,two,2));
 const next={stops:[{placeId:two.id,art:'food',location:two.location,name:two.name}]};
 e.origins.set(next,origin);
 const result=checkedOuting([plan,next],{...scene,timing:['15:00','18:00'],window:'15:00–18:00'},e);
 assert.deepEqual(result.plans.map(x=>x.variant),['primary','alternative']);
 assert.equal(result.text.match(/总预算/g).length,1);
 e.origins.set(next,poi('P','另一个入口'));
 assert.ok(!checkedOuting([plan,next],{...scene,timing:['15:00','18:00'],window:'15:00–18:00'},e).plans.some(x=>x.variant));
});
