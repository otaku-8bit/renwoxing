import test from 'node:test';
import assert from 'node:assert/strict';
import {MockLanguageModelV3} from 'ai/test';
import {runInspirationChat,createInspirationTools} from '../lib/agent/inspiration.js';
import {meetingQuestion,stationQuery} from '../lib/agent/nearby-meeting.js';
import {outingPolicy} from '../lib/agent/outing-plan.js';
import {keepIdeaGrounded} from '../lib/agent/outing-input.js';

const q='第一次约会，明天下午三点到六点在广州珠江新城碰头，两个人总共两百，别安排走太远。帮我挑一两个能聊聊天的具体地方。';
const p=(id,name,costPerPerson=30)=>({id,name,city:'广州市',district:'天河区',typeLabel:'餐饮服务 · 咖啡厅',costPerPerson,source:'amap',location:[113,23],distanceKm:.12});
const o={...p('BO','珠江新城(地铁站)'),typeLabel:'地铁站'};
const a=p('BA','春天咖啡'),b=p('BB','松林咖啡',29);
function fixture(){
 const model=new MockLanguageModelV3({doGenerate:async()=>({
  content:[{type:'text',text:JSON.stringify({station:'珠江新城',city:'广州',priority:'chat',date:'2027-03-12'})}],
  warnings:[],finishReason:{unified:'stop'},usage:{inputTokens:{total:3},outputTokens:{total:3}}
 })});
 const searched=[],routes=[];
 let active=0,peak=0;
 const provider={mode:'amap',search:async query=>{searched.push(query);return [o]},
  nearby:async()=>[a,b,p('BC','牛奶咖啡',131),{...p('BD','隔壁咖啡'),city:'佛山市'}],
  route:async(from,to)=>{
   active++;peak=Math.max(active,peak);routes.push([from.id,to.id]);await new Promise(r=>setTimeout(r,8));active--;
   return {minutes:to.id===o.id?6:3,distanceKm:.15,source:'amap'};
  }};
 return {provider,model,searched,routes,peak:()=>peak,ask:(text=q,options={})=>runInspirationChat({provider,city:'广州',model,config:{model:'mock'},text,...options})};
}
test('简单会面仅提取一次，地名可追溯到原话，两条步行同时核对且方案互斥',async()=>{
 const f=fixture(),x=await f.ask();
 assert.equal(f.model.doGenerateCalls.length,1);
 assert.deepEqual(f.searched,['珠江新城地铁站']);
 assert.deepEqual(f.routes,[['BO','BA'],['BO','BB']]);
 assert.equal(f.peak(),2);
 assert.deepEqual(x.plans.map(p=>[p.variant,p.stops.length]),[['primary',1],['alternative',1]]);
 assert.match(x.text,/2 人约 60 元/);
 assert.doesNotMatch(x.text,/隔壁|牛奶|座位充足/);
});
test('返程单独核实方向，缺反向路线绝不保证赶上',async()=>{
 const question='明天从广州珠江新城地铁站出发，15:00到16:30，帮我找一家能聊天的咖啡店。两人总预算120元，步行往返，四点半必须回到起点。';
 const f=fixture();
 const r=await f.ask(question);
 assert.deepEqual(f.routes,[['BO','BA'],['BA','BO']]);
 assert.match(r.text,/16:19 回到集合点/);
 assert.match(r.text,/16:13 开始往回走/);
 const g=fixture(),route=g.provider.route;
 g.provider.route=async(from,to)=>{if(to.id===o.id)throw Error('没有路线');return route(from,to)};
 const failed=await g.ask(question);
 assert.equal(failed.plans.length,0);assert.match(failed.text,/还没核实/);
});
test('一条路线失败仍保留有证据的选项，同名地铁站先问',async()=>{
 const f=fixture(),route=f.provider.route;
 f.provider.route=(from,to)=>to.id===a.id?Promise.reject(Error('暂时失败')):route(from,to);
 const r=await f.ask();
 assert.deepEqual(r.plans.map(p=>p.stops[0].placeId),['BB']);
 const g=fixture();g.provider.search=async()=>[o,{...o,id:'BN'}];
 assert.match((await g.ask()).text,/哪个区/);assert.equal(g.routes.length,0);
});
test('用户排除品牌、有额外条件或否定查询时不进入快捷会面',()=>{
 for(const part of ['不要连锁','过敏','必须有电梯','不要咖啡','预约','只聊思路','再去看展','地铁站A口','碰头后再去吃饭']){
  const text=q+part;assert.equal(meetingQuestion(text,[],outingPolicy(text,[])),'',part);
 }
 assert.equal(stationQuery(q,'广州',{city:'重庆',station:'珠江新城'}),null);
 assert.equal(stationQuery(q,'广州',{city:'广州',station:'天河'}),null);
 assert.deepEqual(stationQuery(q,'',{city:'广州',station:'珠江新城'}),{area:'广州',name:'珠江新城'});
});
test('同一轮同参数查询合并，方向、时间和新轮次不复用',async()=>{
 const f=fixture(),make=()=>createInspirationTools({provider:f.provider,seed:[o,a]});
 const t=make(),args={from:'BO',to:'BA',transport:'walking',time:'10:00',date:'2027-03-12'};
 await Promise.all([t.estimate_route.execute(args),t.estimate_route.execute(args)]);
 assert.equal(f.routes.length,1);
 await t.estimate_route.execute({...args,from:'BA',to:'BO'});
 await t.estimate_route.execute({...args,time:'11:00'});
 await make().estimate_route.execute(args);
 assert.equal(f.routes.length,4);
});
test('亲子初步建议消除未经查询的气候判断，条件式建议保留',()=>{
 const text='周末带孩子，孩子容易累，给个思路',lim={window:'14:00–16:00'};
 assert.doesNotMatch(keepIdeaGrounded(text,'午后不算暴晒但广州容易闷热。',lim),/不算暴晒|容易闷热/);
 assert.match(keepIdeaGrounded(text,'如果太阳很晒就改室内。',lim),/室内/);
});
test('个人忌口阻止普通咖啡店捷径，时间太短不会查无用路线',async()=>{
 const f=fixture();
 await f.ask(q,{personalNotes:['咖啡因过敏']});
 assert.equal(f.searched.length,0);
 assert.doesNotMatch(JSON.stringify(f.model.doGenerateCalls[0].prompt),/只提取单站步行会面/);
 const g=fixture();
 const r=await g.ask('明天从广州珠江新城地铁站出发，15:00到15:20，两人总预算10元，帮我找一家聊天的咖啡店，步行往返，必须回到起点。');
 assert.equal(r.plans.length,0);assert.equal(g.routes.length,0);
 assert.match(r.text,/20 分钟/);assert.match(r.text,/每人上限约 5 元/);
});
test('只聊临时变化不提供地图调用，也不追究迟到原因',async()=>{
 const f=fixture(),q='第一次约会如果临时下雨又迟到半小时，该怎么调整？不查地图，只给我一个思路。';
 await f.ask(q);
 assert.equal(f.model.doGenerateCalls[0].tools?.length||0,0);
 assert.equal(keepIdeaGrounded(q,'先告诉对方，改在室内见。你迟到是卡在什么事上，能压缩点时间吗？',{}),'先告诉对方，改在室内见。');
});
