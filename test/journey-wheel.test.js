import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('swiping the card and tapping a station open the same pinned preview',()=>{
 for(const pinned of [false,true]){
  const h=fixture();
  if(pinned){h.key('Home');h.key('ArrowRight',true);}
  const card={style:{}};
  const target={closest:s=>s==='[data-jm-card]'?card:null};
  h.root.events.pointerdown({target,clientX:200,clientY:100});
  h.root.events.pointermove({target,clientX:130,clientY:100});
  h.root.events.pointerup({target,clientX:130,clientY:100});
  assert.match(h.main(),/展馆/);
  assert.equal(h.time(),'11:10');
  assert.equal(h.reset(),false);
  assert.equal(h.actions(),0);
 }
});

test('cancelling a card swipe restores its position without changing stations',()=>{
 const h=fixture(),before=h.main(),time=h.time(),card={style:{}};
 const target={closest:s=>s==='[data-jm-card]'?card:null};
 h.root.events.pointerdown({target,clientX:200,clientY:100});
 h.root.events.pointermove({target,clientX:130,clientY:100});
 h.root.events.pointercancel({target,clientX:130,clientY:100});
 assert.equal(h.main(),before);assert.equal(h.time(),time);assert.equal(card.style.transform,'');assert.equal(h.actions(),0);
});

// Exercise the actual event handlers with an in-memory DOM and deterministic
// time; no server, map SDK, media request or real itinerary data is involved.
function element(){
 const children=new Map(),attrs={},events={},classes=new Set();
 return {attrs,events,style:{},dataset:{},hidden:false,textContent:'',innerHTML:'',
  classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle(c,on){if(on)classes.add(c);else classes.delete(c);}},
  querySelector(s){if(!children.has(s))children.set(s,element());return children.get(s);},querySelectorAll:()=>[],
  addEventListener(n,fn){events[n]=fn;},setAttribute(k,v){attrs[k]=String(v);},getAttribute(k){return attrs[k];},
  getTotalLength:()=>300,getScreenCTM:()=>({inverse:()=>({})}),setPointerCapture(){},remove(){},
 };
}
function fixture(fixtureStops=null,{animate=false,run=null,date='2026-11-28',callbacks={},geolocation}={}){
 const root=element(),dial=root.querySelector('[data-jm-dial]');
 // The card's optional content is not needed for wheel operations.
 root.querySelector('.jm-main').querySelector=()=>null;
 const stops=[
  {place:{id:'a',name:'湖',category:'view'},start:540,arrive:525,end:600,duration:60},
  {place:{id:'b',name:'展馆',category:'culture'},start:670,arrive:670,end:735,duration:65},
  {place:{id:'c',name:'午餐',category:'food'},start:770,arrive:770,end:940,duration:170},
 ];
 if(fixtureStops)stops.splice(0,stops.length,...fixtureStops);
 const plan={id:'fixture',request:{date,startTime:'09:00'},status:'draft',stops};
 const ws={days:[{date,items:stops.map(s=>s.place)}]};
 let nowMs=Date.parse('2026-11-28T04:00:00Z'),intervalFn=null;
 class FakeDate extends Date{constructor(...a){super(...(a.length?a:[nowMs]));}static now(){return nowMs;}}
 const frames=new Map();let nextFrame=0,motionChange=null;
 const motionPreference={matches:!animate,addEventListener(type,fn){if(type==='change')motionChange=fn;}};
 const ctx=vm.createContext({...uiKit,Date:FakeDate,Math,Number,String,Array,Set,Promise,DOMPoint:class{constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}},
  document:{createElement:()=>root,body:{appendChild(){}},querySelector:()=>null},window:{matchMedia:()=>motionPreference},navigator:{geolocation},
  setInterval:fn=>{intervalFn=fn;return 1;},clearInterval(){},setTimeout:()=>0,clearTimeout(){},requestAnimationFrame(fn){const id=++nextFrame;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);},
  daySchedule:(p,day)=>p.stops.filter(s=>!s.date||s.date===day),displayTime:n=>`${String(Math.floor(n/60)%24).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`,
  loadSDK:async()=>{},distanceKm:()=>0,wgsToGcj:x=>x,filmMark:()=>'',filmPanel:()=>'',bindFilmPanel(){},focusFilmShot(){},
 });
 const source=fs.readFileSync(new URL('../public/journey-mode.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/^export function /gm,'function ');
 vm.runInContext(source+'\nthis.create=createJourneyMode;',ctx);
 let actionCount=0;
 const mode=ctx.create({api:async()=>({entries:{}}),getRun:()=>run,onAct:async()=>{actionCount++;},...callbacks});mode.open(plan,ws,date);
 const target={closest:()=>null};
 const point=(angle)=>({clientX:342-100*Math.cos(angle*Math.PI/180),clientY:110+100*Math.sin(angle*Math.PI/180),pointerId:1,target,preventDefault(){}});
 const dialEvent=(type,angle)=>dial.events[type](point(angle));
 const click=(x,y)=>{const e={clientX:x,clientY:y,pointerId:1,target,preventDefault(){}};dial.events.pointerdown(e);dial.events.pointerup(e);};
 const coordinates=minute=>{const a=((minute-Number(dial.attrs['aria-valuenow']))*140/(Number(dial.attrs['aria-valuemax'])-Number(dial.attrs['aria-valuemin'])))*Math.PI/180;return [342-100*Math.cos(a),110+100*Math.sin(a)];};
 const key=(key,shiftKey=false)=>{let prevented=false;dial.events.keydown({key,shiftKey,preventDefault(){prevented=true;}});return prevented;};
 const flush=t=>{const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(t));};
 const resetClick=()=>{const b={dataset:{},hasAttribute:k=>k==='data-jm-clk-reset'};root.onclick({target:{closest:()=>b,hasAttribute:()=>false}});};
 return {mode,plan,ws,root,dial,dialEvent,click,coordinates,key,flush,frames,resetClick,reduce(value){motionPreference.matches=value;motionChange?.({matches:value});},advance(ms){nowMs+=ms;intervalFn?.();},actions:()=>actionCount,time:()=>root.querySelector('[data-jm-clk-time]').textContent,main:()=>root.querySelector('.jm-main').innerHTML, reset:()=>root.querySelector('[data-jm-clk-reset]').hidden};
}

test('the finish page labels the actual previous stop and offers no later stop',()=>{
 const h=fixture();h.key('End');
 assert.equal(h.root.querySelector('[data-jm-clk-l]').textContent,'午餐');
 assert.equal(h.root.querySelector('[data-jm-clk-r]').textContent,'');
 const b={dataset:{},hasAttribute:k=>k==='data-jm-clk-l'};h.root.onclick({target:{closest:()=>b,hasAttribute:()=>false}});
 assert.match(h.main(),/午餐/);
 const single=fixture([{place:{id:'one',name:'独站'},start:540,arrive:525,end:600,duration:60}]);single.key('End');
 assert.equal(single.root.querySelector('[data-jm-clk-l]').textContent,'独站');assert.equal(single.root.querySelector('[data-jm-clk-r]').textContent,'');
});

test('wheel announces browsing time, station and completion and supports keyboard station jumps',()=>{
 const run={status:'active',cursor:1,events:[{type:'complete',at:'2026-11-28T02:00:00Z',place:{id:'a'}}],records:[]};
 const h=fixture(null,{run});
 assert.match(h.dial.attrs['aria-valuetext'],/展馆/);
 assert.equal(h.key('PageUp'),true);assert.match(h.dial.attrs['aria-valuetext'],/湖，已完成/);
 assert.equal(h.key('PageDown'),true);assert.match(h.dial.attrs['aria-valuetext'],/展馆/);
 const before=h.time();h.key('ArrowRight');assert.notEqual(h.time(),before);
});

test('enabling reduced motion during a station jump settles the target without a journey action',()=>{
 const h=fixture(null,{animate:true});h.click(...h.coordinates(770));h.flush(100);h.flush(160);
 assert.equal(h.frames.size,1);h.reduce(true);
 assert.equal(h.frames.size,0);assert.equal(h.time(),'12:50');assert.match(h.main(),/午餐/);assert.equal(h.actions(),0);
});

test('card swipe ignores other pointers and capture loss cancels without turning the page',()=>{
 const h=fixture(),card={style:{}},target={closest:s=>s==='[data-jm-card]'?card:null},event=(id,x)=>({pointerId:id,target,clientX:x,clientY:100});
 h.root.events.pointerdown(event(1,200));h.root.events.pointerdown(event(2,200));
 h.root.events.pointermove(event(2,100));h.root.events.pointerup(event(2,100));assert.match(h.main(),/湖/);
 h.root.events.pointermove(event(1,130));h.root.events.pointercancel(event(2,130));h.root.events.pointerup(event(1,130));assert.match(h.main(),/展馆/);
 h.root.events.pointerdown(event(3,200));h.root.events.pointermove(event(3,130));
 h.root.events.lostpointercapture({pointerId:3,target:card});h.root.events.pointerup(event(3,130));assert.match(h.main(),/展馆/);assert.equal(card.style.transform,'');
});

test('starting a card swipe settles an interrupted station jump and uses the current card',()=>{
 const h=fixture(null,{animate:true});h.click(...h.coordinates(770));h.flush(100);h.flush(200);
 assert.ok(h.frames.size);const detached={style:{}},current=h.root.querySelector('[data-jm-card]');
 const target={closest:s=>s==='[data-jm-card]'?detached:null};
 h.root.events.pointerdown({target,pointerId:8,clientX:200,clientY:100});
 assert.equal(h.frames.size,0);assert.equal(h.time(),'12:50');assert.match(h.main(),/午餐/);
 assert.equal(current.style.transition,'none');assert.equal(detached.style.transition,undefined);
 h.root.events.pointermove({target,pointerId:8,clientX:130,clientY:100});
 h.root.events.pointercancel({target,pointerId:8});assert.equal(current.style.transform,'');assert.match(h.main(),/午餐/);assert.equal(h.actions(),0);
});

test('starting a card swipe interrupts wheel inertia without committing journey actions',()=>{
 const h=fixture(null,{animate:true}),empty={closest:()=>null};
 const e=(a,t)=>({clientX:342-100*Math.cos(a*Math.PI/180),clientY:110+100*Math.sin(a*Math.PI/180),pointerId:1,target:empty,timeStamp:t,preventDefault(){}});
 h.dial.events.pointerdown(e(-20,100));h.dial.events.pointermove(e(10,120));h.dial.events.pointerup(e(10,121));assert.ok(h.frames.size);
 h.flush(130);h.flush(180);const time=h.time(),current=h.root.querySelector('[data-jm-card]');
 const target={closest:s=>s==='[data-jm-card]'?current:null};h.root.events.pointerdown({target,pointerId:8,clientX:200,clientY:100});
 assert.equal(h.frames.size,0);h.flush(500);assert.equal(h.time(),time);assert.equal(current.style.transition,'none');
 h.root.events.pointercancel({target,pointerId:8});assert.equal(h.actions(),0);
});

test('live stop text refreshes on minute changes while pinned browsing stays fixed',()=>{
 const stops=[{place:{id:'a',name:'湖'},start:710,arrive:710,end:780,duration:70}];
 const h=fixture(stops,{run:{status:'active',cursor:0,arrived:true,events:[{type:'arrive',place:{id:'a'},at:'2026-11-28T03:50:00Z'}],records:[]}});assert.match(h.main(),/已停留 <em>10 分钟/);
 h.advance(60000);assert.match(h.main(),/已停留 <em>11 分钟/);
 h.key('Home');const pinned=h.main();h.advance(60000);assert.equal(h.main(),pinned);
});

test('live stop status updates when its scheduled start and end are crossed',()=>{
 const stops=[{place:{id:'a',name:'湖'},start:721,arrive:721,end:722,duration:1}];
 const h=fixture(stops,{run:{status:'active',cursor:0,events:[],records:[]}});
 assert.match(h.main(),/距到店还有/);
 h.advance(60000);assert.doesNotMatch(h.main(),/已停留/);assert.match(h.main(),/等待到达/);
 h.advance(60000);assert.match(h.main(),/过了时间，还没打卡/);
});

test('swiping into preview keeps the target time fixed until returning to now',()=>{
 const stops=[{place:{id:'a',name:'湖'},start:700,arrive:700,end:760,duration:60},{place:{id:'b',name:'展馆'},start:722,arrive:722,end:723,duration:1}];
 const h=fixture(stops,{run:{status:'active',cursor:0,events:[],records:[]}}),card={style:{}},target={closest:s=>s==='[data-jm-card]'?card:null};
 h.root.events.pointerdown({target,pointerId:4,clientX:200,clientY:100});h.root.events.pointermove({target,pointerId:4,clientX:130,clientY:100});h.root.events.pointerup({target,pointerId:4,clientX:130,clientY:100});
 assert.match(h.main(),/展馆/);assert.equal(h.time(),'12:02');assert.equal(h.reset(),false);
 h.advance(120000);assert.match(h.main(),/展馆/);assert.match(h.main(),/data-jm-adjust="arrive"[^>]*>12:02</);assert.doesNotMatch(h.main(),/12:02 到店/);
 h.advance(60000);assert.match(h.main(),/展馆/);assert.equal(h.time(),'12:02');assert.equal(h.reset(),false);
});

test('a minute tick during a card gesture waits until cancellation or swipe completes',()=>{
 for(const finish of [false,true]){
  const stops=[{place:{id:'a',name:'湖'},start:710,arrive:710,end:780,duration:70},{place:{id:'b',name:'展馆'},start:800,arrive:800,end:900,duration:100}];
  const h=fixture(stops,{run:{status:'active',cursor:0,events:[],records:[]}}),card={style:{}},target={closest:s=>s==='[data-jm-card]'?card:null};
  h.root.events.pointerdown({target,pointerId:4,clientX:200,clientY:100});
  h.root.events.pointermove({target,pointerId:4,clientX:130,clientY:100});
  const before=h.main();h.advance(60000);assert.equal(h.main(),before);
  h.root.events[finish?'pointerup':'pointercancel']({target,pointerId:4,clientX:130,clientY:100});
  if(finish){assert.match(h.main(),/展馆/);assert.equal(h.time(),'13:20');}
  else {assert.match(h.main(),/湖/);assert.equal(h.time(),'12:01');assert.doesNotMatch(h.main(),/已停留/);}
 }
});

test('rotating wheel maps relative drags to minutes while the indicator stays fixed',()=>{
 const h=fixture();assert.equal(h.dial.attrs['aria-valuemin'],'525');assert.equal(h.dial.attrs['aria-valuemax'],'940');
 h.dialEvent('pointerdown',0);h.dialEvent('pointermove',70);h.dialEvent('pointerup',70);assert.equal(h.time(),'08:45');
 h.dialEvent('pointerdown',0);h.dialEvent('pointermove',-35);h.dialEvent('pointerup',-35);assert.equal(h.time(),'10:29');
 let p=h.dial.querySelector('[data-jm-ptr]').attrs.transform.match(/translate\(([-.\d]+) ([-.\d]+)\)/);assert.ok(Math.abs(+p[1]-242)<.02);assert.ok(Math.abs(+p[2]-110)<.02);
 h.dialEvent('pointerdown',0);h.dialEvent('pointermove',-70);h.dialEvent('pointerup',-70);
 h.dialEvent('pointerdown',0);h.dialEvent('pointermove',-70);h.dialEvent('pointerup',-70);assert.equal(h.time(),'15:40');assert.match(h.main(),/当日小结/);
});

test('selected node keeps its symbol and accessible time while its visible time differs from the dial',()=>{
 const h=fixture();
 h.click(...h.coordinates(670));
 const selectedMarkup=()=>h.dial.querySelector('[data-jm-static]').innerHTML.match(/data-jm-selected="true">([\s\S]*?)data-jm-node=/)?.[1];
 assert.match(selectedMarkup(),/<title>展馆 · 11:10<\/title>/);
 assert.match(selectedMarkup(),/<path d=/);
 assert.doesNotMatch(selectedMarkup(),/<text /);
 assert.match(h.dial.attrs['aria-valuetext'],/11:10，浏览 展馆/);
 h.key('ArrowRight');
 assert.equal(h.time(),'11:11');assert.match(selectedMarkup(),/<text [^>]+>11:10<\/text>/);
});

test('node selection and keyboard seeking preserve time, stop and bounds',()=>{
 const h=fixture();
 h.click(...h.coordinates(670));
 assert.equal(h.time(),'11:10');assert.match(h.main(),/展馆/);assert.equal(h.reset(),false);
 assert.equal(h.key('ArrowRight',true),true);assert.equal(h.time(),'11:25');
 h.key('ArrowLeft');assert.equal(h.time(),'11:24');
 h.key('Home');h.key('ArrowLeft');assert.equal(h.time(),'08:45');
 h.key('End');h.key('ArrowRight');assert.equal(h.time(),'15:40');assert.match(h.main(),/当日小结/);
 assert.equal(h.key('Tab'),false);
});

test('pointer cancellation restores both the pinned time and the selected stop',()=>{
 const h=fixture();h.key('Home');h.key('ArrowRight',true);assert.equal(h.time(),'09:00');assert.match(h.main(),/湖/);
 h.dialEvent('pointerdown',40);h.dialEvent('pointermove',-40);assert.match(h.main(),/午餐/);
 h.dial.events.pointercancel({pointerId:1});assert.equal(h.time(),'09:00');assert.match(h.main(),/湖/);assert.equal(h.reset(),false);
});

test('pointer cancellation restores live mode, including hiding reset',()=>{
 const h=fixture();assert.equal(h.time(),'12:00');assert.equal(h.reset(),true);assert.match(h.main(),/湖/);
 h.dialEvent('pointerdown',50);h.dialEvent('pointermove',60);h.dial.events.pointercancel({pointerId:1});
 assert.equal(h.time(),'12:00');assert.equal(h.reset(),true);assert.match(h.main(),/湖/);
});


test('nearby overlapping stop targets select the nearest point, not the later SVG element',()=>{
 const stops=[
  {place:{id:'a',name:'湖'},start:540,arrive:525,end:600,duration:60},
  {place:{id:'b',name:'展馆'},start:670,arrive:670,end:674,duration:4},
  {place:{id:'c',name:'书店'},start:675,arrive:675,end:700,duration:25},
  {place:{id:'d',name:'午餐'},start:770,arrive:770,end:940,duration:170},
 ];
 const h=fixture(stops);h.click(...h.coordinates(670));assert.equal(h.time(),'11:10');assert.match(h.main(),/展馆/);
 h.click(...h.coordinates(675));assert.equal(h.time(),'11:15');assert.match(h.main(),/书店/);
});

test('drag beginning on a stop reaches the intended time instead of selecting on press',()=>{
 const h=fixture(),a=(670-720)*140/(940-525);
 h.dialEvent('pointerdown',a);assert.equal(h.time(),'12:00');
 h.dialEvent('pointermove',-70);h.dialEvent('pointerup',-70);
 assert.equal(h.time(),'14:38');assert.match(h.main(),/午餐/);
});

test('clicking a visible category icon or its time selects the associated stop',()=>{
 const h=fixture();let [x,y]=h.coordinates(770);
 h.click(x+18,y-7);assert.equal(h.time(),'12:50');assert.match(h.main(),/午餐/);
 h.key('End');[x,y]=h.coordinates(770);h.click(x+24,y+9);assert.equal(h.time(),'12:50');assert.match(h.main(),/午餐/);
});


test('losing pointer capture restores pinned selection and ignores a late loss after release',()=>{
 const h=fixture();h.click(...h.coordinates(670));assert.equal(h.time(),'11:10');assert.match(h.main(),/展馆/);
 h.dialEvent('pointerdown',40);h.dialEvent('pointermove',-40);assert.match(h.main(),/午餐/);
 h.dial.events.lostpointercapture({pointerId:1});assert.equal(h.time(),'11:10');assert.match(h.main(),/展馆/);
 h.dialEvent('pointerdown',40);h.dialEvent('pointermove',-40);h.dialEvent('pointerup',-40);
 assert.equal(h.time(),'15:07');h.dial.events.lostpointercapture({pointerId:1});assert.equal(h.time(),'15:07');
});

test('Escape during drag then reopening does not retain capture or block further gestures',()=>{
 const h=fixture();let released=0;
 h.dial.releasePointerCapture=id=>{released++;h.dial.events.lostpointercapture({pointerId:id});};
 h.dialEvent('pointerdown',30);h.dialEvent('pointermove',-30);assert.equal(h.root.classList.contains('jm-scrub'),true);
 h.root.onkeydown({key:'Escape'});assert.equal(released,1);assert.equal(h.root.classList.contains('jm-scrub'),false);
 h.mode.open(h.plan,h.ws);assert.equal(h.time(),'12:00');
 h.dialEvent('pointerdown',30);h.dialEvent('pointermove',-30);h.dialEvent('pointerup',-30);
 assert.equal(h.time(),'14:58');assert.match(h.main(),/午餐/);
});

test('reopening an already open view cancels the old gesture before resetting state',()=>{
 const h=fixture();let released=0;h.dial.releasePointerCapture=()=>{released++;};
 h.dialEvent('pointerdown',30);h.dialEvent('pointermove',-30);h.mode.open(h.plan,h.ws);
 assert.equal(released,1);assert.equal(h.time(),'12:00');assert.equal(h.root.classList.contains('jm-scrub'),false);
 h.key('Home');assert.equal(h.time(),'08:45');
});

test('station transition is interruptible and never invokes a journey action',()=>{
 const h=fixture(null,{animate:true});h.click(...h.coordinates(770));assert.equal(h.time(),'12:00');
 h.flush(100);h.flush(240);assert.notEqual(h.time(),'12:50');assert.equal(h.frames.size,1);
 h.key('Home');assert.equal(h.time(),'08:45');assert.equal(h.frames.size,0);
 h.flush(500);assert.equal(h.time(),'08:45');
 h.key('End');h.click(...h.coordinates(770));h.flush(600);h.flush(900);assert.equal(h.time(),'12:50');assert.match(h.main(),/午餐/);
 assert.equal(h.actions(),0);
});

test('interrupting a station jump on empty wheel space settles the selected station time',()=>{
 const h=fixture(null,{animate:true});
 h.click(...h.coordinates(770));h.flush(100);h.flush(180);
 assert.notEqual(h.time(),'12:50');assert.match(h.main(),/午餐/);
 h.click(342,110); // wheel centre, outside any station hit target
 assert.equal(h.time(),'12:50');assert.match(h.main(),/午餐/);
 assert.equal(h.frames.size,0);assert.equal(h.actions(),0);
});

test('interrupting return-to-live settles live state before handling another button',()=>{
 const h=fixture(null,{animate:true,run:{status:'active',cursor:0,events:[],records:[]}});
 h.click(...h.coordinates(770));h.flush(100);h.flush(400);
 h.resetClick();h.flush(500);h.flush(560);assert.equal(h.reset(),false);
 const button={dataset:{},hasAttribute:()=>false};
 h.root.onclick({target:{closest:()=>button,hasAttribute:()=>false}});
 assert.equal(h.time(),'12:00');assert.match(h.main(),/湖/);
 assert.equal(h.reset(),true);assert.equal(h.frames.size,0);assert.equal(h.actions(),0);
});

test('drag release glides within bounds without snapping and close cancels frames',()=>{
 const h=fixture(null,{animate:true}),target={closest:()=>null};
 const event=(angle,timeStamp)=>({clientX:342-100*Math.cos(angle*Math.PI/180),clientY:110+100*Math.sin(angle*Math.PI/180),pointerId:1,target,timeStamp,preventDefault(){}});
 h.dial.events.pointerdown(event(-20,100));h.dial.events.pointermove(event(10,120));h.dial.events.pointerup(event(10,121));
 const released=h.dial.attrs['aria-valuenow'];assert.equal(h.frames.size,1);
 h.flush(130);h.flush(250);h.flush(430);
 assert.ok(+h.dial.attrs['aria-valuenow']<+released);assert.ok(+h.dial.attrs['aria-valuenow']>525);
 assert.notEqual(+h.dial.attrs['aria-valuenow'],770);
 h.click(...h.coordinates(540));assert.equal(h.frames.size,1);h.mode.close();assert.equal(h.frames.size,0);
});

test('animated return to live restores the execution cursor and does not complete a stop',()=>{
 const h=fixture(null,{animate:true,run:{status:'active',cursor:0,events:[],records:[]}});
 h.click(...h.coordinates(770));h.flush(100);h.flush(400);assert.match(h.main(),/午餐/);
 h.resetClick();h.flush(500);h.flush(800);
 assert.equal(h.time(),'12:00');assert.match(h.main(),/湖/);assert.equal(h.reset(),true);assert.equal(h.actions(),0);
});

test('past and future days animate from their visible endpoints, and set cancels motion',()=>{
 for(const [date,endpoint,station] of [['2026-11-27','15:40',770],['2026-11-29','08:45',670]]){
  const h=fixture(null,{animate:true,date});assert.equal(h.time(),endpoint);
  h.click(...h.coordinates(station));h.flush(100);assert.equal(h.time(),endpoint);
  h.flush(180);assert.notEqual(h.time(),endpoint);assert.equal(h.frames.size,1);
  h.mode.set(h.plan,h.ws);assert.equal(h.frames.size,0);const t=h.time();h.flush(500);assert.equal(h.time(),t);
 }
});

test('schedule updates during a station jump resolve the chosen stop against the new plan',()=>{
 const h=fixture(null,{animate:true});h.click(...h.coordinates(770));h.flush(100);h.flush(160);
 const stops=h.plan.stops.map(s=>s.place.id==='c'?{...s,start:800,arrive:800}:s);
 h.mode.set({...h.plan,stops},h.ws);
 assert.equal(h.frames.size,0);assert.equal(h.time(),'13:20');assert.match(h.main(),/午餐/);
});

test('schedule updates during a jump safely handle removed stations and changed days',()=>{
 const h=fixture(null,{animate:true});h.click(...h.coordinates(770));h.flush(100);h.flush(160);
 h.mode.set({...h.plan,stops:h.plan.stops.slice(0,2)},h.ws);
 assert.equal(h.time(),'12:15');assert.match(h.main(),/当日小结/);assert.equal(h.frames.size,0);
 const another=fixture(null,{animate:true});another.click(...another.coordinates(770));another.flush(100);another.flush(160);
 another.mode.set(another.plan,{days:[{date:'2026-11-29',items:another.ws.days[0].items}]});
 assert.equal(another.reset(),true);assert.equal(another.time(),'08:45');assert.match(another.main(),/湖/);
});

test('a schedule update during return to live retains live mode',()=>{
 const h=fixture(null,{animate:true,run:{status:'active',cursor:0,events:[],records:[]}});
 h.click(...h.coordinates(770));h.flush(100);h.flush(400);
 h.resetClick();h.flush(500);h.flush(560);h.mode.set(h.plan,h.ws);
 assert.equal(h.time(),'12:00');assert.equal(h.reset(),true);assert.match(h.main(),/湖/);assert.equal(h.actions(),0);
});

test('ticks and stop geometry move under a stationary index and remain clickable',()=>{
 const h=fixture(),drawing=()=>h.dial.querySelector('[data-jm-static]').innerHTML;
 const circleForB=()=>drawing().match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="14" fill="transparent" data-jm-node="1"/);
 const before=circleForB();assert.ok(before);const index=h.dial.querySelector('[data-jm-ptr]').attrs.transform,ticks=drawing();
 h.key('ArrowRight',true);const after=circleForB();assert.ok(after);assert.notEqual(after[2],before[2]);assert.notEqual(drawing(),ticks);
 assert.equal(h.dial.querySelector('[data-jm-ptr]').attrs.transform,index);
 assert.equal(h.dial.querySelector('.jm-arc-done').style.visibility,'hidden');
 h.click(...h.coordinates(670));assert.equal(h.time(),'11:10');assert.match(h.main(),/展馆/);
});

test('empty and single-stop days remain safe with the rotating wheel',()=>{
 const empty=fixture([]);assert.equal(empty.dial.querySelector('[data-jm-static]').innerHTML,'');empty.key('Home');
 const single=fixture([{place:{id:'a',name:'单站'},start:540,arrive:525,end:600,duration:60}]);
 single.key('Home');single.click(...single.coordinates(540));assert.equal(single.time(),'10:00');assert.match(single.main(),/单站/);
});

test('a multi-stop jump keeps the destination card stable throughout the wheel motion',()=>{
 const h=fixture(null,{animate:true});
 h.key('Home');for(let i=0;i<5;i++)h.key('ArrowRight',true);
 assert.equal(h.time(),'10:00');assert.match(h.main(),/湖/);
 h.click(...h.coordinates(770));
 assert.match(h.main(),/午餐/);assert.equal(h.time(),'10:00');
 h.flush(100);h.flush(210);assert.match(h.main(),/午餐/);assert.doesNotMatch(h.main(),/jm-name[^]*展馆/);
 h.flush(400);assert.match(h.main(),/午餐/);assert.equal(h.time(),'12:50');assert.equal(h.actions(),0);
});

test('animation frames within the same displayed minute do not redraw the dial',()=>{
 const h=fixture(null,{animate:true});h.click(...h.coordinates(770));
 const drawing=h.dial.querySelector('[data-jm-static]');let value=drawing.innerHTML,writes=0;
 Object.defineProperty(drawing,'innerHTML',{get(){return value;},set(next){value=next;writes++;},configurable:true});
 h.flush(100);h.flush(100.1);h.flush(100.2);
 assert.equal(h.time(),'12:00');assert.equal(writes,0);assert.match(h.main(),/午餐/);
 h.flush(400);assert.equal(h.time(),'12:50');assert.ok(writes>0);assert.match(h.main(),/午餐/);
});

test('tapping empty wheel space leaves the time and selected card unchanged',()=>{
 const h=fixture();const before=h.main();
 h.dialEvent('pointerdown',0);h.dialEvent('pointerup',0);
 assert.equal(h.time(),'12:00');assert.equal(h.reset(),true);assert.equal(h.main(),before);
});

test('completed stops and the browsed stop have independent wheel markers',()=>{
 const run={status:'active',cursor:0,events:[{type:'complete',place:{id:'a'},at:'2026-11-28T02:00:00Z'}],records:[]};
 const h=fixture(null,{run}),drawing=()=>h.dial.querySelector('[data-jm-static]').innerHTML;
 assert.match(drawing(),/data-jm-status="done" data-jm-selected="false"/);
 assert.match(drawing(),/data-jm-status="other" data-jm-selected="true"/);
 h.click(...h.coordinates(540));
 assert.match(drawing(),/data-jm-status="done" data-jm-selected="true"/);
 assert.match(drawing(),/data-jm-status="other" data-jm-selected="false"/);
});

test('a completed stop with an unknown planned time still displays completion without invented duration',()=>{
 const stops=[{place:{id:'a',name:'待定站'},start:null,arrive:null,end:null,duration:60}];
 const run={status:'active',cursor:1,events:[{type:'complete',place:{id:'a'},at:'2026-11-28T02:00:00Z'}],records:[]};
 const h=fixture(stops,{run});
 assert.equal(h.root.querySelector('[data-jm-prog]').textContent,'1/1');
 h.key('Home');
 assert.match(h.dial.querySelector('[data-jm-static]').innerHTML,/data-jm-status="done"/);
 assert.match(h.main(),/已逛完/);assert.match(h.main(),/停留待定/);assert.doesNotMatch(h.main(),/实停/);
 assert.match(h.main(),/实际离开/);assert.match(h.main(),/10:00/);
 const button={dataset:{},hasAttribute:k=>k==='data-jm-days-btn'};
 h.root.onclick({target:{closest:()=>button,hasAttribute:()=>false}});
 assert.match(h.root.querySelector('[data-jm-daylist]').innerHTML,/1\/1 进行中/);
});

test('opening and closing replacement targets the panel even when a card shares its class',()=>{
 const h=fixture(null,{run:{status:'active',cursor:0,events:[],records:[]}});
 const click=k=>{const button={dataset:{},hasAttribute:attr=>attr===k};h.root.onclick({target:{closest:()=>button,hasAttribute:()=>false}});};
 const panel=h.root.querySelector('[data-jm-swap-panel]'),card=h.root.querySelector('.jm-swap');
 click('data-jm-swap');assert.equal(panel.classList.contains('on'),true);assert.equal(card.classList.contains('on'),false);
 click('data-jm-swap-close');assert.equal(panel.classList.contains('on'),false);
});

function press(h,attribute,dataset={}){
 const button={dataset,hasAttribute:key=>key===attribute};
 return h.root.onclick({target:{closest:()=>button,hasAttribute:()=>false}});
}

test('system back closes the day picker before leaving the journey',()=>{
 const exits=[];
 const h=fixture(null,{callbacks:{onExit:where=>exits.push(where)}});
 press(h,'data-jm-days-btn');
 h.root.events['app:journey-back']();
 assert.equal(h.root.querySelector('.jm-sheet').classList.contains('on'),false);
 assert.equal(h.mode.isOpen(),true);
 h.root.events['app:journey-back']();
 assert.equal(h.mode.isOpen(),false);
 assert.deepEqual(exits,['back']);
});

test('day list distinguishes a finished trip, a trip starting today, and an active station',()=>{
 for(const [date,run,status] of [
  ['2026-11-27',{status:'ended',cursor:3,records:[],events:[{type:'complete',at:'2026-11-27T04:00:00Z',place:{id:'a'}}]},'1/3 已结束'],
  ['2026-11-28',null,'3 站 未开始'],
  ['2026-11-27',{status:'active',cursor:0,records:[],events:[]},'0/3 进行中']
 ]){
  const h=fixture(null,{date,run});press(h,'data-jm-days-btn');
  assert.ok(h.root.querySelector('[data-jm-daylist]').innerHTML.includes(status));
 }
});

test('first-stop replacement uses the planning operation before departure and live swap while active',async()=>{
 for(const run of [null,{status:'active',cursor:0,events:[],records:[]}]){
  const calls=[];
  const h=fixture(null,{run,callbacks:{
   onSwapTo:async(index,p)=>calls.push(['planned',index,p.id]),
   onAct:async(type,{index,place})=>calls.push([type,index,place.id]),
  }});
  h.plan.backups={a:[{place:{id:'b2',name:'书店'}}]};
  await press(h,'data-jm-swap');
  assert.equal(h.root.querySelector('[data-jm-swap-panel]').classList.contains('on'),true);
  await press(h,null,{jmSwapPick:'0'});
  assert.deepEqual(calls,[[run?'swap':'planned',0,'b2']]);
 }
});

test('late nearby results never update a closed or reopened replacement picker',async()=>{
 let finish;
 const h=fixture(null,{callbacks:{api:url=>url.includes('/backups')?new Promise(resolve=>{finish=resolve;}):Promise.resolve({entries:{}})}});
 await press(h,'data-jm-swap');
 const pending=press(h,'data-jm-swap-search');
 press(h,'data-jm-swap-close');await press(h,'data-jm-swap');
 finish({items:[{id:'stale',name:'过期结果'}]});await pending;
 const panel=h.root.querySelector('[data-jm-swap-panel]');
 assert.doesNotMatch(panel.querySelector('[data-jm-swap-list]').innerHTML,/过期结果/);
 const closing=press(h,'data-jm-swap-search');h.mode.close();finish({items:[]});await closing;
});

test('arrival watcher follows live status and only runs when the selected day contains a film location',()=>{
 let run=null,watches=0;const stops=[];
 const geolocation={watchPosition:()=>++watches,clearWatch:id=>stops.push(id)};
 const h=fixture(null,{geolocation,callbacks:{getRun:()=>run}});
 run={status:'active',cursor:0,events:[],records:[]};h.mode.set(h.plan,h.ws);
 assert.equal(watches,0);
 Object.assign(h.plan.stops[0].place,{film:{id:'film'},location:[113,23]});h.mode.set(h.plan,h.ws);
 assert.equal(watches,1);h.mode.set(h.plan,h.ws);assert.equal(watches,1);
 run={...run,status:'ended'};h.mode.set(h.plan,h.ws);assert.deepEqual(stops,[1]);
 h.mode.close();assert.deepEqual(stops,[1]);
});

test('resuming a multiday run follows its active stop while explicit dates retain priority',()=>{
 const run={status:'active',cursor:1,records:[],events:[]};
 const h=fixture(null,{run});
 const [earlier,active]=h.plan.stops;
 const dates=['2026-11-28','2026-11-29'];
 const stops=[{...earlier,date:dates[0]},{...active,date:dates[1]}];
 const plan={...h.plan,stops},ws={days:stops.map(s=>({date:s.date,items:[s.place]}))};
 const shown=()=>h.root.querySelector('[data-jm-d1]').textContent;
 h.mode.open(plan,ws);assert.equal(shown(),'11月29日');assert.match(h.main(),/展馆/);assert.match(h.main(),/待出发/);
 assert.doesNotMatch(h.main(),/data-jm-(finish|done|arrive|skip|adjust|swap)\b/);
 assert.match(h.main(),/data-jm-memo/);assert.match(h.main(),/data-jm-cost/);
 h.mode.open(plan,ws,dates[0]);assert.equal(shown(),'11月28日');assert.match(h.main(),/湖/);assert.doesNotMatch(h.main(),/data-jm-finish/);
 h.mode.open({...plan,stops:[stops[0],active]},ws);assert.equal(shown(),'11月29日');
 run.status='ended';h.mode.open(plan,ws);assert.equal(shown(),'11月28日');
});

test('repeated drag samples within a minute do not rebuild the dial',()=>{
 const h=fixture(),art=h.dial.querySelector('[data-jm-static]');let paints=0,value=art.innerHTML;
 Object.defineProperty(art,'innerHTML',{get:()=>value,set:html=>{value=html;paints++;}});
 h.dialEvent('pointerdown',0);h.dialEvent('pointermove',-12);
 const first=paints,minute=h.time();
 for(let n=0;n<40;n++)h.dialEvent('pointermove',-12);
 assert.ok(first>0);assert.equal(paints,first);assert.equal(h.time(),minute);
 h.dialEvent('pointercancel',-12);assert.equal(h.actions(),0);
});

test('arrival stays at this stop, touch repeats are ignored and a 44-minute stay uses only real times',async()=>{
 const run={status:'active',cursor:0,arrived:false,events:[],records:[]};
 let h;
 const calls=[];
 h=fixture(null,{run,callbacks:{onAct:async type=>{
   calls.push(type);
   const place=h.plan.stops[run.cursor].place;
   const arrival=type==='arrive';
   run.events.push({type,place,at:arrival?'2026-11-28T05:27:51Z':'2026-11-28T06:11:01Z'});
   run.arrived=arrival;
   if(!arrival)run.cursor++;
 }}});
 h.advance(87*60000);
 await press(h,'data-jm-arrive');
 assert.match(h.main(),/实际到达[^]*13:27/);assert.match(h.main(),/逛完，去下一站/);
 assert.doesNotMatch(h.main(),/data-jm-(arrive|skip|swap)\b|实际离开|实停/);
 assert.equal(h.root.querySelector('[data-jm-prog]').textContent,'0/3');
 h.advance(225);
 await press(h,'data-jm-done');
 assert.deepEqual(calls,['arrive']);
 h.mode.close();h.mode.open(h.plan,h.ws);
 assert.match(h.main(),/13:27/);assert.match(h.main(),/湖/);
 h.advance(44*60000-225);
 await press(h,'data-jm-done');
 h.advance(245);await press(h,'data-jm-arrive');
 assert.deepEqual(calls,['arrive','complete']);
 assert.match(h.main(),/展馆/);
 assert.equal(h.root.querySelector('[data-jm-prog]').textContent,'1/3');
 h.key('Home');
 assert.match(h.main(),/实际到达[^]*13:27[^]*实停 44 分钟[^]*实际离开[^]*14:11/);
});

test('an empty day after skipping its only stop retains that day’s receipts and never borrows another day’s cost',async()=>{
 const place={id:'skip',name:'已经订票的展馆'};
 const run={status:'active',cursor:0,events:[{type:'skip',date:'2026-11-28',place}],records:[]};
 const entries={skip:{actualCost:55.60,refund:10.01,media:[{kind:'image',id:'photo1'}]},tomorrow:{actualCost:10.00}};
 const h=fixture([],{run,callbacks:{api:async()=>({entries})}});
 h.plan.stops.push({date:'2026-11-29',place:{id:'tomorrow',name:'明天'}});h.mode.set(h.plan,h.ws);
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(h.main(),/0<\/b>到访[^]*1<\/b>照片[^]*45\.59/);
 assert.match(h.main(),/未到访/);assert.doesNotMatch(h.main(),/55\.59|这天没有安排/);
});

test('overnight stays show check-in, check-out and the actual date rather than a morning waiting estimate',()=>{
 const room={place:{id:'room',name:'民宿',category:'lodging',checkIn:'2026-11-28',checkOut:'2026-11-30'},
   arrive:540,start:1080,end:3420,duration:2340};
 const h=fixture([room]);
 assert.match(h.main(),/计划入住[^]*18:00[^]*住 2 晚[^]*11\/30 计划退房[^]*09:00/);
 assert.doesNotMatch(h.main(),/等 9 小时|data-jm-adjust|data-jm-swap/);
 assert.match(h.main(),/已入住/);assert.match(h.main(),/data-jm-memo/);assert.match(h.main(),/data-jm-cost/);
});

test('a locked ticket shows the departure and arrival times without offering to skip, swap or move it',()=>{
 const ride={place:{id:'train',name:'D1234',category:'journey',ticketId:'T1',ticketLocked:true},
   arrive:540,start:570,end:720,duration:150};
 const h=fixture([ride,{place:{id:'museum',name:'展览'},start:780,end:840}]);
 assert.match(h.main(),/计划出发[^]*09:30[^]*计划抵达[^]*12:00/);
 assert.doesNotMatch(h.main(),/data-jm-(skip|adjust|swap)\b|逛完/);
 assert.match(h.main(),/已出发/);
});

test('the diary receives this plan and day after the journey dialog has closed, bypassing home',async()=>{
 const calls=[];
 const h=fixture(null,{callbacks:{onDiary:(id,day)=>calls.push([id,day,h.mode.isOpen()]),onExit:()=>calls.push('home')}});
 h.key('End');assert.match(h.main(),/查看日记/);
 await press(h,'data-jm-diary');
 assert.deepEqual(calls,[['fixture','2026-11-28',false]]);
});

test('a missing coordinate gives no estimate or instructions; a manual duration is explicitly labelled',async()=>{
 const calls=[];
 const h=fixture(null,{callbacks:{api:async url=>{if(url.includes('/leg/'))calls.push(url);return {entries:{}};}}});
 const stop=h.plan.stops[1];
 stop.travel={transport:'transit',source:'unknown',minutes:0};
 const body=h.root.querySelector('[data-jm-leg-body]');
 await press(h,null,{jmLeg:'1'});
 await press(h,null,{jmLegMode:'walking'});
 assert.match(body.innerHTML,/暂时无法估时/);
 assert.doesNotMatch(body.innerHTML,/0 分钟|顺着地图/);
 assert.deepEqual(calls,[]);
 await press(h,'data-jm-leg-close');
 stop.travel={transport:'transit',source:'user',minutes:27};
 await press(h,null,{jmLeg:'1'});
 assert.match(body.innerHTML,/27 分钟[^]*手填时长/);
});

test('route alternatives keep only the newest request and immediately restore the saved route',async()=>{
 const replies=[];
 const h=fixture(null,{callbacks:{api:async url=>url.includes('/leg/')?new Promise((resolve,reject)=>replies.push({resolve,reject})): {entries:{}}}});
 h.plan.stops[0].place.location=[113.26,23.13];
 h.plan.stops[1].place.location=[113.28,23.15];
 h.plan.stops[1].travel={transport:'walking',minutes:8,source:'sample'};
 const button=(dataset,attr)=>{const b={dataset,hasAttribute:key=>key===attr};return h.root.onclick({target:{closest:()=>b,hasAttribute:()=>false}});};
 const open=()=>button({jmLeg:'1'}),pick=mode=>button({jmLegMode:mode});
 const body=h.root.querySelector('[data-jm-leg-body]');
 open();const first=pick('driving');assert.equal(replies.length,1);
 pick('walking');assert.equal(body.getAttribute('aria-busy'),'false');assert.match(body.innerHTML,/8 分钟/);
 button({},'data-jm-leg-close');open();const second=pick('driving');
 replies[1].resolve({minutes:17,source:'amap',fetchedAt:'2026-11-28T05:27:00Z',details:{summary:'当前路线'}});await second;
 replies[0].resolve({minutes:99,details:{summary:'失效路线'}});await first;await Promise.resolve();
 assert.match(body.innerHTML,/当前路线/);assert.match(body.innerHTML,/高德地图[^]*13:27 查询/);assert.doesNotMatch(body.innerHTML,/失效路线/);
 pick('taxi');replies[2].reject(Error('临时断线'));await new Promise(resolve=>setImmediate(resolve));
 assert.match(body.innerHTML,/data-jm-leg-retry/);
 const recovered=button({},'data-jm-leg-retry');replies[3].resolve({minutes:10,details:{summary:'已恢复'}});await recovered;
 assert.match(body.innerHTML,/已恢复/);assert.equal(body.getAttribute('aria-busy'),'false');
});

function delayedFixture(place={},travel={source:'user',minutes:15},start=730,options={}){
 const first={id:'a',category:'coffee',name:'茶室'};
 const stops=[
  {place:first,start:600,arrive:600,end:690,duration:90},
  {place:{id:'b',category:'walk',name:'公园',...place},start,arrive:start,end:start+45,duration:45,travel}
 ];
 const run={status:'active',cursor:0,arrived:true,events:[{type:'arrive',at:'2026-11-28T02:00:00Z',place:first}],records:[]};
 return fixture(stops,{run,...options});
}
test('旅途中只在延误实际挤占自由活动时提示，不改记录、不占用拨盘',()=>{
 const h=delayedFixture();
 assert.doesNotMatch(h.main(),/data-jm-pace/); // 已晚走三十分钟，但只挤占下一站五分钟。
 h.advance(6*60000);
 assert.match(h.main(),/比计划离开时间晚了 36 分钟。下一段散步可以走短些/);
 assert.match(h.main(),/data-jm-done/);
 h.key('PageDown');
 assert.doesNotMatch(h.main(),/data-jm-pace/);
 assert.equal(h.actions(),0);
});
test('必去、时长未知、示例路线、预览或结束后都不擅自建议压缩',()=>{
 for(const h of [
  delayedFixture({mustGo:true},undefined,720),delayedFixture({lock:'must'},undefined,720),
  delayedFixture({},null,720),delayedFixture({},{source:'sample',minutes:40},720),
  delayedFixture({},undefined,720,{date:'2026-11-29'}),
  delayedFixture({},undefined,720,{run:{status:'ended',events:[]}}),
  delayedFixture({},undefined,720,{run:null})
 ]){
  assert.doesNotMatch(h.main(),/data-jm-pace/);
  assert.equal(h.actions(),0);
 }
});
test('固定点和车票只提示核对路线，不建议压缩或移动',()=>{
 for(const place of [{fixedStart:'12:20'},{ticketLocked:true,ticketId:'t',category:'journey'},{lock:'all'}]){
  const h=delayedFixture(place,undefined,740);
  assert.match(h.main(),/还有 20 分钟，路上约需 15 分钟/);
  assert.doesNotMatch(h.main(),/可以走短些|可以少停/);
  assert.equal(h.actions(),0);
 }
 const unknown=delayedFixture({fixedStart:'12:20'},null,740);
 assert.match(unknown.main(),/路上要多久还没核实/);
});
