import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {Readable, Writable} from 'node:stream';
import {samplePlaces} from '../lib/places.js';

async function invoke(server,method,url,body){
 const req=Readable.from(body==null?[]:[Buffer.from(JSON.stringify(body))]);
 Object.assign(req,{method,url,headers:{host:'127.0.0.1:4173','content-type':'application/json'}});
 const chunks=[];const res=new Writable({write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done();}});
 res.writeHead=status=>{res.status=status;};server.emit('request',req,res);await once(res,'finish');
 return {status:res.status,data:JSON.parse(Buffer.concat(chunks).toString())};
}

test('multi-day edits remain isolated to the selected plan and enforce version, date and capacity',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'renwoxing-multiday-'));
 process.env.DATE_AGENT_DATA_DIR=dir;process.env.AMAP_WEB_KEY='';
 const {createServer}=await import('../server.js');const server=createServer();
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const first='2027-01-05',second='2027-01-08',other='2027-01-06';
 const request={origin:samplePlaces[0],date:first,endDate:second,dateMode:'flexible',selectedDates:[first,second],startTime:'09:00',endTime:'21:30',budget:500,transport:'walking',city:'广州',returnHome:false,workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[]};
 const create=async()=>{const result=await invoke(server,'POST','/api/plan',request);assert.equal(result.status,200,JSON.stringify(result.data));return result.data;};
 const plan=await create(),unrelated=await create(),prefix='/api/plans/'+plan.id,unrelatedPrefix='/api/plans/'+unrelated.id;
 const places=(prefix,count)=>Array.from({length:count},(_,i)=>({id:`${prefix}-${i}`,name:`${prefix} ${i+1}`,address:'',location:null,category:'activity',source:'manual',duration:30}));
 const batch=(date,value,version)=>invoke(server,'POST',prefix+'/edit',{type:'workspace',action:'addMany',date,value,version});
 const day=(p,date)=>p.workspace.days.find(d=>d.date===date).items.map(p=>p.id);
 const firstCards=places('first',2),secondCards=places('second',2);

 const firstWrite=await batch(first,firstCards,plan.version);assert.equal(firstWrite.status,200,JSON.stringify(firstWrite.data));
 assert.deepEqual(day(firstWrite.data,first),firstCards.map(p=>p.id));
 const stale=await batch(second,secondCards,plan.version);assert.equal(stale.status,409);
 const afterConflict=await invoke(server,'GET',prefix);assert.equal(afterConflict.status,200);
 assert.deepEqual(day(afterConflict.data,first),firstCards.map(p=>p.id));assert.deepEqual(day(afterConflict.data,second),[]);
 const secondWrite=await batch(second,secondCards,afterConflict.data.version);assert.equal(secondWrite.status,200,JSON.stringify(secondWrite.data));
 assert.deepEqual(day(secondWrite.data,first),firstCards.map(p=>p.id));assert.deepEqual(day(secondWrite.data,second),secondCards.map(p=>p.id));
 const notSelected=await batch(other,places('wrong-date',1),secondWrite.data.version);assert.equal(notSelected.status,400);
 const fill=await batch(first,places('fill',10),secondWrite.data.version);assert.equal(fill.status,200,JSON.stringify(fill.data));
 const overflow=await batch(first,places('overflow',1),fill.data.version);assert.equal(overflow.status,400);assert.match(overflow.data.error,/12/);
 const reread=await invoke(server,'GET',prefix);assert.deepEqual(day(reread.data,first),[...firstCards,...places('fill',10)].map(p=>p.id));assert.deepEqual(day(reread.data,second),secondCards.map(p=>p.id));
 const untouched=await invoke(server,'GET',unrelatedPrefix);assert.equal(untouched.status,200);assert.deepEqual(untouched.data.workspace,unrelated.workspace);
});
