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
  const data=Buffer.concat(chunks);
  return {status:res.status,json(){return JSON.parse(data.toString())}};
}

/* 从灵感页「挑一天」定完日子过来的：地方和时间都在他手上，
   建行程这一步就该把这几天排好，而不是先建一条空的、让他往天里一个个拖。
   seedDays 只有那一条入参带 —— 不带的时候还是老样子（全进待安排）。 */
test('seedDays: places land straight into the chosen days',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-seed-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));

  const picked=samplePlaces.slice(1,5).map(place=>({
    id:place.id,name:place.name,address:'',location:place.location,category:place.category,source:'manual',duration:60
  }));
  const base={origin:samplePlaces[0],date:'2026-09-29',endDate:'2026-09-30',startTime:'09:00',endTime:'20:00',budget:800,transport:'transit',city:'广州',returnHome:false,workspaceMode:true,selectionMethod:'explicit'};

  // 不带 seedDays：老样子，全在「待安排」里。
  const plain=(await invoke(server,'POST','/api/plan',{...base,selectedPlaces:picked})).json();
  assert.equal(plain.workspace.pool.length,picked.length,'没带日子就还是先放着');
  assert.equal(plain.workspace.days.flatMap(d=>d.items).length,0);

  // 带了这两天：2 + 2，待安排空着。
  const seeded=(await invoke(server,'POST','/api/plan',{...base,selectedPlaces:picked,seedDays:['2026-09-29','2026-09-30']})).json();
  assert.equal(seeded.workspace.days.length,2);
  assert.deepEqual(seeded.workspace.days.map(d=>d.items.length),[2,2],'按顺序均分，靠前的天先拿');
  assert.equal(seeded.workspace.pool.length,0,'一处都不留在待安排');
  /* 顺序就是人划卡的顺序，不重排成「第 1、3 处」那种跳着的 */
  assert.deepEqual(seeded.workspace.days[0].items.map(p=>p.name),picked.slice(0,2).map(p=>p.name));
  assert.deepEqual(seeded.workspace.days[1].items.map(p=>p.name),picked.slice(2).map(p=>p.name));
  assert.equal(seeded.stops.length,4,'排出现场还是四站');
  assert.equal(seeded.request.isDraft,true);

  /* 灵感这条线上没有省市区：这几处在哪座城，就从那座城出门。
     出发参考点按这批地方自己取（几何中心），标成 approximate ——
     既不假装是用户的真实起点，也不要求他为已挑好的地方再点三个下拉。
     （同一个 server / 同一个库：server.js 的库路径是模块级单例，换 dataDir 不生效。） */
  const cityBody={...base,originSelection:'city',origin:null,region:null,startFromOrigin:false,selectedPlaces:picked};
  const byCity=(await invoke(server,'POST','/api/plan',cityBody)).json();
  assert.equal(byCity.request.origin.approximate,true,'这是参考点，不是他真从这儿出门');
  assert.equal(byCity.request.origin.name,'广州一带的参考出发点');
  assert.equal(byCity.request.origin.location.length,2);
  /* 中心在这几处之间，不是某一处的坐标。 */
  const lng=picked.reduce((sum,p)=>sum+p.location[0],0)/picked.length;
  assert.ok(Math.abs(byCity.request.origin.location[0]-lng)<1e-3);
  assert.equal(byCity.workspace.pool.length,picked.length,'不带 seedDays 时照旧先放在待安排');
  assert.equal(byCity.request.startFromOrigin,false,'参考点不代表真从这儿迈出门');

  /* 一处坐标都没有：宁可让他选一次，也不编一个出发点。 */
  const blind=await invoke(server,'POST','/api/plan',{...cityBody,selectedPlaces:picked.map(p=>({...p,location:null}))});
  assert.equal(blind.status,400);
  assert.match(blind.json().error,/坐标/);
});
