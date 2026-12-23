/* 出行者印记 · 按「市」归集的到访记录
   一枚印章 = 一座市。一座市凭什么立案只看一件事：这一市里有没有哪个站
   留下了照片或文字。只打过卡、什么也没留的市不进墙（列在页尾一行里）。

   归集的单位是「站自己属于哪个市」，不是「这趟行程写的是哪个市」——
   一趟广州→佛山的行程，广州那几站算广州，佛山那几站算佛山；佛山一张没拍
   就一次都不记，广州拍了两张就记一次。两者互不影响。

   城市名必须归一：「广州」「广州市」「上海」「上海城区」在库里是并存的，
   按原文分组会把同一座城劈成两枚印章、记录也跟着分家。
*/

const SUFFIXES = ['特别行政区', '自治区', '地区', '市', '省', '区', '县'];

/* 归一的键：只用于分组和比较，不用于显示判断。
   「上海城区」是高德对直辖市的写法，去掉「城区」才和「上海」对得上；
   这一步必须排在剥行政后缀之前，否则会先被「区」咬掉变成「上海城」。 */
export function cityKey(name) {
  let s = String(name || '').trim();
  if (s.length > 2 && s.endsWith('城区')) s = s.slice(0, -2);
  for (const suffix of SUFFIXES) {
    if (s.length > suffix.length + 1 && s.endsWith(suffix)) { s = s.slice(0, -suffix.length); break; }
  }
  return s;
}

/* 事件时刻是 UTC ISO。行程日、营业时间全是北京时间，比较之前先落到同一天。 */
const BEIJING = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'});
const BEIJING_TIME = new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false});
export function stampTime(iso) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  const date = new Date(at);
  return {date: BEIJING.format(date), time: BEIJING_TIME.format(date)};
}

/* 一趟行程里，每一站被点过的那几下。同一站重复出现时取最后一次 ——
   补点、重开都会追加事件，最后那条才是人真正的意思。 */
function eventsByPlace(events) {
  const map = new Map();
  for (const event of events) {
    const id = event?.place?.id;
    if (!id) continue;
    const slot = map.get(id) || {};
    if (event.type === 'arrive') slot.arrived = event;
    else if (event.type === 'complete') slot.done = event;
    else if (event.type === 'skip') slot.skipped = event;
    else if (event.type === 'extend') slot.extended = event;
    map.set(id, slot);
  }
  return map;
}

/* 补记：点「已到达／逛完了」的时刻不像当场点的。两种情形——
   1. 那天不是行程那天（线上真有一趟 10.28 的行程，两站是 10.31 01:51 一起补的）；
   2. 比这一站计划开始还早（凌晨 4 点说逛完了少年宫，是在被窝里整理出来的）。
   照原样写成「09:00 逛完 04:14」会被当成就那么走的。 */
const minutes = text => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(text || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
function looksBackdated(done, stop) {
  if (!done || !stop.date) return false;
  if (done.date !== stop.date) return true;
  const began = minutes(stop.begin), finished = minutes(done.time);
  if (!Number.isFinite(began) || !Number.isFinite(finished)) return false;
  return finished < began;
}

function stopRecords(plan, run, entries) {
  const marks = eventsByPlace(Array.isArray(run?.events) ? run.events : []);
  // 只给有实际到达或完成事件的地点盖章。跳过与提前结束仍保留账目和照片在回顾中。
  return (plan.stops || []).filter(stop => {
    const mark = marks.get(stop.place?.id);
    return mark && !mark.skipped && (mark.arrived || mark.done);
  }).map(stop => {
    const place = stop.place || {};
    const entry = entries?.[place.id] || {};
    const note = String(entry.note || '').trim();
    const media = Array.isArray(entry.media) ? entry.media : [];
    const slot = marks.get(place.id) || {};
    const arrived = stampTime(slot.arrived?.at);
    const done = stampTime(slot.done?.at);
    const skipped = stampTime(slot.skipped?.at);
    /* 补记：点「已到达／逛完了」的时刻不像当场点的。
       线上真有一趟 10.28 的行程，两站是 10.30 17:51（北京 10.31 01:51）一起补点的 ——
       照原样写成「14:00 逛完」就是把补记冒充成当场。 */
    const expectedEnd = place.category === 'lodging' ? place.checkOut : place.ticketArrivalDate;
    const overnight = expectedEnd && arrived?.date === stop.date && done?.date === expectedEnd && expectedEnd > stop.date;
    const late = !overnight && looksBackdated(done, stop);
    return {
      placeId: place.id || '',
      name: place.name || '未命名地点',
      category: place.category || '',
      city: String(place.city || '').trim(),
      /* 坐标带着走：印记里那一站收进灵感（素材卡）时要用它。
         卡片没有坐标也能摊在墙上，但「挑一天」排进行程时会变成
         「这处没有坐标，排的时候要自己选点」—— 顺手带一个就不用。 */
      location: Array.isArray(place.location) ? place.location.join(',') : String(place.location || ''),
      date: stop.date || '',
      begin: stop.begin || '',
      arrived: arrived ? arrived.time : '',
      done: done ? done.time : '',
      doneDate: done ? done.date : '',
      late,
      skipped: Boolean(skipped) && !done,
      note,
      cost: Number.isFinite(entry.actualCost) ? (Math.round(entry.actualCost * 100) - Math.round((entry.refund || 0) * 100)) / 100 : null,
      rating: Number.isFinite(entry.rating) ? entry.rating : null,
      media: media.map(item => ({id: item.id, kind: item.kind || 'image', createdAt: item.createdAt || ''})),
      recorded: Boolean(note) || media.length > 0,
    };
  });
}

/* journeys: [{id, plan, run, entries}] —— 与 /api/companions 用的是同一份形状。
   covers: {cityKey: mediaId} —— 人自己挑的城市封面。 */
export function buildStamps(journeys = [], covers = {}) {
  const cities = new Map();
  const bare = new Map();

  for (const journey of journeys) {
    const {id, plan, run, entries} = journey || {};
    if (!plan || !run || run.status !== 'ended') continue;
    const records = stopRecords(plan, run, entries);
    const byCity = new Map();
    for (const record of records) {
      /* 站自己没写市就退回行程的市：示例地点和部分高德结果没有 city 字段。
         这一步只兜底，不能反过来盖掉站自己的市 —— 跨城的那些站靠的正是它。 */
      const name = String(record.city || plan.request?.city || '').trim();
      if (!name) continue;
      const key = cityKey(name);
      if (!key) continue;
      if (!byCity.has(key)) byCity.set(key, []);
      byCity.get(key).push(record);
    }
    for (const [key, stops] of byCity) {
      const photos = stops.reduce((n, s) => n + s.media.length, 0);
      const notes = stops.filter(s => s.note).length;
      const date = plan.request?.date || stops.find(s => s.date)?.date || '';
      if (!photos && !notes) {
        /* 这一趟在这座市没留下任何东西：不进墙，但也不假装没去过。 */
        if (!bare.has(key)) bare.set(key, {key, name: key, visits: []});
        bare.get(key).visits.push({planId: id, date, endDate: plan.request?.endDate || date, stops: stops.length});
        continue;
      }
      if (!cities.has(key)) cities.set(key, {key, name: key, trips: []});
      cities.get(key).trips.push({
        planId: id, date, endDate: plan.request?.endDate || date,
        stops, photos, notes,
      });
    }
  }

  for (const city of cities.values()) {
    city.trips.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    city.count = city.trips.length;
    city.first = city.trips.at(-1)?.date || '';
    city.last = city.trips[0]?.date || '';
    city.photos = city.trips.reduce((n, t) => n + t.photos, 0);
    city.notes = city.trips.reduce((n, t) => n + t.notes, 0);
    city.visits = city.trips.reduce((n, t) => n + t.stops.length, 0);
    const coverId = covers[city.key];
    const pool = city.trips.flatMap(t => t.stops.flatMap(s => s.media.filter(m => m.kind === 'image')));
    /* 封面只能是这座市自己记录过的照片。人在别处删掉了那张，就退回内置插画，
       不要留下一个指向不存在文件的 img。 */
    const picked = coverId ? pool.find(m => m.id === coverId) : null;
    city.cover = picked ? picked.id : '';
  }

  const list = [...cities.values()].sort((a, b) => String(b.last).localeCompare(String(a.last)));
  const rest = [...bare.values()]
    .filter(city => !cities.has(city.key))
    .map(city => ({...city, visits: city.visits.sort((a, b) => String(b.date).localeCompare(String(a.date)))}))
    .sort((a, b) => String(b.visits[0]?.date || '').localeCompare(String(a.visits[0]?.date || '')));
  return {cities: list, bare: rest};
}
