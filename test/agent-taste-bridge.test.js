import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MockLanguageModelV3} from 'ai/test';
import {createAgentService} from '../lib/agent/service.js';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';

async function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`create table deleted_plans(id text);
 create table relationships(id text,body text);
 create table profile(id text primary key,body text);
 create table diary(body text);
 insert into diary values('日记私密内容');`);
 const provider=createProvider({key:''});
 const plan=await createPlan({origin:samplePlaces[0],city:'广州市',date:'2027-02-05',startTime:'09:00',endTime:'21:00',
  transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:samplePlaces.slice(1,3),companions:[],returnHome:false,isDraft:true},provider);
 const model=new MockLanguageModelV3({doGenerate:async()=>({
  content:[{type:'text',text:'先约一站，聊得开心可以多坐会儿。'}],finishReason:{unified:'stop'},
  usage:{inputTokens:{total:1},outputTokens:{total:1}},warnings:[]})});
 const svc=createAgentService({db,dataDir:'/nonexistent-rwx-test-taste',getPlan:()=>plan,getRun:()=>null,provider:()=>provider,modelFactory:()=>model,
  env:{AGENT_API_KEY:'fixture',AGENT_BASE_URL:'http://localhost:9/v1',AGENT_MODEL:'fixture'}});
 const save=interests=>db.prepare("insert or replace into profile values('me',?)").run(JSON.stringify({interests,avatar:'头像私密内容'}));
 save({eat:['local','unknown-tag'],play:['oldtown','oldtown']});
 await svc.chatInspiration({text:'记住我喜欢江边慢跑'});
 const turn=async(text,{plan=false,...options}={})=>{
  const count=model.doGenerateCalls.length;
  if(plan)await svc.message(svc.open('plan',{fresh:true}).id,{text,requestId:crypto.randomUUID()});
  else await svc.chatInspiration({text,...options});
  assert.equal(model.doGenerateCalls.length,count+1);
  return model.doGenerateCalls.at(-1).prompt.find(m=>m.role==='system').content;
 };
 return {db,svc,save,turn};
}
const ask='明天下午帮我推荐去哪里玩';

test('两处在线助手按本轮读取同一份兴趣、明确偏好，取消后立即失效，未传头像和日记',async t=>{
 const {svc,save,turn}=await fixture(t);
 for(const plan of [false,true]){
  const p=await turn(ask,{plan});
  assert.match(p,/老街古镇/);
  assert.match(p,/喜欢江边慢跑/);
  assert.doesNotMatch(p,/unknown-tag|私密内容/);
 }
 save({eat:['noodle']});
 await svc.chatInspiration({text:'忘掉我喜欢江边慢跑'});
 for(const plan of [false,true]){
  const p=await turn(ask,{plan});
  assert.match(p,/面食小吃/);
  assert.doesNotMatch(p,/老街古镇|喜欢江边慢跑/);
 }
});

test('临时不用偏好只影响这轮，之后两个助手继续读取，行程与个人记录不变',async t=>{
 const {svc,turn}=await fixture(t);
 for(const plan of [false,true]){
  const p=await turn('这次不要参考我的个人偏好，'+ask,{plan});
  assert.doesNotMatch(p,/喜欢江边慢跑|老街古镇/);
  assert.match(await turn(ask,{plan}),/喜欢江边慢跑/);
 }
 assert.deepEqual(svc.memory.list('personal'),['喜欢江边慢跑']);
});

test('首页有同行人时只表明本人兴趣，明确选择与纯查询不再带出标签，低权重参考遵守授权范围',async t=>{
 const {svc,turn}=await fixture(t);
 const ref=svc.travelReference;
 const change=data=>ref.update({...data,revision:ref.view().revision});
 change({action:'lesson',lesson:'open'});
 const hint=/留一段时间随兴安排/;
 assert.doesNotMatch(await turn(ask),hint);
 change({action:'toggle',enabled:true});
 assert.match(await turn(ask),hint);
 const together=await turn('周末和爸妈出去，'+ask,{who:'family'});
 assert.match(together,/本人勾选的兴趣（不代表同行人）/);
 assert.doesNotMatch(together,hint);
 const parents=await turn('我这次不同行，帮爸妈推荐一些去处');
 assert.doesNotMatch(parents,/老街古镇|喜欢江边慢跑|留一段时间随兴安排/);
 assert.doesNotMatch(await turn(ask,{plan:true}),hint);
 for(const [q,options] of [['广州东站怎么走？',{who:'solo'}],[ask,{places:[{key:'a',name:'示例景区'}]}]]){
  assert.doesNotMatch(await turn(q,options),/老街古镇|留一段时间随兴安排/);
 }
 change({action:'clear'});
 assert.doesNotMatch(await turn(ask),hint);
});

test('个人页读不到时，首页仍能用本人主动保存的偏好继续推荐',async t=>{
 const {db,turn}=await fixture(t);
 db.exec("update profile set body='broken'");
 const p=await turn(ask);
 assert.match(p,/喜欢江边慢跑/);
 assert.doesNotMatch(p,/老街古镇/);
});
