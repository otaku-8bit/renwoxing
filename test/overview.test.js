import test from 'node:test';
import assert from 'node:assert/strict';
import {daySchedule,momentAt,rotationDelta,validatePacking} from '../lib/overview.js';
test('overview distinguishes visits, transport, waits and empty periods at boundaries',()=>{
 const stops=[{place:{id:'a'},start:900,end:960,arrive:890,travel:{minutes:20,source:'amap'}},{place:{id:'b'},start:1000,end:1060,arrive:1000,travel:{minutes:25,source:'sample'}}];
 assert.equal(momentAt(stops,869).kind,'before');assert.equal(momentAt(stops,870).kind,'travel');
 assert.equal(momentAt(stops,890).kind,'wait');assert.equal(momentAt(stops,900).kind,'visit');
 assert.equal(momentAt(stops,960).kind,'before');assert.equal(momentAt(stops,975).kind,'travel');
 assert.equal(momentAt(stops,1000).stop.place.id,'b');assert.equal(momentAt(stops,1060).kind,'after');
 assert.equal(momentAt(stops,1060,{source:'amap',minutes:20}).kind,'return');
 assert.equal(momentAt(stops,1080,{source:'amap',minutes:20}).kind,'after');
 assert.equal(momentAt([],900).kind,'empty');
});
test('nonconsecutive days and overnight visits keep their absolute scheduling offsets',()=>{
 const plan={request:{date:'2026-10-01'},workspace:{days:[{date:'2026-10-03',items:[{id:'a'},{id:'b'}]}]},stops:[{place:{id:'a'},begin:'71:30',leave:'73:00',arrival:'71:20'},{place:{id:'b'},begin:'73:20',leave:'74:00',timeUncertain:true}]};
 const stops=daySchedule(plan,'2026-10-03');assert.equal(stops[0].start,1410);assert.equal(stops[0].end,1500);assert.ok(Number.isNaN(stops[1].start));assert.equal(momentAt(stops,1460).stop.place.id,'a');assert.equal(momentAt(stops,1530).kind,'after');
});
test('wheel crossing north does not jump twelve hours',()=>{assert.equal(rotationDelta(179,-179),2);assert.equal(rotationDelta(-179,179),-2);});
test('packing validates scope, text, quantities and packed status',()=>{
 const value={name:' 相机 ',quantity:1,packed:false,date:null,note:'',carrier:'自己'};
 assert.equal(validatePacking(value,['2026-10-07']).name,'相机');
 for(const patch of [{quantity:0},{quantity:1.5},{date:'2026-10-08'},{packed:'yes'},{name:''},{note:'x'.repeat(301)}])assert.throws(()=>validatePacking({...value,...patch},['2026-10-07']));
});

test('dual tracks share a continuous cursor: rail stays vertical and arc follows a circle',async()=>{
 const {timelineCursor,minuteAtCursor,trackPosition}=await import('../lib/overview.js');
 const stops=[{start:900},{start:1000},{start:1180}];
 assert.equal(timelineCursor(stops,950),.5);assert.equal(minuteAtCursor(stops,.5),950);
 for(const time of [0,899,900,950,1000,1115,1180,1439,1500])assert.ok(Math.abs(minuteAtCursor(stops,timelineCursor(stops,time))-time)<1e-9);
 const a=trackPosition(1,0),b=trackPosition(1,.5),c=trackPosition(1,1);
 assert.equal(a.railX,b.railX);assert.equal(b.railX,c.railX);assert.equal(c.railY,130);
 assert.ok(a.railY>b.railY&&b.railY>c.railY);assert.notEqual(a.arcX,b.arcX);
 for(const p of [a,b,c])assert.ok(Math.abs(Math.hypot(p.arcX-160,p.arcY-130)-150)<1e-9);
});
test('place photos reuse API metadata and cached lookups, including empty results',async()=>{
 const {createPhotoLookup}=await import('../lib/overview.js');let calls=0,time=1000;
 const lookup=createPhotoLookup(async()=>{calls++;return {item:{photos:[{url:'https://example.com/photo.jpg',title:'POI'}]}};},()=>time);
 assert.equal(await lookup({source:'sample',id:'x'}),null);
 assert.equal((await lookup({source:'amap',id:'a',photos:[{url:'https://example.com/known.jpg'}]})).url,'https://example.com/known.jpg');assert.equal(calls,0);
 const [a,b]=await Promise.all([lookup({source:'amap',id:'b'}),lookup({source:'amap',id:'b'})]);assert.deepEqual(a,b);assert.equal(calls,1);
 await lookup({source:'amap',id:'b'});assert.equal(calls,1);time+=600001;await lookup({source:'amap',id:'b'});assert.equal(calls,2);
 let emptyCalls=0;const empty=createPhotoLookup(async()=>{emptyCalls++;return {item:{photos:[{url:'javascript:bad'}]}};});
 assert.equal(await empty({source:'amap',id:'c'}),null);await empty({source:'amap',id:'c'});assert.equal(emptyCalls,1);
});
test('photo failure can retry instead of poisoning the pending request cache',async()=>{
 const {createPhotoLookup}=await import('../lib/overview.js');let calls=0;const lookup=createPhotoLookup(async()=>{if(++calls===1)throw Error('offline');return {item:{photos:[]}};});
 await assert.rejects(lookup({source:'amap',id:'x'}),/offline/);assert.equal(await lookup({source:'amap',id:'x'},{retry:true}),null);assert.equal(calls,2);
});
