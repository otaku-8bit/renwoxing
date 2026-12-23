// 同一个集合点附近的备选，仅比较本轮查到、有真实步行证据的同类地点。
import {PLAN_KIND, PLAN_MINUTES} from '../day-budget.js';

export const stayMinutes=stop=>PLAN_MINUTES[PLAN_KIND[stop.art]||'activity'];
export const span=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
export const clock=n=>String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export const price=p=>p?.source==='amap'&&Number.isFinite(p.costPerPerson)&&p.costPerPerson>0&&
 (/餐饮|咖啡|甜品|茶馆|餐厅|饮品/.test(p.typeLabel)||['coffee','dinner'].includes(p.category))?p.costPerPerson:null;
export const walking=r=>r?.mode==='walking'&&r.result?.source==='amap'&&r.result.minutes>0&&r.result.distanceKm>0;
export const capExceeded=(cap,m,mins)=>(cap.unit==='米'?m:mins)>cap.value;
export function legFor(evidence,from,to,walkOnly){
 if(!from||!to)return;
 return evidence.routes.find(r=>r.from.id===from&&r.to.id===to&&r.result.source==='amap'&&
  r.result.minutes>0&&(!walkOnly||walking(r)));
}
export function originOf(plan,evidence){
 const supplied=evidence.origins.get(plan);
 if(supplied)return supplied;
 // 没有起点字段时只接受单一、明确的入向路线。
 const starts=evidence.routes.filter(r=>r.to.id===plan.stops[0]?.placeId&&!plan.stops.some(s=>s.placeId===r.from.id));
 if(starts.length&&new Set(starts.map(r=>r.from.id)).size===1)return starts[0].from;
}
function candidate(p,primary,policy){
 if(!p||!primary||p.source!=='amap'||!p.id||!Array.isArray(p.location)||p.id===primary.id||p.name===primary.name)return false;
 if(p.city&&primary.city&&p.city!==primary.city)return false;
 if(policy.limit&&price(p)>policy.limit)return false;
 if(!/咖啡|咖啡厅|coffee/i.test(p.typeLabel+' '+p.name)||/自助机|自动售|售卖机|外卖专|培训|办公室|停车场|洗手间/.test(p.name))return false;
 // 不用同一品牌的另一种拼写或门店作为唯一备选。
 const brand=s=>s.split(/[（(·]/)[0].toLowerCase().replace(/瑞幸|luckin/g,'luckin').replace(/星巴克|starbucks/g,'starbucks').replace(/库迪|cotti/g,'cotti').replace(/coffee|咖啡|[\s·]/g,'');
 return brand(p.name)!==brand(primary.name);
}
export function nearbyAlternative(plan,evidence,policy){
 if(!policy.compare||plan.stops.length!==1||!evidence.nearby)return null;
 const origin=originOf(plan,evidence),first=plan.stops[0];
 if(!origin||first.art!=='coffee')return null;
 const primary=evidence.places.get(first.placeId);
 const list=evidence.nearby.get(origin.id)||[];
 const matches=list.filter(p=>candidate(p,primary,policy));
 // 有价格时优先比较已知价格，距离在这里仅作核路顺序，不能用来推算步行。
 return matches.sort((a,b)=>Number(!!price(b))-Number(!!price(a))||a.distanceKm-b.distanceKm)[0]||null;
}

// 复用同一轮的工具预算，至多补查两段。没有查到足够证据时不输出比较结论。
export async function enrichOuting(plans,policy,evidence,tools){
 if(plans.length!==1)return;
 const plan=plans[0],origin=originOf(plan,evidence);
 if(!origin)return;
 const stops=plan.stops.filter(s=>s.placeId!==origin.id);
 if(!stops.length)return;
 const first=stops[0].placeId;
 const departure=evidence.routes.find(r=>r.from.id===origin.id&&r.to.id===first&&walking(r));
 let remaining=2;
 const check=async(from,to)=>{
  const ready=legFor(evidence,from,to,true);
  if(ready||!tools?.estimate_route?.execute||!departure||!from||!to||from===to||remaining<=0)return ready;
  remaining--;
  await tools.estimate_route.execute({from,to,transport:'walking',date:departure.date,time:departure.time});
  return legFor(evidence,from,to,true);
 };
 if(policy.roundTrip&&departure){
  await check(stops.at(-1).placeId,origin.id);
  if(stops.length>1)await check(first,origin.id);
 }
 const other=nearbyAlternative(plan,evidence,policy);
 if(!other||!departure)return;
 const trip=await check(origin.id,other.id);
 if(!trip)return;
 const second={...plan,title:other.name.slice(0,16),cost:null,backAt:'',stops:[{key:'',placeId:other.id,name:other.name,
  art:'coffee',city:other.city||'',district:other.district||'',location:other.location}]};
 evidence.origins.set(second,origin);
 evidence.comparison=second;
}
