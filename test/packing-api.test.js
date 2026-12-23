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
  return {status:res.status,headers:res.headers,bytes:data,json(){return JSON.parse(data.toString())}};
}

test('packing persists independently from itinerary edits, rejects stale writes and isolates plans',async t=>{
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-packing-'));process.env.DATE_AGENT_DATA_DIR=dataDir;
 const {createServer}=await import('../server.js');const server=createServer();
 t.after(()=>{fs.rmSync(dataDir,{recursive:true,force:true});delete process.env.DATE_AGENT_DATA_DIR;});
 const request={origin:samplePlaces[0],date:'2026-10-07',startTime:'14:00',endTime:'21:30',transport:'transit',city:'广州',returnHome:true};
 const plan=(await invoke(server,'POST','/api/plan',request)).json();
 const other=(await invoke(server,'POST','/api/plan',request)).json();
 const url=`/api/plans/${plan.id}/packing`,value={name:'相机',quantity:2,packed:false,date:null,note:'放在背包里',carrier:'自己'};
 const result=await invoke(server,'POST',url,value);assert.equal(result.status,200);
 const item=result.json().items[0];assert.equal(item.packed,false);
 assert.deepEqual((await invoke(createServer(),'GET',url)).json().items,[item]);
 assert.equal((await invoke(server,'PUT',`/api/plans/${other.id}/packing/${item.id}`,{...item,packed:true})).status,404);
 const updated=await invoke(server,'PUT',url+'/'+item.id,{...item,packed:true});assert.equal(updated.json().items[0].packed,true);
 assert.equal((await invoke(server,'PUT',url+'/'+item.id,{...item,packed:false})).status,409);
 assert.equal((await invoke(server,'POST',url,{...value,date:'2026-10-08'})).status,400);
 assert.equal((await invoke(server,'POST',url,{...value,quantity:0})).status,400);
 const current=updated.json().items[0];assert.equal((await invoke(server,'DELETE',url+'/'+item.id,{version:current.version})).status,200);
 assert.equal((await invoke(server,'GET',url)).json().items.length,0);
});
