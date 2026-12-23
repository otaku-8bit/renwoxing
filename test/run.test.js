import test from 'node:test';
import assert from 'node:assert/strict';
import { assertCurrentStop, availableRecordPlaces, canStartPlan, reanchorDelay, resolveRecordPlace } from '../lib/run.js';

const a={id:'a',name:'咖啡馆'};
const b={id:'b',name:'展馆'};
const plan={status:'estimated-feasible',version:1,stops:[{place:a},{place:b}]};

test('infeasible and empty plans cannot start even in sample mode',()=>{
  assert.equal(canStartPlan({...plan,mode:'sample',status:'infeasible'}),false);
  assert.equal(canStartPlan({...plan,stops:[]}),false);
  assert.equal(canStartPlan(plan),true);
});

test('a repeated action cannot operate on the next stop',()=>{
  const input={expectedCursor:0,expectedPlaceId:'a',expectedVersion:1};
  assert.equal(assertCurrentStop(plan,{status:'active',cursor:0},input).place.id,'a');
  assert.throws(()=>assertCurrentStop(plan,{status:'active',cursor:1},input),/路线已更新/);
  assert.throws(()=>assertCurrentStop({...plan,stops:[{place:b}]},{status:'active',cursor:0},input),/路线已更新/);
  assert.throws(()=>assertCurrentStop({...plan,version:2},{status:'active',cursor:0},input),/路线已更新/);
});

test('a note after completing a stop defaults to the most recently visited place',()=>{
  const run={cursor:1,events:[{type:'arrive',place:a},{type:'complete',place:a}]};
  assert.deepEqual(availableRecordPlaces(plan,run).map(place=>place.id),['a','b']);
  assert.equal(resolveRecordPlace(plan,run).id,'a');
  assert.equal(resolveRecordPlace(plan,run,'b').id,'b');
  assert.throws(()=>resolveRecordPlace(plan,run,'missing'),/请选择记录对应的地点/);
});

/* 现场换了一处，这一站的时间得跟着人走：盘上写着 10:49 到，人现在 15:00 才站到门口。
   不挪的话后面每一站都显示已经走过 —— 换了跟没换一样。 */
test('a swapped stop is pulled back to the current moment',()=>{
  const stop={date:'2026-11-17',begin:'10:49',leave:'12:09'};
  assert.equal(reanchorDelay(stop,{now:900,today:'2026-11-17'}),251);
  // 还没到点，或者刚刚过两三分钟：不挪
  assert.equal(reanchorDelay(stop,{now:600,today:'2026-11-17'}),0);
  assert.equal(reanchorDelay(stop,{now:650,today:'2026-11-17'}),0);
  // 不是今天的站（明天的行程、别的日子）不动
  assert.equal(reanchorDelay(stop,{now:1200,today:'2026-11-18'}),0);
  // 时刻不确定的站（通勤时间待补）不硬挪
  assert.equal(reanchorDelay({date:'2026-11-17',begin:''},{now:1200,today:'2026-11-17'}),0);
});

test('守时和锁定的站不会被挪到此刻',()=>{
  const stop={date:'2026-11-17',begin:'10:49',leave:'12:09'};
  assert.equal(reanchorDelay(stop,{now:900,today:'2026-11-17',lock:'time'}),0);
  assert.equal(reanchorDelay(stop,{now:900,today:'2026-11-17',lock:'all'}),0);
  assert.equal(reanchorDelay(stop,{now:900,today:'2026-11-17',lock:'must'}),251);
  assert.equal(reanchorDelay(stop,{now:900,today:'2026-11-17',lock:'none'}),251);
});
