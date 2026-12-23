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

test('a stop keeps nine files and remembers the order you put them in',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-order-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>{fs.rmSync(dataDir,{recursive:true,force:true});delete process.env.DATE_AGENT_DATA_DIR;});
  const request={origin:samplePlaces[0],date:'2026-09-28',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',preferences:'安静',avoid:'',returnHome:true};
  const plan=(await invoke(server,'POST','/api/plan',request,{'content-type':'application/json'})).json();
  const [first,second]=plan.stops.map(stop=>stop.place.id),prefix=`/api/plans/${plan.id}`;
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==','base64');
  const upload=(place,name)=>invoke(server,'POST',`${prefix}/entries/${place}/media`,png,{'content-type':'image/png','x-file-name':encodeURIComponent(name)});
  const order=async place=>(await invoke(server,'GET',prefix+'/entries')).json().entries[place].media.map(m=>m.id);

  const ids=[];
  for(let i=1;i<=9;i++){
    const saved=await upload(first,`第 ${i} 张.png`);
    assert.equal(saved.status,200);
    ids.push(saved.json().entries[first].media.at(-1).id);
  }
  const full=await upload(first,'第十张.png');
  assert.equal(full.status,400);
  assert.match(full.json().error,/最多保存 9 个/);
  assert.deepEqual(await order(first),ids);

  // 新传的排在已有照片后面，不会插到人排好的顺序里
  const reversed=[...ids].reverse();
  const reorder=list=>invoke(server,'PUT',`${prefix}/entries/${first}/media-order`,{ids:list},{'content-type':'application/json'});
  const moved=await reorder(reversed);
  assert.equal(moved.status,200);
  assert.deepEqual(moved.json().entries[first].media.map(m=>m.id),reversed);
  assert.deepEqual(await order(first),reversed);

  // 少了、多了、重复、混进别的站，一律拒，库里的顺序不动
  assert.equal((await reorder(reversed.slice(1))).status,400);
  assert.equal((await reorder([...reversed,reversed[0]])).status,400);
  const foreign=(await upload(second,'别的站.png')).json().entries[second].media[0].id;
  assert.equal((await reorder([...reversed.slice(0,8),foreign])).status,400);
  assert.equal((await invoke(server,'PUT',`${prefix}/entries/unknown/media-order`,{ids:reversed},{'content-type':'application/json'})).status,404);
  assert.deepEqual(await order(first),reversed);

  // 删掉中间一张，剩下的顺序照旧；补一张落在最后
  const remove=await invoke(server,'DELETE',`${prefix}/media/${reversed[4]}`);
  assert.equal(remove.status,200);
  assert.deepEqual(await order(first),reversed.filter(id=>id!==reversed[4]));
  const last=await upload(first,'后来补的一张.png');
  assert.equal(last.status,200);
  assert.deepEqual(await order(first),[...reversed.filter(id=>id!==reversed[4]),last.json().entries[first].media.at(-1).id]);
});
