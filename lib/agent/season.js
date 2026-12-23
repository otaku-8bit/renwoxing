import {dayOffset, tripDate} from '../trip.js';
import {findRegionByName} from '../regions.js';
import {chinaDate} from './weather.js';

/* 时令：让助手推荐景点和吃食时，先自己想一眼「现在这个东西合不合适」。

   **这里故意不写「11 月有银杏和大闸蟹」这种清单。**
   写死一份对照表看着具体，实际是给模型上了一道强约束：它会把这几个词
   当成「正确答案」，哪怕用户问的是明年 3 月、哪怕说的是另一座城，
   也会往这张表上靠（用户原话：「不要指定说月份 不然会有强约束
   即使过了十一月也会往这上面靠」）。

   所以这里只给三样东西：今天几月（用于判断）、判断的方法、以及不能怎么做。
   具体到哪一处、哪一家、这个月到底什么当季 —— 交给模型按城市去查。 */

const seasonOf = month => (month >= 3 && month <= 5 ? '春' : month >= 6 && month <= 8 ? '夏' : month >= 9 && month <= 11 ? '秋' : '冬');

function legacySeasonLine(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai', month: '2-digit'}).formatToParts(now);
  const month = Number(parts.find(part => part.type === 'month')?.value) || now.getMonth() + 1;
  return `【时令】按北京时间的今天，是 ${month} 月（${seasonOf(month)}）。
推荐景点和吃食之前，先自己判断「此刻是不是当季」：花期、叶色、水温、封山封湖、捕捞期、时令菜上市，这一类要按常识加查证来判断，不要默认一年到头都合适。
说清是「当季才有」还是「常年都有」；明显过季的不要推荐。
用户问的是以后的日子（下个月、明年、某个假期）时，按**出发那天**算，不按今天。
某座城的时令拿不准就查证，不要拿别处的经验硬套。`;
}


// Use only unambiguous expressions as calendar facts. Relative months, holidays, and
// overlapping ranges remain the user's own words for the model to interpret in context.
function spokenDates(text, today) {
  const temporal = /\d{4}-\d{2}-\d{2}|今[天晚早]|明[天晚早]|后天|昨天|当日|周末|[周星期][一二三四五六日天]|(?:上|下|这|本)(?:个)?月|明年|去年|[\d一二三四五六七八九十]+月|假期|春节|国庆|五一|清明|中秋|端午|暑假|寒假/;
  const line = String(text || '').split('\n').reverse().find(item => temporal.test(item));
  if (!line) return null;
  // A weekday with an explicit week is unambiguous, including across month/year boundaries.
  const weekRef = /(?:本|这|下)(?:周|星期)[一二三四五六日天]/g;
  const weekdays = [...line.matchAll(weekRef)].map(([word]) => {
    const weekday = '一二三四五六日'.indexOf(word.at(-1).replace('天','日'));
    const mondayOffset = (new Date(today+'T00:00:00Z').getUTCDay()+6)%7;
    return tripDate(today, weekday-mondayOffset+(word.startsWith('下') ? 7 : 0));
  });
  const found = [...line.matchAll(/\d{4}-\d{2}-\d{2}/g)].map(hit => hit[0]);
  const relative = [...line.matchAll(/今[天晚早]|明[天晚早]|后天|昨天/g)].map(hit => hit[0]);
  const dates = [...found, ...weekdays, ...relative.map(word => tripDate(today, word === '昨天' ? -1 : word === '后天' ? 2 : word.startsWith('明') ? 1 : 0))];
  // Combining a dated anchor and a separate target (e.g. “今天订明晚”) is not unambiguous.
  const remaining = line.replace(weekRef,'').replace(/\d{4}-\d{2}-\d{2}|今[天晚早]|明[天晚早]|后天|昨天/g, '');
  if (temporal.test(remaining) || new Set(dates).size !== 1 || !Number.isFinite(dayOffset(today, dates[0]))) return [];
  return [dates[0]];
}

export function seasonLine(now = new Date(), context) {
  if (!context) return legacySeasonLine(now);
  const {dates = [], city = '', province = '', text = '', weatherAvailable = false, ended = false} = context;
  if (ended) return '【时令】复盘仅采用有记录的历史事实，当前预报不能还原当天天气、花况或菜品供应。';
  const today = chinaDate(now);
  const planDates = [...new Set(dates.filter(date => Number.isFinite(dayOffset(today, date))))].sort();
  const stated = spokenDates(text, today);
  const chosen = stated ?? planDates;
  const domestic = Boolean(findRegionByName(city, province));
  const lines = [];
  if (chosen.length) {
    lines.push('出行日 '+chosen.join('、')+'。');
    if (domestic) {
      const months = [...new Set(chosen.map(date => Number(date.slice(5, 7))))];
      lines.push('目的地 '+city+' 的日历月份 '+months.map(month => month+'月（'+seasonOf(month)+'）').join('、')+'；实际体感、海拔和物候按当地查证。');
    } else {
      lines.push('按目的地当地季节、气候和时区判断，不套国内四季。');
    }
  } else {
    lines.push(stated ? '按用户所说时段判断，日期未落实前不报具体预报。' : '用户未定出行日期，不能把今天的时令当成旅行日期。');
  }
  if (weatherAvailable && domestic) {
    const eligible = chosen.filter(date => dayOffset(today, date) >= 0 && dayOffset(today, date) < 7);
    if (eligible.length) lines.push('涉及天气时只查 '+eligible.join('、')+' 的逐日预报；超出窗口的日期仍未知。');
    else if (chosen.length) lines.push('这些出行日都在当前七日预报之外，不为它们查询当前预报；临近再核。');
  } else {
    lines.push('本轮没有可确认的当地逐日预报时，只能给条件式备选。');
  }
  if (city && text) lines.push('若用户改问别处，以所问地点的资料为准。');
  lines.push('仅在影响选择时提时令。花期、封闭公告、时令菜单及日出日落时刻需有当地对应日期的依据；未核实不要报具体日期、时刻或保证能看到、吃到。');
  return '【时令】'+lines.join('');
}
