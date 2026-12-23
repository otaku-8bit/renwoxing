import {retainBriefs} from './agent/outing-brief.js';
import {schedule,validateRequest,editedPlace,minutes,carryBackups,lodgingWindow} from './planner.js';
import {dayOffset,tripDate,tripDates} from './trip.js';
import {canStartPlan} from './run.js';
import {assertTicketLocks,lockedTicket,ticketConflict} from './ticket-guards.js';
import {placeMatchesRegion} from './region.js';
import {splitAcross,DAY_ROOM} from './day-split.js';

export const travelModes=['walking','bicycling','driving','transit','taxi'];
const fail=message=>{throw new Error(message);};
const dates=tripDates;
const cleanNote=value=>{if(typeof value!=='string'||value.length>2000)fail('文字需在 2000 字以内');return value;};
function people(value){
 if(!Array.isArray(value)||value.length>30||value.some(p=>!p||typeof p.id!=='string'||!p.id||typeof p.name!=='string'||p.name.length>80||!['person','group'].includes(p.kind))||new Set(value.map(p=>p.id)).size!==value.length)fail('请选择有效的同行人档案');
 return value.map(({id,name,kind})=>({id,name,kind}));
}
export function workspaceFromPlan(plan){
 if(plan.workspace){
  const ws=structuredClone(plan.workspace);
  // 「当天几点收工」是后加的字段：老行程没有就按整段设置的值补齐，行为与改版前一致。
  for(const d of ws.days)if(!Number.isFinite(minutes(d.endTime)))d.endTime=plan.request.endTime;
  return ws;
 }
 const ws={pool:[],days:dates(plan.request).map(date=>({date,items:[],note:'',companions:null,startTime:plan.request.startTime,endTime:plan.request.endTime}))};
 for(const stop of plan.stops||[]){
  const date=stop.place.category==='lodging'?stop.place.checkIn:stop.date||tripDate(plan.request.date,Math.floor(Number(String(stop.begin).split(':')[0])/24)||0);
  const day=ws.days.find(d=>d.date===date);
  (day?.items||ws.pool).push({...stop.place,duration:stop.duration});
 }
 return ws;
}
// 已执行的旧行程只补备注。保留当时的站点、候选池和每日时刻，即使旧排程存在冲突。
export function editFrozenDayNotes(plan,edit){
 const workspace=plan.workspace||workspaceFromPlan(plan);
 const notes=new Map(Object.entries(edit.noteUpdates||{}));
 notes.set(edit.date,edit.value.note);
 for(const [date,note] of notes){
  if(!workspace.days.some(day=>day.date===date))fail('请选择出行范围内的日期');
  cleanNote(note);
 }
 const days=workspace.days.map(day=>notes.has(day.date)?{...day,note:notes.get(day.date)}:day);
 return {...plan,workspace:{...workspace,days},version:(plan.version||1)+1};
}
function assertWorkspace(ws,req){
 if(!ws||!Array.isArray(ws.pool)||!Array.isArray(ws.days)||ws.days.length!==dates(req).length)fail('行程日期结构无效');
 if(ws.days.some((d,i)=>d.date!==dates(req)[i]||!Array.isArray(d.items)||d.items.length>12))fail('每日行程最多 12 项且日期需在出行范围内');
 const all=[...ws.pool,...ws.days.flatMap(d=>d.items)];
 if(all.length>60||all.some(p=>!p?.id)||new Set(all.map(p=>p.id)).size!==all.length)fail('地点不能重复，最多保存 60 项');
 for(const day of ws.days){if(day.items.some(p=>p.category==='lodging'&&p.checkIn!==day.date))fail('入住日期应与安排至的日期一致');cleanNote(day.note||'');if(day.companions!==null)people(day.companions);if(!Number.isFinite(minutes(day.startTime)))fail('每日开始时间无效');if(day.endTime!=null&&(!Number.isFinite(minutes(day.endTime))||minutes(day.endTime)<=minutes(day.startTime)))fail('当天结束时间需晚于出发时间');}
 for(const p of all){
  if(p.category==='lodging'){
   lodgingWindow(req,p);
  }else if(p.category==='journey'){
   if(!Number.isFinite(minutes(p.fixedStart)))fail('请填写出发时间');
   if(!Number.isInteger(p.duration)||p.duration<1||p.duration>2879)fail('交通时长需为 1～2879 分钟');
  }else if(!Number.isInteger(p.duration)||p.duration<1||p.duration>1440)fail('停留时间需为 1～1440 分钟');
 }
}
export async function buildWorkspacePlan(old,ws,provider,request=old.request){
 const req={...request,workspaceMode:true,dailyStartTimes:Object.fromEntries(ws.days.map(d=>[d.date,d.startTime])),dailyEndTimes:Object.fromEntries(ws.days.map(d=>[d.date,d.endTime||request.endTime]))};validateRequest(req);assertWorkspace(ws,req);
 const items=ws.days.flatMap((day,index)=>day.items.map(p=>({...p,dayOffset:dayOffset(req.date,day.date)})));
 const result=items.length?await schedule(req,items,provider):{plannerVersion:3,request:req,stops:[],returnLeg:null,issues:[],status:'needs-verification',mode:provider.mode,knownCost:0,budget:null};
 /* 备选是「这一站的另一处」，跟着站走：重排、挪日期、改停留都不该把它弄丢。
    已经不在行程里的站，它那份备选跟着清掉（见 lib/planner.js 的 carryBackups）。 */
 const backups=carryBackups(old.backups,[],items);
 return {...result,workspace:ws,...retainBriefs(old.outingBriefs,ws),...(backups?{backups}:{}),version:(old.version||0)+1};
}
export async function createWorkspace(req,places,provider){
 const days=dates(req).map(date=>({date,items:[],note:'',companions:null,startTime:req.startTime,endTime:req.endTime}));
 /* 从素材库「挑一天」定完日子过来的：这批地方已经明确要排进这几天，
   直接落在当天的顺序里，不再先堆进「待安排」让人一个个拖。
   seedDays 只有这一条入参带（见 public/app.js 的 createItinerary）；
   没带就还是老样子 —— 所有地方都放着，由人在编排页自己摆。 */
 const seed=(Array.isArray(req.seedDays)?req.seedDays:[]).filter(date=>days.some(day=>day.date===date));
 let pool=places;
 if(seed.length&&places.length){
  const {groups}=splitAcross(places,seed,{room:seed.map(()=>DAY_ROOM)});
  const landed=new Set();
  for(const group of groups){
   const items=group.cards.slice(0,DAY_ROOM);
   const day=days.find(item=>item.date===group.date);
   if(!day)continue;
   day.items.push(...items);
   items.forEach(place=>landed.add(place.id));
  }
  pool=places.filter(place=>!landed.has(place.id));
 }
 const ws={pool,days};
 return buildWorkspacePlan({request:{...req,isDraft:true}},ws,provider);
}
// 日期始终按日历排列。拖动一天时，起点和终点之间的每一天都会换日期。
function reorderDay(ws,req,source,target){
 if(source===target)fail('请选择另一个出行日');
 const from=ws.days.indexOf(source),to=ws.days.indexOf(target);
 const first=Math.min(from,to),last=Math.max(from,to);
 const slots=ws.days.slice(first,last+1).map(d=>d.date);
 const locked=ws.days.flatMap(d=>d.items).find(p=>lockedTicket(p)&&
  (slots.includes(p.ticketDate)||slots.includes(p.ticketArrivalDate)));
 if(locked)throw ticketConflict(locked,'不能移动出发日或抵达日');

 // 住宿或夜车可能从移动范围之前开始，退房日和抵达日也需要保护。
 for(const d of ws.days)for(const p of d.items){
  if(p.category==='lodging'&&p.checkIn<=slots.at(-1)&&p.checkOut>=slots[0])
   fail(`请先调整住宿「${p.name}」的入住和退房日期，再移动这一天`);
  const span=Math.floor((minutes(p.fixedStart)+p.duration)/1440);
  if(span>0&&d.date<=slots.at(-1)&&tripDate(d.date,span)>=slots[0])
   fail(`「${p.name}」是跨日安排，请先调整它的时间再移动这一天`);
 }

 ws.days.splice(from,1);
 ws.days.splice(to,0,source);
 const prefs=req.dailyTransitPreferences;
 if(prefs)req.dailyTransitPreferences={...prefs};
 slots.forEach((date,i)=>{
  const d=ws.days[first+i];
  if(prefs){
   if(Object.hasOwn(prefs,d.date))req.dailyTransitPreferences[date]=prefs[d.date];
   else delete req.dailyTransitPreferences[date];
  }
  d.date=date;
  for(const item of d.items)if(item.dayOffset!=null)item.dayOffset=dayOffset(req.date,date);
 });
}
export async function editWorkspace(old,edit,provider){
 const ws=workspaceFromPlan(old),req=structuredClone(old.request);
 const day=date=>ws.days.find(d=>d.date===date)||fail('请选择出行范围内的日期');
 const find=id=>{for(const list of [ws.pool,...ws.days.map(d=>d.items)]){const index=list.findIndex(p=>p.id===id);if(index>=0)return {list,index,item:list[index]};}fail('地点已不存在，请刷新后重试');};
 const move=(id,date,position)=>{
  const source=find(id),target=date?day(date).items:ws.pool;
  if(date&&source.item.category==='lodging'){
   const nights=dayOffset(source.item.checkIn,source.item.checkOut);source.item.checkIn=date;source.item.checkOut=tripDate(date,nights);
  }
  const length=target.length-(target===source.list?1:0),index=position==null?length:Number(position);
  if(!Number.isInteger(index)||index<0||index>length)fail('地点排序位置无效');
  source.list.splice(source.index,1);target.splice(index,0,source.item);
 };
 // 明确要移动或删除锁票时，先给出解锁入口，不先重算一趟通勤。
 if(['assign','unassign','remove','item'].includes(edit.action)){
  const {item}=find(edit.id);
  if(lockedTicket(item))throw ticketConflict(item);
 }
 if(edit.action==='removeDay'){
  const locked=ws.days.flatMap(d=>d.items).find(p=>lockedTicket(p)&&[p.ticketDate,p.ticketArrivalDate].includes(edit.date));
  if(locked)throw ticketConflict(locked,'不能移除出发日或抵达日');
 }
 if(edit.noteUpdates){for(const [date,note] of Object.entries(edit.noteUpdates))day(date).note=cleanNote(note);}
 if(edit.action==='renameTrip'){
  const title=typeof edit.value==='string'?edit.value.trim().replace(/\s+/g,' '):'';
  if(!title||title.length>32)fail('请填写 1 到 32 个字的行程名称');
  return {...old,request:{...req,title,isDraft:true},version:(old.version||0)+1};
 }
 if(edit.type==='configure'){
  Object.assign(req,edit.value);req.isDraft=true;validateRequest(req);
  const desired=dates(req),gone=ws.days.filter(d=>!desired.includes(d.date));ws.pool.push(...gone.flatMap(d=>d.items));
  ws.days=desired.map(date=>ws.days.find(d=>d.date===date)||{date,items:[],note:'',companions:null,startTime:req.startTime,endTime:req.endTime});
  // 出发时间是整段行程的每日上界：只有把出发时间「改晚」时，每天才跟着抬；
  // 改早、或者只改最晚结束，都不该把某一天更早的出发抹掉 —— 那可能是用户当场提前到了。
  const dayStartShifted=minutes(req.startTime)>minutes(old.request.startTime||'00:00');
  for(const d of ws.days)if(dayStartShifted&&minutes(d.startTime)<minutes(req.startTime))d.startTime=req.startTime;
  if(edit.value.selectedPlaces){
   const selected=edit.value.selectedPlaces,ids=new Set(selected.map(p=>p.id));
   if(ids.size!==selected.length)fail('地点不能重复');
   for(const list of [ws.pool,...ws.days.map(d=>d.items)])for(let i=list.length-1;i>=0;i--)if(!['lodging','journey'].includes(list[i].category)&&!ids.has(list[i].id))list.splice(i,1);
   const existing=new Set([...ws.pool,...ws.days.flatMap(d=>d.items)].map(p=>p.id));
   for(const p of selected)if(!existing.has(p.id)){ws.pool.push({...editedPlace(p,p.id),duration:Number(p.duration)||60});existing.add(p.id);}
  }
 }else if(edit.action==='extendDates'){
  const extra=dayOffset(req.endDate||req.date,edit.endDate);
  if(!Number.isInteger(extra)||extra<=0)fail('新增日期需晚于当前行程结束日期');
  req.endDate=edit.endDate;req.isDraft=true;
  if(req.dateMode==='flexible')req.selectedDates=[...req.selectedDates,edit.endDate];
  validateRequest(req);
  if(req.dateMode==='flexible')ws.days.push({date:edit.endDate,items:[],note:'',companions:null,startTime:req.startTime,endTime:req.endTime});
  else for(let i=0;i<extra;i++)ws.days.push({date:tripDate(old.request.endDate||old.request.date,i+1),items:[],note:'',companions:null,startTime:req.startTime,endTime:req.endTime});
 }else if(edit.action==='addDays'){
  // 自由加天：勾选哪几天就加哪几天（可跳着选）。全部连着现有行程 → 保持连续模式只扩边界；
  // 出现空档 → 自动转灵活出行。上限与住宿约束和其它入口一致。
  const add=[...new Set(Array.isArray(edit.dates)?edit.dates:[])].filter(d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(dayOffset(d,d))).sort();
  if(!add.length)fail('请先勾选要添加的日期');
  const have=new Set(ws.days.map(d=>d.date));
  const fresh=add.filter(d=>!have.has(d));
  if(!fresh.length)fail('勾选的日期都已在行程里');
  if(ws.days.length+fresh.length>7)fail(`最多 7 个出行日，当前已有 ${ws.days.length} 天`);
  for(const d of fresh){
   const spanning=ws.days.flatMap(x=>x.items).some(p=>p.category==='lodging'&&dayOffset(p.checkIn,d)>0&&dayOffset(d,p.checkOut)>0);
   if(spanning)fail(`${d.slice(5)} 在某段住宿的入住～退房之间，请先调整那家住宿`);
  }
  ws.days.push(...fresh.map(date=>({date,items:[],note:'',companions:null,startTime:req.startTime,endTime:req.endTime})));
  ws.days.sort((a,b)=>dayOffset(b.date,a.date));
  if(req.dateMode!=='flexible'&&ws.days.every((d,i)=>!i||dayOffset(ws.days[i-1].date,d.date)===1)){
   req.date=ws.days[0].date;req.endDate=ws.days.at(-1).date;
  }else{
   req.dateMode='flexible';req.selectedDates=ws.days.map(d=>d.date);
   req.date=ws.days[0].date;req.endDate=ws.days.at(-1).date;
  }
  req.isDraft=true;validateRequest(req);
 }else if(edit.action==='reorderDay'){
  reorderDay(ws,req,day(edit.date),day(edit.targetDate));
  req.isDraft=true;
 }else if(edit.action==='removeDay'){
  // 删除某一天：当天已安排的地点移回待安排（不丢数据）。日期簿记分三种情况 ——
  // 剩余日期仍连续 → 保持原 range 模式只收缩边界；出现空档 → 转成灵活出行；
  // 本来就是灵活出行 → 直接从 selectedDates 里去掉这一天。
  if(ws.days.length<=1)fail('行程至少要保留一天，不能删除');
  const target=day(edit.date);
  if(target.items.some(p=>p.category==='lodging'))fail('这一天有住宿安排，请先移除住宿后再删除这一天');
  const spanning=ws.days.flatMap(d=>d.items).some(p=>p.category==='lodging'&&dayOffset(p.checkIn,edit.date)>0&&dayOffset(edit.date,p.checkOut)>0);
  if(spanning)fail('有住宿的入住到退房覆盖了这一天，请先调整那家住宿的退房日期');
  ws.pool.push(...target.items);
  ws.days=ws.days.filter(d=>d!==target);
  if(req.dateMode!=='flexible'&&!ws.days.every((d,i)=>!i||dayOffset(ws.days[i-1].date,d.date)===1))req.dateMode='flexible';
  if(req.dateMode==='flexible')req.selectedDates=ws.days.map(d=>d.date);
  req.date=ws.days[0].date;req.endDate=ws.days.at(-1).date;
  req.isDraft=true;validateRequest(req);
 }else if(edit.type==='confirm'||edit.action==='confirm'){
  if(!ws.days.some(d=>d.items.length))fail('请至少安排一个地点再确认行程');
  req.isDraft=false;
 }else if(edit.action==='unlockTicket'){
  const {item}=find(edit.id);
  if(item.category!=='journey'||!item.ticketId||item.ticketLocked!==true)fail('找不到要解锁的车票，请刷新后重试');
  item.ticketLocked=false;delete item.lock;delete item.mustGo;
  req.isDraft=true;
 }else if(edit.action==='assign'){move(edit.id,edit.date,edit.position);req.isDraft=true;}
 else if(edit.action==='unassign'){move(edit.id,null);req.isDraft=true;}
 else if(edit.action==='remove'){const f=find(edit.id);f.list.splice(f.index,1);req.isDraft=true;}
 else if(edit.action==='reorder'){
  const d=day(edit.date),ids=edit.ids;
  if(!Array.isArray(ids)||ids.length!==d.items.length||new Set(ids).size!==ids.length||ids.some(id=>!d.items.some(p=>p.id===id)))fail('地点排序必须包含当天所有事项且不能重复');
  const locked=d.items.find((p,i)=>lockedTicket(p)&&ids[i]!==p.id);
  if(locked)throw ticketConflict(locked,'不能拖动这张车票');
  d.items=ids.map(id=>d.items.find(p=>p.id===id));req.isDraft=true;
 }else if(edit.action==='add'){
  const raw=edit.value;
  const item={...editedPlace(raw,raw?.id),duration:Number(raw?.duration??60)};
  if(item.id===req.origin.id)fail('这个地点就是出发地，不用再排进来');
  /* 同一处地点只能有一站：位置重复的排程会算出 0 米交通，时间轴也跟着无意义。
     但报错得说清它在哪儿 —— 「这个地点已经在行程中」等于让用户自己去翻。
     注意这里只按 id 判定：相距几十米的两处机位是两个 id，本来就该各成一站。 */
  const heldDay=ws.days.find(d=>d.items.some(p=>p.id===item.id));
  const held=(heldDay?.items||ws.pool).find(p=>p.id===item.id);
  if(held){
    const where=heldDay?`第 ${ws.days.indexOf(heldDay)+1} 天第 ${heldDay.items.indexOf(held)+1} 站`:'「待安排」里';
    fail(`「${held.name||item.name}」已经在${where}了，不用再加一次`);
  }
  const target=edit.date?day(edit.date).items:ws.pool;
  if(edit.beforeId!=null){
   const at=target.findIndex(p=>p.id===edit.beforeId);
   if(!edit.date||at<0)fail('目标站点已变化，请重新选择插入位置');
   target.splice(at,0,item);
  }else target.push(item);
  req.isDraft=true;
 }else if(edit.action==='addMany'){
  /* 从素材库一次放进好几处。逐条 add 会把整趟行程重排七遍，
     高德的路况也要重查七遍（一段路一次），而人只是连点了七张卡。
     已经在这趟里的跳过、不报错：同一张卡划两遍、或者包和散卡重了，都是正常的。 */
  const list=Array.isArray(edit.value)?edit.value:fail('请选择要加入的地点');
  if(!list.length||list.length>12)fail('一次最多放进 12 处地点');
  const target=edit.date?day(edit.date).items:ws.pool;
  const have=new Set([...ws.pool,...ws.days.flatMap(d=>d.items)].map(p=>p.id));
  for(const raw of list){
   if(!raw||typeof raw!=='object')fail('地点格式无效');
   const item={...editedPlace(raw,raw?.id),duration:Number(raw?.duration??60)};
   if(have.has(item.id)||item.id===req.origin.id)continue;
   if(target.length>=12)fail(`这一天的地点已经有 ${target.length} 项，先挪走几项再放`);
   target.push(item);have.add(item.id);
  }
  req.isDraft=true;
 }else if(edit.action==='item'){
  if(edit.date){const current=ws.days.find(d=>d.items.some(p=>p.id===edit.id));if(current?.date!==edit.date)move(edit.id,edit.date);}
  const f=find(edit.id),allowed=['name','address','duration','fixedStart','note','checkIn','checkOut','checkInTime','checkOutTime','journeyMode','departure','destination'];
  for(const [key,value] of Object.entries(edit.value||{}))if(allowed.includes(key))f.item[key]=value;
  if(f.item.fixedStart&&!Number.isFinite(minutes(f.item.fixedStart)))fail('计划开始时间格式无效');
  if(!String(f.item.name||'').trim()||String(f.item.name).length>80)fail('地点名称需在 1～80 字以内');
  cleanNote(f.item.note||'');req.isDraft=true;
 }else if(edit.action==='day'){
  const d=day(edit.date),v=edit.value||{};
  if(Object.hasOwn(v,'note'))d.note=cleanNote(v.note);
  if(Object.hasOwn(v,'companions'))d.companions=v.companions===null?null:people(v.companions);
  // 出发与收工时间现在只在日程里逐天设置，所以这一天说了算，不再拿出行设置的默认值卡下限。
  if(Object.hasOwn(v,'startTime')){req.isDraft=true;if(!Number.isFinite(minutes(v.startTime)))fail('每日开始时间无效');d.startTime=v.startTime;}
  if(Object.hasOwn(v,'endTime')){req.isDraft=true;if(!Number.isFinite(minutes(v.endTime)))fail('每日结束时间无效');d.endTime=v.endTime;}
 }else if(edit.action==='origin'){
  // 换出发地：省、市、区县三级 + 选填的具体地点（留空就用区县参考点）。解析方式与创建计划时保持一致。
  const v=edit.value||{},region=v.region||{},code=String(region.district?.adcode||'');
  if(v.place?.id){
   const actual=await provider.placeById(String(v.place.id));
   if(!actual||!placeMatchesRegion(actual,region))fail('所选地点不属于当前省、市、区，请重新选择');
   req.origin={...actual};
   // 明确指定了具体出发点，通常就是要用它算第一段与返程。
   req.startFromOrigin=true;
  }else{
   if(!placeMatchesRegion({adcode:code},region))fail('请选择有效的省、市、区');
   const items=await provider.districts(region.city.adcode);
   const district=items.find(item=>item.adcode===code),location=String(district?.center||'').split(',').map(Number);
   if(!district||location.length!==2||location.some(n=>!Number.isFinite(n)))fail('无法获取区县参考中心，请重新选择省、市、区');
   req.origin={id:'region-'+code,name:district.name+'区域参考点',location,adcode:code,category:'origin',source:provider.mode,approximate:true,address:district.name,citycode:district.citycode||region.city.citycode||region.city.adcode};
  }
  req.region={province:region.province,city:region.city,district:region.district};
  if(region.city?.name)req.city=region.city.name;
  req.isDraft=true;validateRequest(req);
 }else if(edit.action==='startFromOrigin'){
  // 是否拿「出发点」算第一段与返程通勤。关掉时当天直接从第一个地点开始。
  req.startFromOrigin=edit.value!==false;req.isDraft=true;validateRequest(req);
 }else if(edit.action==='transportPreference'){
  if(!travelModes.includes(edit.value))fail('请选择有效的交通偏好');
  req.transport=edit.value;req.isDraft=true;
 }else if(edit.action==='transport'){
  const d=day(edit.date),isReturn=edit.id==='$return';
  const index=d.items.findIndex(p=>p.id===edit.id);if(!isReturn&&index<0||isReturn&&(!req.returnHome||!old.stops.length))fail('请选择当天的地点');
  const before=isReturn?old.stops.at(-1).place:index?d.items[index-1]:[...old.stops].reverse().find(s=>s.date<d.date)?.place||req.origin;
  const key=`${before.id}|${isReturn?req.origin.id:edit.id}`;
  if(!travelModes.includes(edit.value))fail('请选择有效的通勤方式');
  req.edgeTransports={...req.edgeTransports,[key]:edit.value};
  req.manualLegs={...req.manualLegs};delete req.manualLegs[key];
  if(edit.minutes!=null&&edit.minutes!==''){const n=Number(edit.minutes);if(!Number.isInteger(n)||n<1||n>1440)fail('通勤时间需为 1～1440 分钟');req.manualLegs[key]=n;}
  req.isDraft=true;
 }else if(edit.type!=='workspaceInit')fail('不支持这项行程修改');
 if(edit.action==='day'&&!Object.hasOwn(edit.value||{},'startTime')&&!Object.hasOwn(edit.value||{},'endTime')){assertWorkspace(ws,req);return assertTicketLocks(old,{...old,workspace:ws,version:(old.version||1)+1},edit);}
 const result=await buildWorkspacePlan(old,ws,provider,req);
 if((edit.type==='confirm'||edit.action==='confirm')&&!canStartPlan(result)){
  fail(result.issues.find(text=>/无法|冲突|超过|晚于|待填写/.test(text))||'请先解决排程冲突再确认');
 }
 return assertTicketLocks(old,result,edit);
}
