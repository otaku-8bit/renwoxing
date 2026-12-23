import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sceneAdvice,sceneGuidance} from '../lib/agent/outing-advice.js';
import {outingPolicy,checkedOuting} from '../lib/agent/outing-plan.js';

const cafe={stops:[{art:'coffee'}],spare:55};
const park={stops:[{art:'walk'}],spare:55};
const chat={chat:true};
const date='第一次和她约会，帮我找个能聊天的地方';
const returnRow={...cafe,finish:'16:14',spare:16,back:{mode:'walking',result:{source:'amap',minutes:2}}};

test('约会不许诺有座或环境安静，仅有余量时才建议继续',()=>{
 const note=sceneAdvice(date,chat,cafe);
 assert.match(note,/问店里.*聊天/);
 assert.match(note,/聊得开心/);
 for(const row of [{...cafe,spare:null},{...cafe,spare:5},{...park,stops:[{art:'coffee',ticketLocked:true}]},{...park,stops:[...cafe.stops,...park.stops]}]){
  assert.doesNotMatch(sceneAdvice(date,chat,row),/再坐|继续/);
 }
 assert.doesNotMatch(sceneAdvice(date,chat,park),/座位|堂食|问店里/);
 assert.doesNotMatch(sceneAdvice(date+'，想给她惊喜',chat,cafe),/发给|分享/);
 assert.doesNotMatch(sceneAdvice(date+'，赶高铁',chat,cafe),/再坐|继续/);
 assert.doesNotMatch(sceneAdvice(date+'，只想去一站',chat,cafe),/再坐|继续/);
 assert.doesNotMatch(sceneAdvice('两个人，帮我找个聊天的地方',chat,cafe,cafe),/约会|第一次|对方|一起决定/);
});

test('已知返程时根据末段算折返时间，未知、紧张和非步行情况不作保证',()=>{
 const text='周末带孩子出去，四点半前必须回到集合点';
 const policy={roundTrip:true};
 assert.match(sceneAdvice(text,policy,returnRow),/孩子.*16:12.*往回走/);
 assert.match(sceneAdvice(text,policy,{...returnRow,spare:4}),/早点折返/);
 for(const back of [null,{mode:'walking',result:{minutes:1,source:'sample'}},{mode:'transit',result:{minutes:10,source:'amap'}}]){
  assert.doesNotMatch(sceneAdvice(text,policy,{...returnRow,back}),/\d\d:|来得及|赶得上/);
 }
 assert.doesNotMatch(sceneAdvice(date,{otherReturn:true},cafe),/多留|继续|再坐|折返/);
});

test('长辈按实际体力约束，亲子按明示作息，混合同行不强加角色',()=>{
 assert.doesNotMatch(sceneAdvice('陪爸妈一起去公园',{},park),/膝盖|台阶|歇脚/);
 const line='改成陪爸妈去，妈妈膝盖不好，帮我推荐合适的地方';
 assert.match(sceneAdvice(line,outingPolicy(line,[]),park),/确认.*台阶/);
 assert.match(sceneAdvice('带娃出门要午睡',{},park),/午休/);
 assert.doesNotMatch(sceneAdvice('带娃不用午睡',{},park),/午休/);
 assert.match(sceneAdvice('和爸妈带孩子一起玩',{},park),/大家/);
 assert.match(sceneAdvice('我一个人带娃',{},park),/孩子/);
 assert.doesNotMatch(sceneAdvice('改成跟我妈去，不带娃',{},park),/孩子/);
});

test('朋友分批到场、约会、独自出行各自处理，忽略转述和已否决同行人',()=>{
 assert.match(sceneAdvice('朋友聚会有人晚到',{},park),/入口.*会合/);
 assert.doesNotMatch(sceneAdvice('和女朋友约会',{},cafe),/大家|分店|群里/);
 for(const text of ['不和爸妈了，我自己去','朋友说很有意思，我自己去','上次和爸妈去的，这次一个人去','他说“我和女朋友去”，我这次独自去']){
  assert.match(sceneAdvice(text,{},park),/尽兴/);
 }
 assert.match(sceneAdvice('我自己去，想买套餐',{},cafe),/单人/);
 assert.equal(sceneAdvice('帮我推荐一个景点',{},park),'');
});

test('同一工具结果只读，明确只查事实和禁用建议时不加引导',()=>{
 const row=structuredClone(returnRow);
 const original=structuredClone(row);
 sceneAdvice(date,chat,row,cafe);
 assert.deepEqual(row,original);
 for(const text of ['第一次约会，只查路线','和同事聚会，不要给我建议','明天广州天气怎么样']){
  assert.equal(sceneGuidance(text),'');
 }
 assert.equal(sceneAdvice('和朋友聚会，只要地址',{},cafe),'');
 assert.equal(sceneAdvice(date,chat,{stops:[]}), '');
});

test('通用建议只选择当轮关注点，保留固定安排且不回传原话',()=>{
 for(const [text,word] of [['第一次约会',/两人/],['帮我安排带娃行程',/孩子/],['陪爸妈想去哪',/长辈/],['朋友聚会',/会合/],['我自己去怎么安排',/独自/],['改成和家人出游',/大家/],['和朋友去哪，要赶高铁',/固定安排/]]){
  const guidance=sceneGuidance(text+'，我喜欢秘密标签');
  assert.match(guidance,word);
  assert.doesNotMatch(guidance,/秘密标签/);
  assert.ok(guidance.length<=65);
 }
});

// 从真实策略入口到渲染，确保建议只影响答复，不动已确认地点与时长。
test('已核实去程和返程的单站约会先给折返时刻，方案卡只保留一站',()=>{
 const question='第一次约会，明天下午三点到四点半，帮我找一家能聊天的咖啡店。两人总预算120元，步行往返。';
 const policy=outingPolicy(question,[]);
 const origin={id:'O',name:'地铁站'};
 const market={id:'M',name:'小店',typeLabel:'咖啡店',location:[113,23],source:'amap',costPerPerson:24};
 const stop={art:'coffee',placeId:market.id,name:market.name,location:market.location};
 const plan={stops:[stop]};
 const route=(from,to,minutes)=>({from,to,mode:'walking',result:{source:'amap',distanceKm:0.11,minutes}});
 const evidence={places:new Map([[market.id,market]]),origins:new Map([[plan,origin]]),routes:[route(origin,market,3),route(market,origin,4)]};
 const result=checkedOuting([plan],policy,evidence);
 assert.match(result.text,/16:13 开始往回走/);
 assert.match(result.text,/16:17 回到集合点/);
 assert.doesNotMatch(result.text,/再坐一会儿/);
 assert.deepEqual(result.plans.map(item=>item.stops),[[stop]]);
});
