import {FILM_LOCATIONS, filmCityKey, FILM_CITIES} from './film-locations-data.js';
import {distanceKm} from './pick-model.js';

export {FILM_CITIES, filmCityKey};

/* 认一个地点是不是取景地，三级：
   ① 高德 id —— 用户从高德搜出来的，和种子里存的是同一个地点时，这条最准；
   ② 名字 —— 手填、从攻略里扒的、老数据没有 id 的走这条；
   ③ 坐标 120 米 —— 名字被改过（「重庆南站」写成「黄桷坪火车南站」）时兜底。

   为什么不只按坐标：同一个坐标上可能有十几个 POI（一栋楼里的店），按名字能分清；
   为什么不能只按名字：高德的别名太多（「砵甸乍街」写成「砵典乍街」）。三级一起用，
   任意一级命中就认，宁可认错一个也不要在卡片上漏掉标识 —— 漏了只是少一个彩蛋，
   但认错了会给人看错的电影，所以③只收 120 米以内的。 */
const MATCH_METERS = 120;

const byPoi = new Map();
const byCity = new Map();
const byName = new Map();

/* 名字归一化只做三件不改变语义的事：去空白、去全角括号里的补充说明、去「景区 / 风景区」这类尾巴。
   绝不替换同义词 —— 「博物馆」和「博物院」是两家，「朝天门」和「朝天门大桥」是两个地方。 */
function normName(value) {
  return String(value || '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s·・\-—_]/g, '')
    .replace(/(风景区|景区|旅游区|历史文化街区)$/, '');
}

for (const item of FILM_LOCATIONS) {
  if (item.poiId) byPoi.set(String(item.poiId), item);
  const key = filmCityKey(item.city);
  if (!byCity.has(key)) byCity.set(key, []);
  byCity.get(key).push(item);
  const n = normName(item.name);
  if (n) byName.set(n, item);
}

/** 某个城市（「重庆」「重庆市」「香港」都行）的全部取景地；还没收录的城市返回空数组。 */
export function filmInCity(city) {
  return byCity.get(filmCityKey(city)) || [];
}

/** 全量。前端地图图层、种子自检用。 */
export function allFilmLocations() {
  return FILM_LOCATIONS;
}

/** 按名字精确（归一化后）找一条。 */
export function filmByName(name) {
  return byName.get(normName(name)) || null;
}

function nearOne(location, list) {
  if (!Array.isArray(location) || location.length !== 2) return null;
  let best = null, bestKm = Infinity;
  for (const item of list) {
    if (!Array.isArray(item.location)) continue;
    const km = distanceKm(location, item.location);
    if (km < bestKm) { bestKm = km; best = item; }
  }
  return bestKm * 1000 <= MATCH_METERS ? best : null;
}

/**
 * 给一个地点（高德 POI、手填地点、行程里的 place 都算）找出它对应的取景地。
 * 找不到返回 null —— 调用方据此决定要不要画那个 🎬。
 */
export function filmForPlace(place) {
  if (!place) return null;
  const poiId = place.poiId || place.id;
  if (poiId && byPoi.has(String(poiId))) return byPoi.get(String(poiId));
  const name = normName(place.name);
  if (name) {
    if (byName.has(name)) return byName.get(name);
    // 高德常把前缀塞进名字里（「两路口皇冠大扶梯」），种子里是短名 —— 长子串里找短的。
    for (const item of FILM_LOCATIONS) {
      const n = normName(item.name);
      if (n.length >= 3 && (name.includes(n) || n.includes(name))) return item;
    }
  }
  const cityList = filmInCity(place.city || place.province || '');
  return nearOne(place.location, cityList.length ? cityList : FILM_LOCATIONS);
}

/** 坐标附近（默认 50 米）的取景地，到达提醒用。只在这座城的种子里找。 */
export function filmNear(location, city, meters = 50) {
  if (!Array.isArray(location) || location.length !== 2) return null;
  const list = city ? filmInCity(city) : FILM_LOCATIONS;
  let best = null, bestKm = Infinity;
  for (const item of list) {
    if (!Array.isArray(item.location)) continue;
    const km = distanceKm(location, item.location);
    if (km < bestKm) { bestKm = km; best = item; }
  }
  return bestKm * 1000 <= meters ? { item: best, meters: Math.round(bestKm * 1000) } : null;
}

/**
 * 坐标附近的一批取景地，按距离升序。助手问「这附近拍过什么」用。
 * 和 filmNear 的区别：那个只回最近的一个、只用于到达提醒的 50 米；这个要成组返回。
 * meters 由调用方给（助手工具用 3000 米），不给就不设上限 —— 只在有城市时安全，
 * 没城市时全国按距离排，第一个就能是几百公里外，那不叫「附近」。
 */
export function filmNearList(location, city, meters = Infinity, limit = 10) {
  if (!Array.isArray(location) || location.length !== 2) return [];
  const list = city ? filmInCity(city) : FILM_LOCATIONS;
  return list
    .filter(item => Array.isArray(item.location))
    .map(item => ({ item, meters: Math.round(distanceKm(location, item.location) * 1000) }))
    .filter(entry => entry.meters <= meters)
    .sort((a, b) => a.meters - b.meters)
    .slice(0, limit);
}

/** 片名里含这个关键词的全部取景地（「无间道」「少年的你」）。年份与类型不参与匹配。 */
export function filmByTitle(title) {
  const q = String(title || '').trim();
  if (!q) return [];
  return FILM_LOCATIONS.filter(item => String(item.title || '').includes(q));
}

/** 卡片/详情要用的那一小块：不要塞整条进 plan，plan 是要存库的。 */
export function filmBrief(item) {
  if (!item) return null;
  return {id: item.id, name: item.name, title: item.title, year: item.year, kind: item.kind, scene: item.scene, shot: item.shot};
}

/**
 * 把一份 plan 里所有会出现在界面上的地点补上 film 摘要。
 * 返回浅拷贝：plan 本体要原样存回库，加了字段会让「改动过的版本」对不上（409）。
 */
export function attachFilmToPlan(plan) {
  if (!plan || typeof plan !== 'object') return plan;
  const mark = place => {
    if (!place || typeof place !== 'object') return place;
    const hit = filmForPlace(place);
    return hit ? {...place, film: filmBrief(hit)} : place;
  };
  const days = Array.isArray(plan.workspace?.days)
    ? plan.workspace.days.map(day => ({...day, items: Array.isArray(day.items) ? day.items.map(mark) : day.items}))
    : plan.workspace?.days;
  const pool = Array.isArray(plan.workspace?.pool) ? plan.workspace.pool.map(mark) : plan.workspace?.pool;
  const stops = Array.isArray(plan.stops) ? plan.stops.map(stop => ({...stop, place: mark(stop.place)})) : plan.stops;
  return {
    ...plan,
    stops,
    workspace: plan.workspace ? {...plan.workspace, days, pool} : plan.workspace,
    /* 这座城有没有收录取景地 —— 前端据此决定要不要在地图工具栏露那个开关。
       没有收录的城市不该出现一个点了没反应的按钮。 */
    filmAvailable: filmInCity(plan.request?.city || '').length > 0,
  };
}

/** 这个地点属于哪座城 —— 到达提醒要按城市收敛，别拿全国的种子去比。 */
export function filmCityOf(place) {
  const hit = filmForPlace(place);
  return hit ? filmCityKey(hit.city) : filmCityKey(place?.city || '');
}
