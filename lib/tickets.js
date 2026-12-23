import {randomUUID} from '#runtime';
import {workspaceFromPlan,buildWorkspacePlan} from './workspace.js';
import {minutes} from './planner.js';
import {stayWithinTrip} from './trip.js';
import {scheduleMinute} from './anchors.js';
import {ticketDuration,assertTicketLocks} from './ticket-guards.js';
import {sortTickets,ticketWarnings} from './ticket-reader.js';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const clean=(value,label,max)=>{if(typeof value!=='string'||!value.trim()||value.length>max)fail('请补全'+label);return value.trim();};
export function approvedTicket(raw,req){
 if(!raw||!['rail','flight','bus','boat','other'].includes(raw.journeyMode))fail('请选择交通方式');
 const {journeyMode,ticketDate,ticketArrivalDate,fixedStart,ticketEnd}=raw;
 const name=clean(raw.name,'车次或班次',80),departure=clean(raw.departure,'出发地',100),destination=clean(raw.destination,'目的地',100);
 if(!stayWithinTrip(req,ticketDate,ticketArrivalDate))fail('「'+name+'」出发和抵达日需要在本趟连续选中的日期内');
 if(![fixedStart,ticketEnd].every(t=>typeof t==='string'&&Number.isFinite(minutes(t))))fail('请补全「'+name+'」的出发和到达时刻');
 const duration=ticketDuration(raw);
 if(!Number.isInteger(duration)||duration<1||duration>2879)fail('请核对「'+name+'」的起止日期和时刻，单段支持当天或次日到达');
 const ticketId=randomUUID();
 const item={id:'manual-'+ticketId,category:'journey',categoryConfirmed:true,source:'manual',name,departure,destination,
  journeyMode,ticketDate,ticketArrivalDate,fixedStart,ticketEnd,duration,ticketId,ticketLocked:true,mustGo:true,lock:'all',note:''};
 if(raw.ticketPrice!=null&&raw.ticketPrice!==''){
  if(!/^\d{1,6}(\.\d{1,2})?$/.test(String(raw.ticketPrice)))fail('请核对票价，最多保留两位小数');
  item.ticketPrice=Number(raw.ticketPrice);
 }
 return item;
}
const fingerprint=t=>[t.ticketDate,t.fixedStart,t.journeyMode,t.name.trim().toUpperCase()].join('/');
export async function importTickets(plan,rows,provider){
 if(!Array.isArray(rows)||!rows.length||rows.length>12)fail('每次可录入 1 至 12 张车票');
 const ws=workspaceFromPlan(plan),items=sortTickets(rows.map(row=>approvedTicket(row,plan.request)));
 const used=ws.days.flatMap(d=>d.items.filter(p=>p.category==='journey').map(p=>({...p,ticketDate:d.date})));
 const existing=new Set(used.filter(p=>p.fixedStart&&p.name).map(fingerprint));
 const times=new Map(plan.stops.map(s=>[s.place.id,scheduleMinute(s.begin,0)%1440]));
 for(const item of items){
  const key=fingerprint(item);
  if(existing.has(key))fail('「'+item.name+'」'+item.ticketDate+' '+item.fixedStart+' 已在行程或本次票据中，请移除重复车票',409);
  existing.add(key);
  const day=ws.days.find(d=>d.date===item.ticketDate);
  if(!day)fail('请先选择车票出发日');
  if(day.items.length>=12)fail(day.date+' 已排满 12 项，请先腾出位置');
  const start=minutes(item.fixedStart),index=day.items.findIndex(p=>(p.fixedStart?minutes(p.fixedStart):times.get(p.id))>=start);
  day.items.splice(index<0?day.items.length:index,0,item);
 }
 const alerts=ticketWarnings([...used.filter(t=>t.ticketEnd&&t.ticketArrivalDate),...items]);
 const error=alerts.find(a=>a.level==='error');if(error)fail(error.message,409);
 const next=await buildWorkspacePlan(plan,ws,provider,{...plan.request,isDraft:true});
 assertTicketLocks(plan,next,{type:'ticketImport'});
 return {next,date:items[0].ticketDate,alerts};
}

