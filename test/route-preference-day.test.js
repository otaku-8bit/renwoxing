import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWorkspacePlan} from '../lib/workspace.js';
import {prepareProposal} from '../lib/agent/tools.js';
import {adoptPendingDay} from '../lib/agent/adopt-day.js';

const first='2027-02-03',last='2027-02-04';
const origin={id:'a',name:'出发',location:[113.32,23.13],source:'amap'};
const stop=(id,name)=>({...origin,id,name,duration:40,category:'walk'});
const day=(date,place)=>({date,items:[place],startTime:'09:00',endTime:'19:00',note:'',companions:null});
const input={summary:'调整第二天的路线',days:[{date:last,items:[{placeId:'c',duration:40}]}]};
function fixture(){
  const workspace={days:[day(first,stop('b','公园')),day(last,stop('c','展览馆'))],pool:[]};
  const request={origin,date:first,endDate:last,transport:'transit',startTime:'09:00',endTime:'19:00',returnHome:true,isDraft:false,transitPreference:'fastest'};
  const provider={mode:'amap',route:async(a,b,mode,date,time,preference)=>({
    source:'amap',fare:3,minutes:{fastest:10,fewerTransfers:15,lessWalking:20}[preference]??10,details:{transitPreference:preference}
  })};
  return {provider,create:options=>buildWorkspacePlan({},structuredClone(workspace),provider,{...request,...options})};
}

test('只重写提案选中日的公交偏好，保留旧设置和逐段交通，返程随当天',async()=>{
  const {provider,create}=fixture();
  const old=await create({dailyTransitPreferences:{[first]:'fewerTransfers'}});
  const propose=async(choice,spec=input)=>(await prepareProposal(old,spec,{},[],provider,choice)).plan;
  const pending=await propose('lessWalking');
  assert.deepEqual(pending.request.dailyTransitPreferences,{[first]:'fewerTransfers',[last]:'lessWalking'});
  assert.deepEqual(old.request.dailyTransitPreferences,{[first]:'fewerTransfers'});
  assert.equal(pending.request.transitPreference,'fastest');
  assert.deepEqual(pending.stops.map(s=>s.travel.minutes),[15,20]);
  assert.equal(pending.returnLeg.minutes,20);
  for(const choice of [undefined,'unknown',null]){
    const same=await propose(choice);
    assert.deepEqual(same.request.dailyTransitPreferences,old.request.dailyTransitPreferences);
    assert.equal(same.returnLeg.minutes,10);
  }
  const mode=structuredClone(input);
  mode.days[0].items[0].transport='walking';
  const walk=await propose('lessWalking',mode);
  assert.equal(walk.stops[1].travel.transport,'walking');
  assert.equal(walk.stops[1].travel.details.transitPreference,undefined);
  await assert.rejects(prepareProposal(old,input,{},['c'],provider,'lessWalking'),/锁定/);
});

test('只采用第二天时，第一天的未确认偏好仅在草稿中保留',async()=>{
  const {provider,create}=fixture();
  const official=await create({dailyTransitPreferences:{[first]:'fastest'}});
  const pending=await create({dailyTransitPreferences:{[first]:'fewerTransfers'},isDraft:true});
  pending.version=official.version+1;
  const {plan:proposalPlan}=await prepareProposal(pending,input,{},[],provider,'lessWalking');
  let confirmed,replayed;
  const revisions={
    confirmed:()=>({body:JSON.stringify(official)}),
    pending:()=>({body:JSON.stringify(pending),baseVersion:official.version,focusDate:first}),
    confirmPartial(id,active,edit,next,replay,guard){guard();confirmed=next;replayed=replay;}
  };
  const applied=await adoptPendingDay({revisions,id:'demo',old:pending,draftDay:proposalPlan.workspace.days[1],proposalPlan,provider,getRun:()=>null});
  assert.deepEqual(confirmed.request.dailyTransitPreferences,{[first]:'fastest',[last]:'lessWalking'});
  assert.deepEqual(replayed.request.dailyTransitPreferences,{[first]:'fewerTransfers',[last]:'lessWalking'});
  assert.deepEqual(confirmed.stops.map(s=>s.travel.minutes),[10,20]);
  assert.deepEqual(replayed.stops.map(s=>s.travel.minutes),[15,20]);
  assert.equal(applied.hasPendingEdit,true);
  assert.equal(applied.focusDate,first);
});
