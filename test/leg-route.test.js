import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { Readable, Writable } from 'node:stream';
import { samplePlaces } from '../lib/places.js';

async function invoke(server,method,url,body){
  const bytes=body==null?null:Buffer.from(JSON.stringify(body));
  const req=Readable.from(bytes?[bytes]:[]);Object.assign(req,{method,url,headers:{host:'127.0.0.1:4173'}});
  const chunks=[];
  const res=new Writable({write(chunk,encoding,callback){chunks.push(Buffer.from(chunk));callback();}});
  res.writeHead=(status,responseHeaders)=>{res.status=status;res.headers=responseHeaders;};
  server.emit('request',req,res);
  await once(res,'finish');
  return {status:res.status,json(){return JSON.parse(Buffer.concat(chunks).toString())}};
}

/* 旅途里「怎么走」靠这一条：只算这一段、不写库。
   它要是偷偷改了 version，人也走、排程也动，两本账就对不上了。 */
test('a leg can be looked up in any mode without touching the plan',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-leg-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));

  const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'walking',city:'广州',returnHome:false};
  const created=(await invoke(server,'POST','/api/plan',request)).json();
  const prefix='/api/plans/'+created.id;
  const version=created.version;

  const walk=(await invoke(server,'GET',prefix+'/leg/1?transport=walking')).json();
  assert.equal(walk.index,1);
  assert.equal(walk.transport,'walking');
  assert.ok(walk.minutes>0,'这一段要给得出分钟数');
  // 弹层里那张小地图要靠这条线画出来；没有也必须是空数组，前端不用自己判类型。
  assert.ok(Array.isArray(walk.geometry),'路线应回一组坐标（没有时也要是空数组）');
  assert.equal((await invoke(server,'GET',prefix)).json().version,version,'查路不该动计划版本');

  // 换一种走法：能查，且仍然不动计划
  const drive=(await invoke(server,'GET',prefix+'/leg/1?transport=driving')).json();
  assert.equal(drive.transport,'driving');
  assert.ok(drive.minutes>0);
  assert.equal((await invoke(server,'GET',prefix)).json().version,version);

  // 越界：第 0 段与不存在的段都不该编一条路线出来
  assert.equal((await invoke(server,'GET',prefix+'/leg/0')).status,400);
  assert.equal((await invoke(server,'GET',prefix+'/leg/99')).status,400);
});
