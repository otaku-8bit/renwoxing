import test from 'node:test';
import assert from 'node:assert/strict';
import {MockLanguageModelV3} from 'ai/test';
import {buildPurposeInstructions, travelPurposes} from '../lib/agent/travel-purpose.js';
import {compactForModel,createInspirationTools,runInspirationChat} from '../lib/agent/inspiration.js';

test('分别识别就餐、景点、看展、演出及混合目的，保留用户先后顺序',()=>{
 assert.deepEqual(travelPurposes('现在想去吃饭'),['food']);
 assert.deepEqual(travelPurposes('我想去景点'),['attraction']);
 assert.deepEqual(travelPurposes('去省博看展，吃完午饭去江边散步'),['museum','food','walk']);
 assert.deepEqual(travelPurposes('不想看演出，博物馆附近找家粤菜馆'),['food']);
 assert.deepEqual(travelPurposes('先找家咖啡馆，顺便逛市集，晚上看场音乐会'),['cafe','shopping','show']);
 assert.deepEqual(travelPurposes('我想去公园赏花'),['outdoor']);
});

test('只给当前目的相关规则；追问沿用最近用户选择',()=>{
 const history=[{role:'user',text:'想找一家火锅店'},{role:'assistant',text:'还可以看看演出和市集。'}];
 assert.match(buildPurposeInstructions('再近一点',{history}),/具体分店/);
 assert.doesNotMatch(buildPurposeInstructions('再近一点',{history}),/场次|集市/);
 assert.match(buildPurposeInstructions('改去徒步',{history}),/步道/);
 assert.doesNotMatch(buildPurposeInstructions('改去徒步',{history}),/具体分店/);
 assert.equal(buildPurposeInstructions('早上几点出发',{history}),'');
 assert.match(buildPurposeInstructions('展览后顺便喝咖啡'),/主次、先后/);
});

function replyModel(onRequest){
 return new MockLanguageModelV3({doGenerate:async request=>{
  onRequest(request);
  return {content:[{type:'text',text:'有一个关键条件需要先核对。'}],finishReason:{unified:'stop'},warnings:[],usage:{inputTokens:{total:20},outputTokens:{total:10}}};
 }});
}

test('明确吃饭直接调用有地图能力的灵感助手；询问馆区事实不创建方案卡',async()=>{
 for(const [text,rule,offersPlan] of [['附近找家粤菜馆，人均100元','当餐供餐时段',true],['省博的特展需要预约吗？','最后入馆',false],['看完演出想找个地方吃饭','混合安排',true]]){
  let calls=0;
  const model=replyModel(req=>{
   calls++;
   assert.match(req.prompt[0].content,new RegExp(rule));
   assert.match(req.prompt[0].content,/当前城市：广州/);
   assert.equal(req.tools.some(t=>t.name==='present_plans'),offersPlan);
   assert.ok(req.tools.some(t=>t.name==='search_places'));
  });
  const result=await runInspirationChat({text,city:'广州',model,config:{model:'fixture'}});
  assert.equal(result.ask,null);assert.equal(calls,1);
 }
});

test('营业查询保留时段和日期；餐馆可明确早午晚餐，旧地点编号仍有效',async()=>{
 const p=compactForModel({name:'某馆',hours:'09:00-12:00，14:00-19:00，18:00停止入馆',hoursDate:'2026-12-10'});
 assert.match(p.hours,/停止入馆/);assert.equal(p.hoursDate,'2026-12-10');
 let plans;
 const tools=createInspirationTools({seed:[{key:'a',name:'餐厅甲',art:'food'},{key:'b',name:'饭店乙',typeLabel:'中餐厅'},{key:'c',name:'河边步道',typeLabel:'公园'}],onPlans:value=>plans=value});
 const input={plans:[{title:'午后',stops:[{ref:1,mealPeriod:'lunch'},2,{ref:3,mealPeriod:'dinner'}]}]};
 assert.ok(tools.present_plans.inputSchema.safeParse(input).success);
 await tools.present_plans.execute(input);
 assert.deepEqual(plans[0].stops.map(s=>s.mealPeriod),['lunch','any',undefined]);
});

test('换乘、行李和无障碍仅在本次需要时加入',()=>{
 const text=buildPurposeInstructions('坐轮椅，带大箱子，晚上要赶高铁');
 assert.match(text,/检票停止/);assert.match(text,/取回时限/);assert.match(text,/整段无台阶/);
 assert.doesNotMatch(buildPurposeInstructions('去吃点本地菜'),/航站楼|取回时限|整段无台阶/);
});

test('只有城市时不能把全城候选当成附近；用户已给公开地标时可就近查',()=>{
 const nearby=buildPurposeInstructions('想找一家省博附近的粤菜馆');
 assert.match(nearby,/只有城市/);assert.match(nearby,/公开地标/);assert.match(nearby,/忌口/);
 assert.doesNotMatch(nearby,/闭馆和最后入馆/);
});
