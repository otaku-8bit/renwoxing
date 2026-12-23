import {workspaceFromPlan} from '../workspace.js';
import {chinaDate} from './weather.js';
/* 每条回复末尾那 2–3 枚「下一句」，全部由本地状态算出来：
   0 次模型调用、0 次高德、0 次社交、0 次搜索。点了就是把文案原文当成用户消息发出去。
   规矩写在 docs/FOLLOW-UPS.md，这里只做执行。最容易做错的三点：
   1) 数字只能来自当前行程，算不出来就不给（宁缺毋滥，允许 0 枚）；
   2) 不写指代（「那家」「这个呢」），文案要能直接发送；
   3) 不替用户下判断，也不放「采用 / 另存 / 删除」这类动作 —— 那些各自有入口。 */
const md = date => { const [, m, d] = String(date).split('-'); return `${Number(m)}月${Number(d)}日`; };
const dayLabel = (date, today) => {
 if (date === today) return '今天';
 const gap = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
 if (gap === 1) return '明天';
 if (gap === 2) return '后天';
 return md(date);
};
/* 允许上界写死：整行合计 ≤60 汉字、每条 ≤16，横滚一行放得下。 */
const MAX_ITEMS = 3, MAX_PER_GROUP = 2, MAX_CHARS = 16;
/* 红线词：动作按钮（R1）、指代（R4）、替用户判断（R3）。命中即丢弃，不做改写。 */
const BANNED = ['采用', '另存', '删除', '撤销', '进入旅途', '开始出行', '这个呢', '那家', '那个', '再便宜点', '还有呢', '更适合', '值得多留'];
const tokens = text => String(text || '').split(/[、,，;；/|\s]+/).map(x => x.trim()).filter(Boolean);
const chinese = text => (String(text).match(/[\u4e00-\u9fa5]/g) || []).length;
const usable = text => chinese(text) <= MAX_CHARS && !BANNED.some(w => text.includes(w));
export function buildFollowUps({plan, run, today = chinaDate(Date.now()), profiles = [], capability = {}, proposal = null, weatherSeen = false, sourcesCount = 0, sent = [], prev = []} = {}) {
 if (!plan) return [];
 const stops = plan.stops || [], items = [];
 const add = (group, id, text) => { if (typeof text === 'string' && text.trim() && usable(text) && !items.some(x => x.text === text)) items.push({id, text, group}); };
 if (run?.status === 'ended') {
  /* 已经走完的一趟：只给回顾，不给任何会被服务端拒掉的改动类建议（R7）。 */
  if (stops.length) add('review', 'E1', '回顾走过哪几站、各停多久');
  add('cost', 'E2', '这趟一共花了多少');
  add('pick', 'E3', '这趟哪一站最值得再来');
  return finish({items, sent, prev});
 }
 /* 出行进行中排程是锁的，服务端连消息都回 409 —— 这一行给了也点不通，
    按下就弹一条「出行正在进行」。宁可空着。 */
 if (run) return [];
 const ws = workspaceFromPlan(plan), pool = ws.pool || [], days = ws.days || [], issues = plan.issues || [];
 if (plan.status === 'infeasible' && issues.length) add('schedule', 'A1', `看看这 ${issues.length} 处冲突怎么解`);
 const empty = days.filter(d => !(d.items || []).length && d.date >= today);
 if (empty.length) add('schedule', 'A2', `${dayLabel(empty[0].date, today)}空着，排点什么`);
 if (pool.length) add('todo', 'B1', `把待安排的 ${pool.length} 个地点排进去`);
 /* 档案对照只用 likes / avoid 两段文字，命中就说明两边的字都是用户自己写的，
    不算编造；不指名，也不替人下结论。 */
 const avoid = [...new Set(profiles.flatMap(p => tokens(p.avoid)))];
 const clash = avoid.map(t => [t, stops.find(s => String(s.place?.name || '').includes(t))]).find(([, s]) => s);
 if (clash) add('preference', 'C1', `有人不吃${clash[0]}，${clash[1].place.name}还去吗`);
 if (proposal && !proposal.applied) add('todo', 'B2', '这份草稿和现在差在哪');
 if (capability.weather !== false && !weatherSeen && days.length) {
  const first = days[0].date, gap = Math.round((Date.parse(first + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
  if (gap >= 0 && gap <= 7) add('weather', 'D1', '看看出行那几天天气');
 }
 /* 未配置的能力一条都不出（R8）：把人带到报错比什么都不给更糟。 */
 if (capability.search) {
  const unknown = stops.find(s => !s.place?.hours && String(s.place?.name || '').length <= 6);
  if (unknown) add('hours', 'D2', `${unknown.place.name}几点开门`);
 }
 if (capability.social && !sourcesCount) add('social', 'D3', '小红书上这条路线怎么走');
 return finish({items, sent, prev});
}
/* 上一轮露过面的先排后面：连着两轮一模一样会显得没在听。
   但只有候选够多时才压下去 —— 状态没变的时候，重新给一遍也比给 0 枚强。 */
function finish({items, sent, prev}) {
 const skip = new Set((sent || []).map(x => (typeof x === 'string' ? x : x?.text)).filter(Boolean));
 const alive = items.filter(x => !skip.has(x.text));
 const fresh = alive.filter(x => !prev.includes(x.id)), out = [], per = {};
 const take = list => {
  for (const x of list) {
   if (out.length >= MAX_ITEMS) return;
   if (out.some(y => y.id === x.id)) continue;
   if ((per[x.group] || 0) >= MAX_PER_GROUP) continue;
   per[x.group] = (per[x.group] || 0) + 1; out.push(x);
  }
 };
 take(fresh);
 if (out.length < 2) take(alive);
 return out.map(({id, text}) => ({id, text}));
}
