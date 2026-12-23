/* 几处可换的站，能不能同时换掉还不碰到旁边那些不能动的站。

   问题的形状：一天里夹着几个「随便，能替换」的站，两边是必须几点到的站。
   换掉中间两处，很容易把后面那站的时刻顶掉 —— 所以先算窗口，再在窗口里挑组合。

   这里**不认「第几站」**：一站能不能换由它自己的档位决定（lock 四档 + 天然锚点），
   不因为它在开头或结尾就一定是固定的。用户也可以直接点名要哪几站可换。

   全部在本地算：坐标直线距离 + 一个偏慢的速度系数，不调地图。
   宁可把时间估高、把组合筛掉，也不给一个真走起来赶不上的方案 ——
   真正的时间以 /swap 的代价清单为准，这一层只负责「先挑出值得算的几组」。 */
import { anchorMinute, lockLevel, scheduleMinute } from './anchors.js';
import { dayOffset } from './trip.js';
import { legMeters, parseLocation } from './day-budget.js';

/* 偏保守：步行按 4.2、公交 15（含等车）、开车 22 —— 城市里再快也就这样。
   估高了只会在粗筛里多淘汰几组，估低了会把人送到一个赶不上的行程里。 */
const SPEED = { walking: 4.2, transit: 15, driving: 22, taxi: 22, cycling: 11, mixed: 15 };
const NATURAL = new Set(['lodging', 'journey']);

function clockText(minutes) {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/* 这一站能不能换：普通点位可以，守时点位「地点可以换、开始时间不能推」，也算可以；
   必去点位是「地点保留」，锁定点位和住宿 / 跨城交通都动不得。 */
export function canSwap(stop) {
  const place = stop?.place;
  if (!place) return false;
  if (NATURAL.has(place.category)) return false;
  const level = lockLevel(place);
  return level === 'none' || level === 'time';
}

/* 这一站的时间有多硬：换掉别处不能让它往后挪。 */
export function timeLocked(stop) {
  const place = stop?.place;
  if (!place) return true;
  if (NATURAL.has(place.category)) return true;
  const level = lockLevel(place);
  return level === 'time' || level === 'all';
}

function legMinutes(a, b, transport) {
  const from = parseLocation(a), to = parseLocation(b);
  if (!from || !to) return null;
  const km = legMeters(from, to) / 1000;
  return (km / (SPEED[transport] || SPEED.mixed)) * 60;
}

function sameDay(a, b) {
  return String(a?.date || '') === String(b?.date || '');
}

/* 一组可换站的窗口：从前一站离开，到后一站必须到达。
   前后没有站时用这一天的起止时刻兜底；连兜底都没有就给 null（算不了，别猜）。 */
export function windowFor(plan, indexes) {
  const stops = plan?.stops || [];
  if (!indexes.length) return null;
  const first = indexes[0], last = indexes[indexes.length - 1];
  if (!stops[first] || !stops[last]) return null;
  if (!indexes.every((index, slot) => sameDay(stops[index], stops[first]) && (slot === 0 || index === indexes[slot - 1] + 1))) return null;
  const day = plan?.workspace?.days?.find(item => item.date === stops[first].date);
  const before = stops[first - 1];
  const after = stops[last + 1];

  const startDate = plan.request?.date;
  const offset = dayOffset(startDate, stops[first].date);
  const from = before && sameDay(before, stops[first])
    ? scheduleMinute(before.begin, offset) + (Number(before.duration) || 0)
    : scheduleMinute(day?.startTime || plan?.request?.startTime, offset);
  const to = after && sameDay(after, stops[last])
    ? anchorMinute(after, startDate)
    : scheduleMinute(day?.endTime || plan?.request?.endTime, offset);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;

  const hasBefore = Boolean(before && sameDay(before, stops[first]));
  const hasAfter = Boolean(after && sameDay(after, stops[last]));
  /* 只带外面用得着的：名字、坐标、时刻。整站塞回去会让响应胖一倍，
     前端要的也只是「从哪一站的几点，到哪一站的几点」。 */
  const thin = stop => stop ? { name: String(stop.place?.name || '').replace(/^示例·/, ''), location: parseLocation(stop.place?.location) } : null;
  return {
    from: clockText(from),
    to: clockText(to),
    minutes: to - from,
    before: hasBefore ? { name: thin(before).name, leave: clockText(from) } : null,
    after: hasAfter ? { name: thin(after).name, begin: clockText(to) } : null,
    startPoint: hasBefore ? thin(before) : null,
    endPoint: hasAfter ? thin(after) : null,
  };
}

/* 一组的耗时：接上前后两站，逐段直线估算 + 各自停留。 */
function totalFor(window, picks, transport) {
  let total = 0, km = 0;
  let at = window.startPoint;
  for (const pick of picks) {
    if (at) {
      const minutes = legMinutes(at.location, pick.place.location, transport);
      if (minutes == null) return null;
      total += minutes;
      km += legMeters(parseLocation(at.location), parseLocation(pick.place.location)) / 1000;
    }
    total += Number(pick.stayMinutes) || 0;
    at = pick.place;
  }
  if (window.endPoint) {
    const minutes = legMinutes(at?.location, window.endPoint.location, transport);
    if (minutes == null) return null;
    total += minutes;
    km += legMeters(parseLocation(at.location), parseLocation(window.endPoint.location)) / 1000;
  }
  return { total: Math.round(total), km: +km.toFixed(1) };
}

/**
 * 在一段可换站里挑可行组合。
 *
 * @param {object} plan 当前行程
 * @param {{indexes:number[], candidates:Record<number, object[]>, transport?:string, limit?:number}} options
 *   indexes 要一起换的那几站（必须相邻、同一天）；candidates 每站的候选（一般就是「备着的」）
 * @returns {null | {window:object, options:Array<object>, reason?:string}}
 */
export function shortlistCombos(plan, { indexes = [], candidates = {}, transport = 'transit', limit = 3 } = {}) {
  const stops = plan?.stops || [];
  const window = windowFor(plan, indexes);
  if (!window) return null;

  const groups = indexes.map(index => (candidates[index] || []).filter(item => item?.place));
  const empty = indexes.filter((index, slot) => !groups[slot].length).map(index => index + 1);
  if (empty.length) return { window, options: [], reason: `第 ${empty.join('、')} 站还没有备下的地方` };
  /* 备了但一处都没有坐标的，也要单独说：那是「算不出」，不是「没备」。 */
  const blind = indexes.filter((index, slot) => groups[slot].every(item => !item.place.location)).map(index => index + 1);
  if (blind.length) return { window, options: [], reason: `第 ${blind.join('、')} 站备的那几处没有坐标，算不出路上要多久` };

  const combos = [];
  const walk = (slot, picks) => {
    if (slot === indexes.length) {
      const cost = totalFor(window, picks, transport);
      /* 缺坐标的组合直接不出现：算不准，就别把它摆成「能赶上」。 */
      if (!cost) return;
      if (cost.total > window.minutes) return;
      combos.push({
        picks: picks.map(pick => ({ index: pick.index, name: pick.place.name, placeId: pick.place.id, stayMinutes: pick.stayMinutes })),
        minutes: cost.total,
        slack: window.minutes - cost.total,
        km: cost.km,
      });
      return;
    }
    const index = indexes[slot];
    for (const item of groups[slot]) {
      const place = item.place || item;
      walk(slot + 1, [...picks, { index, place, stayMinutes: Number(item.duration ?? place.duration) || 60 }]);
    }
  };
  walk(0, []);

  /* 余量多的在前；余量一样时，总路程短的在前。 */
  combos.sort((a, b) => b.slack - a.slack || a.km - b.km);
  return {
    window,
    options: combos.slice(0, limit),
    reason: combos.length ? '' : `这几处放进 ${window.from}—${window.to}（${window.minutes} 分钟）都不够：换一趟车、走一圈就超了`,
  };
}

/* 一句话说清这一组的代价，给界面直接显示。
   注意它说「大概」：这是直线估算，真实时间以换站时的代价为准。 */
export function comboText(option, window) {
  if (!option) return '';
  const pick = option.picks.map(item => item.name).join(' + ');
  return `换「${pick}」：路上约 ${option.minutes} 分钟，余 ${option.slack} 分钟，直线 ${option.km} 公里`;
}

export function windowText(window) {
  if (!window) return '';
  return `${window.from}—${window.to} 之间（${window.minutes} 分钟）`;
}
