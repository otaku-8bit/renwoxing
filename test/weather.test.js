import test from 'node:test';
import assert from 'node:assert/strict';
import {createWeatherProvider,normalizeForecast,chinaDate} from '../lib/agent/weather.js';
import {renderWeatherCard,weatherKind} from '../public/weather-card.js';
const time=Date.parse('2026-10-06T08:00:00Z');
export const weatherFixture=()=>({daily_units:{temperature_2m_max:'°C',temperature_2m_min:'°C',precipitation_probability_max:'%'},daily:{time:Array.from({length:7},(_,i)=>`2026-10-${String(i+6).padStart(2,'0')}`),weather_code:[0,2,3,61,95,71,null],temperature_2m_max:[25,24,23,22,21,20,null],temperature_2m_min:[15,14,13,12,11,10,null],precipitation_probability_max:[0,10,20,60,80,90,null]}});
const geo={results:[{name:'杭州',admin1:'浙江',admin2:'杭州市',country_code:'CN',feature_code:'PPLA',latitude:30.29,longitude:120.16},{name:'杭州',admin1:'四川',country_code:'CN',feature_code:'PPL',latitude:30,longitude:102}]};
const opts={city:'杭州',region:'浙江',today:'2026-10-06',fetchedAt:new Date(time).toISOString()};
test('weather: seven local dates, null values, units and malformed ranges are honest',()=>{
 const data=weatherFixture();data.daily.temperature_2m_min[0]=30;data.daily.precipitation_probability_max[1]=101;
 const r=normalizeForecast(data,opts);assert.equal(r.days.length,7);assert.equal(r.days[0].low,null);assert.equal(r.days[0].high,null);assert.equal(r.days[1].rain,null);assert.equal(r.days[6].high,null);assert.equal(r.days[6].code,null);
 assert.throws(()=>normalizeForecast({...data,daily_units:{}},opts));assert.throws(()=>normalizeForecast(data,{...opts,today:'2027-01-01'}));assert.equal(chinaDate(Date.parse('2026-10-06T17:00:00Z')),'2026-10-07');
});
/* 本地行政区划表里有「杭州」，所以只发一次预报请求，不再绕地理编码。
   下面的次数就是按这条路径数的（1 → 1 → 2 → 3）。 */
test('weather: city matching, coalescing, cache, expiry and Chinese date rollover',async()=>{
 let now=time,requests=[];const p=createWeatherProvider({now:()=>now,fetchImpl:async url=>{requests.push(url.toString());return Response.json(url.hostname.startsWith('geocoding')?geo:weatherFixture());}});
 const [a,b]=await Promise.all([p.forecast('杭州市','浙江省'),p.forecast('杭州','浙江')]);assert.equal(a.status,'ready');assert.deepEqual(a,b);assert.equal(requests.length,1);assert.equal(a.region,'浙江');
 a.days[0].high=99;assert.notEqual((await p.forecast('杭州','浙江')).days[0].high,99);assert.equal(requests.length,1);assert.ok(requests.every(u=>!u.includes('key')));
 now+=31*60000;await p.forecast('杭州','浙江');assert.equal(requests.length,2);
 now=Date.parse('2026-10-06T16:00:01Z');const tomorrow=await p.forecast('杭州','浙江');assert.equal(requests.length,3);assert.equal(tomorrow.days[0].date,'2026-10-07');assert.equal(tomorrow.days.at(-1).high,null);
});
/* 本地表里没有的地名，才轮到 Open-Meteo 的地理编码 —— 这时候省份仍然要能
   把两个同名的地方分开，别拿四川的当浙江的。 */
test('weather: a name our table does not hold still resolves through the geocoder by province',async()=>{
 const urls=[];
 const results=[
  {name:'虚构城',admin1:'浙江',country_code:'CN',feature_code:'PPLA',latitude:30.29,longitude:120.16},
  {name:'虚构城',admin1:'四川',country_code:'CN',feature_code:'PPLA',latitude:30,longitude:102},
 ];
 const p=createWeatherProvider({now:()=>time,fetchImpl:async url=>{urls.push(url.hostname);return Response.json(url.hostname.startsWith('geocoding')?{results}:weatherFixture());}});
 const r=await p.forecast('虚构城','浙江');
 assert.equal(r.status,'ready');assert.equal(r.city,'虚构城');assert.equal(r.region,'浙江');
 assert.deepEqual(urls,['geocoding-api.open-meteo.com','api.open-meteo.com']);
});
/* 认不出来时宁可空着，也别拿同名的地方凑一个预报。
   现在多了一道本地行政区划表的兜底（表里有的城市照常出天气），
   所以「不瞎查」只能用表里真没有的名字、和真重名的地方来验。 */
test('weather: unknown/ambiguous cities do not silently query the wrong place',async()=>{
 for(const [city,results] of [['查无此地',[]],['朝阳区',[geo.results[0],{...geo.results[0],admin1:'另一省'}]]]){
  let forecastCalls=0;
  const p=createWeatherProvider({now:()=>time,fetchImpl:async url=>{
   if(url.hostname.startsWith('geocoding'))return Response.json({results});
   forecastCalls++;return Response.json(weatherFixture());
  }});
  const r=await p.forecast(city);
  assert.equal(r.status,'unavailable');assert.equal(forecastCalls,0);assert.equal(r.days.length,0);
 }
});
/* 湖北天门市：Open-Meteo 的地理编码里一条都没有（只回六个同名小村落），
   但本地行政区划表里有它的中心点。以前这里回的是「请提供地级市名称与省份」——
   可天门本身就是省直辖的县级市，没有更细的一层可填，那句话等于死路。 */
test('weather: a county-level city the geocoder never heard of still gets a forecast',async()=>{
 const urls=[];
 const p=createWeatherProvider({now:()=>time,fetchImpl:async url=>{
  urls.push(url.toString());
  return url.hostname.startsWith('geocoding')?Response.json({results:[]}):Response.json(weatherFixture());
 }});
 const r=await p.forecast('天门市','湖北省');
 assert.equal(r.status,'ready');assert.equal(r.city,'天门');assert.equal(r.region,'湖北');assert.equal(r.days.length,7);
 const forecastURL=new URL(urls.at(-1));
 assert.ok(Math.abs(Number(forecastURL.searchParams.get('latitude'))-30.663706)<0.02);
 assert.ok(Math.abs(Number(forecastURL.searchParams.get('longitude'))-113.166545)<0.02);
});
test('weather: failure is sanitized, short-cached and retryable',async()=>{
 let now=time,calls=0;
 const p=createWeatherProvider({now:()=>now,fetchImpl:async()=>{calls++;throw Error('private-secret');}});
 const first=await p.forecast('天门市');
 assert.equal(first.status,'unavailable');assert.ok(!JSON.stringify(first).includes('private-secret'));
 const used=calls;
 // 30 秒内再问，走缓存，不再打外面
 assert.equal((await p.forecast('天门市')).status,'unavailable');assert.equal(calls,used);
 now+=31000;await p.forecast('天门市');assert.ok(calls>used);
});
test('weather card: escapes cities, supports missing values, trip days, stale/out-of-window notices',()=>{
 const card={...normalizeForecast(weatherFixture(),opts),city:'<script>alert(1)</script>',tripDates:['2026-10-07','2026-11-01']},html=renderWeatherCard(card,{now:time+3600000});
 assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.match(html,/出行日/);assert.match(html,/部分出行日期不在/);assert.match(html,/此前查询/);assert.match(html,/暂无数据/);assert.match(html,/Open-Meteo/);assert.match(html,/tabindex="0"/);assert.deepEqual(weatherKind(null),['暂无数据','unknown']);
});
