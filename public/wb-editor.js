import {uiIcon as icon} from './navigation.js';
const paths={
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
 walking:'M14.5 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5 13l2-5 5-1 4 5 4 1M12 7l-2 7 5 2 2 6M10 14l-3 6-4 1',
 driving:'M3 12l3-7h12l3 7v7H3zM4 12h16M7 15v1m10-1v1M5 19v2m14-2v2',
 bicycling:'M9 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0m14 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 16l4-8h7l-5 8-3-10H5m14 10-4-12h3',
 undo:'M8 5l-5 5 5 5M3 10h12a5 5 0 1 1 0 10h-4',

};
export function mark(name){
 if(name==='taxi')name='driving';
 if(name==='dots'||name==='grip'){
  const xs=name==='dots'?[4,12,20]:[8,16],ys=name==='dots'?[12]:[4,12,20];
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${xs.flatMap(x=>ys.map(y=>`<circle cx="${x}" cy="${y}" r="1.9" fill="currentColor" stroke="none"/>`)).join('')}</svg>`;
 }
 if(!paths[name])return icon(name==='transit'?'journey':name);
 return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
export const week=date=>'周'+'日一二三四五六'[new Date(date+'T12:00:00').getDay()];
export function duration(n){
 if(!(n>0))return '调整停留';
 return [n>=60?Math.floor(n/60)+' 小时':'',n%60?n%60+' 分钟':''].filter(Boolean).join(' ');
}
export function distance(km){
 return km<1?Math.round(km*1000)+' m':Number(km.toFixed(2))+' km';
}
export function summary(items,stops){
 const segments=items.slice(1).map(p=>stops.find(s=>s.place.id===p.id)?.travel);
 const parts=[items.length+' 站'];
 if(segments.length){
  const known=!items.some(p=>p.category==='journey')&&segments.every(t=>t&&t.source!=='unknown'&&t.source!=='none'&&Number.isFinite(t.minutes));
  parts.push(known?'路上约 '+segments.reduce((n,t)=>n+t.minutes,0)+' 分钟':'路程待核实');
  if(known&&segments.every(t=>Number.isFinite(t.distanceKm)))parts.push((segments.every(t=>t.transport==='walking')?'步行 ':'')+distance(segments.reduce((n,t)=>n+t.distanceKm,0)));
 }
 return parts.join(' · ');
}
export function idea(day,pool,index,request={}){
 const evening=day.startTime>='17:00',morning=day.endTime<='12:00';
 const ideas=[
  evening?['先吃点东西，再慢慢散步','挑一家离回程站近的小馆，吃完沿附近的街巷走走。']:
  morning?['从一顿早茶开始','找家顺路的早餐店，吃完到附近公园走走，留点时间返程。']:
  ['先看展，再去江边走走','选一处喜欢的小展，散场后就近走走。离江边远的话，换成附近的公园。'],
  ['找一条好逛的老街','从街口的小店开始，沿途挑一处能坐下歇脚的地方，累了就停。'],
  ['给自己留一点空白','只定一个最想去的地方，附近留一家咖啡店作备选，后面看心情。']
 ];
 const minutes=t=>{const [hour,min]=t.split(':').map(Number);return hour*60+min;};
 const span=minutes(day.endTime)-minutes(day.startTime);
 const count=(day.companions??request.companions??[]).length;
 const short=span>0&&span<=120;
 if(short)ideas.splice(0,2,['只选一站，留点余量','这段时间只有 '+duration(span)+'，选一处方便进出的地方，给回程留些时间。']);
 if(count&&!short)ideas.unshift(['先找个好碰头的地方','选个方便到达、能坐下等人的地方。接下来去哪，见面再一起挑。']);
 if(pool.length)ideas.unshift(['从想去的地方里挑一站',pool.length===1||short?'从待安排里选一处，先看看往返时间够不够。':'先看看待安排里的地点，挑两处顺路的，中间留点休息时间。']);
 const [title,body]=ideas[index%ideas.length];
 return {title,body,prompt:`${day.date} 想这样玩：${title}。${body} 可用时间 ${day.startTime}–${day.endTime}。请结合当天交通和已有安排，先核实地点和关键路段，推荐具体地点，算一下路上要多久，先给我看看。`};
}
export function peek(d,index,stops,names,esc,localClock){
 const p=d.items[index],next=d.items[index+1],stop=stops.find(s=>s.place.id===p?.id);
 const t=next&&stops.find(s=>s.place.id===next.id)?.travel;
 const time=stop&&!stop.timeUncertain?localClock(stop.begin)+' – '+localClock(stop.leave)+'　·　':'';
 const route=t?.source!=='unknown'&&Number.isFinite(t?.minutes)?[names[t.transport],Number.isFinite(t.distanceKm)?distance(t.distanceKm):'', '约 '+t.minutes+' 分钟'].filter(Boolean).join(' · '):'路程待核实';
 return `<div class="wpeek-head"><button data-dates>${Number(d.date.slice(5,7))}月${Number(d.date.slice(8))}日 ${icon('down')}</button><button data-expand>查看时间轴 ${icon('down')}</button></div>${p?`<div class="wpeek-focus"><button data-step="-1" aria-label="上一站" ${index===0?'disabled':''}>${icon('back')}</button><button data-edit-item="${esc(p.id)}"><small>${esc(time)}第 ${index+1} / ${d.items.length} 站</small><strong>${esc(p.name.replace(/^示例·/,''))} ${icon('forward')}</strong></button><button data-step="1" aria-label="下一站" ${!next?'disabled':''}>${icon('forward')}</button></div>${next?`<button class="wpeek-leg" data-leg="${esc(next.id)}">${mark(t?.transport||'journey')}${esc(route)} 到 ${esc(next.name.replace(/^示例·/,''))} ${icon('forward')}</button>`:''}`:'<button data-expand>这一天还没有安排</button>'}`;
}
