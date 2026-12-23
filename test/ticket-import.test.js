import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTicket,ticketWarnings} from '../lib/ticket-reader.js';
import {assertTicketLocks} from '../lib/ticket-guards.js';
import {importTickets} from '../lib/tickets.js';
import {createPlan,editPlan} from '../lib/planner.js';
import {samplePlaces} from '../lib/places.js';
import {createProvider} from '../lib/provider.js';
import {prepareProposal} from '../lib/agent/tools.js';

const date='2026-12-24',nextDay='2026-12-25',api=createProvider({key:''});
const first={journeyMode:'rail',name:'G1234',departure:'广州南站',destination:'深圳北站',fixedStart:'09:30',ticketEnd:'10:45',ticketDate:date,ticketArrivalDate:date,ticketPrice:85.5};
const second={...first,name:'D2168',departure:first.destination,destination:'厦门北站',fixedStart:'11:35',ticketEnd:'15:00',ticketPrice:''};
const empty=()=>createPlan({origin:samplePlaces[0],city:'广州',date,endDate:nextDay,startTime:'06:00',endTime:'23:30',budget:500,transport:'transit',selectionMethod:'explicit',selectedPlaces:[],workspaceMode:true,returnHome:false},api);
test('普通票面只提取班次、路线和时间，无法区分次日时不猜日期',()=>{
 const parsed=parseTicket('铁路电子客票\n广州南站 G1234 深圳北站\n2026年12月24日 09：30开 10:45到\n¥85.50\n乘车人 测试用户\n订单编号 000000000000000000');
 assert.equal(parseTicket('票价\n¥ 85.50').ticketPrice,'85.50');
 assert.deepEqual(parsed,{...first,ticketPrice:'85.50'});
 assert.equal(parseTicket('D123 12月24日 23:19 01:20',[date]).ticketArrivalDate,'');
 assert.equal(parseTicket('D123 12月24日 23:19 次日 01:20',[date]).ticketArrivalDate,nextDay);
 assert.equal(parseTicket('航班 CZ3798 广州白云机场 → 北京大兴机场').journeyMode,'flight');
 assert.equal(parseTicket('没有看清').journeyMode,'');
});
test('倒序多票按时间排，换乘提示不保证能赶上，不录入可选价格',async()=>{
 const plan=await empty();
 const {next,alerts}=await importTickets(plan,[second,first],api);
 assert.deepEqual(next.stops.map(s=>s.place.name),['G1234','D2168']);
 assert.equal(next.stops[1].place.ticketPrice,undefined);
 assert.equal(next.stops[0].place.ticketPrice,85.5);
 assert.equal(next.stops[1].place.ticketLocked,true);
 assert.match(alerts[0].message,/同站换乘.*50 分钟/);
 assert.match(ticketWarnings([first,{...second,departure:'深圳站'}])[0].message,/换站/);
 assert.equal(plan.stops.length,0);
 await assert.rejects(importTickets(next,[first],api),/重复/);
 await assert.rejects(importTickets(plan,[first,{...second,fixedStart:'10:00'}],api),/重叠/);
 await assert.rejects(importTickets(plan,[first,{...second,destination:''}],api),/目的地/);
 assert.equal(plan.stops.length,0);
});
test('跨夜车票保护实际占用时段，手动解锁前禁止移除、挪动或撤销绕过',async()=>{
 const old=await empty(),{next}=await importTickets(old,[{...first,fixedStart:'22:10',ticketEnd:'07:10',ticketArrivalDate:nextDay}],api);
 const p=next.stops[0].place;
 assert.equal(next.stops[0].leave,'31:10');
 assert.throws(()=>assertTicketLocks(next,old,{type:'undo'}),/手动解锁/);
 await assert.rejects(editPlan(next,{type:'workspace',action:'remove',id:p.id},api),/解锁/);
 await assert.rejects(editPlan(next,{type:'workspace',action:'add',date:nextDay,value:{id:'e',category:'activity',name:'早餐',source:'manual',duration:30,fixedStart:'06:45'}},api),/占用|解锁/);
 const released=await editPlan(next,{type:'workspace',action:'unlockTicket',id:p.id},api);
 assert.equal(released.stops[0].place.ticketLocked,false);
 assert.equal((await editPlan(released,{type:'workspace',action:'remove',id:p.id},api)).stops.length,0);
});
test('行程助手不得提前、解锁、挪走或在受保护时段插入其他站，非冲突站允许',async()=>{
 const {next}=await importTickets(await empty(),[first],api);
 const p=next.stops[0].place,keep={placeId:p.id,duration:p.duration};
 const other={...samplePlaces[1],id:'near',category:'activity',name:'散步'};
 const change=items=>prepareProposal(next,{summary:'本地验证',days:[{date,items}]},{near:other},[],api);
 for(const items of [[],[{...keep,fixedStart:'09:00'}],[{...keep,lock:'none'}],[keep,{placeId:'near',fixedStart:'10:10',duration:20}]]){
  await assert.rejects(change(items),/手动解锁/);
 }
 const ok=await change([keep,{placeId:'near',fixedStart:'15:00',duration:20}]);
 assert.equal(ok.plan.stops[0].begin,'09:30');
 assert.equal(ok.plan.stops[0].place.ticketLocked,true);
});

