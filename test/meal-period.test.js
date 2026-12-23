import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
import {PLAN_KIND,PLAN_MINUTES,mealWindow} from '../lib/day-budget.js';
import {prepareProposal,createTravelTools} from '../lib/agent/tools.js';
import {createInspirationTools} from '../lib/agent/inspiration.js';

const provider=createProvider({key:''});
const date='2027-01-17';
const request={date,endDate:date,startTime:'09:00',endTime:'21:00',origin:samplePlaces[0],
  city:'广州',transport:'walking',returnHome:false,startFromOrigin:false,selectionMethod:'explicit'};
const restaurant={id:'test-food',name:'街角小馆',category:'dinner',location:[113.3,23.1],
  source:'search',hours:'07:00-22:00',duration:60};
const planOf=place=>createPlan({...request,selectedPlaces:[place]},provider);

test('旧晚餐保持原时刻，新餐次使用独立窗口，预约和营业时间优先',async()=>{
 for(const [extra,start] of [
  [{},'17:30'],[{mealPeriod:'any'},'09:00'],[{mealPeriod:'breakfast'},'09:00'],
  [{mealPeriod:'lunch'},'11:00'],[{mealPeriod:'dinner'},'17:30'],
  [{mealPeriod:'lunch',fixedStart:'10:30'},'10:30'],
  [{mealPeriod:'lunch',hours:'12:30-20:00'},'12:30'],
 ]){
  const plan=await planOf({...restaurant,...extra});
  assert.equal(plan.stops[0].begin,start,JSON.stringify(extra));
 }
 const late=await createPlan({...request,startTime:'15:00',selectedPlaces:[{...restaurant,mealPeriod:'lunch'}]},provider);
 assert.equal(late.status,'needs-verification');
 assert.ok(late.issues.some(issue=>issue.includes('常用午餐时段')));
});

test('正式助手草稿传递午餐，仅调停留会保留餐次',async()=>{
 const plan=await createPlan({...request,selectedPlaces:[restaurant],workspaceMode:true},provider);
 const propose=async (base,extra)=>(await prepareProposal(base,{summary:'安排午饭',days:[{date,items:[{placeId:restaurant.id,duration:60,...extra}]}]}, {},[],provider)).plan;
 const first=await propose(plan,{mealPeriod:'lunch'});
 assert.equal(first.workspace.days[0].items[0].mealPeriod,'lunch');
 assert.equal(first.stops[0].begin,'11:00');
 assert.equal((await propose(first,{})).stops[0].begin,'11:00');
 assert.equal(plan.workspace.days[0].items.length,0);
});

test('灵感方案中的餐馆经挑日子、创建计划进入当天午餐',async()=>{
 const card={id:'card1',placeId:restaurant.id,art:'food',name:restaurant.name,city:'广州',location:'113.3,23.1'};
 let plans=[];
 const tools=createInspirationTools({db:null,provider,city:'广州',seed:[{...card,artLabel:'餐厅'}],onPlans:value=>{plans=value;}});
 await tools.present_plans.execute({plans:[{title:'去吃午饭',stops:[{ref:1,mealPeriod:'lunch'}]}]});
 assert.equal(plans[0].stops[0].mealPeriod,'lunch');
 const source=fs.readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8');
 const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const ctx=vm.createContext({PLAN_KIND,PLAN_MINUTES,planSets:[plans],likedCache:new Map([[card.id,card]])});
 const functions=[
  source.slice(source.indexOf('function dayPlace('),source.indexOf('const dayTargetId')),
  source.slice(source.indexOf('function takePlan('),source.indexOf('/* 交给模型的是用户真正留下的',source.indexOf('function takePlan('))),
  app.slice(app.indexOf('function adoptCards('),app.indexOf('/* 这一批地方主要在哪座城',app.indexOf('function adoptCards(')))
 ];
 const places=vm.runInContext(functions.join('\n')+`
 let chosenPlaces=[];
 function openDayPicker(cards){adoptCards(cards.map(c=>({...dayPlace(c),placeId:c.placeId})));}
 takePlan(0,0);chosenPlaces`,ctx);
 assert.equal(card.mealPeriod,undefined);
 const plan=await createPlan({...request,workspaceMode:true,seedDays:[date],selectedPlaces:structuredClone(places)},provider);
 assert.equal(plan.stops[0].place.id,restaurant.id);
 assert.equal(mealWindow(plan.stops[0].place).label,'午餐');
 assert.equal(plan.stops[0].begin,'11:00');
});


test('实际地图适配器无类别检索、补查详情后仍能按午餐排，详情分类优先于名字',async()=>{
 const plan=await createPlan({...request,selectedPlaces:[],workspaceMode:true},provider);
 let detail={typecode:'050101',type:'餐饮服务;中餐厅;粤菜'};
 const poi={id:'B0TST12345',name:'山色',location:'113.3,23.1',address:'山前路',cityname:'广州'};
 const upstream=createProvider({key:'test-key',fetcher:async url=>{
  const isDetail=url.pathname.endsWith('/detail');
  return Response.json({status:'1',pois:[{...poi,...(isDetail?detail:{typecode:'050101',type:'餐饮服务;中餐厅;粤菜'})}]});
 }});
 const session={candidates:{},lockedIds:[],sources:[]};
 const tools=createTravelTools({plan,session,provider:upstream,onEvent:()=>{}});
 const result=await tools.search_places.execute({query:'山色',category:'origin',city:'广州'});
 assert.equal(result.items[0].category,'dinner');
 const input={summary:'午餐',days:[{date,items:[{placeId:poi.id,duration:45,mealPeriod:'lunch'}]}]};
 for(const typecode of ['050101','']){
  detail={typecode,type:'餐饮服务;中餐厅;粤菜'};
  assert.equal((await tools.place_detail.execute({id:poi.id})).category,'dinner');
  const draft=await tools.propose_itinerary.execute(input);
  assert.ok(draft.proposalId);
  assert.equal(session.proposal.plan.stops[0].begin,'11:00');
 }
 detail={typecode:'140100',type:'科教文化服务;博物馆',name:'餐厅博物馆'};
 assert.equal((await tools.place_detail.execute({id:poi.id})).category,'exhibition');
 assert.match((await tools.propose_itinerary.execute(input)).error,/餐次只能用于餐饮站点/);
});
