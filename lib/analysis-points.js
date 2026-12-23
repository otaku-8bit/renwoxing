/* 分析面板那几条：模型交回来的不是一段话，是「标签 + 一句话」的几行。

   为什么不再要一整段：一段一百四十字，天气、排期、吃饭、走法全挤在里面，
   人得从头读到尾才知道哪一句在管哪件事。同一份内容摊成四条，每条顶着
   一个两三个字的标签，扫一眼就找到自己要问的那件事 —— 排版不是装饰，
   是让人不用通读。

   但标签和行数不能全听模型的：它会多写、会写「以上四条」这种总结、
   会在标签里加冒号、会复述「清单没给就不提」那种对我们说的话。
   所以这里是硬边界 —— 模型给什么都得从这里过一遍。 */

/* 标签最长四个字（「放得下」正好三个）。再多就不是标签，是半句话。 */
const LABEL_MAX = 4;
/* 一条一句话，五十字以内。超了就是两条挤在一起了。 */
const TEXT_MAX = 60;
/* 四条封顶。模型只该给三条（天气、放得下、吃饭）—— 从哪到哪、怎么过去
   由本地那条「行程」说，不从这儿来。留一格的余量，别让「它多写了一条」
   把真正有用的那条挤掉。 */
const POINTS_MAX = 4;

/* 它对模型自己说的话。带这些词的整条不要 —— 人不需要知道有份清单。 */
const PRIVATE = /清单|没给|不提|以上|综上/;

/* 全角冒号、空格、句号都从标签里剔掉：「天气：」和「天气 · 」都只留「天气」。 */
function cleanLabel(value) {
  const label = String(value || '')
    .replace(/\*\*/g, '')
    .replace(/[：:，,。.、·\s]+/g, '')
    .trim();
  return label.slice(0, LABEL_MAX);
}

/* 一条说完就收口：超长的在最近一个句号／逗号处断开，不硬切半个词。 */
function cleanText(value) {
  const text = String(value || '')
    .replace(/\*\*/g, '')
    .replace(/\s*\n+\s*/g, ' ')
    .trim();
  if (text.length <= TEXT_MAX) return text;
  const cut = text.slice(0, TEXT_MAX);
  const stop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('；'), cut.lastIndexOf('，'));
  return stop >= TEXT_MAX / 2 ? cut.slice(0, stop) : `${cut}…`;
}

/* 模型交回来的几条 → 能直接摆给人看的几条。
   同一个标签只留第一条：它会拿「吃饭」写两条，一条说没留时间、一条说别在景区吃。 */
export function cleanAnalysisPoints(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const points = [];
  for (const item of list) {
    const label = cleanLabel(item?.label);
    const text = cleanText(item?.text);
    /* 没有标签的那条先留着：底下给它一个空标签，照样一行一句话，
       比整条丢掉强 —— 内容可能是对的，只是它忘了起名。 */
    if (!text || PRIVATE.test(text)) continue;
    if (label && seen.has(label)) continue;
    if (label) seen.add(label);
    points.push({label, text});
    if (points.length >= POINTS_MAX) break;
  }
  return points;
}

/* 存下来、喂给缓存的那份文本。段落形式只留给「模型没按格式交」的兜底路径，
   和给日志看的人。 */
export const pointsText = points => (Array.isArray(points) ? points : [])
  .map(point => (point.label ? `${point.label}：${point.text}` : point.text))
  .join('\n');
