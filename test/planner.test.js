import test from 'node:test';
import assert from 'node:assert/strict';
import { createProvider } from '../lib/provider.js';
import { clock, createPlan, editPlan, minutes, parseHours, schedule, validateRequest } from '../lib/planner.js';
import { samplePlaces } from '../lib/places.js';

const origin=samplePlaces[0];
const base={origin,date:'2026-09-28',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',preferences:'安静、拍照',avoid:'',returnHome:true};

test('sample plan has ordered times, return trip, and no invented live provenance',async()=>{
  const plan=await createPlan(base,createProvider({key:''}));
  assert.equal(plan.mode,'sample');
  assert.equal(plan.status,'estimated-feasible');
  assert.equal(plan.stops.length,4);
  assert.ok(plan.stops.every(s=>s.travel.source==='sample'));
  assert.ok(plan.stops.every(s=>s.begin<=s.leave));
  assert.ok(plan.returnLeg.arrive<='21:30');
});

test('initial draft trims stops to fit time and budget, while unsafe user routes remain blocked',async()=>{
  const p=createProvider({key:''});
  const late=await createPlan({...base,endTime:'19:00'},p);
  assert.equal(late.status,'estimated-feasible');
  assert.ok(late.stops.length<4);
  assert.ok(late.returnLeg.arrive<='19:00');
  const expensive=await createPlan({...base,budget:100},p);
  assert.equal(expensive.status,'estimated-feasible');
  assert.ok(expensive.knownCost<=100);
  const tight=await createPlan({...base,endTime:'18:00',budget:150},p);
  assert.equal(tight.status,'estimated-feasible');
  assert.deepEqual(tight.stops.map(stop=>stop.place.category),['coffee','walk']);
  const forced=await schedule({...base,endTime:'18:00',budget:150},[samplePlaces[1],samplePlaces[6],samplePlaces[8]],p);
  assert.equal(forced.status,'infeasible');
  assert.ok(forced.issues.some(x=>x.includes('超过')));
});

test('unknown hours and price stay unverified',async()=>{
  const p=createProvider({key:''});
  const original=p.search;
  p.search=async(...args)=>{
    const places=await original(...args);
    return places.map(x=>({...x,hours:null,costPerPerson:null}));
  };
  const plan=await createPlan(base,p);
  assert.equal(plan.status,'needs-verification');
  assert.ok(plan.issues.some(x=>x.includes('营业时间待核实')));
  assert.ok(plan.issues.some(x=>x.includes('费用未知')));
});

test('multiple business windows and invalid request are handled',()=>{
  assert.deepEqual(parseHours('09:00-12:00 13:30-18:00'),[[540,720],[810,1080]]);
  assert.throws(()=>validateRequest({...base,endTime:'13:00'}),/时间范围/);
  assert.throws(()=>validateRequest({...base,date:'2026-02-31'}),/有效的约会日期/);
});

test('explicit preference changes the candidate choice',async()=>{
  const p=createProvider({key:''});
  const near=await createPlan({...base,preferences:''},p);
  const liked=await createPlan({...base,preferences:'江边'},p);
  assert.equal(near.stops.at(-1).place.id,'sample-walk-2');
  assert.equal(liked.stops.at(-1).place.id,'sample-walk-1');
});

test('Amap adapter asks for cost fields and parses route duration',async()=>{
  const urls=[];
  const fetcher=async url=>{
    urls.push(url.toString());
    const route=url.pathname.includes('direction');
    return {ok:true,json:async()=>route?{status:'1',route:{transits:[{distance:'2400',cost:{duration:'1100',transit_fee:'3'}}]}}:{status:'1',pois:[{id:'A1',name:'样例商家',location:'113.33,23.13',citycode:'020',business:{opentime_today:'09:00-21:00',cost:'46'}}]}};
  };
  const p=createProvider({key:'fixture-key',fetcher});
  const place=(await p.search('咖啡馆','coffee'))[0];
  assert.equal(place.costPerPerson,46);
  const leg=await p.route({...origin,citycode:'020'},place,'transit','2026-09-28','14:00');
  assert.equal(leg.minutes,19);
  assert.equal(leg.fare,3);
  assert.ok(urls.every(x=>x.includes('show_fields=cost')||x.includes('show_fields=business')));
});

test('removing one stop preserves the other places and recalculates the new leg',async()=>{
  const p=createProvider({key:''}),old={...await createPlan(base,p),version:1};
  const next=await editPlan(old,{type:'remove',index:1},p);
  assert.deepEqual(next.stops.map(x=>x.place.id),[old.stops[0].place.id,old.stops[2].place.id,old.stops[3].place.id]);
  assert.equal(next.version,2);
  assert.notEqual(next.stops[1].travel.distanceKm,old.stops[2].travel.distanceKm);
});

test('adding a stop preserves existing places and replacing changes only one place',async()=>{
  const provider=createProvider({key:''}),old={...await createPlan(base,provider),version:1};
  const extra=samplePlaces.find(place=>place.id==='sample-coffee-2');
  const added=await editPlan(old,{type:'add',index:1,value:extra},provider);
  assert.equal(added.stops.length,5);
  assert.deepEqual(added.stops.filter(stop=>stop.place.id!==extra.id).map(stop=>stop.place.id),old.stops.map(stop=>stop.place.id));
  assert.equal(added.stops[1].place.id,extra.id);
  const alternate=samplePlaces.find(place=>place.id==='sample-exhibition-2');
  const replaced=await editPlan(old,{type:'replace',index:1,value:alternate},provider);
  assert.equal(replaced.stops.length,old.stops.length);
  assert.equal(replaced.stops[1].place.id,alternate.id);
  assert.equal(replaced.stops[0].place.id,old.stops[0].place.id);
  await assert.rejects(editPlan(old,{type:'add',index:1,value:old.stops[0].place},provider),/已经在路线里/);
});

test('a place missing from map search can be entered manually without fabricated map travel',async()=>{
  const provider=createProvider({key:''}),old={...await createPlan(base,provider),version:1};
  const manual={source:'manual',category:'walk',name:'朋友家的露台',address:'天河区约定入口',costPerPerson:0,hours:''};
  const missing=await editPlan(old,{type:'replace',index:1,value:manual},provider);
  assert.equal(missing.stops[1].place.source,'manual');
  assert.equal(missing.stops[1].travel.source,'unknown');
  assert.equal(missing.stops[2].travel.source,'unknown');
  assert.equal(missing.status,'infeasible');
  assert.equal(missing.stops[2].timeUncertain,true);
  assert.ok(missing.issues.some(issue=>issue.includes('通勤时间待填写')));
  const filled=await editPlan(old,{type:'replace',index:1,value:manual,travelBefore:12,travelAfter:18},provider);
  assert.equal(filled.stops[1].travel.minutes,12);
  assert.equal(filled.stops[2].travel.minutes,18);
  assert.equal(filled.stops[1].travel.source,'user');
  assert.equal(filled.stops[2].travel.source,'user');
  assert.ok(!filled.issues.some(issue=>issue.includes('通勤时间待填写')));
  assert.equal(filled.stops[2].timeUncertain,false);
  const renamed=await editPlan(filled,{type:'replace',index:1,value:{...filled.stops[1].place,name:'朋友家露台'},travelBefore:12,travelAfter:18},provider);
  assert.equal(renamed.stops[1].place.id,filled.stops[1].place.id);
  assert.equal(renamed.stops[1].travel.minutes,12);
  const cleared=await editPlan(renamed,{type:'replace',index:1,value:renamed.stops[1].place,travelBefore:'',travelAfter:18},provider);
  assert.equal(cleared.stops[1].travel.source,'unknown');
  const appended=await editPlan(old,{type:'add',index:old.stops.length,value:manual,travelBefore:8,travelAfter:15},provider);
  assert.equal(appended.stops.length,old.stops.length+1);
  assert.equal(appended.stops.at(-1).travel.source,'user');
  assert.equal(appended.returnLeg.minutes,15);
  assert.equal(appended.returnLeg.source,'user');
});

test('each incoming leg and the return can use its own transport mode',async()=>{
  const provider=createProvider({key:''}),old={...await createPlan(base,provider),version:1};
  const target=old.stops[1];
  const changed=await editPlan(old,{type:'setTransport',index:1,value:'walking'},provider);
  assert.equal(changed.stops[1].travel.transport,'walking');
  assert.equal(changed.stops[0].travel.transport,'transit');
  assert.equal(changed.stops[2].travel.transport,'transit');
  assert.equal(changed.request.legTransports[target.place.id],'walking');
  assert.notEqual(changed.stops[1].travel.minutes,target.travel.minutes);
  const returning=await editPlan(changed,{type:'setTransport',index:changed.stops.length,value:'driving'},provider);
  assert.equal(returning.returnLeg.transport,'driving');
  assert.equal(returning.stops[1].travel.transport,'walking');
  await assert.rejects(editPlan(old,{type:'setTransport',index:1,value:'rocket'},provider),/通勤方式/);
});

test('unknown incoming and return commutes can be filled from the route overview',async()=>{
  const provider=createProvider({key:''}),old={...await createPlan(base,provider),version:1};
  const manual={source:'manual',category:'walk',name:'未收录的地点',address:'约定位置',costPerPerson:0,hours:''};
  const inserted=await editPlan(old,{type:'add',index:old.stops.length,value:manual},provider);
  const index=inserted.stops.length-1;
  assert.equal(inserted.stops[index].travel.source,'unknown');
  assert.equal(inserted.returnLeg.source,'unknown');
  const outbound=await editPlan(inserted,{type:'setLegMinutes',index,value:14},provider);
  assert.equal(outbound.stops[index].travel.minutes,14);
  assert.equal(outbound.stops[index].travel.source,'user');
  const roundTrip=await editPlan(outbound,{type:'setLegMinutes',index:outbound.stops.length,value:19},provider);
  assert.equal(roundTrip.returnLeg.minutes,19);
  assert.equal(roundTrip.returnLeg.source,'user');
  assert.ok(!roundTrip.issues.some(issue=>issue.includes('通勤时间待填写')));
  const switched=await editPlan(roundTrip,{type:'setTransport',index,value:'taxi'},provider);
  assert.equal(switched.stops[index].travel.transport,'taxi');
  assert.equal(switched.stops[index].travel.source,'unknown');
  assert.equal(switched.returnLeg.minutes,19);
  await assert.rejects(editPlan(inserted,{type:'setLegMinutes',index,value:0},provider),/通勤时间/);
});

test('duration changes propagate and locked time conflicts are explicit',async()=>{
  const p=createProvider({key:''}),old={...await createPlan(base,p),version:1};
  const locked=await editPlan(old,{type:'lock',index:2},p);
  assert.equal(locked.stops[2].place.fixedStart,old.stops[2].begin);
  const late=await editPlan(locked,{type:'duration',index:1,value:180},p);
  assert.equal(late.status,'infeasible');
  assert.ok(late.issues.some(x=>x.includes('指定的')));
});

test('entering a start time automatically reorders stops and checks feasibility',async()=>{
  const provider=createProvider({key:''}),old={...await createPlan(base,provider),version:1};
  const movedId=old.stops[3].place.id;
  const next=await editPlan(old,{type:'setTime',index:3,value:'15:00'},provider);
  assert.deepEqual(next.stops.map(stop=>stop.place.id),[old.stops[0].place.id,movedId,old.stops[1].place.id,old.stops[2].place.id]);
  assert.equal(next.stops[1].place.fixedStart,'15:00');
  assert.equal(next.status,'infeasible');
  assert.ok(next.issues.some(issue=>issue.includes('无法在指定的 15:00 开始')));
  const cleared=await editPlan(next,{type:'setTime',index:1,value:''},provider);
  assert.equal(cleared.stops.find(stop=>stop.place.id===movedId).place.fixedStart,null);
  await assert.rejects(editPlan(old,{type:'setTime',index:1,value:'25:00'},provider),/有效的开始时间/);
});

test('editing a stop end time changes its duration and reschedules later stops',async()=>{
  const provider=createProvider({key:''}),old={...await createPlan(base,provider),version:1};
  const end=clock(minutes(old.stops[0].begin)+85);
  const next=await editPlan(old,{type:'setEnd',index:0,value:end},provider);
  assert.equal(next.stops[0].duration,85);
  assert.equal(next.stops[0].leave,end);
  assert.equal(next.stops[0].place.fixedStart,undefined);
  assert.ok(minutes(next.stops[1].begin)>minutes(old.stops[1].begin));
  await assert.rejects(editPlan(old,{type:'setEnd',index:0,value:old.stops[0].begin},provider),/晚 30～180 分钟/);
  await assert.rejects(editPlan(old,{type:'setEnd',index:0,value:'25:00'},provider),/有效的结束时间/);
});

test('arrive offset shifts this stop and everything after it, but never earlier than the road allows',async()=>{
  const provider=createProvider({key:''}),old={...await createPlan(base,provider),version:1};
  const first=old.stops[0],second=old.stops[1];
  const late=await editPlan(old,{type:'delay',index:0,value:20},provider);
  assert.equal(minutes(late.stops[0].begin),minutes(first.begin)+20);
  assert.equal(minutes(late.stops[0].arrival),minutes(first.arrival)+20,'到店时刻一起挪，不能变成"早到在门口等 20 分钟"');
  assert.equal(late.stops[0].duration,first.duration);
  assert.equal(minutes(late.stops[1].begin),minutes(second.begin)+20,'后面的站点跟着顺延');
  // 取消偏移：回到原样。
  const back=await editPlan(late,{type:'delay',index:0,value:0},provider);
  assert.equal(back.stops[0].begin,first.begin);
  assert.equal(back.stops[0].place.delay,undefined);
  // 第一站前面没有别的停靠点：提前只受「当天零点 + 路上时间」限制，
  // 不该被计划出发时间卡住 —— 说「我提前到了」，本来就是比计划早出门。
  const early=await editPlan(old,{type:'delay',index:0,value:-240},provider);
  assert.equal(minutes(early.stops[0].begin),minutes(first.begin)-240,'第一站能真的提前四小时');
  assert.equal(minutes(early.stops[0].arrival),minutes(first.arrival)-240,'到店一起挪');
  assert.equal(minutes(early.stops[1].begin),minutes(second.begin)-240,'后面的站点跟着前移');
  assert.equal(early.stops[0].place.delay,-240,'首站的偏移完整生效，不回写');
  const resumed=await editPlan(early,{type:'delay',index:0,value:20},provider);
  assert.equal(minutes(resumed.stops[0].begin),minutes(first.begin)+20,'接着调要立刻有反应');
  // 不是第一站时，往前挪仍不能越过「上一站离开 + 路上时间」这条物理下界。
  const clamped=await editPlan(old,{type:'delay',index:1,value:-240},provider);
  assert.equal(minutes(clamped.stops[1].begin),minutes(clamped.stops[0].leave)+clamped.stops[1].travel.minutes);
  assert.ok(clamped.stops[1].place.delay>-240&&clamped.stops[1].place.delay<0,'被顶住的部分不留在数据里');
  await assert.rejects(editPlan(old,{type:'delay',index:0,value:241},provider),/到店时间的调整需在 -240～240 分钟/);
  await assert.rejects(editPlan(old,{type:'delay',index:0,value:7.5},provider),/到店时间的调整需在 -240～240 分钟/);
});

test('unknown commute never creates fake free time or hides an overlong fixed stop',async()=>{
  const provider=createProvider({key:''});
  const manual={id:'manual-arcade',source:'manual',name:'电玩城',address:'地址待补充',category:'activity',location:null,hours:null,costPerPerson:null,fixedStart:'20:00',duration:180};
  const plan=await schedule(base,[samplePlaces.find(place=>place.id==='sample-dinner-2'),manual,samplePlaces.find(place=>place.id==='sample-walk-2')],provider);
  assert.equal(plan.stops[1].travel.source,'unknown');
  assert.equal(plan.stops[1].wait,null);
  assert.equal(plan.stops[1].leave,'23:00');
  assert.ok(plan.issues.some(issue=>issue.includes('电玩城 最早 23:00 结束，超过 21:30 截止时间')));
  assert.equal(plan.issues.filter(issue=>issue.includes('截止时间')).length,1);
  assert.equal(plan.status,'infeasible');
});

test('explicit exclusions remove category synonyms and tagged candidates',async()=>{
  const provider=createProvider({key:''});
  const plan=await createPlan({...base,avoid:'不想看展，不喜欢宠物',preferences:'甜品'},provider);
  assert.ok(plan.stops.every(s=>s.place.category!=='exhibition'));
  assert.ok(plan.stops.every(s=>!s.place.tags?.includes('宠物')));
  const empty=await createPlan({...base,avoid:'咖啡、看展、晚餐、公园'},provider);
  assert.equal(empty.stops.length,0);assert.equal(empty.budget,500);assert.equal(empty.status,'infeasible');
});

test('replacement keeps the reserved time, duration and selected transport',async()=>{
  const provider=createProvider({key:''});
  let plan={...await createPlan(base,provider),version:1};
  plan=await editPlan(plan,{type:'setTime',index:0,value:'14:45'},provider);
  plan=await editPlan(plan,{type:'duration',index:0,value:95},provider);
  plan=await editPlan(plan,{type:'setTransport',index:0,value:'taxi'},provider);
  const next=await editPlan(plan,{type:'replace',index:0,value:samplePlaces[2]},provider);
  assert.equal(next.stops[0].place.fixedStart,'14:45');
  assert.equal(next.stops[0].duration,95);
  assert.equal(next.stops[0].travel.transport,'taxi');
});

test('clearing a manual commute between map places fetches a new estimate',async()=>{
  const provider=createProvider({key:''});
  let plan={...await createPlan(base,provider),version:1};
  const initial=plan.stops[0].travel.minutes;
  plan=await editPlan(plan,{type:'setLegMinutes',index:0,value:99},provider);
  const next=await editPlan(plan,{type:'setLegMinutes',index:0,value:''},provider);
  assert.equal(next.stops[0].travel.source,'sample');
  assert.equal(next.stops[0].travel.minutes,initial);
});

test('automatic stops can wait for opening, while fixed bookings remain strict',async()=>{
  const provider=createProvider({key:''});
  const venue={...samplePlaces[1],hours:'15:00-18:00',duration:45};
  const plan=await schedule(base,[venue],provider);
  assert.equal(plan.stops[0].begin,'15:00');
  assert.equal(plan.stops[0].leave,'15:45');
  assert.equal(plan.status,'estimated-feasible');
  const fixed=await schedule(base,[{...venue,fixedStart:'14:30'}],provider);
  assert.ok(fixed.issues.some(x=>x.includes('营业时间冲突')));
});

test('origin search accepts any matching sample place but never presents Guangzhou results as Hangzhou',async()=>{
 const p=createProvider({key:''});
 assert.ok((await p.search('花影','origin','广州')).length);
 assert.equal((await p.search('七堡','origin','杭州')).length,0);
 assert.equal((await p.search('花影','origin','杭州')).length,0);
});
test('auto scheduling removes fixed starts, preserves stops and durations, and propagates travel time',async()=>{
 const provider=createProvider({key:''});
 const old=await schedule(base,[{...samplePlaces[1],fixedStart:'13:30',duration:60},{...samplePlaces[3],fixedStart:'16:00',duration:80}],provider);
 const next=await editPlan(old,{type:'autoSchedule',index:0},provider);
 assert.deepEqual(next.stops.map(s=>s.place.id),old.stops.map(s=>s.place.id));
 assert.deepEqual(next.stops.map(s=>s.duration),[60,80]);
 assert.ok(next.stops.every(s=>!s.place.fixedStart));
 assert.equal(minutes(next.stops[1].begin),minutes(next.stops[0].leave)+next.stops[1].travel.minutes+10);
 assert.equal(old.stops[0].place.fixedStart,'13:30');
});

test('arriving early at the first stop waits for opening time instead of breaking the plan',async()=>{
  const provider=createProvider({key:''});
  const museum={id:'early-museum',source:'manual',name:'九点开门的馆',address:'某处',category:'exhibition',location:[113.34,23.12],hours:'09:00-17:00',costPerPerson:0,duration:45};
  // 不在出发地算路：当天直接从这一站开始，所以到店就是出发时刻（开门时刻）。
  const plan=await schedule({...base,startTime:'09:00',endTime:'18:00',startFromOrigin:false},[museum],provider);
  assert.equal(plan.stops[0].arrival,'09:00');
  const early=await editPlan({...plan,version:1},{type:'delay',index:0,value:-30},provider);
  assert.equal(early.stops[0].arrival,'08:30','人 08:30 就到了');
  assert.equal(early.stops[0].begin,'09:00','九点才开门，开始不提前');
  assert.equal(early.stops[0].leave,'09:45');
  assert.equal(early.stops[0].place.delay,-30,'到店确实提前了，偏移要留着');
  assert.ok(!early.issues.some(x=>x.includes('冲突')),'在门口等不是营业时间冲突');
  assert.ok(!early.issues.some(x=>x.includes('营业时间')),'不报营业时间冲突');
  assert.notEqual(early.status,'infeasible','不能因为早到就变成走不通');
  // 往回拨：到店时间跟着回到开门那一刻，继续往前才是真的到头。
  const later=await editPlan(early,{type:'delay',index:0,value:0},provider);
  assert.equal(later.stops[0].arrival,'09:00');
});
