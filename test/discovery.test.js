import test from 'node:test';
import assert from 'node:assert/strict';
import {createProvider} from '../lib/provider.js';
import {createPlan,validateRequest} from '../lib/planner.js';
import {canStartPlan} from '../lib/run.js';
import {samplePlaces,haversine} from '../lib/places.js';
const req={origin:samplePlaces[0],date:'2026-09-30',startTime:'14:00',endTime:'21:30',budget:null,transport:'transit',city:'广州市',maxDistanceKm:1};
test('radius restricts recommendations and generated itinerary, with no hidden budget',async()=>{
 const provider=createProvider({key:''});
 const near=await provider.nearby(req.origin,1);const wide=await provider.nearby(req.origin,10);
 assert.ok(wide.length>near.length);assert.ok(near.every(p=>p.distanceKm<=1&&p.source==='sample'));
 const plan=await createPlan(req,provider);assert.ok(plan.stops.length>0);assert.equal(plan.budget,null);
 assert.ok(plan.stops.every(s=>haversine(req.origin.location,s.place.location)<=1));
 assert.ok(!plan.issues.some(s=>s.includes('预算')));
 for(const radius of [0,51,NaN])assert.throws(()=>validateRequest({...req,maxDistanceKm:radius}),/1～50/);
});
test('live nearby uses around API and rejects out-of-radius POIs despite upstream results',async()=>{
 let url;
 const provider=createProvider({key:'test',fetcher:async input=>{url=new URL(input);return {ok:true,json:async()=>({status:'1',pois:[{id:'near',name:'近处公园',location:'113.332,23.137'},{id:'far',name:'远处景点',location:'114,24'}]})};}});
 const results=await provider.nearby(req.origin,1);
 assert.equal(url.pathname,'/v5/place/around');assert.equal(url.searchParams.get('radius'),'1000');assert.equal(url.searchParams.get('types'),'050000|110000|140100|080000');
 assert.deepEqual(results.map(p=>p.id),['near']);
 await assert.rejects(()=>provider.nearby({location:[NaN,23]},1),/出发地点/);
});
test('district selector fetches direct children and supports municipality district lists',async()=>{
 let url;
 const provider=createProvider({key:'test',fetcher:async input=>{url=new URL(input);return {ok:true,json:async()=>({status:'1',districts:[{districts:[{name:'东城区',adcode:'110101',level:'district'}]}]})};}});
 assert.deepEqual(await provider.districts('110000'),[{name:'东城区',adcode:'110101',level:'district'}]);
 assert.equal(url.pathname,'/v3/config/district');assert.equal(url.searchParams.get('subdistrict'),'1');
});

test('origin search discards out-of-district and unverified results from map provider',async()=>{
 const p=createProvider({key:'test',fetcher:async()=>({ok:true,json:async()=>({status:'1',pois:[
 {id:'local',name:'同名店',location:'113.33,23.13',adcode:'440106',pcode:'440000'},
 {id:'other-province',name:'同名店',location:'108.3,22.8',adcode:'450103',pcode:'450000'},
 {id:'other-district',name:'同名店',location:'113.3,23.13',adcode:'440104',pcode:'440000'},
 {id:'unknown',name:'同名店',location:'113.33,23.13'}]})})});
 assert.deepEqual((await p.search('同名店','origin','广州市',6,'440106')).map(p=>p.id),['local']);
});
test('add-place search weights by city but keeps cross-city recall, while origin search stays district-strict',async()=>{
 const calls=[];
 const pois=[
  {id:'gz',name:'和平路',location:'113.33,23.13',adcode:'440106',pcode:'440000',pname:'广东省',cityname:'广州市',adname:'天河区',address:'和平路 1 号'},
  {id:'hz',name:'和平路',location:'120.15,30.27',adcode:'330102',pcode:'330000',pname:'浙江省',cityname:'杭州市',adname:'上城区',address:'和平路 88 号'}];
 const p=createProvider({key:'test',fetcher:async input=>{calls.push(new URL(input));return {ok:true,json:async()=>({status:'1',pois})};}});
 const loose=await p.search('和平路','origin','杭州市',15,'');
 const strict=await p.search('和平路','origin','广州市',6,'440106');
 // 添加/替换地点（不传 district）：region 只作召回加权，city_limit=false 才能跨省
 assert.equal(calls[0].searchParams.get('region'),'杭州市');
 assert.equal(calls[0].searchParams.get('city_limit'),'false');
 assert.equal(calls[0].searchParams.get('page_size'),'15');
 assert.deepEqual(loose.map(x=>x.adcode),['440106','330102']);
 // 出发地点第 4 级（传 district）：仍严格锁在该区县内
 assert.equal(calls[1].searchParams.get('city_limit'),'true');
 assert.deepEqual(strict.map(x=>x.adcode),['440106']);
 // 省市必须回传给前端，否则同名地点无法分辨
 assert.deepEqual([strict[0].province,strict[0].city,strict[0].district],['广东省','广州市','天河区']);
});
test('add-place search drops region when the trip city has no match, but never widens the origin flow',async()=>{
 const calls=[];
 const p=createProvider({key:'test',fetcher:async input=>{const u=new URL(input);calls.push(u);
  const biased=u.searchParams.has('region');
  return {ok:true,json:async()=>({status:'1',pois:biased?[]:[{id:'bj',name:'万达广场',location:'116.3,39.9',adcode:'110108',pname:'北京市',cityname:'北京市',adname:'海淀区'}]})};}});
 const items=await p.search('万达广场','origin','黄山市',15,'');
 assert.equal(calls.length,2);
 assert.equal(calls[0].searchParams.get('region'),'黄山市');
 assert.equal(calls[1].searchParams.has('region'),false);
 assert.deepEqual(items.map(x=>x.city),['北京市']);
 const strictCalls=[];
 const q=createProvider({key:'test',fetcher:async input=>{strictCalls.push(new URL(input));return {ok:true,json:async()=>({status:'1',pois:[]})};}});
 await q.search('不存在的地点','origin','广州市',6,'440106');
 assert.equal(strictCalls.length,1);
});
test('explicit selection preserves exactly chosen order, even when time conflicts',async()=>{
 const provider=createProvider({key:''});
 const selectedPlaces=[{...samplePlaces[8],duration:180},{...samplePlaces[3],duration:180}];
 const plan=await createPlan({...req,maxDistanceKm:10,endTime:'16:00',selectionMethod:'explicit',selectedPlaces},provider);
 assert.deepEqual(plan.stops.map(s=>s.place.id),selectedPlaces.map(p=>p.id));
 assert.equal(plan.status,'infeasible');assert.equal(plan.draftTrimmed,undefined);
 // 空数组 = 用户一个地点都没选 → 建一张空行程，**绝不偷偷去附近挑地点**（回归：以前每类各塞一个）。
 const spy={mode:'sample',route:async()=>({minutes:10,source:'sample',fare:0}),nearby:async()=>{throw new Error('不该自行挑地点');},search:async()=>{throw new Error('不该自行挑地点');}};
 const empty=await createPlan({...req,selectionMethod:'explicit',selectedPlaces:[],workspaceMode:true},spy);
 assert.equal(empty.stops.length,0);assert.equal(empty.workspace.pool.length,0);
 assert.equal(empty.workspace.days.length,1);assert.equal(empty.workspace.days[0].items.length,0);
 await assert.rejects(()=>createPlan({...req,selectionMethod:'explicit',selectedPlaces:Array.from({length:7},(_,i)=>({...samplePlaces[i%samplePlaces.length],id:'p'+i}))},provider),/最多选择 6/);
 const manual=await createPlan({...req,selectionMethod:'explicit',selectedPlaces:[{id:'manual-test',name:'我的地点',source:'manual',category:'activity',duration:60}]},provider);
 assert.equal(manual.stops.length,1);assert.equal(manual.stops[0].place.name,'我的地点');assert.equal(manual.stops[0].travel.source,'unknown');
});

test('explicit out-of-range stops remain actionable, while real schedule conflicts still block starting',async()=>{
 const provider={mode:'sample',route:async()=>({minutes:15,source:'sample',fare:0})};
 const place={...samplePlaces[8],duration:60};
 assert.ok(haversine(req.origin.location,place.location)>req.maxDistanceKm);
 const request={...req,selectionMethod:'explicit',selectedPlaces:[place]};
 const plan=await createPlan(request,provider);
 assert.equal(plan.stops[0].place.id,place.id);
 assert.equal(plan.status,'needs-verification');
 assert.match(plan.issues.join(' '),/超出 1 公里推荐范围/);
 assert.equal(canStartPlan(plan),true);
 for(const change of [{hours:'08:00-09:00'},{duration:180}]){
  const conflict=await createPlan({...request,endTime:'16:00',selectedPlaces:[{...place,...change}]},provider);
  assert.equal(conflict.status,'infeasible');assert.equal(canStartPlan(conflict),false);
 }
});

test('live v5 bicycling duration and nested transit polyline match real response shapes',async()=>{
 const fixtures={bicycling:{paths:[{distance:'6213',duration:'2389',steps:[{polyline:'113.32,23.11;113.30,23.12'}]}]},'transit/integrated':{transits:[{distance:'7600',cost:{duration:'3000',transit_fee:'4'},segments:[{walking:{steps:[{polyline:{polyline:'113.32,23.11;113.31,23.12'}}]}},{bus:{buslines:[{polyline:{polyline:'113.31,23.12;113.27,23.13'}}]}}]}]}};
 const p=createProvider({key:'fixture',fetcher:async url=>({ok:true,json:async()=>({status:'1',route:fixtures[new URL(url).pathname.split('/direction/')[1]]})})});
 const a={location:[113.32,23.11],citycode:'020'},b={location:[113.27,23.13],citycode:'020'};
 const bike=await p.route(a,b,'bicycling');assert.equal(bike.minutes,40);assert.equal(bike.geometry.length,1);
 const transit=await p.route(a,b,'transit');assert.equal(transit.minutes,50);assert.equal(transit.fare,4);assert.equal(transit.geometry.length,2);
});

test('rate-limited map requests are retried, and upstream codes surface as plain language',async()=>{
 let limited=0;
 const qps=createProvider({key:'test',fetcher:async()=>{limited++;return {ok:true,json:async()=>({status:'0',info:'CUQPS_HAS_EXCEEDED_THE_LIMIT'})};}});
 await assert.rejects(()=>qps.search('咖啡','coffee','广州市',6),/请求过于频繁/);
 assert.equal(limited,3,'频率超限应退避重试 3 次再报错');
 let keyCalls=0;
 const badKey=createProvider({key:'test',fetcher:async()=>{keyCalls++;return {ok:true,json:async()=>({status:'0',info:'INVALID_USER_KEY'})};}});
 await assert.rejects(()=>badKey.search('咖啡','coffee','广州市',6),/密钥无效/);
 assert.equal(keyCalls,1,'密钥类错误不该重试');
 const unknown=createProvider({key:'test',fetcher:async()=>({ok:true,json:async()=>({status:'0',info:'ENGINE_RESPONSE_DATA_ERROR'})})});
 await assert.rejects(()=>unknown.search('咖啡','coffee','广州市',6),/ENGINE_RESPONSE_DATA_ERROR/);
});
