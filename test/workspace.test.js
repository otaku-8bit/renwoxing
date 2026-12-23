import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlan,editPlan,minutes} from '../lib/planner.js';
import {workspaceFromPlan} from '../lib/workspace.js';
import {createProvider,routeGeometry} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
import {importTickets} from '../lib/tickets.js';
const provider=createProvider({key:''});
const req={origin:samplePlaces[0],date:'2026-10-05',endDate:'2026-10-07',startTime:'14:00',endTime:'21:30',transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[samplePlaces[1],samplePlaces[2],samplePlaces[3]],companions:[],returnHome:false};
const make=()=>createPlan(req,provider);
const edit=(p,action,data={})=>editPlan(p,{type:'workspace',action,...data},provider);
test('W18: every day of a multi-day trip keeps its own latest-end deadline',async()=>{
 // 21:00 开始、90 分钟 → 22:30 收工，超出第二天 21:30 的截止；不能因为不是行程末日就放过。
 let p=await make();
 p=await edit(p,'add',{date:'2026-10-06',value:{source:'manual',category:'dinner',name:'夜宵',duration:90,fixedStart:'21:00'}});
 assert.equal(p.status,'infeasible');
 assert.ok(p.issues.some(issue=>issue.includes('2026-10-06 21:30 截止时间')));
 // 同一天只报一次，不会因为多站重复刷屏。
 p=await edit(p,'add',{date:'2026-10-06',value:{source:'manual',category:'walk',name:'夜走',duration:60,fixedStart:'23:30'}});
 assert.equal(p.issues.filter(issue=>issue.includes('2026-10-06 21:30 截止时间')).length,1);
});

test('W19: changing the trip start time lifts every day, but editing other conditions leaves a day\'s own start alone',async()=>{
 let p=await make();
 p=await edit(p,'day',{date:'2026-10-06',value:{startTime:'12:00'}});
 assert.equal(p.workspace.days[1].startTime,'12:00');
 // 只改最晚结束：第二天显式设的 12:00 不动。
 p=await editPlan(p,{type:'configure',value:{endTime:'22:00'}},provider);
 assert.equal(p.workspace.days[1].startTime,'12:00');
 // 出发时间从 14:00 改到 16:00：每一天都不能早于 16:00 出门。
 p=await editPlan(p,{type:'configure',value:{startTime:'16:00'}},provider);
 assert.deepEqual(p.workspace.days.map(d=>d.startTime),['16:00','16:00','16:00']);
});

test('W01/W02: new workbench keeps every chosen place pending and each real date empty',async()=>{
 const p=await make();assert.equal(p.stops.length,0);assert.deepEqual(p.workspace.pool.map(p=>p.id),req.selectedPlaces.map(p=>p.id));assert.deepEqual(p.workspace.days.map(d=>d.date),['2026-10-05','2026-10-06','2026-10-07']);assert.ok(p.workspace.days.every(d=>!d.items.length));assert.equal(p.request.isDraft,true);
 await assert.rejects(()=>edit(p,'confirm'),/至少安排/);
});
test('W04/W05: assign, reorder, move between days, unassign and remove are atomic and unique',async()=>{
 let p=await make();const original=structuredClone(p),[a,b,c]=p.workspace.pool.map(p=>p.id);
 p=await edit(p,'assign',{id:a,date:req.date});p=await edit(p,'assign',{id:b,date:req.date});
 p=await edit(p,'reorder',{date:req.date,ids:[b,a]});assert.deepEqual(p.stops.map(s=>s.place.id),[b,a]);
 p=await edit(p,'assign',{id:b,date:'2026-10-06'});assert.deepEqual(p.workspace.days.map(d=>d.items.length),[1,1,0]);assert.equal(p.stops[1].date,'2026-10-06');
 p=await edit(p,'unassign',{id:a});assert.deepEqual(p.workspace.pool.map(p=>p.id),[c,a]);
 p=await edit(p,'remove',{id:c});assert.equal(p.workspace.pool.length,1);assert.deepEqual(original,await make());
 const snapshot=structuredClone(p);for(const change of [{action:'assign',id:a,date:'2026-10-20'},{action:'reorder',date:'2026-10-06',ids:[b,b]},{action:'reorder',date:'2026-10-06',ids:[]},{action:'remove',id:'missing'}])await assert.rejects(()=>edit(p,change.action,change));assert.deepEqual(p,snapshot);
});
test('整天移动按选中日顺移，保留同行人、备注、交通偏好和各天时段，反向移动可恢复',async()=>{
 const [date,middle,targetDate]=[req.date,'2026-10-08','2026-10-11'];
 const selectedDates=[date,middle,targetDate];
 const friend={id:'friend',name:'阿蓝',kind:'person'};
 let p=await createPlan({...req,dateMode:'flexible',selectedDates,endDate:targetDate,
  dailyTransitPreferences:{[date]:'lessWalking',[targetDate]:'fewerTransfers'}},provider);
 const [a,b]=p.workspace.pool.map(place=>place.id);
 p=await edit(p,'assign',{id:a,date});
 p=await edit(p,'assign',{id:b,date:middle});
 p=await edit(p,'day',{date,value:{companions:[friend],startTime:'13:30',endTime:'20:00'}});
 p=await edit(p,'day',{date:middle,value:{note:'第二天',companions:[]}});
 const before=structuredClone(p);
 const moved=await edit(p,'reorderDay',{date,targetDate,noteUpdates:{[date]:'刚写的备注',[targetDate]:'留白'}});
 assert.deepEqual(p,before);
 assert.equal(moved.version,before.version+1);
 assert.deepEqual(moved.request.selectedDates,selectedDates);
 assert.deepEqual(moved.workspace.pool,p.workspace.pool);
 assert.deepEqual(moved.workspace.days.map(d=>d.date),selectedDates);
 assert.deepEqual(moved.workspace.days.map(d=>d.note),['第二天','留白','刚写的备注']);
 assert.deepEqual(moved.workspace.days.map(d=>d.companions),[[],null,[friend]]);
 assert.deepEqual(moved.request.dailyTransitPreferences,{[middle]:'fewerTransfers',[targetDate]:'lessWalking'});
 assert.deepEqual(moved.request.dailyStartTimes,{[date]:req.startTime,[middle]:req.startTime,[targetDate]:'13:30'});
 assert.deepEqual(moved.request.dailyEndTimes,{[date]:req.endTime,[middle]:req.endTime,[targetDate]:'20:00'});
 assert.deepEqual(moved.stops.map(s=>[s.place.id,s.date,s.place.dayOffset]),[[b,date,0],[a,targetDate,6]]);
 const restored=await edit(moved,'reorderDay',{date:targetDate,targetDate:date,noteUpdates:{[targetDate]:'',[middle]:''}});
 assert.deepEqual(restored.workspace,before.workspace);
 assert.deepEqual(restored.request,before.request);
});
test('整天移动拒绝无效日期、原地移动和越过住宿或跨日固定事项，失败时不保存任何修改',async()=>{
 const date=req.date,second='2026-10-06',third=req.endDate,fourth='2026-10-08';
 const p=await edit(await make(),'extendDates',{endDate:fourth});
 for(const data of [{date},{date,targetDate:date},{date:'bad',targetDate:third},{date,targetDate:'2026-10-09'}])
  await assert.rejects(edit(p,'reorderDay',data),/出行日|日期/);
 for(const value of [
  {category:'lodging',name:'酒店',checkIn:date,checkOut:third},
  {category:'journey',name:'夜班车',fixedStart:'23:00',duration:120},
  {category:'activity',name:'跨夜展览',fixedStart:'23:30',duration:90}
 ]){
  const plan=await edit(p,'add',{date,value:{...value,source:'manual'}});
  const snapshot=structuredClone(plan);
  const end=value.checkOut||second;
  for(const source of new Set([date,second,end]))
   await assert.rejects(edit(plan,'reorderDay',{date:source,targetDate:fourth,noteUpdates:{[source]:'不能写入'}}),/住宿|跨日/);
  assert.deepEqual(plan,snapshot);
  if(end===second)await edit(plan,'reorderDay',{date:fourth,targetDate:third});
 }
});
test('锁票保护出发和抵达两天，区间外的安排仍可移动',async()=>{
 const date=req.date,second='2026-10-06',third=req.endDate,fourth='2026-10-08';
 const fifth='2026-10-09';
 const p=await edit(await make(),'extendDates',{endDate:fifth});
 const {next}=await importTickets(p,[{journeyMode:'rail',name:'K123',departure:'广州',destination:'长沙',
  fixedStart:'21:00',ticketEnd:'07:10',ticketDate:second,ticketArrivalDate:third}],provider);
 const before=structuredClone(next);
 for(const [from,to] of [[second,date],[fourth,third],[date,fourth]])
  await assert.rejects(edit(next,'reorderDay',{date:from,targetDate:to}),{code:'TICKET_LOCKED',status:409});
 assert.deepEqual(next,before);
 const added=await edit(next,'add',{date:fourth,value:{source:'manual',category:'activity',name:'展览',fixedStart:'16:00',duration:45,dayOffset:3}});
 const result=await edit(added,'reorderDay',{date:fourth,targetDate:fifth});
 assert.deepEqual(result.stops[0],before.stops[0]);
 assert.equal(result.workspace.days.at(-1).items[0].dayOffset,4);
 assert.equal(result.stops.at(-1).date,fifth);
 assert.equal(result.stops.at(-1).place.fixedStart,'16:00');
});
test('W13/W14: daily companions and notes are independent, inherited by null, without route calls',async()=>{
 let p=await make();p=await edit(p,'assign',{id:p.workspace.pool[0].id,date:req.date});
 const noRoute={mode:'sample',route:()=>{throw Error('unexpected route request');}};
 p=await editPlan(p,{type:'workspace',action:'day',date:req.date,value:{note:'预约 15 点',companions:[{id:'friend',name:'朋友',kind:'person'}]}},noRoute);
 assert.equal(p.workspace.days[0].note,'预约 15 点');assert.equal(p.workspace.days[1].note,'');assert.equal(p.workspace.days[1].companions,null);
 p=await edit(p,'day',{date:req.date,value:{companions:null}});assert.equal(p.workspace.days[0].companions,null);
 await assert.rejects(()=>edit(p,'day',{date:req.date,value:{note:'x'.repeat(2001)}}),/文字/);
 await assert.rejects(()=>edit(p,'day',{date:req.date,value:{companions:[{id:'bad'}]}}),/档案/);
});
test('W09/W10: lodging and independent transport validate and retain type-specific data',async()=>{
 let p=await make();p=await edit(p,'add',{date:req.date,value:{source:'manual',category:'lodging',name:'住宿',checkIn:req.date,checkOut:'2026-10-06',checkInTime:'18:00',checkOutTime:'09:00'}});
 const hotel=p.workspace.days[0].items[0];assert.equal(p.stops[0].leave,'33:00');
 p=await edit(p,'item',{id:hotel.id,value:{checkOutTime:'10:00'}});assert.equal(p.stops[0].leave,'34:00');
 await assert.rejects(()=>edit(p,'assign',{id:hotel.id,date:'2026-10-07'}),/住宿/);
 p=await edit(p,'add',{date:'2026-10-06',value:{source:'manual',category:'journey',name:'G123 出行',duration:90,journeyMode:'rail',departure:'广州南',destination:'深圳北',fixedStart:'12:00'}});
 // 第二天 14:00 才能赶到，12:00 发车的班次仍显示原时间。
 const journey=p.workspace.days[1].items[0];assert.equal(journey.destination,'深圳北');assert.equal(p.stops[1].duration,90);assert.equal(p.stops[1].begin,'36:00');
 assert.equal(p.stops[1].arrival,'38:00');assert.equal(p.stops[1].wait,null);
 assert.ok(p.issues.some(issue=>issue.includes('无法在指定的 12:00 开始')));
});
test('W11: exact edge transport changes, and failed route requests remain explicit unknowns',async()=>{
 let p=await make();const[a,b]=p.workspace.pool.map(p=>p.id);p=await edit(p,'assign',{id:a,date:req.date});p=await edit(p,'assign',{id:b,date:req.date});
 p=await edit(p,'transport',{date:req.date,id:b,value:'bicycling'});assert.equal(p.stops[1].travel.transport,'bicycling');
 p=await edit(p,'reorder',{date:req.date,ids:[b,a]});assert.equal(p.stops[0].travel.transport,'walking');assert.equal(p.stops[1].travel.transport,'walking');
 p=await editPlan(p,{type:'workspace',action:'transport',date:req.date,id:a,value:'transit'},{mode:'amap',route:async()=>{throw Error('network offline');}});
 assert.equal(p.stops[1].travel.source,'unknown');assert.equal(p.stops[1].travel.error,'network offline');assert.equal(p.status,'infeasible');
 p=await edit(p,'transport',{date:req.date,id:a,value:'transit',minutes:25});assert.equal(p.stops[1].travel.source,'user');assert.equal(p.stops[1].travel.minutes,25);
});
test('W15/W16: confirmation retains pending choices and migration preserves item IDs and dates',async()=>{
 let p=await make();const id=p.workspace.pool[0].id;p=await edit(p,'assign',{id,date:'2026-10-06'});p=await edit(p,'confirm');assert.equal(p.request.isDraft,false);assert.equal(p.workspace.pool.length,2);
 const old=await createPlan({...req,workspaceMode:false},provider);const migrated=workspaceFromPlan(old);assert.deepEqual(migrated.days.flatMap(d=>d.items).map(p=>p.id),old.stops.map(s=>s.place.id));
 const newPlan=await editPlan(old,{type:'workspaceInit'},provider);assert.equal(newPlan.workspace.pool.length,0);assert.equal(newPlan.stops[0].place.id,old.stops[0].place.id);
 p=await editPlan(p,{type:'configure',value:{endDate:req.date}},provider);assert.equal(p.workspace.days.length,1);assert.equal(p.workspace.pool.length,3);assert.equal(p.stops.length,0);
});
test('W12: live geometry preserves separate walking and transit segments and rejects malformed coordinates',async()=>{
 const path={segments:[{walking:{steps:[{polyline:'113,23;113.01,23.01'}]}},{bus:{buslines:[{polyline:'113.02,23.02;113.03,23.03'}]}}]};assert.equal(routeGeometry(path).length,2);assert.deepEqual(routeGeometry({polyline:'bad;1,2'}),[]);
 const seen=[];const live=createProvider({key:'fixture',fetcher:async url=>{seen.push(String(url));return {ok:true,json:async()=>({status:'1',route:{paths:[{cost:{duration:'600'},distance:'2000',steps:[{polyline:'113,23;113.01,23.01'}]}]}})};}});
 const route=await live.route(samplePlaces[0],samplePlaces[1],'bicycling',req.date,'14:00');assert.equal(route.minutes,10);assert.equal(route.distanceKm,2);assert.equal(route.geometry.length,1);assert.ok(seen[0].includes('/bicycling?'));assert.ok(seen[0].includes('polyline'));
});

test('W09/W14/W17: date validation and bundled notes stay atomic during other edits',async()=>{
 let p=await make();const id=p.workspace.pool[0].id;
 p=await edit(p,'assign',{id,date:req.date,noteUpdates:{[req.date]:'切换日期仍保留'}});
 assert.equal(p.workspace.days[0].note,'切换日期仍保留');
 const before=structuredClone(p);
 // 每天自己的出发/收工时间说了算：比出行设置的默认值更早也允许（创建时已经不问时间了）。
 await assert.rejects(()=>edit(p,'day',{date:req.date,value:{startTime:'',}}),/时间/);
 await assert.rejects(()=>edit(p,'day',{date:req.date,value:{endTime:'08:00'}}),/结束时间需晚于出发时间/);
 await assert.rejects(()=>edit(p,'add',{date:'2026-10-06',value:{source:'manual',category:'lodging',name:'日期不匹配',checkIn:req.date,checkOut:'2026-10-06',checkInTime:'18:00',checkOutTime:'09:00'}}),/入住日期/);
 await assert.rejects(()=>edit(p,'remove',{id,noteUpdates:{'2026-10-20':'无效日期'}}),/日期/);
 assert.deepEqual(p,before);
});
test('W11: return leg has an independent mode and manual duration',async()=>{
 let p=await createPlan({...req,returnHome:true},provider);
 p=await edit(p,'assign',{id:p.workspace.pool[0].id,date:req.date});
 p=await edit(p,'transport',{date:req.date,id:'$return',value:'driving',minutes:25});
 assert.equal(p.returnLeg.transport,'driving');assert.equal(p.returnLeg.minutes,25);assert.equal(p.returnLeg.source,'user');
 assert.equal(p.stops[0].travel.transport,'walking');
});

test('W12: crowded schematic labels separate without moving actual coordinates',async()=>{
 const {layoutMapLabels}=await import('../lib/map-layout.js');
 const items=Array.from({length:5},()=>({point:[640,190],width:84})),before=structuredClone(items);
 const points=layoutMapLabels(items,{left:40,right:1240,top:135,bottom:185});
 assert.deepEqual(items,before);
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)assert.ok(Math.abs(points[i][0]-points[j][0])>=94||Math.abs(points[i][1]-points[j][1])>=70);
});
test('W11: each map mode requests and parses distance, duration and path fields',async()=>{
 for(const mode of ['walking','driving','transit']){
  let seen;const path={cost:{duration:'900'},distance:'3000',steps:[{polyline:'113,23;113.01,23.01'}]};
  const p=createProvider({key:'fixture',fetcher:async url=>{seen=new URL(url);return {ok:true,json:async()=>({status:'1',route:mode==='transit'?{transits:[path]}:{paths:[path]}})};}});
  const route=await p.route({...samplePlaces[0],citycode:'020'},{...samplePlaces[1],citycode:'020'},mode,req.date,'14:00');
  assert.equal(route.minutes,15);assert.equal(route.distanceKm,3);assert.equal(route.geometry.length,1);assert.ok(seen.searchParams.get('show_fields').includes('polyline'));
  assert.ok(seen.pathname.includes(mode==='transit'?'transit/integrated':mode));
  if(mode==='transit'){assert.equal(seen.searchParams.get('date'),req.date);assert.equal(seen.searchParams.get('time'),'14-00');}
 }
});

test('extending dates appends contiguous empty days without losing plans, companions or note drafts',async()=>{
 let p=await make();p=await edit(p,'assign',{id:p.workspace.pool[0].id,date:req.date});
 p=await edit(p,'day',{date:req.date,value:{note:'已有备注',companions:[]}});
 const before=structuredClone(p);
 p=await edit(p,'extendDates',{endDate:'2026-10-10',noteUpdates:{[req.date]:'尚未保存的备注'}});
 assert.equal(p.request.endDate,'2026-10-10');assert.equal(p.workspace.days.length,6);
 assert.deepEqual(p.workspace.pool,before.workspace.pool);
 assert.deepEqual(p.workspace.days.slice(0,3),before.workspace.days.map((d,i)=>({...d,note:i===0?'尚未保存的备注':d.note})));
 assert.deepEqual(p.workspace.days.slice(3).map(d=>d.date),['2026-10-08','2026-10-09','2026-10-10']);
 // 新增的一天沿用整段行程的出发时间（不再默认 09:00）：跨天也要守同一个出门时间。
 assert.ok(p.workspace.days.slice(3).every(d=>d.items.length===0&&d.note===''&&d.companions===null&&d.startTime==='14:00'));
 assert.deepEqual(p.stops.map(s=>s.place.id),before.stops.map(s=>s.place.id));assert.equal(p.version,before.version+1);
 const extended=await edit(p,'assign',{id:p.workspace.pool[0].id,date:'2026-10-10'});assert.equal(extended.workspace.days.at(-1).items.length,1);
 for(const endDate of ['2026-10-10','2026-10-09','2026-10-12','2026-02-30','bad'])await assert.rejects(()=>edit(p,'extendDates',{endDate}),/日期|时间范围/);
 assert.equal(p.workspace.days.length,6);
});
test('extending dates handles year boundaries and retains the seven-day limit',async()=>{
 let p=await createPlan({...req,date:'2026-12-31',endDate:'2026-12-31'},provider);
 p=await edit(p,'extendDates',{endDate:'2027-01-06'});assert.equal(p.workspace.days.length,7);assert.equal(p.workspace.days[1].date,'2027-01-01');
 await assert.rejects(()=>edit(p,'extendDates',{endDate:'2027-01-07'}),/1～7 天/);
});
test('removing a day shrinks a contiguous trip and moves that day\'s items back to the pool',async()=>{
 let p=await make();const [a,b,c]=p.workspace.pool.map(x=>x.id);
 p=await edit(p,'assign',{id:a,date:'2026-10-06'});p=await edit(p,'assign',{id:b,date:'2026-10-07'});
 const items=p.workspace.days.flatMap(d=>d.items).length;
 p=await edit(p,'removeDay',{date:'2026-10-07'});
 assert.equal(p.request.endDate,'2026-10-06');assert.notEqual(p.request.dateMode,'flexible');
 assert.deepEqual(p.workspace.days.map(d=>d.date),['2026-10-05','2026-10-06']);
 assert.deepEqual(p.workspace.days[1].items.map(x=>x.id),[a]);assert.equal(p.workspace.days.flatMap(d=>d.items).length,items-1);
 assert.deepEqual(p.workspace.pool.map(x=>x.id),[c,b]);
});
test('removing a middle day converts to flexible dates and preserves the other days\' schedule',async()=>{
 let p=await make();const [a,b,c]=p.workspace.pool.map(x=>x.id);
 p=await edit(p,'assign',{id:a,date:'2026-10-05'});p=await edit(p,'assign',{id:b,date:'2026-10-06'});
 p=await edit(p,'removeDay',{date:'2026-10-06'});
 assert.equal(p.request.dateMode,'flexible');assert.deepEqual(p.request.selectedDates,['2026-10-05','2026-10-07']);
 assert.equal(p.request.date,'2026-10-05');assert.equal(p.request.endDate,'2026-10-07');
 assert.deepEqual(p.workspace.days.map(d=>d.date),['2026-10-05','2026-10-07']);
 assert.deepEqual(p.workspace.days[0].items.map(x=>x.id),[a]);assert.deepEqual(p.workspace.pool.map(x=>x.id),[c,b]);
 const stop=p.stops.find(s=>s.place.id===a);assert.ok(stop&&stop.date==='2026-10-05');
 // 灵活化之后仍能继续编辑：再删掉末尾一天、或重新延长都行。
 p=await edit(p,'removeDay',{date:'2026-10-07'});assert.equal(p.request.dateMode,'flexible');assert.deepEqual(p.request.selectedDates,['2026-10-05']);
 p=await edit(p,'extendDates',{endDate:'2026-10-09'});assert.deepEqual(p.request.selectedDates,['2026-10-05','2026-10-09']);
});
test('removing a day rejects the last remaining day and refuses to strand lodging',async()=>{
 let p=await createPlan({...req,date:'2026-10-05',endDate:'2026-10-05'},provider);
 await assert.rejects(()=>edit(p,'removeDay',{date:'2026-10-05'}),/至少要保留一天/);
 p=await make();
 p=await edit(p,'add',{date:'2026-10-05',value:{source:'manual',category:'lodging',name:'住宿',checkIn:'2026-10-05',checkOut:'2026-10-07',checkInTime:'18:00',checkOutTime:'09:00'}});
 await assert.rejects(()=>edit(p,'removeDay',{date:'2026-10-06'}),/住宿.*覆盖|覆盖.*这一天/);
 await assert.rejects(()=>edit(p,'removeDay',{date:'2026-10-05'}),/移除住宿/);
 assert.equal(p.workspace.days.length,3);
});
test('addDays appends freely picked dates, switching to flexible when gaps appear',async()=>{
 let p=await make();
 // 连着末尾勾两天（含多勾已存在的重复项）→ 保持连续模式，只是扩边界。
 p=await edit(p,'addDays',{dates:['2026-10-08','2026-10-08','2026-10-07']});
 assert.notEqual(p.request.dateMode,'flexible');assert.equal(p.request.endDate,'2026-10-08');
 assert.deepEqual(p.workspace.days.map(d=>d.date),['2026-10-05','2026-10-06','2026-10-07','2026-10-08']);
 // 跳着勾 → 转灵活出行，days 按日期排序。
 p=await edit(p,'addDays',{dates:['2026-10-12','2026-10-10']});
 assert.equal(p.request.dateMode,'flexible');
 assert.deepEqual(p.request.selectedDates,['2026-10-05','2026-10-06','2026-10-07','2026-10-08','2026-10-10','2026-10-12']);
 assert.deepEqual(p.workspace.days.map(d=>d.date),['2026-10-05','2026-10-06','2026-10-07','2026-10-08','2026-10-10','2026-10-12']);
 // 越过 7 天上限、全部重复、乱格式都要被拦。
 await assert.rejects(()=>edit(p,'addDays',{dates:['2026-10-13','2026-10-14']}),/最多 7 个出行日/);
 await assert.rejects(()=>edit(p,'addDays',{dates:['2026-10-10','2026-10-05']}),/都已在行程里/);
 await assert.rejects(()=>edit(p,'addDays',{dates:['10/13']}),/请先勾选/);
 // 灵活化之后加的天也能正常排安排。
 const id=p.workspace.pool[0].id;
 p=await edit(p,'assign',{id,date:'2026-10-10'});
 assert.equal(p.workspace.days.find(d=>d.date==='2026-10-10').items[0].id,id);
});
// 住宿覆盖的勾选防御：被某段住宿入住～退房夹住的日期按校验规则必然已是出行日，
// 所以走不到「都已在行程里」之外的分支 —— 服务端保留该检查作纵深防御，不单测。

test('transport preference recalculates default legs and return, preserving explicit modes and manual times',async()=>{
 let p=await createPlan({...req,returnHome:true},provider);const [a,b]=p.workspace.pool.map(x=>x.id);
 p=await edit(p,'assign',{id:a,date:req.date});p=await edit(p,'assign',{id:b,date:req.date});
 p=await edit(p,'transport',{date:req.date,id:b,value:'bicycling',minutes:25});
 const before=structuredClone(p);p=await edit(p,'transportPreference',{value:'taxi',noteUpdates:{[req.date]:'草稿保留'}});
 assert.equal(p.request.transport,'taxi');assert.equal(p.stops[0].travel.transport,'taxi');assert.equal(p.returnLeg.transport,'taxi');
 assert.equal(p.stops[1].travel.transport,'bicycling');assert.equal(p.stops[1].travel.minutes,25);assert.equal(p.stops[1].travel.source,'user');
 assert.deepEqual(p.workspace.pool,before.workspace.pool);assert.equal(p.workspace.days[0].note,'草稿保留');
 await assert.rejects(()=>edit(p,'transportPreference',{value:'flight'}),/有效的交通偏好/);
 const {prepareProposal}=await import('../lib/agent/tools.js');
 const proposal=await prepareProposal(p,{summary:'沿用偏好',days:[{date:req.date,items:[{placeId:a,duration:60},{placeId:b,duration:60}]}]}, {},[],provider);
 assert.equal(proposal.plan.request.transport,'taxi');assert.equal(proposal.plan.stops[0].travel.transport,'taxi');assert.equal(proposal.plan.stops[1].travel.transport,'bicycling');
});

test('transit distinguishes no service, missing duration and missing city metadata without fake estimates',async()=>{
 let body={status:'1',count:'0',route:{transits:[]}},seen;
 const live=createProvider({key:'fixture',fetcher:async url=>{seen=url;return {ok:true,json:async()=>body};}});
 const a={...samplePlaces[0],citycode:'0468',adcode:'230422'},b={...samplePlaces[1],citycode:'0468',adcode:'230406'};
 await assert.rejects(()=>live.route(a,b,'transit',req.date,'14:20'),/未返回此路段的公交方案/);
 assert.equal(seen.searchParams.get('city1'),'0468');assert.equal(seen.searchParams.get('ad1'),'230422');assert.equal(seen.searchParams.get('ad2'),'230406');assert.equal(seen.searchParams.get('time'),'14-20');
 body={status:'1',route:{transits:[{distance:'3000'}]}};
 await assert.rejects(()=>live.route(a,b,'transit'),/已返回路线.*缺少/);
 body={status:'1',route:{transits:[{distance:'3000',cost:{duration:'900'}}]}};
 assert.equal((await live.route(a,b,'transit')).minutes,15);
 await assert.rejects(()=>live.route({...a,citycode:''},b,'transit'),/缺少起终点城市/);
});

/* 公交模式下两点只隔几十米，高德一定不给公交方案（没人会为这段路去坐车）。
   以前这段会被判成「通勤时间待填写」，再往上让整趟行程 infeasible，
   连「开始出行」都不给点。短路段改用真实步行路线兜底。 */
test('short transit legs fall back to the real walking route instead of staying unknown',async()=>{
 const bodies=[
  {status:'1',count:'0',route:{distance:'94',transits:[]}},
  {status:'1',count:'1',route:{paths:[{distance:'115',duration:'92',steps:[]}]}},
 ];
 let calls=0,fetched=[];
 const live=createProvider({key:'fixture',fetcher:async url=>{fetched.push(url);return {ok:true,json:async()=>bodies[calls++]};}});
 const a={...samplePlaces[0],citycode:'020'},b={...samplePlaces[1],citycode:'020'};
 const r=await live.route(a,b,'transit','2026-10-28','11:00');
 assert.equal(r.minutes,2);
 assert.equal(r.transport,'walking');
 assert.equal(r.switchedFrom,'transit');
 assert.equal(r.source,'amap');
 assert.ok(String(fetched[1]).includes('/direction/walking'),'第二跳必须是真实的步行路线查询');

 // 距离超过 1 公里时不许假装能走：仍然按"没有公交方案"报错，让用户自己选交通方式
 calls=0;bodies[0]={status:'1',count:'0',route:{distance:'4200',transits:[]}};
 fetched=[];
 await assert.rejects(()=>live.route(a,b,'transit','2026-10-28','11:00'),/未返回此路段的公交方案/);
 assert.equal(fetched.length,1,'超过 1 公里不该偷偷改步行');
});

test('W20: each day\'s own end time bounds that day instead of the trip default',async()=>{
 let p=await make();
 p=await edit(p,'day',{date:'2026-10-06',value:{endTime:'18:00'}});
 assert.equal(p.workspace.days[1].endTime,'18:00');
 p=await edit(p,'add',{date:'2026-10-06',value:{source:'manual',category:'dinner',name:'夜宵',duration:60,fixedStart:'19:00'}});
 assert.ok(p.issues.some(issue=>issue.includes('2026-10-06 18:00 截止时间')),'第二天应按自己的 18:00 报截止');
 assert.ok(!p.issues.some(issue=>issue.includes('2026-10-06 21:30')),'不能再拿行程默认的 21:30 判第二天');
});
test('W21: a day may start earlier than the trip default and the plan follows that day, not the default',async()=>{
 let p=await make();
 p=await edit(p,'add',{date:'2026-10-06',value:{source:'manual',category:'walk',name:'早起散步',duration:60}});
 p=await edit(p,'day',{date:'2026-10-06',value:{startTime:'08:00'}});
 assert.equal(p.workspace.days[1].startTime,'08:00');
 const first=p.stops.find(s=>s.date==='2026-10-06');
 assert.ok(first,'第二天应该排出了站');
 const [h,m]=first.begin.split(':').map(Number);
 const at=(h*60+m)%1440;
 assert.ok(at>=480&&at<840,`第二天最早一站 ${first.begin} 应从 08:00 起算，而不是被默认的 14:00 卡住`);
});

test('W22: moving the first stop of a day earlier also moves that day\'s departure',async()=>{
  let p=await make();
  const id=p.workspace.pool[0].id;
  p=await edit(p,'assign',{id,date:'2026-10-05'});
  const first=p.stops[0];
  assert.ok(first);
  const early=await editPlan(p,{type:'delay',index:0,value:-30},provider);
  assert.equal(minutes(early.stops[0].begin),minutes(first.begin)-30,'第一站真的提前了');
  const depart=minutes(early.stops[0].begin)-(Number(early.stops[0].travel?.minutes)||0)-(Number(early.stops[0].buffer)||0);
  assert.equal(minutes(early.workspace.days[0].startTime),depart,'当天出发＝到店减去路上时间，跟着一起提前');
  assert.equal(minutes(early.request.dailyStartTimes['2026-10-05']),depart,'重排用的每日出发时间也要同步');
  assert.equal(early.stops[0].place.delay,undefined,'已折算进出发时间，不再留偏移，避免叠加');
  // 之后再动别的条件（会整套重排）不能又跳回 14:00。
  const again=await editPlan(early,{type:'configure',value:{}},provider);
  assert.equal(again.stops[0].begin,early.stops[0].begin);
  assert.equal(again.workspace.days[0].startTime,early.workspace.days[0].startTime);
});

test('从路段插入只写一次，前后站点不丢失，失效目标不改为追加',async()=>{
 let p=await make();
 for(const id of [1,2])p=await edit(p,'assign',{date:req.date,id:samplePlaces[id].id});
 const input={date:req.date,beforeId:samplePlaces[2].id,value:{source:'manual',name:'散步',category:'activity',duration:15}};
 const updated=await edit(p,'add',input);
 assert.deepEqual(updated.workspace.days[0].items.map(x=>x.name),[samplePlaces[1].name,'散步',samplePlaces[2].name]);
 await assert.rejects(edit(p,'add',{...input,beforeId:'missing'}),/目标站点/);
 assert.equal(p.workspace.days[0].items.length,2);
});


test('编辑行程名进入待确认版本，站点、行程设置和原版本不变',async()=>{
 const p=await make();
 const renamed=await edit(p,'renameTrip',{value:'  岭南一日  '});
 assert.equal(renamed.request.title,'岭南一日');
 assert.equal(renamed.request.isDraft,true);
 assert.equal(renamed.version,p.version+1);
 assert.deepEqual(renamed.workspace,p.workspace);
 assert.deepEqual(renamed.stops,p.stops);
 assert.ok(!p.request.title);
 await assert.rejects(edit(p,'renameTrip',{value:' '}),/名称/);
});

