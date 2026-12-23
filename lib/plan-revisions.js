/* 同一个 id 对应一张行程票。plans 是正在生效的路线（或从未确认的草稿），
   plan_edits 只存重新编排中的那一份。出发、通知、回顾永远读 plans。 */
const conflict=message=>Object.assign(new Error(message),{status:409});
export function hasDraftContent(plan){
 return Boolean(plan.stops?.length||plan.workspace?.pool?.length||plan.workspace?.days?.some(day=>day.items?.length||day.note?.trim()||day.companions?.length)
  ||plan.request?.notes?.trim()||plan.request?.companions?.length);
}
export function createPlanRevisions(db){
 const first=!db.prepare("select name from sqlite_master where type='table' and name='plan_edits'").get();

 const confirmed=id=>db.prepare('select body from plans where id=?').get(id);
 const pending=id=>db.prepare('select body,base_version as baseVersion,focus_date as focusDate from plan_edits where id=?').get(id);
 const row=id=>pending(id)||confirmed(id);
 const get=id=>{const data=row(id);return data?JSON.parse(data.body):null;};
 const atomic=fn=>{
  db.exec('savepoint edit_ticket');
  try{const result=fn();db.exec('release edit_ticket');return result;}
  catch(error){db.exec('rollback to edit_ticket');db.exec('release edit_ticket');throw error;}
 };
 const storeEdit=(id,baseVersion,body,focusDate)=>db.prepare('insert into plan_edits(id,base_version,body,focus_date) values(?,?,?,?) on conflict(id) do update set body=excluded.body,focus_date=coalesce(excluded.focus_date,plan_edits.focus_date)').run(id,baseVersion,body,focusDate||null);
 // 旧版把确认后的改动直接写回 plans。只恢复有明确确认记录的历史，不推断从未确认的草稿。
 if(first)atomic(()=>{
  // 建表与首次拆分一起提交。升级中途关闭时，重开能重新执行完整迁移。
  db.exec("create table if not exists plan_edits(id text primary key, base_version integer not null, body text not null, focus_date text)");
  for(const record of db.prepare('select p.id,p.body from plans p left join date_runs r on r.plan_id=p.id where r.plan_id is null').all()){
   const edit=JSON.parse(record.body);
   if(!edit.request?.isDraft)continue;
   const previous=db.prepare('select body from plan_history where id=? and version<? order by version desc').all(record.id,edit.version||1);
   for(const item of previous){
    const old=JSON.parse(item.body);
    if(old.request?.isDraft!==false||!old.stops?.length)continue;
    storeEdit(record.id,old.version||1,record.body);
    db.prepare('update plans set body=? where id=?').run(item.body,record.id);
    break;
   }
  }
 });
 function save(id,previous,next,{undoVersion,focusDate,live=false}={}){
  return atomic(()=>{
   const active=confirmed(id),draft=pending(id);
   if(!active||db.prepare('select id from deleted_plans where id=?').get(id))throw conflict('计划已移到已删除，请先恢复');
   const before=live?active:draft||active;
   if(before.body!==previous.body)throw conflict('路线已更新，请刷新后再修改');
   const official=JSON.parse(active.body),old=JSON.parse(before.body);
   if(!live&&draft&&draft.baseVersion!==(official.version||1))throw conflict('出发后行程有变化，修改仍保留，请先核对原行程');
   const body=JSON.stringify(next);
   if(!live){
    if(undoVersion!=null)db.prepare('delete from plan_history where id=? and version=?').run(id,undoVersion);
    else db.prepare('insert or replace into plan_history(id,version,body) values(?,?,?)').run(id,old.version||1,before.body);
   }
   if(!live&&next.request?.isDraft&&!official.request?.isDraft){
    storeEdit(id,official.version||1,body,focusDate);
   }else{
    db.prepare('update plans set body=? where id=?').run(body,id);
    if(draft&&!live)db.prepare('delete from plan_edits where id=?').run(id);
   }
   return next;
  });
 }
 // 部分确认只记一次撤销。先按原有规则发布，再把其余编辑挂到新确认版上。
 // 地图请求已在事务外完成，以下操作必须同步，任一步失败一起回滚。
 function confirmPartial(id,active,draft,next,remaining,check){
  return atomic(()=>{
   const current=pending(id);
   if(confirmed(id)?.body!==active.body||current?.body!==draft.body||
      current.baseVersion!==draft.baseVersion||current.focusDate!==draft.focusDate||
      next.request.isDraft||remaining&&(!remaining.request.isDraft||remaining.version<=next.version))
    throw conflict('行程已变化，原修改仍保留。请刷新后重新试算。');
   check();
   save(id,current,next);
   if(remaining)storeEdit(id,next.version,JSON.stringify(remaining),current.focusDate);
  });
 }
 // 已有实地记录时保留确认版。用户主动选择后，将尚未确认的路线移到一份新草稿中。
 function detach(id,newId){
  return atomic(()=>{
   const item=pending(id);
   if(!item)throw conflict('原修改已另存，请回到行程查看草稿');
   const source=JSON.parse(item.body);
   const draft={...source,version:1,request:{...source.request,isDraft:true}};
   delete draft.id;
   db.prepare('insert into plans(id,created_at,body) values(?,?,?)').run(newId,new Date().toISOString(),JSON.stringify(draft));
   db.prepare('delete from plan_edits where id=?').run(id);
   return draft;
  });
 }
 return {row,get,pending,confirmed,save,confirmPartial,detach};
}

