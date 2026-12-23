import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlan,editPlan,editedPlace,recoverBackupPlacement} from '../lib/planner.js';
import {canStartPlan} from '../lib/run.js';
import {lockLevel} from '../lib/anchors.js';
import {samplePlaces} from '../lib/places.js';

const dates=['2026-12-25','2026-12-26','2026-12-27'];
const sample={mode:'sample',route:async()=>({minutes:7,source:'sample',fare:0})};
const make=options=>createPlan({
  origin:samplePlaces[0],date:dates[0],endDate:dates[2],startTime:'09:00',endTime:'21:30',
  startFromOrigin:false,transport:'walking',selectionMethod:'explicit',workspaceMode:true,selectedPlaces:[],...options
},sample);
const edit=(plan,action,fields={})=>editPlan(plan,{type:'workspace',action,...fields},sample);
const add=(plan,value,index=0)=>edit(plan,'add',{date:dates[index],value});
const room={source:'manual',category:'lodging',name:'江畔民宿',checkIn:dates[0],checkOut:dates[1],checkInTime:'18:00',checkOutTime:'09:00'};
const rail={source:'manual',category:'journey',journeyMode:'rail',name:'D1234',fixedStart:'09:30',duration:120,departure:'广州南',destination:'长沙南'};

test('固定班次保留票面时刻和最早赶到时刻，确认拒绝错过的车次',async()=>{
 let plan=await make({startFromOrigin:true});
 plan=await add(plan,{...samplePlaces[1],duration:70});
 plan=await add(plan,rail);
 const stop=plan.stops[1];
 assert.deepEqual([stop.arrival,stop.begin,stop.leave,stop.wait],['10:27','09:30','11:30',null]);
 assert.match(stop.conflict,/上站 10:27 结束，比发车晚 57 分钟/);
 assert.equal(plan.status,'infeasible');
 await assert.rejects(edit(plan,'confirm'),/无法.*09:30/);
 const corrected=await edit(plan,'item',{id:stop.place.id,date:dates[0],value:{fixedStart:'11:00'}});
 assert.equal(corrected.stops[1].begin,'11:00');
 assert.equal(corrected.stops[1].conflict,undefined);
 assert.ok(canStartPlan(await edit(corrected,'confirm')));
});

test('连续住宿一、两夜及当日退房按实际日截止，确认后能出发',async()=>{
 for(const [nights,leave] of [[0,'20:00'],[1,'33:00'],[2,'57:00']]){
  const plan=await add(await make(),{...room,checkOut:dates[nights],checkOutTime:nights?'09:00':'20:00'});
  assert.equal(plan.stops[0].leave,leave);
  assert.ok(!plan.issues.some(issue=>issue.includes('截止时间')));
  assert.ok(canStartPlan(await edit(plan,'confirm')));
 }
});

test('退房日期越界、漏选日期、非法时刻、先退后住不会写入',async()=>{
 const plan=await make();
 for(const [row,message] of [[{checkOut:dates[0]},/退房需晚于/],[{checkOut:'2026-12-28'},/超出行程/],[{checkInTime:'25:20'},/时间无效/]]){
  await assert.rejects(add(plan,{...room,...row}),message);
 }
 const flexible=await make({dateMode:'flexible',selectedDates:[dates[0],dates[2]]});
 await assert.rejects(add(flexible,{...room,checkOut:dates[2]}),/连续/);
 assert.equal(plan.workspace.days[0].items.length,0);
});

test('真正超时或退房太晚影响衔接时保留草稿并显示原因',async()=>{
 const afterClose=await add(await make(),{...room,checkInTime:'22:10'});
 assert.match(afterClose.stops[0].conflict,/入住.*21:30/);
 const late=await add(await make(),{...room,checkOutTime:'22:30'});
 assert.match(late.stops[0].conflict,/退房超过 2026-12-26 21:30/);
 await assert.rejects(edit(late,'confirm'),/退房超过/);
 const stay=await add(await make(),{...room,checkOutTime:'10:00'});
 const clash=await add(stay,rail,1);
 assert.match(clash.stops[1].conflict,/10:00 退房.*发车晚 30 分钟/);
 assert.equal(clash.stops[1].begin,'33:30');
 await assert.rejects(edit(clash,'confirm'),/发车晚/);
});

test('跨夜班次按抵达日期衔接，跳选漏掉抵达日和真正超时仍需处理',async()=>{
 const night={...rail,fixedStart:'21:00',duration:780};
 const plan=await add(await make(),night);
 assert.equal(plan.stops[0].leave,'34:00');
 assert.ok(canStartPlan(await edit(plan,'confirm')));
 const next=await add(plan,{...rail,name:'D5678'},1);
 assert.match(next.stops[1].conflict,/10:00 抵达.*发车晚 30 分钟/);
 const gap=await add(await make({dateMode:'flexible',selectedDates:[dates[0],dates[2]]}),night);
 assert.match(gap.stops[0].conflict,/跨日抵达.*冲突/);
 const late=await add(await make(),{...night,duration:1520});
 assert.match(late.stops[0].conflict,/抵达超过 2026-12-26 21:30/);
 for(const duration of [0,-1,2880])await assert.rejects(add(await make(),{...night,duration}),/交通时长/);
});

test('时段按同一对保存，非法组合不影响原有时段',async()=>{
 const plan=await make();
 const time=value=>edit(plan,'day',{date:dates[1],value});
 await assert.rejects(time({startTime:'22:00',endTime:'21:30'}),/结束时间需晚于/);
 const result=await time({startTime:'22:00',endTime:'23:00'});
 assert.deepEqual(result.workspace.days.map(day=>[day.startTime,day.endTime]),[['09:00','21:30'],['22:00','23:00'],['09:00','21:30']]);
});

test('旧行程只修复失真的固定班次和误报的跨夜截止，重复打开无需重算',async()=>{
 const stay=await add(await make(),room);
 stay.status='infeasible';stay.issues=['江畔民宿 最早 第 2 天 09:00 结束，超过 2026-12-25 21:30 截止时间'];
 const repaired=await recoverBackupPlacement(stay);
 assert.notEqual(repaired.status,'infeasible');
 assert.equal(await recoverBackupPlacement(repaired),repaired);
 assert.equal(repaired.version,stay.version);
 let plan=await make({startFromOrigin:true});
 plan=await add(plan,{...samplePlaces[1],duration:70});
 plan=await add(plan,rail);
 Object.assign(plan.stops[1],{begin:'10:27',leave:'12:27',conflict:null});
 const restored=await recoverBackupPlacement(plan);
 assert.equal(restored.stops[1].begin,'09:30');
 assert.equal(restored.stops[1].leave,'11:30');
 assert.equal(await recoverBackupPlacement(restored),restored);
});

test('凭证班次保留日期、时间和零元票价，解锁不改时间、不计作支出',async()=>{
 const ticket=editedPlace({...rail,ticketId:'T1',ticketDate:dates[0],ticketArrivalDate:dates[0],ticketEnd:'11:30',ticketLocked:true,ticketPrice:0});
 assert.equal(lockLevel(ticket),'all');assert.equal(ticket.ticketPrice,0);assert.equal(ticket.costPerPerson,null);
 const plan=await add(await make(),rail);
 const id=plan.stops[0].place.id;
 for(const item of [plan.workspace.days[0].items[0],plan.stops[0].place])Object.assign(item,{...ticket,id});
 const free=await edit(plan,'unlockTicket',{id});
 const p=free.workspace.days[0].items[0];
 assert.equal(p.ticketLocked,false);
 assert.equal(lockLevel(p),'time');
 assert.deepEqual([p.ticketDate,p.ticketArrivalDate,p.fixedStart,p.ticketEnd,p.duration],[dates[0],dates[0],'09:30','11:30',120]);
 assert.ok(free.request.isDraft);
 await assert.rejects(edit(free,'unlockTicket',{id}),/找不到/);
});

test('已锁车票不允许拖动、挪日、删除抵达日或从旧版编辑绕过，解锁后可改',async()=>{
 const ticket={...rail,ticketId:'night',ticketDate:dates[0],ticketArrivalDate:dates[1],ticketEnd:'01:00',fixedStart:'21:00',duration:240,ticketLocked:true};
 let plan=await add(await make(),{...samplePlaces[1],duration:70});
 plan=await add(plan,ticket);
 const id=plan.stops[1].place.id;
 const rejected=err=>err.status===409&&err.code==='TICKET_LOCKED'&&err.message.includes('交通详情手动解锁');
 for(const [action,fields] of [
  ['assign',{id,date:dates[1]}],['item',{id,value:{fixedStart:'21:30'}}],['remove',{id}],['unassign',{id}],
  ['removeDay',{date:dates[0]}],['removeDay',{date:dates[1]}],['reorder',{date:dates[0],ids:[id,plan.stops[0].place.id]}]
 ])await assert.rejects(edit(plan,action,fields),rejected);
 for(const change of [{type:'move',index:0,value:1},{type:'setDay',index:1,value:1},{type:'setTime',index:1,value:'20:30'},
  {type:'duration',index:1,value:120},{type:'remove',index:1},{type:'replaceMany',value:[{index:1,place:samplePlaces[2]}]}]){
  await assert.rejects(editPlan(plan,change,sample),rejected);
 }
 const free=await edit(plan,'unlockTicket',{id});
 const moved=await edit(free,'assign',{id,date:dates[1]});
 assert.equal(moved.workspace.days[1].items[0].fixedStart,'21:00');
 assert.equal(moved.workspace.days[1].items[0].ticketLocked,false);
});

test('新的一天重新估时，前一天待补的通勤仍会阻止误确认',async()=>{
 const first=await add(await make({startFromOrigin:true}),{name:'手填景点',source:'manual',category:'activity',duration:30});
 const plan=await add(first,rail,1);
 assert.equal(plan.stops[1].begin,'33:30');
 assert.equal(plan.stops[1].timeUncertain,false);
 assert.equal(plan.status,'infeasible');
 await assert.rejects(edit(plan,'confirm'),/通勤时间待填写/);
 const fixed=await edit(plan,'transport',{date:dates[0],id:plan.stops[0].place.id,value:'walking',minutes:10});
 assert.ok(canStartPlan(await edit(fixed,'confirm')));
});

test('跳选日期的排程提醒与实际第几天一致',async()=>{
 const flexible=await make({dateMode:'flexible',selectedDates:[dates[0],dates[2]]});
 const plan=await add(flexible,{...rail,fixedStart:'20:30'},2);
 assert.match(plan.stops[0].conflict,/第 2 天 22:30/);
});
