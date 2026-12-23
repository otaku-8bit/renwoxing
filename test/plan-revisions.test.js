import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {createPlanRevisions} from '../lib/plan-revisions.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { Readable, Writable } from 'node:stream';
import { samplePlaces } from '../lib/places.js';

async function invoke(server,method,url,body,headers={}){
  const bytes=body==null?null:Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body));
  const req=Readable.from(bytes?[bytes]:[]);Object.assign(req,{method,url,headers:{host:'127.0.0.1:4173',...headers}});
  const chunks=[];
  const res=new Writable({write(chunk,encoding,callback){chunks.push(Buffer.from(chunk));callback();}});
  res.writeHead=(status,responseHeaders)=>{res.status=status;res.headers=responseHeaders;};
  server.emit('request',req,res);
  await once(res,'finish');
  const data=Buffer.concat(chunks);
  return {status:res.status,json(){return JSON.parse(data.toString())}};
}

test('原票保持确认版，编辑、灵感与撤销共用编辑版，重新确认仅替换一次',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rx-revisions-'));
 process.env.DATE_AGENT_DATA_DIR=dir;process.env.AMAP_WEB_KEY='';
 const {createServer}=await import('../server.js');
 const server=createServer();
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const api=async(method,url,body,expected=200)=>{
  const r=await invoke(server,method,url,body);
  assert.equal(r.status,expected,JSON.stringify(r.json()).slice(0,185));
  return r.json();
 };
 const date='2026-12-21',last='2026-12-23';
 const input={origin:samplePlaces[0],date,endDate:last,dateMode:'flexible',selectedDates:[date,last],city:'广州',startTime:'08:30',endTime:'22:00',transport:'walking',budget:800,selectionMethod:'explicit',selectedPlaces:[],returnHome:false,workspaceMode:true};
 let plan=await api('POST','/api/plan',input);
 const id=plan.id,base='/api/plans/'+id,list=async(query='')=>(await api('GET','/api/plans'+query)).items;
 const edit=async(action,extra={})=>{plan=await api('POST',base+'/edit',{type:'workspace',version:plan.version,action,...extra});return plan;};
 assert.equal((await list())[0].hasDraftContent,false);
 const card=i=>({...samplePlaces[i],duration:35,source:'search'});
 await edit('addMany',{date,value:[card(1)]});
 assert.equal((await list())[0].hasDraftContent,true);
 assert.equal((await list())[0].status,'draft');
 await edit('confirm'); const confirmed=plan;
 assert.equal(confirmed.request.isDraft,false);
 await edit('reorderDay',{date,targetDate:last});
 assert.equal(plan.request.isDraft,true);
 assert.equal(plan.stops[0].date,last);
 assert.equal((await api('GET',base)).focusDate,last);
 assert.equal((await api('GET',base+'?view=confirmed')).stops[0].date,date);
 plan=await api('POST',base+'/undo',{version:plan.version});
 assert.equal(plan.stops[0].date,date);
 assert.equal(plan.hasPendingEdit,false);
 await edit('addMany',{date:last,value:[card(2),card(3)]});
 assert.equal(plan.hasPendingEdit,true);
 assert.equal(plan.stops.length,3);
 assert.equal((await list()).length,1);
 assert.equal((await list())[0].status,'planned');
 assert.equal((await list())[0].stops,1);
 assert.equal((await list('?view=edit'))[0].stops,3);
 assert.equal((await api('GET',base)).focusDate,last);
 assert.equal((await api('GET',base+'?view=confirmed')).stops.length,1);
 assert.equal((await api('GET',base+'/run')).plan.stops.length,1);
 await api('POST',base+'/edit',{type:'workspace',action:'confirm',version:confirmed.version},409);
 assert.equal((await api('GET',base)).stops.length,3);
 plan=await api('POST',base+'/undo',{version:plan.version});
 assert.equal(plan.stops.length,1);
 assert.equal(plan.hasPendingEdit,false);
 await edit('addMany',{date:last,value:[card(2),card(3)]});
 await api('DELETE',base);
 assert.equal((await list()).length,0);
 await api('POST',base+'/restore');
 assert.equal((await api('GET',base)).stops.length,3);
 await edit('confirm');
 assert.equal((await list())[0].stops,3);
 assert.equal((await list())[0].hasPendingEdit,false);
 assert.equal((await list()).length,1);
 assert.equal((await api('GET',base+'/run')).plan.stops.length,3);
 // 确认前只读原行程，实际出发后有且只有一份可取回的草稿。
 const official=plan;
 await edit('addMany',{date:last,value:[card(4)]});
 const prior=await api('GET',base+'/run');
 assert.equal(prior.plan.hasPendingEdit,true);
 assert.equal(prior.plan.runTouched,false);
 assert.equal(prior.plan.stops.length,3);
 await api('POST',base+'/detach-edit',{},409);
 assert.equal((await list()).length,1);
 const started=await api('POST',base+'/start',{});
 assert.equal(started.plan.runTouched,false);
 assert.equal((await api('GET',base)).stops.length,4);
 const end=await api('POST',base+'/action',{type:'end',expectedCursor:0,expectedVersion:official.version,expectedPlaceId:official.stops[0].place.id});
 assert.equal(end.plan.runTouched,true);
 assert.equal(end.plan.stops.length,3);
 assert.equal((await api('GET',base)).stops.length,3);
 await api('POST',base+'/edit',{type:'workspace',action:'confirm',version:plan.version},409);
 await api('DELETE',base);
 await api('POST',base+'/detach-edit',{},410);
 await api('POST',base+'/restore');
 const draft=await api('POST',base+'/detach-edit',{});
 assert.notEqual(draft.id,id);
 assert.equal(draft.request.isDraft,true);
 assert.equal(draft.version,1);
 assert.equal(draft.stops.length,4);
 assert.equal((await api('GET','/api/plans/'+draft.id+'/run')).run,null);
 assert.deepEqual((await api('GET',base+'/run')).run,end.run);
 assert.equal((await api('GET',base)).hasPendingEdit,false);
 await api('POST',base+'/detach-edit',{},409);
 assert.equal((await list()).length,2);
});

test('2.8 升级按确认记录拆分，保留独立草稿、已出行与已删除行程，重开不再迁移',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('create table plans(id text primary key,body text);create table plan_history(id text,version integer,body text);create table date_runs(plan_id text,body text);create table deleted_plans(id text);');
 const draft=JSON.stringify({version:4,request:{isDraft:true},stops:[{place:{id:'a'}},{place:{id:'b'}}]});
 const old=JSON.stringify({version:2,request:{isDraft:false},stops:[{place:{id:'a'}}]});
 for(const id of ['edited','created','running','ready','trash']){
  db.prepare('insert into plans values(?,?)').run(id,id==='ready'?old:draft);
  if(id!=='created')db.prepare('insert into plan_history values(?,?,?)').run(id,2,old);
  db.prepare('insert into plan_history values(?,?,?)').run(id,3,draft);
 }
 db.prepare('insert into date_runs values(?,?)').run('running','{"cursor":1}');
 db.prepare('insert into deleted_plans values(?)').run('trash');
 for(let round=0;round<2;round++){
  const r=createPlanRevisions(db);
  for(const id of ['edited','trash']){
   assert.equal(r.confirmed(id).body,old);
   assert.equal(r.get(id).version,4);
   assert.equal(r.pending(id).body,draft);
   assert.equal(r.pending(id).baseVersion,2);
  }
  for(const id of ['created','running','ready']){
   assert.equal(r.confirmed(id).body,id==='ready'?old:draft);
   assert.equal(r.pending(id),undefined);
  }
  assert.equal(db.prepare('select count(*) as n from plans').get().n,5);
  assert.equal(db.prepare('select count(*) as n from deleted_plans').get().n,1);
  assert.equal(db.prepare('select count(*) as n from plan_history').get().n,9);
 }
});
test('迁移被中断时，确认版本与编辑版本都可以在下次启动时恢复',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('create table plans(id text primary key,body text);create table plan_history(id text,version integer,body text);create table date_runs(plan_id text,body text);');
 db.prepare('insert into plans values(?,?)').run('id','{"request":{"isDraft":true},"version":3}');
 db.prepare('insert into plan_history values(?,?,?)').run('id',1,'{"request":{"isDraft":false},"stops":[{}],"version":1}');
 db.exec("create trigger stop_upgrade before update on plans begin select raise(abort,'interrupted'); end;");
 assert.throws(()=>createPlanRevisions(db),/interrupted/);
 assert.equal(db.prepare("select name from sqlite_master where name='plan_edits'").get(),undefined);
 db.exec('drop trigger stop_upgrade');
 const r=createPlanRevisions(db);
 assert.equal(r.pending('id').baseVersion,1);assert.equal(r.get('id').version,3);
});
