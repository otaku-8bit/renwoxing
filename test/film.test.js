import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { Readable, Writable } from 'node:stream';
import { samplePlaces } from '../lib/places.js';
import {FILM_LOCATIONS,FILM_CITIES,filmCityKey} from '../lib/film-locations-data.js';
import {filmInCity,filmForPlace,filmNear,filmNearList,filmByTitle,filmBrief,attachFilmToPlan} from '../lib/film-locations.js';

async function invoke(server,method,url,body,headers={}){
  const bytes=body==null?null:Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body));
  const req=Readable.from(bytes?[bytes]:[]);Object.assign(req,{method,url,headers:{host:'127.0.0.1:4173',...headers}});
  const chunks=[];
  const res=new Writable({write(chunk,encoding,callback){chunks.push(Buffer.from(chunk));callback();}});
  res.writeHead=(status,responseHeaders)=>{res.status=status;res.headers=responseHeaders;};
  server.emit('request',req,res);
  await once(res,'finish');
  const data=Buffer.concat(chunks);
  return {status:res.status,headers:res.headers,bytes:data,json(){return JSON.parse(data.toString())}};
}

const chongqing=FILM_LOCATIONS.find(item=>item.id==='cq-huangguandafuti');

test('种子库：每条都能说清「哪部片、哪个场景、在哪儿」，坐标落在中国境内',()=>{
  /* 37 城 240 处，分两档：
     做透的城（>=8 处）至少 15 座 —— 凑不到 8 处，说明这座城本来就不该占一档；
     兜底的城每座 1~2 处就够，只要别空着、也别灌水。上限 40。 */
  assert.ok(FILM_CITIES.length>=15,`城市太少（${FILM_CITIES.length}）`);
  const fat=FILM_CITIES.filter(city=>filmInCity(city).length>=8);
  assert.ok(fat.length>=15,`做透的城市太少（${fat.length}）`);
  for(const city of FILM_CITIES){
    const n=filmInCity(city).length;
    assert.ok(n>=1,`${city} 一条取景地都没有`);
    /* 上限放宽到 40：香港这类片子极密的地方，30 条是正常水平，不是灌水。 */
    assert.ok(n<=40,`${city} 的取景地太多（${n}）`);
  }
  /* 每个省级行政区至少一处，否则「覆盖全国」就是句空话。这里只钉住已经铺过的省。 */
  for(const city of ['武汉','桂林','郑州','黄山','安顺','贵阳','三亚','万宁'])
    assert.ok(filmInCity(city).length>0,`${city} 没进库`);
  assert.equal(filmInCity('重庆市').length,filmInCity('重庆').length);
  /* 直辖市的市一级，高德叫「上海城区」「北京城区」「重庆郊县」。只剥一层会变成「上海城」，
     整座城一处都匹配不上，图层按钮也不露 —— 地图上看着就是没有这一层。 */
  for(const [written,plain] of [['上海城区','上海'],['北京城区','北京'],['重庆城区','重庆'],['重庆郊县','重庆']])
    assert.equal(filmInCity(written).length,filmInCity(plain).length,`${written} 认不出是 ${plain}`);
  assert.equal(filmCityKey('重庆郊县'),'重庆');
  /* 自治州：剥掉「自治州」还剩「大理白族」，只剥一个「族」字会剩「大理白」。
     族名要整段剥，否则用户写「大理」跟库里的「大理白族自治州」对不上。 */
  assert.equal(filmCityKey('大理白族自治州'),'大理');
  assert.equal(filmCityKey('恩施土家族苗族自治州'),'恩施');
  assert.equal(filmInCity('大理').length,filmInCity('大理白族自治州').length);
  assert.ok(filmInCity('广州').length>0);
  assert.equal(filmInCity('玉溪').length,0);
  const ids=new Set();
  for(const item of FILM_LOCATIONS){
    for(const key of ['id','name','city','location','title','year','scene','shot'])assert.ok(item[key],`${item.id} 缺 ${key}`);
    assert.equal(ids.has(item.id),false,`${item.id} 重了`);ids.add(item.id);
    assert.ok(['film','series'].includes(item.kind));
    assert.ok(Number.isInteger(item.year)&&item.year>1900&&item.year<2100);
    const [lng,lat]=item.location;
    assert.ok(lng>73&&lng<135&&lat>3&&lat<54,`${item.id} 的坐标不在中国境内`);
    // 一句话，不是一段介绍 —— 卡片上只放得下这么多。
    assert.ok(item.scene.length<=60,`${item.id} 的片段描述太长`);
    assert.ok(item.shot.length<=60,`${item.id} 的机位建议太长`);
  }
});

test('认取景地三级：高德 id → 归一化名字 → 同城 120 米',()=>{
  assert.equal(filmForPlace({poiId:chongqing.poiId,name:'完全不相干'}).id,chongqing.id);
  // 高德会把前缀塞进名字里（「两路口皇冠大扶梯」），种子里是短名。
  assert.equal(filmForPlace({name:'两路口皇冠大扶梯'}).id,chongqing.id);
  // 括号补充说明不算名字的一部分。
  assert.equal(filmForPlace({name:'皇冠大扶梯（渝中店）'}).id,chongqing.id);
  // 只差几十米也认（同城种子里最近的一条）。
  const near=filmForPlace({name:'另一个名字',location:[chongqing.location[0]+0.0004,chongqing.location[1]]});
  assert.equal(near.id,chongqing.id);
  assert.equal(filmForPlace({name:'完全不相干',location:[113.3,23.1]}),null);
});

test('到达提醒只认 50 米，并且只在这座城的种子里找',()=>{
  const here=[chongqing.location[0]+0.0003,chongqing.location[1]];
  assert.equal(filmNear(here,'重庆').item.id,chongqing.id);
  assert.equal(filmNear(here,'重庆',10),null);
  assert.equal(filmNear(here,'广州'),null);
  assert.equal(filmNear([113.3,23.1],'重庆'),null);
});

test('给 plan 补影视摘要时不动原对象：加了字段会让版本比对错位',()=>{
  const place={id:chongqing.poiId,name:chongqing.name,location:chongqing.location};
  const plan={id:'p',request:{city:'重庆'},workspace:{days:[{date:'2026-11-01',items:[place]}],pool:[]},stops:[{place}]};
  const out=attachFilmToPlan(plan);
  assert.equal(out.filmAvailable,true);
  assert.equal(out.stops[0].place.film.title,chongqing.title);
  assert.equal('film' in plan.stops[0].place,false);
  assert.equal('filmAvailable' in plan,false);
  assert.deepEqual(filmBrief(chongqing),{id:chongqing.id,name:chongqing.name,title:chongqing.title,year:chongqing.year,kind:chongqing.kind,scene:chongqing.scene,shot:chongqing.shot});
  // 没收录的城市照样能开页面，只是不露那个图层开关。
  assert.equal(attachFilmToPlan({request:{city:'玉溪'},workspace:{days:[],pool:[]},stops:[]}).filmAvailable,false);
});

test('接口：按城市取图层点位，没收录的城市返回空表而不是报错',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-film-'));process.env.DATE_AGENT_DATA_DIR=dataDir;
  const {createServer}=await import('../server.js');const server=createServer();
  t.after(()=>{fs.rmSync(dataDir,{recursive:true,force:true});delete process.env.DATE_AGENT_DATA_DIR;});
  const all=await invoke(server,'GET','/api/film-locations');assert.equal(all.status,200);
  assert.equal(all.json().items.length,FILM_LOCATIONS.length);
  assert.deepEqual(all.json().cities,FILM_CITIES);
  const cq=await invoke(server,'GET','/api/film-locations?city='+encodeURIComponent('重庆市'));
  assert.equal(cq.status,200);assert.equal(cq.json().city,'重庆');
  assert.equal(cq.json().items.length,filmInCity('重庆').length);
  assert.ok(cq.json().items.every(item=>Array.isArray(item.location)));
  const none=await invoke(server,'GET','/api/film-locations?city='+encodeURIComponent('玉溪'));
  assert.equal(none.status,200);assert.deepEqual(none.json().items,[]);
  // 行程响应里带「这座城有没有收录」，前端据此决定要不要露开关。
  const plan=(await invoke(server,'POST','/api/plan',{origin:samplePlaces[0],date:'2026-11-01',startTime:'14:00',endTime:'21:30',transport:'transit',city:'玉溪',returnHome:true})).json();
  assert.equal(plan.filmAvailable,false);
  const reload=(await invoke(server,'GET','/api/plans/'+plan.id)).json();
  assert.equal(reload.filmAvailable,false);
});

test('附近取景地：按距离升序、只在本城找；片名检索跨城',()=>{
  const host=FILM_LOCATIONS.find(item=>item.name==='皇冠大扶梯');
  assert.ok(host,'种子里要有皇冠大扶梯，它是附近查询的基准点');
  const near=filmNearList(host.location,'重庆',3000,10);
  assert.ok(near.length>=3,'3 公里内应该有几个机位');
  assert.equal(near[0].item.name,host.name,'自己要在第一位');
  assert.equal(near[0].meters,0,'自己到自己的距离是 0');
  for(let i=1;i<near.length;i+=1)assert.ok(near[i].meters>=near[i-1].meters,'必须按距离升序');
  assert.ok(near.every(({item})=>filmCityKey(item.city)==='重庆'),'同城查询不能混进外地点位');
  const tiny=filmNearList(host.location,'重庆',1,10);
  assert.equal(tiny.length,1,'1 米内只剩它自己');
  assert.equal(tiny[0].item.name,host.name);
  // 片名检索不传城市，要跨城。
  const wjd=filmByTitle('无间道');
  assert.ok(wjd.length>=5,`无间道至少 5 处，实际 ${wjd.length}`);
  assert.ok(wjd.every(item=>item.title.includes('无间道')));
  assert.ok(new Set(wjd.map(item=>filmCityKey(item.city))).size===1,'无间道只该落在香港');
  assert.deepEqual(filmByTitle(''),[],'空关键词返回空表，不能把全库倒出来');
  assert.deepEqual(filmNearList([0,0],'重庆',100,5),[],'坐标不可用时不猜最近的');
});
