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

/* 新建且从未确认的草稿允许首次实际到达时开场。已确认后另有修改的情况
   单独在 plan-revisions.test.js 检查，未确认的内容不得替换原票。 */
test('the first on-site tap starts the trip, and only then is the schedule locked',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-seamless-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));

  const build=async()=>{
    const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false,workspaceMode:true,isDraft:true};
    const created=(await invoke(server,'POST','/api/plan',request)).json();
    const prefix='/api/plans/'+created.id;
    const plan=(await invoke(server,'POST',prefix+'/edit',{type:'workspaceInit',version:created.version})).json();
    assert.ok(plan.workspace?.days?.length,'工作台行程才有逐天安排');
    return {prefix,plan,date:plan.workspace.days[0].date};
  };

  // ── 一、还没动手 ────────────────────────────────────────────
  const a=await build();
  // 取一个更宽的出发时间：挪晚会把四站挤爆，那种拒绝开场是对的（见文件末尾）。
  const before=(await invoke(server,'POST',a.prefix+'/edit',{type:'workspace',action:'day',date:a.date,value:{startTime:'13:30'},version:a.plan.version})).json();
  assert.equal(before.workspace.days[0].startTime,'13:30','没走起来的时候排程还改得动');
  assert.equal((await invoke(server,'GET',a.prefix+'/run')).json().run,null,'此刻还没有这条记录');

  // 明确到达才开场，未离开前不推进。
  const first=await invoke(server,'POST',a.prefix+'/action',{
    type:'arrive',expectedCursor:0,expectedPlaceId:before.stops[0].place.id,expectedVersion:before.version
  });
  assert.equal(first.status,200,'第一站不该要求先按「开始出行」');
  const started=first.json();
  assert.equal(started.run.status,'active');
  assert.equal(started.run.cursor,0,'到达留在本站');
  assert.equal(started.run.arrived,true);
  assert.ok(started.run.startedAt,'开场时刻要记下来');
  assert.ok(started.run.events.some(event=>event.type==='arrive'&&event.place.id===before.stops[0].place.id));

  // 走起来之后才锁：剩下的站位请在旅途里调。
  const after=await invoke(server,'POST',a.prefix+'/edit',{type:'workspace',action:'day',date:a.date,value:{startTime:'08:00'},version:started.plan.version});
  assert.equal(after.status,409,'已经走过一站，排程就不能再从编排台改');

  // 记录类操作不受影响：备注永远写得动。
  const note=await invoke(server,'POST',a.prefix+'/edit',{type:'workspace',action:'day',date:a.date,value:{note:'第一站花了一小时'},version:started.plan.version});
  assert.equal(note.status,200,'备注是记录，不是排程');

  // ── 二、改过排程的草稿 ──────────────────────────────────────
  const b=await build();
  const drafted=(await invoke(server,'POST',b.prefix+'/edit',{type:'workspace',action:'day',date:b.date,value:{startTime:'13:30'},version:b.plan.version})).json();
  assert.equal(drafted.request.isDraft,true,'改过排程就是草稿，前置条件得成立');

  const tap=await invoke(server,'POST',b.prefix+'/action',{
    type:'arrive',expectedCursor:0,expectedPlaceId:drafted.stops[0].place.id,expectedVersion:drafted.version
  });
  assert.equal(tap.status,200,'草稿不该再要一次确认');
  const confirmed=tap.json();
  assert.equal(confirmed.run.status,'active');
  assert.equal(confirmed.plan.request.isDraft,false,'这一下顺手把草稿确认成行程');
  assert.equal(confirmed.run.cursor,0);
  assert.equal(confirmed.run.arrived,true);

  // ── 三、路线排不出来的那一趟 ────────────────────────────────
  // 挪到 15:30 出发，四站塞不进 21:30 之前，planner 会判 infeasible。
  const c=await build();
  const jammed=(await invoke(server,'POST',c.prefix+'/edit',{type:'workspace',action:'day',date:c.date,value:{startTime:'15:30'},version:c.plan.version})).json();
  assert.equal(jammed.status,'infeasible','前置条件：这趟被挤爆了');
  const refused=await invoke(server,'POST',c.prefix+'/action',{
    type:'arrive',expectedCursor:0,expectedPlaceId:jammed.stops[0].place.id,expectedVersion:jammed.version
  });
  assert.equal(refused.status,400,'排不出来的路线不给开场，先去把人少看一眼');
  assert.equal((await invoke(server,'GET',c.prefix+'/run')).json().run,null);
});
