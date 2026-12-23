import {workspaceFromPlan} from '../workspace.js';
import {chinaDate} from './weather.js';
/* 「把话带回这一趟」不能是一句空话。
   模型被引到行程之外时，最容易说的是「我们聊聊旅行吧」—— 用户听完只会觉得被敷衍。
   所以每轮先由程序算好一个落脚点：这一趟此刻最值得说的一件事，带确数。
   模型只需要引用它，不用自己数（它数三个池子会错）。
   算不出来就返回 null，这时候允许模型不说，但不许编。 */
const md = date => { const [, m, d] = date.split('-'); return `${Number(m)}月${Number(d)}日`; };
const dayLabel = (date, today) => {
 if (date === today) return '今天';
 const days = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
 if (days === 1) return '明天';
 if (days === 2) return '后天';
 return md(date);
};
export function buildAnchor({plan, run, today = chinaDate(Date.now())} = {}) {
 if (!plan) return null;
 const stops = plan.stops || [];
 if (run?.status === 'ended') return {kind: 'review', text: '这趟已经走完，能回顾走过哪几站、花了多少'};
 if (run) {
  const idx = Number.isInteger(run.cursor) ? run.cursor : 0, cur = stops[idx];
  return {kind: 'live', text: cur ? `现在这一站是 ${cur.place?.name || '下一站'}，后面还有 ${Math.max(0, stops.length - idx - 1)} 站` : '这趟刚开始，还没到第一站'};
 }
 const ws = workspaceFromPlan(plan), issues = plan.issues || [];
 if (plan.status === 'infeasible' && issues.length) return {kind: 'conflict', text: `排程还有 ${issues.length} 处冲突没解决`};
 if (ws.pool?.length) return {kind: 'pool', text: `待安排里还有 ${ws.pool.length} 个地点没分到哪天`};
 const empty = (ws.days || []).filter(d => !d.items?.length && d.date >= today);
 if (empty.length) return {kind: 'empty', text: `${dayLabel(empty[0].date, today)}还空着`};
 if (stops.length) return {kind: 'ready', text: `${dayLabel(stops[0].date, today)}从 ${stops[0].place?.name || '第一站'} 开始，一共 ${stops.length} 站`};
 return null;
}
