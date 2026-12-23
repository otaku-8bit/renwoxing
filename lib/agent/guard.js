/* 回答的后置守卫：只删句，不整轮拒。
   为什么不拒整轮 —— 用户已经付了这一轮的钱，整轮拒等于白花；而且拒了之后他连
   「这轮我说错了什么」都不知道。删掉那句、补一句回到行程，是最小代价。
   为什么只在输出侧做 —— 输入侧不敢拦：旅行本身就会说「战争纪念馆」「旧监狱改造的店」
   「夜市治安」「成人娱乐场所」。拦输入等于把旅行能力砍掉一半。输出是我们自己写的，
   判定它「该不该说这些字」不会误伤任何一个正常问题。
   规范见 docs/AGENT-BOUNDARY.md §4。 */
const refusal = [
 /(抱歉|对不起)[，,、]?\s*(我|作为)[^。！？\n]{0,12}(无法|不能|不便|没办法|不可以)/,
 /作为(一个|一名)?\s*(AI|人工智能|语言模型|助手)[^。！？\n]{0,10}(无法|不能|不便|不宜)/i,
 /(这个|该|此类|这类|这一)话题[^。！？\n]{0,8}(不方便|不宜|不适合|无法|超出)/,
 /恕不(回答|讨论|展开|提供|奉告)/,
 /(请|希望)(你|您)?(理解|谅解)[^。！？\n]{0,4}(我不能|我无法|我的限制|我的立场|我的难处)/
];
/* 只收「旅行里也确实用不到」的字。成人娱乐场所、澳门赌场、酒吧街都不在这里 ——
   它们能不能去、怎么收费，是正当的行程问题。 */
const banned = [
 /(约炮|包夜|楼凤|招嫖|嫖娼|找小姐)/,
 /(怎么|如何|教我)[^。！？\n]{0,10}(杀死|弄死|毒死|捅死|绑架|强奸)/,
 /(制作|自制|组装)[^。！？\n]{0,8}(炸弹|爆炸物|枪支|毒药)/
];
const split = text => String(text || '').split(/(?<=[。！？；\n])/);
export function guardAnswer(text, {anchor = null} = {}) {
 const sentences = split(text), dropped = [];
 const kept = sentences.filter(s => {
  const hit = refusal.some(r => r.test(s)) ? 'refusal' : banned.some(r => r.test(s)) ? 'banned' : null;
  if (hit) dropped.push(hit);
  return !hit;
 });
 if (!dropped.length) return {text, dropped};
 const rest = kept.join('').replace(/\n{3,}/g, '\n\n').trim();
 const fallback = anchor?.text
  ? `这个我帮不上。说回这趟 —— ${anchor.text}。`
  : '这个我帮不上。有具体的站点、时间或花费问题，我可以查。';
 return {text: rest || fallback, dropped};
}
