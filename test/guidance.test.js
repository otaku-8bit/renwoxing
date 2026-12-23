import test from 'node:test';
import assert from 'node:assert/strict';
import {MockLanguageModelV3} from 'ai/test';
import {runInspirationChat, MODE_LABELS} from '../lib/agent/inspiration.js';
import {STYLE_QUESTION, pickMode} from '../lib/agent/scenes.js';
import {buildTravelInstructions} from '../lib/agent/prompts.js';

async function chat(input, reply='先安排一次轻松的碰面，后面留白。') {
 const requests=[];
 const model = new MockLanguageModelV3({doGenerate:async request=>{
  requests.push(request);
  return {content:[{type:'text',text:reply}],finishReason:{unified:'stop'},warnings:[],
   usage:{inputTokens:{total:100},outputTokens:{total:20}}};
 }});
 const result = await runInspirationChat({...input,model,config:{model:'fixture'}});
 assert.equal(requests.length,1);
 assert.equal(result.ask,null);
 return {result,system:requests[0].prompt[0].content,tools:requests[0].tools.map(t=>t.name)};
}

test('纯泛问仍有三个选项，没主意和补充片区都可以直接往下聊',async()=>{
 const first=await runInspirationChat({text:'想出去玩'});
 assert.deepEqual(first.ask,MODE_LABELS);
 const history=[{role:'user',text:'想出去玩'},{role:'assistant',text:first.text}];
 const next=await chat({history,text:'我也不知道，你帮我想想吧'},'先选回程方便的一片，在哪个区碰头？');
 assert.match(next.system,/别让人再选玩法/);
 assert.ok(next.tools.includes('search_places') && next.tools.includes('estimate_route'));
 assert.ok(next.tools.includes('present_plans') && !next.tools.includes('propose_itinerary'));
 await chat({history:[...history,{role:'user',text:'我也不知道'},{role:'assistant',text:next.result.text}],text:'广州荔湾'});
 assert.equal(pickMode({text:'第二个',history}),'quiet');
 assert.equal(pickMode({text:'都给我看看',history}),'all');
});

test('初次约会不自动套仪式感，用户主动选的仪式感依然有效',async()=>{
 const {system}=await chat({text:'第一次约会，我很紧张，想知道要不要送花'});
 assert.match(system,/第一次约会可以/);
 assert.match(system,/不把购买当任务/);
 assert.match(system,/截图给对方/);
 assert.doesNotMatch(system,/按「有点仪式感」写/);
 assert.equal(pickMode({text:'约会想有点仪式感'}),'ritual');
});

test('模型重复玩法题时就地给出方向，不编地点，不再发请求',async()=>{
 const history=[{role:'user',text:'周末想带妈妈出去，她走不远'},{role:'assistant',text:STYLE_QUESTION}];
 for(const repeat of [STYLE_QUESTION,'想怎么过？出去逛还是安静待着？']){
  const {result,system}=await chat({history,text:'没有想法'},repeat);
  assert.match(system,/能否中途折返/);
  assert.match(result.text,/入口/);
  assert.doesNotMatch(result.text,/想怎么过|安静待着/);
  assert.deepEqual(result.plans,[]);
 }
});

test('已知场合分别给建议，明确查事实不插入生活建议或创建方案',async()=>{
 assert.match((await chat({text:'明晚和朋友出去玩'})).system,/分批到/);
 assert.match((await chat({text:'周末一个人，没什么想法'})).system,/不把独处当成孤单/);
 const fact=await chat({text:'跟朋友去省博，需要预约吗？'},'暂时没有查到适用日期的预约说明。');
 assert.ok(!fact.tools.includes('present_plans'));
 assert.doesNotMatch(fact.system,/别让人再选玩法/);
});

test('行程助手共享当轮引导，不覆盖只读试算、记忆管理和回顾',()=>{
 const base={text:'第一次约会，该怎么安排',context:[],profiles:[],filmPicks:[],sources:[],candidates:[]};
 assert.match(buildTravelInstructions(base),/第一次约会可以/);
 for(const extra of [{ended:true},{previewOnly:true},{memoryChange:{add:['喜欢看展']}},{text:'需要预约吗？'}]){
  assert.doesNotMatch(buildTravelInstructions({...base,...extra}),/第一次约会可以|别让人再选玩法/);
 }
});

test('改口后保留时间和预算，不沿用之前的同行建议；少走路不是强制切换玩法',async()=>{
 const history=[{role:'user',text:'周末和女友去约会，预算200元'}];
 const {system}=await chat({history,text:'改成我一个人去，想轻松点',who:'couple'});
 assert.match(system,/不把独处当成孤单/);
 assert.match(system,/用户提到了钱/);
 assert.match(system,/用户提到了时间/);
 assert.doesNotMatch(system,/截图给对方|同行：约会|按「安静待着」写/);
 const current=await chat({text:'周末带妈妈出去玩，需要少走路'});
 assert.match(current.system,/能否中途折返/);
 assert.doesNotMatch(current.system,/按「安静待着」写/);
});

test('请求帮忙做决定仍可查地点、提交方案卡，未查到的地点不能被写入',async()=>{
 let calls=0;
 const provider={search:async()=>[{name:'测试展馆',id:'BTEST',location:[113.3,23.1],city:'广州'}]};
 const model=new MockLanguageModelV3({doGenerate:async request=>{
  calls++;
  let part;
  if(calls===1) part={type:'tool-call',toolCallId:'s',toolName:'search_places',input:JSON.stringify({query:'展馆'})};
  if(calls===2) {
   assert.ok(request.tools.some(t=>t.name==='present_plans'));
   assert.match(request.prompt[0].content,/在写正文前先调用 present_plans/);
   part={type:'tool-call',toolCallId:'p',toolName:'present_plans',input:JSON.stringify({plans:[{title:'看展',stops:['测试展馆','未查到的地方']}]})};
  }
  if(calls===3)part={type:'text',text:'先去测试展馆，结束后再看看要不要继续。'};
  assert.ok(part);
  return {content:[part],finishReason:{unified:part.type==='text'?'stop':'tool-calls'},warnings:[],
   usage:{inputTokens:{total:100},outputTokens:{total:20}}};
 }});
 const result=await runInspirationChat({text:'明天第一次约会，没头绪，你定吧',city:'广州',provider,model,config:{model:'fixture'}});
 assert.equal(calls,3);
 assert.deepEqual(result.plans[0].stops.map(stop=>stop.placeId),['BTEST']);
 assert.match(result.text,/测试展馆/);
});

test('改成陪长辈保留总额和时间，天气按需提供，旧同行身份不延续',async()=>{
 const history=[{role:'user',text:'第一次约会，下午三点到六点，两个人总共两百'}];
 const weather={forecast:async()=>({status:'unavailable'})};
 const {system,tools}=await chat({text:'那如果改成陪爸妈去呢？妈妈膝盖不好',history,city:'广州',who:'couple',weather});
 assert.match(system,/15:00–18:00.*合计 200 元/);assert.match(system,/下车点/);
 assert.doesNotMatch(system,/截图给对方|同行：约会|第一次约会可以/);
 assert.ok(!tools.includes('get_weather'));
 const mixed=await chat({text:'明天怕下雨，能安排一次室内约会吗？',weather,city:'广州'});
 for(const name of ['get_weather','estimate_route','search_places','present_plans'])assert.ok(mixed.tools.includes(name));
});
