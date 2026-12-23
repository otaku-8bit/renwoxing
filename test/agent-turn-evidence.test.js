import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MockLanguageModelV3} from 'ai/test';
import {createAgentService} from '../lib/agent/service.js';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
import {chinaDate} from '../lib/agent/weather.js';
import {forecastEvidence,groundForecast,groundAction,groundHours} from '../lib/agent/turn-evidence.js';

test('天气卡维持数值，工具逐日带百分号，零值、缺值与跨城市不混用',()=>{
 const card={city:'广州',days:[{date:'2026-12-23',rain:0},{date:'2026-12-24',rain:12},{date:'2026-12-25',rain:null}]};
 const data=forecastEvidence(card);
 assert.deepEqual(data.days.map(row=>row.maxPrecipitationProbability),['0%','12%',null]);
 assert.ok(!('rain' in data.days[1]));
 assert.equal(card.days[1].rain,12);
 assert.match(groundForecast('预计降雨 12 毫米。',[card],'今天下雨吗？'),/最高降水概率 0%/);
 assert.match(groundForecast('降雨概率 95%。',[card],'明天呢？'),/最高降水概率 12%/);
 assert.doesNotMatch(groundForecast('降水量 12 mm。',[card],'后天呢？'),/12|%|mm/);
 assert.doesNotMatch(groundForecast('降水量 12 mm。',[card,{...card,city:'深圳'}],'明天呢？'),/12|%|mm/);
 assert.equal(groundForecast('带 35 mm 镜头。',[card],'下雨怎么拍？'),'带 35 mm 镜头。');
});

test('只试算与可采用草稿的提示由当轮工具结果决定',()=>{
 const prior='采用后如有变化，界面里会留一张新计划，原来的安排还会保留。';
 assert.doesNotMatch(groundAction(prior,{draft:true}),/界面里会留/);
 assert.doesNotMatch(groundAction(prior,{previewOnly:true}),/新计划|试算/);
 const actual=groundAction('全程 2 小时。这只是试算，现有行程没有改动。',{preview:true});
 assert.match(actual,/全程 2 小时。.*只做了试算/s);
 assert.equal(actual.match(/试算/g).length,1);
 assert.doesNotMatch(groundAction('现有行程里的两个站点我都原样留着，没有保存任何改动。',{preview:true}),/原样/);
 assert.match(groundAction('花城广场已取消。',{draft:true}),/^以下是草稿，还没生效。/);
 assert.match(groundAction('采用公交更快。',{preview:true}),/采用公交更快/);
 assert.equal(groundAction('已保存个人偏好。',{previewOnly:true}),'已保存个人偏好。');
});

test('天气与试算、草稿共用真实 SDK 工具循环，错误操作承诺和错误单位不带入下轮',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('create table deleted_plans(id text);create table relationships(id text,body text)');
 const provider=createProvider({key:''});
 const date=chinaDate(Date.now()+86400000);
 const plan={...await createPlan({origin:samplePlaces[0],city:'广州市',date,startTime:'09:00',endTime:'21:00',
   transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[samplePlaces[1]],companions:[],returnHome:false},provider),version:1};
 const answer=part=>({content:[part],finishReason:{unified:part.type==='text'?'stop':'tool-calls'},
   usage:{inputTokens:{total:1},outputTokens:{total:1}},warnings:[]});
 const call=(toolName,input)=>answer({type:'tool-call',toolCallId:crypto.randomUUID(),toolName,input:JSON.stringify(input)});
 const say=text=>answer({type:'text',text});
 const spec={summary:'试一下',days:[{date,items:[{placeId:samplePlaces[1].id,duration:120}]}]};
 const model=new MockLanguageModelV3({doGenerate:[
  call('get_weather',{city:'广州'}),call('preview_itinerary',spec),
  say('降水量约 12 mm。停留 120 分钟来得及。我已保存。'),
  call('propose_itinerary',spec),say('采用后如有变化，界面里会留一张新计划，原来的安排还会保留。'),
  call('propose_itinerary',{...spec,preview:true}),say('已生成草稿。')
 ]});
 const svc=createAgentService({db,dataDir:'/nonexistent-rwx-evidence',getPlan:()=>plan,getRun:()=>null,
  weatherFetch:async()=>Response.json({daily_units:{temperature_2m_min:'°C',temperature_2m_max:'°C',precipitation_probability_max:'%'},
   daily:{time:[date],precipitation_probability_max:[12]}}),provider:()=>provider,modelFactory:()=>model,
  env:{AGENT_API_KEY:'fixture',AGENT_BASE_URL:'http://localhost:9/v1',AGENT_MODEL:'fixture'}});
 const {id}=svc.open('plan');
 const send=text=>svc.message(id,{text,requestId:crypto.randomUUID()});
 const preview=await send('明天广州会不会下雨？只试算时间能不能放得下，不要改行程。');
 const first=preview.history.at(-1);
 assert.match(first.text,/最高降水概率 12%.*120 分钟.*只做了试算/s);
 assert.equal(first.weather[0].days[1].rain,12);
 assert.ok(!preview.proposal);
 const draft=await send('给我一份可采用的草稿，第一站改成120分钟。');
 assert.match(draft.history.at(-1).text,/尚未生效|还没生效/);
 assert.match(draft.history.at(-1).text,/采用到当前行程.*另存为新计划/);
 const trial=await send('再排一版看看');
 assert.match(trial.history.at(-1).text,/只做了试算/);
 assert.equal(trial.proposal.id,draft.proposal.id);
 const context=JSON.stringify(model.doGenerateCalls.at(-1).prompt);
 assert.match(context,/maxPrecipitationProbability/);
 assert.doesNotMatch(context,/12 mm|我已保存|界面里会留/);
 assert.equal(plan.version,1);
});

test('营业待核实时仅校正没有依据的开放承诺和时间冲突，保留提醒与其他建议',()=>{
 const schedule={stops:[{name:'博物馆',begin:'14:15',leave:'16:15'}],issues:['博物馆 营业时间待核实']};
 const input='时间放得下（只做试算，没动你的行程）。周四开放没问题，但 17:00 清馆可能截断这 120 分钟。门票费用未知。';
 const text=groundHours(groundAction(input,{preview:true}),schedule);
 assert.doesNotMatch(text,/开放没问题|截断/);
 assert.equal(text.match(/试算/g).length,1);
 assert.match(text,/时间放得下。.*核实.*16:15.*45 分钟.*门票费用未知/);
 assert.match(groundHours('风险主要在 17:00 清馆会不会打断你 120 分钟的参观。',schedule),/45 分钟/);
 assert.match(groundHours('正常开放。',schedule),/需核实/);
 assert.match(groundHours('16:00 闭馆可能影响参观。',schedule),/可能影响/);
 assert.match(groundHours('可以参观。',schedule),/营业时间待核实/);
 assert.equal(groundHours(input,{...schedule,issues:[]}),input);
});
