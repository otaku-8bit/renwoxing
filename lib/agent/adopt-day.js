import {buildWorkspacePlan,workspaceFromPlan} from '../workspace.js';
import {assertTicketLocks,lockedTicket} from '../ticket-guards.js';
import {lockLevel,scheduleMinute} from '../anchors.js';
import {transitPreference} from '../route-preference.js';
import {dayOffset} from '../trip.js';
import {canStartPlan} from '../run.js';

const fail=message=>{throw Object.assign(new Error(message),{status:409});};
const stale=()=>fail('行程已变化，原修改仍保留。请刷新后重新试算。');
const linked=()=>fail('这一天与其他日期的地点或交通相互影响，不能单独采用。请先核对跨日安排。');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// 其他日期的时刻在重排时由各自的 workspace 重新计算。整趟的设置不能在采用一天时顺带确认。
function sharedSettings({isDraft,dailyStartTimes,dailyEndTimes,dailyTransitPreferences,edgeTransports,manualLegs,...shared}){
 return shared;
}

function projectDay(plan,draftDay,locks,proposalPlan){
 const {date,items}=draftDay,workspace=workspaceFromPlan(plan);
 const target=workspace.days.find(d=>d.date===date);
 if(!target)linked();
 const keep=new Set(items.map(p=>p.id));
 if(workspace.days.some(d=>d!==target&&d.items.some(p=>keep.has(p.id))))linked();
 for(const [index,p] of target.items.entries()){
  if(lockedTicket(p))continue; // 票面交给 assertTicketLocks，保留明确的车次和解锁提示。
  const level=lockLevel(p),next=items.find(item=>item.id===p.id),after=lockLevel(next);
  if((locks.has(p.id)||level==='all')&&
     (!next||next!==items[index]||next.duration!==p.duration||next.fixedStart!==p.fixedStart||level==='all'&&after!=='all'))
   fail('这一天有锁定的站点发生变化，请先核对锁定安排。');
  if(level==='must'&&(!['all','must'].includes(after)||next.duration!==p.duration))
   fail('「'+p.name+'」是必去地点，请保留这站和停留时长。');
  if(level==='time'&&next&&(!['all','time'].includes(after)||!next.fixedStart||next.fixedStart>p.fixedStart))
   fail('「'+p.name+'」的守时时间有变化，请先核对。');
 }
 const removed=target.items.filter(p=>!keep.has(p.id));
 workspace.pool=[...workspace.pool.filter(p=>!keep.has(p.id)),...removed];
 target.items=structuredClone(items);
 target.note=draftDay.note||'';
 if(draftDay.startTime)target.startTime=draftDay.startTime;
 if(draftDay.endTime)target.endTime=draftDay.endTime;
 const request=structuredClone(plan.request);
 const preference=proposalPlan?.request.dailyTransitPreferences?.[date];
 if(preference===transitPreference(preference))
  request.dailyTransitPreferences={...request.dailyTransitPreferences,[date]:preference};
 // 只接收目的站位于选中日的交通段，不复制整份草稿的逐段偏好。
 const previous=ws=>ws.days.filter(d=>d.date<date).flatMap(d=>d.items).at(-1)?.id||request.origin.id;
 let from=previous(workspace);
 if(items.length&&proposalPlan&&previous(proposalPlan.workspace)!==from)linked();
 for(const item of items){
  const key=from+'|'+item.id;
  const mode=proposalPlan?.request.edgeTransports?.[key];
  if(mode)request.edgeTransports={...request.edgeTransports,[key]:mode};
  from=item.id;
 }
 return {workspace,request};
}

// 不同版本的上一站可能不同，即使两条路耗时恰好相同也不能当成同一段路。
function timings(plan,date,selected){
 const result=[];
 let from=plan.request.origin.id;
 for(const s of plan.stops){
  if((s.date===date)===selected)
   result.push([from,s.place.id,s.date,s.arrival,s.begin,s.leave,s.travel?.transport,s.travel?.minutes]);
  from=s.place.id;
 }
 return result;
}

// 凌晨抵达、次日退房，即使翌日尚未安排行程，也会占用另一日的时间。
function crossesMidnight(plan,date){
 const tomorrow=(dayOffset(plan.request.date,date)+1)*1440;
 return plan.stops.filter(s=>s.date===date&&scheduleMinute(s.leave,0)>=tomorrow)
  .map(s=>[s.place.id,s.begin,s.leave]);
}

export async function adoptPendingDay({revisions,id,old,draftDay,lockedIds=[],proposalPlan,provider,getRun,assertCurrent}){
 const active=revisions.confirmed(id),pending=revisions.pending(id);
 if(!active||!pending||getRun(id))stale();
 const official=JSON.parse(active.body),edit=JSON.parse(pending.body);
 if(official.request.isDraft||!edit.request.isDraft||pending.baseVersion!==(official.version||1)||
    !Number.isInteger(edit.version)||edit.version<=pending.baseVersion||
    !same({...edit,id},{...old,id}))stale();
 if(!same(sharedSettings(official.request),sharedSettings(edit.request)))
  fail('整趟行程的出行设置也有改动，请先核对设置后再单独采用。');

 const locks=new Set(lockedIds||[]),date=draftDay.date;
 const a=projectDay(official,draftDay,locks,proposalPlan),b=projectDay(edit,draftDay,locks,proposalPlan);
 // 同一轮核对的两份排程只查一次相同路线，避免重复扣查询额度。
 const routes=new Map();
 const lookup={mode:provider.mode,route(...args){
  const key=JSON.stringify(args);
  if(!routes.has(key))routes.set(key,provider.route(...args));
  return routes.get(key);
 }};
 async function rebuild(base,{workspace,request}){
  const next=await buildWorkspacePlan(base,workspace,lookup,request);
  assertTicketLocks(base,next,{type:'adopt'});
  if(!same(timings(base,date,false),timings(next,date,false))||
     !same(crossesMidnight(base,date),crossesMidnight(next,date)))linked();
  for(const stop of base.stops){
   if(stop.date!==date||lockedTicket(stop.place)||!(locks.has(stop.place.id)||lockLevel(stop.place)==='all'))continue;
   const after=next.stops.find(s=>s.place.id===stop.place.id);
   if(!after||after.begin>stop.begin)fail('这一天的锁定站点会推迟，请先核对。');
  }
  if(next.status==='infeasible')fail('方案仍有冲突，请先调整后再采用。');
  return next;
 }
 const next=await rebuild(official,a);
 next.request.isDraft=false;
 next.version=edit.version+1;
 if(!canStartPlan(next))fail('请至少安排一个地点再采用。');
 const replay=await rebuild(edit,b);
 if(!same(timings(next,date,true),timings(replay,date,true))||
    proposalPlan&&!same(timings(proposalPlan,date,true),timings(replay,date,true)))linked();
 replay.version=next.version+1;
 const keepEdit=!same(next.workspace,replay.workspace)||!same(next.backups,replay.backups)||
  !same(next.request,{...replay.request,isDraft:false});
 const focusDate=keepEdit?pending.focusDate:null;

 revisions.confirmPartial(id,active,pending,next,keepEdit?replay:null,()=>{
  if(getRun(id)||assertCurrent?.()===false)stale();
 });
 return {...(keepEdit?replay:next),id,hasPendingEdit:keepEdit,focusDate,runTouched:false};
}
