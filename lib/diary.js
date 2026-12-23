import {randomUUID} from '#runtime';
import {visitedStoryStops} from './story-facts.js';

/* 私人手账只读真实到访。没有调用模型，未出发、跳过、打算去的地点都不填进来。
   同一天可另写任意多篇。回顾与手写绑定同一 id 后，继续到访只更新足迹。 */
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const uuid=/^[a-f0-9-]{36}$/;
const stamp=/^\d{4}-\d{2}-\d{2}$/;
const linked=/^trip-[a-f0-9-]{36}-\d{4}-\d{2}-\d{2}$/;
const validId=id=>typeof id==='string'&&(uuid.test(id)||linked.test(id));
const dateInChina=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
const maxText=(t,limit)=>{
 if(typeof t!=='string'||t.length>limit)fail('文字过长，请缩短后重试');
 return t;
};
export function diaryFromRun(id,plan,run,photos={}){
 const byDate=new Map();
 const times=new Map();
 for(const e of run?.events||[]){
  if(!['arrive','complete'].includes(e.type)||!e.place?.id)continue;
  const ms=Date.parse(e.at);
  if(Number.isFinite(ms)&&!times.has(e.place.id))times.set(e.place.id,ms);
 }
 const planned=new Map((plan.stops||[]).map(s=>[s.place?.id,s.date]));
 for(const stop of visitedStoryStops(plan,run)){
  const place=stop.place,ms=times.get(place.id);
  const day=stop.date||planned.get(place.id)||(ms!=null?dateInChina(ms):'');
  if(!stamp.test(day)||!place.name)continue;
  let note=byDate.get(day);
  if(!note){
   const where=String(place.city||plan.request?.city||'').trim();
   note={id:'trip-'+id+'-'+day,at:Date.parse(day+'T12:00:00+08:00'),day,where,tripId:id,automatic:true,version:0,
    name:'',parts:[],sky:-1,mood:-1,why:[],font:'sans',size:17,trail:[]};
   byDate.set(day,note);
  }
  if(ms!=null&&dateInChina(ms)===day)note.at=ms;
  note.trail.push({name:String(place.name).replace(/^示例·/,''),arrive:stop.begin||'',leave:stop.leave||''});
  if(!note.cover&&photos[place.id])note.cover=photos[place.id];
 }
 return [...byDate.values()];
}

export function createDiaryStore(db){
 db.exec(`create table if not exists diary_notes(id text primary key, revision integer not null, body text not null, removed integer not null default 0);
  create table if not exists diary_drafts(slot text primary key, revision integer not null, body text not null);
  create table if not exists diary_media(id text primary key,mime text not null,created_at text not null);`);
 const noteRow=id=>db.prepare('select * from diary_notes where id=?').get(id);
 const draftRow=slot=>db.prepare('select * from diary_drafts where slot=?').get(slot);
 const media=id=>db.prepare('select id from diary_media where id=?').get(id);
 function trails(onlyId=null){
  const rows=db.prepare(`select p.id,p.body,r.body as run from date_runs r join plans p on p.id=r.plan_id
   where p.id not in (select id from deleted_plans)`+(onlyId?' and p.id=?':'')).all(...(onlyId?[onlyId]:[]));
  const result=new Map();
  for(const row of rows){
   const photos=Object.create(null);
   for(const image of db.prepare("select id,place_id from stop_media where plan_id=? and mime like 'image/%' order by sort_order,created_at,id").all(row.id))photos[image.place_id]??='/api/media/'+image.id;
   for(const item of diaryFromRun(row.id,JSON.parse(row.body),JSON.parse(row.run),photos))result.set(item.id,item);
  }
  return result;
 }
 function list(){
  const notes=trails();
  for(const row of db.prepare('select * from diary_notes').all()){
   if(row.removed){notes.delete(row.id);continue;}
   const {lastRequest,...note}=JSON.parse(row.body),facts=notes.get(row.id);
   notes.set(row.id,{...note,...(facts?{trail:facts.trail,cover:facts.cover,where:facts.where}:{}),version:row.revision});
  }
  const drafts=db.prepare('select * from diary_drafts').all().map(d=>({slot:d.slot,revision:d.revision,note:JSON.parse(d.body)}));
  return {items:[...notes.values()].sort((a,b)=>b.at-a.at),drafts};
 }
 function normalize(n,{draft=false}={}){
  if(!n||!Number.isSafeInteger(n.at)||n.at<0||n.at>8640000000000000||!Array.isArray(n.parts)||n.parts.length>1500)fail('日记格式有误，请重新打开');
  if(!Array.isArray(n.why)||n.why.length>40||![n.sky,n.mood].every(v=>Number.isInteger(v)&&v>=-1&&v<9))fail('请核对天气和心情');
  let imageCount=0;
  const parts=n.parts.map(p=>{
   if(!p||!['p','task','image'].includes(p.type))fail('未知的正文类型');
   const value=maxText(p.value,100000);
   if(p.type==='image'){
    const id=typeof p.src==='string'&&/^\/api\/media\/([a-f0-9-]{36})$/.exec(p.src)?.[1];
    if(!id||!media(id))fail('日记照片已失效，请重新选择');
    if(++imageCount>24)fail('一篇日记最多放 24 张照片');
    return {type:'image',src:p.src,value};
   }
   return {type:p.type,value,...(p.type==='task'?{done:p.done===true}:{})};
  });
  const note={id:n.id||null,at:n.at,name:maxText(n.name??'',160),parts,sky:n.sky,mood:n.mood,
   why:[...new Set(n.why.map(w=>maxText(w,50).trim()).filter(Boolean))],
   font:['sans','serif','hand'].includes(n.font)?n.font:'sans',size:[16,17,20].includes(n.size)?n.size:17};
  if(draft)return {...note,typed:maxText(n.typed??'',100),stage:[0,1,2].includes(n.stage)?n.stage:0,inEditor:n.inEditor===true,version:n.version||0};
  if(!note.name.trim()&&!parts.some(p=>p.type==='image'||p.value.trim())&&note.sky<0&&note.mood<0&&!note.why.length)fail('先写下一点内容吧');
  return note;
 }
 function verify(slot,revision){
  if(slot!=='new'&&!validId(slot))fail('日记编号不正确');
  const row=draftRow(slot);
  if((row?.revision||0)!==(revision||0))fail('草稿已在另一页更新，当前文字已保留，请先核对',409);
  return row;
 }
 function draft({slot,revision,note}){
  const old=verify(slot,revision);
  if(!note){db.prepare('delete from diary_drafts where slot=?').run(slot);return {revision:0};}
  const n=normalize(note,{draft:true});
  if((n.id||'new')!==slot)fail('草稿与日记不匹配');
  const body=JSON.stringify(n);
  if(old?.body===body)return {revision:old.revision};
  const next=(old?.revision||0)+1;
  db.prepare('insert into diary_drafts(slot,revision,body) values(?,?,?) on conflict(slot) do update set revision=excluded.revision,body=excluded.body').run(slot,next,body);
  return {revision:next};
 }
 function save({note,revision,requestId}){
  const n=normalize(note),slot=n.id||'new';
  const id=n.id||(uuid.test(requestId||'')?requestId:randomUUID());
  if(!validId(id))fail('日记编号不正确');
  const old=noteRow(id);
  if(old&&requestId&&JSON.parse(old.body).lastRequest===requestId&&!old.removed){
   const {lastRequest,...saved}=JSON.parse(old.body);
   return {...saved,version:old.revision};
  }
  verify(slot,revision);
  if(old?.removed||(old?.revision||0)!==(note.version||0))fail('这篇日记已在另一页更改，请先核对再保存',409);
  const linkedTrip=linked.test(id),prior=old&&JSON.parse(old.body);
  const source=linkedTrip?trails(id.slice(5,41)).get(id)||prior:null;
  if(n.id&&!old&&!source)fail('这篇记录已找不到，正文还在编辑页',409);
  const saved={...n,id,at:source?.at||prior?.at||n.at,...(source?{trail:source.trail,tripId:source.tripId,day:source.day,where:source.where}:{})};
  const version=(old?.revision||0)+1;
  db.exec('savepoint diary_commit');
  try{
   db.prepare('insert into diary_notes(id,revision,body) values(?,?,?) on conflict(id) do update set revision=excluded.revision,body=excluded.body')
    .run(id,version,JSON.stringify({...saved,lastRequest:uuid.test(requestId||'')?requestId:undefined}));
   db.prepare('delete from diary_drafts where slot=?').run(slot);
   db.exec('release diary_commit');
  }catch(error){db.exec('rollback to diary_commit');db.exec('release diary_commit');throw error;}
  return {...saved,version,...(source?.cover?{cover:source.cover}:{})};
 }
 function remove({id,version,restore=false}){
  if(!validId(id))fail('日记编号不正确');
  const old=noteRow(id);
  if(old?.revision!==version||!!old?.removed!==restore)fail('记录已变化，请重新打开日记',409);
  if(draftRow(id))fail('这篇还有未保存的修改，请先确认草稿');
  db.prepare('update diary_notes set removed=?,revision=revision+1 where id=?').run(restore?0:1,id);
  return {version:version+1};
 }
 return {list,draft,save,remove};
}

