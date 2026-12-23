// 只决定拍立得这一处入口。今天和正在走的计划沿用首页的唯一判定。
export const blankPostcard=()=>({action:'ask',note:'还没想好去哪？',go:'一起想想'});

export async function homePostcard({items,entry,running,next,today,tomorrow,api}){
 if(entry){
  const card={action:'journey',id:entry.id,note:running?'正在路上':'今天出发',go:running?'继续旅途':'查看旅途'};
  if(!running)return card;
  try{
   const {plan,run}=await api('/api/plans/'+entry.id+'/run');
   const stop=run?.status==='active'&&plan?.stops?.[run.cursor];
   if(stop?.place?.name){card.note=(run.arrived?'本站':'下一站')+' · '+stop.place.name.replace(/^示例·/,'');card.place=stop.place;}
   else if(run?.status==='active'&&run.cursor>=plan?.stops?.length)card.note='抵达终点';
  }catch{/* 路线未知，保留原旅途入口 */}
  return card;
 }
 if(next&&tomorrow){
  const card={action:'edit',id:next.id,note:next.city?'明天去'+next.city:'明天出发',go:'查看行程'};
  if(next.hasPendingEdit)return {...card,go:'接着安排'};
  try{
   const result=await api('/api/plans/'+next.id+'/packing');
   if(result.items?.some(item=>!item.packed)){
    card.action='packing';
    card.go='看准备清单';
   }
  }catch{/* 未读到清单时绝不提示有待办 */}
  return card;
 }
 const ended=new Set(items.filter(p=>p.status==='ended'&&(p.selectedDates?.includes(today)||p.date===today||p.endDate===today)).map(p=>p.id));
 if(ended.size)try{
  // 仅读自动足迹的索引与站数，不传给助手、不展示正文、照片或心情。
  const {items:records}=await api('/api/diary');
  const day=records.find(n=>n.day===today&&n.automatic&&n.version===0&&ended.has(n.tripId)&&n.trail?.length);
  if(day)return {action:'diary',id:day.tripId,date:today,note:'今天去了 '+day.trail.length+' 站',go:'留下一笔'};
 }catch{/* 日记读取失败不妨碍继续编辑 */}
 const draft=items.find(p=>!p.runTouched&&p.status!=='ended'&&p.status!=='active'&&
  (p.hasPendingEdit||(p.status==='draft'&&p.hasDraftContent)));
 if(draft)return {action:'edit',id:draft.id,note:(draft.city||'行程')+' · '+(!draft.hasPendingEdit&&draft.poolCount?draft.poolCount+' 处待安排':'草稿'),go:'接着安排'};
 if(next)return {action:'edit',id:next.id,note:next.city?'去'+next.city+'的那天':'下次出发',go:'查看行程'};
 return blankPostcard();
}

export function bindPostcard(button,actions){
 let revision=0,current=blankPostcard();
 const draw=card=>{
  current=card;
  button.dataset.action=card.action;
  button.querySelector('.journal-note').textContent=card.note;
  button.querySelector('.journal-go').textContent=card.go;
 };
 button.addEventListener('click',async event=>{
  event.stopPropagation();
  if(button.disabled)return;
  const card=current;
  button.disabled=true;
  try{await actions[card.action](card);}
  catch(error){actions.onError(error);}
  finally{button.disabled=false;}
 });
 return async context=>{
  const version=++revision;
  const card=await homePostcard(context);
  if(version!==revision)return;
  draw(card);
  actions.onCard?.(card,context,override=>{if(version===revision)draw(override||card)});
 };
}

// 只在出发前一天、当天和本次旅途中取目标站。绝不借另一站的照片代替。
export function printDay(card,ctx){
 if(card.action==='journey'&&!ctx.running)return ctx.today;
 if(ctx.tomorrow&&card.id===ctx.next?.id&&['edit','packing'].includes(card.action))return ctx.nextDate;
 return '';
}
export function firstPlace(stops,day){
 const dated=stops.some(s=>s.date);
 return stops.find(s=>(!dated||s.date===day)&&s.place?.name)?.place;
}
export function diaryPhotos(notes){
 const result=[];
 for(const n of notes){
  const date=n.day||new Date(n.at+8*3600000).toISOString().slice(0,10);
  for(const src of new Set([n.cover,...(n.parts||[]).filter(p=>p.type==='image').map(p=>p.src)])){
   if(/^\/api\/media\/[a-f0-9-]{36}$/.test(src||''))result.push({id:src,noteId:n.id,date,name:date});
  }
 }
 return result;
}
export function anniversary(photos,allowed,today){
 return photos.find(p=>p.date<today&&p.date.slice(4)===today.slice(4)&&allowed.some(a=>a.id===p.id&&a.noteId===p.noteId));
}
