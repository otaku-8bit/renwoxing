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

/* 素材库定好一天之后，卡组往右就是把那处放进那天的末尾（待排序）。
   一次划几张要合成一次提交：逐条加会把整趟行程重排几遍，高德的路况也重查几遍。
   这里守住三件事：进的是那一天、重的跳过不报错、手填的（没坐标）也能进。 */
test('cards from the shelf land at the end of the chosen day',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-addmany-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));

  const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false,workspaceMode:true};
  const created=(await invoke(server,'POST','/api/plan',request)).json();
  const prefix='/api/plans/'+created.id;
  let plan=(await invoke(server,'POST',prefix+'/edit',{type:'workspaceInit',version:created.version})).json();
  const date=plan.workspace.days[0].date;
  const dayOf=body=>body.workspace.days.find(d=>d.date===date);
  const before=dayOf(plan).items.length;

  // 两张高德的点 + 一张手填的（粘正文拆出来、没有坐标）。
  const cards=[
    {id:samplePlaces[1].id,name:samplePlaces[1].name,address:'',location:samplePlaces[1].location,category:'walk',source:'search',duration:50},
    {id:samplePlaces[2].id,name:samplePlaces[2].name,address:'',location:samplePlaces[2].location,category:'activity',source:'search',duration:60},
    {id:'insp-manual-1',name:'巷口那家糖水铺',address:'',location:null,category:'activity',source:'manual',duration:60}
  ];
  const added=await invoke(server,'POST',prefix+'/edit',{type:'workspace',action:'addMany',date,value:cards,version:plan.version});
  assert.equal(added.status,200,'整批要能一次放进');
  let body=added.json();
  const names=dayOf(body).items.map(p=>p.name);
  const landed=dayOf(body).items.length;
  assert.equal(new Set(names).size,names.length,'同一处不能放两遍');
  assert.ok(landed>before,'确实落在这一天');
  assert.ok(landed<=before+3);
  assert.equal(names.at(-1),'巷口那家糖水铺','按划卡顺序追加，不插队');
  assert.equal(body.request.isDraft,true,'排程动过就是草稿，得再确认一次');
  assert.ok(dayOf(body).items.every(p=>p.category!=='lodging'));

  // 同一张卡再划一遍：跳过，不报错、也不重一份。
  const again=await invoke(server,'POST',prefix+'/edit',{type:'workspace',action:'addMany',date,value:cards,version:body.version});
  assert.equal(again.status,200,'重复的跳过而不是把整批拒掉');
  body=again.json();
  assert.equal(dayOf(body).items.length,landed);

  // 一天封顶 12 项，超了要说清是哪一天的账。
  const many=Array.from({length:12},(_,i)=>({id:`insp-extra-${i}`,name:`第 ${i+1} 处`,address:'',location:null,category:'activity',source:'manual',duration:60}));
  const overflow=await invoke(server,'POST',prefix+'/edit',{type:'workspace',action:'addMany',date,value:many,version:body.version});
  assert.equal(overflow.status,400);
  assert.match(overflow.json().error,/12/);
});
