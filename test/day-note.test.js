import test from 'node:test';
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

/* 当天备注是记录，不是排程：出行开始、乃至结束之后都得能补。
   以前它被「计划已锁定」一并禁掉，结束后想补一句夜里的事只能干看。
   这里守住两头：备注随时能写，但换地点 / 改时间这类排程修改仍然被 409 拦住。 */
test('the day note stays writable after the trip is over, while the schedule stays locked',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-note-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));

  const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false,workspaceMode:true};
  const created=(await invoke(server,'POST','/api/plan',request)).json();
  const prefix='/api/plans/'+created.id;
  // 把普通行程转成「工作台」行程（真实入口来自编辑页），这样才有逐天的当天备注。
  const init=await invoke(server,'POST',prefix+'/edit',{type:'workspaceInit',version:created.version});
  const plan=init.json();
  assert.ok(plan.workspace?.days?.length,'workspace 行程才有「当天备注」');
  const date=plan.workspace.days[0].date;
  const noteOf=body=>body.workspace.days.find(day=>day.date===date).note;
  const writeNote=async(note,version)=>{
    const result=await invoke(server,'POST',prefix+'/edit',{type:'workspace',action:'day',date,value:{note},version});
    return {status:result.status,body:result.json()};
  };

  // 出行前：照常能写。
  const before=await writeNote('出发前记的：门票在包里',plan.version);
  assert.equal(before.status,200);
  assert.equal(noteOf(before.body),'出发前记的：门票在包里');
  let current=before.body;

  // 出行中：排程锁了，备注还写得动。
  const started=(await invoke(server,'POST',prefix+'/start',{})).json();
  assert.equal(started.run.status,'active');
  const during=await writeNote('到店了，前台说可以晚点退房',current.version);
  assert.equal(during.status,200,'出行中也要能补备注');
  assert.equal(noteOf(during.body),'到店了，前台说可以晚点退房');
  current=during.body;

  // 结束出行后：这才是用户遇到的那一步。
  const ended=(await invoke(server,'POST',prefix+'/action',{type:'end'})).json();
  assert.equal(ended.run.status,'ended');
  const after=await writeNote('结束后补一句：夜里风很大，借了伞',current.version);
  assert.equal(after.status,200,'行程结束后备注不能锁死');
  assert.equal(noteOf(after.body),'结束后补一句：夜里风很大，借了伞');
  current=after.body;

  // 但排程类修改不能借这个口子溜进去：换地点仍然 409。
  const assign=await invoke(server,'POST',prefix+'/edit',{
    type:'workspace',action:'assign',id:plan.workspace.pool[0]?.id||plan.stops[0].place.id,date,version:current.version
  });
  assert.equal(assign.status,409);
  // 改当天出发时间也不行 —— 那是排程。
  const clock=await invoke(server,'POST',prefix+'/edit',{
    type:'workspace',action:'day',date,value:{startTime:'08:00'},version:current.version
  });
  assert.equal(clock.status,409);
  // 夹带：备注 + 时间一起提交，整条都要被拦。
  const smuggled=await invoke(server,'POST',prefix+'/edit',{
    type:'workspace',action:'day',date,value:{note:'顺手改个出发时间',startTime:'08:00'},version:current.version
  });
  assert.equal(smuggled.status,409,'带排程字段的备注修改要被整条拒绝');

  // 备注本身仍然受长度限制，不会因为走了这条路就变成无底洞。
  const tooLong=await invoke(server,'POST',prefix+'/edit',{
    type:'workspace',action:'day',date,value:{note:'字'.repeat(2001)},version:current.version
  });
  assert.equal(tooLong.status,400);
  const cleared=await writeNote('',current.version);
  assert.equal(cleared.status,200);
  assert.equal(noteOf(cleared.body),'','清空备注也要能存');
});
