/* 事实卡：把一趟走完的行程，摆成「能对着原文核」的一份清单。
   服务端拿它拼 prompt，前端拿它给用户看 —— 必须是同一份，
   否则用户核对的和模型看到的就不是一个东西。

   这张卡存在的理由是文案要「有含金量」：小红书那种给陌生人抄的攻略，
   光有「几点到哪、待多久」就是流水账。算得出来的东西 —— 走了多少公里、
   最长的一段是哪两处、一共花了几个钟头 —— 全在这里先算好，
   模型只负责把它们排成句子。它自己算不出这些，也编不出这些。

   这里不含任何模型调用，也不发请求，所以可以被前端直接复用。 */

import {legMeters, parseLocation} from './day-budget.js';
import {httpsPhoto} from './photo-url.js';
import {stampTime} from './stamps.js';

import {mealWindow} from './day-budget.js';

const CATEGORY = {coffee: '咖啡', exhibition: '展览', dinner: '晚餐', walk: '散步', activity: '活动'};

/* 时间有两种写法：`21:15` 是当天，`59:00` 是第 3 天的 11:00（跨天用小时数继续往上加）。
   不翻译成「第 3 天」，模型会把它念成「五十九点」—— 实测过。 */
const clock = value => {
  const m = /^(\d{1,3}):(\d{2})$/.exec(String(value || ''));
  if (!m) return '';
  const hour = Number(m[1]);
  return hour >= 24 ? `第 ${Math.floor(hour / 24) + 1} 天 ${String(hour % 24).padStart(2, '0')}:${m[2]}` : `${String(hour).padStart(2, '0')}:${m[2]}`;
};

/* 算时长用的是「绝对分钟」：`59:00` 就是 3540，跨天也照减，
   不然第二天早上减头天晚上会出来一个负数。 */
const absolute = value => {
  const m = /^(\d{1,3}):(\d{2})$/.exec(String(value || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/* `Number(null)` 和 `Number('')` 都是 0 —— 直接 isFinite 会把「没填」读成「填了 0」，
   卡片上就冒出一串「平均 0 星」「花费 ¥0」。空着就是空着。 */
const optional = value => (value == null || value === '' ? null : (Number.isFinite(Number(value)) ? Number(value) : null));

// 站点保存原付款和退款，回顾、分享都以分相减，未填与零元保持区分。
const netAmount = entry => {
  const paid = optional(entry?.actualCost);
  return paid == null ? null : (Math.round(paid * 100) - Math.round((optional(entry?.refund) || 0) * 100)) / 100;
};

/* 按本地时间造日期，不走 UTC —— `new Date('2026-08-15')` 是零点 UTC，
   在东八区倒推成 8 月 14 日，星期就全错一天。 */
export const weekdayOf = value => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return '';
  return WEEKDAY[new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()];
};

export const roundKm = km => Math.round(km * 10) / 10;

/* 分钟数给模型它会自己念错：430 分钟被写成「4 小时 30 分钟」（读成了 4:30）。
   所以时长照人话再给一份，prompt 里只让它抄这个字符串，不许自己换算。 */
export const spanText = minutes => {
  const n = Math.round(Number(minutes));
  if (!Number.isFinite(n) || n <= 0) return '';
  const h = Math.floor(n / 60), m = n % 60;
  if (h && m) return `${h} 小时 ${m} 分`;
  return h ? `${h} 小时` : `${m} 分钟`;
};

/* 回顾按打卡的先后排序。补记可以确认到过，不能把事后操作的钟点当成游览时间。 */
export function visitedStoryStops(plan, run) {
  const planned = new Map((plan?.stops || []).map(stop => [stop.place?.id, stop]));
  const visits = new Map();
  const events = Array.isArray(run?.events) ? run.events : [];
  const skipped = new Set(events.filter(event => event?.type === 'skip').map(event => event.place?.id));
  for (const event of events) {
    const id = event?.place?.id;
    if (!id || skipped.has(id) || !['arrive', 'complete'].includes(event.type)) continue;
    const stop = planned.get(id);
    let visit = visits.get(id);
    if (!visit) {
      visit = {place: {...stop?.place, ...event.place}, date: '', begin: '', leave: '', duration: null};
      visits.set(id, visit);
    }
    const at = stampTime(event.at);
    const date = event.visit?.date || stop?.date;
    // 当天可以真正提前抵达，跨日计划钟点还可能超过 24:00；仅核对记录日期。
    if (!at) continue;
    // 已确认的跨夜住宿或车票，只有实际抵达和原定结束日期都吻合才跨日计算。
    const overnightEnd = visit.place.category === 'lodging' ? visit.place.checkOut : visit.place.ticketArrivalDate;
    if (event.type === 'complete' && !visit.leave && visit.begin && visit.date && at.date > visit.date && at.date === overnightEnd) {
      const days = (Date.parse(at.date) - Date.parse(visit.date)) / 86400000;
      const total = days * 1440 + absolute(at.time);
      visit.leave = String(Math.floor(total / 60)).padStart(2, '0') + ':' + at.time.slice(3);
      visit.duration = total - absolute(visit.begin);
      continue;
    }
    if (date && date !== at.date) continue;
    if (visit.date && visit.date !== at.date) continue;
    visit.date = at.date;
    if (event.type === 'arrive' && !visit.begin) visit.begin = at.time;
    if (event.type === 'complete' && !visit.leave) visit.leave = at.time;
    if (visit.begin && visit.leave && visit.leave >= visit.begin) visit.duration = absolute(visit.leave) - absolute(visit.begin);
  }
  return [...visits.values()];
}

export function buildFactCard(plan, entries = {}, {holidayDays = [], review = false} = {}) {
  const raw = (Array.isArray(plan?.stops) ? plan.stops : []).map(stop => {
    const place = stop?.place || {};
    const entry = entries?.[place.id] || {};
    const minutes = optional(stop?.duration);
    return {
      id: place.id,
      name: String(place.name || '').replace(/^示例·/, ''),
      date: String(stop?.date || ''),
      arrive: clock(stop?.begin),
      leave: clock(stop?.leave),
      at: absolute(stop?.begin),
      till: absolute(stop?.leave),
      minutes,
      category: mealWindow(place)?.label || CATEGORY[place.category] || '',
      note: String(entry.note || '').trim(),
      cost: netAmount(entry),
      rating: optional(entry.rating),
      point: parseLocation(place.location)
    };
  }).filter(stop => stop.name);

  /* 公里只在同一天里累加，而且按人排好的顺序量。
     跨天那一段不是走过去的，算进去会平白多出几十公里；
     用最近邻重排（day-budget 的 routeOrder）则是另一条路线，
     写出去就跟用户实际走的那条对不上。 */
  const byDate = new Map();
  const order = new Map(raw.map((stop, index) => [stop, index]));
  for (const stop of raw) {
    if (review && !stop.date) continue;
    if (!byDate.has(stop.date)) byDate.set(stop.date, []);
    byDate.get(stop.date).push(stop);
  }

  const holidayAt = new Map(
    (Array.isArray(holidayDays) ? holidayDays : [])
      .filter(row => row && /^\d{4}-\d{2}-\d{2}$/.test(String(row.date || '')))
      .map(row => [row.date, {name: String(row.name || ''), off: Boolean(row.isOffDay)}])
  );

  let km = 0;
  let longest = null;
  const daily = [];
  for (const [date, list] of [...byDate].sort((a, b) => a[0].localeCompare(b[0]))) {
    let dayKm = 0;
    for (let i = 1; i < list.length; i += 1) {
      if (review && order.get(list[i]) !== order.get(list[i - 1]) + 1) continue;
      const a = list[i - 1].point, b = list[i].point;
      if (!a || !b) continue;
      const one = legMeters(a, b) / 1000;
      dayKm += one;
      if (!longest || one > longest.km) longest = {from: list[i - 1].name, to: list[i].name, km: roundKm(one)};
    }
    km += dayKm;
    const first = review ? list[0].at : list.map(stop => stop.at).find(value => value != null);
    const last = review ? list.at(-1).till : [...list].reverse().map(stop => stop.till).find(value => value != null);
    const holiday = holidayAt.get(date) || null;
    daily.push({
      date,
      weekday: weekdayOf(date),
      /* 只有真放假的这几天算「假期」；调休上班那天写出来只会把人指错，盖掉。 */
      holiday: holiday && holiday.off ? holiday.name : '',
      stops: list.length,
      km: roundKm(dayKm),
      span: first != null && last != null && last > first ? last - first : null
    });
  }

  /* 没坐标的地方不参与公里计算，但也要让人知道「这个数只覆盖了一部分」——
     不然 4 站里 2 站没坐标，写出去还是个看起来很确定的 1.2 公里。 */
  const placed = raw.filter(stop => stop.point).length;
  const stops = raw.map(({point, at, till, ...rest}) => rest);

  const costs = (review ? Object.values(entries || {}).map(netAmount) : raw.map(stop => stop.cost))
    .filter(cost => cost != null);
  const cents = costs.reduce((sum, cost) => sum + Math.round(cost * 100), 0);
  const rated = raw.filter(stop => stop.rating != null && stop.rating > 0);

  const datesComplete = !review || raw.every(stop => stop.date);
  return {
    city: String(plan?.request?.city || '').trim(),
    date: datesComplete ? String((!review && plan?.request?.date) || daily[0]?.date || '') : '',
    endDate: datesComplete ? String((!review && plan?.request?.endDate) || daily.at(-1)?.date || '') : '',
    days: datesComplete ? daily.length : null,
    stops,
    spent: costs.length ? cents / 100 : null,
    avgRating: rated.length ? Math.round(rated.reduce((sum, stop) => sum + stop.rating, 0) / rated.length * 10) / 10 : null,
    km: km > 0 ? roundKm(km) : null,
    /* 有几站没坐标：文案里要么不写公里，要么写的时候带上这个数。 */
    kmMissing: raw.length - placed,
    longest: km > 0 ? longest : null,
    /* 只有一天才给「一共几个钟头」；两天以上的总跨度不是人能理解的一个数。 */
    span: datesComplete && daily.length === 1 ? daily[0].span : null,
    spanText: datesComplete && daily.length === 1 ? spanText(daily[0].span) : '',
    daily
  };
}

/* 照片只进图，不进 prompt。放这儿是为了让 /story-card 一次把该给的都给齐，
   前端不用为「有几张照片」再问一遍。
   `place` 要带着：某站拍的照片默认该进那一个框，光有站名匹配不可靠
   （「咖啡馆」可能两站都叫这个）。 */
export function listPhotos(plan, entries = {}) {
  const names = new Map((plan?.stops || []).map(stop => [stop.place?.id, stop.place?.name]));
  const out = [];
  for (const [placeId, entry] of Object.entries(entries || {})) {
    for (const item of entry?.media || []) {
      if (item.kind !== 'image') continue;
      out.push({id: item.id, name: names.get(placeId) || '', place: String(placeId || '')});
    }
  }
  return out;
}

/* 他一站照片都没传时，备用的是高德上这几处的实景图。
   这些图早就跟着 plan 里的 place 存着了，不再发请求、不占搜索配额 ——
   只是取首图、把地址升到 https（老二图床只给 http）。

   注意不进事实卡：`.jpg` 的地址混进 prompt 只会被模型当成一句话念出来。
   所以单独一支，前端点了「用高德的图」才取。 */
export function listFallbackPhotos(plan) {
  const out = [];
  for (const stop of Array.isArray(plan?.stops) ? plan.stops : []) {
    const place = stop?.place || {};
    const name = String(place.name || '').replace(/^示例·/, '');
    if (!name) continue;
    const url = httpsPhoto((place.photos || [])[0]?.url);
    if (!url) continue;
    out.push({place: String(place.id || ''), name, url});
  }
  return out;
}

/* 现场留下的记录是用户在旅途中写的，可以进文案 —— 那不是模型编的。
   带照片的记录只取文字，照片本身不送模型。 */
export function buildNotes(run, plan = null) {
  let records = Array.isArray(run?.records) ? run.records : [];
  if (plan) {
    // 分享只取实到站。旧记录无 id 时须在原计划、换掉的站和历史记录里都能唯一匹配。
    const visits = visitedStoryStops(plan, run);
    const visited = new Set(visits.map(stop => stop.place.id));
    const names = new Map();
    function index(id, text) {
      const name = String(text || '').trim();
      if (!id || !name) return;
      if (!names.has(name)) names.set(name, new Set());
      names.get(name).add(id);
    }
    for (const stop of plan.stops || []) index(stop.place?.id, stop.place?.name);
    for (const event of run?.events || []) index(event.place?.id, event.place?.name);
    for (const record of records) index(record?.placeId, record?.placeName);
    records = records.filter(record => {
      if (record?.placeId) return visited.has(record.placeId);
      const ids = names.get(String(record?.placeName || '').trim());
      return ids?.size === 1 && visited.has(ids.values().next().value);
    });
  }
  return records.map(record => ({
    place: String(record?.placeName || ''),
    note: String(record?.note || '').trim()
  })).filter(record => record.note).slice(0, 20);
}

export const MAX_FEELING = 200;
export const MAX_DETAIL = 140;

export function readInput(input) {
  const feeling = String(input?.feeling ?? '').trim();
  const detail = String(input?.detail ?? '').trim();
  if (feeling.length > MAX_FEELING) throw new Error(`「当时的感觉」最多 ${MAX_FEELING} 字`);
  if (detail.length > MAX_DETAIL) throw new Error(`「一个细节」最多 ${MAX_DETAIL} 字`);
  return {feeling, detail};
}
