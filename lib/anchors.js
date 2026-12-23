/* 行程里的「锚点」：时刻不许被后面的人推着走的那几站。
   来源只有三种 —— 天然（住宿 / 跨城交通）、自己指定了开始时间、标了「一定要去」。
   锚点之间的站是可变的：能换、能删、能缩，顺延到下一个锚点为止。
   这里只做判定与影响计算，不改排程；真正的重排仍在 lib/planner.js。 */
import {dayOffset} from './trip.js';

const NATURAL={lodging:'住宿',journey:'跨城交通'};

export function stopAnchor(stop){
 const place=stop?.place;
 if(!place)return null;
 if(NATURAL[place.category])return {type:'natural',label:NATURAL[place.category]};
 if(place.fixedStart)return {type:'time',label:`固定 ${place.fixedStart}`};
 if(place.mustGo)return {type:'must',label:'一定要去'};
 return null;
}

export function isAnchor(stop){
 return Boolean(stopAnchor(stop));
}

/* 锚点不能换：这一站是「几点必须在哪」，换成别处就不是同一个约定了。 */
export function replaceBlocked(stop){
 const anchor=stopAnchor(stop);
 return anchor?anchor.label:'';
}

// 排程器的 34:00 已含日偏移，旧记录和手填的 10:00 则要结合所在日期。
export function scheduleMinute(value,offset){
 if(!/^\d+:[0-5]\d$/.test(String(value)))return NaN;
 const [hour,minute]=value.split(':').map(Number);
 return hour*60+minute+(hour<24&&Number.isInteger(offset)?offset*1440:0);
}

function minuteOf(stop,startDate){
 return scheduleMinute(stop.begin,dayOffset(startDate,stop.date));
}

export function anchorMinute(stop,startDate){
 if(!stop.place.fixedStart)return minuteOf(stop,startDate);
 const assigned=stop.place.dayOffset;
 return scheduleMinute(stop.place.fixedStart,Number.isInteger(assigned)?assigned:dayOffset(startDate,stop.date));
}

/* 换一处之后：后面哪几站被推后了多少分钟，以及冒出哪些原来没有的冲突。
   冲突沿用排程器自己的说法（固定时间赶不上 / 营业时间 / 跨天 / 超出收工），
   不另写一套判据 —— 两处说法不一致时，用户只会相信看得见的那一处。 */
export function swapImpact(before,after,index){
 const startDate=before?.request?.date;
 const old=new Map((before?.stops||[]).map(stop=>[stop.place.id,stop]));
 const replaced=before?.stops?.[index]?.place?.id;
 const delayed=[];
 for(const stop of after?.stops||[]){
  if(stop.place.id===replaced)continue;
  const previous=old.get(stop.place.id);
  if(!previous)continue;
  const delta=minuteOf(stop,startDate)-minuteOf(previous,startDate);
  if(Number.isFinite(delta)&&delta>0)delayed.push({id:stop.place.id,name:stop.place.name,minutes:delta,begin:stop.begin});
 }
 const known=new Set(before?.issues||[]);
 const conflicts=(after?.issues||[]).filter(issue=>!known.has(issue));
 return {delayed,conflicts};
}

/* 这一站最多还能待多久：走到下一个锚点之前，剩下的时间。
   负数表示已经顶上了 —— 越负越挤。 */
export function stayBudget(plan,index){
 const stops=plan?.stops||[];
 const stop=stops[index];
 if(!stop)return null;
 const anchorIndex=stops.findIndex((item,i)=>i>index&&isAnchor(item));
 if(anchorIndex<0)return null;
 const anchor=stops[anchorIndex];
 const startDate=plan.request?.date;
 const limit=anchorMinute(anchor,startDate);
 const leave=minuteOf(stop,startDate)+(Number(stop.duration)||0);
 if(!Number.isFinite(limit)||!Number.isFinite(leave))return null;
 const walk=(Number(anchor.travel?.minutes)||0)+(Number(anchor.buffer)||0);
 const slack=limit-leave-walk;
 return {name:anchor.place.name,label:stopAnchor(anchor)?.label||'',minutes:Math.round(slack),anchorIndex};
}

/* 这一站「有多不能动」。四档，从松到紧，每一档都把上一档锁得更死：
   普通点位 → 必去点位（地点保住，时间可顺延）→ 守时点位（开始时间是底线，地点可换可删）
   → 锁定点位（地点 + 开始时间都保住）。
   档位存在 place.lock；老行程没这个字段时按 mustGo / fixedStart 推出来，不必迁移数据。
   这些约束只限制编排（AI 自动重排、换一处），用户在弹窗里手动改不受任何限制。 */
export const LOCK_LEVELS = [
  {key: 'none', label: '普通点位', short: '普通点位', hint: '可以换、可以删，时间跟着前后走'},
  {key: 'must', label: '必去点位', short: '必去点位（地点保留）', hint: '地点不会换掉、不会删；几点到可以顺延'},
  {key: 'time', label: '守时点位', short: '守时点位（时间不后推）', hint: '开始时间不能往后推；地点可以换、可以删'},
  {key: 'all', label: '锁定点位', short: '锁定点位（都保住）', hint: '地点换不掉、开始时间不能往后推，停留以你填的为准'}
];

export function lockLevel(place) {
  if (place?.ticketLocked === true) return 'all';
  const stored = String(place?.lock || '');
  if (LOCK_LEVELS.some(level => level.key === stored)) return stored;
  if (place?.mustGo && place?.fixedStart) return 'all';
  if (place?.mustGo) return 'must';
  if (place?.fixedStart) return 'time';
  return 'none';
}

export function lockLabel(place) {
  const key = lockLevel(place);
  return LOCK_LEVELS.find(level => level.key === key)?.label || '普通点位';
}
