import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {Readable, Writable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {samplePlaces} from '../lib/places.js';

async function invoke(server,method,url,body,status=200){
  const req=Readable.from(body==null?[]:[Buffer.from(JSON.stringify(body))]);
  Object.assign(req,{method,url,headers:{host:'127.0.0.1:4173','content-type':'application/json'}});
  const chunks=[],res=new Writable({write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done();}});
  res.writeHead=value=>{res.status=value;};
  server.emit('request',req,res);
  await once(res,'finish');
  const result=JSON.parse(Buffer.concat(chunks).toString());
  assert.equal(res.status,status,method+' '+url+' '+(result.error||''));
  return result;
}

test('换站原入口串联池内、池外、组合、重新打开、撤销，以及旧行程的恢复',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'renwoxing-backup-swap-'));
  process.env.DATE_AGENT_DATA_DIR=dir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer(),db=new DatabaseSync(path.join(dir,'app.sqlite'));
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
  const first='2026-12-15',second='2026-12-18',extra='2026-12-20';
  const [origin,a,b,c,pooled,external]=samplePlaces;
  const selectedPlaces=[a,b,c,pooled].map(place=>({...place,category:'activity',duration:45}));
  let plan=await invoke(server,'POST','/api/plan',{origin,date:first,endDate:second,dateMode:'flexible',
    selectedDates:[first,second],startTime:'09:00',endTime:'22:00',transport:'walking',city:'广州',
    returnHome:false,workspaceMode:true,selectionMethod:'explicit',selectedPlaces});
  const url='/api/plans/'+plan.id;
  const post=(action,body,status)=>invoke(server,'POST',url+'/'+action,body,status);
  const get=()=>invoke(server,'GET',url);
  for(const [id,date] of [[a.id,first],[b.id,second],[c.id,second]]){
    plan=await post('edit',{type:'workspace',action:'assign',id,date,version:plan.version});
  }
  plan=await post('backups',{index:1,place:pooled,version:plan.version});
  plan=await post('backups',{index:2,place:external,version:plan.version});
  const original=await get();
  assert.deepEqual(original.workspace.pool.map(p=>p.id),[pooled.id]);
  const combo=await invoke(server,'GET',url+'/backup-combo');
  assert.deepEqual(combo.runs.map(run=>run.indexes),[[0],[1,2]]);
  assert.ok(combo.runs[1].window.minutes>0&&combo.runs[1].window.minutes<=780);

  const candidates=[{index:1,place:pooled},{index:2,place:external}];
  for(const items of [[candidates[0]],[candidates[1]],candidates]){
    const preview=await post('swap',{items,apply:false,version:plan.version});
    assert.ok(Number(preview.preview.begin.split(':')[0])>=72,'预览属于第 4 个日历日');
    assert.deepEqual((await get()).workspace,original.workspace);
    const swapped=await post('swap',{items,apply:true,version:plan.version});
    const reread=await get();
    assert.equal(swapped.version,plan.version+1);
    for(const {index,place} of items){
      assert.equal(reread.stops[index].date,second);
      assert.equal(reread.stops[index].place.dayOffset,3);
      assert.equal(reread.workspace.days[1].items[index-1].id,place.id);
      assert.equal(reread.backups[place.id][0].place.id,original.stops[index].place.id);
      assert.ok(!reread.workspace.pool.some(item=>item.id===place.id));
    }
    await post('swap',{items,apply:true,version:plan.version},409);
    const noted=await post('edit',{type:'workspace',action:'day',date:second,value:{note:'带相机'},version:swapped.version});
    const extended=await post('edit',{type:'workspace',action:'addDays',dates:[extra],version:noted.version});
    assert.deepEqual(extended.workspace.days.map(d=>d.date),[first,second,extra]);
    let restored=extended;
    for(let i=0;i<3;i++)restored=await post('undo',{version:restored.version});
    assert.deepEqual(restored.workspace,original.workspace);
    assert.deepEqual(restored.stops,original.stops);
    assert.deepEqual(restored.backups,original.backups);
    plan=restored;
  }

  // 复现旧版本落盘形状：池内地点已在第二天的行程表，执行时间仍在首日，待安排也还有一份。
  const applied=await post('swap',{items:[candidates[0]],apply:true,version:plan.version});
  const stored=JSON.parse(db.prepare('select body from plans where id=?').get(plan.id).body);
  const damaged=structuredClone(stored);
  damaged.workspace.pool.push(original.workspace.pool[0]);
  delete damaged.stops[1].place.dayOffset;
  delete damaged.workspace.days[1].items[0].dayOffset;
  damaged.stops[1].date=first;
  for(const key of ['arrival','begin','leave'])damaged.stops[1][key]=damaged.stops[1][key].replace(/^\d+/,h=>String(Number(h)%24).padStart(2,'0'));
  const seedDamage=()=>db.prepare('update plans set body=? where id=?').run(JSON.stringify(damaged),plan.id);
  const storedBody=()=>db.prepare('select body from plans where id=?').get(plan.id).body;
  const storeRun=run=>db.prepare('insert or replace into date_runs(plan_id,body) values(?,?)').run(plan.id,JSON.stringify(run));
  const clearRun=()=>db.prepare('delete from date_runs where plan_id=?').run(plan.id);
  seedDamage();
  const directRun=await invoke(server,'GET',url+'/run');
  assert.deepEqual(directRun.plan.stops,applied.stops);
  const listing=await invoke(server,'GET','/api/plans');
  assert.equal(listing.items.find(item=>item.id===plan.id).places[1].t,second);
  assert.equal(storedBody(),JSON.stringify(damaged),'浏览列表与执行页只做展示');

  for(const run of [
    {status:'active',cursor:0,arrived:true,events:[{type:'arrive',place:damaged.stops[0].place}]},
    {status:'ended',cursor:0,events:[],endedBy:'manual'}
  ]){
    storeRun(run);
    const list=await invoke(server,'GET','/api/plans');
    assert.equal(list.items.find(item=>item.id===plan.id).places[1].t,first);
    assert.deepEqual((await get()).stops,damaged.stops);
    const current=await invoke(server,'GET',url+'/run');
    assert.deepEqual(current.plan.stops,damaged.stops);
    assert.deepEqual(current.run,run);
    assert.equal(storedBody(),JSON.stringify(damaged),'现场记录已经落下，三个读取入口都保留冻结排程');
  }
  const frozenNote=await post('edit',{type:'workspace',action:'day',date:second,value:{note:'结束后补记'},version:damaged.version});
  const withNote=structuredClone(damaged);
  withNote.workspace.days.find(d=>d.date===second).note='结束后补记';
  withNote.version++;
  assert.equal(frozenNote.version,withNote.version);
  assert.deepEqual(JSON.parse(storedBody()),withNote,'补记只更新备注和编辑版本，其他字段原样保留');
  await post('edit',{type:'workspace',action:'addDays',dates:[extra],version:withNote.version},409);
  seedDamage();
  storeRun({status:'active',cursor:0,arrived:false,events:[],records:[]});
  const repaired=await get();
  assert.deepEqual(repaired.stops,applied.stops);
  assert.deepEqual(repaired.workspace,applied.workspace);
  assert.equal(repaired.version,applied.version);
  assert.deepEqual(JSON.parse(db.prepare('select body from plans where id=?').get(plan.id).body),stored);
  // 首次真实操作把刚才可编辑的排程定下来；打卡之后不能跳回旧日期。
  seedDamage();
  await post('action',{type:'arrive',expectedCursor:0,expectedPlaceId:damaged.stops[0].place.id,expectedVersion:damaged.version});
  assert.deepEqual(JSON.parse(storedBody()),stored);
  assert.deepEqual((await invoke(server,'GET',url+'/run')).plan.stops,repaired.stops);
  clearRun();
  seedDamage();
  const edited=await post('edit',{type:'workspace',action:'day',date:second,value:{note:'恢复后再记'},version:applied.version});
  assert.deepEqual(edited.stops,applied.stops);
  const undo=await post('undo',{version:edited.version});
  assert.deepEqual(undo.stops,applied.stops);
  assert.deepEqual(undo.workspace,applied.workspace);
  const originalAgain=await post('undo',{version:undo.version});
  assert.deepEqual(originalAgain.workspace,original.workspace);

  // 池外备选并没有重复条目，即使用户之后清空了备选，原定日期仍可从工作台恢复。
  const last=await post('swap',{items:[candidates[1]],apply:true,version:originalAgain.version});
  const externalDamage=JSON.parse(db.prepare('select body from plans where id=?').get(plan.id).body);
  delete externalDamage.stops[2].place.dayOffset;
  delete externalDamage.workspace.days[1].items[1].dayOffset;
  delete externalDamage.backups[external.id];
  externalDamage.stops[2].date=first;
  db.prepare('update plans set body=? where id=?').run(JSON.stringify(externalDamage),plan.id);
  const externalRepaired=await get();
  assert.deepEqual(externalRepaired.stops,last.stops);
  assert.deepEqual(externalRepaired.workspace,last.workspace);
  assert.equal(externalRepaired.backups[external.id],undefined);
});
