import {dayOffset} from './trip.js';
import {httpsPhoto} from './photo-url.js';
export const clockMinutes=value=>{const m=/^(\d+):(\d{2})$/.exec(value||'');return m&&+m[2]<60?+m[1]*60+ +m[2]:NaN;};
export const displayTime=n=>`${n>=1440?'次日 ':''}${String(Math.floor(n/60)%24).padStart(2,'0')}:${String(Math.floor(n)%60).padStart(2,'0')}`;
export function daySchedule(plan,date){
 const offset=dayOffset(plan.request.date,date)*1440;
 const ids=plan.workspace?.days.find(d=>d.date===date)?.items.map(p=>p.id);
 return plan.stops.filter(s=>ids?ids.includes(s.place.id):(s.date||plan.request.date)===date).map(s=>({...s,start:s.timeUncertain?NaN:clockMinutes(s.begin)-offset,end:s.timeUncertain?NaN:clockMinutes(s.leave)-offset,arrive:s.timeUncertain?NaN:clockMinutes(s.arrival)-offset}));
}
export function momentAt(stops,minute,returnLeg=null){
 const visit=stops.find(s=>minute>=s.start&&minute<s.end);if(visit)return {kind:'visit',stop:visit};
 for(const stop of stops){if(Number.isFinite(stop.arrive)&&stop.travel&&stop.travel.source!=='unknown'&&minute>=stop.arrive-stop.travel.minutes&&minute<stop.arrive)return {kind:'travel',stop,travel:stop.travel};if(minute>=stop.arrive&&minute<stop.start)return {kind:'wait',stop};}
 const last=stops.at(-1);if(last&&returnLeg?.source!=='unknown'&&Number.isFinite(returnLeg?.minutes)&&minute>=last.end&&minute<last.end+returnLeg.minutes)return {kind:'return',travel:returnLeg};
 const next=stops.find(s=>s.start>minute);return {kind:next?'before':stops.some(s=>Number.isFinite(s.end))?'after':'empty',stop:next};
}
export function rotationDelta(previous,next){return ((next-previous+540)%360)-180;}
export function validatePacking(value,dates){
 const fail=message=>{throw Object.assign(new Error(message),{status:400});};
 if(!value||typeof value.name!=='string'||!value.name.trim()||value.name.length>60)fail('物品名称需为 1～60 字');
 if(!Number.isInteger(value.quantity)||value.quantity<1||value.quantity>99)fail('物品数量需为 1～99');
 if(typeof value.packed!=='boolean')fail('物品携带状态无效');
 if(value.date!==null&&!dates.includes(value.date))fail('请选择行程内的日期或整段行程');
 if(typeof value.note!=='string'||value.note.length>300||typeof value.carrier!=='string'||value.carrier.length>80)fail('物品备注最多 300 字，携带人最多 80 字');
 /* memo = 清单里「第 N 天」那一节最前面的那条「当天备注」：
    文字与照片本身仍存在日程那一天上，这一条只带一枚勾（这一天看过了没有）。
    它跟物品共用同一套增删改，才能一起算进度、一起清点。 */
 if(value.memo!==undefined&&typeof value.memo!=='boolean')fail('当天备注标记无效');
 if(value.memo===true&&value.date===null)fail('当天备注要挂在具体某一天');
 return {name:value.name.trim(),quantity:value.quantity,packed:value.packed,date:value.date,note:value.note,carrier:value.carrier,...(value.memo?{memo:true}:{})};
}

// Equal rail spacing keeps close appointments readable; both tracks share this cursor.
export function timelineCursor(stops,minute){
 const starts=stops.map(s=>s.start);if(!starts.length)return minute/90;
 if(minute<starts[0])return (minute-starts[0])/90;
 for(let i=0;i<starts.length-1;i++)if(minute<starts[i+1])return i+(minute-starts[i])/Math.max(1,starts[i+1]-starts[i]);
 return starts.length-1+(minute-starts.at(-1))/90;
}
export function minuteAtCursor(stops,cursor){
 if(!stops.length)return cursor*90;
 if(cursor<0)return stops[0].start+cursor*90;
 const i=Math.floor(cursor);if(i>=stops.length-1)return stops.at(-1).start+(cursor-(stops.length-1))*90;
 return stops[i].start+(stops[i+1].start-stops[i].start)*(cursor-i);
}
export function trackPosition(index,cursor){
 const angle=(index-cursor)*32,rad=angle*Math.PI/180;
 return {railX:20,railY:130+(index-cursor)*84,arcX:160-150*Math.cos(rad),arcY:130+150*Math.sin(rad)};
}
export function createPhotoLookup(api,clock=Date.now){
 const cache=new Map(),inflight=new Map();
 const photo=items=>{const hit=items?.find(p=>httpsPhoto(p?.url));return hit?{...hit,url:httpsPhoto(hit.url)}:null;};
 return async function lookup(place,{retry=false}={}){
  if(place?.source!=='amap')return null;
  const supplied=photo(place.photos);if(supplied)return supplied;
  const key=place.id,hit=cache.get(key);if(!retry&&hit&&clock()-hit.at<600000)return hit.value;
  if(inflight.has(key))return inflight.get(key);
  const task=api('/api/place-detail?id='+encodeURIComponent(key)).then(data=>{const value=photo(data.item?.photos);cache.set(key,{at:clock(),value});if(cache.size>60)cache.delete(cache.keys().next().value);return value;}).finally(()=>inflight.delete(key));
  inflight.set(key,task);return task;
 };
}
