import test from 'node:test';import assert from 'node:assert/strict';
import {calendarState,chooseDate,changeDateMode,calendarRequest} from '../lib/calendar-model.js';
import {tripDates,tripDays,validateTripDates} from '../lib/trip.js';
import {createPlan,editPlan,schedule,validateRequest} from '../lib/planner.js';
import {prepareProposal} from '../lib/agent/tools.js';
import {samplePlaces} from '../lib/places.js';
const req={origin:samplePlaces[0],date:'2026-10-01',endDate:'2026-11-03',dateMode:'flexible',selectedDates:['2026-10-01','2026-10-03','2026-11-03'],startTime:'14:00',endTime:'21:30',city:'广州',transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:samplePlaces.slice(1,4),returnHome:false};
const provider={mode:'sample',route:async()=>({source:'sample',minutes:10,distanceKm:1,fare:0})};
const edit=(p,action,data={})=>editPlan(p,{type:'workspace',action,...data},provider);
// 只能安排今天及以后：floor = 北京时间的今天，由前端 clock.js 传进来
test('chooseDate refuses days before today when a floor is given, and stays permissive without one',()=>{
 const floor='2026-10-28';
 assert.throws(()=>chooseDate(calendarState({date:floor}),'2026-10-27',{floor}),/过去/);
 assert.deepEqual(chooseDate(calendarState({date:floor}),floor,{floor}).dates,[floor]);
 assert.deepEqual(chooseDate(calendarState({date:floor}),'2026-10-29',{floor}).dates,['2026-10-29']);
 // 灵活出行同样不许补选过去的日子
 const flexState={...calendarState({date:floor}),mode:'flexible'};
 assert.throws(()=>chooseDate(flexState,'2026-10-20',{floor}),/过去/);
 // 不传 floor：老计划里已经过去的日期还要能读出来、能原样保存
 assert.deepEqual(chooseDate(calendarState({date:'2026-10-01'}),'2026-10-01').dates,['2026-10-01']);
});
test('calendar range includes both endpoints, handles reverse clicks, single day and month/year boundaries',()=>{
 let s=calendarState({date:'2026-10-07'});s=chooseDate(s,'2026-10-01');s=chooseDate(s,'2026-10-03');assert.deepEqual(s.dates,['2026-10-01','2026-10-02','2026-10-03']);
 s=chooseDate(s,'2027-01-02');s=chooseDate(s,'2026-12-30');assert.deepEqual(s.dates,['2026-12-30','2026-12-31','2027-01-01','2027-01-02']);
 s=chooseDate(s,'2026-10-01');assert.throws(()=>chooseDate(s,'2026-10-08'),/最多 7 天/);assert.deepEqual(s.dates,['2026-10-01']);
 s=chooseDate(s,'2026-10-01');assert.equal(calendarRequest(s).endDate,'2026-10-01');
});
test('flexible selection toggles unique days, preserves order, caps count and does not silently fill a large gap',()=>{
 let s={mode:'flexible',dates:[],anchor:null};for(const d of ['2026-11-03','2026-10-01','2026-10-03'])s=chooseDate(s,d);
 assert.deepEqual(calendarRequest(s),{date:req.date,endDate:req.endDate,dateMode:'flexible',selectedDates:req.selectedDates});
 assert.throws(()=>changeDateMode(s,false),/相隔超过 7 天/);
 s=chooseDate(s,'2026-11-03');assert.deepEqual(changeDateMode(s,false).dates,['2026-10-01','2026-10-02','2026-10-03']);
 for(const d of ['2026-10-05','2026-10-07','2026-10-09','2026-10-11','2026-10-13'])s=chooseDate(s,d);
 assert.throws(()=>chooseDate(s,'2026-10-15'),/最多选择 7/);assert.throws(()=>calendarRequest({...s,dates:[]}),/至少/);
});
test('flexible request validates exact dates rather than calendar span',()=>{
 assert.equal(tripDays(req),34);assert.deepEqual(validateTripDates(req),req.selectedDates);validateRequest(req);
 for(const selectedDates of [[],['2026-10-03','2026-10-01','2026-11-03'],['2026-10-01','2026-10-01','2026-11-03'],['2026-10-01','2026-02-30','2026-11-03'],['2026-10-01']])assert.throws(()=>validateRequest({...req,selectedDates}));
 assert.throws(()=>validateRequest({...req,dateMode:'other'}));
});
test('workspace, route API and AI proposal use real nonconsecutive dates and reject unselected dates',async()=>{
 const calls=[],spy={...provider,route:async(a,b,m,date,time)=>{calls.push({date,time});return provider.route();}};
 let p=await createPlan(req,spy);assert.deepEqual(p.workspace.days.map(d=>d.date),req.selectedDates);
 const [a,b]=p.workspace.pool.map(x=>x.id);p=await editPlan(p,{type:'workspace',action:'assign',id:a,date:'2026-11-03'},spy);
 assert.equal(p.stops[0].date,'2026-11-03');assert.equal(p.stops[0].place.dayOffset,33);assert.equal(calls.at(-1).date,'2026-11-03');
 await assert.rejects(()=>edit(p,'assign',{id:b,date:'2026-10-02'}),/范围/);
 await assert.rejects(()=>schedule(req,[{...samplePlaces[1],dayOffset:1}],spy),/日期/);
 const proposal=await prepareProposal(p,{summary:'选中日期',days:[{date:'2026-10-03',items:[{placeId:b,duration:30}]}]}, {},[],spy);
 assert.deepEqual(proposal.plan.workspace.days.map(d=>d.date),req.selectedDates);assert.equal(proposal.plan.stops[0].date,'2026-10-03');assert.equal(proposal.plan.stops[1].date,'2026-11-03');
 await assert.rejects(()=>prepareProposal(p,{summary:'未选日期',days:[{date:'2026-10-02',items:[{placeId:b,duration:30}]}]}, {},[],spy),/范围/);
});
test('editing selection retains surviving notes/items, moves removed items to pending, and extends one flexible day only',async()=>{
 let p=await createPlan(req,provider);const [a,b]=p.workspace.pool.map(x=>x.id);
 p=await edit(p,'assign',{id:a,date:req.date});p=await edit(p,'assign',{id:b,date:'2026-10-03'});p=await edit(p,'day',{date:'2026-10-03',value:{note:'保留备注'}});
 p=await editPlan(p,{type:'configure',value:{date:'2026-10-03',selectedDates:['2026-10-03','2026-11-03']}},provider);
 assert.ok(p.workspace.pool.some(x=>x.id===a));assert.equal(p.workspace.days[0].items[0].id,b);assert.equal(p.workspace.days[0].note,'保留备注');
 p=await edit(p,'extendDates',{endDate:'2026-12-01'});assert.deepEqual(tripDates(p.request),['2026-10-03','2026-11-03','2026-12-01']);assert.equal(p.workspace.days.length,3);
 await assert.rejects(()=>edit(p,'add',{date:'2026-10-03',value:{name:'酒店',source:'manual',category:'lodging',checkIn:'2026-10-03',checkOut:'2026-11-03'}}),/住宿时间/);
});

test('API persists flexible dates, restricts day media to chosen dates, and undo restores the prior calendar',async t=>{
 const {default:fs}=await import('node:fs'),{default:os}=await import('node:os'),{default:path}=await import('node:path');
 const {once}=await import('node:events'),{Readable,Writable}=await import('node:stream');
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'calendar-api-'));process.env.DATE_AGENT_DATA_DIR=dataDir;process.env.AMAP_WEB_KEY='';
 const {createServer}=await import('../server.js');const server=createServer();t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
 async function call(method,url,body){const request=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);Object.assign(request,{method,url,headers:{host:'127.0.0.1:4173','content-type':'application/json'}});const chunks=[],response=new Writable({write(c,e,cb){chunks.push(c);cb();}});response.writeHead=status=>{response.status=status;};server.emit('request',request,response);await once(response,'finish');return {status:response.status,data:JSON.parse(Buffer.concat(chunks).toString())};}
 const created=await call('POST','/api/plan',req);assert.equal(created.status,200);let p=created.data;const prefix='/api/plans/'+p.id;
 assert.deepEqual((await call('GET',prefix)).data.workspace.days.map(d=>d.date),req.selectedDates);
 assert.equal((await call('GET',prefix+'/days/2026-10-03/media')).status,200);assert.notEqual((await call('GET',prefix+'/days/2026-10-02/media')).status,200);
 const next=await call('POST',prefix+'/edit',{type:'workspace',action:'extendDates',endDate:'2026-12-01',version:p.version});assert.equal(next.status,200);assert.equal(next.data.workspace.days.length,4);
 const undone=await call('POST',prefix+'/undo',{version:next.data.version});assert.equal(undone.status,200);assert.deepEqual(undone.data.request.selectedDates,req.selectedDates);
});
