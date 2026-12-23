import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHours,hoursForDate} from '../lib/hours.js';
import {schedule} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
test('opening hours distinguish split shifts, closed days, overnight and ambiguous prose',()=>{
 assert.deepEqual(parseHours('09:00-12:00 14:00-18:00'),[[540,720],[840,1080]]);
 assert.deepEqual(parseHours('闭馆'),[]);
 assert.deepEqual(parseHours('22:00-02:00'),[[-120,120],[1320,1560]]);
 assert.equal(parseHours('周一休息 09:00-18:00'),null);
 assert.equal(parseHours('25:00-26:00'),null);
 // 高德常给「24小时营业」，带后缀不该解析失败
 assert.deepEqual(parseHours('24小时营业'),[[0,1440]]);
 assert.deepEqual(parseHours('24小时'),[[0,1440]]);
 assert.deepEqual(parseHours('全天开放'),[[0,1440]]);
 assert.deepEqual(parseHours('00:00-24:00'),[[0,1440]]);
});
test('live hours only apply to their observed date',()=>{
 const p={source:'amap',hours:'09:00-18:00',hoursDate:'2026-09-30'};
 assert.deepEqual(hoursForDate(p,'2026-09-30').windows,[[540,1080]]);
 assert.equal(hoursForDate(p,'2026-10-01').windows,null);
 assert.equal(hoursForDate({...p,hoursDate:null,fetchedAt:'invalid'},'2026-09-30').windows,null);
});
test('fixed visits outside hours and closed days produce explicit warnings',async()=>{
 const req={origin:samplePlaces[0],date:'2026-09-30',startTime:'10:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:false};
 for(const hours of ['09:00-12:00 14:00-18:00','闭馆']){
  const p=await schedule(req,[{...samplePlaces[1],hours,fixedStart:'13:00',duration:30}],createProvider({key:''}));
  assert.ok(p.issues.some(i=>i.includes('营业时间冲突')));
 }
});
