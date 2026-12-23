import test from 'node:test';
import assert from 'node:assert/strict';
import {createProvider} from '../lib/provider.js';
import {routeDetails} from '../lib/route-details.js';
import {selectTransit,transitStrategy} from '../lib/route-preference.js';
import {schedule,editPlan} from '../lib/planner.js';

const from={id:'a',name:'起点',citycode:'020',adcode:'440106',location:[113.32,23.13],source:'amap'};
const to={...from,id:'b',name:'公园',category:'walk',location:[113.33,23.14],duration:40};
const date='2026-12-24',time='09:30';
const request={origin:from,date,startTime:time,endTime:'18:00',transport:'transit',returnHome:false};
const bus=name=>({bus:{buslines:[{name,departure_stop:{name:'甲'},arrival_stop:{name:'乙'}}]}});
const fast={cost:{duration:'600',transit_fee:'4'},distance:'4100',walking_distance:'900',segments:[bus('快线'),bus('2路'),bus('3路')]};
const walk={cost:{duration:'1200',transit_fee:'6'},distance:'5200',segments:[
  {...bus('短接驳'),walking:{distance:'20',polyline:'113.32,23.13;113.33,23.14'}},
  bus('4路'),{walking:{steps:[{distance:'30'},{distance:'50'}]}}
]};
const direct={cost:{duration:'1500',transit_fee:'3'},distance:'5500',walking_distance:'400',segments:[
  {bus:{buslines:[...bus('直达').bus.buslines,...bus('同段备选').bus.buslines]}}
]};
const paths=[direct,fast,walk];
function fixture(transitPreference,reply=()=>({route:{transits:paths}})){
  const calls=[];
  const provider=createProvider({key:'fixture',transitPreference,fetcher:async url=>{
    calls.push(url);
    return {ok:true,json:async()=>({status:'1',...reply(url)})};
  }});
  return {provider,calls};
}

test('单次高德请求按显式偏好、默认偏好和旧版策略分别选路，同一条候选提供耗时、票价、几何和明细',async()=>{
  const {provider,calls}=fixture('fewerTransfers');
  const query=pref=>provider.route(from,to,'transit',date,time,pref);
  const a=await query();
  assert.equal(a.details.transfers,0);
  assert.match(a.details.strategy,/少换乘/);
  assert.equal(a.minutes,25);
  assert.doesNotMatch(a.details.summary,/同段备选/);
  const b=await query('lessWalking');
  assert.equal(b.details.transitPreference,'lessWalking');
  assert.equal(b.details.walkingMeters,100);
  assert.equal(b.details.transfers,1);
  assert.match(b.details.strategy,/少步行.*100/);
  assert.equal(b.fare,6);
  assert.equal(b.distanceKm,5.2);
  assert.equal(b.minutes,20);
  assert.deepEqual(b.geometry,[[from.location,to.location]]);
  const c=await query('fastest');
  assert.equal(c.details.strategy,'时间较短方案');
  assert.equal(c.minutes,10);
  assert.equal(c.details.transfers,2);
  assert.deepEqual(calls.map(url=>url.searchParams.get('strategy')),['2','3','8']);
  assert.ok(calls.every(({searchParams:p})=>p.get('date')===date&&p.get('time')==='09-30'&&p.get('city1')==='020'));
  for(const value of [undefined,'bad','__proto__',{},3])assert.equal(transitStrategy(value),8);
});

test('缺失、空白、负数、缺段或缺耗时不能冒充零；显式零有效，指标相同取较短耗时',()=>{
  for(const value of [null,undefined,-1,'',[],{},'  ',false]){
    const invalid={duration:100,walking_distance:value,segments:[{walking:{distance:'20'}},{walking:{distance:value}}]};
    assert.equal(selectTransit([invalid,walk],'lessWalking'),walk);
    assert.equal(selectTransit([invalid,fast],'fewerTransfers'),fast);
    const noTime={duration:value,walking_distance:'0'};
    assert.equal(selectTransit([noTime,walk],'lessWalking'),walk);
  }
  const zero={duration:'2500',walking_distance:'0'};
  assert.equal(selectTransit([walk,zero],'lessWalking'),zero);
  const tie={...walk,cost:{duration:601}};
  for(const pref of ['lessWalking','fewerTransfers'])assert.equal(selectTransit([walk,tie],pref),tie);
  const unknown={duration:300,segments:[{bus:{buslines:[{}]}}]};
  for(const pref of ['lessWalking','fewerTransfers']){
    assert.equal(selectTransit([{duration:501},unknown],pref),unknown);
    const d=routeDetails(unknown,'transit',pref);
    assert.equal(d.walkingMeters,null);
    assert.equal(d.transfers,null);
    assert.match(d.strategy,/未知，按耗时选择/);
  }
  const rail=routeDetails({segments:[bus('1路'),{railway:{trip:'D123'}}]},'transit');
  assert.equal(rail.transfers,1);
});

test('编辑缓存区分公交偏好，同策略沿用，手填通勤优先，返程沿用本次偏好',async()=>{
  const original=fixture();
  const old=await schedule({...request},[to],original.provider);
  const next=fixture('lessWalking');
  const changed=await editPlan(old,{type:'duration',index:0,value:45},next.provider);
  assert.equal(changed.stops[0].travel.minutes,20);
  assert.equal(old.stops[0].travel.minutes,10);
  const kept=await editPlan(changed,{type:'duration',index:0,value:50},next.provider);
  assert.equal(kept.stops[0].travel.minutes,20);
  assert.equal(next.calls.length,1);
  const roundTrip=await schedule({...request,transitPreference:'fewerTransfers',returnHome:true,manualLegs:{'a|b':42}},[to],next.provider);
  assert.equal(roundTrip.stops[0].travel.minutes,42);
  assert.equal(roundTrip.stops[0].travel.source,'user');
  assert.equal(roundTrip.returnLeg.details.transitPreference,'fewerTransfers');
  assert.deepEqual(next.calls.map(url=>url.searchParams.get('strategy')),['3','2']);
});

test('无公交的短距离保留步行兜底，缺耗时不能改写为步行',async()=>{
  const {provider,calls}=fixture('lessWalking',url=>url.pathname.endsWith('/walking')
    ?{route:{paths:[{distance:'600',duration:'420'}]}}:{route:{distance:'500',transits:[]}});
  const leg=await provider.route(from,to,'transit',date,time);
  assert.equal(leg.transport,'walking');
  assert.equal(leg.details.transitPreference,undefined);
  assert.equal(calls[1].searchParams.has('strategy'),false);
  const broken=fixture('fewerTransfers',()=>({route:{distance:'500',transits:[{cost:{duration:[]}}]}}));
  await assert.rejects(broken.provider.route(from,to,'transit'),/缺少可用耗时/);
  assert.equal(broken.calls.length,1);
});

test('有值才附上电话、周营业描述和入口，地点中心不变，入口与当日营业互不替代',async()=>{
  const poi={id:'b',location:'113.33,23.14',name:'公园'};
  const {provider,calls}=fixture(undefined,()=>({pois:[
    {...poi,business:{tel:' 020-12345678 ',opentime_week:'周一闭馆'},navi:{entr_location:'113.331,23.141'}},
    {...poi,id:'c',business:{tel:[],opentime_week:'  '},navi:{entr_location:',23.14'}}
  ]}));
  const [p,q]=await provider.search('公园');
  assert.equal(p.phone,'020-12345678');
  assert.equal(p.weeklyHours,'周一闭馆');
  assert.equal(p.hours,null);
  assert.deepEqual(p.location,to.location);
  assert.deepEqual(p.entranceLocation,[113.331,23.141]);
  for(const key of ['phone','weeklyHours','entranceLocation'])assert.ok(!(key in q));
  await provider.placeById('b',{includeNavigation:true});
  await provider.nearby(from,4);
  assert.equal(calls.length,3);
  assert.ok(calls.every(url=>url.searchParams.get('show_fields').split(',').includes('navi')));
});

test('偏好导致前站超时，拒绝覆盖锁票，保留原出发和到达时刻',async()=>{
  const ticket={id:'train',category:'journey',source:'manual',name:'G123',journeyMode:'rail',
    ticketId:'demo',ticketLocked:true,ticketDate:date,ticketArrivalDate:date,
    fixedStart:'10:35',ticketEnd:'11:35',duration:60};
  const old=await schedule({...request},[to,ticket],fixture().provider);
  assert.equal(old.stops[0].leave,'10:30');
  await assert.rejects(editPlan(old,{type:'duration',index:0,value:40},fixture('lessWalking').provider),{code:'TICKET_LOCKED'});
  assert.equal(old.stops[1].begin,'10:35');
  assert.equal(old.stops[1].leave,'11:35');
});
