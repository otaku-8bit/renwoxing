/* 这一批放进去，大概要花多久、跑多远、还差什么。
   三个数全在本地算：不调地图，也不调模型。

   - 停留按类别给（一杯咖啡 70 分钟、一顿饭 90 分钟……），是粗估；
   - 距离按坐标直线算。两点之间真走起来更长，所以界面上写「直线」，
     不冒充路程；
   - 路上**不折算成时间**，只给相邻两处各多少公里。用脚走还是打车，
     这一屏不知道；按步速折出一个总时长，等于替他选了走路 —— 54 公里会变成
     「含路上 12 小时」，那个数不是保守，是错的。怎么去由 lib/travel-mode.js
     按距离分档说。

   为什么不查真实路线：这一屏只问「挑哪天」，一开弹层就是十几次查询，
   而这时候连出发地都还没有。直线够用来判「这一天塞不塞得下」。

   顺序不认划卡的先后：划卡是刷到什么算什么，不是想走的次序 ——
   按它算会把「西湖 → 良渚 → 西湖边」算成 40 公里。
   这里把每个点都当一次起点试最近邻，给的是这一批最省的一趟。 */

/* 素材的类别是给插画用的那一套（公园、古建、街巷…），行程那边只认五类。
   两个说法对不上，就按「这地方是干什么的」翻译一遍 —— 全都塞成 walk 的话，
   行程里每一站都写成「散步」，晚上那顿饭也不成一顿饭。 */
export const PLAN_KIND = {coffee: 'coffee', food: 'dinner', museum: 'exhibition', park: 'walk', garden: 'walk', mountain: 'walk', water: 'walk', street: 'walk', temple: 'activity', book: 'activity', school: 'activity', other: 'activity'};
export const PLAN_MINUTES = {coffee: 70, dinner: 90, exhibition: 80, walk: 50, activity: 60};

// 新餐饮点可以明确餐次；旧行程的 dinner 原本就代表晚餐。
// 这些是排程偏好的时间窗。用户写了开始时间以其为准，真实营业窗口仍需单独核对。
export const MEAL_WINDOWS = {
  breakfast: {label: '早餐', earliest: 420, latest: 630},
  lunch: {label: '午餐', earliest: 660, latest: 840},
  dinner: {label: '晚餐', earliest: 1050, latest: 1170},
  any: {label: '用餐', earliest: null, latest: null},
};
export function mealWindow(place) {
  if (place?.category !== 'dinner') return null;
  return Object.hasOwn(MEAL_WINDOWS, place.mealPeriod) ? MEAL_WINDOWS[place.mealPeriod] : MEAL_WINDOWS.dinner;
}

const EARTH = 6371000;
const RAD = Math.PI / 180;

export const stayMinutes = kind => PLAN_MINUTES[kind] ?? 60;

/* 坐标两种存法都有：卡片里是 "lng,lat" 字符串，行程里是 [lng, lat]。
   空串必须先挡掉 —— Number('') 是 0，会被当成「几内亚湾正中央」。 */
export function parseLocation(value) {
  if (Array.isArray(value) && value.length === 2) {
    const [lng, lat] = value.map(Number);
    return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
  }
  const text = String(value ?? '').trim();
  if (!text) return null;
  const [lng, lat] = text.split(',').map(Number);
  return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
}

function meters(a, b) {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* 写分享文案的那一屏要「按人排好的顺序」一段一段量，不要最近邻的那条。
   这里把单段量尺借出去，省得那边再写一份 haversine（两份迟早会算出两个数）。 */
export const legMeters = meters;

/* 一串点的最短近似路径（公里 + 走的次序）。点数最多 12，所以每个起点都试一遍，
   拿到的是这一批「怎么串都至少要跑这么多」。
   这是路径长度，不是旅行商最优解的证明 —— 文案里也不说「最短」。
   order 里存的是传入数组的下标，不是坐标 —— 外面要拿它对回名字。 */
export function routeOrder(points) {
  const list = (Array.isArray(points) ? points : []).filter(Boolean);
  if (list.length < 2) return {km: 0, order: list.map((_, i) => i)};
  let best = Infinity;
  let bestOrder = list.map((_, i) => i);
  for (let start = 0; start < list.length; start += 1) {
    const left = list.map((_, i) => i).filter(i => i !== start);
    const order = [start];
    let at = start;
    let total = 0;
    while (left.length) {
      let pick = 0;
      let near = Infinity;
      left.forEach((index, slot) => {
        const d = meters(list[at], list[index]);
        if (d < near) { near = d; pick = slot; }
      });
      total += near;
      at = left[pick];
      left.splice(pick, 1);
      order.push(at);
      if (total >= best) break;
    }
    if (total < best) { best = total; bestOrder = order.slice(); }
  }
  return {km: best / 1000, order: bestOrder};
}

export function routeKm(points) {
  return routeOrder(points).km;
}

/* 按现在这个顺序走要多少公里。地点的次序是人排的，不是算的 ——
   要跟「最省的那条」比，就得先把眼前这条量出来。 */
function kmInOrder(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += meters(points[i - 1], points[i]);
  return total / 1000;
}

/**
 * 顺序建议：现在这么排要绕多远，换个走法能省多少。
 *
 * 只在「省得出来」的时候返回 —— 省不到一公里就不说。一天里绕半公里，
 * 走到最后自己会调过来；这时候提一句，只是让人多看一眼。
 * 两处地方怎么排都一样（A→B 和 B→A 同长），所以少于三处直接不给。
 *
 * 名字按传入的下标对回，坐标丢了的不参与（但也不影响别人）：
 * 少了坐标的人本来就不知道自己在哪儿，把它算进去会让整个顺序失真。
 *
 * @returns {null | {nowKm: number, bestKm: number, saved: number, names: string[]}}
 */
export function orderHint(items) {
  const list = Array.isArray(items) ? items : [];
  const placed = list
    .map((item, index) => ({name: String(item?.name || '').trim(), point: parseLocation(item?.location), index}))
    .filter(item => item.point);
  if (placed.length < 3) return null;
  const nowKm = kmInOrder(placed.map(item => item.point));
  const best = routeOrder(placed.map(item => item.point));
  const saved = nowKm - best.km;
  /* 两个门槛：绝对 1.5 公里、相对一成。
     只按比例算的话，本来就只有 1.2 公里的三个点，省 0.3 公里也跳出来喊「绕了」；
     只按绝对量算的话，四十公里的一条线省一公里半也值得打断人说一句（那可能是多跑了半座城）。
     这里的最省顺序只是最近邻近似，真到路上还会微调，所以门开得保守些。 */
  if (saved < 1.5 || saved < nowKm * 0.1) return null;
  return {
    nowKm,
    bestKm: best.km,
    saved,
    names: best.order.map(index => placed[index].name).filter(Boolean)
  };
}

/**
 * @param {Array<{kind?: string, location?: any, name?: string, scenic?: boolean}>} items 这一批，顺序是划卡的先后
 * @param {{days?: number}} options days = 选中的天数；空着按一天算
 * @returns {{stops: number, stay: number, km: number, lost: number,
 *   legs: Array<{from: string, to: string, km: number, fromScenic: boolean, toScenic: boolean}>,
 *   holes: Array<{kind: string, n?: number, km?: number}>}}
 *   stay 是分钟 —— 各处待着的时长，不含路上；km 是直线合计。
 *   legs 是「按最省走法串起来之后，相邻两处各多远」，给「哪一段该打车」用。
 *   holes 按「说出来最有用」排好序。
 */
export function dayBudget(items, {days = 1} = {}) {
  const list = Array.isArray(items) ? items : [];
  const stops = list.length;
  const stay = list.reduce((sum, item) => sum + stayMinutes(item?.kind), 0);
  /* 有坐标的才量得动。名字和「是不是景区」跟着坐标一起走 —— 只拿坐标去算，
     算完就不知道这一段是谁到谁了。 */
  const placed = list.map(item => ({
    name: String(item?.name || '').trim(),
    scenic: Boolean(item?.scenic),
    point: parseLocation(item?.location)
  })).filter(item => item.point);
  const lost = stops - placed.length;
  const route = routeOrder(placed.map(item => item.point));
  const km = route.km;
  const legs = [];
  for (let i = 1; i < route.order.length; i += 1) {
    const a = placed[route.order[i - 1]];
    const b = placed[route.order[i]];
    legs.push({
      from: a.name,
      to: b.name,
      km: meters(a.point, b.point) / 1000,
      fromScenic: a.scenic,
      toScenic: b.scenic
    });
  }
  const slot = Math.max(1, Number(days) || 1);

  /* 缺坐标不进 holes：那是「这个数算不准」，该跟主行的距离待在一起说，
     不该占掉「这一趟有什么问题」那半句。 */
  const holes = [];
  /* 只有一处时，「离得远」「每天几处」这些话都没意义：这一屏要说的
     是「这一天太空」，而不是「路太长」。 */
  if (stops === 1) {
    holes.push({kind: 'lonely'});
  } else if (stops > 1) {
    if (slot > 1 && stops < slot) holes.push({kind: 'loose', n: slot - stops});
    if (stops / slot > 5) holes.push({kind: 'packed', n: Math.ceil(stops / slot)});
    if (km / slot > 12) holes.push({kind: 'sprawl', km: Math.round(km / slot)});
  }
  /* 一顿饭都没有的时候说一句。已经排了饭就不提 —— 这一行不是清单。
     它排在前两条之后：六处景点时先说的是「一天放不下」，
     但两种问题现在都会一路传给模型，不再被截断挤掉。 */
  if (stops >= 3 && !list.some(item => item?.kind === 'dinner')) holes.push({kind: 'meal'});

  return {stops, stay, km, lost, legs, holes};
}
