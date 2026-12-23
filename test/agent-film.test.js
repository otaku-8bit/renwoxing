/* 助手侧的取景地工具：能不能查、查到的点能不能真的排进行程。
   背景：库和图层早就有了，但助手的工具清单里一直没有它 ——
   用户问「这附近拍过什么」，模型只能凭记忆报片名，或者干脆说不知道。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTravelTools} from '../lib/agent/tools.js';

function build(city='重庆市',seed=[]){
  const plan={request:{origin:{id:'o',name:'起点',city,location:[106.55,29.56]},city,date:'2026-11-21',endDate:'2026-11-21',startTime:'09:00',endTime:'21:00',transport:'walking'},workspace:{days:[{date:'2026-11-21',items:seed,note:'',companions:null,startTime:'09:00',endTime:'21:00'}],pool:[]}};
  const session={candidates:{},sources:[],events:[]};
  const provider={mode:'demo',search:async()=>[],nearby:async()=>[],placeById:async()=>null,route:async()=>({minutes:10,distanceKm:0.8,source:'sample'})};
  const tools=createTravelTools({plan,session,provider,research:async()=>[],social:null,weather:null,onEvent:()=>{},signal:undefined});
  return {plan,session,tools,call:(name,input)=>tools[name].execute(input,{})};
}

test('取景地工具在清单里，并且能按城市查',async()=>{
  const {tools,call,session}=build();
  assert.ok(tools.search_film_locations,'没有这个工具，助手就只能凭记忆编片名');
  const r=await call('search_film_locations',{city:'重庆',limit:6});
  assert.ok(r.total>=10,`重庆至少该有十几处，实际 ${r.total}`);
  assert.equal(r.items.length,6);
  for(const item of r.items){
    assert.ok(item.placeId,'每条都要带高德 placeId，否则排不进行程');
    assert.ok(item.title&&item.scene&&item.shot,'要带片名、场景、机位，只说地名等于白查');
    assert.ok(Array.isArray(item.location)&&item.location.length===2);
  }
  assert.ok(session.candidates[r.items[0].placeId],'查到的点要进候选池，propose_itinerary 才认得');
  assert.match(r.notice,/没收录/,'必须提醒「查不到 ≠ 没拍过」');
});

test('片名检索跨城：不传城市时要查全国',async()=>{
  const {call}=build('重庆市');
  const r=await call('search_film_locations',{title:'无间道',limit:10});
  assert.ok(r.total>=5,`无间道至少 5 处，实际 ${r.total}`);
  assert.ok(r.items.every(item=>item.title.includes('无间道')),'不能混进别的片');
  assert.ok(r.items.every(item=>item.city.includes('香港')),'无间道只该落在香港');
});

test('附近查询：先按城市拿到点，再问它周边，按距离升序',async()=>{
  const {call}=build();
  const city=await call('search_film_locations',{city:'重庆',limit:24});
  const host=city.items.find(item=>item.name==='皇冠大扶梯');
  assert.ok(host,'种子里要有皇冠大扶梯');
  const near=await call('search_film_locations',{nearId:host.placeId,limit:8});
  assert.ok(near.total>=3);
  assert.equal(near.items[0].placeId,host.placeId,'自己要在第一位');
  assert.equal(near.items[0].distanceMeters,0);
  for(let i=1;i<near.items.length;i+=1)assert.ok(near.items[i].distanceMeters>=near.items[i-1].distanceMeters);
  // 没查过的 id 不许瞎猜一个最近的。
  const bad=await call('search_film_locations',{nearId:'B0NOTEXIST'});
  assert.match(bad.error||'',/还没查过/);
});

test('没收录的城市返回空表，不报错也不现编',async()=>{
  const {call}=build('玉溪市');
  const r=await call('search_film_locations',{city:'玉溪'});
  assert.equal(r.total,0);
  assert.deepEqual(r.items,[]);
  assert.match(r.notice,/84/,'要说清库的覆盖范围');
});

test('查到的取景地能直接排进行程草稿',async()=>{
  const {call}=build();
  const r=await call('search_film_locations',{city:'重庆',limit:4});
  const ids=r.items.slice(0,2).map(item=>item.placeId);
  const draft=await call('propose_itinerary',{summary:'把两处取景地排进这一天',days:[{date:'2026-11-21',items:[{placeId:ids[0],duration:40},{placeId:ids[1],duration:40}]}]});
  assert.equal(draft.error,undefined,`排不进去就白做了：${draft.error||''}`);
  const stops=draft.days[0].items.map(item=>item.id);
  assert.deepEqual(stops,ids,'草稿里要就是这两处，坐标不能丢');
  assert.ok(draft.days[0].items.every(item=>Array.isArray(item.location)));
});

test('取景地点没有公交编码：要提前说清下一步，不能把高德的错甩给用户',async()=>{
  const {call}=build();
  const r=await call('search_film_locations',{city:'重庆',limit:2});
  const host=r.items.find(item=>item.name==='皇冠大扶梯')||r.items[0];
  const out=await call('estimate_route',{fromId:'o',toId:host.placeId,transport:'transit',date:'2026-11-21',time:'09:30'});
  assert.match(out.error||'',/公交要城市编码/,'要自己拦住，别让高德回一句「缺少起终点城市信息」');
  assert.match(out.error||'',/place_detail/,'必须给出唯一能解决的那一步');
  // 步行不依赖城市编码，不能被这条拦住。
  const walk=await call('estimate_route',{fromId:'o',toId:host.placeId,transport:'walking',date:'2026-11-21',time:'09:30'});
  assert.equal(walk.error,undefined,'步行不该报错');
  assert.ok(walk.minutes>0);
});

/* 用户说「洪崖洞附近有什么机位」，助手查出来排进行程 —— 那几处不是另一段路，
   它们就在洪崖洞旁边。所以两件事要成立：草稿里紧跟在洪崖洞后面，界面上写在它下面。 */
test('按「某地附近」查出来的打卡点：草稿里排在那一站紧后面',async()=>{
  const probe=build('重庆市');
  const city=await probe.call('search_film_locations',{city:'重庆',limit:6});
  const anchor=city.items.find(item=>item.name==='皇冠大扶梯')||city.items[0];
  /* 洪崖洞本身是行程里已经有的一站，不是取景地库里的一条 —— 走的是「现有行程里的地点附近」。 */
  const host={id:'B0HOST',name:'洪崖洞',category:'walk',city:'重庆市',location:anchor.location,duration:60};
  const {call,session}=build('重庆市',[host]);

  const near=await call('search_film_locations',{nearId:'B0HOST',limit:6});
  assert.ok(near.items.length>1,`这个位置附近该有机位，实际 ${near.items.length}`);
  const spot=near.items.find(item=>session.candidates[item.placeId]?.nearPlaceId==='B0HOST');
  assert.ok(spot,'查出来的点要记住它挂在洪崖洞旁边，否则草稿里只能靠坐标猜顺序');

  /* 3 公里以内才登记成「附近」：放宽到全城找出来的那几处，说「在洪崖洞旁边」就是编的。 */
  for(const item of near.items){
    if(item.placeId==='B0HOST'){assert.equal(session.candidates[item.placeId].nearPlaceId,undefined,'自己不能算挂在自己旁边');continue;}
    if(item.distanceMeters<=3000)assert.equal(session.candidates[item.placeId].nearPlaceId,'B0HOST');
    else assert.equal(session.candidates[item.placeId].nearPlaceId,undefined);
  }

  // 模型把机位排到了这天最前面 —— 这正是要纠正的那种排法。
  const draft=await call('propose_itinerary',{summary:'洪崖洞，顺路拍一张',days:[{date:'2026-11-21',items:[{placeId:spot.placeId,duration:20},{placeId:'B0HOST',duration:60}]}]});
  assert.equal(draft.error,undefined,`排不进去就白做了：${draft.error||''}`);
  const order=draft.days[0].items.map(item=>item.id);
  assert.equal(order[0],'B0HOST','洪崖洞要排在前面');
  assert.equal(order[1],spot.placeId,'机位要紧贴在它后面，不能排到这天最前面');
  assert.equal(draft.days[0].items[1].nearPlaceId,'B0HOST','草稿要带着这层关系，编排台才写得出「挂在第几站旁边」');
});

