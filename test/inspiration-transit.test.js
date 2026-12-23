import test from 'node:test';
import assert from 'node:assert/strict';
import {createInspirationTools} from '../lib/agent/inspiration.js';
import {groundTransitAnswer} from '../lib/agent/transit-answer.js';
import {createProvider} from '../lib/provider.js';

const from={name:'东站',id:'A',location:[113.1,23.1],citycode:'020'};
const to={name:'博物馆',id:'B',location:[113.2,23.1],citycode:'020'};
const query={from:'A',to:'B',transport:'transit',date:'2027-02-05',time:'14:00'};
const text='从东站到博物馆坐公交地铁怎么走，能在15:00前到吗？';
const answer='搭乘9号线从F出口出来，肯定能赶上。';
const ride=(name,from,to)=>({name,departure_stop:{name:from},arrival_stop:{name:to},polyline:'113,23;114,24'});
test('首页透传同一高德方案的线路、上下车与步行；直接问路时按真实耗时作答',async()=>{
 const evidence={routes:[]};let requests=0;
 const provider=createProvider({key:'fixture',fetcher:async url=>{
  requests++;
  assert.equal(url.searchParams.get('time'),'14-00');
  return Response.json({status:'1',route:{transits:[{distance:'7200',cost:{duration:'1821',transit_fee:'4'},segments:[
   {walking:{distance:'210'},bus:{buslines:[ride('地铁3号线','东站','花城'),ride('备选线路','东站','花城')]}},
   {walking:{distance:'40'},bus:{buslines:[ride('2路','花城','公园')]}},
   {walking:{distance:'361'}}
  ]}]}});
 }});
 const tools=createInspirationTools({provider,evidence});
 // 搜索返回含城市编码的两个同城地点。
 provider.search=async()=>[from,to];
 await tools.search_places.execute({query:'博物馆',limit:6});
 const output=await tools.estimate_route.execute(query);
 assert.equal(requests,1);
 assert.equal(output.minutes,31);
 assert.equal(output.walkingMeters,611);
 assert.equal(output.transfers,1);
 assert.equal(output.details.complete,true);
 assert.match(output.details.summary,/东站上车 → 地铁3号线 → 花城下车；换乘 花城上车 → 2路 → 公园下车/);
 assert.equal(output.details.steps[1].line,'地铁3号线');
 assert.doesNotMatch(JSON.stringify(output),/polyline|geometry|备选线路/);
 assert.equal(evidence.routes.length,1);
 const result=groundTransitAnswer({text,answer,...evidence});
 assert.match(result,/步行约 210 米.*东站上车.*花城下车.*步行约 40 米.*2路.*公园下车.*步行约 361 米/);
 assert.match(result,/14:31.*15:00.*29 分钟余量/);
 assert.match(result,/换乘 1 次.*总步行约 611 米.*票价 4 元/);
 assert.match(result,/高德地图估算.*北京时间/);
 assert.doesNotMatch(result,/9号线|肯定|F出口/);
});
test('缺信息时不虚构班次、换乘、余量或降级后的公交路线',()=>{
 const ask=(result,time='14:00')=>groundTransitAnswer({text,answer,routes:[{from,to,mode:'transit',result,time}]});
 const missing=ask({source:'amap',minutes:60});
 assert.match(missing,/赶不上 15:00 前到/);
 assert.match(missing,/公交线路和上下车站待确认.*\n换乘次数未知，总步行距离未知/);
 assert.doesNotMatch(missing,/无需换乘|9号线|0 分钟余量/);
 assert.match(ask({source:'amap',minutes:30},'23:50'),/次日 00:20/);
 assert.match(ask({source:'sample',minutes:30}),/示例/);
 const walking=ask({source:'amap',transport:'walking',switchedFrom:'transit',minutes:9,details:{summary:'沿东路步行'}});
 assert.match(walking,/按步行估算。沿东路步行/);
 assert.doesNotMatch(walking,/9号线|换乘|等车/);
});
test('普通行程保留原答复，不把一次公交查询当成完整攻略',()=>{
 const route={from,to,mode:'transit',result:{source:'amap',minutes:30}};
 for(const [question,routes] of [[text,[]],[text,[route,route]],[text+'顺便推荐个餐厅',[route]],[text,[{...route,mode:'walking'}]]]){
  assert.equal(groundTransitAnswer({text:question,answer,routes}),answer);
 }
});
test('对话工具循环把地铁站点和首尾步行同时传给模型与实际回复',async()=>{
 const {MockLanguageModelV3}=await import('ai/test');
 const {runInspirationChat}=await import('../lib/agent/inspiration.js');
 const {routeDetails}=await import('../lib/route-details.js');
 const details=routeDetails({segments:[{walking:{distance:80},bus:{buslines:[ride('3号线','东站','珠江新城')]}},{walking:{distance:400}}]},'transit');
 let step=0;
 const model=new MockLanguageModelV3({doGenerate:async options=>{
  step++;
  if(step===2)assert.match(JSON.stringify(options.prompt),/珠江新城下车/);
  return {content:step===1?[{type:'tool-call',toolName:'estimate_route',toolCallId:'check-transit',input:JSON.stringify(query)}]:[{type:'text',text:answer}],
   finishReason:{unified:step===1?'tool-calls':'stop'},usage:{inputTokens:{total:20},outputTokens:{total:10}},warnings:[]};
 }});
 const provider={search:async query=>[from,to].filter(p=>p.name===query),route:async()=>({details,source:'amap',minutes:31})};
 const result=await runInspirationChat({text,places:[from,to],provider,model,config:{model:'fixture'}});
 assert.equal(step,2);
 assert.match(result.text,/步行约 80 米.*东站上车.*3号线.*珠江新城下车.*步行约 400 米/);
 assert.match(result.text,/无需换乘/);
 assert.doesNotMatch(result.text,/F出口/);
});
