import test from 'node:test';
import assert from 'node:assert/strict';
import {minuteAfterDrag,minuteX,planMidnight,timeParts,arcY,offscreenStops,activeStopAt,timelinePhase} from '../lib/timeline.js';
test('timeline uses a constant screen-space scale and exact minute increments',()=>{
 const time=planMidnight('2026-09-29')+23*60+23;
 assert.equal(timeParts(minuteAfterDrag(time,286)).time,'21:00');
 assert.equal(timeParts(minuteAfterDrag(time,2)).time,'23:22');
 assert.equal(timeParts(minuteAfterDrag(time,-2)).time,'23:24');
 for(const width of [320,390,740]){
   assert.equal(minuteX(time,time,width),width/2);
   assert.equal(minuteX(time+60,time,width)-minuteX(time,time,width),120);
   assert.equal(arcY(width/2,width),78);
 }
});
test('timeline browsing preserves dates across midnight',()=>{
 const midnight=planMidnight('2026-09-29');
 assert.deepEqual(timeParts(minuteAfterDrag(midnight,2)),{date:'2026-09-28',time:'23:59'});
 assert.deepEqual(timeParts(midnight+1440),{date:'2026-09-30',time:'00:00'});
});

test('offscreen itinerary stays discoverable across dates and after seeking',()=>{
 const day=planMidnight('2026-09-28');
 const stops=[{minute:day+1322},{minute:day+1050}];
 const now=day+1440+23*60;
 assert.deepEqual(offscreenStops(stops,now,390).before.map(s=>s.minute),[day+1050,day+1322]);
 const centered=offscreenStops(stops,day+1050,390);
 assert.equal(centered.before.length,0);
 assert.deepEqual(centered.after,[stops[0]]);
 assert.equal(minuteX(day+1050,day+1050,390),195);
 assert.equal(stops[0].minute,day+1322);
});

test('active place follows visit intervals, gaps, and midnight without selecting unscheduled places',()=>{
 const stops=[{index:0,start:861,end:931},{index:1,start:955,end:1035},{index:2,start:1430,end:1490}];
 assert.equal(activeStopAt(stops,861).index,0);
 assert.equal(activeStopAt(stops,930).index,0);
 assert.equal(activeStopAt(stops,931),null);
 assert.equal(activeStopAt(stops,950),null);
 assert.equal(activeStopAt(stops,955).index,1);
 assert.equal(activeStopAt(stops,1450).index,2);
 assert.equal(activeStopAt(stops,1490),null);
 assert.equal(activeStopAt(stops,861+1440),null);
});

test('timeline overview changes only outside visit windows and preserves gaps',()=>{
 const ranges=[{start:861,end:931},{start:955,end:1035}];
 assert.equal(timelinePhase(ranges,860),'before');
 assert.equal(timelinePhase(ranges,861),'visit');
 assert.equal(timelinePhase(ranges,931),'gap');
 assert.equal(timelinePhase(ranges,955),'visit');
 assert.equal(timelinePhase(ranges,1035),'after');
 assert.equal(timelinePhase([],900),'before');
});
