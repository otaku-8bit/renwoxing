import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MockLanguageModelV3} from 'ai/test';
import {createAgentService} from '../lib/agent/service.js';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
import {createPlanRevisions} from '../lib/plan-revisions.js';
import {runTouched} from '../lib/run.js';
import {editWorkspace} from '../lib/workspace.js';

const [origin,a,b]=samplePlaces;
const date='2027-02-05',endDate='2027-02-06';
const req={origin,city:'广州市',date,endDate,startTime:'09:00',endTime:'21:00',transport:'walking',
 workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[a,b],companions:[],returnHome:false,isDraft:false};
const reply=part=>({content:[part],finishReason:{unified:part.type==='tool-call'?'tool-calls':'stop'},
 usage:{inputTokens:{total:1},outputTokens:{total:1}},warnings:[]});
const call=(toolName,input)=>reply({type:'tool-call',toolCallId:crypto.randomUUID(),toolName,input:JSON.stringify(input)});
const say=reply({type:'text',text:'测试答复'});
const propose=()=>call('propose_itinerary',{summary:'第二天安排',days:[{date:endDate,items:[{placeId:b.id,duration:60}]}]});
const names=step=>step.tools.map(x=>x.name);
const system=step=>step.prompt.find(m=>m.role==='system').content;

async function fixture(t,steps){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('create table plans(id text primary key,created_at text,body text);create table date_runs(plan_id text);create table deleted_plans(id text);create table relationships(id text,body text);create table plan_history(id text,version integer,body text,primary key(id,version))');
 const revisions=createPlanRevisions(db);
 const provider=createProvider({key:''});
 const initial=await createPlan(req,provider);
 const assigned=await editWorkspace(initial,{action:'assign',date,id:a.id},provider);
 const plan=await editWorkspace(assigned,{action:'confirm'},provider);
 db.prepare('insert into plans values(?,?,?)').run('plan','now',JSON.stringify(plan));
 const edit=await editWorkspace(plan,{action:'day',date,value:{startTime:'10:00',note:'PRIVATE_NOTE'}},provider);
 revisions.save('plan',revisions.confirmed('plan'),edit,{focusDate:date});
 const confirmed=()=>JSON.parse(revisions.confirmed('plan').body);
 const pending=()=>revisions.pending('plan');
 const model=new MockLanguageModelV3({doGenerate:steps});
 const run={status:'active',cursor:0,arrived:false,events:[]};
 const svc=createAgentService({db,dataDir:'/nonexistent-rwx-memory-only',revisions,
  getPlan:id=>runTouched(run)?confirmed():revisions.get(id),getRun:()=>runTouched(run)?run:null,
  provider:()=>provider,modelFactory:()=>model,env:{AGENT_API_KEY:'fixture',AGENT_BASE_URL:'http://localhost:9/v1',AGENT_MODEL:'fixture'}});
 const {id}=svc.open('plan');
 const send=(text,options={})=>svc.message(id,{text,requestId:crypto.randomUUID(),...options});
 return {svc,confirmed,pending,model,send,id,run,db,provider};
}

test('编辑页的出发时间和生效版本分开，采用第二天后保留第一天的待确认修改',async t=>{
 const f=await fixture(t,[propose(),say]);
 const question=await f.send('这天几点出发？',{activeDate:date});
 assert.match(question.history.at(-1).text,/已确认.*09:00.*待确认.*10:00/);
 assert.equal(f.model.doGenerateCalls.length,0);
 const s=await f.send('帮我排第二天');
 assert.match(system(f.model.doGenerateCalls[0]),/已确认版各日计划出发时间.*09:00/);
 const input={proposalId:s.proposal.id,scope:'day',date:endDate};
 const adopted=await f.svc.apply(f.id,input);
 assert.equal(adopted.session.proposal.appliedDate,endDate);
 assert.equal(adopted.plan.hasPendingEdit,true);
 assert.equal(f.confirmed().workspace.days[0].startTime,'09:00');
 assert.equal(f.confirmed().workspace.days[1].items[0].id,b.id);
 assert.equal(JSON.parse(f.pending().body).workspace.days[0].startTime,'10:00');
 const before=[f.confirmed(),f.pending()];
 const repeated=await f.svc.apply(f.id,input);
 assert.equal(repeated.plan.hasPendingEdit,true);
 assert.equal(repeated.plan.focusDate,date);
 assert.deepEqual([f.confirmed(),f.pending()],before);
});

test('只打开旅途仍能问，首站到达即锁定，结束后复盘不带待确认修改',async t=>{
 const f=await fixture(t,[say]);
 assert.match((await f.send('第一天几点出发')).history.at(-1).text,/待确认/);
 f.run.arrived=true;
 await assert.rejects(f.send('帮我调整'),{status:409});
 f.run.status='ended';
 await f.send('这次去了哪里？');
 const step=f.model.doGenerateCalls[0];
 assert.match(system(step),/只做回顾/);
 assert.doesNotMatch(system(step),/PRIVATE_NOTE|待确认的编辑版/);
 for(const k of ['propose_itinerary','preview_itinerary','save_backup'])assert.ok(!names(step).includes(k));
});

test('首轮单独问目的地天气只带天气工具，混合请求和追问保留编排能力',async t=>{
 const f=await fixture(t,[say,say,say]);
 await f.send('广州今天天气怎么样？');
 await f.send('那根据天气安排一下吧');
 const fresh=f.svc.open('plan',{fresh:true});
 await f.svc.message(fresh.id,{text:'看看出行天气，帮我排第二天',requestId:'mixed'});
 const [weather,...others]=f.model.doGenerateCalls;
 assert.deepEqual(names(weather),['get_weather']);
 assert.match(system(weather),/广州市/);
 assert.doesNotMatch(system(weather),/PRIVATE_NOTE/);
 for(const step of others){
  assert.ok(names(step).includes('get_weather')&&names(step).includes('propose_itinerary'));
  assert.match(system(step),/PRIVATE_NOTE/);
 }
});

test('备选授权只在本轮生效，改口后模型误调用不能写库',async t=>{
 const backup=()=>call('save_backup',{station:'第1站',placeId:b.id});
 const f=await fixture(t,[backup(),say,backup(),say]);
 const first=f.confirmed();
 await f.send('给第一站备一个咖啡馆');
 assert.ok(names(f.model.doGenerateCalls[0]).includes('save_backup'));
 const saved=f.pending();
 assert.equal(JSON.parse(saved.body).backups[a.id].length,1);
 await f.send('再给第一站备一家，等等，先别存');
 assert.ok(!names(f.model.doGenerateCalls[2]).includes('save_backup'));
 assert.deepEqual(f.pending(),saved);
 assert.deepEqual(f.confirmed(),first);
});

test('另存算路期间出发，不插入过期计划，原草稿仍在',async t=>{
 const f=await fixture(t,[propose(),say]);
 const s=await f.send('帮我安排第二天');
 const route=f.provider.route.bind(f.provider);
 f.provider.route=async(...args)=>{f.run.arrived=true;return route(...args);};
 await assert.rejects(f.svc.apply(f.id,{proposalId:s.proposal.id,scope:'standalone',date:endDate}),{status:409});
 assert.equal(f.run.arrived,true);
 assert.equal(f.db.prepare('select count(*) n from plans').get().n,1);
 assert.equal(f.svc.get(f.id).proposal.applied,false);
});

test('明确备选成功后模型中断，提示已落库的备选并保留原排程',async t=>{
 let calls=0;
 const f=await fixture(t,async()=>{
  if(!calls++)return call('save_backup',{station:'第一站',placeId:b.id});
  throw new Error('offline');
 });
 const first=f.confirmed();
 const s=await f.send('给第一站备一个室内去处');
 assert.equal(s.history.at(-1).error,true);
 assert.match(s.history.at(-1).text,/备选保存成功/);
 assert.equal(JSON.parse(f.pending().body).backups[a.id].length,1);
 assert.deepEqual(f.confirmed(),first);
});

test('明天广州会下雨吗与标准天气问法同路，单查天气不带个人资料',async t=>{
 const f=await fixture(t,[say]);
 await f.send('明天广州会下雨吗？');
 const step=f.model.doGenerateCalls[0];
 assert.deepEqual(names(step),['get_weather']);
 assert.doesNotMatch(system(step),/PRIVATE_NOTE/);
});
