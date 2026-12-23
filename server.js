import {retainBriefs} from './lib/agent/outing-brief.js';
/* 内置模块一律经 #runtime：Node 走 lib/runtime/node.js，装进手机时走 lib/runtime/web.js。
   server.js 与 lib/ 里不再有第二处直接 import node: 的地方。 */
import {http, fs, path, fileURLToPath, randomUUID, DatabaseSync, env, resolveDataDir} from '#runtime';
import {validatePacking} from './lib/overview.js';
import {localRequestAllowed,redactMapSecrets,mapProxyTarget} from './lib/local-security.js';
import {macTicketReader} from './lib/mac-ticket-ocr.js';
import {importTickets} from './lib/tickets.js';
import {assertTicketLocks} from './lib/ticket-guards.js';
import {createDiaryStore} from './lib/diary.js';
import {createPlanRevisions,hasDraftContent} from './lib/plan-revisions.js';
import {createAgentService} from './lib/agent/service.js';
import {tripDate,tripDays,tripDates} from './lib/trip.js';
import {validateRelationship,relationshipFootprints,visitContext,companionDigest,historyCompanions} from './lib/relationships.js';
import {buildStamps,cityKey} from './lib/stamps.js';
import {validateWish,decorateWishes,purgeTargets} from './lib/wishes.js';
import {createForecast} from './lib/forecast.js';
import {holidayBrief} from './lib/trip-brief.js';
import {createHolidaySource} from './lib/holidays.js';
import {validateCard,dedupeCards,groupInspirations,rowToCard} from './lib/inspiration.js';
import {staticFiles as files, contentTypes as types} from './lib/static-files.js';
import { placeMatchesRegion } from './lib/region.js';
import { createProvider, classicThemes, isFoodTheme, pickRandomClassic, orderClassics, CLASSIC_PAGES, foodThemes, givenPages, artOf, friendlyMessage } from './lib/provider.js';import {createMapQuota} from './lib/map-quota.js';
/* 一批只端一个类型词，不再「合批交错」（原 lib/batch-mix.js 已随之下线）。 */
import { clusterByDistrict } from './lib/poi-cluster.js';
import { themeFit } from './lib/theme-fit.js';
import { createPoiJudge, createVerdictStore } from './lib/poi-judge.js';
import { categoryOf } from './lib/category.js';
import { normalizeInterests, emptyInterests } from './lib/interests.js';
/* 线上灵感这一批「经典」能放多久。经典去处不是天气，一天之内不会变；
   而缓存是唯一挡住检索费的东西，放长比预热划算（见接口里那段说明）。 */
const CLASSIC_TTL=24*3600000;
import { createPlan, editPlan, schedule, recoverBackupPlacement } from './lib/planner.js';
import {editFrozenDayNotes} from './lib/workspace.js';
import {stopAnchor,isAnchor,swapImpact,stayBudget,lockLevel,lockLabel} from './lib/anchors.js';
import { canSwap, shortlistCombos, timeLocked } from './lib/backup-combo.js';
import { BACKUP_SLOTS, cleanBackup, putBackup, dropBackup } from './lib/backup-store.js';
import { FILM_CITIES, filmCityKey, filmInCity, filmForPlace, filmBrief, attachFilmToPlan } from './lib/film-locations.js';
import {similarTypes,isSimilar,familyLabel,looksLikeSameSpot} from './lib/similar.js';
import {haversine} from './lib/places.js';
import {isAmapPhoto,photoContentType} from './lib/photo-url.js';
import {hoursForDate} from './lib/hours.js';
import { assertCurrentStop, canStartPlan, reanchorDelay, resolveRecordPlace, runTouched } from './lib/run.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const envPath=path.join(root,'.env');
if(fs.existsSync(envPath))process.loadEnvFile(envPath);
const dataDir=resolveDataDir(root);
fs.mkdirSync(dataDir,{recursive:true,mode:0o700});
fs.chmodSync(dataDir,0o700);
const db=new DatabaseSync(path.join(dataDir,'app.sqlite'));
db.exec(`create table if not exists plans(id text primary key, created_at text not null, body text not null);
create table if not exists relationships(id text primary key, body text not null);
/* 「我的空间」那张头像：只有一张图，没有别的字段。单行，id 恒为 me。 */
create table if not exists profile(id text primary key, body text not null);
create table if not exists deleted_plans(id text primary key, deleted_at text not null);
create table if not exists plan_history(id text not null, version integer not null, body text not null, primary key(id,version));
create table if not exists date_runs(plan_id text primary key, body text not null);
create table if not exists usage(id integer primary key, created_at text not null, kind text not null, ok integer not null, elapsed integer not null);
create table if not exists stop_entries(plan_id text not null, place_id text not null, note text not null, updated_at text not null, primary key(plan_id,place_id));
create table if not exists day_media(id text primary key, plan_id text not null, day text not null, mime text not null, original_name text not null, size integer not null, created_at text not null);
create table if not exists packing_items(id text primary key, plan_id text not null, version integer not null, body text not null);
create table if not exists stop_media(id text primary key, plan_id text not null, place_id text not null, mime text not null, original_name text not null, size integer not null, created_at text not null, sort_order integer);
create table if not exists city_covers(city_key text primary key, media_id text not null, plan_id text not null, updated_at text not null);
create table if not exists wishes(id text primary key, name text not null, place_id text, city text, address text, location text, category text, source text, reason text, shelf text, created_at text not null, updated_at text not null);
create table if not exists inspiration_packs(id text primary key, name text not null, city text, note_url text, note_title text, created_at text not null);
create table if not exists inspirations(id text primary key, name text not null, blurb text, place_id text, city text, district text, address text, location text, category text, photo text, art text, tags text, pack_id text, order_index integer, note_platform text, note_id text, note_title text, note_url text, note_author text, created_at text not null, updated_at text not null);
create table if not exists online_inspiration(city_key text not null, theme text not null, page integer not null default 1, body text not null, created_at text not null, primary key(city_key, theme, page));`);
/* 老版本的缓存表只有 (城, 词)，没有页 —— 一个词翻到第 2 页会和第 1 页撞锁。
   里面只是 6 小时的高德回包，没有用户数据，重建比迁移便宜。 */
if(!db.prepare('pragma table_info(online_inspiration)').all().some(column=>column.name==='page')){
  db.exec('drop table online_inspiration');
  db.exec('create table online_inspiration(city_key text not null, theme text not null, page integer not null default 1, body text not null, created_at text not null, primary key(city_key, theme, page))');
}
if(!db.prepare('pragma table_info(inspirations)').all().some(column=>column.name==='photo_urls'))db.exec("alter table inspirations add column photo_urls text not null default '[]'");
if(!db.prepare('pragma table_info(stop_entries)').all().some(column=>column.name==='actual_cost'))db.exec('alter table stop_entries add column actual_cost real');
if(!db.prepare('pragma table_info(stop_entries)').all().some(column=>column.name==='refund'))db.exec('alter table stop_entries add column refund real');
if(!db.prepare('pragma table_info(stop_entries)').all().some(column=>column.name==='rating'))db.exec('alter table stop_entries add column rating real');
if(!db.prepare('pragma table_info(stop_media)').all().some(column=>column.name==='sort_order'))db.exec('alter table stop_media add column sort_order integer');
/* 「想去的地方」多一栏「从哪一边挑的」：老库里没有，补一列留空 ——
   空着的老记录不会被「删掉线上灵感挑的」误带走，这与它当时是从哪儿来的已经无从判断是一致的。 */
if(!db.prepare('pragma table_info(wishes)').all().some(column=>column.name==='shelf'))db.exec('alter table wishes add column shelf text');
/* 老库里的照片只有上传先后，没有「顺序」这一说。补列之后按原来的先后各编一次号，
   之后只认 sort_order —— 人挪过的顺序才不会在下次读出来时被时间冲掉。 */
for(const group of db.prepare('select distinct plan_id,place_id from stop_media where sort_order is null').all()){
  const rows=db.prepare('select id from stop_media where plan_id=? and place_id=? order by created_at,id').all(group.plan_id,group.place_id);
  const assign=db.prepare('update stop_media set sort_order=? where id=?');
  rows.forEach((row,index)=>assign.run(index,row.id));
}
/* 每站最多 9 张（九宫格）；每天那组仍是 8 个。 */
const mediaCap=table=>table==='day_media'?8:9;
const mapQuota=createMapQuota(db);
/* /api/map-check 的探测缓存：key → {at, result}。只活在进程内存里，
   重启就重探一次 —— 设置页本来就是「改完立刻想知道对不对」的场合。 */
const mapCheckCache=new Map();
/* 挑日子那一屏要的两样外部事实：这几天什么天气、撞没撞上节假日。
   天气走 Open-Meteo（不要 key、按坐标问、7 天），节假日走 holiday-cn（按年存一份）。
   两样都不占高德配额，也都允许失败 —— 拿不到就少说一句，不拦着人继续挑日子。 */
const forecast=createForecast();
const holidaySource=createHolidaySource({dataDir});
/* 一段路的坐标是给弹层里那张小地图画的，屏幕只有一百多像素高 ——
   高德一条公交线能回几千个点，原样发过去只是白耗流量。按步长抽稀，
   首末点一定留着（线要接得上起点和终点）。 */
function thinGeometry(lines){
 const keep=160;
 if(!Array.isArray(lines))return [];
 return lines.filter(line=>Array.isArray(line)&&line.length>1).map(line=>{
  if(line.length<=keep)return line;
  const step=(line.length-1)/(keep-1),out=[];
  for(let i=0;i<keep;i++)out.push(line[Math.round(i*step)]);
  out[0]=line[0];out[out.length-1]=line[line.length-1];
  return out;
 });
}
const discoveryCache=new Map();
async function cachedDiscovery(key,ttl,read){const hit=discoveryCache.get(key);if(hit&&hit.until>Date.now())return hit.value;const value=await read();if(discoveryCache.size>=200)discoveryCache.delete(discoveryCache.keys().next().value);discoveryCache.set(key,{value,until:Date.now()+ttl});return value;}
const mediaTypes={'image/jpeg':{kind:'image',max:8_000_000},'image/png':{kind:'image',max:8_000_000},'image/webp':{kind:'image',max:8_000_000},'video/mp4':{kind:'video',max:50_000_000},'video/webm':{kind:'video',max:50_000_000},'video/quicktime':{kind:'video',max:50_000_000}};

/* 第四个参数是内容类型，第五个是「这一份原样发，别抠掉里面的 Key」。
   只有一处需要开：/api/map-config —— 那个 Key 本来就是给浏览器拿去加载地图的，
   抠掉等于把地图废了（它会在 URL 里出现，脱敏只防日志和报错信息）。 */
function write(res,status,body,type='application/json; charset=utf-8',plain=false) {
  res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin','x-frame-options':'DENY','cross-origin-resource-policy':'same-origin'});
  const output=type.startsWith('application/json')?JSON.stringify(body):body;
  res.end(plain||typeof output!=='string'?output:redactMapSecrets(output));
}
async function readJson(req,max=16000) {
  let body='';
  for await (const chunk of req) {body+=chunk;if(body.length>max) throw new Error('请求内容过长');}
  try{return JSON.parse(body);}catch{throw new Error('请求格式无效');}
}
/* 单次请求的地图调用上限。默认 10 次搜索是给「一次行程规划」设的保护罩 ——
   点几个地方就够，跑飞了也只是十几次。
   但解析一篇文章不一样：每一处地名都要单独查一次，一篇 12 个点的文章就要 12 次，
   卡在 10 会让第 11 个点开始全部标成「高德没找到」。所以这里允许按用途开口子。 */
function provider(cap={search:10,route:20}) {
  const limits={search:0,route:0};
  return createProvider({
    record:mapQuota.record,
    allow:(kind,pathname)=>{
      limits[kind]++;
      if(limits.search>cap.search||limits.route>cap.route) throw Object.assign(new Error('已达到本次规划地图调用上限'),{safeMap:true});
      return mapQuota.reserve(kind,pathname);
    }
  });
}
/* 「我已经知道的地方」—— 素材库里存下的、以及「想去的地方」里已经收藏的。
   线上灵感回话之前拿它剔一遍：目标是「没录过的」，推一件人已经收着的东西
   等于白占一张卡。按 place_id 认人；再按名字兜一道 —— 自己手打进来的点常常没有 place_id。
   不把行程里的站算进来：那是「已经排上的」，跟「我想去哪」不是一件事。 */
function knownPlaces(){
  const keys=new Set();
  for(const row of db.prepare('select place_id,name from inspirations').all()){
    if(row.place_id)keys.add(String(row.place_id));
    if(row.name)keys.add(`name:${String(row.name).trim()}`);
  }
  for(const row of db.prepare('select place_id,name from wishes').all()){
    if(row.place_id)keys.add(String(row.place_id));
    if(row.name)keys.add(`name:${String(row.name).trim()}`);
  }
  return keys;
}
/* 新壳：独立的 public-shell/，只消费 /api/*，旧页面一个字节都不动。
   /shell 是入口，样式和脚本走同级路径。 */
const diaryStore=createDiaryStore(db);
const revisions=createPlanRevisions(db);
const editRow=id=>runTouched(getRun(id))?revisions.confirmed(id):revisions.row(id);
const editorPlan=id=>{const row=editRow(id);return row?JSON.parse(row.body):null;};
function editView(id,plan){
  const pending=revisions.pending(id);
  return {id,...planView(plan),version:plan.version||1,hasPendingEdit:!!pending,focusDate:pending?.focusDate||null,runTouched:runTouched(getRun(id))};
}
function getPlan(id){const row=db.prepare('select body from plans where id=?').get(id);return row?JSON.parse(row.body):null;}
async function readScheduledPlan(id,body,run,{persist=false}={}){
  const stored=JSON.parse(body);
  if(runTouched(run))return stored;
  const plan=await recoverBackupPlacement(stored);
  if(!persist||plan===stored)return plan;
  // 兼容旧换站记录，不制造编辑版本，也不覆盖同时保存的用户修改。
  if(runTouched(getRun(id)))return getPlan(id);
  const saved=db.prepare('update plans set body=? where id=? and body=?').run(JSON.stringify(plan),id,body);
  if(saved.changes)return plan;
  const latest=getPlan(id);
  return runTouched(getRun(id))?latest:recoverBackupPlacement(latest);
}
/* 换过去的那一处如果缺高德的城市码 / 类别码（早先备下的、只存了名字和坐标），
   就在这里补一次：少了城市码，公交查不出路，整趟会被判成走不了。
   按 id 重新认一次，只补空着的字段；认不回来就照原样换。 */
async function completePlace(place,p){
  if(!place?.id||!p?.placeById)return place;
  if(place.citycode&&place.typecode)return place;
  try{
    const actual=await p.placeById(String(place.id));
    if(!actual?.location)return place;
    const filled={...place};
    for(const key of ['citycode','adcode','pcode','typecode','typeLabel','province','city','district','address','hours','hoursText']) {
      if(filled[key]==null&&actual[key]!=null)filled[key]=actual[key];
    }
    return filled;
  }catch{return place;}
}
function getRun(id){const row=db.prepare('select body from date_runs where plan_id=?').get(id);return row?JSON.parse(row.body):null;}
function saveRun(id,run){db.prepare('insert into date_runs(plan_id,body) values(?,?) on conflict(plan_id) do update set body=excluded.body').run(id,JSON.stringify(run));}
/* 真实到达或跳过才开始执行，新草稿只在请求成功时确认。 */
function implicitRun(plan){
  if(!Array.isArray(plan.stops)||!plan.stops.length)return null;
  if(plan.status==='infeasible')return null;
  return {status:'active',cursor:0,arrived:false,events:[],records:[],startedAt:new Date().toISOString()};
}
function savePlan(id,plan){db.prepare('update plans set body=? where id=?').run(JSON.stringify(plan),id);}
/* 交给界面画的每一份 plan 都带上取景地标签和「这座城有没有收录」。
   只加在响应上、不写回库 —— 库里那份要和版本比对逐字一致（见 lib/film-locations.js）。 */
function planView(plan){return attachFilmToPlan(plan);}
function entryPlace(plan,placeId){return plan.stops?.find(stop=>stop.place.id===placeId)?.place||null;}
function listEntries(planId){
  const entries={};
  for(const row of db.prepare('select place_id,note,actual_cost,refund,rating,updated_at from stop_entries where plan_id=?').all(planId))entries[row.place_id]={note:row.note,actualCost:row.actual_cost,refund:row.refund,rating:row.rating,updatedAt:row.updated_at,media:[]};
  /* 顺序是人排的：sort_order 说了算，没见过的时间兜底，只有老数据才会走到时间这一档。 */
  for(const row of db.prepare('select id,place_id,mime,original_name,size,created_at from stop_media where plan_id=? order by sort_order is null, sort_order, created_at, id').all(planId)){
    if(!entries[row.place_id])entries[row.place_id]={note:'',actualCost:null,media:[]};
    entries[row.place_id].media.push({id:row.id,kind:row.mime.startsWith('image/')?'image':'video',mime:row.mime,name:row.original_name,size:row.size,createdAt:row.created_at});
  }
  return entries;
}
async function readBytes(req,max){
  if(Number(req.headers['content-length'])>max)throw new Error('文件超过大小限制');
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>max)throw new Error('文件超过大小限制');chunks.push(chunk);}
  if(!size)throw new Error('请选择图片或视频');
  return Buffer.concat(chunks,size);
}

// A client can retry the same POST if its connection dropped after the insert.
// The nonce is a v4 UUID, never an update key. Existing resources cannot be overwritten here.
function creationNonce(req){
 const id=req.headers?.['x-rwx-create-id'];
 if(id==null)return null;
 if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))throw Error('创建编号无效，请重新提交');
 return id;
}
function dayExists(plan,date){return plan&&tripDates(plan.request).includes(date);}
function validPlanDates(id){return [...new Set([getPlan(id),editorPlan(id)].flatMap(p=>p?tripDates(p.request):[]))];}
function listDayMedia(planId,date){return db.prepare('select id,mime,original_name,size,created_at from day_media where plan_id=? and day=? order by created_at,id').all(planId,date).map(row=>({id:row.id,kind:row.mime.startsWith('image/')?'image':'video',mime:row.mime,name:row.original_name,size:row.size,createdAt:row.created_at}));}
// Shared by daily notes and stop check-ins. File IDs are independent of plan revisions.
async function storeMedia(req,table,planId,scope,validate=()=>{}){
  const column=table==='day_media'?'day':'place_id',label=table==='day_media'?'每天':'每站';
  const mime=String(req.headers['content-type']||'').split(';')[0].toLowerCase(),type=mediaTypes[mime];
  if(!type)throw new Error('文件仅支持 JPG、PNG、WebP、MP4、WebM 和 MOV');
  const bytes=await readBytes(req,type.max);
  validate();
  const cap=mediaCap(table);
  // Recheck after reading the body so simultaneous uploads cannot exceed the cap.
  if(db.prepare(`select count(*) as n from ${table} where plan_id=? and ${column}=?`).get(planId,scope).n>=cap)throw new Error(`${label}最多保存 ${cap} 个文件`);
  let name='';try{name=decodeURIComponent(String(req.headers['x-file-name']||''));}catch{}
  name=path.basename(name).slice(0,100)||'未命名文件';
  const id=randomUUID(),dir=path.join(dataDir,'entry-media');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,id),bytes,{flag:'wx'});
  /* 新传的排在已有照片后面：人排过的顺序不该被下一次上传打乱。 */
  const at=new Date().toISOString();
  try{
    if(table==='stop_media'){
      const next=db.prepare('select coalesce(max(sort_order),-1)+1 as n from stop_media where plan_id=? and place_id=?').get(planId,scope).n;
      db.prepare('insert into stop_media(id,plan_id,place_id,mime,original_name,size,created_at,sort_order) values(?,?,?,?,?,?,?,?)').run(id,planId,scope,mime,name,bytes.length,at,next);
    }else{
      db.prepare(`insert into ${table}(id,plan_id,${column},mime,original_name,size,created_at) values(?,?,?,?,?,?,?)`).run(id,planId,scope,mime,name,bytes.length,at);
    }
  }
  catch(error){fs.unlinkSync(path.join(dir,id));throw error;}
}

function getReviewEntries(planId){
  const rows=db.prepare('select place_id,actual_cost,refund,rating from stop_entries where plan_id=?').all(planId);
  return Object.fromEntries(rows.map(row=>[row.place_id,{actualCost:row.actual_cost==null?null:(Math.round(row.actual_cost*100)-Math.round((row.refund||0)*100))/100,rating:row.rating}]));
}
const agentService=createAgentService({db,dataDir,getPlan:editorPlan,revisions,getRun:id=>{const run=getRun(id);return runTouched(run)?run:null;},getReviewEntries,provider,holidaySource});
/* 灵感页的语义校验（lib/poi-judge.js）。用的是「AI 与地图设置」里那一套模型 ——
   用户已经为助手配过一次，不再单独要一个 Key。没配就整段跳过：
   硬规则那条线本来就能用，校验只是补漏，不是前提。
   判定结果按 POI ID 落 poi_verdicts，三十天内不再问第二遍。 */
const poiJudge=createPoiJudge({store:createVerdictStore(db),getConfig:()=>agentService.config.get()});

export function createServer() {
  return http.createServer((req,res)=>{ void handle(req,res); });
}

/* 手机壳里没有 HTTP 服务：public/native-boot.js 把造好的 req/res 直接递进来。
   Node 那边只是把它包进 http.createServer，两边跑的是同一份代码。 */
export async function handle(req,res) {
    try {
      const url=new URL(req.url,'http://localhost');
      // 只有页面外壳与静态资源允许被内嵌预览加载；数据接口与高德付费代理一律不放行。
      const shell=!url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/_AMapService');
      if(!localRequestAllowed(req,{shell}))return write(res,403,{error:'请从本机应用页面访问'});
      if(url.pathname==='/api/ticket-ocr'&&req.method==='POST'){
        if(req.headers['content-type']!=='image/jpeg')return write(res,400,{error:'请选择票面照片'});
        const bytes=await readBytes(req,8*1024*1024);
        return write(res,200,{text:await macTicketReader(root,bytes)});
      }
      if(url.pathname==='/api/diary'||url.pathname.startsWith('/api/diary/')){
        if(req.method==='GET'&&url.pathname==='/api/diary')return write(res,200,diaryStore.list());
        if(req.method==='POST'&&url.pathname==='/api/diary/photo'){
          const bytes=await readBytes(req,8*1024*1024);
          if(req.headers['content-type']!=='image/jpeg'||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)return write(res,400,{error:'无法识别照片，请重新选择'});
          const id=randomUUID(),dir=path.join(dataDir,'entry-media'),file=path.join(dir,id);
          fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file,bytes,{flag:'wx'});
          try{db.prepare('insert into diary_media(id,mime,created_at) values(?,?,?)').run(id,'image/jpeg',new Date().toISOString());}
          catch(error){fs.unlinkSync(file);throw error;}
          return write(res,201,{src:'/api/media/'+id});
        }
        if(!String(req.headers['content-type']||'').startsWith('application/json'))return write(res,400,{error:'日记保存格式错误'});
        const input=await readJson(req,1024*1024);
        if(req.method==='PUT'&&url.pathname==='/api/diary/draft')return write(res,200,diaryStore.draft(input));
        if(req.method==='PUT'&&url.pathname==='/api/diary')return write(res,200,{note:diaryStore.save(input)});
        if(req.method==='POST'&&url.pathname==='/api/diary/remove')return write(res,200,diaryStore.remove(input));
        return write(res,405,{error:'不支持这项日记操作'});
      }
      if(url.pathname.startsWith('/api/agent/')){
        // Local configuration and plan tools must not be callable by an unrelated website.
        const origin=req.headers.origin;
        if(origin&&origin!==`http://${req.headers.host}`&&origin!==`https://${req.headers.host}`)return write(res,403,{error:'请从当前应用操作 AI 助手'});
        if(!['GET','HEAD'].includes(req.method)&&!String(req.headers['content-type']||'').startsWith('application/json'))return write(res,400,{error:'请求需使用 JSON'});
        try{
          if(url.pathname==='/api/agent/travel-reference'){
            const reference=agentService.travelReference;
            if(req.method==='GET')return write(res,200,reference.view());
            if(req.method==='POST')return write(res,200,reference.update(await readJson(req,2000)));
            return write(res,405,{error:'仅支持查看和调整参考'});
          }
          if(url.pathname==='/api/agent/memory'){
            const memory=agentService.memory;
            if(req.method==='GET')return write(res,200,memory.personal());
            if(req.method!=='POST'&&req.method!=='DELETE')return write(res,405,{error:'请选择有效的偏好操作'});
            const input=await readJson(req,4000);
            return write(res,200,memory.manage(req.method==='DELETE'?{...input,action:'remove'}:input));
          }
          if(url.pathname==='/api/agent/profiles'&&req.method==='GET')return write(res,200,{items:agentService.profiles()});
          if(url.pathname==='/api/agent/settings'&&req.method==='GET')return write(res,200,agentService.config.publicConfig());
          if(url.pathname==='/api/agent/settings'&&req.method==='PUT')return write(res,200,agentService.config.update(await readJson(req,20000)));
          if(url.pathname==='/api/agent/social-test'&&req.method==='POST')return write(res,200,await agentService.testSocialConnection());
          if(url.pathname==='/api/agent/test'&&req.method==='POST')return write(res,200,await agentService.testConnection());
          if(url.pathname==='/api/agent/sessions'&&req.method==='POST'){const input=await readJson(req);return write(res,200,agentService.open(input.planId,{fresh:input.fresh===true}));}
          const session=url.pathname.match(/^\/api\/agent\/sessions\/([a-f0-9-]{36})(?:\/(message|apply|stop|references))?$/);
          if(session){const [,id,action]=session;
            if(req.method==='GET'&&!action)return write(res,200,agentService.get(id));
            if(req.method==='POST'&&action==='message')return write(res,200,await agentService.message(id,await readJson(req,20000)));
            if(req.method==='POST'&&action==='apply')return write(res,200,await agentService.apply(id,await readJson(req)));
            if(req.method==='PUT'&&action==='references')return write(res,200,agentService.references(id,await readJson(req)));
            if(req.method==='POST'&&action==='stop')return write(res,200,agentService.stop(id));
          }
          return write(res,404,{error:'AI 接口不存在'});
        }catch(error){return write(res,error.status||400,{error:error.message});}
      }

      /* 个人页那张头像 + 这个人的口味。
         头像存的是裁好之后的小图（256 见方，前端转 WebP），
         和关系档案的头像同一套格式与上限 —— 两处不该有两套校验。
         恢复默认就把 avatar 写成空串，不删这一行：读的时候本来就只要一个字段。

         「只改头像」和「只改口味」是两个动作，所以这里按字段合并，不是整份覆盖：
         以前写死 `{avatar}`，存一次头像就会把口味一起抹掉。 */
      if(url.pathname==='/api/profile'){
        const readProfile=()=>{
          const row=db.prepare("select body from profile where id='me'").get();
          const saved=row?JSON.parse(row.body):{};
          return {...saved,avatar:String(saved.avatar||''),interests:normalizeInterests(saved.interests)};
        };
        if(req.method==='GET')return write(res,200,readProfile());
        if(req.method==='PUT'){
          const input=await readJson(req,600000);
          const body=readProfile();
          if(Object.hasOwn(input,'avatar')){
            const avatar=String(input.avatar||'');
            if(avatar&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar)||avatar.length>400000))return write(res,400,{error:'头像图片无效或过大'});
            body.avatar=avatar;
          }
          if(Object.hasOwn(input,'interests')){
            /* 传了个不是对象的东西就当写错了：宁可拒，也不要把它静默当成「全清空」。 */
            if(!input.interests||typeof input.interests!=='object'||Array.isArray(input.interests))return write(res,400,{error:'兴趣偏好格式不对'});
            body.interests=normalizeInterests(input.interests);
          }
          db.prepare("insert into profile(id,body) values('me',?) on conflict(id) do update set body=excluded.body").run(JSON.stringify(body));
          return write(res,200,body);
        }
        return write(res,405,{error:'只支持读取与保存个人资料'});
      }
      if(url.pathname==='/api/relationships'&&req.method==='GET')return write(res,200,{items:db.prepare('select body from relationships order by rowid desc').all().map(r=>JSON.parse(r.body))});
      // Personal page companion digest. Drafts don't count as trips; check-ins don't either.
      if(url.pathname==='/api/companions'&&req.method==='GET'){
        const profiles=db.prepare('select body from relationships order by rowid desc').all().map(r=>JSON.parse(r.body));
        const journeys=db.prepare('select p.id,p.body,r.body as run from plans p left join date_runs r on p.id=r.plan_id left join deleted_plans d on p.id=d.id where d.id is null').all().map(r=>({id:r.id,plan:JSON.parse(r.body),run:r.run?JSON.parse(r.run):null,entries:listEntries(r.id)}));
        return write(res,200,companionDigest(profiles,journeys));
      }
      /* 灵感 · 想去的地方。这条接口只做三件写操作（存、改、删），
         「排进过哪一趟、去过没有」在读的时候拿行程比一遍 placeId 就算出来 ——
         写库那头不用知道计划什么时候被改，也就不会出现两份数据对不上。 */
      const wishMatch=url.pathname.match(/^\/api\/wishes(?:\/([a-f0-9-]{36}))?$/);
      if(wishMatch){
        const wishId=wishMatch[1];
        const wishRows=()=>db.prepare('select id,name,place_id as placeId,city,address,location,category,source,shelf,reason,created_at as createdAt,updated_at as updatedAt from wishes order by created_at desc').all();
        const wishPayload=(rows=wishRows())=>{
          const journeys=db.prepare('select p.id,p.body,r.body as run from plans p left join date_runs r on p.id=r.plan_id left join deleted_plans d on p.id=d.id where d.id is null').all().map(r=>({id:r.id,plan:JSON.parse(r.body),run:r.run?JSON.parse(r.run):null}));
          const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
          return decorateWishes(rows,journeys,today);
        };
        if(wishId&&!db.prepare('select id from wishes where id=?').get(wishId))return write(res,404,{error:'这条记录已经不在了'});
        if(req.method==='GET'&&!wishId)return write(res,200,wishPayload());
        if(req.method==='POST'&&!wishId){
          const input=await readJson(req,8000);
          const value=validateWish(input);
          /* 还在心愿单里的地点只更新理由；已经到访后再次收藏，开始新一轮心愿。 */
          const rows=wishRows();
          const same=rows.find(row=>(value.placeId&&row.placeId===value.placeId)||(!value.placeId&&row.name===value.name&&(row.city||'')===(value.city||'')));
          if(same){
            const current=wishPayload(rows);
            const listed=current.open.some(w=>w.id===same.id)||current.planned.some(w=>w.id===same.id);
            const stamp=new Date().toISOString();
            if(!listed){
              db.prepare('update wishes set source=?,shelf=?,reason=?,created_at=?,updated_at=? where id=?')
                .run(value.source,value.shelf,value.reason||same.reason,stamp,stamp,same.id);
              return write(res,200,{...wishPayload(),id:same.id});
            }
            if(input.preserveReason===true||!value.reason||value.reason===same.reason)return write(res,200,{...current,existed:true,id:same.id});
            db.prepare('update wishes set reason=?,updated_at=? where id=?').run(value.reason,stamp,same.id);
            return write(res,200,{...wishPayload(),existed:true,id:same.id});
          }
          const id=randomUUID(),stamp=new Date().toISOString();
          db.prepare('insert into wishes(id,name,place_id,city,address,location,category,source,reason,shelf,created_at,updated_at) values(?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(id,value.name,value.placeId,value.city,value.address,value.location,value.category,value.source,value.reason,value.shelf,stamp,stamp);
          return write(res,201,{...wishPayload(),id});
        }
        if(req.method==='PUT'&&wishId){
          const input=await readJson(req,8000);
          const row=db.prepare('select name,city,reason from wishes where id=?').get(wishId);
          const next=validateWish({name:input.name??row.name,city:input.city??row.city,reason:input.reason??row.reason});
          db.prepare('update wishes set name=?,city=?,reason=?,updated_at=? where id=?').run(next.name,next.city,next.reason,new Date().toISOString(),wishId);
          return write(res,200,wishPayload());
        }
        if(req.method==='DELETE'&&wishId){
          db.prepare('delete from wishes where id=?').run(wishId);
          return write(res,200,wishPayload());
        }
        /* 「删掉线上灵感挑的」：一次清一边的库存，两边互不相干。
           只删还空着的那几条 —— 已经排进日程的归行程管，列表上也没给它们留删的键。
           removed 一并回去：那边要把这一批从「挑一天」里撤掉，不然页面清空了、
           「挑一天 · 3」还挂着三张已经不在库里的东西。 */
        if(req.method==='DELETE'&&!wishId){
          const shelf=String(url.searchParams.get('shelf')||'');
          /* 边名不对就明说。悄悄删 0 条、还回 200，会被当成「删过了」——
             而真正的原因是这边压根没发对。 */
          if(!['local','online'].includes(shelf))return write(res,400,{error:'要说明删哪一边挑的'});
          const ids=purgeTargets(wishPayload().open,shelf);
          const remove=db.prepare('delete from wishes where id=?');
          ids.forEach(id=>remove.run(id));
          return write(res,200,{...wishPayload(),removed:ids});
        }
        return write(res,405,{error:'只支持读取、新增、修改与删除'});
      }
      /* 灵感 · 素材库。
         跟「想去的地方」分开两张表：那边是「我要去」，这边是「我看见过」。
         这一整段不碰 plan、不调排程 —— 投递只是把点位复制到创建行程那边，之后归那边管。 */
      /* 灵感对话只用查询工具。明确的个人偏好由服务单独提交，不修改计划。 */
      if(url.pathname==='/api/inspiration/chat'){
        if(req.method!=='POST')return write(res,405,{error:'只支持对话'});
        if(!String(req.headers['content-type']||'').startsWith('application/json'))return write(res,400,{error:'请使用 JSON 提交消息'});
        return write(res,200,await agentService.chatInspiration(await readJson(req,40000)));
      }
      const inspirationParse=url.pathname==='/api/inspiration/parse';
      /* 核对单独一条：拆点不碰高德，用户确认「要哪几处」之后才按处查。
         高德一天 333 次、按处计费，捆在一次请求里等于替用户先花了钱。 */
      const inspirationGround=url.pathname==='/api/inspiration/ground';
      /* 「挑一天」右下角那一枚分析。进来的只有界面已经算好、查好的那几行字，
         所以这一次调用不碰地图、不碰高德，也不改任何数据 —— 只问模型一句话。 */
      const inspirationAnalyze=url.pathname==='/api/inspiration/analyze';
      const inspirationPack=/^\/api\/inspiration\/packs\/([a-f0-9-]{36})$/.exec(url.pathname);
      const inspirationOne=/^\/api\/inspiration\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(inspirationParse||inspirationGround||inspirationAnalyze||inspirationPack||inspirationOne||url.pathname==='/api/inspiration'){
        const inspRows=()=>db.prepare('select id,name,blurb,place_id as placeId,city,district,address,location,category,photo,photo_urls as photoUrls,art,tags,pack_id as packId,order_index as orderIndex,note_platform as notePlatform,note_id as noteId,note_title as noteTitle,note_url as noteUrl,note_author as noteAuthor,created_at as createdAt,updated_at as updatedAt from inspirations order by created_at desc').all();
        const packRows=()=>db.prepare('select id,name,city,note_url as noteUrl,note_title as noteTitle,created_at as createdAt from inspiration_packs order by created_at desc').all();
        const inspPayload=()=>groupInspirations(inspRows().map(rowToCard),packRows());
        if(inspirationAnalyze){
          if(req.method!=='POST')return write(res,405,{error:'只支持生成分析'});
          const input=await readJson(req,40000);
          return write(res,200,await agentService.analyzeBatch({cards:input.cards,facts:input.facts}));
        }
        if(inspirationParse){
          if(req.method!=='POST')return write(res,405,{error:'只支持解析链接'});
          /* 可以是一整篇文章的正文（不是只有一条链接），20000 字节装不下 ——
             UTF-8 一个汉字三字节，两万字要六万。给到 120000 才够长文，
             反正后面还要再截到 MAX_BODY 送进模型。 */
          const input=await readJson(req,120000);
          if(typeof input.text!=='string'||!input.text.trim())return write(res,400,{error:'请先粘贴链接，或者把文章正文粘进来'});
          /* `paid` 是用户按过「用付费通道再读一次」才会带上来的一枚开关。
             免费通道读不到时服务端只回一个 `paid-required`，绝不自己改走付费 ——
             TikHub 是按次计费的，替用户按这一下等于替他花钱。 */
          return write(res,200,await agentService.parseNote(input.text.trim(),{paid:input.paid===true}));
        }
        if(inspirationGround){
          if(req.method!=='POST')return write(res,405,{error:'只支持核对坐标'});
          const input=await readJson(req,200000);
          if(!Array.isArray(input.cards)||!input.cards.length)return write(res,400,{error:'没有要核对的地方'});
          return write(res,200,await agentService.groundNote({cards:input.cards,city:input.city}));
        }
        if(inspirationPack&&req.method==='DELETE'){
          db.prepare('delete from inspirations where pack_id=?').run(inspirationPack[1]);
          db.prepare('delete from inspiration_packs where id=?').run(inspirationPack[1]);
          return write(res,200,inspPayload());
        }
        if(inspirationOne&&req.method==='DELETE'){
          db.prepare('delete from inspirations where id=?').run(inspirationOne[1]);
          return write(res,200,inspPayload());
        }
        if(url.pathname==='/api/inspiration'&&req.method==='GET')return write(res,200,inspPayload());
        if(url.pathname==='/api/inspiration'&&req.method==='POST'){
          const input=await readJson(req,200000);
          const incoming=Array.isArray(input.cards)?input.cards:[];
          if(!incoming.length)return write(res,400,{error:'没有要存的卡'});
          const cards=incoming.slice(0,24).map(validateCard);
          /* 同一篇笔记里的同一个地名只存一份。重复不是错误，静默跳过并告诉存了几张。 */
          const {fresh,skipped}=dedupeCards(cards,inspRows().map(rowToCard));
          /* 一张都没新存，就别建包。否则同一篇笔记连存两次，列表里会多出一个
             空包 —— 点进去什么都没有，比报错更让人迷惑。 */
          if(!fresh.length)return write(res,200,{...inspPayload(),saved:0,skipped,packId:''});
          const packName=String(input.pack?.name||'').trim().slice(0,60);
          const packId=packName?randomUUID():'';
          const stamp=new Date().toISOString();
          if(packId)db.prepare('insert into inspiration_packs(id,name,city,note_url,note_title,created_at) values(?,?,?,?,?,?)')
            .run(packId,packName,String(input.pack?.city||'').slice(0,40),String(input.pack?.url||'').slice(0,500),String(input.pack?.title||'').slice(0,120),stamp);
          const insert=db.prepare('insert into inspirations(id,name,blurb,place_id,city,district,address,location,category,photo,photo_urls,art,tags,pack_id,order_index,note_platform,note_id,note_title,note_url,note_author,created_at,updated_at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
          fresh.forEach((card,index)=>insert.run(randomUUID(),card.name,card.blurb,card.placeId,card.city,card.district,card.address,card.location,card.category,card.photo,JSON.stringify(card.photoUrls||[]),card.art,JSON.stringify(card.tags),packId,card.order||index+1,card.note.platform,card.note.id,card.note.title,card.note.url,card.note.author,stamp,stamp));
          return write(res,201,{...inspPayload(),saved:fresh.length,skipped,packId});
        }
        return write(res,405,{error:'只支持解析、读取、新增与删除'});
      }
      /* 灵感 · 线上：高德按类型词找这一座城的去处。
         一条请求只搜一个词 —— 高德按次计费、本地日限 333，一次搜七个词就是七次。
         「换一批」拿返回的 move 再要一条，也是 1 次。
         结果按「城 + 词 + 页」落库缓存一天（CLASSIC_TTL）：来回切、刷新页面、重启服务都不再花钱。
         空结果不缓存 —— 名字打错了改一下就该重试，一天之内不许再查会把错锁死。

         为什么不做「预缓存」：一座城的全套是 7 个词 × 5 页 = 35 次检索，
         日限 333，预备十座城就把一天的量用光。而实测一次真检索 270ms、
         命中缓存 1.7ms —— 慢的那一下完全落在「正在问高德」那张纸的容忍范围里。
         把 TTL 从 6 小时放到一天，省下的次数比预热更多，还不多花任何一次。
         缓存放长不影响个性化：剔已录入跑在读缓存之后（见下）。

         「未录入」这件事在这里做：缓存里存的是高德原样给的一整池，
         回给前端之前才剔掉素材库和「想去的地方」里已经有 place_id / 同名的那些。
         顺序很重要 —— 缓存不能带个人过滤，否则人新存了一处，整池缓存就作废，
         下一屏又得重新掏一次钱。剔除放在读缓存之后，存完立刻生效且不额外计费。 */
      if(url.pathname==='/api/inspiration/online'&&req.method==='GET'){
        const city=String(url.searchParams.get('city')||'').trim().slice(0,20);
        if(!city)return write(res,400,{error:'先选一座城'});
        /* 每个词给过哪几页。两种写法都要认：
           · `m2|4` —— 现在的写法，精确到页（哪个词还剩哪几页，随机挑一页）；
           · `3` —— 老游标，意思是「1、2、3 都给过了」。
           只记「给到第几页」的话，随机起点其实是拿池子换新鲜：起点落在第 5 页的
           词给一次就翻满、再也不出现，起点落在第 1 页的反过来要连着给五次 ——
           这正是「连续加载六个基本全是博物馆」的来路。 */
        const parsePages=raw=>{
          const out={};
          String(raw||'').split(',').forEach(pair=>{
            const [name,value='']=pair.split(':');
            const word=String(name||'').trim();
            if(!classicThemes.includes(word))return;
            const text=String(value).trim();
            const list=text.startsWith('m')
              ? text.slice(1).split('|').map(Number).filter(page=>page>=1&&page<=CLASSIC_PAGES)
              : Array.from({length:Math.min(Math.floor(Number(text))||0,CLASSIC_PAGES)},(_,index)=>index+1);
            if(list.length)out[word]=[...new Set(list)];
          });
          return out;
        };
        /* 游标由前端原样传回：pages = 每个词翻到第几页（也就是「哪些格子已经给过」）。
           没有游标也**不从头开始** —— 随机挑一格。固定轮转的毛病是：浏览器一没记住
           游标（换端口、清缓存、隐私窗口、换台机器），每次打开给的都是同一格、
           同样那几张，人看到的就是「怎么老是这几个」。随机之后同一座城每回打开的
           组合都不同，而每一格仍然只给一次。 */
        let served=Math.max(Math.floor(Number(url.searchParams.get('served')))||0,0);
        const pages=parsePages(url.searchParams.get('pages'));
        /* 上一批给过哪几个词。换一批时先避开它们 —— 连着两批都是「名胜古迹 + 美术馆」
           会让人觉得「换了几次还是这些东西」，而随机本身不保证不撞。
           只有剩下的词都翻满了才忽略它（见下面 pick 的兜底）。 */
        const avoid=new Set(String(url.searchParams.get('avoid')||'').split(',').map(word=>word.trim()).filter(word=>classicThemes.includes(word)));
        /* 这个人的口味落出来的类型词（见 lib/interests.js）。
           它只影响「先挑哪一类」，不影响「哪些类能出」—— 偏好那几类都翻满了，
           别的照旧出。他要是自己在下拉里选了大类（only），那个选择更明确，
           口味的范围自然落在它里面，不会把「只看美食」顶掉。 */
        const prefer=String(url.searchParams.get('prefer')||'').split(',').map(word=>word.trim()).filter(word=>classicThemes.includes(word));
        /* 这一轮已经端出去过的点。跨批重复靠这个挡：拱宸桥既是「古镇」也是
           「名胜古迹」，两个词各翻一页就会在同一轮里出现两次 —— 前端虽然
           剔掉了，可它剔完才发下一批，服务端这一页的检索已经花掉了。
           前端把见过的 id 带过来（最多 120 个），这里剔在出牌之前：
           剔光就接着翻下一页，翻不出来才换词。 */
        const skip=new Set(String(url.searchParams.get('skip')||'').split(',').map(id=>id.trim()).filter(Boolean));
        /* 缓存键带一个版本号。缓存里存的是**整张卡**（含 art、事实行），
           改了卡面规则或筛选门槛之后，旧缓存给你的还是旧卡 —— TTL 一天，
           等它自己过期就是一天看不出改动。改规则时把这里 +1，等于旧缓存全部作废。
           v1 是没版本号时的那些行（纯 city_key），v2 起加了「本地菜 / 本地小吃」，
           v3 是评分门槛 4.3 → 3.5 那一次：旧缓存里 4.0~4.3 那批根本没进来，
           不换版本等于新门槛永远看不出效果。
           v4 是白名单 + 名字硬规则那一次：旧缓存里还躺着少儿美术馆、画室、
           暂停开放的馆 —— 门槛改了但缓存里的卡是旧规则筛出来的，必须整批作废。
           v5 是修白名单那一次：v4 把美术馆的 140400 当成「不在名单里」，
           杭州「美术馆」第 1 页 25 条只剩 3 条 —— 那几行缓存得一起作废。
           v6 是补子点位规则那一次：旧缓存里还有「岳王庙-岳墓栖霞」
           「柳浪闻莺御碑亭」这种景区里的一块碑。
           v7 是缓存体里多了 rawCount / cityMatched 两个计数那一次：判断城名
           打没打错要读它们，而 v6 写下的行里没有 —— 读到 undefined 会被当成
           「高德什么也没给」，城名对时也可能误报「没认出这座城」。
           v8 是子点位多认了「牌坊 / 牌楼」那一次：那一关跑在写缓存之前，
           旧缓存里已经躺着「楼塔镇古镇牌坊」「深澳古村牌楼」。
           v9 是类型词从 7 个加到 12 个（火锅/川菜/日料/烧烤/西餐）那一次：
           旧行不会错，它们只是新词那五格永远空着 —— 换版本是为了让新词
           从头开一轮，而不是等旧缓存 24 小时自然过期。
           v10 是「逛」那排补齐（公园/湿地公园/剧场/文创园/特色商业街）：
           同样的道理，旧缓存里没有这五格。 */
        const ONLINE_CACHE_VERSION='v10';
        const key=ONLINE_CACHE_VERSION+'|'+cityKey(city);
        const readCache=(word,turn)=>{
          const hit=db.prepare('select body,created_at from online_inspiration where city_key=? and theme=? and page=?').get(key,word,turn);
          if(!hit||Date.now()-Date.parse(hit.created_at)>=CLASSIC_TTL)return null;
          let parsed=null;
          try{parsed=JSON.parse(hit.body);}catch{return null;}
          /* 这一格里存的必须是这一页。以前 provider 不认 page，把「第 1 页」的内容
             写进了第 2、3 页那几个格子 —— 读的时候原样返回，于是「换一批」翻到第二页，
             看到的还是第一页那几张。错页的行一律当没命中，下一次请求重新取并覆盖掉它
             —— 这比把缓存版本号 +1 更省：只重取真正错的那几页，别的城、别的页不用白花检索。 */
          if(Number(parsed.page)!==Number(turn))return null;
          return {...parsed,cached:true};
        };
        const writeCache=(word,turn,body)=>{
          if(!body.items.length)return;
          /* 只写「这一页的内容」。反过来把错页的 body 写进去，就是上面那种污染，
             而它一旦落库，光改代码是修不好的（读到就返回）—— 两道口子都堵。 */
          if(Number(body.page)!==Number(turn))return;
          db.prepare('insert into online_inspiration(city_key,theme,page,body,created_at) values(?,?,?,?,?) on conflict(city_key,theme,page) do update set body=excluded.body,created_at=excluded.created_at')
            .run(key,word,turn,JSON.stringify(body),new Date().toISOString());
        };
        /* ---- 一批只端一个类型词 ----
           原来一批是三格混着交错（一处古迹、一家馆子、一处古迹），为的是「别让
           一格霸占整批」。可代价是每批都在跳品类：人滑十张，看不出这一屏在讲什么，
           观感就是「乱」。现在一批是一个词：全是古镇、全是美术馆、全是本地菜 ——
           顶上那排「只看一类」照旧能换，换一批也是换到另一个词。
           一格不够九张，就同一个词再翻一页（最多两页）：还是同一个主题，
           只是把这一页的尾巴接上下一页的头。
           检索次数没变多：以前最多三格 = 三次检索，现在最多两页 = 两次。 */
        const BATCH_PAGES=2;
        const BATCH_MAX_SIGHT=9;
        const BATCH_MAX_FOOD=6;
        const known=knownPlaces();
        /* 用户在下拉里选了大类就只在这个范围里挑（见 lib/category.js）。
           两件一起用：only 限类型词（省检索、保证相关），cat.arts 在取回来之后
           再筛一道 —— 「名胜古迹」一个词里同时有寺庙、西湖、古镇，光按词筛不准。 */
        const cat=categoryOf(url.searchParams.get('category'));
        const only=cat?cat.words:null;
        const scope=only?classicThemes.filter(word=>only.includes(word)):classicThemes;
        const foodOnly=scope.length>0&&scope.every(isFoodTheme);
        /* 城市再认一遍，而且是**在读缓存之后**：缓存存的是高德原池，
           城名打错时那一池里躺着北京的天坛、颐和园，光靠 classics 里的过滤拦不住
           —— 那是写缓存之前的事，缓存命中就绕过去了。 */
        const wantCity=cityKey(city);
        const inCity=item=>!item.city||cityKey(item.city)===wantCity;
        /* 这一批端出来的卡（同一个词，最多九张 / 吃的六张）。 */
        const collected=[];
        /* 这一批读过的那几页（回包要用 page / fetchedAt）。 */
        const servedCells=[];
        const mergedIds=new Set();
        let offcity=false;
        /* 这一批读到的高德原页里，有没有「给过东西」这一件、以及「有没有一处
           真落在这座城」。两个一起看才判得出城名是不是打错了（见批次末尾）。 */
        let rawSeen=false,citySeen=false;
        let cachedAny=false;
        let theme='',food=false;
        /* 看的（非吃的）都翻满了就不再开新的一批。只剩吃的也不算「还有得给」：
           这一屏推的是「逛的去处」，看的翻完了就该收尾 —— 不然尾巴上会连着
           十几批小吃（两个吃食词各九页）。选了「美食」时这条要放开。 */
        const lookLeft=scope.some(word=>(foodOnly||!isFoodTheme(word))&&givenPages(pages[word]).size<CLASSIC_PAGES);
        /* 挑中的这个词万一一整页都是空的（城名打错、或这类地方真没有），
           换一个词再试一次 —— 不能让人点一次「换一批」只看到一句「没有」。 */
        for(let attempt=0;lookLeft&&attempt<2&&!collected.length;attempt+=1){
          /* 先避开上一批的词。上一批是吃的，这一批也别给另一个吃的 ——
             「本地菜」换「本地小吃」等于没换。剩下的都翻满了才不管 avoid。 */
          const avoidWords=[...avoid,...(!foodOnly&&[...avoid].some(isFoodTheme)?foodThemes:[])];
          const pick=attempt===0
            ? (pickRandomClassic(pages,{exclude:avoidWords,only,prefer})||pickRandomClassic(pages,{only}))
            : (pickRandomClassic(pages,{exclude:[...avoidWords,theme],only,prefer})||pickRandomClassic(pages,{exclude:[theme],only}));
          if(!pick)break;
          theme=pick.theme;
          food=isFoodTheme(theme);
          const cap=food?BATCH_MAX_FOOD:BATCH_MAX_SIGHT;
          /* 这一批已经用掉的页。第二页要从「这个词还没给过的页」里随机挑，
             不能把刚用掉的那页再挑回来。 */
          const used=new Set(givenPages(pages[theme]));
          for(let step=0;step<BATCH_PAGES&&collected.length<cap;step+=1){
            const page=step===0?pick.page:(()=>{
              const next=pickRandomClassic({[theme]:[...used]},{only:[theme]});
              return next?next.page:0;
            })();
            if(!page)break;
            used.add(page);
            const hit=readCache(theme,page);
            let cell=hit;
            if(hit)cachedAny=true;
            else{
              const p=provider();
              try{
                const found=await p.classics(city,theme,{page});
                cell={city:found.city,theme:found.theme,page:found.page,items:found.items,rawCount:found.rawCount,cityMatched:found.cityMatched,fetchedAt:new Date().toISOString(),mode:found.mode,cached:false};
              }catch(error){
                /* 一页失败不该把整批废掉：手里已经有东西就先给出去。
                   游标没动这一页，下一次「换一批」还会试它。 */
                if(!collected.length&&step===0)return write(res,error.status||502,{error:error.message||'地图服务没有回应'});
                break;
              }
              writeCache(theme,page,cell);
            }
            /* 城名对不上这件事，得在这一页刚回来的时候就记下来（见下面 offcity）。
               高德给了东西、可一处都不属于这座城 —— 城名大概率打错了。
               `cityMatched` 只数「cityname 为空」和「cityname 正好是这座城」的，
               所以 0 意味着这一页每一处都写在别的城市名下。 */
            if(Number(cell.rawCount)>0){
              rawSeen=true;
              if(Number(cell.cityMatched)>0)citySeen=true;
            }
            /* 空页 —— 分两种，不能混：
               ① 高德这一页真没给（rawCount=0）：「5A景区」在杭州只有三处，
                  第 2 页必空。这种把整个词记满 —— 不记的话它会永远「还有页」，
                  「看的都翻满了」这个判据永远不成立，最后连着十批全是小吃。
                  代价是城名打错时七个词全记满、下一批直接「都翻过了」。
                  这一点由批次末尾那个 offcity 兜住：只要这一批一份也没收到、
                  而高德确实给过东西、且给回来的都写在别的城市名下，
                  界面先说的是「高德没认出这座城」，不会落到「都翻过了」。
               ② 高德给了、筛完一条不剩（主题闸 / 名字规则 / 评分）：
                  只把这一页记成给过。「古镇」某一页全是景区，下一页可能还有古镇，
                  一次判死等于把后面几页一起扔了。 */
            if(!cell.items.length){
              pages[theme]=Number(cell.rawCount)>0
                ? [...new Set([...givenPages(pages[theme]),page])].sort((a,b)=>a-b)
                : Array.from({length:CLASSIC_PAGES},(_,index)=>index+1);
              served+=1;
              break;
            }
            /* 记的是「这一页给过了」，不是「给到第几页」：同一个词的几页顺序随机，
               哪一页给过就划掉哪一页，剩下的一直可挑。 */
            pages[theme]=[...new Set([...givenPages(pages[theme]),page])].sort((a,b)=>a-b);
            served+=1;
            servedCells.push(cell);
            /* 卡面那个小标签（展览 / 古建 / 水边）是**算出来的**，不是高德给的字段，
               所以不能写缓存时定死：规则一改，旧缓存里全是错标签。
               这里按现规则重算一遍，缓存只存地点本身。 */
            const fresh=(cell.items||[])
              .map(item=>(item.art==='food'?item:{...item,art:artOf(item)}))
              /* 主题闸在读的时候再判一次：缓存里的卡是按当时的规则筛的，
                 规则收紧了不该等 24 小时过期（lib/theme-fit.js）。 */
              .filter(item=>themeFit(theme,item))
              .filter(item=>inCity(item)&&!known.has(item.placeId||item.id)&&!known.has(`name:${item.name}`))
              /* 这一轮已经端出去过的不再端第二回（前端带上来的 skip，见上）。 */
              .filter(item=>!skip.has(String(item.placeId||item.id||item.name||'')))
              /* 选了大类就只留这一类：「名胜古迹」搜回来的寺庙、西湖、古镇挤在一格里，
                 光按类型词筛不干净。 */
              .filter(item=>!cat||cat.arts.includes(item.art));
            /* 大模型语义补漏（lib/poi-judge.js）：只判硬规则放行的这一小撮，
               判过的按 POI ID 落库、三十天不再问。没配模型 / 超时 / 限流都当
               「没判过」放行 —— 校验挂了不能把这一屏清空。 */
            const cardId=item=>String(item.placeId||item.id||'');
            const verdict=await poiJudge.judge(fresh).catch(()=>({drop:new Set(),grades:new Map()}));
            const kept=fresh
              .filter(item=>!verdict.drop.has(cardId(item)))
              .map(item=>verdict.grades.has(cardId(item))?{...item,grade:verdict.grades.get(cardId(item))}:item);
            /* 顺序在这一步才排：缓存里是高德原序，洗牌放进缓存等于把随机冻住。
               景点分档洗牌（见 lib/rating-tiers.js），吃食保持原序 —— 高德对
               「本地菜」的相关性排序里已经含了「本地」，按分数重排会把外地的高分
               馆子顶到第一张（实测杭州「本地菜」头一个从杭州酒家变成江西菜）。
               洗完之后按区县聚拢（lib/poi-cluster.js）：九张里有六张在同一个区，
               这一批才真的能「顺着一条动线逛」。 */
            for(const item of clusterByDistrict(orderClassics(kept,food),{primary:6})){
              if(collected.length>=cap)break;
              const id=String(item.placeId||item.id||item.name||'');
              if(mergedIds.has(id))continue;
              mergedIds.add(id);
              collected.push(item);
            }
          }
        }
        /* 城名打错没有，判在**批次末尾**，判在页内不行：
           错城名时筛完必然一条不剩，那条空页路径会提前 break 走掉，
           页内那两句根本轮不到执行 —— 11-16 实测「不存在的城」回的是
           offcity:false + theme:'5A景区'，界面于是说成「不存在的城没有『5A景区』
           这一类的地方」，把「打错了」说成了「这儿没有」。
           条件是三件同时成立：这一批什么也没收到、高德确实给过东西（rawSeen）、
           而且给回来的全写在别的城市名下（citySeen 为假）。
           只缺最后一条就说明城名是认得的，那「没有这一类」才是实话。 */
        if(!collected.length&&rawSeen&&!citySeen)offcity=true;
        if(!collected.length){
          /* 七个词全部翻满 —— 这一座城真没得给了。
             界面据此出「XX 的经典，这一轮都翻过了」，别让「换一批」永远转。 */
          if(!pickRandomClassic(pages,{only})||!lookLeft){
            return write(res,200,{city,category:cat?cat.key:'',theme:'',page:1,items:[],skipped:0,done:true,cached:cachedAny,served,pages,move:{served,pages}});
          }
          /* 还有格子，但这几格都是空的：空着回去，界面会说这一批没有。
             把试过的那个词带上，空屏才说得出「没有「古镇」这一类的地方」，
             而不是一对空引号。 */
          return write(res,200,{city,category:cat?cat.key:'',theme,page:1,items:[],served,pages,move:{served,pages},cached:cachedAny,offcity});
        }
        const themes=[theme];
        /* 一批只对应一个词，标题就写那个词（不再有「名胜古迹等」）。
           next / move 现算现给，不认缓存里那份 —— 它们是「下一批去哪」，
           跟这一池内容无关，而缓存是按 (城, 词, 页) 存的。 */
        return write(res,200,{
          city,theme,themes,page:servedCells[0].page,
          category:cat?cat.key:'',
          items:collected,served,pages,move:{served,pages,avoid:theme},next:'',
          cached:cachedAny,offcity,fetchedAt:servedCells[0].fetchedAt});
      }
      /* 出行者印记：一枚印章 = 一座市。立案条件是「这一市里有站留了图或字」，
         不是「去过」。所以只打过卡的城市不在这份 cities 里，另放在 bare 里，
         界面用一行小字交代，免得人以为那些行程被弄丢了。 */
      if(url.pathname==='/api/stamps'||/^\/api\/stamps\/[^/]+\/cover$/.test(url.pathname)){
        const journeys=db.prepare('select p.id,p.body,r.body as run from plans p left join date_runs r on p.id=r.plan_id left join deleted_plans d on p.id=d.id where d.id is null').all().map(r=>({id:r.id,plan:JSON.parse(r.body),run:r.run?JSON.parse(r.run):null,entries:listEntries(r.id)}));
        const covers=Object.fromEntries(db.prepare('select city_key,media_id from city_covers').all().map(row=>[row.city_key,row.media_id]));
        const coverMatch=url.pathname.match(/^\/api\/stamps\/([^/]+)\/cover$/);
        if(coverMatch){
          if(!['PUT','DELETE'].includes(req.method))return write(res,405,{error:'只支持设置或取消城市封面'});
          let key='';
          try{key=cityKey(decodeURIComponent(coverMatch[1]));}catch{return write(res,400,{error:'城市名称无效'});}
          if(!key||key.length>40)return write(res,400,{error:'城市名称无效'});
          if(req.method==='DELETE'){
            db.prepare('delete from city_covers where city_key=?').run(key);
            return write(res,200,{cities:buildStamps(journeys,Object.fromEntries(Object.entries(covers).filter(([k])=>k!==key))).cities});
          }
          const input=await readJson(req,4000),mediaId=String(input.mediaId||'');
          /* 封面只能从这座市自己记录过的照片里挑：拿别处的 id 进来就退回 404，
             不然一枚印章会挂上另一座城的照片。 */
          const own=buildStamps(journeys,covers).cities.find(city=>city.key===key);
          const picked=own?.trips.flatMap(trip=>trip.stops.flatMap(stop=>stop.media)).find(item=>item.id===mediaId&&item.kind==='image');
          if(!picked)return write(res,404,{error:'这张照片不在该城市的记录里'});
          const planId=journeys.find(journey=>Object.values(journey.entries||{}).some(entry=>(entry.media||[]).some(item=>item.id===mediaId)))?.id||'';
          db.prepare('insert into city_covers(city_key,media_id,plan_id,updated_at) values(?,?,?,?) on conflict(city_key) do update set media_id=excluded.media_id,plan_id=excluded.plan_id,updated_at=excluded.updated_at').run(key,mediaId,planId,new Date().toISOString());
          return write(res,200,{cities:buildStamps(journeys,{...covers,[key]:mediaId}).cities});
        }
        if(req.method!=='GET')return write(res,405,{error:'只支持读取印记'});
        return write(res,200,{...buildStamps(journeys,covers),today:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())});
      }
      const footprints=url.pathname.match(/^\/api\/relationships\/([a-f0-9-]{36})\/footprints$/);      if(footprints&&req.method==='GET'){
        const row=db.prepare('select body from relationships where id=?').get(footprints[1]);if(!row)return write(res,404,{error:'档案不存在'});
        const journeys=db.prepare('select p.id,p.body,r.body as run from plans p join date_runs r on p.id=r.plan_id left join deleted_plans d on p.id=d.id where d.id is null').all().map(r=>({id:r.id,plan:JSON.parse(r.body),run:JSON.parse(r.run),entries:listEntries(r.id)}));
        return write(res,200,relationshipFootprints(JSON.parse(row.body),journeys));
      }
      const relationship=url.pathname.match(/^\/api\/relationships(?:\/([a-f0-9-]{36}))?$/);
      if(relationship&&['POST','PUT'].includes(req.method)){
        const id=relationship[1];
        if((req.method==='PUT'&&!id)||(req.method==='POST'&&id))return write(res,400,{error:'档案请求无效'});
        if(id&&!db.prepare('select id from relationships where id=?').get(id))return write(res,404,{error:'档案不存在'});
        const input=await readJson(req,550000);
        if(id&&input&&typeof input==='object'&&!Object.hasOwn(input,'memories'))input.memories=JSON.parse(db.prepare('select body from relationships where id=?').get(id).body).memories;
        const nonce=!id&&creationNonce(req);
        const value={...validateRelationship(input),id:id||nonce||randomUUID(),updatedAt:new Date().toISOString()};
        if(nonce){
          const existing=db.prepare('select body from relationships where id=?').get(nonce);
          if(existing){
            const original=JSON.parse(existing.body);
            if(original.name!==value.name||original.kind!==value.kind||original.icon!==value.icon)return write(res,409,{error:'联系人内容已变化，请重新选择'});
            return write(res,200,original);
          }
        }
        db.prepare('insert into relationships(id,body) values(?,?) on conflict(id) do update set body=excluded.body').run(value.id,JSON.stringify(value));
        return write(res,200,value);
      }
      /* 删档案。真删这一行，没有回收站 —— 档案里没有别人写的字，
         删错了重填一遍就行。行程那边存的是同行人快照
         （`{id,name,kind}`，见 public/app.js 的 builder.companions），
         引用这个 id 的地方读不到档案时自动跳过，所以不用连带清行程。
         `relationshipFootprints` 那种「按档案算足迹」的读接口这时也一并没了意义。 */
      if(relationship&&req.method==='DELETE'){
        const id=relationship[1];
        if(!id)return write(res,400,{error:'档案请求无效'});
        if(!db.prepare('select id from relationships where id=?').get(id))return write(res,404,{error:'档案不存在'});
        db.prepare('delete from relationships where id=?').run(id);
        return write(res,200,{id});
      }
      /* 地图要两把钥匙才转得动：服务端那份（搜地点、路线、天气）和浏览器里那份
         （把街道画出来）。高德按「服务平台」发 Key，本该各申请一把。
         实测 Web 服务那把也能把 JS API 的地图拉起来（瓦片不校验平台），
         所以有它就让浏览器也用它 —— 设置页因此只要填一个。
         JS 专用 Key + 安全密钥照旧优先：老配置里有的继续走代理，不吃亏。 */
      if(req.method==='GET'&&url.pathname==='/api/map-config'){
        const jsKey=env.AMAP_JS_KEY||'',security=env.AMAP_JS_SECURITY_CODE||'';
        const key=jsKey||env.AMAP_WEB_KEY||'';
        // 第五个 true：这个 Key 必须原样到浏览器手里，见 write() 上的注释。
        // 安全密钥只回一个「配没配」——它该留在服务端，浏览器只需要知道自己要不要走代理。
        return write(res,200,{enabled:Boolean(key),key,jscodeConfigured:Boolean(jsKey&&security),mode:env.AMAP_WEB_KEY?'amap':'sample'},'application/json; charset=utf-8',true);
      }
      if(req.method==='GET'&&url.pathname==='/api/map-usage')return write(res,200,mapQuota.status());
      /* 「填了 Key 到底能不能用」—— 设置页唯一的可靠答案，指向的也正是真实调用走的那个接口。
         只验服务端这半边（搜地点、路线、天气）；浏览器能不能把街道画出来，前端拿同一个
         Key 试着加载一次 SDK 就知道了。5 分钟内同一把 Key 只探一次：每开一次设置页
         就多花一次额度不划算，而在这 5 分钟里 key 本身也不会变。 */
      if(req.method==='GET'&&url.pathname==='/api/map-check'){
        const key=String(env.AMAP_WEB_KEY||'');
        if(!key)return write(res,200,{ok:false,reason:'还没有填高德 Key'});
        const cached=mapCheckCache.get(key);
        if(cached&&Date.now()-cached.at<300000)return write(res,200,cached.result);
        let result;
        try{
          const probe=new URL('https://restapi.amap.com/v3/geocode/geo');
          probe.searchParams.set('key',key);
          probe.searchParams.set('address','天安门');
          const response=await fetch(probe,{signal:AbortSignal.timeout(6000)});
          const data=await response.json().catch(()=>({}));
          result=data.status==='1'?{ok:true}:{ok:false,reason:friendlyMessage(data.info||data.infocode||''),code:String(data.infocode||'')};
        }catch{result={ok:false,reason:'连不上高德，检查网络或代理'};}
        mapCheckCache.set(key,{at:Date.now(),result});
        return write(res,200,result);
      }
      /* 挑了哪几天之后，这一屏还需要两样外面的事实：天气、节假日。
         合成一个接口：日历里点一下就要重画，分两次问等于每次多一个来回。
         两样都允许「没有」—— dates 全在 7 天外时天气就是 unavailable，
         那年还没公布安排时节假日就是 null；缺哪个只是少说一句。 */
      if(req.method==='GET'&&url.pathname==='/api/trip-brief'){
        const dates=[...new Set(String(url.searchParams.get('dates')||'').split(',').map(x=>x.trim()).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)))].sort().slice(0,31);
        if(!dates.length)return write(res,400,{error:'没有选日期'});
        const lat=Number(url.searchParams.get('lat')),lng=Number(url.searchParams.get('lng'));
        /* 跨年那两天（12-31 和 01-01）要两本账：只认一年的话，第二年会静默当成没有安排。
           所以按年各取一份，把 days 合起来再判。 */
        const years=[...new Set(dates.map(date=>Number(date.slice(0,4))))];
        /* 天气和节假日各查各的：天气挂了不该让「这几天是国庆」也一起消失。 */
        const [weather,holidayTables]=await Promise.all([
          forecast.byPoint(lat,lng).catch(()=>({status:'unavailable',days:[]})),
          Promise.all(years.map(year=>holidaySource.year(year).catch(()=>null)))
        ]);
        const holidayDays=holidayTables.filter(Boolean).flatMap(table=>Array.isArray(table.days)?table.days:[]);
        return write(res,200,{
          dates,
          weather,
          holidays:holidayDays.length?holidayBrief(dates,{days:holidayDays}):null
        });
      }
      if(req.method==='GET'&&url.pathname.startsWith('/_AMapService/')){
        if(!env.AMAP_JS_KEY||!env.AMAP_JS_SECURITY_CODE)return write(res,503,{error:'地图尚未配置'});
        const target=mapProxyTarget(url);
        const reservation=mapQuota.reserve('js-proxy',target.pathname);
        const started=Date.now();let ok=false;
        try{
          const response=await fetch(target,{signal:AbortSignal.timeout(6500),redirect:'error'});
          if(!response.ok)return write(res,502,{error:`地图代理 HTTP ${response.status}`});
          const type=response.headers.get('content-type')||'application/json';
          if(!/^(application\/(?:json|javascript|octet-stream)|text\/(?:plain|javascript)|image\/(?:png|jpeg|webp))(?:;|$)/i.test(type))return write(res,502,{error:'地图返回格式无效'});
          const chunks=[];let size=0;
          for await(const chunk of response.body){size+=chunk.length;if(size>5_000_000)throw Error('地图响应过大');chunks.push(chunk);}
          const bytes=Buffer.concat(chunks);ok=true;
          // Already serialized JSON/JSONP must not be JSON-stringified again.
          res.writeHead(200,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin'});
          return res.end(/^(?:text\/|application\/(?:json|javascript))/.test(type)?redactMapSecrets(bytes.toString('utf8')):bytes);
        }catch{return write(res,502,{error:'地图连接失败，请稍后重试'});}
        finally{mapQuota.record({reservation,ok,elapsed:Date.now()-started});}
      }
      /* 高德的实景图取回来当兜底。必须过这一道，不能让浏览器直接去拉：
         两个图床都不发 access-control-allow-origin，图片一画进 canvas，
         这个画布就成了「被污染的」，`toBlob` 直接抛 SecurityError ——
         用户看到的是「图存不下来」，很难联想到是图床没给 CORS。
         只认几个图床域名，不当开放代理用；图片走 CDN，不占地图 API 配额。 */
      if(req.method==='GET'&&url.pathname==='/api/photo'){
        let target;
        try{target=new URL(url.searchParams.get('url')||'');}catch{return write(res,400,{error:'图片地址无效'});}
        if(!isAmapPhoto(target))return write(res,400,{error:'这个图床没有授权'});
        try{
          const response=await fetch(target,{signal:AbortSignal.timeout(8000),redirect:'error'});
          if(!response.ok)return write(res,502,{error:`图床 HTTP ${response.status}`});
          const declared=response.headers.get('content-type')||'';
          if(!/^(?:image\/(?:png|jpeg|webp)|application\/octet-stream)(?:;|$)/i.test(declared))return write(res,502,{error:'图床返回的不是图片'});
          const chunks=[];let size=0;
          for await(const chunk of response.body){size+=chunk.length;if(size>8_000_000)throw Error('图片过大');chunks.push(chunk);}
          const photo=Buffer.concat(chunks),type=photoContentType(photo);
          if(!type)return write(res,502,{error:'没有可显示的地点图'});
          res.writeHead(200,{'content-type':type,'cache-control':'private, max-age=86400','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin'});
          return res.end(photo);
        }catch{return write(res,502,{error:'这张图没取回来'});}
      }
      if(req.method==='GET'&&url.pathname==='/api/place-detail'){
        const id=url.searchParams.get('id')||'';if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))return write(res,400,{error:'地点编号无效'});
        const p=provider(),item=await cachedDiscovery(p.mode+':detail:'+id,600000,()=>p.placeById(id));
        // 详情页要追加「影视取景」那一格，所以把片名和机位一起带回去，前端不用再查一次。
        const film=item?filmBrief(filmForPlace(item)):null;
        return write(res,item?200:404,item?{item,mode:p.mode,...(film?{film}:{})}:{error:'未找到地点详情'});
      }
      if(req.method==='GET'&&url.pathname==='/api/film-locations'){
        /* 地图图层用：地图是一整块地，不给就回全量 —— 人在哪座城排行程，都不该把别处的取景地挡在门外。
           带 city 时只回那一座（给「这座城市收录了几处」这类计数用）。 */
        const city=(url.searchParams.get('city')||'').slice(0,20);
        const items=city?filmInCity(city):FILM_CITIES.flatMap(key=>filmInCity(key));
        return write(res,200,{cities:FILM_CITIES,city:city?filmCityKey(city):'',items},'application/json; charset=utf-8',true);
      }
      if(req.method==='GET'&&url.pathname==='/api/whereami'){
        /* 灵感页拿它判断「本地是哪座城」。坐标只能来自用户自己按下的那一下定位 ——
           这个接口不缓存、不落库，也不猜 IP 归属。 */
        const raw=url.searchParams.get('location')||'';
        const location=raw.split(',').map(Number);
        if(location.length!==2||location.some(value=>!Number.isFinite(value)))return write(res,400,{error:'坐标格式应为 lng,lat'});
        try{
          const p=provider();
          const place=await p.reverseCity(location);
          return write(res,200,{...place,mode:p.mode});
        }catch(error){return write(res,502,{error:error.message||'定位反查失败'});}
      }
      if(req.method==='GET'&&url.pathname==='/api/health') {
        const mode=env.AMAP_WEB_KEY?'amap':'sample';
        return write(res,200,{ok:true,mode,features:{naturalLanguage:agentService.config.publicConfig().ready,editing:true},dataDir});
      }
      if(req.method==='GET'&&url.pathname==='/api/plans') {
        const editing=url.searchParams.get('view')==='edit';
        const history=!editing&&url.searchParams.get('historyCompanions')==='1'&&url.searchParams.get('deleted')!=='1';
        const profiles=history?new Map(db.prepare('select id,body from relationships').all().map(row=>[row.id,JSON.parse(row.body).name])):null;
        const rows=db.prepare('select p.id,p.body,r.body as run,e.body as edit,e.focus_date as focusDate from plans p left join date_runs r on r.plan_id=p.id left join plan_edits e on e.id=p.id where p.id '+(url.searchParams.get('deleted')==='1'?'in':'not in')+' (select id from deleted_plans) order by p.created_at desc').all();
        const items=await Promise.all(rows.map(async row=>{
          const run=row.run?JSON.parse(row.run):null,showEdit=!!(editing&&row.edit&&!runTouched(run));
          const plan=await readScheduledPlan(row.id,showEdit?row.edit:row.body,run),stops=plan.stops||[];
          const change=row.edit?JSON.parse(row.edit):null;
          const summary={hasPendingEdit:!!change,focusDate:row.focusDate||null,pendingStops:change?.stops?.length??null,
            runTouched:runTouched(run),hasDraftContent:hasDraftContent(plan),poolCount:plan.workspace?.pool?.length||0,
            title:String(plan.request?.title||plan.title||'').slice(0,80)};
          if(history&&run?.status==='ended'&&!plan.request.isDraft){
            const people=historyCompanions(plan);
            summary.historyCompanions=people?.map(({id,name})=>({
              id,name:profiles.get(id)||name,source:profiles.has(id)?'profile':id.startsWith('temp:')?'temporary':'snapshot'
            }))??null;
          }
          // 只认 stops：候选池（workspace.pool）不属于行程，不能再算进站数
          const places=stops.map(stop=>({n:stop.place?.name||'',p:stop.place?.province||'',c:stop.place?.city||'',d:stop.place?.district||'',t:stop.date||''}));
          const days=[...new Set(stops.map(stop=>stop.date).filter(Boolean))].sort();
          return {id:row.id,...summary,date:plan.request.date,city:plan.request.city,startTime:plan.request.startTime,endTime:plan.request.endTime,stops:stops.length,places,dayCount:days.length,endDate:plan.request.endDate||plan.request.date,dateMode:plan.request.dateMode,selectedDates:tripDates(plan.request),status:run?.status||(plan.request.isDraft?'draft':'planned')};
        }));
        return write(res,200,{items});
      }
      const deletion=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})(\/restore)?$/);
      if(deletion&&((req.method==='DELETE'&&!deletion[2])||(req.method==='POST'&&deletion[2]))){
        const id=deletion[1];if(!getPlan(id))return write(res,404,{error:'未找到计划'});
        if(deletion[2])db.prepare('delete from deleted_plans where id=?').run(id);
        else db.prepare('insert into deleted_plans(id,deleted_at) values(?,?) on conflict(id) do nothing').run(id,new Date().toISOString());
        return write(res,200,{ok:true});
      }
      const planAccess=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})(?:\/|$)/);
      if(planAccess&&db.prepare('select id from deleted_plans where id=?').get(planAccess[1]))return write(res,410,{error:'计划已删除，可在「行程」页的「已删除」里恢复'});
      if(req.method==='GET'&&url.pathname==='/api/districts') {
        const code=url.searchParams.get('code')||'100000';
        if(!/^\d{6}$/.test(code))return write(res,400,{error:'区域编码无效'});
        const p=provider(),items=await cachedDiscovery(p.mode+':district:'+code,86400000,()=>p.districts(code));
        return write(res,200,{mode:p.mode,items});
      }
      if(req.method==='GET'&&url.pathname==='/api/nearby') {
        const raw=url.searchParams.get('location')||'',location=raw.split(',').map(Number),radius=Number(url.searchParams.get('radius'));
        if(!raw||location.length!==2||location.some((v,i)=>!Number.isFinite(v)||Math.abs(v)>(i?90:180))||!Number.isFinite(radius)||radius<1||radius>50)return write(res,400,{error:'请选中出发地点，并填写 1～50 公里的距离'});
        const category=url.searchParams.get('category')||null;
        /* 除了那几个排程类目，也认高德的六位类别码（100100 = 宾馆酒店）——
           「找类似地点」要的是同一家族，粗类目分不出来。 */
        if(category&&(category.length>80||category.split('|').some(c=>!/^(coffee|exhibition|dinner|walk|activity|\d{6})$/.test(c))))return write(res,400,{error:'地点类型无效'});
        const p=provider(),items=await cachedDiscovery(p.mode+':nearby:'+location.join(',')+':'+radius+':'+category,600000,()=>p.nearby({location},radius,category));
        return write(res,200,{mode:p.mode,items,distanceBasis:'straight-line'});
      }
      if(req.method==='GET'&&url.pathname==='/api/search') {
        const q=(url.searchParams.get('q')||'').trim().slice(0,60);
        if(!q) return write(res,400,{error:'请输入地点名称'});
        const category=(url.searchParams.get('category')||'origin').slice(0,20);
        const p=provider(),city=(url.searchParams.get('city')||'广州').slice(0,20),district=(url.searchParams.get('district')||'').slice(0,20);
        // 区县内搜索（出发点第 4 级）只取 6 条；跨省搜索多取一些，便于同名地点消歧。
        const items=await cachedDiscovery(JSON.stringify([p.mode,'search',q,category,city,district]),300000,()=>p.search(q,category,city,district?6:15,district));
        return write(res,200,{mode:p.mode,items});
      }
      if(req.method==='POST'&&url.pathname==='/api/plan') {
        const input=await readJson(req),p=provider(),nonce=creationNonce(req);
        const brief=input?.outingBrief; if(input)delete input.outingBrief;
        const alreadyCreated=()=>{
          if(!nonce)return false;
          const saved=getPlan(nonce);if(!saved)return false;
          if(db.prepare('select id from deleted_plans where id=?').get(nonce))write(res,409,{error:'这份草稿已删除，请从已删除中恢复'});
          else write(res,200,{id:nonce,...planView(saved)});
          return true;
        };
        if(alreadyCreated())return;
        if(input.originSelection==='region'){
          const region=input.region,code=String(region?.district?.adcode||'');
          if(!placeMatchesRegion({adcode:code},region))return write(res,400,{error:'请选择有效的省、市、区'});
          const items=await cachedDiscovery(p.mode+':district:'+region.city.adcode,86400000,()=>p.districts(region.city.adcode));
          const district=items.find(item=>item.adcode===code),location=String(district?.center||'').split(',').map(Number);
          if(location.length!==2||location.some(n=>!Number.isFinite(n)))return write(res,400,{error:'无法获取区县参考中心'});
          input.origin={id:'region-'+code,name:district.name+'区域参考点',location,adcode:code,category:'origin',source:p.mode,approximate:true,address:district.name,citycode:district.citycode||region.city.citycode||region.city.adcode};
        }else if(input.originSelection==='city'){
          /* 灵感「去定这几天」那条路：这几处在哪座城，就从那座城出门，不问省市区。
             没有真实出发点时取这一批地方的几何中心当参考点（approximate），
             只用来估当天第一段与返程，不声称自己是用户的起点。
             这一批连坐标都没有才拒绝 —— 那时前端退回问一次「从哪儿出发」。 */
          const city=String(input.city||'').trim().slice(0,20);
          if(!city)return write(res,400,{error:'先定这一批地方在哪座城'});
          const points=(Array.isArray(input.selectedPlaces)?input.selectedPlaces:[]).map(item=>{
            const raw=item?.location;
            const pair=Array.isArray(raw)?raw.map(Number):String(raw||'').split(',').map(Number);
            return pair.length===2&&pair.every(Number.isFinite)?pair:null;
          }).filter(Boolean);
          if(!points.length)return write(res,400,{error:`${city}这几处都没有坐标，选一次从哪儿出发`});
          const location=points.reduce((sum,pair)=>[sum[0]+pair[0],sum[1]+pair[1]],[0,0]).map(v=>Number((v/points.length).toFixed(6)));
          input.origin={id:'city-'+city,name:city+'一带的参考出发点',location,category:'origin',source:p.mode,approximate:true,address:city};
          input.city=city;
          /* 参考点不代表真的从这儿迈出门：第一段通勤不按它算，当天从第一处开始。 */
          input.startFromOrigin=false;
        }else if(input.region||input.originSelection==='place'){
          const actual=await p.placeById(String(input.origin?.id||''));
          if(!actual||!placeMatchesRegion(actual,input.region))return write(res,400,{error:'所选地点不属于当前省、市、区，请重新选择'});
          input.origin=actual;
        }
        if(input.selectionMethod==='explicit'){
          // 允许空数组（用户一个地点都没选）—— 建一张空行程，不再替用户挑地点。
          if(!Array.isArray(input.selectedPlaces)||input.selectedPlaces.length>6)return write(res,400,{error:'最多选择 6 个地点'});
          const selected=[];
          for(const chosen of input.selectedPlaces){
            if(chosen.source==='manual'){selected.push(chosen);continue;}
            const actual=await p.placeById(String(chosen.id||''));
            if(!actual)return write(res,400,{error:'所选地点已无法核实，请重新选择'});
            selected.push({...actual,category:chosen.category,duration:chosen.duration});
          }
          input.selectedPlaces=selected;
        }
        const plan={...await createPlan(input,p),version:1};
        if(brief&&plan.workspace&&input.seedDays?.length)Object.assign(plan,retainBriefs([],plan.workspace,brief));
        if(alreadyCreated())return;
        const id=nonce||randomUUID();
        db.prepare('insert into plans(id,created_at,body) values(?,?,?)').run(id,new Date().toISOString(),JSON.stringify(plan));
        return write(res,200,{id,...planView(plan)});
      }
      const packingMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/packing(?:\/([a-f0-9-]{36}))?$/);
      if(packingMatch){
        const [,id,itemId]=packingMatch,plan=getPlan(id);
        if(!plan||db.prepare('select id from deleted_plans where id=?').get(id))return write(res,404,{error:'未找到行程'});
        const list=()=>db.prepare('select id,version,body from packing_items where plan_id=? order by rowid').all(id).map(r=>({...JSON.parse(r.body),id:r.id,version:r.version}));
        if(req.method==='GET'&&!itemId)return write(res,200,{items:list()});
        const input=await readJson(req,4000);
        if(req.method==='POST'&&!itemId){
          const value=validatePacking(input,validPlanDates(id));
          if(list().length>=100)return write(res,400,{error:'每段行程最多 100 件物品'});
          db.prepare('insert into packing_items(id,plan_id,version,body) values(?,?,1,?)').run(randomUUID(),id,JSON.stringify(value));
        }else if(['PUT','DELETE'].includes(req.method)&&itemId){
          const row=db.prepare('select version from packing_items where id=? and plan_id=?').get(itemId,id);
          if(!row)return write(res,404,{error:'物品已不存在'});
          if(input.version!==row.version)return write(res,409,{error:'清单已在其他窗口更新，请刷新清单后重试'});
          if(req.method==='DELETE')db.prepare('delete from packing_items where id=? and plan_id=?').run(itemId,id);
          else db.prepare('update packing_items set body=?,version=version+1 where id=? and plan_id=?').run(JSON.stringify(validatePacking(input,validPlanDates(id))),itemId,id);
        }else return write(res,405,{error:'请求方式无效'});
        return write(res,200,{items:list()});
      }
      const dayMedia=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/days\/(\d{4}-\d{2}-\d{2})\/media(?:\/([a-f0-9-]{36}))?$/);
      if(dayMedia){
        const [,id,date,mediaId]=dayMedia,plan=getPlan(id);
        if(!plan)return write(res,404,{error:'未找到路线'});
        if(!validPlanDates(id).includes(date))return write(res,400,{error:'请选择行程内的日期'});
        if(req.method==='GET'&&!mediaId)return write(res,200,{date,media:listDayMedia(id,date)});
        if(req.method==='POST'&&!mediaId){
          await storeMedia(req,'day_media',id,date,()=>{
            if(!validPlanDates(id).includes(date)||db.prepare('select id from deleted_plans where id=?').get(id))throw new Error('行程或日期已变更，请重新打开行程');
          });
          return write(res,200,{date,media:listDayMedia(id,date)});
        }
        if(req.method==='DELETE'&&mediaId){
          const row=db.prepare('select id from day_media where id=? and plan_id=? and day=?').get(mediaId,id,date);
          if(!row)return write(res,404,{error:'当天没有这个文件'});
          fs.rmSync(path.join(dataDir,'entry-media',row.id),{force:true});
          db.prepare('delete from day_media where id=?').run(row.id);
          return write(res,200,{date,media:listDayMedia(id,date)});
        }
        return write(res,405,{error:'请求方式无效'});
      }
      /* 单段路线：旅途里「去下一站怎么走」那一块用。
         只现算这一段、不写库 —— 人在路上换个走法是问路，不是改排程，
         所以不碰 version，也不会撞上「已经在走」的那道锁。 */
      const legMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/leg\/(\d{1,2})$/);
      if(legMatch&&req.method==='GET'){
        const [,id,rawIndex]=legMatch,plan=url.searchParams.get('view')==='confirmed'?getPlan(id):editorPlan(id);
        if(!plan)return write(res,404,{error:'未找到路线'});
        const index=Number(rawIndex),from=plan.stops?.[index-1],to=plan.stops?.[index];
        if(!from||!to)return write(res,400,{error:'这一段还没有地点'});
        const asked=url.searchParams.get('transport')||'';
        const transport=['walking','bicycling','transit','driving','taxi'].includes(asked)
          ?asked:(to.travel?.transport||plan.request?.transport||'walking');
        try{
          const r=await provider().route(from.place,to.place,transport,to.date||plan.request?.date,from.leave);
          return write(res,200,{index,transport:r.transport||transport,switchedFrom:r.switchedFrom||null,
            minutes:r.minutes,distanceKm:r.distanceKm,fare:r.fare??null,source:r.source,fetchedAt:r.fetchedAt,details:r.details||null,
            geometry:thinGeometry(r.geometry)});
        }catch(error){
          return write(res,400,{error:error.message||'这一段暂时查不到路线'});
        }
      }
      /* 九宫格的顺序由人排：接一份完整的 id 列表，只认这一站自己的文件。
         传上来的少了、多了、重复了、混进来别的站的，一律拒 —— 宁可报错也不写乱。 */
      const mediaOrder=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/entries\/([^/]+)\/media-order$/);
      if(mediaOrder){
        if(req.method!=='PUT')return write(res,405,{error:'请求方式无效'});
        const id=mediaOrder[1],plan=getPlan(id);
        if(!plan)return write(res,404,{error:'未找到路线'});
        const placeId=decodeURIComponent(mediaOrder[2]);
        if(!entryPlace(plan,placeId))return write(res,404,{error:'路线中没有这个地点'});
        const input=await readJson(req,40000);
        const ids=Array.isArray(input.ids)?input.ids.map(value=>String(value)):[];
        const current=db.prepare('select id from stop_media where plan_id=? and place_id=? order by sort_order is null, sort_order, created_at, id').all(id,placeId).map(row=>row.id);
        if(ids.length!==current.length||new Set(ids).size!==ids.length||ids.some(mediaId=>!current.includes(mediaId)))
          return write(res,400,{error:'顺序与这一站的文件对不上'});
        const assign=db.prepare('update stop_media set sort_order=? where id=? and plan_id=? and place_id=?');
        db.exec('begin');
        try{ids.forEach((mediaId,index)=>assign.run(index,mediaId,id,placeId));db.exec('commit');}
        catch(error){db.exec('rollback');throw error;}
        return write(res,200,{entries:listEntries(id)});
      }
      /* 走完的一趟 → 弹层一打开就要的那份卡：算好的公里和时长、可选的照片、
         旅途里的记录。假日要联网查，所以只在服务端算，再把整份卡发下去。 */
      const storyCardMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/story-card$/);
      if(storyCardMatch){
        if(req.method!=='GET')return write(res,405,{error:'请求方式无效'});
        const id=storyCardMatch[1],plan=getPlan(id);
        if(!plan)return write(res,404,{error:'未找到路线'});
        const data=await agentService.storyCard({plan,entries:listEntries(id),run:getRun(id)});
        return write(res,200,data);
      }
      /* 走完的一趟 → 两版能发出去的话。模型只读事实卡（plan + 用户记录），
         照片不进 prompt —— 这一版照片只用于排版。 */
      const storyMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/story$/);
      if(storyMatch){
        if(req.method!=='POST')return write(res,405,{error:'请求方式无效'});
        const id=storyMatch[1],plan=getPlan(id);
        if(!plan)return write(res,404,{error:'未找到路线'});
        const input=await readJson(req,8000);
        const data=await agentService.writeStory({plan,entries:listEntries(id),run:getRun(id),feeling:input.feeling,detail:input.detail});
        return write(res,200,data);
      }
      const entriesMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/entries(?:\/([^/]+))?(?:\/(media))?$/);
      if(entriesMatch){
        const id=entriesMatch[1],plan=getPlan(id);
        if(!plan)return write(res,404,{error:'未找到路线'});
        if(req.method==='GET'&&!entriesMatch[2])return write(res,200,{entries:listEntries(id)});
        const placeId=decodeURIComponent(entriesMatch[2]||'');
        // 未到访、已移出日程的旧账目仍可登记退款。不能凭空写入新地点。
        if(!entryPlace(plan,placeId)&&!(req.method==='PUT'&&!entriesMatch[3]&&db.prepare('select 1 from stop_entries where plan_id=? and place_id=?').get(id,placeId)))return write(res,404,{error:'路线中没有这个地点'});
        if(req.method==='PUT'&&!entriesMatch[3]){
          const input=await readJson(req,12000);
          const previous=db.prepare('select note,actual_cost,refund,rating from stop_entries where plan_id=? and place_id=?').get(id,placeId);
          const note=String(input.note??previous?.note??'');
          if(note.length>2000)return write(res,400,{error:'文字不能超过 2000 字'});
          const rawCost=Object.hasOwn(input,'actualCost')?input.actualCost:previous?.actual_cost;
          const actualCost=rawCost===''||rawCost===null||rawCost===undefined?null:Number(rawCost);
          if(actualCost!==null&&(!Number.isFinite(actualCost)||actualCost<0||actualCost>1_000_000||Math.abs(actualCost-Math.round(actualCost*100)/100)>1e-9))return write(res,400,{error:'实际费用需为 0～1000000 元，最多两位小数'});
          const rawRefund=Object.hasOwn(input,'refund')?input.refund:previous?.refund;
          const refund=rawRefund==null||rawRefund===''?null:Number(rawRefund);
          if(refund!=null&&(!Number.isFinite(refund)||refund<0||actualCost==null||refund>actualCost||Math.abs(refund-Math.round(refund*100)/100)>1e-9))return write(res,400,{error:'退款不能超过已付金额，最多两位小数'});
          const rawRating=Object.hasOwn(input,'rating')?input.rating:previous?.rating;
          const rating=rawRating==null||rawRating===''?null:Number(rawRating);
          if(rating!==null&&(!Number.isFinite(rating)||rating<1||rating>5||!Number.isInteger(rating*2)))return write(res,400,{error:'评分需为 1～5 星，支持半星'});
          db.prepare('insert into stop_entries(plan_id,place_id,note,actual_cost,refund,rating,updated_at) values(?,?,?,?,?,?,?) on conflict(plan_id,place_id) do update set note=excluded.note,actual_cost=excluded.actual_cost,refund=excluded.refund,rating=excluded.rating,updated_at=excluded.updated_at').run(id,placeId,note,actualCost,refund,rating,new Date().toISOString());
          return write(res,200,{entries:listEntries(id)});
        }
        if(req.method==='POST'&&entriesMatch[3]==='media'){
          await storeMedia(req,'stop_media',id,placeId);
          return write(res,200,{entries:listEntries(id)});
        }
        return write(res,405,{error:'请求方式无效'});
      }
      const mediaDelete=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/media\/([a-f0-9-]{36})$/);
      if(req.method==='DELETE'&&mediaDelete){
        const row=db.prepare('select id from stop_media where id=? and plan_id=?').get(mediaDelete[2],mediaDelete[1]);
        if(!row)return write(res,404,{error:'文件不存在'});
        fs.rmSync(path.join(dataDir,'entry-media',row.id),{force:true});
        db.prepare('delete from stop_media where id=?').run(row.id);
        /* 这张正好被挑成某座市的封面：一起撤掉，印章退回内置插画，
           不然卡片上会挂一个早就删了的图。 */
        db.prepare('delete from city_covers where media_id=?').run(row.id);
        return write(res,200,{entries:listEntries(mediaDelete[1])});
      }
      if(req.method==='GET'&&url.pathname==='/api/home-photos'){
        const images=db.prepare(`select m.id,m.original_name as name,m.created_at as at from
          (select id,plan_id,original_name,created_at,mime from stop_media
           union all select id,plan_id,original_name,created_at,mime from day_media) m
          join plans p on p.id=m.plan_id left join deleted_plans d on d.id=p.id
          where d.id is null and m.mime like 'image/%'`).all()
          .map(row=>({url:'/api/media/'+row.id,name:row.name,at:row.at}));
        const runs=db.prepare('select r.body from date_runs r join plans p on p.id=r.plan_id left join deleted_plans d on d.id=p.id where d.id is null').all();
        for(const row of runs){
          for(const record of JSON.parse(row.body).records||[]){
            if(/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(record.photoId||'')){
              images.push({url:'/api/photos/'+record.photoId,name:record.placeName||'旅行照片',at:record.at||''});
            }
          }
        }
        images.sort((a,b)=>b.at.localeCompare(a.at)||a.url.localeCompare(b.url));
        return write(res,200,{photos:images});
      }
      const mediaMatch=url.pathname.match(/^\/api\/media\/([a-f0-9-]{36})$/);
      if(req.method==='GET'&&mediaMatch){
        const row=db.prepare('select mime from stop_media where id=? union all select mime from day_media where id=? union all select mime from diary_media where id=?').get(mediaMatch[1],mediaMatch[1],mediaMatch[1]),file=path.join(dataDir,'entry-media',mediaMatch[1]);
        if(!row||!fs.existsSync(file))return write(res,404,{error:'文件不存在'});
        const size=fs.statSync(file).size,range=req.headers.range;
        const headers={'content-type':row.mime,'content-disposition':'inline','cache-control':'private, no-store','x-content-type-options':'nosniff','accept-ranges':'bytes'};
        if(range){
          const m=/^bytes=(\d+)-(\d*)$/.exec(range),start=m?Number(m[1]):NaN,end=m&&m[2]?Number(m[2]):size-1;
          if(!Number.isInteger(start)||start>=size||end<start||end>=size){res.writeHead(416,{'content-range':`bytes */${size}`});return res.end();}
          res.writeHead(206,{...headers,'content-range':`bytes ${start}-${end}/${size}`,'content-length':end-start+1});
          return fs.createReadStream(file,{start,end}).pipe(res);
        }
        res.writeHead(200,{...headers,'content-length':size});return fs.createReadStream(file).pipe(res);
      }
      const detached=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/detach-edit$/);
      if(req.method==='POST'&&detached){
        const id=detached[1];
        if(!runTouched(getRun(id)))return write(res,409,{error:'请从原行程继续编辑'});
        const newId=randomUUID(),draft=revisions.detach(id,newId);
        return write(res,200,editView(newId,draft));
      }
      const runMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/(start|action|record|run)$/);
      if(runMatch) {
        const id=runMatch[1],action=runMatch[2],row=db.prepare('select body from plans where id=?').get(id);
        if(!row)return write(res,404,{error:'未找到路线'});
        const plan=await readScheduledPlan(id,row.body,getRun(id),{persist:req.method==='POST'});
        if(req.method==='GET'&&action==='run')return write(res,200,{id,plan:editView(id,plan),run:getRun(id)});
        if(req.method!=='POST')return write(res,405,{error:'请求方式无效'});
        if(action==='start'){
          if(!canStartPlan(plan))return write(res,400,{error:'当前路线存在冲突，请先调整后再开始'});
          const run=getRun(id)||{status:'active',cursor:0,arrived:false,events:[],records:[],startedAt:new Date().toISOString()};
          saveRun(id,run);return write(res,200,{id,plan:editView(id,plan),run});
        }
        // 等待请求体期间，前一次操作可能已经提交。读取最新游标再校验。
        const actionInput=action==='record'?await readJson(req,3_000_000):await readJson(req);
        let run=getRun(id);
        const newRun=!run;
        if(action==='action'&&newRun)run=implicitRun(plan);
        if(!run)return write(res,400,{error:'路线还有冲突 · 调好才能开始'});
        if(action==='action'){
          const input=actionInput,kind=input.type;
          if(!['arrive','complete','finish','end','skip','swap','shift','extend','leave-early','adjust'].includes(kind))return write(res,400,{error:'不支持这项现场操作'});
          const result=()=>write(res,200,{id,plan:editView(id,plan),run});
          const conflict=error=>write(res,409,{error});
          // 异步重排期间可能已经有人打卡。比较本次重排前的记录，并与新路线一次写入。
          const before=JSON.stringify(newRun?null:run);
          const saveProgress=(next=null)=>{
            if(!next&&!(newRun&&plan.request?.isDraft)){saveRun(id,run);return result();}
            db.exec('begin immediate');
            try{
              if(JSON.stringify(getRun(id))!==before||getPlan(id)?.version!==plan.version){
                db.exec('rollback');
                return conflict('行程已更新，请核对当前站');
              }
              if(next&&kind!=='skip')db.prepare('insert or replace into plan_history(id,version,body) values(?,?,?)').run(id,plan.version,JSON.stringify(plan));
              if(next)Object.assign(plan,next);
              if(newRun&&plan.request?.isDraft)plan.request={...plan.request,isDraft:false};
              savePlan(id,plan);saveRun(id,run);
              db.exec('commit');
            }catch(error){db.exec('rollback');throw error;}
            return result();
          };
          const current=plan.stops[run.cursor];
          const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
          if(run.status==='ended'){
            if(kind==='end'||kind==='finish')return result();
            return conflict('这次出行已结束');
          }
          if((getPlan(id)?.version||1)!==(plan.version||1))return conflict('行程已更新，请重新打开');
          // 离开已保存但响应丢失，重发同一站同一版本的请求只返回已记进度。
          if(kind==='skip'&&input.expectedCursor===run.cursor&&run.events.at(-1)?.type==='skip'&&
             run.events.at(-1).place?.id===input.expectedPlaceId&&run.events.at(-1).fromVersion===input.expectedVersion)return result();
          if(kind==='complete'&&input.expectedCursor===run.cursor-1&&input.expectedVersion===(plan.version||1)&&
             run.events.at(-1)?.type==='complete'&&run.events.at(-1).place?.id===input.expectedPlaceId)return result();
          let stop;
          if(kind==='end'){
            if(input.expectedCursor!=null&&(input.expectedCursor!==run.cursor||input.expectedPlaceId!==current?.place.id||input.expectedVersion!==(plan.version||1)))return conflict('行程已更新，请重新确认');
          }else if(kind!=='swap'||input.expectedCursor!=null){
            try{stop=assertCurrentStop(plan,run,input);}catch(error){return conflict(error.message);}
          }
          if(['arrive','complete','finish','skip','swap'].includes(kind)&&(current?.date||plan.request?.date)>today)return conflict('这一天尚未开始，可以先查看日程和记账');
          if((kind==='skip'||kind==='swap')&&run.arrived)return conflict('已经到达本站，请记下离开时间');
          if(kind==='complete'||kind==='finish'){
            const arrival=run.events.findLast(e=>e.type==='arrive'&&e.place?.id===stop.place.id);
            if(!run.arrived||!arrival)return conflict('请先记录到达，再记下离开');
            if(input.expectedArrivalAt&&input.expectedArrivalAt!==arrival.at)return conflict('到达记录已更新，请重新查看本站');
            run.events.push({type:'complete',place:stop.place,date:stop.date,visit:arrival.visit||visitContext(plan,stop.place),at:new Date().toISOString()});
            run.cursor++;run.arrived=false;
          }
          if(kind==='end'||kind==='finish'){
            run.status='ended';run.endedAt=new Date().toISOString();run.endedBy='manual';
            return saveProgress();
          }
          /* 换一处只认当前站：现场的人站在门口，换的只能是眼下这一处。
             换过去之后游标不动 —— 新站就在这个位置，接着按「已到达」就行。 */
          if(kind==='swap'){
            const at=Number.isInteger(Number(input.index))?Number(input.index):run.cursor;
            if(at!==run.cursor)return write(res,409,{error:'只能换眼下这一站'});
            const target=plan.stops[at];
            if(!target)return write(res,400,{error:'这一站已经不存在了，刷新后再试'});
            if(!input.place?.id||!input.place?.name)return write(res,400,{error:'请选择要换过去的地点'});
            if(stopAnchor(target)?.type==='natural')return write(res,400,{error:'住宿和跨城交通是天然锚点，换不了'});
            let next;
            try{next=await editPlan(plan,{type:'replace',index:at,value:input.place,duration:target.duration},provider());}
            catch(error){return write(res,400,{error:error.message});}
            /* 换过来的这一站按此刻站住：原来那张表是上午排的，人已经在这儿了。
               守时 / 锁定的站不挪（reanchorDelay 里判过），挪不动也不会报错 —— 
               排不进去会以冲突的形式出现在行程里，那是实情。 */
            const nowClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());
            const nowHM=nowClock.split(':');
            const gap=reanchorDelay(next.stops?.[at],{
              now:Number(nowHM[0])*60+Number(nowHM[1]),
              today:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
              lock:lockLevel(next.stops?.[at]?.place)
            });
            if(gap){
              try{next=await editPlan(next,{type:'delay',index:at,value:gap},provider());}
              catch{/* 挪不过去就按原表走，别把已经换好的那一处回滚掉 */}
            }
            /* 旧的那一处不是「删掉」，是「没去成」：它还留在这一站的备选里，
               回忆里也还能说清这一趟原本要去哪儿。
               记下这一站原本属于哪一天（date）：夜里翻到明天那一页把人换掉时，
               这一行要落在明天那张卡上，而不是今天 —— at 只说明「什么时候改的」。 */
            run.events.push({type:'missed',place:target.place,replacedBy:input.place.name,date:target.date||plan.request?.date||null,at:new Date().toISOString()});
            run.arrived=false;
            return saveProgress(next);
          }
          if(kind==='arrive'){
            if(!run.arrived){run.events.push({type:'arrive',place:stop.place,date:stop.date||plan.request?.date,visit:visitContext(plan,stop.place),at:new Date().toISOString()});run.arrived=true;}
          }else if(kind==='shift'||kind==='extend'||kind==='leave-early'){
            // 现场多待 / 提前离开：把这一站的停留时间改掉，editPlan 会重排后面所有站点。
            // shift 接受任意分钟数（extend/leave-early 是旧的两个固定档位，保留兼容）。
            const minutes=kind==='extend'?30:kind==='leave-early'?-15:Number(input.minutes);
            if(!Number.isInteger(minutes)||minutes===0||minutes<-120||minutes>240)return write(res,400,{error:'请填写停留时间的调整分钟数：-120～240 之间，不含 0'});
            const duration=stop.duration+minutes;
            if(duration<30)return write(res,400,{error:`这一站最少要留 30 分钟，最多只能提前 ${stop.duration-30} 分钟`});
            if(duration>180)return write(res,400,{error:`这一站最长留 180 分钟，最多还能多待 ${180-stop.duration} 分钟`});
            const next=await editPlan(plan,{type:'duration',index:run.cursor,value:duration},provider());
            run.events.push({type:'shift',place:stop.place,minutes,at:new Date().toISOString()});
            return saveProgress(next);
          }else if(kind==='adjust'){
            /* 到店 / 离开的微调（旅途中点时间卡进入）。
               leave = 这一站待多久，arrive = 到店比计划早/晚多少。
               不限当前站：看见明天那站要改也该改得动 —— 游标不动，只重排时间。 */
            const index=Number(input.index);
            if(!Number.isInteger(index)||index<0||index>=plan.stops.length)return write(res,400,{error:'请选择有效的路线项目'});
            const minutes=Number(input.minutes);
            if(!Number.isInteger(minutes)||minutes===0)return write(res,400,{error:'请填写调整分钟数，不能是 0'});
            if(minutes<-240||minutes>240)return write(res,400,{error:'一次最多调整 240 分钟'});
            const target=plan.stops[index],arrive=input.field==='arrive';
            let edit;
            if(arrive){
              const value=Math.round(Number(target.place.delay)||0)+minutes;
              if(value<-240||value>240)return write(res,400,{error:'到店时间最多前后偏移 240 分钟'});
              edit={type:'delay',index,value};
            }else{
              const value=target.duration+minutes;
              if(value<30)return write(res,400,{error:`这一站最少要留 30 分钟，最多只能提前 ${target.duration-30} 分钟`});
              if(value>180)return write(res,400,{error:`这一站最长留 180 分钟，最多还能多待 ${180-target.duration} 分钟`});
              edit={type:'duration',index,value};
            }
            const next=await editPlan(plan,edit,provider());
            run.events.push({type:'adjust',field:arrive?'arrive':'leave',place:target.place,minutes,at:new Date().toISOString()});
            return saveProgress(next);
          }else if(kind==='skip'){
            const next=await editPlan(plan,{type:'remove',index:run.cursor},provider());
            run.events.push({type:'skip',place:stop.place,date:stop.date||plan.request?.date,fromVersion:plan.version||1,at:new Date().toISOString()});
            run.arrived=false;
            return saveProgress(next);
          }
          return saveProgress();
        }
        if(action==='record'){
          const input=actionInput;
          if(run.status==='ended')return write(res,400,{error:'这次出行已结束'});
          const note=String(input.note||'').trim().slice(0,500);
          let photoId=null;
          if(input.imageData){
            const match=String(input.imageData).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
            if(!match)throw new Error('照片格式仅支持 JPEG、PNG 或 WebP');
            const bytes=Buffer.from(match[2],'base64');
            if(bytes.length>2_000_000)throw new Error('照片不能超过 2 MB');
            photoId=randomUUID()+'.'+({jpeg:'jpg',png:'png',webp:'webp'}[match[1]]);
            const photoDir=path.join(dataDir,'photos');fs.mkdirSync(photoDir,{recursive:true});
            fs.writeFileSync(path.join(photoDir,photoId),bytes);
          }
          if(!note&&!photoId)throw new Error('请写一句话或选择照片');
          const place=resolveRecordPlace(plan,run,input.placeId);
          const record={id:randomUUID(),placeId:place?.id||null,placeName:place?.name||'本次约会',note,photoId,at:new Date().toISOString()};
          run.records.push(record);saveRun(id,run);return write(res,200,{id,plan:editView(id,plan),run});
        }
      }
      const photoMatch=url.pathname.match(/^\/api\/photos\/([a-f0-9-]{36}\.(?:jpg|png|webp))$/);
      if(req.method==='GET'&&photoMatch){
        const file=path.join(dataDir,'photos',photoMatch[1]);
        if(!fs.existsSync(file))return write(res,404,{error:'照片不存在'});
        const ext=path.extname(file),mime={'.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'}[ext];
        res.writeHead(200,{'content-type':mime,'cache-control':'no-store','x-content-type-options':'nosniff'});return res.end(fs.readFileSync(file));
      }
      const ticketImport=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/tickets$/);
      if(ticketImport&&req.method==='POST'){
        const id=ticketImport[1],input=await readJson(req,60000),row=editRow(id);
        if(!row)return write(res,404,{error:'未找到这趟行程'});
        const old=JSON.parse(row.body);
        if(runTouched(getRun(id)))return write(res,409,{error:'这趟已经在走了，无法插入车票'});
        if(old.version!==input.version)return write(res,409,{error:'行程已变化，请重新打开并核对车票'});
        const {next,date,alerts}=await importTickets(old,input.tickets,provider());
        if(runTouched(getRun(id)))return write(res,409,{error:'行程已开始，未写入车票'});
        revisions.save(id,row,next,{focusDate:date});
        return write(res,200,{...editView(id,next),ticketDate:date,ticketAlerts:alerts});
      }
      const editMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/(edit|undo)$/);
      if(req.method==='POST'&&editMatch) {
        const id=editMatch[1],row=editRow(id);
        if(!row) return write(res,404,{error:'未找到路线'});
        const old=JSON.parse(row.body),input=await readJson(req,128000);
        /* 锁的是「已经发生过的事」，不是「这条记录存不存在」。
           一进「旅途」就有一条记录（人已经在路上了），那时排程仍该改得动；
           只有按下过「逛完了 / 不去了」、打过卡、留过记录，写下的东西才不容再改。
           「当天备注」永远例外：它是记录，不是排程，行程结束后还得能补。 */
        const noteOnly=editMatch[2]==='edit'&&input?.type==='workspace'&&input.action==='day'
          &&Object.keys(input.value||{}).length>0&&Object.keys(input.value).every(key=>key==='note');
        const frozen=runTouched(getRun(id));
        if(frozen&&!noteOnly) return write(res,409,{error:'这一趟已经在走了，剩下的站请在「旅途」里调整'});
        if(input.version!==(old.version||1)) return write(res,409,{error:'路线已更新，请刷新后再修改'});
        let next,undoVersion;
        if(editMatch[2]==='undo') {
          const previous=db.prepare('select version,body from plan_history where id=? order by version desc limit 1').get(id);
          if(!previous) return write(res,400,{error:'没有可撤销的修改'});
          next={...await recoverBackupPlacement(JSON.parse(previous.body)),version:old.version+1};
          if(editRow(id)?.body!==row.body||runTouched(getRun(id)))return write(res,409,{error:'路线已更新，请刷新后再修改'});
          undoVersion=previous.version;
        } else {
          next=frozen?editFrozenDayNotes(old,input):await editPlan(await recoverBackupPlacement(old),input,provider());
          if(!frozen&&input.type==='workspace'&&input.action==='addMany'&&input.outingBrief&&next.workspace&&old.workspace)
            Object.assign(next,retainBriefs(old.outingBriefs,next.workspace,input.outingBrief,old.workspace));
          if(editRow(id)?.body!==row.body)return write(res,409,{error:'路线已更新，请刷新后再修改'});
          if(!frozen&&runTouched(getRun(id))){
            if(!noteOnly)return write(res,409,{error:'路线已更新，请刷新后再修改'});
            next=editFrozenDayNotes(old,input);
          }
        }
        const focusDate=[input.action==='reorderDay'?input.targetDate:input.date,input.value?.date,input.focusDate].find(date=>date&&tripDates(next.request).includes(date));
        assertTicketLocks(old,next,editMatch[2]==='undo'?{type:'undo'}:input);
        revisions.save(id,row,next,{undoVersion,focusDate,live:runTouched(getRun(id))});
        return write(res,200,editView(id,next));
      }
      /* 备选：这一站还能换成什么。
         - GET    /backups?index=  搜附近同类，并把「换过去要付什么代价」一起算好交出去 ——
                                   代价必须在按下之前看得见，不能等换完了再让人发现时间被拿走。
                                   必去 / 锁定点位也允许搜：要不要备一处由用户说了算。
         - POST   /backups          把一处存进这一站的备选（刷新页面、关掉面板都还在）
         - DELETE /backups          从备选里去掉一处
         - POST   /swap             换一处；一次可以带多组 items —— 统一算、统一落库、version 只 +1，
                                   否则第二组会被版本号挡掉（每次编辑 version 都会 +1）。 */
      /* 换过去的代价。跟 /swap 的 preview 用的是同一套判据（swapImpact + stayBudget），
         所以列表上写的那句和真换完发生的必须是同一件事。 */
      function costText(impact,budget){
        const lines=[],delayed=(impact?.delayed||[]).filter(row=>row.minutes>0),name=value=>String(value||'').replace(/^示例·/,'');
        if(delayed.length)lines.push('后面顺延：'+delayed.map(row=>name(row.name)+' 晚 '+row.minutes+' 分').join('、'));
        if(budget&&Number.isFinite(budget.minutes))lines.push(budget.minutes<0?`到「${name(budget.name)}」会晚 ${-budget.minutes} 分钟`:`到「${name(budget.name)}」之前还有 ${budget.minutes} 分钟余量`);
        for(const text of (impact?.conflicts||[]).slice(0,2))lines.push(text);
        if(!lines.length)lines.push('后面几站不受影响');
        const conflicts=(impact?.conflicts||[]).some(text=>/无法在指定|超过|冲突|晚于|赶不上/.test(text));
        return {lines,blocked:conflicts||Boolean(budget&&Number.isFinite(budget.minutes)&&budget.minutes<0)};
      }
      async function backupCost(plan,index,item,p){
        try{
          const next=await editPlan(plan,{type:'replace',index,value:item,duration:Number(item.duration)||60},p);
          const text=costText(swapImpact(plan,next,index),stayBudget(next,index));
          return {...text,begin:next.stops[index]?.begin||'',leave:next.stops[index]?.leave||''};
        }catch(error){return {lines:['这一处换不过去：'+error.message],blocked:true,failed:true};}
      }
      const swapMatch=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})\/(backups|swap|backup-combo)$/);
      if(swapMatch&&['GET','POST','DELETE'].includes(req.method)) {
        const id=swapMatch[1],row=editRow(id);
        if(!row)return write(res,404,{error:'未找到路线'});
        const plan=await readScheduledPlan(id,row.body,getRun(id));
        /* 几处可换的站能不能同时换掉，还不碰到旁边不能动的站。
           这里不认「第几站」：一站能不能换由它自己的档位决定，
           用户把第 1 站设成普通点位、把第 4 站设成守时点位，也照样算得对。
           全在本地用坐标估，不调地图 —— 粗筛负责「先挑出值得算的几组」，
           真时间仍以换站时的代价清单为准。 */
        if(swapMatch[2]==='backup-combo'){
          const stops=plan.stops||[];
          const free=stops.map((stop,index)=>(canSwap(stop)&&!timeLocked(stop)?index:-1)).filter(index=>index>=0);
          const runs=[];
          for(const index of free){
            const last=runs.at(-1);
            if(last&&index===last.at(-1)+1&&stops[index].date===stops[last.at(-1)].date)last.push(index);else runs.push([index]);
          }
          const transport=plan.request?.transport||'transit';
          const out=runs.map(indexes=>{
            const candidates={};
            for(const index of indexes)candidates[index]=plan.backups?.[stops[index].place.id]||[];
            const combo=shortlistCombos(plan,{indexes,candidates,transport})||{window:null,options:[],reason:'算不出这一段的窗口'};
            return {
              indexes,
              station:`第 ${indexes[0]+1}${indexes.length>1?`—${indexes[indexes.length-1]+1}`:''} 站`,
              window:combo.window,
              options:combo.options,
              reason:combo.reason||'',
            };
          });
          return write(res,200,{runs:out,transport});
        }
        const currentVersion=version=>version===(plan.version||1)
          &&editRow(id)?.body===row.body&&!runTouched(getRun(id));
        if(swapMatch[2]==='backups'){
          if(req.method==='GET'){
            const index=Number(url.searchParams.get('index')),stop=plan.stops?.[index];
            if(!stop)return write(res,400,{error:'请选择有效的站点'});
            const natural=stopAnchor(stop)?.type==='natural';
            if(natural)return write(res,400,{error:`${stop.place.category==='lodging'?'住宿':'跨城交通'}是天然锚点，不能换。`});
            if(!Array.isArray(stop.place.location))return write(res,400,{error:'这一站没有坐标，用「更换地点」自己搜'});
            /* 拿这一站自己的高德类别码去搜，再逐条验一遍是不是同一家族 ——
               只按 category 搜，住宿会被当成 activity，备选就变成教堂、公园、健身房。 */
            /* 同类的找完了还想看看别的：列表末尾那颗「看看其他类型」带 any=1 回来，
               放开家族这一道闸，但仍然排除已经在行程里的、和脚下是同一处的。 */
            const any=url.searchParams.get('any')==='1';
            const types=any?'':similarTypes(stop.place);
            if(!types&&!any)return write(res,400,{error:'看不出这一站属于哪一类，没法找同类；用「更换地点」自己搜一个。'});
            const p=provider(),found=await p.nearby({location:stop.place.location},3,types||null,20);
            const stored=plan.backups?.[stop.place.id]||[];
            const used=new Set([plan.request?.origin?.id,...plan.stops.map(stop=>stop.place.id),...stored.map(item=>item.place?.id)].filter(Boolean)),seen=new Set(),out=[];
            for(const item of found){
              if(!item?.location||used.has(item.id)||seen.has(item.id))continue;
              if(!any&&!isSimilar(stop.place,item))continue;
              /* 同一处地方的分区 / 摩天轮 / 停车场不算备选 —— 「广州塔C区」换过去还是广州塔。 */
              if(looksLikeSameSpot(stop.place,item))continue;
              seen.add(item.id);
              const km=haversine(stop.place.location,item.location),hours=hoursForDate(item,stop.date||plan.request.date);
              const {photos,...place}=item;
              out.push({...place,distanceKm:+km.toFixed(2),walkMinutes:Math.max(3,Math.round(km/4*60)),hoursText:hours.text||'',windows:hours.windows||null});
            }
            out.sort((a,b)=>a.distanceKm-b.distanceKm);
            const items=[];
            /* 顺序算代价：一次附近搜索已经要花钱，三个候选再并发重排容易撞上地图限流。 */
            for(const item of out.slice(0,3))items.push({...item,cost:await backupCost(plan,index,item,p)});
            return write(res,200,{items,stored,family:familyLabel(stop.place),any});
          }
          if(runTouched(getRun(id)))return write(res,409,{error:'这一趟已经在走了，备选只能在编排页改'});
          if(req.method==='POST'){
            const input=await readJson(req,20000);
            const at=Number(input.index);
            if(!plan.stops?.[at])return write(res,400,{error:'请选择有效的站点'});
            if(!currentVersion(input.version))return write(res,409,{error:'路线已更新，请刷新后再修改'});
            let next;
            try{next=putBackup(plan,at,input.place);}
            catch(error){return write(res,400,{error:error.message});}
            revisions.save(id,row,next);
            return write(res,200,editView(id,next));
          }
          const placeId=String(url.searchParams.get('placeId')||'');
          const index=Number(url.searchParams.get('index'));
          if(!plan.stops?.[index]||!placeId)return write(res,400,{error:'请选择要去掉的备选'});
          if(!currentVersion(Number(url.searchParams.get('version'))))return write(res,409,{error:'路线已更新，请刷新后再修改'});
          const next=dropBackup(plan,index,placeId);
          revisions.save(id,row,next);
          return write(res,200,editView(id,next));
        }
        if(runTouched(getRun(id)))return write(res,409,{error:'这一趟已经在走了，剩下的站在「旅途」里用「换一处」'});
        const input=await readJson(req,120000);
        const rows=Array.isArray(input.items)
          ?input.items
          :(input.place&&typeof input.place==='object'?[{index:Number(input.index??url.searchParams.get('index')??0),place:input.place,duration:input.duration}]:[]);
        if(!rows.length)return write(res,400,{error:'请选择要换过去的地点'});
        const p=provider();
        for(const row of rows)row.place=await completePlace(row.place,p);
        let next;
        try{
          next=rows.length===1
            ?await editPlan(plan,{type:'replace',index:Number(rows[0].index),value:rows[0].place,...(Number.isInteger(Number(rows[0].duration))?{duration:Number(rows[0].duration)}:{})},p)
            :await editPlan(plan,{type:'replaceMany',value:rows.map(row=>({index:Number(row.index),place:row.place,duration:row.duration}))},p);
        }catch(error){return write(res,400,{error:error.message});}
        const lead=Number(rows[0].index),impact=swapImpact(plan,next,lead),budget=stayBudget(next,lead);
        if(!input.apply)return write(res,200,{preview:{impact,budget,begin:next.stops[lead]?.begin,leave:next.stops[lead]?.leave,duration:next.stops[lead]?.duration},cost:costText(impact,budget)});
        if(!currentVersion(input.version))return write(res,409,{error:'路线已更新，请刷新后再修改'});
        revisions.save(id,row,next);
        return write(res,200,{...editView(id,next),impact});
      }
      const match=url.pathname.match(/^\/api\/plans\/([a-f0-9-]{36})$/);
      if(req.method==='GET'&&match) {
        const confirmed=url.searchParams.get('view')==='confirmed',row=confirmed?revisions.confirmed(match[1]):editRow(match[1]);
        const editing=!confirmed&&!!revisions.pending(match[1])&&!runTouched(getRun(match[1]));
        if(!row)return write(res,404,{error:'未找到路线'});
        let plan=await readScheduledPlan(match[1],row.body,getRun(match[1]),{persist:!editing});
        if(!plan)return write(res,404,{error:'未找到路线'});
        if(!editing&&plan.mode==='sample'&&(plan.plannerVersion||0)<3&&plan.request&&Array.isArray(plan.stops)&&!getRun(match[1])){
          const places=plan.stops.map(stop=>stop.place.source==='manual'&&!stop.place.categoryConfirmed?{...stop.place,category:'activity',categoryConfirmed:false}:stop.place);
          plan={...await schedule(plan.request,places,createProvider({key:''})),version:plan.version||1};
          savePlan(match[1],plan);
        }
        return write(res,200,editView(match[1],plan));
      }
      if(req.method==='GET'&&files[url.pathname]) {
        const file=path.join(root,'public',files[url.pathname]);
        const type=types[path.extname(file)];
        // 页面/样式/脚本的请求记一行，用来分辨「浏览器到底有没有重新取」：
        // 只点标签切换视图时不会重新拉 css，日志里就看不到对应的 css 请求。
        if(url.pathname==='/'||/\.(css|js)$/.test(url.pathname)) {
          console.log('[static]',new Date().toTimeString().slice(0,8),url.pathname+(url.search||''),'| ua='+String(req.headers['user-agent']||'').slice(0,52));
        }
        let body=fs.readFileSync(file,type.startsWith('text/')?'utf8':undefined);
        /* 二进制那一支（模型、wasm 之类）不能跟页面脚本一个待遇。
           页面脚本走 no-store 是为了「改完刷新立刻生效」，代价是每次重取；
           一个模型动辄十几兆，每次进页面都重下等于把移动网络当本地盘用。
           所以只对这一支给长缓存 + ETag：文件名不带内容指纹（ESM 里也不方便塞 ?v=），
           换文件时改文件名，缓存自然分开。
           顺手带上 content-length —— 分块传输会让「还要下载多少」无从得知，
           加载态只能一直转圈。 */
        if(url.pathname.startsWith('/vendor/')&&!type.startsWith('text/')) {
          const stat=fs.statSync(file);
          const etag=`"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
          if(req.headers['if-none-match']===etag) {
            res.writeHead(304,{'etag':etag,'cache-control':'private, max-age=2592000'});
            return res.end();
          }
          res.writeHead(200,{'content-type':type,'content-length':body.length,'etag':etag,
            'cache-control':'private, max-age=2592000','x-content-type-options':'nosniff',
            'cross-origin-resource-policy':'same-origin'});
          return res.end(body);
        }
        // 给 index.html 里的 css/js 引用自动挂上「文件修改时间」版本号。
        // 调样式时经常遇到「改完刷新还是老样子」—— 那是浏览器把 css/js 缓住了。
        // 让 URL 随文件内容变化，缓存自然失效，不用再教人硬刷新。
        if(url.pathname==='/'&&typeof body==='string') {
          body=body.replace(/(href|src)="\/([\w./-]+\.(?:css|js))"/g,(whole,attr,rel)=>{
            try {
              const target=files['/'+rel];
              if(!target) return whole;
              const stamp=fs.statSync(path.join(root,'public',target)).mtimeMs.toFixed(0);
              return attr+'="/'+rel+'?v='+stamp+'"';
            } catch { return whole; }
          });
        }
        return write(res,200,body,type);
      }
      write(res,404,{error:'页面不存在'});
    } catch(error) {
      const badInput=/共同经历|住宿|退房|入住|日期|档案|人数|请求|请选择|时间范围|开始时间|结束时间|停留时间|通勤时间|通勤方式|预算|交通方式|缺少|地点|文件|图片|视频|文字/.test(error.message);
      /* 带上 `code` 才分得清「读不到，可以转付费」和「这条链接没救」 ——
         两者都长成一句中文报错，界面只靠 status 猜不出来。 */
      write(res,error.status||(badInput?400:502),{error:error.message,...(error.code?{code:error.code}:{})});
    }
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const port=Number(env.PORT||4275);
  createServer().listen(port,'127.0.0.1',()=>console.log(`任我行运行在 http://127.0.0.1:${port}`));
}
