import test from 'node:test';
import assert from 'node:assert/strict';
import {MockLanguageModelV3} from 'ai/test';
import {createInspirationTools, MODE_LABELS, runInspirationChat} from '../lib/agent/inspiration.js';
import {pickMode, sceneText} from '../lib/agent/scenes.js';

test('选择玩法沿用三个原入口，纯询问不发模型或地图请求', async () => {
  const result = await runInspirationChat({text:'想出去玩', history:[]});
  assert.deepEqual(result.ask, MODE_LABELS);
  assert.deepEqual(result.plans, []);
  assert.equal(pickMode({text:'2', history:[{role:'assistant',text:result.text}]}), 'quiet');
});

test('对比优先于单个玩法；修改和序号跟随上次实际展示的方案', () => {
  assert.equal(pickMode({text:'出去逛和安静待着，两套都给我对比一下'}), 'all');
  assert.equal(pickMode({text:'不用对比了，想安静待着'}), 'quiet');
  const first = [{role:'assistant',text:'安静待着：留一下午在美术馆。'}];
  assert.equal(pickMode({text:'预算改成 150，地点照旧', history:first}), 'quiet');
  const both = [{role:'assistant',text:'有点仪式感：看夜景。出去逛：逛老街。'}];
  assert.equal(pickMode({text:'按第二套，预算改成 150', history:both}), 'wander');
  assert.equal(pickMode({text:'预算改成 150', history:both}), null);
  assert.match(sceneText(['budget']), /未知项/);
  assert.doesNotMatch(sceneText(['time', 'budget']), /18:30|20:30|21:30|钱明显没花完/);
});

test('路线采用每段计划出发时刻，校验真实日历日期和 24 小时时间', async () => {
  const calls = [];
  const provider = {
    search: async (name) => [{name, citycode:'020'}],
    route: async (...args) => {
      calls.push(args);
      return {minutes:18, fare:3, distanceKm:5, transport:'transit', source:'amap'};
    }
  };
  const seed = [{name:'博物馆',location:[113.3,23.1]}, {name:'酒店',location:[113.4,23.1]}];
  const {estimate_route: route} = createInspirationTools({seed, provider});
  const input = {from:'博物馆',to:'酒店',transport:'transit',date:'2028-02-29',time:'17:15'};
  assert.ok(route.inputSchema.safeParse(input).success);
  assert.ok(!route.inputSchema.safeParse({...input,date:'2027-02-29'}).success);
  assert.ok(!route.inputSchema.safeParse({...input,time:'24:15'}).success);
  const data = await route.execute(input);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(2), ['transit', '2028-02-29', '17:15']);
  assert.equal(data.source, 'amap');
  assert.equal(data.date, input.date);
  assert.equal(data.time, input.time);
});

test('正式生成保留历史和工具，但页面已回显的本条要求只发一次', async () => {
  const text = '预算改成 150，地点照旧';
  const history = [
    {role:'user',text:'安静待着，明天下午看展'},
    {role:'assistant',text:'安静待着：在省博看展。'},
    {role:'user',text},
  ];
  let prompt;
  const model = new MockLanguageModelV3({doGenerate: async options => {
    prompt = options.prompt;
    assert.ok(options.tools.some(tool => tool.name === 'estimate_route'));
    assert.ok(options.tools.some(tool => tool.name === 'present_plans'));
    return {
      content:[{type:'text',text:'沿用省博，只调整预算。'}],
      finishReason:{unified:'stop', raw:'stop'},
      usage:{inputTokens:{total:100}, outputTokens:{total:20}}, warnings:[]
    };
  }});
  await runInspirationChat({text,history,model,config:{model:'fixture'}});
  const userTurns = prompt.filter(message => message.role === 'user');
  assert.equal(userTurns.length, 2);
  assert.ok(JSON.stringify(userTurns[0]).includes('明天下午看展'));
  assert.ok(JSON.stringify(userTurns[1]).includes(text));
  assert.match(prompt.find(message=>message.role==='system').content, /按「安静待着」写/);
});

test('已选点可直接排，纸条保留原地点、可核实的零元和未知花费', async () => {
  let steps = 0;
  const plans = [
    {title:'省博', stops:[1], cost:0},
    {title:'只看展', stops:[1]},
  ];
  const model = new MockLanguageModelV3({doGenerate: async options => {
    steps++;
    assert.match(options.prompt[0].content, /按已选地点和用户给的时段直接判断/);
    return {
      content: steps === 1
        ? [{type:'tool-call',toolCallId:'make-plan',toolName:'present_plans',input:JSON.stringify({plans})}]
        : [{type:'text',text:'先去省博。'}],
      finishReason:{unified:steps === 1 ? 'tool-calls' : 'stop'}, warnings:[],
      usage:{inputTokens:{total:100},outputTokens:{total:20}},
    };
  }});
  const result = await runInspirationChat({text:'这几个点帮我排一下',places:[{key:'museum',name:'省博'}],model,config:{model:'fixture'}});
  assert.equal(steps, 2);
  assert.equal(result.ask, null);
  assert.equal(result.plans[0].stops[0].key,'museum');
  assert.equal(result.plans[0].cost, 0);
  assert.equal(result.plans[1].cost, null);
});

test('没有划卡但给出了目的地和截止时间，可以直接判断并澄清返程终点', async () => {
  let steps = 0;
  const model = new MockLanguageModelV3({doGenerate: async options => {
    steps++;
    assert.match(options.prompt[0].content, /按已选地点和用户给的时段直接判断/);
    return {content:[{type:'text',text:'你准备六点前回到哪里？'}],finishReason:{unified:'stop'},warnings:[],
      usage:{inputTokens:{total:100},outputTokens:{total:20}}};
  }});
  const result = await runInspirationChat({text:'明天下午去省博，六点前回家',model,config:{model:'fixture'}});
  assert.equal(steps,1);
  assert.equal(result.ask, null);
  assert.deepEqual(result.plans, []);
  assert.match(result.text,/回到哪里/);
});

test('从高德适配器走到工具层，分辨同名、保留查询时间、公交策略及未知指标',async()=>{
 const {createProvider}=await import('../lib/provider.js');
 const requests=[];
 const provider=createProvider({key:'fixture',fetcher:async url=>{
  requests.push(url);
  if(url.pathname.endsWith('/place/text'))return Response.json({status:'1',pois:['博物馆','博物馆','公园'].map((name,i)=>({
   id:'B00'+i,name,citycode:i===1?'0755':'020',cityname:i===1?'深圳市':'广州市',location:'113.'+(3+i)+',23.1'
  }))});
  return Response.json({status:'1',route:{transits:[
   {cost:{duration:'600'},walking_distance:'820',distance:'4900'},
   {cost:{duration:'1200'},walking_distance:'120',distance:'5100'}]}});
 }});
 const tools=createInspirationTools({provider,city:'广州',transitPreference:'lessWalking'});
 const data=await tools.search_places.execute({query:'博物馆',limit:6});
 assert.equal(data.items[0].source,'amap');assert.ok(data.items[0].fetchedAt);
 const leg={from:'博物馆',to:'公园',date:'2027-02-05',time:'14:30',transport:'transit'};
 assert.match((await tools.estimate_route.execute(leg)).error,/同名地点/);
 assert.equal(requests.length,1);
 const route=await tools.estimate_route.execute({...leg,from:'B000'});
 assert.equal(route.minutes,20);assert.equal(route.walkingMeters,120);assert.equal(route.transfers,null);assert.ok(route.fetchedAt);
 const q=requests[1].searchParams;
 assert.equal(q.get('strategy'),'3');assert.equal(q.get('time'),'14-30');assert.equal(q.get('date'),leg.date);
});
