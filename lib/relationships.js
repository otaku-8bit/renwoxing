import {cityKey} from './stamps.js';

export function validateRelationship(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('档案请求无效');
 /* 「关于这段关系」原来分两个字段：长的那段 description，和一行 60 字的
    「相处补充」familiarity。界面上已经是同一个框，旧档案里那 60 字在这里并进去，
    往后只存一个字段。合并后超长按普通超长报错，不悄悄截断人的话。 */
 const short=String(input.familiarity??'').trim();
 if(short&&!String(input.description??'').includes(short))
  input={...input,description:[String(input.description??'').trim(),short].filter(Boolean).join('\n\n')};
 const clean={};
 for(const [key,max] of Object.entries({name:60,relation:40,likes:500,avoid:500,description:3000})){
  clean[key]=String(input[key]??'').trim();if(clean[key].length>max)throw new Error('档案文字超过长度限制');
 }
 if(!clean.name)throw new Error('请填写档案名称');
 if(!['person','group'].includes(input.kind))throw new Error('请选择档案类型');
 clean.kind=input.kind;
 clean.icon=['partner','friend','family','colleague','group','person'].includes(input.icon)?input.icon:'person';
 clean.count=input.kind==='person'||input.count==null||input.count===''?null:Number(input.count);
 if(clean.count!==null&&(!Number.isInteger(clean.count)||clean.count<1||clean.count>1000))throw new Error('请填写有效人数');
 clean.avatar=String(input.avatar||'');
 if(clean.avatar&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(clean.avatar)||clean.avatar.length>400000))throw new Error('头像图片无效或过大');
 clean.memories=validateMemories(input.memories);
 return clean;
}

export function validateMemories(value=[]){
 if(!Array.isArray(value)||value.length>50)throw Error('共同经历最多保存 50 条');
 const seen=new Set(),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 return value.map(m=>{
  if(!m||typeof m!=='object'||Array.isArray(m))throw Error('共同经历格式无效');
  const out={};for(const [key,max] of Object.entries({id:80,name:100,city:60,date:10,note:1000,placeId:120,address:300})){if(m[key]!=null&&typeof m[key]!=='string')throw Error('共同经历文字格式无效');out[key]=(m[key]||'').trim();if(out[key].length>max)throw Error('共同经历文字超过长度限制');}
  if(!out.id||!out.name||seen.has(out.id))throw Error('共同经历需要名称和不重复的编号');seen.add(out.id);
  if(out.date&&(!/^\d{4}-\d{2}-\d{2}$/.test(out.date)||!Number.isFinite(Date.parse(out.date+'T00:00:00Z'))||new Date(out.date+'T00:00:00Z').toISOString().slice(0,10)!==out.date||out.date>today))throw Error('共同经历日期应为有效的过去或今天日期');
  out.source='manual';out.reference=out.placeId&&m.reference==='amap'?'amap':'text';if(out.reference==='text'){out.placeId='';out.address='';}return out;
 });
}
export function visitContext(plan,place){
 const day=plan.workspace?.days?.find(d=>d.items.some(p=>p.id===place.id));
 return {date:day?.date||plan.stops?.find(s=>s.place.id===place.id)?.date||plan.request.date,companions:day?.companions??plan.request.companions??[]};
}
// Actual arrival/completion evidence only; notes, uploads and planned stops are not visit evidence.
export function relationshipFootprints(profile,journeys){
 const visits=(profile.memories||[]).map(m=>({...m,key:m.placeId?'poi:'+m.placeId:'text:'+m.city+':'+m.name,source:'manual',date:m.date||'',media:[],rating:null}));
 for(const {id,plan,run,entries={}} of journeys){
  if(run?.status!=='ended')continue;const seen=new Set();
  for(const event of run.events||[]){
   if(!['arrive','complete'].includes(event.type)||!event.place?.id||(run.events||[]).some(e=>e.type==='skip'&&e.place?.id===event.place.id))continue;
   const context=event.visit||visitContext(plan,event.place);
   if(!context.companions?.some(p=>p.id===profile.id))continue;
   const key=event.place.id+'|'+context.date;if(seen.has(key))continue;seen.add(key);
   const entry=entries[event.place.id]||{},place=event.place;
   visits.push({id:id+':'+key,key:'poi:'+place.id,placeId:place.id,name:place.name,city:place.city||plan.request.city,date:Number.isFinite(Date.parse(event.at))?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(event.at)):context.date,plannedDate:context.date,sample:place.source==='sample',source:'checkin',legacy:!event.visit,planId:id,note:entry.note||'',rating:entry.rating??null,media:entry.media||[],reference:place.source==='amap'?'amap':'text'});
  }
 }
 const groups=new Map();for(const v of visits){if(!groups.has(v.key))groups.set(v.key,{key:v.key,name:v.name,city:v.city,visits:[]});groups.get(v.key).visits.push(v);}
 const places=[...groups.values()];for(const p of places){p.visits.sort((a,b)=>b.date.localeCompare(a.date));p.lastDate=p.visits[0]?.date||'';p.count=p.visits.length;}
 places.sort((a,b)=>b.lastDate.localeCompare(a.lastDate));
 return {places,manualCount:visits.filter(v=>v.source==='manual').length,checkinCount:visits.filter(v=>v.source==='checkin').length};
}
/* 一趟行程去过的城市。旧计划没有 workspace，只有 request.city，
   所以三处都看：站点自带的 city 最准，其次是当天条目，最后退回计划城市。
   名字先归一：「广州」「广州市」「上海城区」在库里并存，不归一的话
   同一座城会在一行里出现两次、去的次数也会分成两半。 */
function planCities(plan){
 const names=new Set();
 for(const stop of plan.stops||[])if(stop?.place?.city)names.add(cityKey(stop.place.city));
 for(const day of plan.workspace?.days||[])for(const item of day.items||[])if(item?.city)names.add(cityKey(item.city));
 if(!names.size&&plan.request?.city)names.add(cityKey(plan.request.city));
 names.delete('');
 return [...names];
}
// 当天的空数组表示独自出发，null 表示沿用整趟。旧票没有名单时不猜“独自”。
// 仅返回筛选用的快照，不把头像、关系备注、偏好带到票据列表。
export function historyCompanions(plan){
 const defaults=plan.request?.companions;
 const days=plan.workspace?.days;
 const lists=days?.length?days.map(day=>day.companions??defaults):[defaults];
 const people=new Map();
 let known=true;
 for(const list of lists){
  if(!Array.isArray(list)){known=false;continue;}
  for(const person of list){
   if(typeof person?.id!=='string'||!person.id){known=false;continue;}
   const name=typeof person.name==='string'?person.name.trim().slice(0,80):'';
   people.set(person.id,{id:person.id,name:name||people.get(person.id)?.name||'未命名同行人'});
  }
 }
 return known||people.size?[...people.values()]:null;
}

// Aggregated companion view for the personal page: every number is derived from stored records only.
// 一行只留「一起去过多少回」和「哪几座城市」；「共同足迹」那种按人累加的条数
// 在两个人同行时会翻倍（一趟 3 处 × 2 人 = 6），已经删掉，别再捡回来。
export function companionDigest(profiles,journeys){
 const cities=new Set();const tripPlans=new Set();
 const items=profiles.map(profile=>{
  const footprints=relationshipFootprints(profile,journeys);
  let photos=[];
  for(const place of footprints.places){
   if(place.city)cities.add(place.city);
   for(const visit of place.visits)for(const media of visit.media||[])if(media.kind==='image')photos.push({id:media.id,date:visit.date||''});
  }
  const seen=new Set();photos.sort((a,b)=>b.date.localeCompare(a.date));photos=photos.filter(p=>!seen.has(p.id)&&seen.add(p.id)).slice(0,3).map(p=>p.id);
  // trips 是「一起出行 N 回」，含待出发（下个月那趟现在就露头）；
  // finished 只认走完的（status 为 ended），爱心值按它算 ——
  // 心是攒出来的，不是许愿来的。进行中的那趟也还没走完，先不亮。
  let trips=0,finished=0,last=null;const cityMap=new Map();
  for(const {id,plan,run} of journeys){
   if(!(plan?.request?.companions||[]).some(person=>person?.id===profile.id))continue;
   // 草稿是还没确认的行程，不算「一起出行」；待出发的算，但城市要等真走过才记 ——
   // 否则下个月去上海的计划，今天就会在「一起去过」里写上一座没去过的城。
   if(plan.request?.isDraft)continue;
   trips++;tripPlans.add(id);
   const status=run?.status==='active'?'active':run?.status==='ended'?'ended':'planned';
   if(status==='ended')finished++;
   const rank=status==='active'?3:status==='planned'?2:0;
   const date=plan.request.date||'',stop=plan.stops?.[0]?.place||null;
   if(!last||rank>last.rank||(rank===last.rank&&date>last.date))last={rank,status,date,name:stop?.name||plan.request.city||'',city:stop?.city||plan.request.city||'',planId:id};
   if(status!=='ended'&&status!=='active')continue;
   for(const name of planCities(plan)){
    const row=cityMap.get(name)||{name,count:0,lastDate:''};
    row.count++;
    if(date>row.lastDate)row.lastDate=date;
    cityMap.set(name,row);
   }
  }
  // 去得多的在前；一样多时，最近去过的在前。
  const cityList=[...cityMap.values()].sort((a,b)=>(b.count-a.count)||b.lastDate.localeCompare(a.lastDate));
  return {id:profile.id,name:profile.name,relation:profile.relation||'',icon:profile.icon||'person',kind:profile.kind,avatar:profile.avatar||'',trips,finished,
  /* 爱心值：走完一趟半颗，20 趟满 10 颗，满了就停（不封顶会一直在涨，
     最先满的恰好是最常一起出门的那几个人）。换算是界面口径，放在这里
     是为了详情页和档案卡片两处读同一个数，不会一处算半颗一处算一颗。 */
  hearts:Math.min(10,finished*0.5),cityList,places:footprints.places.length,cities:cityList.length,last:last?{name:last.name,city:last.city,date:last.date,status:last.status,planId:last.planId}:null,photos};
 });
 items.sort((a,b)=>(b.trips-a.trips)||(b.cities-a.cities));
 return {totals:{profiles:profiles.length,trips:tripPlans.size,cities:cities.size},items};
}
