import test from 'node:test';
import assert from 'node:assert/strict';
import {companionDigest} from '../lib/relationships.js';

const A={id:'a',name:'甲',kind:'person'},B={id:'b',name:'乙',kind:'person'};
const place=(id,city)=>({place:{id,name:id,city}});

/* 「共同足迹」曾经按人累加：一趟 3 处、2 个人同行会读成 6 处，
   跟旁边那格「同行次数 1」并排就是自相矛盾。现在只数趟和城。 */
test('one trip with two companions counts once, and no per-person footprint total comes back',()=>{
 const stops=[place('x','广州'),place('y','广州')];
 const plan={request:{date:'2026-10-01',city:'广州',companions:[A,B]},stops};
 const run={status:'ended',events:stops.map(s=>({type:'complete',place:s.place,at:'2026-10-01T10:00:00Z'}))};
 const d=companionDigest([A,B],[{id:'p1',plan,run,entries:{}}]);
 assert.equal(d.totals.trips,1);
 for(const item of d.items){
  assert.equal(item.trips,1);
  assert.equal(item.cities,1);
  assert.equal(item.records,undefined);
  assert.equal(item.cityList.length,1);
 }
});

test('the same city written with and without the administrative suffix stays one city',()=>{
 const stops=[place('x','广州市'),place('y','广州'),place('z','上海城区')];
 const plan={request:{date:'2026-10-01',city:'广州市',companions:[A]},stops};
 const run={status:'ended',events:stops.map(s=>({type:'complete',place:s.place,at:'2026-10-01T10:00:00Z'}))};
 const item=companionDigest([A],[{id:'p1',plan,run,entries:{}}]).items[0];
 assert.deepEqual(item.cityList.map(c=>c.name).sort(),['上海','广州']);
});

test('drafts are not trips; planned trips count as a trip but not as a visited city',()=>{
 const draft={request:{date:'2026-11-01',city:'上海',isDraft:true,companions:[A]},stops:[place('s','上海市')]};
 const planned={request:{date:'2026-12-01',city:'南京',companions:[A]},stops:[place('n','南京市')]};
 const item=companionDigest([A],[{id:'d',plan:draft,run:null,entries:{}},{id:'p',plan:planned,run:null,entries:{}}]).items[0];
 assert.equal(item.trips,1);
 assert.equal(item.cities,0);
 assert.equal(item.last.status,'planned');
});

test('a trip across two cities credits each city from its own stop',()=>{
 const stops=[place('a','广州'),place('b','佛山')];
 const plan={request:{date:'2026-10-01',city:'广州',companions:[A]},stops};
 const run={status:'ended',events:stops.map(s=>({type:'complete',place:s.place,at:'2026-10-01T10:00:00Z'}))};
 const item=companionDigest([A],[{id:'p1',plan,run,entries:{}}]).items[0];
 assert.deepEqual(item.cityList.map(c=>c.name).sort(),['佛山','广州']);
 assert.equal(item.trips,1);
});

/* 爱心值只认走完的行程：待出发（下个月那趟）和进行中的都还不算 ——
   心是攒出来的，不是许愿来的。一处出门半颗，所以奇数趟落在半颗上。 */
test('hearts count only finished trips, one trip is half a heart',()=>{
 const plan=date=>({request:{date,city:'广州',companions:[A]},stops:[place('x','广州')]});
 const journeys=[
  {id:'p1',plan:plan('2026-09-01'),run:{status:'ended'},entries:{}},
  {id:'p2',plan:plan('2026-09-15'),run:{status:'ended'},entries:{}},
  {id:'p3',plan:plan('2026-10-01'),run:{status:'active'},entries:{}},
  {id:'p4',plan:plan('2026-11-01'),run:null,entries:{}},
 ];
 const item=companionDigest([A],journeys).items[0];
 assert.equal(item.trips,4);
 assert.equal(item.finished,2);
 assert.equal(item.hearts,1);
 const half=companionDigest([A],journeys.slice(0,1)).items[0];
 assert.equal(half.hearts,0.5);
});

test('ten hearts is the ceiling, later trips do not add more',()=>{
 const plan={request:{date:'2026-01-01',city:'广州',companions:[A]},stops:[place('x','广州')]};
 const journeys=Array.from({length:22},(_,i)=>({id:'p'+i,plan,run:{status:'ended'},entries:{}}));
 const item=companionDigest([A],journeys).items[0];
 assert.equal(item.finished,22);
 assert.equal(item.hearts,10);
});

