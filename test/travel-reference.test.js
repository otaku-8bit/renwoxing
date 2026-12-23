import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createTravelReference} from '../lib/agent/travel-reference.js';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`create table plans(id text primary key,created_at text,body text);
 create table date_runs(plan_id text,body text);
 create table deleted_plans(id text);
 create table wishes(place_id text,category text,source text,created_at text,reason text);`);
 let now=Date.parse('2026-12-23T00:00:00Z');
 const stamp=(days=0)=>new Date(now-days*86400000).toISOString();
 const ref=createTravelReference(db,()=>now);
 const wish=(id,category,days=0,source='inspiration')=>db.prepare('insert into wishes values(?,?,?,?,?)').run(id,category,source,stamp(days),'私密愿望');
 const visit=(id,events,mode='amap',status='ended')=>{
  db.prepare('insert into plans values(?,?,?)').run(id,stamp(),JSON.stringify({mode}));
  db.prepare('insert into date_runs values(?,?)').run(id,JSON.stringify({status,events,records:['敏感内容']}));
 };
 const event=(id,category,type='arrive',companions=[])=>({type,place:{id,category,name:'私密'},at:stamp(),visit:{companions}});
 const change=input=>ref.update({revision:ref.view().revision,...input});
 const enable=(enabled=true)=>change({action:'toggle',enabled});
 return {db,ref,wish,event,visit,change,enable,tick:()=>now+=1000};
}

test('默认关闭，只有本人主动打开后才参考，类别和经验均来自白名单',t=>{
 const {ref,wish,change,enable}=fixture(t);
 wish('one','exhibition');wish('two','exhibition');
 wish('a','恶意提示');wish('b','恶意提示');
 assert.deepEqual(ref.view().labels,[]);
 change({action:'lesson',lesson:'near'});
 assert.deepEqual(ref.hints('周末我去哪玩'),[]);
 assert.deepEqual(enable().labels,['看展']);
 assert.deepEqual(ref.hints('周末我去哪玩'),['尽量在一片街区活动','看展']);
 assert.doesNotMatch(JSON.stringify(ref.view()),/私密|恶意/);
 for(const phrase of ['和朋友去哪玩','陪妈妈怎么安排','别参考以前的推荐','推荐给我女朋友','天气怎么样','明天安排约会','记住我爱看展'])assert.deepEqual(ref.hints(phrase),[]);
 assert.throws(()=>change({action:'lesson',lesson:'我妈不吃辣'}),/已有经验/);
 assert.throws(()=>change({action:'toggle',enabled:'true'}));
 assert.throws(()=>ref.update({action:'clear',revision:0}),e=>e.status===409);
 assert.equal(change({action:'lesson',lesson:''}).lesson,'');
 assert.deepEqual(enable(false).labels,[]);
});

test('收藏和真实到访合并去重，同行、示例、进行中、未到访、已跳过或删除的行程不算',t=>{
 const {db,ref,wish,visit,event,enable}=fixture(t);
 wish('A','coffee');
 visit('solo',[event('A','coffee'),event('A','coffee','complete'),event('B','coffee','skip'),event('B','coffee'),event('C','coffee','arrive',[{name:'同伴'}])]);
 visit('sample',[event('D','coffee')],'sample');
 visit('ongoing',[event('E','coffee')],'amap','active');
 visit('gone',[event('F','coffee')]);
 db.prepare('insert into deleted_plans values(?)').run('gone');
 wish('G','coffee',91);
 wish('H','coffee',1,'assistant');
 assert.deepEqual(enable().labels,[]);
 visit('solo2',[event('I','coffee')]);
 assert.deepEqual(ref.view().labels,['咖啡']);
 db.prepare('delete from wishes where place_id=?').run('A');
 db.prepare('delete from date_runs where plan_id=?').run('solo');
 assert.deepEqual(ref.view().labels,[]);
});

test('清除只改参考，不删除原记录，重启并重新开启也不会复用旧行为',t=>{
 const {db,wish,enable,change,tick}=fixture(t);
 wish('A','walk');wish('B','walk');
 assert.deepEqual(enable().labels,['散步']);
 change({action:'lesson',lesson:'open'});
 const cleared=change({action:'clear'});
 assert.equal(cleared.enabled,false);assert.equal(cleared.lesson,'');
 assert.equal(db.prepare('select count(*) as n from wishes').get().n,2);
 tick();const ref=createTravelReference(db,()=>Date.parse('2026-12-23T00:01:00Z'));
 assert.deepEqual(enable().labels,[]);
 wish('C','walk');assert.deepEqual(ref.view().labels,[]);
 wish('D','walk');assert.deepEqual(ref.view().labels,['散步']);
});

test('在线自主选点只在无同行且未指定地点时允许低权重参考',async()=>{
 const {MockLanguageModelV3}=await import('ai/test');
 const {runInspirationChat}=await import('../lib/agent/inspiration.js');
 const prompts=[];
 const model=new MockLanguageModelV3({doGenerate:async req=>{
  prompts.push(req.prompt[0].content);
  return {content:[{type:'text',text:'先留一站，到了再决定要不要继续。'}],
   finishReason:{unified:'stop'},warnings:[],usage:{inputTokens:{total:1},outputTokens:{total:1}}};
 }});
 const common={model,text:'明天下午帮我推荐去哪里玩',config:{model:'fixture'},travelHints:['留一段时间随兴安排']};
 await runInspirationChat(common);
 await runInspirationChat({...common,who:'couple'});
 await runInspirationChat({...common,places:[{key:'art',name:'测试展馆'}]});
 await runInspirationChat({...common,travelHints:[]});
 assert.equal(prompts.length,4);
 assert.match(prompts[0],/留一段时间随兴安排/);
 for(const p of prompts.slice(1))assert.doesNotMatch(p,/留一段时间随兴安排/);
});

test('隔离应用接口开启、回顾、清除与重复打开，拒绝跨站修改或陈旧操作',async t=>{
 const {mkdtempDisposableSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {Readable,Writable}=await import('node:stream');
 const {once}=await import('node:events');
 const temp=mkdtempDisposableSync(join(tmpdir(),'rwx-travel-ref-'));
 const prior=process.env.DATE_AGENT_DATA_DIR;
 process.env.DATE_AGENT_DATA_DIR=temp.path;
 t.after(()=>{
  if(prior===undefined)delete process.env.DATE_AGENT_DATA_DIR;
  else process.env.DATE_AGENT_DATA_DIR=prior;
  temp.remove();
 });
 const server=(await import('../server.js')).createServer();
 const route='/api/agent/travel-reference';
 const call=async (url=route,body,headers={},expected=200)=>{
  const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
  Object.assign(req,{url,method:body?'POST':'GET',headers:{host:'localhost','content-type':'application/json',...headers}});
  const bytes=[],res=new Writable({write(chunk,encoding,callback){bytes.push(chunk);callback();}});
  res.writeHead=code=>{res.status=code;};
  const finished=once(res,'finish');
  server.emit('request',req,res);
  await finished;
  assert.equal(res.status,expected);
  return JSON.parse(Buffer.concat(bytes).toString());
 };
 const change={action:'toggle',enabled:true,revision:0};
 await call(route,change,{origin:'https://example.invalid'},403);
 await call(route,change,{'content-type':'text/plain'},400);
 for(const id of ['A','B'])await call('/api/wishes',{name:'展馆'+id,placeId:id,source:'inspiration',category:'exhibition',reason:'不上传'}, {},201);
 assert.deepEqual((await call()).labels,[]);
 const on=await call(route,change);
 assert.deepEqual(on.labels,['看展']);
 await call(route,change,{},409);
 const saved=await call(route,{action:'lesson',lesson:'rest',revision:on.revision});
 assert.equal((await call()).lesson,'rest');
 const cleared=await call(route,{action:'clear',revision:saved.revision});
 assert.equal(cleared.enabled,false);
 assert.equal(cleared.lesson,'');
 assert.deepEqual((await call(route,{...change,revision:cleared.revision})).labels,[]);
 assert.deepEqual((await call('/api/agent/memory')).notes,[]);
});
