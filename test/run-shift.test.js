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

test('a live plan can be delayed or brought forward by any number of minutes',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-shift-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
  const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false};
  const plan=(await invoke(server,'POST','/api/plan',request)).json();
  const prefix='/api/plans/'+plan.id;
  let session=(await invoke(server,'POST',prefix+'/start',{})).json();
  const shift=async minutes=>{
    const result=await invoke(server,'POST',prefix+'/action',{type:'shift',minutes,expectedCursor:session.run.cursor,expectedPlaceId:session.plan.stops[session.run.cursor]?.place.id,expectedVersion:session.plan.version});
    if(result.status===200)session=result.json();
    return {status:result.status,body:result.json()};
  };
  const cursor=()=>session.plan.stops[session.run.cursor];
  const nextStop=()=>session.plan.stops[session.run.cursor+1];
  await invoke(server,'POST',prefix+'/action',{type:'arrive',expectedCursor:0,expectedPlaceId:plan.stops[0].place.id,expectedVersion:plan.version});
  session=(await invoke(server,'GET',prefix+'/run')).json();

  // 多待：这一站变长，后面的站点跟着往后排。
  const before={duration:cursor().duration,nextBegin:nextStop().begin};
  const delayed=await shift(30);
  assert.equal(delayed.status,200);
  assert.equal(cursor().duration,before.duration+30);
  assert.ok(nextStop().begin>before.nextBegin,'后面的站点要顺延');
  assert.ok(session.run.events.some(e=>e.type==='shift'&&e.minutes===30));

  // 提前：再减回来，时长与原先一致。
  const pulled=await shift(-30);
  assert.equal(pulled.status,200);
  assert.equal(cursor().duration,before.duration);

  // 分钟数本身要有边界，不能是 0 / 小数 / 超范围。
  for(const minutes of [0,15.5,'bad',null,241,-121])assert.equal((await shift(minutes)).status,400,'minutes='+minutes);

  // 停在 30～180 之外要说清还能调多少（editPlan 的停留时间区间）。
  const tooShort=await shift(-(cursor().duration-30+1));
  assert.equal(tooShort.status,400);
  assert.match(tooShort.body.error,/最少要留 30 分钟/);
  // 一路加到上限，再多加就报错。
  let guard=0;
  while(cursor().duration+15<=180&&guard++<20){const r=await shift(15);assert.equal(r.status,200);}
  const tooLong=await shift(15);
  assert.equal(tooLong.status,400);
  assert.match(tooLong.body.error,/最长留 180 分钟/);

  // 旧的固定档位仍然可用：再待 30 / 提前 15。
  const legacy=(await invoke(server,'POST',prefix+'/action',{type:'extend',expectedCursor:session.run.cursor,expectedPlaceId:cursor().place.id,expectedVersion:session.plan.version})).status;
  assert.equal(legacy,400,'已经到了上限，旧档位也该被同样的规则挡住');
});
