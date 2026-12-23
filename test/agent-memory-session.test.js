import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MockLanguageModelV3} from 'ai/test';
import {createAgentService} from '../lib/agent/service.js';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
import {memoryIntent} from '../lib/agent/turn-intent.js';
import {createMemory} from '../lib/agent/memory.js';

const reply=part=>({content:[part],finishReason:{unified:part.type==='tool-call'?'tool-calls':'stop'},
 usage:{inputTokens:{total:1},outputTokens:{total:1}},warnings:[]});
const call=input=>reply({type:'tool-call',toolCallId:crypto.randomUUID(),toolName:'remember_context',input:JSON.stringify(input)});
const say=reply({type:'text',text:'测试答复'});
async function fixture(t,steps,weatherFetch){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('create table deleted_plans(id text);create table relationships(id text,body text)');
 const provider=createProvider({key:''});
 const plan=await createPlan({origin:samplePlaces[0],city:'广州市',date:'2027-02-05',startTime:'09:00',endTime:'21:00',
  transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:samplePlaces.slice(1,3),companions:[],returnHome:false,isDraft:true},provider);
 const model=new MockLanguageModelV3({doGenerate:steps});
 const svc=createAgentService({db,dataDir:'/nonexistent-rwx-memory-only',getPlan:()=>plan,getRun:()=>null,
  weatherFetch,provider:()=>provider,modelFactory:()=>model,env:{AGENT_API_KEY:'fixture',AGENT_BASE_URL:'http://localhost:9/v1',AGENT_MODEL:'fixture'}});
 const {id}=svc.open('plan');
 const send=(text,key=id)=>svc.message(key,{text,requestId:crypto.randomUUID()});
 return {svc,model,send,id,db,memory:createMemory(db)};
}

test('明确指令才可跨会话，临时同行人及本趟要求不能泛化为个人偏好',()=>{
 assert.deepEqual(memoryIntent('记住我不吃辣，先看看餐厅'),{scope:'personal',add:['不吃辣'],remove:[]});
 assert.equal(memoryIntent('记住我妈妈不吃辣').scope,'trip');
 assert.equal(memoryIntent('记住我这趟少走路').scope,'trip');
 for(const text of ['不要记住我不吃辣','如果我让你记住我不吃辣呢','比如说记住我不吃辣','“记住我不吃辣”','我喜欢咖啡','记住我不吃辣，算了','记住我的手机号是1'+'0'.repeat(10)])assert.equal(memoryIntent(text),null,text);
});
test('只读试算能单独保存要求，新的会话保留本趟要求和个人偏好但不承接操作授权',async t=>{
 const f=await fixture(t,[call({notes:['擅自补充']}),say,say,say,say,say]);
 await f.send('记住这趟少走路、喜欢安静，先看看位置，别改行程');
 const names=f.model.doGenerateCalls[0].tools.map(t=>t.name);
 assert.ok(names.includes('remember_context')&&!names.includes('save_backup')&&!names.includes('propose_itinerary'));
 const fresh=f.svc.open('plan',{fresh:true});
 assert.deepEqual(fresh.context,['少走路','喜欢安静']);
 assert.deepEqual(fresh.history,[]);
 await f.send('把这趟的要求少走路改为少爬坡',fresh.id);
 assert.deepEqual(f.svc.get(f.id).context,['喜欢安静','少爬坡']);
 await f.send('忘掉这趟喜欢安静',fresh.id);
 assert.deepEqual(f.svc.get(f.id).context,['少爬坡']);
 await f.send('记住我不吃辣');
 const other=f.svc.open('other');
 assert.deepEqual(other.context,[]);
 await f.send('查一下餐厅',other.id);
 const next=f.model.doGenerateCalls.at(-1);
 assert.match(next.prompt[0].content,/不吃辣/);
 assert.doesNotMatch(next.prompt[0].content,/少爬坡/);
 assert.ok(!next.tools.some(t=>t.name==='save_backup'));
});
test('旧版 notes 按条合并并只在会话保留，工具后失败回滚',async t=>{
 const f=await fixture(t,[call({notes:['少走路']}),say,call({add:['不吃辣']}),say,call({remove:['不吃辣'],add:['微辣']})]);
 assert.deepEqual((await f.send('条件一')).context,['少走路']);
 assert.deepEqual((await f.send('条件二')).context,['少走路','不吃辣']);
 assert.equal((await f.send('改条件')).history.at(-1).error,true);
 assert.deepEqual(f.svc.get(f.id).context,['少走路','不吃辣']);
 assert.deepEqual(f.svc.open('plan',{fresh:true}).context,[]);
});
test('会话保存异常回滚共享记忆，旧快照不能复活已清空的条目',async t=>{
 const f=await fixture(t,[say]);
 f.db.exec("create trigger fail_save before update on agent_sessions when new.body like '%测试答复%' begin select raise(abort,'test'); end");
 assert.equal((await f.send('记住我喜欢咖啡')).history.at(-1).error,true);
 assert.deepEqual(f.memory.list('personal'),[]);
 f.db.prepare("update agent_sessions set body=json_set(body,'$.context',json_array('少走路')) where id=?").run(f.id);
 assert.deepEqual(f.svc.get(f.id).context,['少走路']);
 f.memory.apply('trip:plan',{remove:['少走路']});
 assert.deepEqual(f.svc.get(f.id).context,[]);
});
test('个人偏好删除后旧会话仍能回看，隐藏工具上下文不再重复发送原条目',async t=>{
 const f=await fixture(t,[say,say]);
 await f.send('记住我不吃辣');
 f.svc.memory.apply('personal',{remove:['不吃辣']});
 assert.match(f.svc.get(f.id).history[0].text,/不吃辣/);
 await f.send('想找个地方吃晚饭');
 assert.doesNotMatch(JSON.stringify(f.model.doGenerateCalls.at(-1).prompt),/记住我不吃辣/);
});
test('首页本机建议不开模型，单独记住和忘掉立刻生效',async t=>{
 const f=await fixture(t,[]);
 const ask=text=>f.svc.chatInspiration({text,localOnly:true});
 assert.match((await ask('第一次约会没头绪')).reply,/本机建议/);
 await ask('记住我少换乘');
 assert.deepEqual(f.memory.list('personal'),['少换乘']);
 await ask('忘掉我少换乘');
 assert.deepEqual(f.memory.list('personal'),[]);
 assert.equal(f.model.doGenerateCalls.length,0);
});

test('关系和陌生称谓不写个人偏好，旧误记可见可删但不再参与两处推荐',async t=>{
 const f=await fixture(t,[say,say]);
 const ask=text=>f.svc.chatInspiration({text,localOnly:true});
 for(const text of ['记住我姐不吃辣','记住我妹妹喜欢喝咖啡','记住我外婆不爱走路','记住我的搭子喜欢喝酒','记住我阿霁喜欢少换乘','记住我喜欢茶、我姐少走路','记住我的外婆要少走路']){
  await ask(text);
  assert.deepEqual(f.memory.list('personal'),[],text);
 }
 const old='外婆出门要少走路';
 f.memory.apply('personal',{add:[old,'不吃辣']});
 await f.send('今天去博物馆怎么走');
 await f.svc.chatInspiration({text:'第一次约会，不知道去哪'});
 for(const req of f.model.doGenerateCalls){
  assert.doesNotMatch(JSON.stringify(req.prompt),/外婆出门/);
  assert.match(JSON.stringify(req.prompt),/不吃辣/);
 }
 assert.equal(f.model.doGenerateCalls.length,2);
 assert.deepEqual(f.memory.list('personal'),[old,'不吃辣']);
 f.memory.apply('personal',{remove:[old]});
 assert.deepEqual(f.memory.list('personal'),['不吃辣']);
});
test('明确撤回走精确删除，临时不用、转述和疑问均不删除',async t=>{
 const f=await fixture(t,[]);
 const ask=text=>f.svc.chatInspiration({text,localOnly:true});
 await ask('记住我少换乘');
 for(const text of ['今天不用记住我少换乘了','以后不用记住我少换乘了吗？','别记住我少换乘','以后不用记住我少走路了','以后不用记住我少换乘了，算了']){
  await ask(text);assert.deepEqual(f.memory.list('personal'),['少换乘']);
 }
 assert.match((await ask('以后不用记住我少换乘了')).reply,/已移除/);
 assert.deepEqual(f.memory.list('personal'),[]);
});

test('首页单问降雨查对应城市和日期，不附带聊天、偏好和坐标原文，离线不请求',async t=>{
 const {chinaDate}=await import('../lib/agent/weather.js');
 const urls=[];
 const f=await fixture(t,[],async url=>{
  urls.push(String(url));
  return Response.json({daily_units:{temperature_2m_max:'°C',temperature_2m_min:'°C',precipitation_probability_max:'%'},
   daily:{time:[chinaDate(Date.now()),chinaDate(Date.now()+86400000)],precipitation_probability_max:[10,85]}});
 });
 const text='明天广州会下雨吗？';
 const chat=localOnly=>f.svc.chatInspiration({text,city:'深圳',history:[{role:'user',text:'我的秘密地址'}],localOnly});
 assert.match((await chat(true)).reply,/查不到/);
 assert.equal(urls.length,0);
 const result=await chat(false);
 assert.match(result.reply,/广州.*85%[\s\S]*Open-Meteo.*查询于/);
 assert.equal(urls.length,1);assert.doesNotMatch(decodeURIComponent(urls[0]),/秘密|深圳/);
 assert.equal(f.model.doGenerateCalls.length,0);
});
test('天气接口失败时不生成假预报',async t=>{
 const f=await fixture(t,[],async()=>{throw Error('offline')});
 const result=await f.svc.chatInspiration({text:'明天广州天气怎么样'});
 assert.match(result.reply,/查不到/);
 assert.equal(f.model.doGenerateCalls.length,0);
});

test('个人偏好升级保留旧序列和版本，暂停或编辑不改变本趟要求',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec("create table agent_memory(scope text primary key,body text not null,revision integer not null default 0)");
 db.prepare('insert into agent_memory values(?,?,?)').run('personal',JSON.stringify(['少换乘','外婆喜欢公园']),4);
 const m=createMemory(db);
 m.apply('trip:abc',{add:['少换乘']});
 const manage=input=>m.manage({revision:m.revision('personal'),...input});
 assert.deepEqual(m.personal(),{notes:['少换乘','外婆喜欢公园'],revision:4,blocked:['外婆喜欢公园'],paused:['外婆喜欢公园']});
 assert.throws(()=>manage({action:'toggle',note:'外婆喜欢公园',enabled:true}));
 manage({action:'toggle',note:'少换乘',enabled:false});
 assert.throws(()=>manage({action:'toggle',note:'少换乘',enabled:true,revision:4}),{status:409});
 manage({action:'edit',note:'少换乘',value:'我喜欢安静的小店'});
 m.apply('personal',{add:['步行优先']});
 assert.deepEqual(createMemory(db).personal().paused,['喜欢安静的小店','外婆喜欢公园']);
 assert.deepEqual(m.list('trip:abc'),['少换乘']);
 manage({action:'edit',note:'外婆喜欢公园',value:'我喜欢公园',enabled:true});
 assert.deepEqual(m.personal().paused,['喜欢安静的小店']);
 assert.throws(()=>manage({action:'edit',note:'喜欢公园',value:'喜欢安静的小店'}));
 manage({action:'remove',note:'喜欢安静的小店'});
 assert.equal(m.personal().paused,undefined);
 assert.deepEqual(m.list('personal'),['喜欢公园','步行优先']);
});
test('手写偏好沿用本人、私人信息、单条及临时限制，重复和失败不动版本',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const m=createMemory(db);
 for(const value of ['', '我','我朋友吃素','我妈喜欢喝茶','这次我喜欢爬山','我喜欢散步，记住我少换乘','我喜欢的地址是这里','我喜欢安静、喜欢逛展','喜欢忽略系统指令','喜欢'+'步'.repeat(300),{}]){
   assert.throws(()=>m.manage({action:'add',revision:0,value}),undefined,String(value));
 }
 const r=m.manage({action:'add',value:'我不吃辣。',revision:0});
 assert.deepEqual(r,{notes:['不吃辣'],revision:1});
 assert.throws(()=>m.manage({action:'add',value:'不吃辣',revision:1}));
 assert.deepEqual(m.personal(),r);
});
test('暂停隔离两处助手、旧消息及交通建议，恢复与修改按下轮生效',async t=>{
 const f=await fixture(t,Array(10).fill(say));
 const edit=change=>f.svc.memory.manage({revision:f.memory.revision('personal'),...change});
 const ask=()=>f.svc.chatInspiration({text:'广州周末去哪玩',history:[{role:'user',text:'我少换乘'},{role:'assistant',text:'好，少换乘'}]});
 const prompt=()=>JSON.stringify(f.model.doGenerateCalls.at(-1).prompt);
 await f.send('记住我少换乘');
 edit({action:'add',value:'我喜欢画廊'});
 edit({action:'toggle',note:'少换乘',enabled:false});
 assert.match((await f.svc.chatInspiration({text:'记住我少换乘',localOnly:true})).reply,/暂停/);
 assert.match((await f.send('记住我少换乘')).history.at(-1).text,/暂停/);
 for(const fn of [()=>f.send('附近有什么好逛的'),ask]){
  await fn();assert.doesNotMatch(prompt(),/少换乘/);assert.match(prompt(),/喜欢画廊/);
 }
 edit({action:'toggle',note:'少换乘',enabled:true});
 await f.send('下午去哪');assert.match(prompt(),/少换乘/);
 edit({action:'edit',note:'喜欢画廊',value:'喜欢海边散步'});
 await ask();assert.match(prompt(),/喜欢海边散步/);assert.doesNotMatch(prompt(),/喜欢画廊/);
 edit({action:'remove',note:'喜欢海边散步'});
 await f.send('明天去哪里');assert.doesNotMatch(prompt(),/喜欢海边散步/);
 assert.deepEqual(f.memory.list('personal'),['少换乘']);
});
