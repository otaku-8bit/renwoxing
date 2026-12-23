import {dayOffset,stayWithinTrip} from './trip.js';
import {scheduleMinute} from './anchors.js';

export const lockedTicket=p=>!!(p?.category==='journey'&&p.ticketId&&p.ticketLocked===true);
export const ticketSpan=p=>p.ticketDate+' '+p.fixedStart+'–'+(p.ticketDate===p.ticketArrivalDate?'':p.ticketArrivalDate+' ')+p.ticketEnd;
export function ticketConflict(p,why='不能调整时间或移除'){
 return Object.assign(new Error('「'+p.name+'」'+ticketSpan(p)+' 已按车票锁定，'+why+'。请先在交通详情手动解锁。'),{status:409,code:'TICKET_LOCKED'});
}
const fixedFields=['ticketId','ticketDate','ticketArrivalDate','ticketEnd','fixedStart','duration','departure','destination','journeyMode','name','category'];
function ticketItems(plan){
 const result=new Map();
 for(const d of plan?.workspace?.days||[])for(const p of d.items||[])if(lockedTicket(p))result.set(p.id,{p,date:d.date});
 for(const s of plan?.stops||[])if(lockedTicket(s.place)&&!result.has(s.place.id))result.set(s.place.id,{p:s.place,date:s.date});
 return result;
}
export function ticketDuration(p){
 const start=scheduleMinute(p.fixedStart,0),end=scheduleMinute(p.ticketEnd,0);
 const days=dayOffset(p.ticketDate,p.ticketArrivalDate);
 return start>=0&&start<1440&&end>=0&&end<1440&&days>=0&&days<=1?days*1440+end-start:NaN;
}
// 左闭右开。前一站恰好结束时可以出发，刚到站的时刻也可以开始下一项。
// 计划跨天时，票面用当地日期，排程的 34:00 已经包含日期偏移。
export function assertTicketLocks(old,next,edit={}){
 const was=ticketItems(old),now=ticketItems(next);
 if(!was.size&&!now.size)return next;
 const unlock=edit.type==='workspace'&&edit.action==='unlockTicket'?edit.id:null;
 const stops=next?.stops||[];
 for(const [id,{p,date}] of was){
  const after=now.get(id),stop=stops.find(s=>s.place?.id===id);
  if(unlock===id){
   if(!stop||stop.place.ticketLocked!==false||fixedFields.some(k=>stop.place[k]!==p[k])||date!==stop.date)throw ticketConflict(p);
   continue;
  }
  if(!after||after.date!==date||!stop||fixedFields.some(k=>after.p[k]!==p[k]||stop.place[k]!==p[k]))throw ticketConflict(p);
  if(edit.action==='reorder'&&edit.date===date){
   const position=plan=>plan.workspace?.days?.find(d=>d.date===date)?.items?.findIndex(x=>x.id===id);
   if(position(old)!==position(next))throw ticketConflict(p,'不能拖动这张车票');
  }
  if(edit.id===id&&['assign','unassign','remove'].includes(edit.action))throw ticketConflict(p);
 }
 const req=next.request;
 for(const [id,{p,date}] of now){
  const s=stops.find(x=>x.place.id===id);
  const start=scheduleMinute(p.fixedStart,dayOffset(req.date,p.ticketDate)),duration=ticketDuration(p);
  const end=start+duration;
  if(!s||!lockedTicket(s.place)||date!==p.ticketDate||s.date!==p.ticketDate||
      duration!==p.duration||duration!==s.duration||!Number.isInteger(duration)||duration<1||
      !stayWithinTrip(req,p.ticketDate,p.ticketArrivalDate)||
      scheduleMinute(s.begin,0)!==start||scheduleMinute(s.leave,0)!==end)throw ticketConflict(p);
  for(const other of stops){
   if(other.place.id===id)continue;
   const offset=dayOffset(req.date,other.date||req.date);
   const begin=scheduleMinute(other.begin,offset),length=Number(other.duration);
   const requested=scheduleMinute(other.place.fixedStart,Number.isInteger(other.place.dayOffset)?other.place.dayOffset:offset);
   if([begin,requested].some(t=>Number.isFinite(t)&&t<end&&t+length>start))throw ticketConflict(p,'「'+other.place.name+'」会占用这段时间');
  }
 }
 return next;
}

