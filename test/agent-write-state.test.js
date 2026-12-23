import test from 'node:test';
import assert from 'node:assert/strict';
import {createTravelTools} from '../lib/agent/tools.js';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';

const date='2026-10-05';
const origin=samplePlaces[0],spot=samplePlaces[1];
const items=[{placeId:spot.id,duration:60}];
const input={summary:'推迟出发',days:[{date,startTime:'15:00',items}]};

async function fixture(){
 const provider=createProvider({key:''});
 const request={origin,city:'广州市',date,endDate:date,startTime:'14:00',endTime:'21:30',
  transport:'walking',workspaceMode:true,selectionMethod:'explicit',
  selectedPlaces:[spot],companions:[],returnHome:false};
 const plan={...await createPlan(request,provider),version:1};
 const session={candidates:{},lockedIds:[],sources:[],context:[]};
 return {plan,session,provider,allowBackup:true,onEvent(){}};
}

test('冻结行程保留读取与查询，关闭草稿、备选与排程试算',async()=>{
 const base=await fixture();
 for(const previewOnly of [false,true]){
  const tools=createTravelTools({...base,canEditPlan:()=>false,previewOnly});
  assert.ok(tools.read_plan&&tools.search_places&&tools.estimate_route);
  assert.equal(tools.propose_itinerary,undefined);
  assert.equal(tools.preview_itinerary,undefined);
  assert.equal(tools.save_backup,undefined);
 }
});

test('查询备选地点时出发或取消请求，不能在查询返回后写入',async()=>{
 const base=await fixture();
 base.plan.stops=[{date,place:{...spot,lock:'none',mustGo:false}}];
 for(const interrupt of ['start','abort']){
  const controller=new AbortController();
  let editable=true,writes=0,queries=0;
  const provider={...base.provider,placeById:async()=>{
   queries++;
   if(interrupt==='start')editable=false;
   else controller.abort();
   return samplePlaces[2];
  }};
  const tools=createTravelTools({...base,provider,signal:controller.signal,
   canEditPlan:()=>editable,commitBackup:()=>{writes++;}});
  const result=await tools.save_backup.execute({station:'1',placeId:samplePlaces[2].id});
  assert.equal(queries,1);
  assert.match(result.error,/不能修改|已停止/);
  assert.equal(writes,0);
 }
});

test('草稿计算时行程开始，保留原会话草稿',async()=>{
 const base=await fixture();
 const previous={id:'previous'};
 base.session.proposal=previous;
 let editable=true;
 const provider={...base.provider,route:async(...args)=>{
  editable=false;
  return base.provider.route(...args);
 }};
 const tools=createTravelTools({...base,provider,canEditPlan:()=>editable});
 const result=await tools.propose_itinerary.execute(input);
 assert.match(result.error,/不能修改/);
 assert.equal(base.session.proposal,previous);
});

test('假设轮与草稿轮互斥：试算返回排程并保留已有草稿和正式行程',async()=>{
 const base=await fixture();
 const draftTools=createTravelTools(base);
 assert.equal(draftTools.preview_itinerary,undefined);
 assert.ok(draftTools.propose_itinerary&&draftTools.save_backup);
 const draft=await draftTools.propose_itinerary.execute({summary:'当前安排',days:[{date,items}]});
 assert.ok(draft.proposalId);
 const previous=base.session.proposal;
 const voluntary=await draftTools.propose_itinerary.execute({...input,preview:true});
 assert.equal(voluntary.preview,true);
 assert.equal(base.session.proposal,previous);
 const current=previous.plan;
 const snapshot=structuredClone(current);
 const tools=createTravelTools({...base,plan:current,previewOnly:true});
 assert.equal(tools.save_backup,undefined);
 assert.equal(tools.propose_itinerary,undefined);
 const result=await tools.preview_itinerary.execute(input);
 assert.ok(!result.error,result.error);
 assert.equal(result.before.stops[0].id,spot.id);
 assert.equal(result.after.stops[0].id,spot.id);
 assert.notEqual(result.before.stops[0].arrival,result.after.stops[0].arrival);
 assert.ok(Array.isArray(result.after.issues));
 assert.deepEqual(current,snapshot);
 assert.equal(base.session.proposal,previous);
});

test('外部网页与社交检索发出前剔除带姓名的请求，公开查询可用',async()=>{
 const base=await fixture();
 const calls=[];
 const tools=createTravelTools({...base,privateNames:['小李','Ann','山'],
  social:{search:async(platform,query)=>{calls.push(query);return []}},
  research:async query=>{calls.push(query);return []},
 });
 const web=query=>tools.research_web.execute({query});
 const posts=query=>tools.search_social_posts.execute({platform:'xiaohongshu',query});
 assert.match((await web('广州 小 李 喜欢的餐厅')).error,/档案姓名/);
 assert.match((await posts('广州 小李 餐厅')).error,/档案姓名/);
 assert.match((await posts('ANN 广州 餐厅')).error,/档案姓名/);
 assert.match((await web('查Ａｎｎ喜欢的店')).error,/档案姓名/);
 assert.deepEqual(calls,[]);
 assert.deepEqual(await web('Nanning 山顶路线'),[]);
 assert.equal((await posts('广州 越秀区 川菜')).error,undefined);
 assert.deepEqual(calls,['Nanning 山顶路线','广州 越秀区 川菜']);
});
