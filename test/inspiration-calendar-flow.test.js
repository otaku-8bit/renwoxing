import {uiIcon} from '../public/navigation.js';
import {tripDate,tripDates} from '../lib/trip.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8');
const action=source.slice(source.indexOf("  if (button.hasAttribute('data-insp-new-day')) {"),source.indexOf('  /* 还没有行程：',source.indexOf("  if (button.hasAttribute('data-insp-new-day')) {")));
function run({cards=[],matches=[],ready=true,date='2026-12-03',dates=null}={}){
 const sent=[],landed=[],saved=[],list={hidden:true,innerHTML:''},dialog={close(){sent.push('closed');}};
 const ctx=vm.createContext({button:{hasAttribute:x=>x==='data-insp-new-day',dataset:{}},event:{preventDefault(){}},
  dayCal:{state:()=>({dates:dates|| (date?[date]:[])}),refresh(){}},beijingToday:()=> '2026-11-29',dayCards:()=>cards,dayPlansReady:ready,dayPlansFailed:false,dayMatches:()=>matches,
  rememberDay:v=>saved.push(v),document:{querySelector:()=>dialog,getElementById:()=>list},toast:()=>{},
  landDays:(id,dates)=>landed.push({id,dates}),batchCity:()=>({city:'广州',spread:false}),dayPlace:v=>v,
  window:{dispatchEvent:e=>sent.push(e.detail)},CustomEvent:class{constructor(_,x){this.detail=x.detail;}},esc:String,md:String});
 vm.runInContext(`(function(){${action}})()`,ctx);
 return {sent,landed,saved,list};
}
test('empty selection remembers only the date, never creates or changes a plan',()=>{
 const h=run();assert.deepEqual(JSON.parse(JSON.stringify(h.saved)),[{dates:['2026-12-03']}]);assert.deepEqual(h.sent,['closed']);assert.deepEqual(h.landed,[]);
});
test('收藏仍在保存或撤回时，日历不读取未落定的待加入地点',()=>{
 const start=source.indexOf("if (button.hasAttribute('data-insp-day')) {");
 const code=source.slice(start,source.indexOf('if (button.dataset.inspDayOpen)',start));
 const local={},online={}; let opened=0;
 const ctx=vm.createContext({button:{hasAttribute:()=>true},event:{preventDefault(){}},deckLocal:local,deckOnline:online,toast(){},openDayPicker(){opened++;}});
 const tap=()=>vm.runInContext('(function(){'+code+'})()',ctx);
 local.flying=true;tap(); local.flying=false;
 online.flying=true;tap();online.flying=false;
 assert.equal(opened,0);
 tap();assert.equal(opened,1);
});
test('a single matching plan receives the selected places and date',()=>{
 const h=run({cards:[{name:'公园'}],matches:[{id:'one'}]});assert.deepEqual(JSON.parse(JSON.stringify(h.landed)),[{id:'one',dates:['2026-12-03']}]);
});
test('nonconsecutive dates go together to the same chosen plan',()=>{
 const h=run({cards:[{name:'公园'}],dates:['2026-12-05','2026-12-03'],matches:[{id:'one'}]});
 assert.deepEqual(JSON.parse(JSON.stringify(h.landed)),[{id:'one',dates:['2026-12-03','2026-12-05']}]);
});
test('new multi-day journey preserves selected dates without filling gaps',()=>{
 const h=run({cards:[{name:'公园'}],dates:['2026-12-03','2026-12-05']});
 assert.equal(h.sent[1].dateMode,'flexible');assert.deepEqual(JSON.parse(JSON.stringify(h.sent[1].selectedDates)),['2026-12-03','2026-12-05']);
});
test('only plans covering every selected date are offered',()=>{
 const start=source.indexOf('function dayMatches('),code=source.slice(start,source.indexOf('\nfunction paintCalSplit',start));
 const ctx=vm.createContext({state:{plans:[{id:'one',city:'广州',days:[{date:'2026-12-03'}]},{id:'both',city:'广州',days:[{date:'2026-12-03'},{date:'2026-12-05'}]}]},
  batchCity:()=>({city:'广州',spread:false}),openDays:x=>x,cityKey:x=>x});
 vm.runInContext(code+'\nthis.match=dayMatches;',ctx);
 assert.deepEqual(Array.from(ctx.match(['2026-12-03','2026-12-05'],[]),p=>p.id),['both']);
});
test('cross-city selections are clearly described before joining a matching plan',()=>{
 const start=source.indexOf('function paintCalSplit() {');
 const code=source.slice(start,source.indexOf('\n/* cards 可选',start));
 const line={dataset:{},textContent:''},go={},list={hidden:true,innerHTML:''};
 const cards=[{city:'广州'},{city:'杭州'}];
 const ctx=vm.createContext({document:{getElementById:id=>id==='insp-day-new-split'?line:list,querySelector:()=>go},
  dayCal:{state:()=>({dates:['2026-12-03']})},dayCards:()=>cards,dayPlansReady:true,
  dayMatches:()=>[{city:'上海',startTime:'09:00',places:[]}],batchCity:()=>({spread:true}),paintAnalysis(){}});
 vm.runInContext(code+'\npaintCalSplit();',ctx);
 assert.match(line.textContent,/不同城市/);assert.match(line.textContent,/上海/);assert.match(line.textContent,/广州、杭州/);assert.equal(go.disabled,false);assert.equal(go.textContent,'将 2 处加入 12 月 3 日');
});
test('the date entry shows a remembered upcoming day while selecting places',()=>{
 const start=source.indexOf('function paintDay() {');
 const code=source.slice(start,source.indexOf('\n/* 未出发',start));
 const label={textContent:''},button={classList:{toggle(){}},querySelector:()=>label,setAttribute(k,v){this[k]=v;}};
 let saved={dates:['2026-12-03']};
 const ctx=vm.createContext({$:()=>button,state:{liked:['a','b']},persistSelection(){},savedDay:()=>saved,beijingToday:()=> '2026-11-29',document:{querySelector:()=>null}});
 vm.runInContext(code+'\nthis.paint=paintDay;',ctx);ctx.paint();
 assert.equal(label.textContent,'12月3日 · 待加入 2 处');assert.match(button['aria-label'],/已选12月3日/);
 saved={dates:['2026-11-28']};ctx.paint();assert.equal(label.textContent,'为这天去 · 待加入 2 处');
});
test('本次选择展示可逐项移出的名字，AI 提议耗尽时不带入普通选择',()=>{
 const start=source.indexOf('function paintDayLead() {');
 const code=source.slice(start,source.indexOf('\nfunction paintDays(',start));
 const lead={hidden:true,innerHTML:''},state={planTitle:'慢慢逛',planBatch:[{name:'公园'},{name:'咖啡馆'}]};
 const ctx=vm.createContext({document:{getElementById:()=>lead},state,uiIcon,esc:String,
  dayCards:()=>state.planBatch??[{name:'沙面岛'}],batchCity:()=>({spread:false})});
 vm.runInContext(code+'\nthis.paint=paintDayLead;',ctx);ctx.paint();
 assert.equal(lead.hidden,false);assert.match(lead.innerHTML,/慢慢逛/);
 assert.match(lead.innerHTML,/data-insp-unpick="0".*公园/);assert.match(lead.innerHTML,/data-insp-unpick="1".*咖啡馆/);
 state.planBatch=[];ctx.paint();assert.equal(lead.hidden,true);assert.equal(lead.innerHTML,'');
 state.planBatch=null;ctx.paint();assert.equal(lead.hidden,false);assert.match(lead.innerHTML,/沙面岛/);assert.doesNotMatch(lead.innerHTML,/慢慢逛/);
});
test('multiple plans require explicit choice and failure to read plans never creates one',()=>{
 const cards=[{name:'公园'}],matches=[{id:'one',date:'2026-12-03',places:[]},{id:'two',date:'2026-12-03',places:[]}];
 const h=run({cards,matches});assert.deepEqual(h.landed,[]);assert.deepEqual(h.sent,[]);assert.match(h.list.innerHTML,/data-insp-calendar-plan="one"/);assert.match(h.list.innerHTML,/data-insp-calendar-plan="two"/);
 const unavailable=run({cards,ready:false});assert.deepEqual(unavailable.sent,[]);assert.deepEqual(unavailable.landed,[]);
});
test('no matching plan starts a one-day draft with the chosen places',()=>{
 const h=run({cards:[{name:'公园'}]});assert.equal(h.sent[1].date,'2026-12-03');assert.equal(h.sent[1].endDate,'2026-12-03');assert.equal(h.sent[1].cards[0].name,'公园');
});

test('a date that became past while the dialog was open does not create or update a plan',()=>{
 const h=run({cards:[{name:'公园'}],date:'2026-11-28'});
 assert.deepEqual(h.sent,[]);assert.deepEqual(h.landed,[]);assert.match(h.list.textContent,/已过去/);
});

test('date dialog blocks all user close paths while a batch is being added',()=>{
 const handlers={},closeHandlers={};let closes=0,prevented=0;
 const closeButton={addEventListener:(type,fn)=>{closeHandlers[type]=fn;}};
 const list={},cal={append(){}};
 const box={innerHTML:'',className:'',open:true,setAttribute(){},querySelector:s=>s==='[data-insp-day-close]'?closeButton:s==='#insp-day-cal'?cal:list,
  addEventListener:(type,fn)=>{(handlers[type]??=[]).push(fn);},close(){closes++;}};
 const body={append(){}};
 const ctx=vm.createContext({uiIcon,document:{querySelector:()=>null,createElement:()=>box,body},setAnalysis(){},state:{planBatch:null,planTitle:''}});
 const bodySrc=source.slice(source.indexOf('function dayDialog() {'),source.indexOf('\n/* 弹层里选中的日子',source.indexOf('function dayDialog() {')));
 vm.runInContext(bodySrc+'\nlet dayLanding=false;this.open=dayDialog;this.lock=value=>dayLanding=value;',ctx);
 ctx.open();ctx.lock(true);
 closeHandlers.click();handlers.click[0]({target:box});handlers.cancel[0]({preventDefault(){prevented++;}});
 assert.equal(closes,0);assert.equal(prevented,1);
 ctx.lock(false);closeHandlers.click();handlers.click[0]({target:box});
 assert.equal(closes,2);
});

test('fully duplicated or full-day batches retain the dialog and restore button states',async()=>{
 const start=source.indexOf('async function landDays(planId, picked) {');
 const bodySrc=source.slice(start,source.indexOf('\n/* 落地之后',start));
 for(const duplicated of [true,false]){
  let closes=0;const note={textContent:''},buttons=[{disabled:false},{disabled:true}];
  const box={querySelector:()=>note,querySelectorAll:()=>buttons,close(){closes++;}};
  const items=duplicated?[{id:'place'}]:Array.from({length:12},(_,i)=>({id:'other'+i}));
  const plan={version:1,workspace:{pool:[],days:[{date:'2026-12-03',items}]}};
  const ctx=vm.createContext({document:{querySelector:()=>box},dayCards:()=>[{id:'place'}],dayPlace:x=>x,
   fetchPlan:async()=>plan,splitAcross:()=>({groups:[],leftover:[]}),DAY_ROOM:12,Set,Map,Math});
  vm.runInContext('let dayLanding=false;'+bodySrc+'\nthis.land=landDays;',ctx);
  await ctx.land('one',['2026-12-03']);
  assert.equal(closes,0);assert.deepEqual(buttons.map(b=>b.disabled),[false,true]);
  assert.match(note.textContent,duplicated?/已在这趟行程中/:/没有剩余位置/);
 }
});

test('retrying itinerary lookup preserves the selected day and ignores an earlier session result',async()=>{
 const start=source.indexOf('async function loadDayPlans(box, version)');
 const code=source.slice(start,source.indexOf('const DAY_KEY',start));
 const note={textContent:''},selected=['2026-12-13'],requests=[],box={open:true,querySelector:()=>note};
 const state={plans:[]};
 const ctx=vm.createContext({state,fetch:()=>new Promise(resolve=>requests.push(resolve)),paintCalSplit(){},
  dayCal:{clear(){selected.length=0;},state:()=>({dates:selected})}});
 vm.runInContext('let dayPlansReady=false,dayPlansFailed=false,dayPickerVersion=1;'+code+'this.load=loadDayPlans;this.next=()=>++dayPickerVersion;this.flags=()=>[dayPlansReady,dayPlansFailed];',ctx);
 const failed=ctx.load(box,1);
 requests.shift()({ok:false,json:async()=>({error:'连接中断'})});await failed;
 assert.deepEqual(Array.from(ctx.flags()),[false,true]);assert.equal(note.textContent,'连接中断');
 const older=ctx.load(box,ctx.next()),latest=ctx.load(box,ctx.next());
 requests.pop()({ok:true,json:async()=>({items:[{id:'current'}]})});await latest;
 requests.shift()({ok:false,json:async()=>({error:'过期返回'})});await older;
 assert.deepEqual(Array.from(ctx.flags()),[true,false]);assert.equal(note.textContent,'');
 assert.equal(state.plans[0].id,'current');assert.deepEqual(selected,['2026-12-13']);
});

test('只有旧版站点的行程按真实出行日和入住日核对，保留空档与候选站',async()=>{
 const start=source.indexOf('async function fetchPlan(');
 const code=source.slice(start,source.indexOf('async function addBatch(',start));
 const request={date:'2026-12-20',endDate:'2026-12-22',dateMode:'flexible',selectedDates:['2026-12-20','2026-12-22']};
 const stops=[{place:{id:'one'},date:'2026-12-20'},{place:{id:'stay',category:'lodging',checkIn:'2026-12-22'}},
  {place:{id:'offset'},begin:'54:00'},{place:{id:'not-planned'},date:'2026-12-21'}];
 const calls=[];
 const ctx=vm.createContext({tripDate,tripDates,fetch:async url=>{calls.push(url);return {ok:true,json:async()=>({request,stops})};}});
 vm.runInContext(code+'\nthis.load=fetchPlan',ctx);
 const result=await ctx.load('old');
 assert.deepEqual(Array.from(result.workspace.days,day=>day.date),request.selectedDates);
 assert.deepEqual(Array.from(result.workspace.days[1].items,item=>item.id),['stay','offset']);
 assert.deepEqual(Array.from(result.workspace.pool,item=>item.id),['not-planned']);
 assert.deepEqual(calls,['/api/plans/old']);
});
