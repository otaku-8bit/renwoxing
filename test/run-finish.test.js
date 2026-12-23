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

/* 两次建计划必须共用同一个 server：createServer 只在第一次 import 时
   读 DATE_AGENT_DATA_DIR，换目录重建会拿到已删掉的旧路径。 */
test('a finished walk waits for the explicit finish, an early stop says so',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-finish-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));

  const newPlan=async()=>{
    const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false};
    const plan=(await invoke(server,'POST','/api/plan',request)).json();
    const prefix='/api/plans/'+plan.id;
    await invoke(server,'POST',prefix+'/start',{});
    return {id:plan.id,prefix};
  };
  const session=async prefix=>(await invoke(server,'GET',prefix+'/run')).json();
  const act=async (prefix,type)=>{
    const s=await session(prefix),stop=s.plan.stops[s.run.cursor];
    const result=await invoke(server,'POST',prefix+'/action',{type,expectedCursor:s.run.cursor,expectedPlaceId:stop?.place.id,expectedVersion:s.plan.version});
    return {status:result.status,body:result.json()};
  };

  await t.test('13:27 到达，重开及重发保持原站；14:11 离开只写一次 44 分钟',async t=>{
    t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-09-29T05:27:00Z')});
    const {prefix}=await newPlan();
    const {plan}=await session(prefix);
    const place=plan.stops[0].place;
    const post=(type,extra={})=>invoke(server,'POST',prefix+'/action',{
      type,expectedCursor:0,expectedPlaceId:place.id,expectedVersion:plan.version,...extra
    });
    assert.equal((await post('complete')).status,409);
    assert.deepEqual((await session(prefix)).run.events,[]);
    await Promise.all(['arrive','arrive'].map(async type=>assert.equal((await post(type)).status,200)));
    const first=(await session(prefix)).run;
    assert.equal(first.cursor,0);
    assert.equal(first.arrived,true);
    assert.deepEqual(first.events.map(e=>e.type),['arrive']);
    assert.equal(first.events[0].at,'2026-09-29T05:27:00.000Z');
    t.mock.timers.tick(260);
    assert.equal((await post('arrive')).status,200);
    assert.equal((await post('complete',{expectedArrivalAt:'2026-09-29T05:26:00Z'})).status,409);
    assert.equal((await post('skip')).status,409);
    assert.equal((await post('swap',{index:0,place:samplePlaces[2]})).status,409);
    assert.deepEqual((await session(prefix)).run,first);
    t.mock.timers.tick(44*60*1000-260);
    const leave=()=>post('complete',{expectedArrivalAt:first.events[0].at});
    assert.equal((await leave()).status,200);
    assert.equal((await leave()).status,200);
    assert.equal((await post('arrive')).status,409);
    const later=(await session(prefix)).run;
    assert.equal(later.cursor,1);
    assert.equal(later.arrived,false);
    assert.deepEqual(later.events.map(e=>e.type),['arrive','complete']);
    assert.equal(Date.parse(later.events[1].at)-Date.parse(later.events[0].at),44*60000);
  });

  await t.test('未来日仅预览，记账与留文不会开始行程、产生打卡或提前跳站',async t=>{
    t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-09-28T15:59:50Z')});
    const req={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false};
    const plan=(await invoke(server,'POST','/api/plan',req)).json(),prefix='/api/plans/'+plan.id;
    const place=plan.stops[0].place;
    const post=type=>invoke(server,'POST',prefix+'/action',{type,expectedCursor:0,expectedPlaceId:place.id,expectedVersion:plan.version});
    assert.equal((await invoke(server,'PUT',prefix+'/entries/'+place.id,{note:'已订票',actualCost:16.5})).status,200);
    for(const action of ['arrive','complete','finish','skip'])assert.equal((await post(action)).status,409,action);
    assert.equal((await session(prefix)).run,null);
    t.mock.timers.tick(10000);
    assert.equal((await post('arrive')).status,200);
    const active=(await session(prefix)).run;
    assert.deepEqual(active.events.map(e=>[e.type,e.date]),[['arrive','2026-09-29']]);
  });

  await t.test('提前买票跳过后，原记录可退费；错误金额不会修改原始付款和文字',async()=>{
    const {prefix}=await newPlan(),{plan}=await session(prefix);
    const place=plan.stops[0].place;
    const path=prefix+'/entries/'+place.id;
    const write=payload=>invoke(server,'PUT',path,payload);
    const read=async()=>(await invoke(server,'GET',prefix+'/entries')).json().entries[place.id];
    assert.equal((await write({actualCost:55.6,note:'已预订展览'})).status,200);
    const skip=()=>invoke(server,'POST',prefix+'/action',{type:'skip',expectedCursor:0,expectedPlaceId:place.id,expectedVersion:plan.version});
    assert.equal((await skip()).status,200);
    assert.equal((await skip()).status,200);
    assert.deepEqual((await session(prefix)).run.events.map(e=>e.type),['skip']);
    assert.ok(!(await session(prefix)).plan.stops.some(s=>s.place.id===place.id));
    assert.equal((await act(prefix,'end')).status,200);
    const original=await read();
    for(const refund of [-1,55.61,1.001])assert.equal((await write({refund})).status,400);
    assert.deepEqual(await read(),original);
    assert.equal((await write({refund:10.01})).status,200);
    assert.deepEqual(await read(),{...original,updatedAt:(await read()).updatedAt,refund:10.01});
    assert.equal((await invoke(server,'PUT',prefix+'/entries/not-a-stop',{actualCost:1})).status,404);
  });

  // 一、中途结束：游标没走完，记 manual
  const early=await newPlan();
  const ended=await act(early.prefix,'end');
  assert.equal(ended.status,200);
  assert.equal(ended.body.run.status,'ended');
  assert.equal(ended.body.run.endedBy,'manual');
  assert.ok(ended.body.run.cursor<ended.body.plan.stops.length,'没走完就结束，游标停在原处');

  // 二、走完最后一站不会自己收尾：旅途界面据此才给得出那枚「结束本次行程」
  const full=await newPlan();
  const first=await session(full.prefix);
  const total=first.plan.stops.length;
  assert.ok(total>=2,'至少要两站才测得出「最后一站」');
  for(let i=0;i<total;i++){
    assert.equal((await act(full.prefix,'arrive')).status,200);
    const done=await act(full.prefix,'complete');
    assert.equal(done.status,200);
    assert.equal(done.body.run.status,'active','打卡只推游标，不收尾');
    assert.equal(done.body.run.cursor,i+1);
  }

  // 三、显式结束：游标已经在末尾，仍要能收，且记 manual
  const closed=await act(full.prefix,'end');
  assert.equal(closed.status,200);
  assert.equal(closed.body.run.status,'ended');
  assert.equal(closed.body.run.endedBy,'manual');
  assert.ok(closed.body.run.endedAt,'要留下结束时刻');
  assert.equal(closed.body.run.cursor,total);

  // 列表接口也要已经是 ended —— 行程页据此把它归到「已结束」
  const list=(await invoke(server,'GET','/api/plans')).json();
  assert.equal(list.items.find(p=>p.id===full.id).status,'ended');

  /* 末站到达以后，本人点击逛完并结束才写完成。 */
  const tail=await newPlan();
  const head=await session(tail.prefix);
  const count=head.plan.stops.length;
  for(let i=0;i<count-1;i++){
    assert.equal((await act(tail.prefix,'arrive')).status,200);
    const step=await act(tail.prefix,'complete');
    assert.equal(step.status,200);
  }
  const atLast=await session(tail.prefix);
  assert.equal(atLast.run.cursor,count-1,'已经走到最后一站');
  const lastStop=atLast.plan.stops[count-1];
  assert.equal((await act(tail.prefix,'finish')).status,409,'没有到达记录不能自动补成已到访');
  assert.equal((await act(tail.prefix,'arrive')).status,200);
  const finished=(await invoke(server,'POST',tail.prefix+'/action',{
    type:'finish',expectedCursor:atLast.run.cursor,expectedPlaceId:lastStop.place.id,expectedVersion:atLast.plan.version
  })).json();
  assert.equal(finished.run.status,'ended');
  assert.equal(finished.run.cursor,count,'最后这一站也要推进掉');
  assert.ok(finished.run.events.some(e=>e.type==='complete'&&e.place.id===lastStop.place.id),'最后一站也要留下到过的记录');

  /* 五、游标对不上（比如另一台设备刚打过卡）就不许收 —— 免得把别人的一步吞掉。 */
  const stale=await newPlan();
  const now=await session(stale.prefix);
  const rejected=await invoke(server,'POST',stale.prefix+'/action',{
    type:'finish',expectedCursor:now.run.cursor+1,expectedPlaceId:now.plan.stops[1]?.place.id,expectedVersion:now.plan.version
  });
  assert.equal(rejected.status,409);
  assert.equal((await session(stale.prefix)).run.status,'active');

  await t.test('先收藏、到访再结束后，同一地点可再次收藏并原地去重', async t => {
    t.mock.timers.enable({apis: ['Date'], now: Date.now() + 1000});
    const walk = await newPlan();
    const current = await session(walk.prefix);
    const place = current.plan.stops[0].place;
    const add = async body => (await invoke(server, 'POST', '/api/wishes', body)).json();
    const payload = {name: place.name, placeId: place.id, city: '广州', source: 'inspiration', shelf: 'local', reason: '想走一走'};
    const first = await add(payload);
    assert.equal(first.total, 1);
    t.mock.timers.tick(1000);
    assert.equal((await act(walk.prefix, 'arrive')).status, 200);
    assert.equal((await act(walk.prefix, 'end')).status, 200);
    assert.equal((await invoke(server, 'GET', '/api/wishes')).json().visited, 1);

    t.mock.timers.tick(1000);
    const repeat = await add({...payload, reason: '', shelf: 'online'});
    assert.equal(repeat.id, first.id);
    assert.equal(repeat.total, 1);
    assert.equal(repeat.visited, 0);
    assert.equal(repeat.open[0].shelf, 'online');
    assert.equal(repeat.open[0].reason, '想走一走');
    assert.ok(!repeat.existed);

    t.mock.timers.tick(1000);
    const twice = await add({...payload, reason: '再看夜景'});
    assert.equal(twice.existed, true);
    assert.equal(twice.total, 1);
    assert.equal(twice.open[0].createdAt, repeat.open[0].createdAt);
    assert.equal(twice.open[0].reason, '再看夜景');
    assert.equal(twice.open[0].shelf, 'online');
  });
});
