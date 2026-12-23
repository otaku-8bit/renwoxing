import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Exercise the actual isolated panel handlers with a simulated pointer and
// rendered height. No itinerary data, server or map is required.
function fixture(){
 const handlers={},windowEvents={},classes=new Set(),attributes={},style={height:'',setProperty(k,v){this[k]=v;}};
 let rendered=675;
 const sheet={style,classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),toggle(x,on){on?classes.add(x):classes.delete(x);}},getBoundingClientRect:()=>({height:rendered})};
 const label={textContent:''};
 let releases=0;const handle={addEventListener:(n,fn)=>handlers[n]=fn,setPointerCapture(){},releasePointerCapture(){releases++;},setAttribute:(k,v)=>attributes[k]=v,querySelector:s=>s==='.wb-handle-label'?label:null};
 const win={innerHeight:844,addEventListener:(n,fn)=>windowEvents[n]=fn,visualViewport:{height:844,addEventListener:(n,fn)=>windowEvents['viewport-'+n]=fn}};
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const start=source.indexOf(' let panelRatio=.8,suppressHandleClick=false;');
 const end=source.indexOf('\n function setPlan(',start);
 assert.ok(start>=0&&end>start);
 const ctx=vm.createContext({window:win,host:{clientHeight:800},sheet,map:{resize(){},credit(){}},performance,$:s=>s==='.wb-handle'?handle:s==='.wb-handle-label'?label:null,panelGesture:null});
 vm.runInContext(source.slice(start,end),ctx);
 const event=(y,t=0)=>({pointerId:1,button:0,isPrimary:true,clientY:y,timeStamp:t});
 return {handlers,windowEvents,sheet,style,classes,attributes,label,releases:()=>releases,setRendered:v=>rendered=v,event};
}

test('the single handle announces and toggles both panel states',()=>{
 const h=fixture();
 assert.equal(h.attributes['aria-expanded'],'true');assert.match(h.attributes['aria-label'],/收起/);assert.equal(h.label.textContent,'收起行程');
 h.handlers.click({detail:1});
 assert.equal(h.attributes['aria-expanded'],'false');assert.match(h.attributes['aria-label'],/展开/);assert.equal(h.label.textContent,'展开行程');assert.equal(h.style.height,'211px');
 h.handlers.click({detail:0});
 assert.equal(h.attributes['aria-expanded'],'true');assert.match(h.attributes['aria-label'],/收起/);assert.equal(h.label.textContent,'收起行程');assert.equal(h.style.height,'675.2px');
});

test('a drag settles once and does not trigger its following synthetic click',()=>{
 const h=fixture();h.handlers.pointerdown(h.event(100,100));h.handlers.pointermove(h.event(160,120));h.handlers.pointerup(h.event(160,130));
 assert.equal(h.attributes['aria-expanded'],'false');assert.equal(h.label.textContent,'展开行程');
 h.handlers.click({detail:1});assert.equal(h.attributes['aria-expanded'],'false');assert.equal(h.style.height,'211px');
 h.handlers.click({detail:0});assert.equal(h.attributes['aria-expanded'],'true');assert.equal(h.label.textContent,'收起行程');
});

test('viewport resize cancels an active gesture and ignores late pointer events',()=>{
 const h=fixture();h.setRendered(675);h.handlers.pointerdown(h.event(100,100));h.handlers.pointermove(h.event(180,120));
 h.windowEvents['viewport-resize']();assert.equal(h.releases(),1);assert.equal(h.attributes['aria-expanded'],'true');assert.equal(h.classes.has('is-resizing'),false);
 const fixed=h.style.height;h.handlers.pointermove(h.event(230,130));h.handlers.pointerup(h.event(230,140));assert.equal(h.style.height,fixed);
 // A canceled touch must not swallow a subsequent keyboard activation.
 h.handlers.click({detail:0});assert.equal(h.attributes['aria-expanded'],'false');
});

test('explicit keyboard action interrupts a drag and another primary pointer cannot replace it',()=>{
 const h=fixture();h.setRendered(675);h.handlers.pointerdown(h.event(100,100));h.handlers.pointermove(h.event(140,120));
 const before=h.style.height;h.handlers.pointerdown({...h.event(300,125),pointerId:2});h.handlers.pointermove({...h.event(340,130),pointerId:2});assert.equal(h.style.height,before);
 h.handlers.keydown({key:'ArrowDown',preventDefault(){}});assert.equal(h.releases(),1);assert.equal(h.attributes['aria-expanded'],'false');
 const fixed=h.style.height;h.handlers.pointermove(h.event(160,140));h.handlers.pointerup(h.event(160,150));assert.equal(h.style.height,fixed);
});

test('touching a settling panel takes over from its visible height without jumping',()=>{
 const h=fixture();h.setRendered(500);h.handlers.pointerdown(h.event(200,100));
 assert.equal(h.style.height,'500px');assert.ok(h.classes.has('is-resizing'));
 h.handlers.pointermove(h.event(220,120));assert.equal(h.style.height,'480px');
 h.handlers.pointerup(h.event(220,125));assert.equal(h.attributes['aria-expanded'],'true');
});

test('panel keeps the original swipe direction, cancellation and keyboard stops',()=>{
 const h=fixture();h.setRendered(675);h.handlers.pointerdown(h.event(100,100));h.handlers.pointermove(h.event(160,120));h.handlers.pointerup(h.event(160,130));
 assert.equal(h.attributes['aria-expanded'],'false');assert.equal(h.style.height,'211px');
 h.setRendered(211);h.handlers.pointerdown(h.event(160,200));h.handlers.pointermove(h.event(110,220));h.handlers.pointercancel(h.event(110,230));assert.equal(h.attributes['aria-expanded'],'false');
 h.handlers.keydown({key:'ArrowUp',preventDefault(){}});assert.equal(h.attributes['aria-expanded'],'true');assert.equal(h.style.height,'675.2px');
});

test('lost sorting pointer capture clears only the interrupted handle and does not save',()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const start=source.indexOf('const clearSortGesture=');const end=source.indexOf('\n // The sheet',start);assert.ok(start>=0&&end>start);
 const events={},removed=[],handle={},drag={handle,pointer:4};
 const node={classList:{remove:(...names)=>removed.push(...names)}};
 const ctx=vm.createContext({drag,sheet:{classList:{remove:name=>removed.push(name)}},content:{addEventListener:(name,fn)=>events[name]=fn,querySelectorAll:()=>[node]},$:()=>({querySelectorAll:()=>[node]})});
 vm.runInContext(source.slice(start,end),ctx);
 events.pointercancel({pointerId:8});assert.equal(ctx.drag,drag);assert.equal(removed.length,0);
 events.lostpointercapture({target:{},pointerId:4});assert.equal(ctx.drag,drag);assert.equal(removed.length,0);
 events.lostpointercapture({target:handle,pointerId:4});assert.equal(ctx.drag,null);assert.ok(removed.includes('is-sorting'));assert.ok(removed.includes('is-drop-day'));
 events.lostpointercapture({target:handle,pointerId:4});assert.equal(ctx.drag,null);
});

test('other pointers cannot move, replace or commit the active sorting gesture',async()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const downStart=source.indexOf(" content.addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-sort]')");
 const moveEnd=source.indexOf(' /* 卡片上的状态下拉',downStart);
 const upStart=source.indexOf("content.addEventListener('pointerup',async e=>");const upEnd=source.indexOf(' /* 排序被打断',upStart);
 assert.ok(downStart>=0&&moveEnd>downStart&&upStart>=0&&upEnd>upStart);
 const events={},drag={id:'a',handle:{},pointer:4,target:'b',day:''};
 const ctx=vm.createContext({drag,busy:false,getRun:()=>null,content:{addEventListener:(n,fn)=>events[n]=fn,querySelectorAll:()=>{throw Error('unexpected sort mutation');}},$:()=>{throw Error('unexpected tab access');}});
 vm.runInContext(source.slice(downStart,moveEnd)+'\n'+source.slice(upStart,upEnd),ctx);
 events.pointerdown({pointerId:8,target:{closest:()=>({dataset:{sort:'b'}})}});assert.equal(ctx.drag,drag);
 events.pointermove({pointerId:8});await events.pointerup({pointerId:8});assert.equal(ctx.drag,drag);
});

test('opening scheduling issues avoids smooth scrolling when reduced motion is set',()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const start=source.indexOf("content.addEventListener('toggle'");const end=source.indexOf("\n content.addEventListener('pointerdown'",start);assert.ok(start>=0&&end>start);
 let listener,behavior;const ctx=vm.createContext({issuesOpen:false,content:{addEventListener:(n,fn)=>listener=fn},window:{matchMedia:()=>({matches:true})}});
 vm.runInContext(source.slice(start,end),ctx);
 listener({target:{matches:()=>true,open:true,scrollIntoView:options=>behavior=options.behavior}});assert.equal(behavior,'auto');assert.equal(ctx.issuesOpen,true);
 ctx.window.matchMedia=()=>({matches:false});listener({target:{matches:()=>true,open:true,scrollIntoView:options=>behavior=options.behavior}});assert.equal(behavior,'smooth');
});

test('time picker uses immediate scrolling for keyboard and click when motion is reduced',()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const start=source.indexOf('  const reduceTimeMotion=');const end=source.indexOf('\n  const preview=',start);assert.ok(start>=0&&end>start);
 let reduced=true,options;const ctx=vm.createContext({window:{matchMedia:()=>({matches:reduced})},ITEM:()=>40});
 vm.runInContext(source.slice(start,end)+'\nthis.move=scrollToIndex;',ctx);
 const col={scrollTo:opts=>options=opts};ctx.move(col,3,'smooth');assert.equal(options.behavior,'auto');assert.equal(options.top,120);
 reduced=false;ctx.move(col,2,'smooth');assert.equal(options.behavior,'smooth');assert.equal(options.top,80);
});

test('expanded trip brings content into view immediately for reduced motion',()=>{
 const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const start=source.indexOf('function hpEnsureVisible(rec)');const end=source.indexOf('\n// ──',start);assert.ok(start>=0&&end>start);
 let reduced=true,options,delay;const ctx=vm.createContext({window:{innerHeight:800,matchMedia:()=>({matches:reduced}),scrollBy:o=>options=o},setTimeout:(fn,ms)=>{delay=ms;fn();}});
 vm.runInContext(source.slice(start,end)+'\nthis.ensure=hpEnsureVisible;',ctx);
 const card={getBoundingClientRect:()=>({bottom:900})};ctx.ensure(card);assert.equal(delay,0);assert.equal(options.behavior,'auto');
 reduced=false;ctx.ensure(card);assert.equal(delay,480);assert.equal(options.behavior,'smooth');
});

test('locating a newly added place reveals its day and row even after the sheet was collapsed',()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const start=source.indexOf('  focusPlace(id){'),end=source.indexOf('  setPlan,isBusy:',start);
 const id='手动"地点',row={dataset:{item:id},classList:{add(){},remove(){}},getBoundingClientRect:()=>({top:200})};
 const content={querySelectorAll:()=>[row],scrollTop:0,getBoundingClientRect:()=>({top:120})};
 let opened=0;
 const ctx=vm.createContext({ws:{days:[{date:'2026-12-08',items:[]},{date:'2026-12-09',items:[{id}]}]},content,selected:'2026-12-08',panelRatio:.25,
  snapPanel(r){opened++;ctx.panelRatio=r;},render(){assert.equal(ctx.panelRatio,.8);},setTimeout(){}});
 vm.runInContext('this.choose=({'+source.slice(start,end)+'}).focusPlace',ctx);
 ctx.choose('missing');assert.equal(opened,0);
 ctx.choose(id);assert.equal(opened,1);assert.equal(ctx.selected,'2026-12-09');assert.equal(content.scrollTop,64);
 ctx.choose(id);assert.equal(opened,1);
});

test('cancelling either workbench picker restores the opener and removes its listeners',()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const events=[],opener={isConnected:true,focus:({preventScroll})=>events.push(preventScroll?'focus':'scroll')};
 const timeSource=source.slice(source.indexOf('  const close=()=>{',source.indexOf('function openTimePicker(')),source.indexOf('  columns[0].focus',source.indexOf('function openTimePicker(')));
 const time=vm.createContext({resize:{disconnect:()=>events.push('disconnect')},frame:0,wrap:{remove:()=>events.push('remove')},opener});
 vm.runInContext(timeSource+'\nclose();',time);assert.deepEqual(events,['disconnect','remove','focus']);
 events.length=0;
 const daySource=source.slice(source.indexOf('  const close=(restore=',source.indexOf('function openAddDayPicker(')),source.indexOf("  document.addEventListener('mousedown'",source.indexOf('function openAddDayPicker(')));
 const day=vm.createContext({button:opener,pop:{remove:()=>events.push('remove')},document:{removeEventListener:name=>events.push(name)}});
 vm.runInContext(daySource+'\nclose();',day);assert.deepEqual(events,['remove','mousedown','keydown','focus']);
 events.length=0;vm.runInContext('close(false);',day);assert.ok(!events.includes('focus'));
});

test('queued edits to two days keep complete pairs in the order last entered, even on a slow save',async()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const timers=[],writes=[],pending=new Map(),fields={'[data-day-start]':{value:'09:00'},'[data-day-end]':{value:'23:00'}};
 const ctx=vm.createContext({
  selected:'2026-12-25',timeDrafts:pending,busy:true,getRun:()=>null,$:s=>fields[s],
  status(){},paintTime(){},shortDay:d=>d,setTimeout:fn=>timers.push(fn),
  save:async(action,{date,value})=>{writes.push([action,date,value.startTime,value.endTime]);return true;}
 });
 vm.runInContext(source.slice(source.indexOf(' function changeTime('),source.indexOf(' function checkTimes(')),ctx);
 ctx.changeTime();
 fields['[data-day-start]'].value='22:00';ctx.changeTime();
 ctx.selected='2026-12-26';fields['[data-day-start]'].value='09:00';fields['[data-day-end]'].value='19:00';ctx.changeTime();
 await timers.shift()();await timers.shift()();
 ctx.busy=false;
 // The next day's timer fires before the earlier day's retry.
 await timers.shift()();assert.deepEqual(writes,[]);
 await timers.shift()();await timers.shift()();
 assert.deepEqual(writes,[['day','2026-12-25','22:00','23:00'],['day','2026-12-26','09:00','19:00']]);
 assert.equal(pending.size,0);
});

test('opening a day respects explicit intent, session selection, pending edit and available dates in order',()=>{
 const source=fs.readFileSync(new URL('../public/workbench.js',import.meta.url),'utf8');
 const ctx=vm.createContext({
  plan:null,ws:null,selected:null,openingDate:null,panelGesture:null,panelRatio:.8,dialog:{open:false},
  searchVersion:0,peopleVersion:0,issuesOpen:false,timeDrafts:new Map(),journey:{isOpen:()=>false},
  snapPanel(){},render(){},initialWorkspace:p=>p.workspace,rememberedDay:()=>ctx.remembered,content:{scrollTop:70}
 });
 vm.runInContext(source.slice(source.indexOf(' function setPlan(p,date)'),source.indexOf(' // 记录保存完')),ctx);
 const dates=['2026-12-25','2026-12-26','2026-12-27'];
 const sample={id:1,workspace:{days:dates.map(date=>({date}))},focusDate:dates[1]};
 ctx.remembered=dates[2];ctx.setPlan(sample);assert.equal(ctx.selected,dates[2]);
 ctx.setPlan(sample,dates[0]);assert.equal(ctx.selected,dates[0]);
 ctx.setPlan(sample);assert.equal(ctx.selected,dates[0]);
 ctx.remembered='2026-12-08';ctx.setPlan({...sample,id:2});assert.equal(ctx.selected,dates[1]);
 ctx.setPlan({...sample,id:3,focusDate:'2026-12-04'});assert.equal(ctx.selected,dates[0]);
});
