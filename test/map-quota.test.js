import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createMapQuota,mapCategory} from '../lib/map-quota.js';

function fixture(t,env={}){
  const db=new DatabaseSync(':memory:');
  db.exec('create table usage(id integer primary key,created_at text not null,kind text not null,ok integer not null,elapsed integer not null)');
  let time=new Date('2026-10-07T07:00:00Z');
  const now=()=>time,quota=createMapQuota(db,{env,now});
  t.after(()=>db.close());
  return {db,quota,env,now,setTime:value=>time=new Date(value)};
}

test('monthly / BUDGET_DAYS budgets and endpoint classification separate POI from LBS',t=>{
  const {quota}=fixture(t),s=quota.status();
  assert.equal(s.timeZone,'Asia/Shanghai');
  /* 5000/15=333、150000/15=10000、1500000/15=100000。
     一天能花掉半个月的份，但月额度那道闸还在（见第三个用例）。 */
  assert.deepEqual(Object.values(s.categories).map(c=>c.dailyLimit),[333,10000,100000,333]);
  for(const p of ['/v5/place/detail','/v3/place/around','/v3/assistant/inputtips'])assert.equal(mapCategory(p),'search');
  for(const p of ['/v3/config/district','/v3/geocode/regeo','/v5/direction/walking','/v3/distance','/v3/ip','/v3/assistant/coordinate/convert'])assert.equal(mapCategory(p),'lbs');
  assert.equal(mapCategory('/v3/weather/weatherInfo'),'weather');
  assert.equal(mapCategory('/v4/map/styles'),'maps');
  assert.equal(mapCategory('/v3/unknown'),'search');
});

test('proxy and backend share category; failed/in-flight requests survive restart without blocking routes',t=>{
  const f=fixture(t,{MAX_MAP_SEARCH_CALLS_PER_DAY:'2'});
  const first=f.quota.reserve('search','/v5/place/text');
  f.quota.record({reservation:first,ok:false,elapsed:3});
  f.quota.reserve('js-proxy','/v3/place/detail');
  const restarted=createMapQuota(f.db,{env:f.env,now:f.now});
  assert.throws(()=>restarted.reserve('search','/v5/place/around'),e=>e.status===429&&e.message.includes('地点搜索'));
  restarted.reserve('route','/v5/direction/walking');
  restarted.reserve('search','/v3/config/district');
  restarted.reserve('js-proxy','/v4/map/styles');
  assert.equal(restarted.status().categories.search.usedToday,2);
  assert.equal(restarted.status().categories.lbs.usedToday,2);
  assert.equal(restarted.status().categories.maps.usedToday,1);
  assert.equal(f.db.prepare('select count(*) n from usage').get().n,5);
});

test('China midnight resets daily allowance but month cap protects a 31-day month',t=>{
  const f=fixture(t,{MAX_MAP_SEARCH_CALLS_PER_DAY:'1'});
  f.setTime('2026-10-07T15:59:59Z');f.quota.reserve('search','/v5/place/text');
  f.setTime('2026-10-07T16:00:00Z');
  assert.equal(f.quota.status().date,'2026-10-08');
  assert.equal(f.quota.status().categories.search.usedToday,0);
  assert.equal(f.quota.status().categories.search.usedMonth,1);
  const insert=f.db.prepare("insert into usage(created_at,kind,ok,elapsed,category) values('2026-10-01T00:00:00Z','search',1,1,'search')");
  f.db.exec('begin');for(let i=0;i<4999;i++)insert.run();f.db.exec('commit');
  f.setTime('2026-10-31T10:00:00Z');
  assert.throws(()=>f.quota.reserve('search','/v5/place/text'),/本月地点搜索/);
  assert.equal(f.quota.status().categories.search.remainingToday,0);
  f.setTime('2026-10-31T16:00:00Z');
  assert.equal(f.quota.status().month,'2026-11');
  assert.equal(f.quota.status().categories.search.usedMonth,0);
  f.quota.reserve('search','/v5/place/text');
});

test('legacy records preserved, invalid config falls back, zero disables a category',t=>{
  const f=fixture(t,{MAX_MAP_SEARCH_CALLS_PER_DAY:'oops',MAX_MAP_LBS_CALLS_PER_DAY:'0'});
  f.db.prepare("insert into usage(created_at,kind,ok,elapsed) values(?,?,1,1)").run(f.now().toISOString(),'route');
  f.db.prepare("insert into usage(created_at,kind,ok,elapsed) values(?,?,1,1)").run(f.now().toISOString(),'js-proxy');
  const q=createMapQuota(f.db,{env:f.env,now:f.now});
  assert.equal(q.status().categories.search.dailyLimit,333);
  assert.equal(q.status().categories.search.usedToday,1);
  assert.equal(q.status().categories.lbs.usedToday,1);
  assert.throws(()=>q.reserve('route','/v5/direction/driving'),/今日路线与基础服务/);
  q.reserve('search','/v5/place/text');
});
