import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlan,editPlan,validateRequest} from '../lib/planner.js';
import {canStartPlan} from '../lib/run.js';
import {tripDate,tripDays,dayOffset,localClock} from '../lib/trip.js';
import {samplePlaces} from '../lib/places.js';
const req={origin:samplePlaces[0],date:'2026-10-05',endDate:'2026-10-06',startTime:'14:00',endTime:'21:30',transport:'transit',isDraft:true,selectionMethod:'explicit',selectedPlaces:[{...samplePlaces[1],duration:60},{...samplePlaces[8],duration:60}],companions:[{id:'friend',name:'测试同行人',kind:'person'}]};
const calls=[];const provider={mode:'sample',route:async(a,b,mode,date,time)=>{calls.push({date,time,mode});return {minutes:15,fare:0,source:'sample'};}};
const lodging={name:'测试住宿',address:'测试地址',checkIn:'2026-10-05',checkOut:'2026-10-06',checkInTime:'18:00',checkOutTime:'09:00',note:'晚到店'};
test('date range supports 1–7 valid days without breaking single-day validation',()=>{
 assert.equal(tripDays(req),2);assert.equal(tripDate(req.date,2),'2026-10-07');assert.equal(localClock('49:12'),'01:12');assert.ok(Number.isNaN(dayOffset(req.date,'2026-02-30')));
 for(const endDate of ['2026-10-04','2026-10-12','bad'])assert.throws(()=>validateRequest({...req,endDate}),/时间范围/);
});
test('draft is editable but cannot start until confirmed; companions and notes survive edits',async()=>{
 let plan={...await createPlan(req,provider),version:1};assert.equal(canStartPlan(plan),false);
 plan=await editPlan(plan,{type:'setTransport',index:0,value:'walking'},provider);
 plan=await editPlan(plan,{type:'note',index:0,value:'带雨伞'},provider);
 plan=await editPlan(plan,{type:'confirm'},provider);
 assert.equal(canStartPlan(plan),true);assert.equal(plan.request.notes,'带雨伞');assert.deepEqual(plan.request.companions,req.companions);assert.equal(plan.stops[0].travel.transport,'walking');
});
test('lodging blocks overnight time and next stop uses the next calendar date',async()=>{
 let plan={...await createPlan(req,provider),version:1};
 plan=await editPlan(plan,{type:'addLodging',index:1,value:lodging,travelBefore:20,travelAfter:15},provider);
 assert.equal(plan.stops[1].place.category,'lodging');assert.equal(plan.stops[1].begin,'18:00');assert.equal(plan.stops[1].leave,'33:00');assert.equal(plan.stops[2].date,'2026-10-06');assert.equal(plan.stops[2].begin,'33:25');
 plan=await editPlan(plan,{type:'configure',value:{...plan.request,selectedPlaces:plan.stops.map(s=>s.place)}},provider);
 assert.equal(plan.stops[1].leave,'33:00');assert.equal(plan.stops[1].place.note,'晚到店');const id=plan.stops[1].place.id;plan=await editPlan(plan,{type:'editLodging',index:1,value:{...lodging,checkOutTime:'10:00'},travelBefore:20},provider);assert.equal(plan.stops[1].place.id,id);assert.equal(plan.stops[1].leave,'34:00');assert.equal(plan.stops[0].duration,60);assert.equal(plan.stops[2].travel.minutes,15);assert.equal(plan.stops[2].travel.source,'user');
 await assert.rejects(()=>editPlan(plan,{type:'configure',value:{endDate:req.date}},provider),/住宿时间/);
});
test('day changes update provider dates and fixed-time editing uses local clock correctly',async()=>{
 let plan={...await createPlan({...req,selectedPlaces:[req.selectedPlaces[0]]},provider),version:1};
 plan=await editPlan(plan,{type:'setDay',index:0,value:1},provider);
 assert.equal(plan.stops[0].date,'2026-10-06');assert.equal(calls.at(-1).date,'2026-10-06');assert.equal(calls.at(-1).time,'14:00');
 plan=await editPlan(plan,{type:'setEnd',index:0,value:'16:00'},provider);assert.equal(plan.stops[0].leave,'40:00');
 plan=await editPlan(plan,{type:'setTime',index:0,value:'15:00'},provider);assert.equal(plan.stops[0].begin,'39:00');
});
test('invalid and out-of-range lodging dates are rejected',async()=>{
 const plan={...await createPlan(req,provider),version:1};
 for(const change of [{checkOut:'2026-10-05',checkOutTime:'17:00'},{checkOut:'2026-10-07'},{checkIn:'bad'}])await assert.rejects(()=>editPlan(plan,{type:'addLodging',index:1,value:{...lodging,...change}},provider),/住宿时间|地点日期/);
});
