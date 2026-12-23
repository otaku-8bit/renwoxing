import {findRegionByName} from '../regions.js';

const source={name:'Open-Meteo',url:'https://open-meteo.com/'};
const cityName=s=>String(s||'').trim().replace(/市$/,'');
const regionName=s=>String(s||'').trim().replace(/省$|市$|壮族自治区$|回族自治区$|维吾尔自治区$|自治区$/,'');
const validNumber=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max?n:null;
export const chinaDate=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(ms);
const addDay=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function normalizeForecast(data,{city,region,today,fetchedAt}){
 const d=data.daily,u=data.daily_units;if(!d||!Array.isArray(d.time)||u?.temperature_2m_max!=='°C'||u?.temperature_2m_min!=='°C'||u?.precipitation_probability_max!=='%')throw Error('invalid weather');
 const days=Array.from({length:7},(_,n)=>{const date=addDay(today,n),i=d.time.indexOf(date);let low=validNumber(d.temperature_2m_min?.[i],-90,65),high=validNumber(d.temperature_2m_max?.[i],-90,65);if(low!=null&&high!=null&&low>high)low=high=null;return {date,code:validNumber(d.weather_code?.[i],0,99),low,high,rain:validNumber(d.precipitation_probability_max?.[i],0,100)};});
 if(!days.some(d=>d.code!=null||d.high!=null||d.low!=null||d.rain!=null))throw Error('empty weather');
 return {status:'ready',city,region,source,timezone:'Asia/Shanghai',fetchedAt,days};
}
// Shared by agent turns. Queries only public destination cities, never personal GPS or profiles.
export function createWeatherProvider({fetchImpl=fetch,now=Date.now}={}){
 const cache=new Map(),pending=new Map();
 async function load(city,province){
  const signal=AbortSignal.timeout(8000);
  const get=async(url)=>{const r=await fetchImpl(url,{signal,redirect:'error'});if(!r.ok)throw Error('weather request failed');return r.json();};
  /* 先查本地行政区划表，再问 Open-Meteo 认不认识。
     顺序不能反 —— 地理编码对中国的县级市、省直辖的市覆盖很差，
     搜「天门」只回六个同名小村落（黑龙江、山西、重庆、四川、甘肃），
     湖北天门市一条都没有；而且它凑巧只回一个村的时候，我们会拿着
     黑龙江天门（零下十五度）当湖北天门用。本地表是全量的、带省份的，
     名字对得上就是对得上，不该让一个残缺的外部库先开口。 */
  let point=null,shownCity=city,shownRegion='';
  const home=findRegionByName(city,province);
  if(home){point={latitude:home.lat,longitude:home.lng};shownCity=cityName(home.name);shownRegion=regionName(home.province||'');}
  if(!point)try{
   const geo=new URL('https://geocoding-api.open-meteo.com/v1/search');geo.search=new URLSearchParams({name:city,count:'20',language:'zh',countryCode:'CN'});
   const locations=(await get(geo)).results||[];
   const matched=locations.filter(p=>p.country_code==='CN'&&/^PPL(A\d*|C)$/.test(p.feature_code)&&[p.name,p.admin2].some(n=>cityName(n)===city)&&(!province||regionName(p.admin1)===province));
   if(matched.length===1){point=matched[0];shownCity=matched[0].name;shownRegion=matched[0].admin1||'';}
  }catch{/* 地理编码连不上不该拖垮整个查询：本地表没命中就是真没有了 */ }
  if(!point)return {status:'unavailable',city,source,message:`天气数据源覆盖不到「${city}」，这一项先空着；不影响继续排行程。`,days:[]};
  if(validNumber(point.latitude,-90,90)==null||validNumber(point.longitude,-180,180)==null)throw Error('invalid coordinates');
  const url=new URL('https://api.open-meteo.com/v1/forecast');url.search=new URLSearchParams({latitude:String(point.latitude),longitude:String(point.longitude),daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',timezone:'Asia/Shanghai',forecast_days:'7',temperature_unit:'celsius'});
  const data=await get(url),fetchedAt=new Date(now()).toISOString();
  return normalizeForecast(data,{city:shownCity,region:shownRegion,today:chinaDate(now()),fetchedAt});
 }
 return {async forecast(rawCity,rawProvince=''){
  const city=cityName(rawCity),province=regionName(rawProvince);if(!city||city.length>60||province.length>40)throw Error('invalid destination');
  const key=city+'|'+province+'|'+chinaDate(now()),old=cache.get(key);if(old&&old.expires>now())return structuredClone(old.value);
  if(!pending.has(key))pending.set(key,(async()=>{let value;try{value=await load(city,province);}catch{value={status:'unavailable',city,source,days:[],message:'天气暂时无法获取，请稍后再问一次；不影响继续规划行程。'};}
   cache.delete(key);cache.set(key,{value,expires:now()+(value.status==='ready'?30*60000:30000)});while(cache.size>100)cache.delete(cache.keys().next().value);return value;})().finally(()=>pending.delete(key)));
  return structuredClone(await pending.get(key));
 }};
}

// 纯天气提问只取公开行政区名。混合规划、日期范围和未识别地名留给完整对话。
export const weatherTopic=/天气|下雨|有雨|降雨|雨天|下雪|降温|气温|带伞|热不热|冷不冷/;
export function simpleForecastQuery(text,defaultCity=''){
 const line=text.replace(/\s/g,'').replace(/^(?:请)?(?:帮我)?(?:看看|查查|查一下|查询|看一下)?/,'');
 const ask=line.match(/^(今天|明天|后天)?([\u4e00-\u9fff]{0,10}?)(今天|明天|后天)?的?(?:天气(?:预报|如何|怎么样|怎样)?|(?:会不会|会|要|有没有)?(?:下雨|有雨|降雨|下雪)|要(?:不要)?带伞|气温(?:多少|怎么样)?)(?:吗|呢|呀)?[?？。！!]*$/);
 if(!ask||ask[1]&&ask[3])return null;
 const city=ask[2]==='目的地'||!ask[2]?defaultCity:ask[2];
 if(city&&!findRegionByName(city))return null;
 return {city,offset:['今天','明天','后天'].indexOf(ask[1]||ask[3]||'今天')};
}
export async function homeForecast(weather,{city,offset}){
 if(!city)return '想查哪个城市的天气？';
 const day=addDay(chinaDate(Date.now()),offset);
 const data=await weather.forecast(city);
 const row=data.days.find(x=>x.date===day);
 if(data.status!=='ready'||!row)return city+' '+day+' 的天气暂时查不到，稍后可以再试。';
 const facts=[];
 if(row.low!=null&&row.high!=null)facts.push(row.low+'–'+row.high+'℃');
 if(row.rain!=null)facts.push('最高降水概率 '+row.rain+'%');
 if((row.code>=71&&row.code<=77)||[85,86].includes(row.code))facts.push('预报有雪');
 const time=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(data.fetchedAt));
 return data.city+' '+day+'，'+(facts.join('，')||'气温和降水资料不全')+'。'+(row.rain>=50?'如果要在户外待一阵，带把小伞更从容。':'')+'\n'+data.source.name+' · 查询于 '+time+'（北京时间）';
}
