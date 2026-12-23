import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {adoptPendingDay} from '../lib/agent/adopt-day.js';
import {createPlanRevisions} from '../lib/plan-revisions.js';
import {createProvider} from '../lib/provider.js';
import {createPlan,editPlan} from '../lib/planner.js';
import {samplePlaces} from '../lib/places.js';
import {prepareProposal} from '../lib/agent/tools.js';
import {importTickets} from '../lib/tickets.js';

const [origin,first,second,third]=samplePlaces;
const date='2027-02-05',last='2027-02-06',id='plan';
const provider=createProvider({key:''});
const req={origin,city:'广州市',date,endDate:last,startTime:'09:00',endTime:'21:00',transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[first,second,third],companions:[],returnHome:false};
const change=(plan,action,data={})=>editPlan(plan,{type:'workspace',action,...data},provider);
async function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('create table plans(id text primary key,body text);create table date_runs(plan_id text);create table deleted_plans(id text);create table plan_history(id text,version integer,body text,primary key(id,version))');
 const revisions=createPlanRevisions(db);
 let plan=await createPlan(req,provider);
 plan=await change(plan,'assign',{id:first.id,date});
 plan=await change(plan,'assign',{id:second.id,date:last});
 plan=await change(plan,'confirm');
 db.prepare('insert into plans values(?,?)').run(id,JSON.stringify(plan));
 const official=()=>JSON.parse(revisions.confirmed(id).body);
 const edit=()=>revisions.get(id);
 const save=(next,focusDate)=>revisions.save(id,revisions.row(id),next,{focusDate});
 const modify=async (day=date,value={startTime:'10:00'})=>save(await change(edit(),'day',{date:day,value}),day);
 const snapshot=()=>[revisions.confirmed(id),revisions.pending(id),db.prepare('select * from plan_history order by version').all()];
 async function input(){
  const old=edit();
  const {plan:proposalPlan}=await prepareProposal(old,{summary:'第二天上午稍晚出发',days:[{date:last,startTime:'11:00',items:[{placeId:second.id,duration:40}]}]}, {},[],provider);
  return {revisions,id,provider,old:{...old,id},draftDay:proposalPlan.workspace.days[1],proposalPlan,getRun:()=>null};
 }
 return {db,revisions,save,official,edit,modify,snapshot,input};
}

test('单日采用只确认选中日，原票的其他修改、待安排和编辑落点都可继续',async t=>{
 const f=await fixture(t),before=f.official();
 await f.modify(date,{startTime:'10:00',note:'等同伴到齐'});
 const pending=f.edit();
 const arg=await f.input();
 const applied=await adoptPendingDay(arg);
 const current=f.official(),draft=f.edit();
 assert.deepEqual(current.workspace.days[0],before.workspace.days[0]);
 assert.deepEqual(draft.workspace.days[0],pending.workspace.days[0]);
 assert.deepEqual(current.workspace.pool,before.workspace.pool);
 assert.deepEqual(current.workspace.days[1],draft.workspace.days[1]);
 assert.equal(current.request.dailyStartTimes[date],'09:00');
 assert.equal(draft.request.dailyStartTimes[date],'10:00');
 assert.equal(current.request.dailyStartTimes[last],'11:00');
 assert.equal(current.workspace.days[1].items[0].duration,40);
 assert.equal(current.request.isDraft,false);
 assert.equal(draft.request.isDraft,true);
 assert.equal(f.revisions.pending(id).baseVersion,current.version);
 assert.ok(draft.version>current.version&&current.version>pending.version);
 assert.equal(applied.hasPendingEdit,true);
 assert.equal(applied.focusDate,date);
 assert.equal(applied.version,draft.version);
 await assert.rejects(adoptPendingDay(arg),{status:409});
 await f.modify(date,{startTime:'10:30'});
 assert.equal(f.official().workspace.days[0].startTime,'09:00');
 f.save(await change(f.edit(),'confirm'));
 assert.equal(f.official().workspace.days[0].startTime,'10:30');
 assert.equal(f.official().workspace.days[1].startTime,'11:00');
 assert.equal(f.revisions.pending(id),undefined);
});

test('只有选中日曾修改，采用后不产生空的待确认版本',async t=>{
 const f=await fixture(t);
 await f.modify(last);
 const result=await adoptPendingDay(await f.input());
 assert.equal(f.revisions.pending(id),undefined);
 assert.equal(result.hasPendingEdit,false);
 assert.equal(f.official().workspace.days[1].startTime,'11:00');
});

test('跨日移站、全程设置变化、选中日锁定站被移除都不能静默合并',async t=>{
 for(const kind of ['moved','settings','lock']){
  const f=await fixture(t);
  await f.modify();
  if(kind==='settings')f.save(await change(f.edit(),'transportPreference',{value:'taxi'}));
  const arg=await f.input();
  if(kind==='moved')arg.draftDay.items.push(f.edit().workspace.days[0].items[0]);
  if(kind==='lock'){arg.lockedIds=[second.id];arg.draftDay.items=[];}
  const prior=f.snapshot();
  await assert.rejects(adoptPendingDay(arg),{status:409});
  assert.deepEqual(f.snapshot(),prior);
 }
});

test('新录入的车票只在待确认版也不允许被单日提议移除',async t=>{
 const f=await fixture(t);
 const {next}=await importTickets(f.official(),[{journeyMode:'rail',name:'G123',departure:'广州南',destination:'深圳北',ticketDate:last,ticketArrivalDate:last,fixedStart:'17:00',ticketEnd:'18:00'}],provider);
 f.save(next,last);
 const old=f.edit(),draftDay=structuredClone(old.workspace.days[1]);
 draftDay.items=draftDay.items.filter(item=>!item.ticketLocked);
 const prior=f.snapshot();
 await assert.rejects(adoptPendingDay({db:f.db,revisions:f.revisions,id,old,draftDay,provider,getRun:()=>null}),{code:'TICKET_LOCKED'});
 assert.deepEqual(f.snapshot(),prior);
});

test('试算时出发、确认版或编辑版更新、会话换稿，拒绝旧写入并保留最新状态',async t=>{
 for(const kind of ['run','confirmed','pending','session']){
  const f=await fixture(t);
  await f.modify();
  const arg=await f.input();
  let race=false,expected;
  const slow={...provider,async route(...args){
   if(!race){
    race=true;
    if(kind==='confirmed'||kind==='pending'){
     const table=kind==='confirmed'?'plans':'plan_edits';
     const next=kind==='confirmed'?f.official():f.edit();
     next.version++;
     f.db.prepare('update '+table+' set body=? where id=?').run(JSON.stringify(next),id);
    }
    expected=f.snapshot();
   }
   return provider.route(...args);
  }};
  await assert.rejects(adoptPendingDay({...arg,provider:slow,getRun:()=>kind==='run'&&race?{status:'active'}:null,assertCurrent:()=>!(kind==='session'&&race)}),{status:409});
  assert.equal(race,true);
  assert.deepEqual(f.snapshot(),expected);
 }
});

test('重放待确认版失败，回滚确认版、历史与待确认版',async t=>{
 const f=await fixture(t);
 await f.modify();
 const arg=await f.input(),prior=f.snapshot();
 f.db.exec("create trigger block_replay before insert on plan_edits begin select raise(abort,'replay failed'); end");
 await assert.rejects(adoptPendingDay(arg),/replay failed/);
 assert.deepEqual(f.snapshot(),prior);
});


test('仅增加一步撤销，撤销后其他日编辑、备选和原确认版历史均保留',async t=>{
 const f=await fixture(t),original=f.official();
 await f.modify();
 const draft=f.edit();
 draft.backups={[first.id]:[{place:third,at:'2026-12-01T12:00:00Z'}]};
 draft.version++;
 f.save(draft,date);
 const before=f.snapshot()[2],pending=f.edit();
 await adoptPendingDay(await f.input());
 assert.deepEqual(f.edit().backups,pending.backups);
 assert.equal(f.official().backups,undefined);
 const history=f.snapshot()[2],previous=history.at(-1);
 assert.equal(history.length,before.length+1);
 assert.deepEqual(history.slice(0,-1),before);
 assert.deepEqual(JSON.parse(history.find(row=>row.version===original.version).body),original);
 assert.deepEqual(JSON.parse(previous.body),pending);
 const restored={...JSON.parse(previous.body),version:f.edit().version+1};
 f.revisions.save(id,f.revisions.row(id),restored,{undoVersion:previous.version});
 assert.deepEqual(f.edit().workspace,pending.workspace);
 assert.deepEqual(f.edit().backups,pending.backups);
 assert.equal(f.revisions.pending(id).baseVersion,f.official().version);
 assert.deepEqual(f.snapshot()[2],before);
});

test('前一天末站不同、或下一天的出发地会被改动，都须先核对跨日安排',async t=>{
 for(const earlier of [true,false]){
  const f=await fixture(t);
  await f.modify();
  const arg=await f.input(),prior=f.snapshot();
  arg.proposalPlan.workspace.days[0].items=[{...third,duration:35}];
  if(earlier)arg.draftDay=arg.proposalPlan.workspace.days[0];
  await assert.rejects(adoptPendingDay(arg),/其他日期/);
  assert.deepEqual(f.snapshot(),prior);
 }
});

test('待确认版不能绕过已确认的必去、守时或完全锁定',async t=>{
 for(const level of ['must','time','all']){
  const f=await fixture(t),original=f.official();
  for(const p of [original.workspace.days[1].items[0],original.stops[1].place]){
   p.lock=level;
   if(level!=='must')p.fixedStart='11:00';
  }
  f.db.prepare('update plans set body=? where id=?').run(JSON.stringify(original),id);
  await f.modify();
  const draft=f.edit();
  for(const p of [draft.workspace.days[1].items[0],draft.stops[1].place]){
   p.lock='none';
   delete p.fixedStart;
  }
  draft.version++;
  f.save(draft,last);
  const prior=f.snapshot();
  await assert.rejects(adoptPendingDay(await f.input()),/必去|守时|锁定/);
  assert.deepEqual(f.snapshot(),prior);
 }
});
