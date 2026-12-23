/* 灵感 · 想去的地方
   这页不产出内容，只接住一种现在会被丢掉的状态：看到了、想去、但今天排不进去。

   收录时多记一句话（为什么想去）—— 一年后地点名字没有意义，那句话才有。
   排进行程之后它就不该再占着位置：排进未来算「已排进」，真去过了就移出列表。
   这两件事都不用改表、不用挂钩子：读的时候拿行程比一遍 placeId 就够了。
   写库的那一侧只负责「存了、改过、删掉」。

   计划里没有 placeId 的手填地点比不了 id，退回「名字 + 城市」比一遍。
*/

import {cityKey} from './stamps.js';
import {tripDate} from './trip.js';

const LIMITS = {name: 80, city: 40, address: 200, reason: 200, placeId: 64, location: 40, category: 20, source: 12, shelf: 8};
/* film：影视取景地详情里按的「感兴趣」。它跟别的来源唯一的区别是排程时会多看一眼 ——
   存的地方、改的地方、删的地方全一样，不另开一张表。 */
const SOURCES = ['search', 'stamp', 'manual', 'assistant', 'inspiration', 'film'];
/* 从卡组「感兴趣」存进来的，记着它当时是从哪一边划来的：
   local = 本地灵感（自己贴进来的那批），online = 线上灵感（高德按城市找的）。
   只为了「删掉这一边挑的」有得可依 —— 库里其它来源（搜索、印记、手写）没有这一栏。 */
const SHELVES = ['local', 'online'];

/* 城市名在库里是并存的（「广州」「广州市」「上海城区」）。手填地点没有 placeId，
   只能按「同名同城」认，这时候写法不同就会漏 —— 所以比较之前先归一。 */
const sameCity = (a, b) => !a || !b || cityKey(a) === cityKey(b);

const clean = (value, max) => String(value ?? '').trim().slice(0, max);

export function validateWish(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const name = clean(raw.name, LIMITS.name);
  if (!name) throw new Error('请填写地点名称');
  const location = clean(raw.location, LIMITS.location);
  const source = clean(raw.source, LIMITS.source);
  const shelf = clean(raw.shelf, LIMITS.shelf);
  return {
    name,
    city: clean(raw.city, LIMITS.city),
    address: clean(raw.address, LIMITS.address),
    placeId: clean(raw.placeId, LIMITS.placeId),
    // 坐标只是画不画得出地图用的，格式不对就当没有，别把坏值写进库。
    location: /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(location) ? location : '',
    category: clean(raw.category, LIMITS.category),
    reason: clean(raw.reason, LIMITS.reason),
    source: SOURCES.includes(source) ? source : 'manual',
    /* 认不出来就留空：空着的那几条永远不会被「删掉这一边挑的」带走，
       比猜一个错的值去删要安全。 */
    shelf: SHELVES.includes(shelf) ? shelf : ''
  };
}

/* 一条想去的地方，被哪一趟排进去过。三条约束：
   ① 草稿不算 —— 草稿里的日期随时会变，写成「已排进 11 月 2 日」而人根本没确认过，比不写更糟；
   ② 只看「存下之后」的行程 —— 否则以前去过的老地方一存进去就被判成「已去过」，
      当场从列表里消失，「想再去」这件事根本存不住；
   ③ 同名不同城不算同一个地方。 */
function samePlace(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id) return a.id === b.id;
  return Boolean(a.name) && a.name === b.name && sameCity(a.city, b.city);
}

function scheduledDate(plan, stop) {
  if (stop.date) return stop.date;
  const day = plan.workspace?.days?.find(day => day.items?.some(place => samePlace(stop.place, place)));
  if (day?.date) return day.date;
  if (stop.place.category === 'lodging' && stop.place.checkIn) return stop.place.checkIn;
  const start = plan.request?.date || '';
  // 旧排程用从首日算起的小时数表示跨日，例如 34:00 是第二天上午十点。
  const offset = stop.place.dayOffset ?? Math.floor(Number(String(stop.begin).split(':')[0]) / 24);
  return Number.isInteger(offset) && offset > 0 && Number.isFinite(Date.parse(start))
    ? tripDate(start, offset) : start;
}

function planHits(wish, journeys, since) {
  const hits = [];
  const target = {id: wish.placeId, name: wish.name, city: wish.city};
  const savedAt = Date.parse(wish.createdAt);
  for (const journey of journeys) {
    const {plan, run} = journey;
    if (!plan || plan.request?.isDraft) continue;
    const ended = run?.status === 'ended';
    const events = run?.events || [];
    // 无结束来源、无逐站事件的是旧记录；现在手动结束即使零到访也有 endedBy。
    const legacyEnd = ended && !run.endedBy && !events.length;
    let hit;
    for (const stop of plan.stops || []) {
      if (!samePlace(target, stop?.place)) continue;
      const date = scheduledDate(plan, stop);
      const scheduledAfterSave = !since || !date || date >= since;
      const afterSave = at => {
        const time = Date.parse(at);
        return Number.isFinite(time) && Number.isFinite(savedAt) ? time >= savedAt : scheduledAfterSave;
      };
      const marks = events.filter(event => samePlace(stop.place, event.place));
      if (marks.some(event => event.type === 'skip')) continue;
      const visits = marks.filter(event => event.type === 'complete' || (ended && event.type === 'arrive'));
      if (visits.some(event => afterSave(event.at)) || (legacyEnd && afterSave(run.endedAt))) {
        hit = {planId: journey.id, date, done: true};
        break;
      }
      if (!hit && !ended && !visits.length && scheduledAfterSave) hit = {planId: journey.id, date, done: false};
    }
    if (hit) hits.push(hit);
  }
  return hits;
}

/* days：存了多少天。用北京时间的日期相减，别拿毫秒除 —— 跨时区会差一天。 */
const dayNumber = text => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN;
};
/* 北京时间的那一天。存下时刻、行程日、today 三种都要落到同一个日历上比。 */
const beijingDay = value => {
  const at = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'}).format(at);
};
function storedDays(createdAt, today) {
  const gap = dayNumber(today) - dayNumber(beijingDay(createdAt));
  return Number.isFinite(gap) ? Math.max(0, gap) : 0;
}

/* 分成三堆：还空着的（要看的）、已排进未来行程的（不用再催）、已经去过的（移出列表，只数一下）。
   放太久的不是删掉，是收进下面 —— 人当初写下它是有理由的。 */
export function decorateWishes(rows, journeys, today) {
  const open = [], planned = [];
  let visited = 0;
  for (const row of rows) {
    /* 「去过」只认存下之后的行程：这样以前去过的老地方也存得住，
       下次真去了才移出。 */
    const hits = planHits(row, journeys, beijingDay(row.createdAt));
    const item = {...row, days: storedDays(row.createdAt, today), hits: hits.length};
    if (hits.some(hit => hit.done)) { visited++; continue; }
    const upcoming = hits.sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    if (upcoming) planned.push({...item, plannedDate: upcoming.date, plannedPlanId: upcoming.planId});
    else open.push(item);
  }
  open.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  planned.sort((a, b) => String(a.plannedDate).localeCompare(String(b.plannedDate)));
  return {open, planned, visited, total: rows.length};
}

/* 「删掉线上灵感挑的」要删哪几条。
   只认 open：已经排进日程的不在这张列表上，界面上也没有给它们留删的键 ——
   那一批已经交给行程了，清库存不该顺手动到排好的事。
   只看 shelf，不看 source：shelf 只有从卡组存进来时才会写上，
   搜索、印记、手写的那几条永远是空，天然不会被带走。 */
export function purgeTargets(open, shelf) {
  if (!SHELVES.includes(shelf)) return [];
  return open.filter(item => item.shelf === shelf).map(item => item.id);
}
