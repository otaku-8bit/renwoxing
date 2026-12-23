import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MockLanguageModelV3} from 'ai/test';
import {createInspirationTools,runInspirationChat} from '../lib/agent/inspiration.js';
import {outingPolicy,checkedOuting} from '../lib/agent/outing-plan.js';
import {outingBrief} from '../lib/agent/outing-brief.js';
import {outingInput} from '../lib/agent/outing-input.js';

const question='第一次和她约会，有点紧张。明天下午三点到六点在广州珠江新城碰头，两个人总共两百，别安排走太远。帮我挑一两个能聊聊天的地方。';
const history=[{role:'user',text:question},{role:'assistant',text:'人均 999 元。'}];
const follow='那如果改成陪爸妈去呢？妈妈膝盖不好，还是刚才的时间和总预算。';
const place=(id,name,costPerPerson)=>({id,name,costPerPerson,category:'coffee',source:'amap',location:[113.33,23.12],typeLabel:'咖啡店'});
const origin=place('BO','地铁站'),a=place('BA','小店',53),b=place('BB','第二站');
const route=(from,to,minutes)=>({mode:'walking',from,to,result:{minutes,source:'amap',distanceKm:minutes*.07}});
function check(routes,policy=outingPolicy(question,[]),first=a){
 const stops=[first,b].map(p=>({name:p.name,placeId:p.id,art:'coffee',location:p.location}));
 const plan={title:'别漏了第二站',backAt:'22:45',cost:1,stops};
 return checkedOuting([plan],policy,{origins:new Map([[plan,origin]]),routes,places:new Map([[first.id,first],[b.id,b]])});
}
test('第一段和后续路段按方向累计，方案不夹带备选、虚构回程和总价',()=>{
 for(const routes of [[route(origin,a,4),route(a,b,29)],[route(origin,a,5),route(a,b,6)],[route(origin,a,4),route(b,a,2)]]){
  const result=check(routes);
  assert.deepEqual(result.plans.map(p=>[p.title,p.stops.length,p.cost,p.backAt]),[['小店',1,null,'']]);
  assert.match(result.text,/备选/);
  assert.match(result.text,/2 人约 106 元/);
  assert.doesNotMatch(result.text,/22:45/);
 }
 assert.equal(check([route(origin,a,4),route(a,b,3)]).plans[0].stops.length,2);
 assert.equal(check([route(origin,a,13)]).plans.length,0);
 assert.equal(check([route(origin,a,13)],outingPolicy('推荐聊天的店，步行不超过15分钟',[])).plans.length,1);
 assert.equal(check([route(origin,a,4)],outingPolicy('推荐聊天的店，步行最多200米',[])).plans.length,0);
});
test('换人复算人数、时段与合计，旧地点与约会标签不自动带入',()=>{
 const policy=outingPolicy(follow,history);
 assert.deepEqual([policy.window,policy.count,policy.limit],['15:00–18:00',3,200/3]);
 assert.deepEqual(outingBrief(follow,history),[]);
 assert.equal(outingInput('改成陪妈妈，总预算300元',history).budget,'合计 300 元');
 assert.equal(outingInput('改成陪妈妈，预算不限',history).budget,'');
 assert.match(check([route(origin,a,4)],policy).text,/3 人约 159 元/);
 assert.equal(check([route(origin,a,6)],policy).plans.length,0);
 assert.equal(check([route(origin,a,4)],policy,place('BA','小店',72)).plans.length,0);
 assert.equal(check([route(origin,a,4)],outingPolicy('推荐喝咖啡，15:00到16:30，两个人总共200元',[])).plans[0].stops.length,1);
});
test('只问准备、指定必去、拒绝推荐、换话题不强制地点卡',()=>{
 for(const text of ['那如果改成陪爸妈去呢？不要推荐','第一次约会准备什么，预算200元','改成陪爸妈，必须去展馆','换个话题，改成带妈妈'])assert.equal(outingPolicy(text,history),null);
});
test('附近搜索不足一公里时按实际直线半径过滤，不将直线当步行',async()=>{
 const tools=createInspirationTools({seed:[origin],provider:{nearby:async(_,radius)=>{
  assert.equal(radius,1);return [{...a,distanceKm:.15},{...b,distanceKm:.81}];
 }}});
 const result=await tools.nearby_places.execute({ref:origin.id,radiusKm:.3,category:'coffee'});
 assert.deepEqual(result.items.map(p=>p.name),['小店']);
 assert.match(result.notice,/直线/);
});
test('换人后使用新地图结果重做可选卡片，不复用助手声称的价格或座位',async()=>{
 const call=(toolName,input)=>({type:'tool-call',toolCallId:crypto.randomUUID(),toolName,input:JSON.stringify(input)});
 const steps=[call('search_places',{query:'茶馆'}),call('estimate_route',{from:'BO',to:'BA',transport:'walking',date:'2026-12-24',time:'15:00'}),
 call('present_plans',{plans:[{title:'改好了',stops:['BA'],originRef:'BO',cost:1}]}),{type:'text',text:'已自动替换，座位充足，肯定够。'}];
 const model=new MockLanguageModelV3({doGenerate:async req=>{
  if(steps.length===4)assert.equal(req.toolChoice.toolName,'search_places');
  const part=steps.shift();return {content:[part],finishReason:{unified:part.type==='text'?'stop':'tool-calls'},warnings:[],usage:{inputTokens:{total:1},outputTokens:{total:1}}};
 }});
 const provider={search:async()=>[origin,a],route:async()=>route(origin,a,3).result};
 const r=await runInspirationChat({text:follow,history,provider,city:'广州',who:'couple',model,config:{model:'fixture'}});
 assert.equal(r.plans[0].stops[0].placeId,'BA');
 assert.match(r.text,/159 元/);assert.doesNotMatch(r.text,/已自动|座位充足|肯定够|999/);
});
