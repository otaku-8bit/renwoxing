import test from 'node:test';
import assert from 'node:assert/strict';
import {routeDetails} from '../lib/route-details.js';
import {createProvider} from '../lib/provider.js';
const line=(name,from,to)=>({name,departure_stop:{name:from},arrival_stop:{name:to}});
test('transit details distinguish transfers from alternative lines and retain walking',()=>{
 const d=routeDetails({segments:[{walking:{distance:'200'},bus:{buslines:[line('1路','甲站','乙站'),line('替代线路','甲站','乙站')]}},{bus:{buslines:[line('2路','乙站','丙站')]}},{walking:{distance:'300'}}]},'transit');
 assert.match(d.summary,/甲站上车 → 1路 → 乙站下车；换乘 乙站上车 → 2路 → 丙站下车/);assert.doesNotMatch(d.summary,/替代线路/);assert.equal(d.steps.length,4);assert.equal(d.complete,true);
});
test('road details support v5 road_name and older road, taxi and missing data stay honest',()=>{
 for(const mode of ['walking','bicycling','driving']){const d=routeDetails({steps:[{road_name:'甲路',instruction:'向北行走'},{road:'乙路',instruction:'右转'}]},mode);assert.match(d.summary,/甲路 → 乙路/);assert.equal(d.steps.length,2);}
 assert.equal(routeDetails({},'taxi'),null);assert.equal(routeDetails({},'transit').complete,false);assert.equal(routeDetails({segments:[{bus:{buslines:[{name:'1路'}]}}]},'transit').complete,false);assert.match(routeDetails({segments:[{taxi:{distance:'100'}}]},'transit').summary,/打车/);
});
test('provider chooses fastest valid transit with matching details, geometry and duration in one call',async()=>{
 let calls=0;const p=createProvider({key:'fixture',fetcher:async url=>{calls++;assert.equal(url.searchParams.get('strategy'),'8');return {ok:true,json:async()=>({status:'1',route:{transits:[{cost:{duration:'1800'},distance:'3000',segments:[]},{cost:{duration:'600'},distance:'1500',segments:[{bus:{buslines:[{...line('快线','甲站','乙站'),polyline:'120,30;120.01,30.01'}]}}]},{cost:{duration:'0'}}]}})};}});
 const r=await p.route({location:[120,30],citycode:'0571'},{location:[120.01,30.01],citycode:'0571'},'transit','2026-10-07','14:00');assert.equal(calls,1);assert.equal(r.minutes,10);assert.equal(r.distanceKm,1.5);assert.match(r.details.summary,/快线/);assert.deepEqual(r.geometry,[[[120,30],[120.01,30.01]]]);
 const sample=await createProvider({key:''}).route({location:[120,30]},{location:[120.01,30.01]},'transit');assert.equal(sample.details,undefined);
});
