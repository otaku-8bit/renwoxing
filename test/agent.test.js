import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {MockLanguageModelV3} from 'ai/test';
import {createAgentService} from '../lib/agent/service.js';
import {preferencesBrief} from '../lib/interests.js';
import {createAgentConfig} from '../lib/agent/config.js';
import {prepareProposal,createTravelTools,compactPlace} from '../lib/agent/tools.js';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
const provider=createProvider({key:''});
const req={origin:samplePlaces[0],city:'广州市',date:'2026-10-05',endDate:'2026-10-06',startTime:'14:00',endTime:'21:30',transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[samplePlaces[1],samplePlaces[2]],companions:[],returnHome:false};
const spec=(id=samplePlaces[1].id)=>({summary:'示例草稿',days:[{date:req.date,items:[{placeId:id,duration:60,transport:'walking'}]}]});
const result=content=>({content,finishReason:{unified:content[0].type==='tool-call'?'tool-calls':'stop',raw:undefined},usage:{inputTokens:{total:1},outputTokens:{total:1}},warnings:[]});
const call=(toolName,input)=>result([{type:'tool-call',toolCallId:crypto.randomUUID(),toolName,input:JSON.stringify(input)}]);
const say=text=>result([{type:'text',text}]);
async function fixture(t,steps){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'travel-agent-test-')),db=new DatabaseSync(':memory:');
 db.exec('create table plans(id text primary key,created_at text,body text);create table deleted_plans(id text);create table relationships(id text,body text);create table plan_history(id text,version integer,body text,primary key(id,version))');
 const plan={...await createPlan(req,provider),version:1};db.prepare('insert into plans values(?,?,?)').run('plan','now',JSON.stringify(plan));
 const getPlan=id=>{const r=db.prepare('select body from plans where id=?').get(id);return r&&JSON.parse(r.body);};
 const model=new MockLanguageModelV3({doGenerate:steps}),env={AGENT_API_KEY:'private-fixture-key',AGENT_BASE_URL:'http://localhost:9876/v1',AGENT_MODEL:'fixture'};
 let running=false,runOverride=null;
 const args={db,dataDir:dir,getPlan,getRun:()=>runOverride??(running?{}:null),provider:()=>provider,modelFactory:()=>model,env};const svc=createAgentService(args);
 t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
 return {svc,db,plan,model,getPlan,args,setRunning:v=>running=v,setRun:r=>{runOverride=r;}};
}
test('Agent: real SDK tool loop creates only a draft, persists context, adopts once and keeps undo',async t=>{
 const f=await fixture(t,[call('read_plan',{}),call('remember_context',{notes:['少走路']}),call('propose_itinerary',spec()),say('已生成演示草稿。')]);
 const s=f.svc.open('plan');const done=await f.svc.message(s.id,{text:'安排第一天',requestId:'one'});
 assert.equal(done.history.at(-1).error,undefined);assert.ok(done.proposal,JSON.stringify(done));assert.equal(f.model.doGenerateCalls.length,4);assert.equal(f.getPlan('plan').stops.length,0);assert.deepEqual(done.context,['少走路']);
 const reopened=createAgentService(f.args).open('plan');assert.equal(reopened.id,s.id);assert.deepEqual(reopened.context,['少走路']);
 await f.svc.message(s.id,{text:'安排第一天',requestId:'one'});assert.equal(f.model.doGenerateCalls.length,4);
 const adopted=await f.svc.apply(s.id,{proposalId:done.proposal.id});assert.equal(adopted.plan.version,2);assert.equal(adopted.plan.stops.length,1);assert.equal(adopted.plan.workspace.pool.length,1);
 assert.equal((await f.svc.apply(s.id,{proposalId:done.proposal.id})).plan.version,2);assert.equal(JSON.parse(f.db.prepare('select body from plan_history').get().body).stops.length,0);
});
test('Agent: manual changes, active trips and deleted plans reject stale adoption',async t=>{
 const f=await fixture(t,[call('propose_itinerary',spec()),say('草稿')]);const s=f.svc.open('plan');const done=await f.svc.message(s.id,{text:'安排',requestId:'one'});
 f.setRunning(true);await assert.rejects(()=>f.svc.apply(s.id,{proposalId:done.proposal.id}),/已经开始/);f.setRunning(false);
 f.db.prepare('update plans set body=?').run(JSON.stringify({...f.plan,version:2}));await assert.rejects(()=>f.svc.apply(s.id,{proposalId:done.proposal.id}),/最新版本/);
 f.db.prepare('insert into deleted_plans values(?)').run('plan');assert.throws(()=>f.svc.get(s.id),/已删除/);
});
test('Agent: save as new keeps the original plan unchanged',async t=>{
 const f=await fixture(t,[call('propose_itinerary',spec()),say('草稿')]);const s=f.svc.open('plan');const done=await f.svc.message(s.id,{text:'安排',requestId:'one'});const copied=await f.svc.apply(s.id,{proposalId:done.proposal.id,asNew:true});assert.notEqual(copied.plan.id,'plan');assert.equal(copied.plan.version,1);assert.equal(f.getPlan('plan').stops.length,0);
});
test('Agent: hallucinated places, invalid dates and moving locked items cannot become drafts',async t=>{
 const f=await fixture(t,[]);await assert.rejects(()=>prepareProposal(f.plan,spec('invented'),{},[],provider),/尚未查询/);
 const bad=spec();bad.days[0].date='2030-01-01';await assert.rejects(()=>prepareProposal(f.plan,bad,{},[],provider),/范围内/);
 const p=(await prepareProposal(f.plan,spec(),{},[],provider)).plan,edit=spec();edit.days[0].items[0].duration=90;await assert.rejects(()=>prepareProposal(p,edit,{},[samplePlaces[1].id],provider),/锁定/);assert.equal(p.workspace.days[0].items[0].duration,60);
});
test('Agent: tool connection probe actually invokes SDK tools',async t=>{
 const f=await fixture(t,[call('connection_check',{})]);assert.equal((await f.svc.testConnection()).ok,true);
 const g=await fixture(t,[say('cannot call tools')]);await assert.rejects(()=>g.svc.testConnection(),/工具调用/);
});
test('Agent: cancel unlocks session and leaks no provider errors',async t=>{
 const f=await fixture(t,async options=>new Promise((resolve,reject)=>options.abortSignal.addEventListener('abort',()=>reject(Error('private-fixture-key')),{once:true})));
 const s=f.svc.open('plan'),pending=f.svc.message(s.id,{text:'安排',requestId:'one'});await new Promise(r=>setTimeout(r,30));assert.equal(f.svc.get(s.id).busy,true);await assert.rejects(()=>f.svc.message(s.id,{text:'重复',requestId:'two'}),/上一条/);f.svc.stop(s.id);const done=await pending;assert.equal(done.busy,false);assert.match(done.history.at(-1).text,/已停止/);assert.ok(!JSON.stringify(done).includes('private-fixture-key'));assert.equal(f.getPlan('plan').version,1);
});
test('Agent: research failure is explicit and secrets stay out of tool output',async t=>{
 const f=await fixture(t,[]);const tools=createTravelTools({plan:f.plan,session:{candidates:{},sources:[]},provider,research:async()=>{throw Error('URL contains private-fixture-key');},onEvent:()=>{}});const response=await tools.research_web.execute({query:'查询'});assert.match(response.error,/查询未完成/);assert.ok(!JSON.stringify(response).includes('private-fixture-key'));
});
test('Agent: settings preserve blank keys, explicit clear, local permissions and no public secrets',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agent-config-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const env={AMAP_WEB_KEY:'env-secret'},c=createAgentConfig(dir,env);
 const publicData=c.update({baseURL:'http://localhost:1234/v1',model:'model',apiKey:'private-key'});assert.equal(publicData.ready,true);assert.ok(!JSON.stringify(publicData).includes('private-key'));c.update({apiKey:''});assert.equal(c.get().apiKey,'private-key');c.update({clearSecrets:['amapWebKey']});assert.equal(env.AMAP_WEB_KEY,'');assert.equal(fs.statSync(path.join(dir,'agent-settings.json')).mode&0o777,0o600);assert.throws(()=>c.update({clearSecrets:'apiKey'}),/格式/);assert.throws(()=>c.update({baseURL:'http://untrusted.example/v1'}),/HTTPS/);
});
test('Agent: another round receives latest plan and complete previous tool context',async t=>{
 const f=await fixture(t,[call('read_plan',{}),say('已读取'),say('根据最新版本回答')]);const s=f.svc.open('plan');await f.svc.message(s.id,{text:'看看安排',requestId:'one'});f.db.prepare('update plans set body=?').run(JSON.stringify({...f.plan,version:2}));await f.svc.message(s.id,{text:'现在呢',requestId:'two'});const prompt=JSON.stringify(f.model.doGenerateCalls.at(-1).prompt);assert.ok(prompt.includes('当前版本：2'));assert.ok(prompt.includes('排程状态'));assert.ok(prompt.includes('read_plan'));assert.ok(prompt.includes('看看安排'));
});
test('Agent: upstream duration changes may not shift a locked later item',async t=>{
 const f=await fixture(t,[]),first=spec();first.days[0].items.push({placeId:samplePlaces[2].id,duration:60,transport:'walking'});const p=(await prepareProposal(f.plan,first,{},[],provider)).plan; first.days[0].items[0].duration=100;await assert.rejects(()=>prepareProposal(p,first,{},[samplePlaces[2].id],provider),/排得更晚/);
});
test('Agent: four-tier locks bind proposals even without the assistant checkbox',async t=>{
 const f=await fixture(t,[]);const p1=(await prepareProposal(f.plan,spec(),{},[],provider)).plan;
 /* 必去点位：拿不掉，停留时长 AI 说了不算 */
 p1.workspace.days[0].items[0].mustGo=true;
 await assert.rejects(()=>prepareProposal(p1,{summary:'删掉必去',days:[{date:req.date,items:[]}]},{},[],provider),/必去点位/);
 const keep=(await prepareProposal(p1,{summary:'改停留',days:[{date:req.date,items:[{placeId:samplePlaces[1].id,duration:120}]}]},{},[],provider)).plan;
 assert.equal(keep.workspace.days[0].items[0].duration,60);
 /* 守时点位：先把固定开始排进行程（编排会照着排），再验证推不晚、提得早 */
 delete p1.workspace.days[0].items[0].mustGo;
 const pinned=(await prepareProposal(p1,{summary:'钉时间',days:[{date:req.date,items:[{placeId:samplePlaces[1].id,duration:60,fixedStart:'15:00'}]}]},{},[],provider)).plan;
 pinned.workspace.days[0].items[0].lock='time';
 const late=(await prepareProposal(pinned,{summary:'推晚',days:[{date:req.date,items:[{placeId:samplePlaces[1].id,duration:60,fixedStart:'19:00'}]}]},{},[],provider)).plan;
 assert.equal(late.workspace.days[0].items[0].fixedStart,'15:00');
 const early=(await prepareProposal(pinned,{summary:'提前',days:[{date:req.date,items:[{placeId:samplePlaces[1].id,duration:60,fixedStart:'14:30'}]}]},{},[],provider)).plan;
 assert.equal(early.workspace.days[0].items[0].fixedStart,'14:30');
 /* 锁定点位：不勾助手面板的锁定也全保护（时间、停留被改回原值） */
 early.workspace.days[0].items[0].lock='all';
 const stiff=(await prepareProposal(early,{summary:'改锁定',days:[{date:req.date,items:[{placeId:samplePlaces[1].id,duration:90,fixedStart:'20:00'}]}]},{},[],provider)).plan;
 assert.equal(stiff.workspace.days[0].items[0].duration,60);
 assert.equal(stiff.workspace.days[0].items[0].fixedStart,'14:30');
});
test('Agent: actual search, nearby, detail and route tools use provider data only',async t=>{
 const f=await fixture(t,[]),session={candidates:{},sources:[],lockedIds:[]},tools=createTravelTools({plan:f.plan,session,provider,research:async()=>[],onEvent:()=>{}});
 const found=await tools.search_places.execute({query:'咖啡',category:'coffee'});assert.ok(found.items.length>0);assert.equal(found.source,'sample');assert.ok(session.candidates[found.items[0].id]);
 const nearby=await tools.nearby_places.execute({centerId:samplePlaces[0].id,radiusKm:10,category:'coffee'});assert.ok(nearby.items.length>0);
 const detail=await tools.place_detail.execute({id:found.items[0].id});assert.equal(detail.id,found.items[0].id);
 const route=await tools.estimate_route.execute({fromId:samplePlaces[0].id,toId:found.items[0].id,transport:'walking',date:req.date,time:'14:00'});assert.equal(route.source,'sample');assert.ok(route.minutes>0);
 const unknown=await tools.estimate_route.execute({fromId:'invented',toId:found.items[0].id,transport:'walking',date:req.date,time:'14:00'});assert.equal(unknown.error,'请先查询出发和到达地点');
 const invalidDate=await tools.estimate_route.execute({fromId:samplePlaces[0].id,toId:found.items[0].id,transport:'walking',date:'1999-01-01',time:'14:00'});assert.equal(invalidDate.error,'请选择行程内的日期和有效时间');
});
test('Agent: DeepSeek effort and connection probe settings are scoped to official endpoint',async()=>{
 const {modelSettings,createConfiguredModel}=await import('../lib/agent/model.js');const c={baseURL:'https://api.deepseek.com',model:'deepseek-v4-pro',reasoningEffort:'max',deepThinking:true};
 assert.equal(modelSettings(c).providerOptions.configuredModel.reasoningEffort,'max');assert.equal(modelSettings(c,{probe:true}).providerOptions.configuredModel.thinking.type,'disabled');assert.equal(modelSettings({...c,baseURL:'https://example.com'}).providerOptions,undefined);
 assert.equal(createConfiguredModel({...c,apiKey:'test-only'}).modelId,'deepseek-v4-pro');
});

test('Agent: default Flash skips thinking; explicit deep turn uses Pro and does not change next turn',async t=>{
 const {configForTurn,modelSettings}=await import('../lib/agent/model.js');const c={baseURL:'https://api.deepseek.com',model:'deepseek-flash',reasoningEffort:'max'};
 assert.equal(configForTurn(c).model,'deepseek-flash');assert.equal(modelSettings(configForTurn(c)).providerOptions.configuredModel.thinking.type,'disabled');assert.equal(configForTurn(c,true).model,'deepseek-v4-pro');assert.equal(modelSettings(configForTurn(c,true)).providerOptions.configuredModel.thinking.type,'enabled');assert.equal(configForTurn(c).model,'deepseek-flash');assert.throws(()=>configForTurn({...c,baseURL:'https://example.com'},true),/尚未配置/);
 /* Key 从这一版起跟着「哪一家」走（fixture 的环境变量是 localhost，不算 DeepSeek），
    所以要显式把 Key 记到 DeepSeek 名下 —— 否则服务端会认为没配。 */
 const f=await fixture(t,[say('深度回复'),say('快速回复')]);f.svc.config.update({provider:'deepseek',baseURL:c.baseURL,model:c.model,apiKey:'test-only'});const s=f.svc.open('plan');const deep=await f.svc.message(s.id,{text:'深入安排',requestId:'one',deepThinking:true});assert.equal(deep.history.at(-1).model,'deepseek-v4-pro');const fast=await f.svc.message(s.id,{text:'谢谢',requestId:'two'});assert.equal(fast.history.at(-1).model,'deepseek-flash');assert.equal(f.model.doGenerateCalls[0].providerOptions.configuredModel.thinking.type,'enabled');assert.equal(f.model.doGenerateCalls[1].providerOptions.configuredModel.thinking.type,'disabled');await assert.rejects(()=>f.svc.message(s.id,{text:'无效',requestId:'three',deepThinking:'true'}),/选项无效/);
});

test('Agent: reference tags send only selected base profiles and never change companions',async t=>{
 const f=await fixture(t,[say('参考已选偏好'),say('已取消')]);
 const a={id:'person-a',name:'小林',kind:'person',relation:'朋友',likes:'偏好标记_安静',avoid:'避免标记_排队',description:'私密关系详情不应发送',avatar:'私密头像'};
 const b={id:'person-b',name:'小周',kind:'person',relation:'家人',likes:'偏好标记_登山',description:'另一份私密描述'};
 for(const p of [a,b])f.db.prepare('insert into relationships values(?,?)').run(p.id,JSON.stringify(p));
 const plan={...f.plan,request:{...f.plan.request,companions:[{id:a.id,name:a.name,kind:a.kind}]}};
 f.db.prepare('update plans set body=?').run(JSON.stringify(plan));
 const s=f.svc.open('plan');assert.deepEqual(s.profileIds,[a.id]);assert.equal(s.referenceProfiles[0].description,undefined);assert.equal(f.svc.profiles()[0].avatar,undefined);
 const selected=f.svc.references(s.id,{profileIds:[b.id]});assert.deepEqual(selected.profileIds,[b.id]);assert.deepEqual(createAgentService(f.args).open('plan').profileIds,[b.id]);
 await f.svc.message(s.id,{text:'参考档案',requestId:'ref-one'});
 const prompt=JSON.stringify(f.model.doGenerateCalls[0].prompt);assert.ok(prompt.includes(b.likes));assert.ok(!prompt.includes(a.likes));assert.ok(!prompt.includes(a.description));assert.ok(!prompt.includes(b.description));
 f.svc.references(s.id,{profileIds:[]});await f.svc.message(s.id,{text:'继续',requestId:'ref-two'});
 const system=f.model.doGenerateCalls[1].prompt.find(m=>m.role==='system').content;assert.ok(!system.includes(a.likes));assert.ok(!system.includes(b.likes));
 assert.deepEqual(f.getPlan('plan'),plan);assert.deepEqual(f.svc.open('plan').profileIds,[]);
 assert.throws(()=>f.svc.references(s.id,{profileIds:['missing']}),/失效/);assert.throws(()=>f.svc.references(s.id,{profileIds:'person-a'}),/失效/);
 assert.deepEqual(f.svc.open('plan',{fresh:true}).profileIds,[a.id]);
});
test('Agent: automatic profile references track daily and trip companion changes',async t=>{
 const f=await fixture(t,[]),a={id:'a',name:'甲',kind:'person'},b={id:'b',name:'乙',kind:'group'};
 for(const p of [a,b])f.db.prepare('insert into relationships values(?,?)').run(p.id,JSON.stringify(p));
 const plan=structuredClone(f.plan);plan.request.companions=[a];plan.workspace.days[0].companions=[b];f.db.prepare('update plans set body=?').run(JSON.stringify(plan));
 const s=f.svc.open('plan');assert.deepEqual(s.profileIds,['a','b']);
 plan.request.companions=[];f.db.prepare('update plans set body=?').run(JSON.stringify(plan));assert.deepEqual(f.svc.open('plan').profileIds,['b']);
 f.db.prepare('delete from relationships where id=?').run('b');assert.deepEqual(f.svc.open('plan').profileIds,[]);
});


test('Agent: opted-in social tools run in SDK; consent resets and daily attempts persist',async t=>{
 const f=await fixture(t,[call('search_social_posts',{platform:'xiaohongshu',query:'杭州 江苏菜',sort:'relevance'}),call('read_social_post',{platform:'xiaohongshu',id:'697c0eee000000000a03c308'}),say('根据测试帖子回答'),say('未开启社交检索')]);
 let requests=0;const svc=createAgentService({...f.args,socialFetch:async()=>{requests++;return new Response(JSON.stringify({code:200,data:{items:[{id:'697c0eee000000000a03c308',title:'杭州江苏菜',desc:'测试菜名'}]}}));}});
 const s=svc.open('plan');await assert.rejects(()=>svc.message(s.id,{text:'找店',requestId:'missing',socialResearch:true}),/Token/);
 svc.config.update({tikhubKey:'test-only-private'});
 const done=await svc.message(s.id,{text:'找杭州江苏菜馆',requestId:'yes',socialResearch:true});assert.ok(!done.history.at(-1).error);assert.equal(requests,2);assert.equal(done.sources.length,1);assert.equal(f.getPlan('plan').version,1);
 await svc.message(s.id,{text:'谢谢',requestId:'no'});assert.ok(!f.model.doGenerateCalls.at(-1).tools.some(t=>t.name==='search_social_posts'));assert.equal(requests,2);
 assert.ok(!JSON.stringify(f.model.doGenerateCalls).includes('test-only-private'));
 for(let i=0;i<18;i++)f.db.prepare('insert into social_usage(at) values(?)').run(new Date().toISOString());
 const restarted=createAgentService({...f.args,socialFetch:async()=>{requests++;throw Error('should not run');}});await assert.rejects(()=>restarted.testSocialConnection(),/20 次/);assert.equal(requests,2);
});

test('Agent: preserves map geography and distinguishes safe local limits from upstream secrets',async t=>{
 const f=await fixture(t,[]),session={candidates:{},sources:[],lockedIds:[]};
 const place={id:'p',name:'餐馆',city:'杭州市',district:'上城区',typeLabel:'餐饮服务 · 中餐厅',distanceKm:2,privateField:'must-not-leak'};
 const compact=compactPlace(place);assert.equal(compact.district,'上城区');assert.equal(compact.typeLabel,place.typeLabel);assert.equal(compact.distanceKm,2);assert.equal(compact.privateField,undefined);
 const limited=createTravelTools({plan:f.plan,session,provider:{search:async()=>{throw Object.assign(Error('已达到今日地图调用上限'),{safeMap:true});}},onEvent:()=>{}});
 assert.equal((await limited.search_places.execute({query:'餐馆'})).error,'已达到今日地图调用上限');
 const failing=createTravelTools({plan:f.plan,session,provider:{search:async()=>{throw Error('upstream private-key');}},onEvent:()=>{}});
 assert.ok(!(await failing.search_places.execute({query:'餐馆'})).error.includes('private-key'));
});

test('Agent: weather tool is bounded, uses shared provider and surfaces structured cards before model finishes',async t=>{
 let release,arrived;const atSecond=new Promise(r=>arrived=r),hold=new Promise(r=>release=r);
 let step=0;const f=await fixture(t,async()=>{step++;if(step===1)return call('get_weather',{city:'杭州市',province:'浙江省'});if(step===2){arrived();await hold;return say('天气组件已显示。');}return say('你好');});
 let calls=0;const now=new Date(),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const svc=createAgentService({...f.args,weatherFetch:async url=>{calls++;return Response.json(url.hostname.startsWith('geocoding')?{results:[{name:'杭州',admin1:'浙江',country_code:'CN',feature_code:'PPLA',latitude:30,longitude:120}]}:{daily_units:{temperature_2m_min:'°C',temperature_2m_max:'°C',precipitation_probability_max:'%'},daily:{time:[today],weather_code:[0],temperature_2m_min:[12],temperature_2m_max:[22],precipitation_probability_max:[0]}});}});
 const s=svc.open('plan'),waiting=svc.message(s.id,{text:'杭州天气',requestId:'weather-one'});await atSecond;
 assert.equal(svc.get(s.id).weather.length,1);assert.equal(svc.get(s.id).weather[0].days.length,7);release();const done=await waiting;
 assert.equal(done.weather.length,0);assert.equal(done.history.at(-1).weather[0].city,'杭州');assert.equal(done.history.at(-1).error,undefined);
 /* 杭州在本地行政区划表里，直接查预报就够，不再绕一次地理编码 —— 所以是 1 次。 */
 assert.equal(calls,1);assert.equal(svc.get(s.id).history.at(-1).weather.length,1);assert.equal(f.getPlan('plan').version,1);
 const next=await svc.message(s.id,{text:'你好',requestId:'weather-two'});assert.equal(calls,1);assert.equal(next.history.at(-1).weather.length,0);
});
test('Agent: weather failures retain unavailable module and cap per-turn lookups',async t=>{
 const f=await fixture(t,[]),session={candidates:{},sources:[],lockedIds:[]};let calls=0;
 const tools=createTravelTools({plan:f.plan,session,provider,onEvent:()=>{},weather:{forecast:async city=>{calls++;return {status:'unavailable',city,days:[],message:'暂时无法获取'};}}});
 await tools.get_weather.execute({city:'杭州'});await tools.get_weather.execute({city:'广州'});assert.match((await tools.get_weather.execute({city:'北京'})).error,/最多/);assert.equal(calls,2);assert.equal(session.weather.length,2);
});

test('Agent: 采用与另存为新计划都是已确认行程，不再停在草稿',async t=>{
 const f=await fixture(t,[call('propose_itinerary',spec()),say('草稿')]);
 const s=f.svc.open('plan'),done=await f.svc.message(s.id,{text:'安排第一天',requestId:'one'});
 const adopted=await f.svc.apply(s.id,{proposalId:done.proposal.id});
 assert.equal(adopted.plan.request.isDraft,false,'采用后不该还是草稿');
 assert.equal(f.getPlan('plan').request.isDraft,false,'落库的也应是已确认');
});
test('Agent: 另存为新计划直接出现在行程里，原计划不动',async t=>{
 const f=await fixture(t,[call('propose_itinerary',spec()),say('草稿')]);
 const s=f.svc.open('plan'),done=await f.svc.message(s.id,{text:'安排',requestId:'one'});
 const r=await f.svc.apply(s.id,{proposalId:done.proposal.id,asNew:true});
 assert.notEqual(r.plan.id,'plan');assert.equal(r.plan.version,1);assert.equal(r.plan.request.isDraft,false,'另存的新计划也要能出现在行程页');
 assert.equal(f.getPlan('plan').stops.length,0,'原计划不该被改动');
});
test('Agent: 某天早点出门落在「当天出发/结束」上，旅途中改的到店偏移保留',async t=>{
 const f=await fixture(t,[]);
 const first=(await prepareProposal(f.plan,spec(),{},[],provider)).plan,day=first.workspace.days[0];
 assert.ok(day.items.length);
 day.items[0]={...day.items[0],delay:15};
 const other=first.workspace.days[1].startTime;
 const input={summary:'第二天早点出门',days:[{date:day.date,startTime:'07:30',endTime:'20:00',items:day.items.map(p=>({placeId:p.id,duration:p.duration||60}))}]};
 const p=(await prepareProposal(first,input,{},[],provider)).plan;
 assert.equal(p.workspace.days[0].startTime,'07:30');
 assert.equal(p.workspace.days[0].endTime,'20:00');
 assert.equal(p.request.dailyStartTimes[day.date],'07:30','排程要按新的当天出发算');
 assert.equal(p.workspace.days[0].items[0].delay,15,'用户当场按的到店偏移不能被抹掉');
 assert.equal(p.workspace.days[1].startTime,other,'没提到的日期不动');
 assert.ok(p.stops.every(s=>s.begin>='07:30'));
});
test('Agent: 公交过近改成步行时，工具结果如实说明换了交通方式',async t=>{
 const f=await fixture(t,[]);
 const fake={...provider,mode:'amap',route:async()=>({minutes:9,distanceKm:0.62,source:'amap',transport:'walking',switchedFrom:'transit',fare:0})};
 const tools=createTravelTools({plan:f.plan,session:{candidates:{},sources:[]},provider:fake,research:async()=>[],onEvent:()=>{}});
 const r=await tools.estimate_route.execute({fromId:samplePlaces[0].id,toId:samplePlaces[1].id,transport:'transit',date:req.date,time:'14:00'});
 assert.equal(r.transport,'walking');assert.equal(r.switchedFrom,'transit');assert.equal(r.minutes,9);
 assert.equal(compactPlace({id:'x',name:'某店',delay:15}).delay,15,'到店偏移要能让模型看见');
});
test('Agent: read_plan 带上排程状态、提醒与每站的到达/离开时刻',async t=>{
 const f=await fixture(t,[]);
 const p=(await prepareProposal(f.plan,spec(),{},[],provider)).plan;
 const tools=createTravelTools({plan:p,session:{candidates:{},sources:[],lockedIds:[]},provider,research:async()=>[],onEvent:()=>{}});
 const r=await tools.read_plan.execute({});
 assert.ok(['infeasible','needs-verification','estimated-feasible'].includes(r.status));
 assert.ok(Array.isArray(r.issues));
 assert.equal(r.stops.length,1);
 assert.ok(/^\d{2}:\d{2}$/.test(r.stops[0].arrive));
 assert.ok(r.stops[0].leave>=r.stops[0].begin);
});
/* 走完的那趟，助手还得进得去：行程页点「已结束」的票 → 编排台 →「AI 助手」。
   以前按钮跟着排程一起被禁用，点不动也不报错；即使点开，消息也会被 409 挡回去。
   现在只拦「出行中」，结束后可以对话；但排程已定格，草稿仍然不能采用。 */
test('Agent: 已结束的行程可以对话，草稿不能采用',async t=>{
 const f=await fixture(t,[call('propose_itinerary',spec()),say('已生成草稿'),say('记录中未填写费用。')]);
 const s=f.svc.open('plan');
 const draft=await f.svc.message(s.id,{text:'安排第一天',requestId:'before'});
 f.setRun({status:'ended'});
 const talk=await f.svc.message(s.id,{text:'帮我回顾这趟行程',requestId:'review-one'});
 assert.equal(talk.history.at(-1).error,undefined);
 const tools=f.model.doGenerateCalls.at(-1).tools.map(tool=>tool.name);
 for(const name of ['propose_itinerary','preview_itinerary','save_backup'])assert.ok(!tools.includes(name));
 await assert.rejects(()=>f.svc.apply(s.id,{proposalId:draft.proposal.id}),/已经结束/);
});


test('首次明确问出发时刻不调用模型，后续指代仍保留对话',async t=>{
 const f=await fixture(t,[say('根据第二天的安排回答。')]),s=f.svc.open('plan');
 const input={text:'第二天几点出发？',requestId:'local'};
 const reply=await f.svc.message(s.id,input);
 assert.match(reply.history.at(-1).text,/14:00/);
 assert.equal(f.model.doGenerateCalls.length,0);
 assert.equal((await f.svc.message(s.id,input)).history.length,2);
 await f.svc.message(s.id,{text:'那天还有什么安排',requestId:'follow'});
 assert.ok(JSON.stringify(f.model.doGenerateCalls.at(-1).prompt).includes(reply.history.at(-1).text));
});

test('比较与复盘按本轮能力提供数据，已记零元与未记分别表示',async t=>{
 const f=await fixture(t,[say('可以试算。'),say('按实际记录回顾。')]);
 const svc=createAgentService({...f.args,getReviewEntries:()=>({a:{actualCost:0},b:{actualCost:null},c:{actualCost:12.5}})});
 const s=svc.open('plan');
 await svc.message(s.id,{text:'如果晚半小时出发，会错过什么？',requestId:'preview'});
 const tools=f.model.doGenerateCalls.at(-1).tools.map(tool=>tool.name);
 assert.ok(tools.includes('preview_itinerary'));assert.ok(!tools.includes('propose_itinerary'));assert.ok(!tools.includes('save_backup'));
 f.setRun({status:'ended',events:[]});
 await svc.message(s.id,{text:'这趟花了多少？',requestId:'review'});
 const system=f.model.doGenerateCalls.at(-1).prompt.find(m=>m.role==='system').content;
 assert.ok(system.includes('只做回顾'));
 const facts=JSON.parse(system.split('实际复盘记录：')[1].split('\n')[0]);
 assert.equal(facts.recordedTotal,12.5);assert.deepEqual(facts.expenses.map(x=>x.cost),[0,12.5]);assert.deepEqual(facts.visits,[]);
 assert.ok(!system.includes('本轮已授权社交攻略'));
});


test('SDK 实际收到个人口味，并依本轮的社交授权加载说明',async t=>{
 const f=await fixture(t,[say('已查看偏好'),say('可以查攻略')]);
 const interests={eat:['local'],play:['oldtown']};
 f.db.exec('create table profile(id text primary key,body text)');
 f.db.prepare('insert into profile values(?,?)').run('me',JSON.stringify({interests}));
 const s=f.svc.open('plan');
 await f.svc.message(s.id,{text:'有什么适合我的去处',requestId:'taste'});
 const system=()=>f.model.doGenerateCalls.at(-1).prompt.find(m=>m.role==='system').content;
 assert.ok(system().includes(preferencesBrief(interests,{solo:true})));assert.ok(!system().includes('旧帖标年月'));
 f.svc.config.update({tikhubKey:'test-only'});
 await f.svc.message(s.id,{text:'再看看攻略',requestId:'social',socialResearch:true});
 assert.ok(system().includes('旧帖标年月'));
});

test('本会话已勾选的锁在缺省时保留，显式清空仍可解锁',async t=>{
 const f=await fixture(t,[say('保留'),say('仍保留'),say('解锁')]),plan=(await prepareProposal(f.plan,spec(),{},[],provider)).plan;
 f.db.prepare('update plans set body=? where id=?').run(JSON.stringify(plan),'plan');
 const s=f.svc.open('plan'),id=plan.stops[0].place.id;
 for(const [requestId,fields,expected] of [['set',{lockedIds:[id]},[id]],['keep',{},[id]],['clear',{lockedIds:[]},[]]]){
  const done=await f.svc.message(s.id,{text:'看看安排',requestId,...fields});
  assert.deepEqual(done.lockedIds,expected);
 }
});

test('行程助手只加载本次目的与出行日期，地图餐饮结果保留真实价格字段',async t=>{
 const f=await fixture(t,[call('search_places',{query:'粤菜馆',category:'dinner'}),say('可按预算选店。')]);
 const places=[{id:'eat',name:'测试餐馆',typeLabel:'餐饮服务',keytag:'粤菜',costPerPerson:85,rating:4.2,source:'amap',hours:'10:00-18:00',hoursDate:'2026-10-05'}];
 const svc=createAgentService({...f.args,provider:()=>({...provider,search:async()=>places})});
 const s=svc.open('plan');await svc.message(s.id,{text:'这趟想吃饭，人均100元以内，推荐一家粤菜馆',requestId:'food'});
 const prompt=f.model.doGenerateCalls[0].prompt.find(m=>m.role==='system').content;
 assert.ok(prompt.includes('【本次出行目的】'));assert.match(prompt,/忌口/);assert.ok(!prompt.includes('以场馆、场次、开演'));
 const tools=JSON.stringify(f.model.doGenerateCalls[1].prompt.filter(m=>m.role==='tool'));
 for(const field of ['foodBudget','atOrBelow','costPerPerson','85','keytag','粤菜','hoursDate'])assert.ok(tools.includes(field),field);
});

test('助手只接收实际出行日，当前日期只在本轮生效，原句不改动',async t=>{
 const f=await fixture(t,[say('收到'),say('收到')]),s=f.svc.open('plan');
 await assert.rejects(f.svc.message(s.id,{activeDate:'2026-10-07',text:'这天下午',requestId:'x'}),/日期已经变更/);
 assert.equal(f.svc.get(s.id).history.length,0);
 const done=await f.svc.message(s.id,{activeDate:req.endDate,text:'这天下午',requestId:'focus'});
 assert.equal(done.lastCompletedRequest,'focus');assert.equal(done.history[0].text,'这天下午');
 assert.match(f.model.doGenerateCalls[0].prompt[0].content,/当前正在看 2026-10-06/);
 await f.svc.message(s.id,{activeDate:null,text:'整趟行程',requestId:'all'});
 assert.match(f.model.doGenerateCalls[1].prompt[0].content,/本轮查看整趟/);
 assert.doesNotMatch(f.model.doGenerateCalls[1].prompt[0].content,/当前正在看 2026-10-06/);
});
