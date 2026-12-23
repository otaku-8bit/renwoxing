import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { Readable, Writable } from 'node:stream';
import { samplePlaces } from '../lib/places.js';
import { minutes } from '../lib/planner.js';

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
test('the in-trip time card moves arrival and departure, even for a stop that is not current',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-adjust-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
  const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false};
  const plan=(await invoke(server,'POST','/api/plan',request)).json();
  const prefix='/api/plans/'+plan.id;
  let session=(await invoke(server,'POST',prefix+'/start',{})).json();
  const adjust=async(payload)=>{
    const result=await invoke(server,'POST',prefix+'/action',{type:'adjust',...payload,expectedCursor:session.run.cursor,expectedPlaceId:session.plan.stops[session.run.cursor]?.place.id,expectedVersion:session.plan.version});
    if(result.status===200)session=result.json();
    return {status:result.status,body:result.json()};
  };
  const stop=i=>session.plan.stops[i];

  // 离开：多待 20 分钟，停留变长、后面的站顺延，游标不动。
  const first={duration:stop(0).duration,nextBegin:stop(1).begin};
  const longer=await adjust({index:0,field:'leave',minutes:20});
  assert.equal(longer.status,200);
  assert.equal(stop(0).duration,first.duration+20);
  assert.ok(minutes(stop(1).begin)>minutes(first.nextBegin));
  assert.equal(session.run.cursor,0);

  // 到店：晚到 15 分钟，到店与离开一起后移，停留时长不变。
  const beforeArrive={begin:stop(0).begin,leave:stop(0).leave,duration:stop(0).duration};
  const later=await adjust({index:0,field:'arrive',minutes:15});
  assert.equal(later.status,200);
  assert.equal(minutes(stop(0).begin),minutes(beforeArrive.begin)+15);
  assert.equal(minutes(stop(0).leave),minutes(beforeArrive.leave)+15);
  assert.equal(stop(0).duration,beforeArrive.duration);
  assert.ok(session.run.events.some(e=>e.type==='adjust'&&e.field==='arrive'&&e.minutes===15));

  // 早到：再调回来。
  const earlier=await adjust({index:0,field:'arrive',minutes:-15});
  assert.equal(earlier.status,200);
  assert.equal(stop(0).begin,beforeArrive.begin);

  // 不是当前站也能改：看见晚一点那站要提前走，不用先走过去。
  const secondDuration=stop(1).duration;
  const other=await adjust({index:1,field:'leave',minutes:-15});
  assert.equal(other.status,200);
  assert.equal(stop(1).duration,secondDuration-15);

  // 边界：0 分钟、越界、没这号站、停留出 30～180 都要拦住。
  for(const payload of [
    {index:0,field:'arrive',minutes:0},
    {index:0,field:'arrive',minutes:241},
    {index:0,field:'leave',minutes:'bad'},
    {index:99,field:'arrive',minutes:10},
    {index:-1,field:'leave',minutes:10},
    {index:0,field:'leave',minutes:-(stop(0).duration-30+1)},
    {index:0,field:'leave',minutes:999}
  ])assert.equal((await adjust(payload)).status,400,JSON.stringify(payload));
});
