import {isAmapPhoto} from '../photo-url.js';
import {changesCompany} from './outing-input.js';
import {mentionsCompanion,usablePersonalNote} from './personal-scope.js';
import {localStart} from './local-start.js';
import {randomUUID, env as processEnv} from '#runtime';
import {ToolLoopAgent,generateText,isStepCount,tool} from 'ai';
import {createConfiguredModel,modelSettings,configForTurn} from './model.js';
import {createWeatherProvider,chinaDate,homeForecast,simpleForecastQuery} from './weather.js';
import {createSocialProvider,publishedAtFromUrl,isoTime} from './social.js';
import {tavily} from '@tavily/core';
import {z} from 'zod';
import {createAgentConfig} from './config.js';
import {createTravelTools,updateSessionNotes,compactPlace,schedulingInstructions,backupOptions} from './tools.js';
import {buildTravelInstructions,buildCapabilityLine,weatherInstructions} from './prompts.js';
import {adoptPendingDay} from './adopt-day.js';
import {turnPolicy,plannedStart,memoryIntent} from './turn-intent.js';
import {briefFor,outingBrief} from './outing-brief.js';
import {createMemory,previewNotes} from './memory.js';
import {resolveTransitPreference} from './transit-intent.js';
import {interestLabels,preferencesBrief} from '../interests.js';
import {buildPurposeInstructions} from './travel-purpose.js';
import {readFoodBudget} from './food-budget.js';
import {seasonLine} from './season.js';
import {buildAnchor} from './anchor.js';
import {buildFollowUps} from './followups.js';
import {createTravelReference} from './travel-reference.js';
import {runInspirationChat} from './inspiration.js';
import {singleStopChange,publicAnswer,forecastEvidence,groundForecast,groundAction,groundHours} from './turn-evidence.js';
import {guardAnswer} from './guard.js';
import {assertTicketLocks} from '../ticket-guards.js';
import {workspaceFromPlan,buildWorkspacePlan} from '../workspace.js';
import {putBackup} from '../backup-store.js';
import {tripDates} from '../trip.js';
import {resolveSource,expandShortUrl,extractPoints,groundPoints,buildCards,applyGrounding} from '../notes.js';
import {readPage} from '../webnote.js';
import {readXhsWeb} from '../xhsweb.js';
import {validateCard} from '../inspiration.js';
import {visitedStoryStops,buildFactCard,buildNotes,readInput,writeFromCard,listPhotos,listFallbackPhotos} from '../story.js';
import {cleanAnalysisPoints,pointsText} from '../analysis-points.js';
/* 粘正文时没有标题，取第一行前 24 字当标题 —— 卡片上要有个名字，
   不然一眼看不出这张卡是从哪篇看来的。 */
const firstLine=text=>String(text||'').trim().split(/\n+/)[0].replace(/\s+/g,' ').slice(0,24);
const problem=(message,status=400)=>Object.assign(new Error(message),{status});
/* 提示里出现的日期一律写成「9月30日」：接口里是 2026-09-30，但用户看到的是页面上的写法。 */
const dayText=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));return m?`${Number(m[2])}月${Number(m[3])}日`:String(value||'')};
// 临时停用本人的偏好，不删档，也不影响这趟已经锁定的安排。
const skipPersonal=text=>
 /我(?:本人)?(?:这次|这趟)?(?:不同行|不参与|不参加|不跟着去|不陪同|不一起去|不去)(?:了)?(?=[，,。！!?？\s]|$)/.test(text)
 ||/(?:(?:别|不再|不用|不要|不必|无需|不)(?:再|去)?(?:参考|考虑|使用|沿用|采纳|按|看|带上|套用|用)|忽略|撇开|抛开)[^，。！？,!?]{0,14}(?:口味|喜好|记忆|兴趣|习惯|偏好|以前的推荐|历史记录)/.test(text);
function homeTaste(interests){
 // 只发送应用词表里的标签。用户没有声明独自出行时，不自行推定人数。
 const labels=interestLabels(interests).map(group=>group.label+'：'+group.items.join('、'));
 if(!labels.length)return '';
 return '本人勾选的兴趣（不代表同行人）：'+labels.join('。')+'。先满足本轮要求与已知禁忌，同等合适再按兴趣取舍。不要把兴趣当成必去项。';
}

export function createAgentService({db,dataDir,getPlan,revisions,getRun,getReviewEntries=()=>({}),provider,modelFactory,researchFactory,socialFetch,weatherFetch,xhsReader=readXhsWeb,holidaySource=null,env=processEnv}){
 // 会话文字仍可查看，已移除的条目不再随模型的隐藏上下文发出。
 const revoked=new Map();
 function scrub(session,notes){
  if(!notes?.length)return;
  for(const field of ['context','localNotes'])if(session[field])session[field]=session[field].filter(note=>!notes.includes(note));
  session.turns=(session.turns||[]).filter(turn=>!notes.some(note=>JSON.stringify(turn).includes(note)));
 }
 const travelReference=createTravelReference(db);
 const memory=createMemory(db,{onRemove(scope,notes){
  const rows=scope==='personal'?db.prepare('select id,body from agent_sessions').all():
   db.prepare('select id,body from agent_sessions where plan_id=?').all(scope.slice(5));
  for(const row of rows){
   const session=JSON.parse(row.body);
   scrub(session,notes);
   const body=JSON.stringify(session);
   if(body!==row.body)db.prepare('update agent_sessions set body=? where id=?').run(body,row.id);
   if(active.has(row.id))revoked.set(row.id,[...(revoked.get(row.id)||[]),...notes]);
  }
 }});
 // 暂停不擦除用户可见历史，也不删除任何独立的本趟要求。
 const pausedNotice='这条偏好已暂停。需要继续参考时，可以在「个人 → 助手记住了什么」里恢复。';
 const conflictsWithPause=(change,paused)=>change?.scope==='personal'&&change.add.length>0&&
  [...change.add,...change.remove].some(n=>paused.includes(n));
 const containsPaused=(text,paused)=>typeof text==='string'&&paused.some(note=>text.includes(note));
 const tripScope=s=>'trip:'+s.planId;
 // 旧会话存的是完整快照。共享记录存在时（包括删空后的记录）不可从快照回填。
 const localNotes=s=>s.localNotes??(memory.has(tripScope(s))?[]:s.context||[]);
 const contextFor=s=>[...new Set([...memory.list(tripScope(s)),...localNotes(s)])];
 const config=createAgentConfig(dataDir,env),active=new Map(),weather=createWeatherProvider({fetchImpl:weatherFetch});
 db.exec('create table if not exists social_usage(at text not null)');
 const social=createSocialProvider({getKey:()=>config.get().tikhubKey,fetchImpl:socialFetch,reserve:()=>{const today=new Date().toISOString().slice(0,10),n=db.prepare('select count(*) n from social_usage where at>=?').get(today).n;if(n>=20)throw Object.assign(Error('今日 TikHub 请求已达 20 次上限，明日再试'),{safeSocial:true});db.prepare('insert into social_usage(at) values(?)').run(new Date().toISOString());}});
 db.exec('create table if not exists agent_sessions(id text primary key,plan_id text not null,updated_at text not null,body text not null)');
 const save=s=>{scrub(s,revoked.get(s.id));s.updatedAt=new Date().toISOString();db.prepare('insert into agent_sessions(id,plan_id,updated_at,body) values(?,?,?,?) on conflict(id) do update set updated_at=excluded.updated_at,body=excluded.body').run(s.id,s.planId,s.updatedAt,JSON.stringify(s));};
 const read=id=>{const row=db.prepare('select body from agent_sessions where id=?').get(id);if(!row)throw problem('会话不存在',404);return JSON.parse(row.body);};
 function accessible(id){const p=getPlan(id);if(!p||db.prepare('select id from deleted_plans where id=?').get(id))throw problem('行程不存在或已删除',404);return {...p,id};}
 function profiles(){return db.prepare('select body from relationships order by rowid desc').all().map(row=>{const r=JSON.parse(row.body);return {id:r.id,name:r.name,kind:r.kind,relation:r.relation,likes:r.likes||'',avoid:r.avoid||''};});}
 /* 这个人在「我的空间 → 兴趣偏好」里勾的那几样（见 lib/interests.js）。
    读不到就当没填：偏好是加分项，不能让一次读库失败把整轮问答拖垮。 */
 function interestsNow(){
  try{const row=db.prepare("select body from profile where id='me'").get();return row?JSON.parse(row.body).interests||null:null;}catch{return null;}
 }
 /* 影视取景地里点过「感兴趣」的那几处（写进 wishes 表，source='film'）。
    它只是加分项：顺路时优先看一眼，不为它绕路，也不把它说成「已确认在这里取景」以外的事。 */
 function filmWishes(){
  try{return db.prepare("select name,city,reason from wishes where source='film' order by created_at desc limit 20").all();}catch{return [];}
 }
 function syncReferences(s,plan){
  const available=new Set(profiles().map(p=>p.id));
  const auto=[...new Set([...(plan.request.companions||[]),...workspaceFromPlan(plan).days.flatMap(d=>d.companions||[])].map(p=>p.id))].filter(id=>available.has(id));
  const previous=s.autoProfileIds||[],excluded=s.excludedProfileIds||[];
  s.profileIds=[...new Set([...(s.profileIds||[]).filter(id=>available.has(id)&&(!previous.includes(id)||auto.includes(id))),...auto.filter(id=>!excluded.includes(id))])];
  s.autoProfileIds=auto;s.excludedProfileIds=excluded.filter(id=>available.has(id));
 }
 function references(id,input){
  const s=read(id),plan=accessible(s.planId);if(active.has(id))throw problem('请等待本轮完成后修改引用',409);
  const available=new Set(profiles().map(p=>p.id));
  if(!Array.isArray(input.profileIds)||input.profileIds.length>60||input.profileIds.some(id=>typeof id!=='string'||!available.has(id)))throw problem('引用的档案已失效，请重新打开助手');
  syncReferences(s,plan);s.profileIds=[...new Set(input.profileIds)];s.excludedProfileIds=s.autoProfileIds.filter(id=>!s.profileIds.includes(id));save(s);return view(s);
 }
 /* 每条回复末尾那几枚「下一句」由本地状态算出，不花一次模型调用。
     算在轮次结束时存下来，而不是每次轮询现算 —— 否则同一轮里刷一次变一次。
     点过的句子（文案逐字相同）七天内不再给，靠这一点判断用户是点的那一枚。 */
 function refreshFollowUps(s,plan,run){
  const prev=(s.followUps?.items||[]).map(x=>x.id);
  const sent=(s.followUpsSent||[]).filter(x=>Date.now()-Date.parse(x.at)<7*86400000).map(x=>x.text);
  let items=[];
  try{
   items=buildFollowUps({plan,run,profiles:profiles().filter(p=>(s.profileIds||[]).includes(p.id)),capability:{search:Boolean(config.get().searchKey),social:Boolean(config.get().tikhubKey)},proposal:s.proposal?{applied:Boolean(s.proposal.applied)}:null,weatherSeen:Boolean((s.weather||[]).length||(s.history||[]).some(m=>(m.weather||[]).length)),sourcesCount:(s.sources||[]).length,sent,prev});
  }catch{items=[];}
  s.followUps={items};
  return items;
 }
 /* 采用之后行程变了、草稿也标了已采用，建议行要跟着重算。 */
 const doneView=s=>{refreshFollowUps(s,accessible(s.planId),getRun(s.planId));save(s);return view(s);};
 function view(s){return {lastCompletedRequest:s.completedRequests?.at(-1)||null,planStale:Boolean(s.planStale),followUps:active.has(s.id)?[]:(s.followUps?.items||[]),referenceProfiles:profiles().filter(p=>(s.profileIds||[]).includes(p.id)),profileIds:s.profileIds||[],id:s.id,planId:s.planId,history:s.history,weather:active.has(s.id)?s.weather||[]:[],context:contextFor(s),sources:s.sources.map(x=>({...x,publishedAt:x.publishedAt||publishedAtFromUrl(x.url)||null})),events:s.events,lockedIds:s.lockedIds,busy:active.has(s.id),proposal:s.proposal?{id:s.proposal.id,baseVersion:s.proposal.baseVersion,summary:s.proposal.summary,applied:s.proposal.applied,appliedPlanId:s.proposal.appliedPlanId,appliedScope:s.proposal.appliedScope||null,appliedDate:s.proposal.appliedDate||null,issues:s.proposal.plan.issues,mode:s.proposal.plan.mode,days:s.proposal.plan.workspace.days.map(d=>({date:d.date,note:d.note,items:d.items.map(compactPlace)})),pending:s.proposal.plan.workspace.pool.map(compactPlace)}:null};}
 function get(id){const s=read(id);accessible(s.planId);const out=view(s);if(s.planStale){s.planStale=false;save(s);}return out;}
 function open(planId,{fresh=false}={}){
  const plan=accessible(planId);const row=!fresh&&db.prepare('select body from agent_sessions where plan_id=? order by updated_at desc limit 1').get(planId);
  if(row){const s=JSON.parse(row.body);if(Date.now()-Date.parse(s.updatedAt)<7*86400000){if(!active.has(s.id)){syncReferences(s,plan);if(!s.followUps)refreshFollowUps(s,plan,getRun(s.planId));save(s);}return view(s);}}
  const s={id:randomUUID(),planId,history:[],turns:[],context:[],sources:[],events:[],candidates:{},lockedIds:[],proposal:null,completedRequests:[]};syncReferences(s,plan);refreshFollowUps(s,plan,getRun(planId));save(s);return view(s);
 }
 const model=c=>modelFactory?modelFactory(c):createConfiguredModel(c);
 function ready(){const c=config.get();if(!c.apiKey||!c.model||!c.baseURL)throw problem('请先在 AI 设置中填写接口地址、模型名称和 API Key',503);return c;}
 async function testConnection(){const c=ready();try{const agent=new ToolLoopAgent({model:model(c),maxRetries:0,...modelSettings(c,{probe:true}),stopWhen:isStepCount(1),toolChoice:'required',tools:{connection_check:tool({description:'验证工具调用',inputSchema:z.object({}),execute:async()=>({ok:true})})}});const result=await agent.generate({prompt:'调用 connection_check 工具验证连接。',abortSignal:AbortSignal.timeout(20000)});if(!result.toolResults?.some(r=>r.toolName==='connection_check'))throw Error('no-tool');return {ok:true,message:'连接成功，模型支持工具调用'};}catch{throw problem('连接测试失败：请检查接口地址、密钥、模型名称及工具调用支持',502);}}
 async function message(id,input){
  if(input.socialResearch!=null&&typeof input.socialResearch!=='boolean')throw problem('社交攻略选项无效');
  if(input.socialResearch===true&&!config.get().tikhubKey)throw problem('请先在个人 → AI 与地图设置中填写 TikHub API Token');
  if(input.deepThinking!=null&&typeof input.deepThinking!=='boolean')throw problem('深度思考选项无效');
  const c=configForTurn(ready(),input.deepThinking===true),s=read(id),plan=accessible(s.planId);
  if(typeof input.text!=='string'||!input.text.trim()||input.text.length>4000)throw problem('消息需为 1～4000 字');
  if(typeof input.requestId!=='string'||input.requestId.length>80)throw problem('请求编号无效');
  if(s.completedRequests.includes(input.requestId))return view(s);
  if(active.has(id))throw problem('正在处理上一条消息，请稍候',409);
  const activeDate=input.activeDate??null;
  if(activeDate!==null&&!tripDates(plan.request).includes(activeDate))throw problem('当前查看的日期已经变更，请重新选择出行日',409);
  /* 出行进行中才拦「改计划」；已经走完的那趟要能进来复盘 ——
     否则按钮点得开、消息一发就报「暂不支持」，等于还是用不了。 */
  const run=getRun(s.planId),endedRun=run?.status==='ended';
  if(run&&!endedRun)throw problem('出行正在进行，排程已锁定；结束之后可以回来和助手复盘',409);
  const known=new Set(workspaceFromPlan(plan).days.flatMap(d=>d.items.map(p=>p.id)));
  const lockedIds=input.lockedIds===undefined?(s.lockedIds||[]).filter(id=>known.has(id)):input.lockedIds;
  if(!Array.isArray(lockedIds)||lockedIds.some(p=>!known.has(p)))throw problem('锁定事项已变更，请重新打开助手');
  syncReferences(s,plan);s.lockedIds=lockedIds;s.events=[];s.weather=[];
  /* 用户点的是建议行里那一枚，就记一笔（文案逐字相同即算点击，不在消息里加任何标记），
     这一行随即清空：那条用户消息已经进历史，下一轮按新状态重新算。 */
  const clicked=(s.followUps?.items||[]).find(x=>x.text===input.text.trim());
  if(clicked){s.followUpsSent=[...(s.followUpsSent||[]),{text:clicked.text,at:new Date().toISOString()}].slice(-40);s.followUps={items:[]};}
  s.history.push({role:'user',text:input.text,model:c.model,deepThinking:c.deepThinking});s.history=s.history.slice(-30);
  const user={role:'user',content:input.text};
  const confirmed=!run&&revisions?.pending(s.planId)?JSON.parse(revisions.confirmed(s.planId).body):null;
  const {direct,weatherOnly,previewOnly,allowBackup,memoryChange:requested,allowSessionNotes}=turnPolicy({input,session:s,plan,confirmed,run});
  const prefs=memory.personal(),paused=prefs.paused||[];
  const pauseConflict=conflictsWithPause(requested,paused);
  if(pauseConflict){
   s.history.push({role:'assistant',text:pausedNotice});
   s.completedRequests=[...s.completedRequests,input.requestId].slice(-30);save(s);return view(s);
  }
  if(direct){
   s.turns.push([user,{role:'assistant',content:direct}]);
   s.history.push({role:'assistant',text:direct});s.completedRequests.push(input.requestId);
   s.completedRequests=s.completedRequests.slice(-30);refreshFollowUps(s,plan,run);save(s);return view(s);
  }
  const controller=new AbortController();active.set(id,controller);const timer=setTimeout(()=>controller.abort(),90000);save(s);
  const previousProposal=s.proposal;
  let savedBackup=false,committingMemory=false;
  const onEvent=(name,state)=>{s.events.push({name,state,at:new Date().toISOString()});s.events=s.events.slice(-40);save(s);};
  try{
   const today=chinaDate(Date.now());
   const companions=weatherOnly?[]:profiles().filter(p=>s.profileIds.includes(p.id));
   /* 没有搜索 Key 就干脆不注册这个工具。挂着必然失败的工具，模型只会把「查不了」
      说成「这个不方便展开」—— 实测就是这么发生的（AGENT-AUDIT 第三轮 c3）。 */
   const hasSearch=!weatherOnly&&!!(researchFactory||c.searchKey);
   const research=!hasSearch?null:researchFactory?researchFactory(c):async query=>{const r=await tavily({apiKey:c.searchKey}).search(query,{maxResults:5,searchDepth:'basic',includeAnswer:false,timeout:15});return r.results.map(x=>({title:x.title,url:x.url,content:x.content?.slice(0,1800),publishedAt:publishedAtFromUrl(x.url)||isoTime(x.publishedDate),queriedAt:new Date().toISOString()}));};
   /* 助手自己动手备下一处：写库、留历史、把版本 +1。
      写完之后把内存里的 plan 也换成新的 —— 同一次会话后面再调 read_plan，
      看到的才是刚备下的那些，不是编辑前的旧样子。 */
   const commitBackup=({index,place})=>{
    const row=revisions?revisions.row(s.planId):db.prepare('select body from plans where id=?').get(s.planId);
    if(!row)throw problem('这条行程已经不在了',404);
    const fresh=JSON.parse(row.body),next=putBackup(fresh,index,place);
    if((fresh.version||1)!==(plan.version||1)||getRun(s.planId))throw problem('行程已变化，请先重新打开助手',409);
    if(revisions)revisions.save(s.planId,row,next);
    else{
     db.prepare('insert or replace into plan_history(id,version,body) values(?,?,?)').run(s.planId,fresh.version||1,row.body);
     db.prepare('update plans set body=? where id=?').run(JSON.stringify(next),s.planId);
    }
    plan.backups=next.backups;plan.version=next.version;
    savedBackup=true;s.planStale=true;save(s);
    return next;
   };
   // 工具进度会即时写回会话。草拟的偏好只留在本轮闭包里，成功答复才一起提交。
   const personalRev=prefs.revision,tripRev=memory.revision(tripScope(s));
   const shared=weatherOnly?[]:memory.list(tripScope(s));
   const personal=weatherOnly?[]:prefs.notes;
   let local=weatherOnly?[]:localNotes(s),localChanged=false;
   const forUser=requested?.scope==='personal';
   const before=forUser?personal:shared;
   const memoryChange=requested?.remove.every(note=>before.includes(note)||(!forUser&&local.includes(note)))?requested:null;
   const next=memoryChange?previewNotes(before,memoryChange):before;
   const skipTaste=skipPersonal(input.text);
   const personalNotes=skipTaste?[]:(forUser?next:personal).filter(n=>usablePersonalNote(n)&&!paused.includes(n));
   const omitted=skipTaste?prefs.notes:paused;
   const recent=s.history.slice(0,-1).filter(turn=>!containsPaused(turn.text,omitted));
   const turns=s.turns.slice(-5).filter(turn=>!omitted.length||!containsPaused(JSON.stringify(turn),omitted));
   const sharedNotes=forUser?shared:next;
   if(memoryChange&&!forUser){
    local=local.filter(item=>!memoryChange.remove.includes(item)&&!next.includes(item));
    localChanged=true;
   }
   const brief=endedRun||weatherOnly||/不是约会|不约会|换人|换个话题|换成|改为|改成|自己去|不考虑之前|别参考/.test(input.text)?[]:briefFor(plan,activeDate);
   const tripNotes=[...new Set([...sharedNotes,...local])].filter(note=>!changesCompany(input.text)||!mentionsCompanion(note));
   const stageContext=delta=>{
    local=updateSessionNotes(local,delta).filter(item=>!sharedNotes.includes(item)&&!personalNotes.includes(item));
    localChanged=true;
    return {staged:true,notes:local};
   };
   const tools=createTravelTools({plan,session:s,allowBackup,allowSessionNotes,stageContext,explicitMemory:!!memoryChange,
    transitPreference:resolveTransitPreference({text:input.text,tripNotes:[...tripNotes,...brief],personalNotes}),provider:provider(),research,weather,social:input.socialResearch===true?social:null,onEvent,signal:controller.signal,commitBackup,canEditPlan:()=>!getRun(s.planId),privateNames:companions.map(p=>p.name),searchBudget:readFoodBudget(input.text),previewOnly});
   const anchor=(()=>{try{return buildAnchor({plan,run});}catch{return null;}})();
   const instructions=weatherOnly
    ? weatherInstructions({today,city:plan.request.city,province:plan.request.province,dates:tripDates(plan.request),activeDate})
    : planningInstructions();
   function planningInstructions(){
    const capabilityLine=buildCapabilityLine({search:hasSearch,social:input.socialResearch===true});
    /* 这趟算不算一个人走：主动名单和某一天的同行人都算「有人」。
       有人时偏好只代表他自己那一份，不是整趟的风向（见 preferencesBrief）。 */
    const alone=!(plan.request?.companions||[]).length&&!workspaceFromPlan(plan).days.some(day=>(day.companions||[]).length);
    const taste=skipTaste?'':preferencesBrief(interestsNow(),{solo:alone});
    /* 她在电影打卡里点过「感兴趣」的取景地：写成一句偏好交下去。
       只在行程城市里顺路照顾，别为一部电影把一天的动线拽弯。
       工具那一条要一直有：库是内置表，不用它就只能凭记忆编片名和机位。 */
    const filmPicks=skipTaste?[]:filmWishes().map(({name,city,reason})=>({name,city,reason}));
    const ws=workspaceFromPlan(plan);
    // selectedPlaces can carry a stale duplicate of a place already in the workspace.
    // Preserve request-only places (including legacy ones) and the original selection order.
    const knownIds=new Set([...ws.pool,...ws.days.flatMap(day=>day.items)].map(place=>place.id));
    const request={...plan.request};
    if(Array.isArray(request.selectedPlaces)){
     request.selectedPlaces=request.selectedPlaces.map(place=>place?.id&&knownIds.has(place.id)?place.id:place);
    }
    let review=null;
    if(endedRun){
     const entries=getReviewEntries(s.planId);
     const visited=visitedStoryStops(plan,run);
     const card=buildFactCard({...plan,stops:visited},entries,{review:true});
     const names=new Map([...(plan.stops||[]),...visited].map(stop=>[stop.place.id,stop.place.name]));
     review={visits:card.stops.map(({name,date,arrive,leave,minutes,rating})=>({name,date,arrive,leave,minutes,rating})),
      recordedTotal:card.spent,expenses:Object.entries(entries).filter(([,entry])=>entry.actualCost!=null)
       .map(([id,entry])=>({name:names.get(id)||'历史地点',cost:(Math.round(entry.actualCost*100)-Math.round((entry.refund||0)*100))/100}))};
    }
    const backups=backupOptions(plan);
    // 只解析本轮指代。对话历史与建议文案保持用户原文，不能让上轮的浏览日替代明确日期。
    const focus=activeDate?`当前正在看 ${activeDate}。仅将本轮「这天」「当天下午」等指代解释为该出行日。`:'本轮查看整趟行程，多日时不要自行把「这天」当成第一天。';
    return buildTravelInstructions({
      text:brief.length&&/怎么|安排|建议|去哪|出发|准备|规划/.test(input.text)?brief.join('、')+'。'+input.text:input.text,
     today,allowBackup,confirmedStarts:confirmed&&tripDates(confirmed.request).map(date=>({date,startTime:plannedStart(confirmed,date)})),
     season:endedRun?'':seasonLine(new Date(),{dates:ws.days.map(day=>day.date),city:request.city,province:request.province,text:input.text,weatherAvailable:true}),
     userHistory:recent,purpose:endedRun?'':buildPurposeInstructions(input.text,{history:recent}),capability:capabilityLine,anchor,taste,filmPicks,context:tripNotes,personalNotes,memoryChange,allowSessionNotes,
     planData:{request,workspace:ws,...(backups.length?{backups}:{})},profiles:companions,
     candidates:Object.values(s.candidates).map(compactPlace),sources:s.sources.map(({title,url})=>({title,url})),
     version:plan.version,status:plan.status,issues:plan.issues,scheduling:schedulingInstructions+'\n营业时间待核实时，不能仅凭星期或常规时段断言当天开放。闭馆与离开、停止入场与到达分别比较，先离开就不冲突。试算与草稿的操作说明由界面给出。',
     previewOnly,ended:endedRun,review,socialEnabled:input.socialResearch===true
    })+(brief.length?'\n从灵感带来的当天参考（可随时改变，以本轮要求为准，不写入记忆）：'+brief.join('、')+'。':'')+'\n'+focus+'用户明确的日期或整趟要求优先，今天和明天按实际日期解释。若指代不明或有多个候选日期，先简短询问再排程。';
   }
   const agent=new ToolLoopAgent({model:model(c),instructions,tools:weatherOnly?{get_weather:tools.get_weather}:tools,stopWhen:isStepCount(8),...modelSettings(c),maxRetries:0});
   const result=await agent.generate({messages:[...turns.flat(),user],abortSignal:controller.signal});
   if(controller.signal.aborted)throw Error('aborted');

   /* 只删句、不整轮拒：用户已经为这一轮付过钱，拒掉等于白花。
      guard 命中时留一个 guarded 标记，方便事后统计模型往哪偏。 */
   const guarded=(()=>{const raw=result.text||'本轮已完成工具处理，请查看草稿与查询状态。';try{return guardAnswer(raw,{anchor});}catch{return {text:raw,dropped:[]};}})();
   const trial=result.steps.flatMap(step=>step.toolResults).findLast(r=>['preview_itinerary','propose_itinerary'].includes(r.toolName)&&r.output?.preview===true);
   const draft=!!s.proposal&&s.proposal.id!==previousProposal?.id;
   const forecast=groundForecast(guarded.text,s.weather,input.text,activeDate);
   const concise=!requested&&singleStopChange({question:input.text,plan,preview:trial?.output,draft:draft?s.proposal.plan:null,forecasts:s.weather||[]});
   const body=groundAction(concise||forecast,{draft,preview:!!trial,previewOnly:previewOnly&&!requested});
   const text=publicAnswer(groundHours(body,draft?s.proposal.plan:trial?.output.after))||'请核对具体地点后再试。';
   // Keep next-turn context consistent without rewriting tool calls or tool results.
   const messages=result.responseMessages.slice();
   const last=messages.at(-1);
   if(text!==result.text&&last?.role==='assistant'&&(typeof last.content==='string'||last.content.every(p=>p.type==='text'||p.type==='reasoning'))){
    messages[messages.length-1]={role:'assistant',content:text};
   }
   const answer={role:'assistant',model:c.model,deepThinking:c.deepThinking,weather:s.weather||[],text,...(guarded.dropped.length?{guarded:guarded.dropped}:{})};
   const done={...s,turns:[...s.turns,[user,...messages]].slice(-5),history:[...s.history,answer],
    completedRequests:[...s.completedRequests,input.requestId].slice(-30)};
   refreshFollowUps(done,plan,run);
   if(memoryChange||localChanged){
    committingMemory=true;
    if(!result.text?.trim()||['error','length','content-filter','tool-calls'].includes(result.finishReason))throw Error('偏好尚未确认');
    memory.transaction(()=>{
     accessible(s.planId);
     if(getRun(s.planId)||controller.signal.aborted)throw Error('行程状态已变化');
     if(personalRev!==memory.revision('personal')||tripRev!==memory.revision(tripScope(s)))throw Error('偏好已有变化');
     if(memoryChange)memory.apply(forUser?'personal':tripScope(s),memoryChange,before);
     if(localChanged){done.localNotes=local;delete done.context;}
     save(done);
    });
   }else save(done);
   Object.assign(s,done);
  }catch(e){
   s.proposal=previousProposal;s.followUps={items:[]};
   const reason=controller.signal.aborted?'本轮已停止。':committingMemory?'偏好未保存，请重新查看当前要求后再试。':'模型请求未完成，请检查 API 配置、额度或网络后重试。';
   const text=savedBackup?reason+'已有备选保存成功，请先查看对应站点的备选。':controller.signal.aborted?'本轮已停止，正式行程没有改变。':reason;
   s.history.push({role:'assistant',error:true,weather:s.weather||[],text});save(s);
  }
  finally{clearTimeout(timer);active.delete(id);revoked.delete(id);}
  return view(s);
 }
 function stop(id){const s=read(id);accessible(s.planId);active.get(id)?.abort();return {ok:true};}
 /* 采用的范围有三种，起因是用户常常只想拿走草稿里的一天：
    「采用到当前行程」整份、「只取其中一天」写回某一天（必要时把行程顺延到那天）、
    「存成一张新行程」把这一天单独存成一份计划。
    三条路共用同一道闸：版本要对、出行中不许改、锁定的站点不许被挪走。 */
 async function apply(id,{proposalId,scope='plan',date,targetDate,asNew=false}={}){
  if(active.has(id))throw problem('请等待本轮完成后采用草稿',409);
  const s=read(id),p=s.proposal;if(!p||p.id!==proposalId)throw problem('草稿已变更，请重新查看',409);
  if(asNew)scope='copy';
  if(!['plan','copy','day','standalone'].includes(scope))throw problem('采用方式无效');
  if(p.applied){
   const plan=accessible(p.appliedPlanId);
   const pending=revisions?.pending(p.appliedPlanId);
   if(pending)Object.assign(plan,{hasPendingEdit:true,focusDate:pending.focusDate});
   return {plan,session:doneView(s)};
  }
  const old=accessible(s.planId);if(old.version!==p.baseVersion)throw problem('你已手动修改行程，请让 AI 根据最新版本重新生成草稿',409);
  const run=getRun(s.planId);
  if(run)throw problem(run.status==='ended'?'这趟行程已经结束，排程已定格；要改安排请另建一张行程':'行程已经开始，不能采用此草稿',409);
  const draftDay=date?p.plan.workspace.days.find(d=>d.date===date):null;
  if(scope==='day'||scope==='standalone'){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))throw problem('请选择采用哪一天的安排');
   if(!draftDay)throw problem('草稿里没有这一天');
  }
  // 单日重排可能等待地图返回。提交前重新检查会话、原行程和出发状态，另存也一样。
  const assertCurrent=()=>{
   const fresh=read(id);
   if(active.has(id)||fresh.proposal?.id!==proposalId||fresh.proposal.applied||
      fresh.completedRequests.at(-1)!==s.completedRequests.at(-1)||
      JSON.stringify(fresh.lockedIds)!==JSON.stringify(s.lockedIds)||
      JSON.stringify(fresh.profileIds)!==JSON.stringify(s.profileIds))
    throw problem('会话已变化，请重新查看草稿',409);
   if(getRun(s.planId)||accessible(s.planId).version!==old.version)
    throw problem('行程已变化，请先重新打开助手',409);
  };
  const write=(next,{newId=null}={})=>{
   const id2=newId||s.planId;
   if(!newId){
    assertTicketLocks(old,next,{type:'adopt'});
    if(next.status==='infeasible')throw problem('方案仍有冲突，请先调整后再采用',409);
   }
   db.exec('begin immediate');
   try{
    assertCurrent();
    if(newId)db.prepare('insert into plans(id,created_at,body) values(?,?,?)').run(id2,new Date().toISOString(),JSON.stringify(next));
    else if(revisions){
     const row=revisions.row(id2);
     if(!row||JSON.parse(row.body).version!==old.version||getRun(id2))throw problem('行程已变化，请先重新打开助手',409);
     revisions.save(id2,row,next);
    }
    else{const oldBody=db.prepare('select body from plans where id=?').get(id2).body;db.prepare('insert or replace into plan_history(id,version,body) values(?,?,?)').run(id2,old.version,oldBody);db.prepare('update plans set body=? where id=?').run(JSON.stringify(next),id2);}
    db.exec('commit');
   }catch(e){db.exec('rollback');throw e;}
   return id2;
  };
  /* 整份采用 / 整份另存：与改动前完全一致。 */
  if(scope==='plan'||scope==='copy'){
   const newId=scope==='copy'?randomUUID():null,next={...p.plan,version:scope==='copy'?1:old.version+1};delete next.id;
   /* 点「采用到当前行程」或「另存为新计划」就是用户本人的确认动作。
      之后在编排台继续修改会单独保存待确认版本，出发、提醒仍沿用确认版。 */
   next.request={...next.request,isDraft:false};
   const id2=write(next,{newId});
   p.applied=true;p.appliedPlanId=id2;p.appliedScope=scope==='copy'?'copy':'all';save(s);
   return {plan:{...next,id:id2},session:doneView(s)};
  }
  if(scope==='day'){
   if(revisions?.pending(s.planId)){
    const plan=await adoptPendingDay({revisions,id:s.planId,old,draftDay,proposalPlan:p.plan,lockedIds:s.lockedIds,provider:provider(),getRun,assertCurrent});
    p.applied=true;p.appliedPlanId=s.planId;p.appliedScope='day';p.appliedDate=date;
    return {plan,session:doneView(s)};
   }
   const ws=workspaceFromPlan(old),req=structuredClone(old.request);
   const pref=p.plan.request.dailyTransitPreferences?.[date];
   if(pref)req.dailyTransitPreferences={...req.dailyTransitPreferences,[date]:pref};
   if(date<req.date)throw problem('只取一天只能用在当前行程内的日期，或往后顺延；要更早请先改出发日');
   if(!ws.days.some(d=>d.date===date)){
    if(req.dateMode==='flexible'){req.selectedDates=[...new Set([...(req.selectedDates||[]),date])].sort();req.endDate=req.selectedDates.at(-1);}
    else req.endDate=date;
    const wanted=tripDates(req);
    if(!wanted.length||wanted.length>7)throw problem('顺延后超过七天，先在「安排行程」里调整出行日期，再取这一天');
    for(const d of wanted)if(!ws.days.some(x=>x.date===d))ws.days.push({date:d,items:[],note:'',companions:null,startTime:req.startTime,endTime:req.endTime});
    ws.days.sort((a,b)=>a.date<b.date?-1:1);
   }
   const target=ws.days.find(d=>d.date===date);
   const keep=new Set(draftDay.items.map(x=>x.id));
   for(const lid of s.lockedIds||[])if(target.items.some(x=>x.id===lid)&&!keep.has(lid))throw problem('这一天有锁定的站点没在草稿里，先解锁再取这一天');
   /* 草稿把别的一天的地点挪了过来。这时如果照抄，同一个地点会同时出现在两天里，
     而静默把原来那天删掉更糟 —— 用户看不到自己的行程为什么少了一站。
     所以宁可拒绝，并说清楚它现在排在哪天。 */
   const elsewhere=draftDay.items.map(x=>x.id).filter(pid=>ws.days.some(d=>d.date!==date&&d.items.some(x=>x.id===pid)));
   if(elsewhere.length){
    const names=elsewhere.map(pid=>draftDay.items.find(x=>x.id===pid)?.name||pid).map(n=>`「${n}」`);
    const from=[...new Set(ws.days.filter(d=>d.date!==date&&d.items.some(x=>elsewhere.includes(x.id))).map(d=>`${dayText(d.date)}`))];
    throw problem(`${names.join('')}现在还排在${from.join('、')}。取这一天会把它重复安排两次；先把它从那天移走，或改用「采用到当前行程」。`);
   }
   const removed=target.items.filter(x=>!keep.has(x.id));
   target.items=draftDay.items.map(x=>({...x}));
   target.note=draftDay.note||'';
   if(draftDay.startTime)target.startTime=draftDay.startTime;
   if(draftDay.endTime)target.endTime=draftDay.endTime;
   ws.pool=[...ws.pool.filter(x=>!keep.has(x.id)),...removed];
   const next=await buildWorkspacePlan(old,ws,provider(),req);
   next.request={...next.request,isDraft:false};
   const id2=write(next);
   p.applied=true;p.appliedPlanId=id2;p.appliedScope='day';p.appliedDate=date;save(s);
   return {plan:{...next,id:id2},session:doneView(s)};
  }
  /* 存成一张新行程：只含这一天，日期就是这天。当前行程一个字都不动，
     所以草稿不标记已采用 —— 用户接着还能把别的天也用上。 */
  if(draftDay.items.some(x=>x.category==='lodging'))throw problem('这一天含住宿，单独存会把住宿断开；请改用「采用到当前行程」');
  /* 单独存的那一天可以落到别的日期上：草稿里的安排是「这一天怎么过」，日期本身用户说了算。 */
  const on=/^\d{4}-\d{2}-\d{2}$/.test(targetDate||'')?targetDate:date;
  const req={...structuredClone(old.request),date:on,endDate:on,dateMode:'range',isDraft:false};
  const pref=p.plan.request.dailyTransitPreferences?.[date];
  delete req.dailyTransitPreferences;
  if(pref)req.dailyTransitPreferences={[on]:pref};
  const ws={pool:[],days:[{date:on,items:draftDay.items.map(x=>({...x})),note:draftDay.note||'',companions:null,startTime:draftDay.startTime||req.startTime,endTime:draftDay.endTime||req.endTime}]};
  const next=await buildWorkspacePlan({request:req},ws,provider(),req);
  next.request={...next.request,isDraft:false};
  const id2=write(next,{newId:randomUUID()});
  return {plan:{...next,id:id2},session:doneView(s),detached:true};
 }
 /* 灵感页：粘贴一条攻略，把里面的地点抽出来。
    跟行程那位彻底分开：不碰任何 plan，不注册排程工具，只做「取正文 → 拆点」和（确认之后的）「核坐标」。
    正文三个来源（小红书/抖音接口、普通网页、直接粘的文字），这儿是分岔口：
    - 网页和正文都不花 TikHub 的钱，也不需要填 Token —— 只有接小红书/抖音才要；
    - 一条链接读不出正文时，如果整段文字里还带着足够长的中文，就当正文重来一次。
      用户从浏览器里连正文一起复制的很常见，为这个报错再让他删链接，多此一举。
    账分两笔：读一次是 1 次外部取正文 + 1 次模型；确认之后每勾一处，才花 1 次高德地名检索。
    高德按点计费、一天 333 次，所以核对不跟拆点捆在一起 —— 见 groundNote。 */
 async function bodyOf(text,{signal,paid=false}={}){
  /* 认链接这一层只抛「这条链接不行」，是输入的问题，不是服务端出错。
     不包这一下的话，它们会走到顶层被当成 502 —— 界面上看起来像服务挂了。 */
  let source;
  try{
   source=resolveSource(text);
   if(source.short)source=await expandShortUrl(source.url,{signal});
  }catch(error){throw problem(error.message);}
  if(source.platform==='text')return {note:{platform:'text',id:'',title:firstLine(source.body),url:'',author:'',content:source.body}};
  let link=source;
  if(link.platform==='web'){
   try{
    return {note:await readPage(link.url,{signal})};
   }catch(error){
    const loose=String(text||'').replace(/https?:\/\/[^\s，,。！!）)"'」]+/gi,' ').trim();
    if((loose.match(/[\u4e00-\u9fa5]/g)||[]).length>=300)return {note:{platform:'text',id:'',title:firstLine(loose),url:link.url,author:'',content:loose},fallback:error.message};
    throw problem(`${error.message}。换一篇，或者直接把正文粘进来。`);
   }
  }
  /* 小红书先走免费网页通道（`lib/xhsweb.js`，不用 Cookie、不花额度）。
     读不到的时候**不自己换付费**：一次 TikHub 详情是一笔钱，得用户点头。
     所以这里只把「为什么没读到」和「能不能转付费」交回去，界面拿 `code` 决定要不要问。 */
  if(link.platform==='xiaohongshu'&&!paid){
   const free=await xhsReader(link.shareUrl||link.url,{dataDir,signal});
   /* 编号和原文链接一律用认链接那一层给的干净值：侧车是从页面 URL 里抠编号的，
     短链展开后落在 `/discovery/item/` 时抠不到就回一条尾巴空着的链接，
     存进库里点「回原文」会落到小红书首页。链接认对过一次，就不该再被读的那层改坏。 */
   if(free.ok)return {note:{...free.note,id:free.note.id||link.id,url:link.url||free.note.url}};
   console.warn('[xhs-free]',free.code||'?',free.reason||'');
   /* 链接指不到那一篇（删了/过期）—— 换付费通道一样读不到，别让用户白花钱。 */
   if(free.code==='expired')throw problem(`${free.reason}。这条链接本身指不到东西了，换付费通道也一样 —— 在 App 里点开那一篇，重新「分享 → 复制链接」再粘一次`);
   const reason=free.reason||'没读到';
   if(!config.get().tikhubKey)throw problem(`免费通道这次没读到（${reason}）。付费通道还没填 TikHub Token，在个人 → AI 与地图设置里填上就能改走付费`);
   throw Object.assign(problem(`免费通道这次没读到（${reason}）`),{code:'paid-required'});
  }
  if(!config.get().tikhubKey)throw problem(link.platform==='douyin'
   ?'读抖音的正文要先在个人 → AI 与地图设置里填 TikHub API Token。小红书和别的网址不用填，可以直接粘'
   :'读小红书和抖音的正文要先在个人 → AI 与地图设置里填 TikHub API Token。别的网址不用填，可以直接粘');
  return {note:await social.detail(link.platform,link.id,signal)};
 }
 /* 这一天是不是假期，前端拿不到（holiday-cn 按年存、要走网络），
    而文案上「国庆第二天」和「周二」对读者是两回事 —— 所以只在服务端算，
    再由 /story-card 把算好的卡整份发下去：核对的和模型看的还是同一份。 */
 async function holidayDaysFor(dates){
  if(!holidaySource)return [];
  const years=[...new Set((Array.isArray(dates)?dates:[]).map(date=>String(date||'').slice(0,4)).filter(year=>/^\d{4}$/.test(year)))];
  if(!years.length)return [];
  const tables=await Promise.all(years.map(year=>holidaySource.year(Number(year)).catch(()=>null)));
  return tables.filter(Boolean).flatMap(table=>Array.isArray(table.days)?table.days:[]);
 }
 /* 走完的一趟 → 两版能发出去的话。
    事实卡在服务端拼（server 把 plan / entries / run 交进来），前端只决定
    「用哪几张照片」和它自己那两句话 —— 它伪造不了「几点到的」。
    照片不进 prompt：这一版只用来排版，模型看不到图，也就不会替你描述画面。 */
 async function writeStory({plan,entries,run,feeling,detail}={}){
  const input=readInput({feeling,detail});
  const {card}=await storyCard({plan,entries,run});
  const notes=buildNotes(run,plan);
  if(!card.stops.length)throw problem('还没有到访记录，暂时无法生成回顾文案');
  const c=ready();
  return writeFromCard({card,notes,...input},{model:model(c),providerOptions:modelSettings(c).providerOptions});
 }
 async function storyCard({plan,entries,run}={}){
  const stops=visitedStoryStops(plan,run);
  const visited=new Set(stops.map(stop=>stop.place.id));
  const planned=plan?.stops||[];
  const names=new Map((run?.events||[]).filter(event=>event?.place?.id).map(event=>[event.place.id,event.place.name]));
  for(const stop of planned)if(stop?.place?.id)names.set(stop.place.id,stop.place.name);
  const recordPhotos=(run?.records||[]).filter(record=>record?.photoId).map(record=>({
    id:record.photoId, name:record.placeName||names.get(record.placeId)||'', place:record.placeId||'', source:'record'
  }));
  const otherRecords=Object.entries(entries||{}).filter(([id,entry])=>!visited.has(id)&&entry&&
    (entry.note?.trim()||entry.actualCost!=null||entry.rating!=null||entry.media?.length)).map(([id,entry])=>({
    place:names.get(id)||'历史地点',note:entry.note||'',cost:entry.actualCost??null,refund:entry.refund??null,rating:entry.rating??null
  }));
  const holidayDays=await holidayDaysFor(stops.map(stop=>stop.date));
  const trip={...plan,stops};
  return {
    card:buildFactCard(trip,entries||{},{holidayDays,review:true}),
    photos:[...listPhotos({...plan,stops:[...planned,...stops]},entries||{}),...recordPhotos],
    fallback:listFallbackPhotos(trip), notes:buildNotes(run), sharedNoteCount:buildNotes(run,plan).length, otherRecords,
    plannedCount:planned.length,hasEvents:Array.isArray(run?.events)
  };
 }
 async function parseNote(text,{signal,paid=false}={}){
  const c=ready();
  const {note,fallback}=await bodyOf(text,{signal,paid});
  const extracted=await extractPoints({title:note.title,content:note.content},{model:model(c),providerOptions:modelSettings(c).providerOptions,signal});
  if(!extracted.points.length)throw problem(fallback?'那个链接没读出来，按正文也没找到能去的地方':'这篇笔记里没找到能去的地方');
  /* 这一步不碰高德 —— 核对挪到用户点头之后（`groundNote`）。
     理由写在 lib/notes.js 顶上：高德按处计费，日限 333 次，
     一篇十二处里用户可能只要两处，先核就是白花十次。
     所以这里回来的卡没有坐标、没有实景图，界面先按名字给一张插画。 */
  const cards=buildCards(extracted,{platform:note.platform,id:note.id,title:note.title,url:note.url,author:note.author}).slice(0,12);
  return {
   note:{platform:note.platform,id:note.id,title:note.title,url:note.url,author:note.author,publishedAt:note.publishedAt},
   city:extracted.city,
   isRoute:extracted.isRoute,
   routeName:extracted.routeName,
   tags:extracted.tags,
   cards,
   /* 链接没读成、退到粘正文的时候说一句，别让人以为读的是网页。 */
   notice:fallback?`链接没读出来（${fallback}），按你粘的正文拆的`:''
  };
 }
 /* 界面上确认过「要哪几处」之后才进来核对坐标。只核送进来的这几处 ——
    勾掉的既不查、也不计费。12 个点各查一次，单次上限抬到 14 留点余量，
    否则第 11 个点起会撞上 server 那边默认的 10 次保护罩。 */
 async function groundNote({cards,city}={}){
  const incoming=Array.isArray(cards)?cards.slice(0,24):[];
  if(!incoming.length)throw problem('没有要核对的地方');
  const clean=incoming.map(validateCard);
  const grounded=await groundPoints(clean.map(card=>({name:card.name,blurb:card.blurb,order:card.order})),{provider:provider({search:14,route:4}),city:String(city||clean[0].city||'')});
  return {cards:applyGrounding(clean,grounded),city:String(city||clean[0].city||'')};
 }
 /* 「挑一天」右下角那一枚：这一批放进这几天，合不合适。
    模型拿到的只有界面算出来、查出来的那几行（和分享文案同一条规矩：
    人核得过的，才是模型看得见的），所以它编不出开门时间、门票和客流。

    为什么不让它自己去查：这一屏连行程都还没有，助手打不开（那要一份 plan）；
    而天气、假期、时长、距离、走法都已经算好了，它要做的只是把这些排成一句判断。 */

 /* 实测的两次越界都写进了提示词：没有走法那一条时它自己排了先后，
    还自己算出「绕路 6.0 公里降到 4.5 公里」（清单里只有「直线 4.5 公里」）。
    所以「数字照抄」「没给的不要排顺序」「不许提清单」这三条不是修辞。

    另外两条是用户看出来的：①「含路上」按步速折出来，等于替他决定了走路 ——
    现在时间只算待着的那部分，路怎么走由清单按距离标（打车／骑车／走得到）；
    ② 六处景点时「走得赶」「要跑 54 公里」把「没留吃饭」挤掉了 ——
    那条现在不再截两条，另外单独给一行「全是景点、没有一处吃饭的」。
    吃饭只提醒留时间，不给店名：
    清单里没有哪家店、有没有吃的，说了就是编。

    第三条是排版的：一段一百四十字，天气、排期、吃饭、走法全挤在里面，
    得从头读到尾才知道哪句在管哪件事。现在要它分条交（label + 一句话），
    面板把标签做成加粗行首 —— 但它会多写、会写「以上四条」、会在标签里加冒号，
    所以还得过一遍 lib/analysis-points.js 的清洗，见 analyzeBatch。 */
 const ANALYSIS_PROMPT=`你在帮一个人判断：这几处地方放进这几天，合不合适。

你会拿到一份事实清单：这一批有哪几处、放进哪几天、那几天的天气、是不是撞上假期或周末、
逛一趟要几个钟头跑多少公里、中间有没有吃饭的地方。

分 2 到 3 条交回来，一条一个判断，每条一句话、不超过 50 个字，直接给判断，不要开场白。
每条带一个标签，标签只能从下面三个里挑，原样写、不加标点：
· 天气 —— 出门受不受影响（要带伞、还是把露天的挪到另一天）；
· 放得下 —— 这几处一天放不放得下、要不要拆成两天；
· 吃饭 —— 没有吃饭的地方就提醒空出一顿的时间，只说留时间，
  不点店名、不说哪家好吃、不说哪里有吃的。
清单里没什么可说的那一条就别写：三条也行、两条也行，不要为了凑数硬写。
不要「以上」「综上」这种收尾。

硬规则：
1. 只用清单里有的东西。开门时间、门票、排队、好不好吃、人多不多、树荫和补给，
   清单里没有就一个字都不许写。
2. 数字照抄清单里的写法（「10 小时 30 分」「54 公里」），不换算、不重新加减。
   清单里没给的数字一个都不要自己算 —— 尤其不要推算「现在绕多少、改了以后省多少」。
   走路要多久、打车要多少钱也不许算：清单里没有这两种速度。
3. 不写「建议你」「值得一去」「合理安排」这种空话，说事实和它的后果：
   「那天八成有雨，露天的挪到另一天」比「建议关注天气」有用。
4. 不要排先后、不要写从哪到哪、不要写打车还是走路 —— 面板上另有一条「行程」，
   写着这几处按什么顺序走、哪几段值得打车。那是量出来的，你再说一遍就是同一件事
   说两遍，还会跟它打架。公交线路、票价、打车多少钱更不许写。
5. 天气查不到就不谈天气，也不要解释为什么没谈。还没选日子时只说这一批的时长和距离，不预报天气。
6. 面板最上面那行已经写着日期、天气数值、逛的时长和直线距离 —— 这几样不要在句子里再念一遍，
   要说的是它意味着什么。对照着写：
   · 对：「阴，露天的照常放，不用带伞」「5 处一天排得开，不用拆两天」
   · 错：「阴 14–19°，露天的照常放」「5 处 4 小时 30 分，一天排得开」
   几处、几天这种只说一次的仍然要写。
7. 地名原样写，不要缩成简称 —— 上面写的是「运河·塘栖古镇」，句子里也得写「运河·塘栖古镇」，
   不能写成「古镇」。数字和汉字之间留一个空格（「5 小时 40 分」「18 公里」），不要写成
   「5小时40分」。不要 emoji，不要「第一、第二」，也不要写小标题 —— 标签就是小标题。
8. 不要提到「清单」「事实」「没给」「不提」这几个词 —— 那份清单是给你看的，不是给人看的。
   缺什么就少说一句，不要交代你为什么不说。`;
 
/* 灵感页那块「问 AI」的对话。
   实现在 lib/agent/inspiration.js：一套只读工具（本地灵感、线上灵感、高德、算路），
   不挂排程工具、不碰 plan。只有用户本人明确要求时，才单独更新本机个人偏好。
   这里只负责三件事：校验输入、备好模型与依赖、把上游的英文错误翻成人话。 */
async function chatInspiration({ text, places, history, city, who, localOnly } = {}) {
 const line = String(text || '').trim();
 if (!line) throw problem('先说一句想怎么过');
 if (line.length > 600) throw problem('一次最多 600 字，剩下的可以接着聊');
 // 只解析本轮本人输入。没有计划编号时不会把行程限制升级为个人偏好。
 const requested=memoryIntent(line);
 const standalone=!/[,，。;；！!\n]|然后|同时|顺便|并且|不过|但是/.test(line.replace(/[。！!]+$/,''));
 const local=reply=>({reply,plans:[],ask:null,model:''});
 if(standalone&&requested?.scope==='trip')return local('这条要求只留在当前对话。要让某趟行程一直记得，请在那趟行程的助手里说。');
 const {notes:stored,revision,paused=[]}=memory.personal();
 if(conflictsWithPause(requested,paused))return local(pausedNotice);
 const explicit=requested?.scope==='personal'?requested:null;
 const missing=explicit?.remove.some(item=>!stored.includes(item));
 if(missing&&standalone)return local('没有找到完全相同的偏好。可以在「个人 → AI 与地图设置 → 助手记忆」里核对。');
 const change=missing?null:explicit;
 const skipTaste=skipPersonal(line);
 const personalNotes=skipTaste?[]:(change?previewNotes(stored,change):stored).filter(n=>usablePersonalNote(n)&&!paused.includes(n));
 const commit=()=>{
  if(!change)return missing?'未找到对应偏好，未修改':'';
  if(memory.revision('personal')!==revision)return '偏好刚刚有变化，本次未保存';
  memory.apply('personal',change,stored);
  return change.remove.length?(change.add.length?'已更新个人偏好':'已移除个人偏好'):'已记住个人偏好';
 };
 if(standalone&&change)return local(commit()+'。'+(change.add.length?change.add:change.remove).join('、')+'。');
 // 独立记忆命令只从当前有效的记忆读取，避免已撤销的条目又从聊天记录进入提示。
 if(Array.isArray(history)){
  let omitReply=false;
  history=history.slice(-6).filter(turn=>{
   if(turn?.role==='user'){
    omitReply=containsPaused(turn.text,skipTaste?stored:paused)||Boolean(memoryIntent(turn.text))||/^记住我/.test(turn.text?.trim());
    return !omitReply;
   }
   return !omitReply&&!containsPaused(turn?.text,skipTaste?stored:paused);
  });
 }
 if(localOnly===true)return localStart({text:line,who,places,history});
 const c = ready();
 const query=simpleForecastQuery(line,city);
 if(query)return local(await homeForecast(weather,query));
 const forecasts=[];
 const homeWeather={async forecast(city,province){
  const card=await weather.forecast(city,province);
  forecasts.push(card);
  return forecastEvidence(card);
 }};
 let result = null;
 try {
  // 仅选址、规划或主动问口味时带入。问天气、查单段路线和已选清单不需要新增标签。
  const choosing=!skipTaste&&!places?.length&&/推荐|安排|规划|约会|聚会|去哪|吃什么|吃点|好吃|好玩|逛逛|去玩|怎么玩|找(?:个|家|一|些)|帮我选|挑(?:个|一)|想去|适合我|没头绪|没主意|兴趣|偏好|口味/.test(line);
  const taste=choosing?homeTaste(interestsNow()):'';
  const travelHints=choosing&&(!who||who==='solo')?travelReference.hints(line):[];
  result = await runInspirationChat({ text: line, taste, travelHints, weather:homeWeather, personalNotes, places, history, city, who, db, provider: provider(), config: c, model: model(c) });
 } catch (error) {
  /* request_id 对用户没有意义，只会让这句话看起来更像报错。 */
  const raw = String(error?.message || error).replace(/\s*\(request_id:[^)]*\)/g, '').trim();
  if (/insufficient balance|insufficient_quota|exceeded your current quota|余额不足/i.test(raw)) throw problem('模型账户余额不足了 —— 充上之后这一块就能用（服务商原话：' + raw.slice(0, 80) + '）', 402);
  if (/401|unauthorized|invalid api key|incorrect api key/i.test(raw)) throw problem('模型的 Key 不对或已失效，去「个人 → AI 与地图设置」里换一个', 401);
  if (/abort|timeout|timed out/i.test(raw)) throw problem('模型这次没回话（超时），再说一句试试', 504);
  throw problem('模型没接通：' + raw.slice(0, 120), 502);
 }
 const out = publicAnswer(groundForecast(String(result?.text || '').trim(),forecasts,line));
 /* 一句都没有就是没跑通，别把空白气泡丢给用户。 */
 if (!out) throw problem('这次没想出来，再说一句试试');
 /* 只有真能落地的才算：一处都没有的那套在这一步就丢掉，
    面板不该为一张点下去什么也不会发生的纸留位置。
    能落地有两种：卡组里那张（有 key），或者模型自己查回来的（有坐标和 id）。
    以前这里只认 key —— 于是「没划卡直接问」这条路，模型交得再齐也被清成空。 */
 const plans = (Array.isArray(result?.plans) ? result.plans : [])
  .filter(plan => plan && plan.stops && plan.stops.length)
  .slice(0, 3)
  .map(plan => ({
   title: plan.title || '',
   ...(['primary','alternative'].includes(plan.variant)?{variant:plan.variant,choiceIntro:String(plan.choiceIntro||'').slice(0,120),detail:String(plan.detail||'').slice(0,60),photoUrls:(plan.photoUrls||[]).filter(isAmapPhoto).slice(0,2)}:{}),
   stops: plan.stops
    .map(stop => ({
     key: String(stop.key || ''),
     name: String(stop.name || ''),
     city: String(stop.city || ''),
     district: String(stop.district || ''),
     art: String(stop.art || ''),
     ...(stop.mealPeriod?{mealPeriod:stop.mealPeriod}:{}),
     placeId: String(stop.placeId || ''),
     location: Array.isArray(stop.location) && stop.location.length === 2 ? stop.location.map(Number) : null,
    }))
    .filter(stop => stop.name && (stop.key || (stop.placeId && stop.location))),
   backAt: plan.backAt || '',
   cost: typeof plan.cost==='number' && Number.isFinite(plan.cost) ? plan.cost : null,
  }))
  .filter(plan => plan.stops.length);
 /* ask：这一轮只是在问「想要哪种过法」。面板靠它在那句底下摆三枚可选的小条；
   注意它和 plans 是互斥的 —— 问了就没有方案，有方案就不用问。 */
 const ask = Array.isArray(result?.ask) && result.ask.length ? result.ask.map(item => String(item)).slice(0, 3) : null;
 const brief=outingBrief(line,history);
 if(brief.length)for(const plan of plans)plan.brief=brief;
 const memoryNotice=commit();
 return { reply: out, plans, ask, model: c.model, ...(memoryNotice?{memoryNotice}:{}) };
}

async function analyzeBatch({cards,facts}={}){
  const list=(Array.isArray(cards)?cards:[]).slice(0,12).map(card=>({name:String(card?.name||'').trim().slice(0,60)})).filter(card=>card.name);
  if(!list.length)throw problem('没有要分析的地方');
  const lines=(Array.isArray(facts)?facts:[]).slice(0,10).map(line=>String(line||'').trim().slice(0,220)).filter(Boolean);
  if(!lines.length)throw problem('没有可分析的东西');
  const c=ready();
  const settings=modelSettings(c);
  const {text,toolCalls}=await generateText({
   model:model(c),
   prompt:`${ANALYSIS_PROMPT}\n\n事实清单（只有这些是可信的）：\n${lines.map(line=>`- ${line}`).join('\n')}`,
   tools:{write_analysis:{description:'把这份分析分条交回来',inputSchema:z.object({points:z.array(z.object({label:z.string().min(1).max(8),text:z.string().min(1).max(120)})).min(1).max(6)})}},
   toolChoice:'required',
   temperature:0.4,
   maxOutputTokens:600,
   ...(settings.providerOptions?{providerOptions:settings.providerOptions}:{})
  });
  const call=(toolCalls||[]).find(item=>item.toolName==='write_analysis');
  const rawPoints=Array.isArray(call?.input?.points)?call.input.points:[];
  /* 分条这条路是主路：标签在面板上做成加粗的行首，人扫一眼就知道哪条在说吃饭。
     清洗（标签削到四个字、一条只留一句话、同一个标签只留一条）在 lib/analysis-points.js。 */
  const points=cleanAnalysisPoints(rawPoints);
  if(points.length)return {points,text:pointsText(points)};
  /* 分条全被挡掉（每条都在交代「清单没给」），或者它压根没按格式交、直接吐了一段。
     两条都退回一段话：宁可多一句废话，也不能一个字都不给。 */
  let out=String(rawPoints.map(item=>item?.text).filter(Boolean).join('')||call?.input?.text||text||'').replace(/\*\*/g,'').replace(/\s*\n+\s*/g,' ').trim();
  if(!out)throw problem('分析没生成出来，再点一次试试');
  /* 它爱在末尾补一句「清单里没给，就不提了」—— 那是它对我说的话，不是对人说的。
     试了三次提示词还是会漏，所以这里按句删：带这几个词的句子整句不要，
     全删空了就还是用它原来那句（宁可多一句废话，也不能一个字都不给）。 */
  const kept=out.split(/(?<=。)/).filter(line=>!/清单|没给|不提/.test(line));
  if(kept.length)out=kept.join('').trim();
  /* 面板只有两行的位置。超了就在最后一句完整的话上收口，不硬切半个字。 */
  if(out.length>240){
   const cut=out.slice(0,240), stop=Math.max(cut.lastIndexOf('。'),cut.lastIndexOf('！'),cut.lastIndexOf('？'));
   out=stop>60?cut.slice(0,stop+1):`${cut}…`;
  }
  return {text:out};
 }
 return {config,memory,travelReference,open,get,message,apply,stop,chatInspiration,testConnection,testSocialConnection:()=>social.test(),profiles,references,parseNote,groundNote,analyzeBatch,writeStory,storyCard};
}
