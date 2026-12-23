/* 把走完的一趟，写成一段能发出去的话。

   事实卡在 `story-facts.js`（前后端共用同一份，用户核的就是模型看的）。

   这里要解决的不是「写得好听」，而是「写出去有用」。第一版写出来的是
   「九点到断桥，待了四十分钟」——那不是文案，那是行程表，卡里只有这些，
   模型也只能这么写。现在卡里先算好了公里、最长的一段、一共几个钟头，
   模型要做的是把它们排成一篇陌生人能照着走的攻略。

   但「能算的」和「编的」还是两回事，边界写在 WRITE_PROMPT 里：
   卡里有的数字可以随便比、随便挑重点；卡里没有的外部世界一律不写
   ——「这一带没有补给」「下午很晒」听着像经验，其实是编的，
   发出去被人按着走一趟就露馅。
*/

import {generateText} from 'ai';
import {z} from 'zod';
import {visitedStoryStops,buildFactCard,buildNotes,readInput,listPhotos,listFallbackPhotos} from './story-facts.js';

/* service 那边从 story.js 一处拿齐，不必知道事实卡被拆到了哪个文件。 */
export {visitedStoryStops,buildFactCard,buildNotes,readInput,listPhotos,listFallbackPhotos};

const WRITE_PROMPT = `你在帮一个人把刚走完的一趟，写成他自己愿意发出去的两段话。

你会拿到一张事实卡：这一趟去过的地方、到和走的时刻、每站待了多久、
按他实际走的顺序排下来的距离、一共几个钟头、花了多少、当天是星期几、
他自己给每站记的备注。另外还有他当场写的两句话：一句感受、一个细节。

硬规则（违反任何一条，这段文字就不能用）：
1. 地名原样写，不许改名、不许缩写、不许换顺序。
2. 下面这些可以写，因为它们是从卡里算出来的，不是想出来的：
   · km、最长一段均是到访点之间按坐标估算的直线距离，使用数字时必须写明「直线约」，不可声称实际行走里程；
   · 一共走了几个钟头、第几站开始第几站收尾、当天星期几；
   · spent 是所有已记金额之和，只能写「已记花费」，未填写的费用未知，0 元是有效记录；
   · 哪一站待得最久、哪一站最短；
   · 卡里写了「有几站没有坐标」时，公里数要带上这个前提，别当成全部。
3. 下面这些一律不写，除非他自己的备注或那两句话里写了：
   · 天气、人多不多、好不好吃、好不好排、服务怎么样；
   · 要不要预约、门票多少、几点开门、有没有补给和树荫；
   · 具体动作：逛了、坐了、拍了照、发了呆、躲了一会儿、歇了一下、绕进去看了看；
   · 「很美」「值得」「必去」「此生」这类评价。
   两处之间只写「接着去了 X」，或者写卡里算出来的这段有多远。
   他不是在讲故事，是在报这一趟的行程 —— 凡是卡里说不出来的动作，一个字都不要加。
4. 时间以卡里的为准。可以点出开始和结束两个时刻，也可以说总共几个钟头 ——
   arrive、leave 来自到达和完成的操作时间，留空的时间与停留长度均不可推测。现场记录不能证明卡外地点也去过。
   「总共多久」只能抄卡里的 spanText，不要拿分钟数自己换算（430 分钟不是 4 小时 30 分）。
   不要逐站报「几点到、几点走」——那是行程表。用户自己提过的时间才跟着写。
5. 他那句感受可以直接用。他那句细节如果指的是卡里没有的地方，
   不许说成这一趟里去过的，也不许替它编场景；宁可不用。
6. 他既没给感受也没给细节时，就只写「去了哪几处、这一路多长、钱花在哪」，
   不要拿形容词填字数。
7. 不写「作为一个 AI」「希望对你有帮助」「本次行程」这类句子。

两版不是同一段话的两种语气，是两种东西：

【小红书】给陌生人看的攻略。读者只想知道「我能不能照着走」。
- 标题不超过 18 字，要有一个具体的点：数字、地名、或者一句能省事的提醒。
  不要写成抒情句，也不要写「分享我的周末」这种没有信息量的。
- 正文 200–290 字，写成 3–4 点，每点一行，用 ① ② ③ ④ 开头。从下面这些里
  挑卡里真有的写，没有的整条不写，不要为了凑四点而重复：
  · 顺序：从哪开始、到哪收尾、中间要不要换乘；
  · 这一路多长：总共几公里、最长的一段在哪两处之间；
  · 时间花在哪：哪站待得最久、哪站最短、一共几个钟头；
  · 钱：一共多少、最贵的一笔是哪站；
  · 他的提醒：备注里的原话，这是他踩过的。
- 最后一段说清「适合谁 / 不适合谁」，再抛一个问句让人能接话。
- emoji 最多 2 个，只放句尾。最后一行给 3–5 个话题标签，每个以 # 开头。

【朋友圈】发给熟人看的一段话，60–120 字，一段到底，不加 emoji，不加话题标签，
不用感叹号堆情绪，也不逐站报时间。像顺手说的，不像准备好的。
边界和上面完全一样 —— 只写这趟走了哪几处、这一路多长、钱花在哪、
他自己说的那两句；不要替他加一个动作，也不要替他解释当时的心情。

交出来的时候调用 write_story 这个工具。`;

/* 三个平铺字段，不做嵌套。DeepSeek 对嵌套对象偶尔会把整块塞成一个字符串
   （实测 `xhs` 回来是「标题：…\n\n正文…」一整段），平铺之后就再没撞上。 */
const storySchema = z.object({
  xhsTitle: z.string().describe('小红书标题，不超过 18 字'),
  xhsBody: z.string().describe('小红书正文，分点写，带少量 emoji 和话题标签'),
  moment: z.string().describe('朋友圈那一段，不加 emoji 和话题标签')
});

/* ── 交回来之后的对照 ──
   提示词是「要求」，这里才是「保证」。字数、点数、标签数、emoji 都是数得出来的，
   数出来不对就明说，不假装它合格。 */
const plain = text => String(text || '').replace(/\s/g, '');
const EMOJI = /\p{Extended_Pictographic}/gu;
const tagsOf = text => (String(text || '').match(/(^|\s)#[^\s#]+/g) || []).length;
const tagPlain = text => String(text || '').split('\n').filter(line => !/^\s*#/.test(line)).join('');

export function auditStory(result) {
  const issues = [];
  const title = plain(result?.xhs?.title);
  const bodyText = tagPlain(result?.xhs?.body);
  const body = plain(bodyText);
  const moment = plain(result?.moment);

  if (title.length > 18) issues.push(`小红书标题 ${title.length} 字，超过 18`);
  if (body.length < 190) issues.push(`小红书正文只有 ${body.length} 字，太短了，撑不起一篇攻略`);
  if (body.length > 320) issues.push(`小红书正文 ${body.length} 字，超过 300`);
  const emojis = (result?.xhs?.body || '').match(EMOJI) || [];
  if (emojis.length > 2) issues.push(`小红书正文有 ${emojis.length} 个 emoji，最多 2 个`);
  const tags = tagsOf(result?.xhs?.body);
  if (tags < 3 || tags > 5) issues.push(`小红书话题标签 ${tags} 个，要 3–5 个`);

  /* moment 的上下界卡在规范上（60–120）。超一点点也报 —— 这一版是「一段话」，
     多一句就变成两段了。 */
  if (moment.length < 55) issues.push(`朋友圈只有 ${moment.length} 字，太短`);
  if (moment.length > 120) issues.push(`朋友圈 ${moment.length} 字，超过 120`);
  const momentEmoji = (result?.moment || '').match(EMOJI) || [];
  if (momentEmoji.length) issues.push('朋友圈不该有 emoji');
  if (/#[^\s#]+/.test(result?.moment || '')) issues.push('朋友圈不该带话题标签');
  return issues;
}

function readStory({toolInput, text}) {
  let data = toolInput;
  if (!data) {
    const start = String(text || '').indexOf('{');
    const end = String(text || '').lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { data = JSON.parse(String(text).slice(start, end + 1)); } catch { data = null; }
    }
  }
  const parsed = storySchema.safeParse(data);
  if (!parsed.success) {
    /* 模型偶尔不调工具、直接吐一段话。原文留在服务端日志里，界面上只说「再试一次」——
       把半截 JSON 甩给用户没有用。 */
    console.warn('[story] 模型没按格式交回来', JSON.stringify({toolInput: toolInput ?? null, text: String(text || '').slice(0, 400)}));
    throw new Error('模型没按格式交回来，再生成一次试试');
  }
  const title = parsed.data.xhsTitle.trim(), body = parsed.data.xhsBody.trim(), moment = parsed.data.moment.trim();
  if (!title || !body || !moment) throw new Error('模型交回来的内容不完整，再生成一次试试');
  return {xhs: {title, body}, moment};
}

/* `card`、`notes` 由服务端拼，`feeling`/`detail` 是用户当场打的。
   两者在这里拼成 prompt —— 前端既不碰 prompt，也改不了事实。 */
async function ask({card, notes, feeling, detail}, {model, providerOptions, signal, fix, previous}) {
  const facts = {事实卡: card, 现场记录: notes, 当时的感受: feeling || '（没写）', 一个具体细节: detail || '（没写）'};
  const complaint = fix?.length
    ? `\n\n【上一次交回来的有问题，照着改，正文其余部分不要变】\n${fix.map(line => `- ${line}`).join('\n')}\n上一次交回来的是：\n${JSON.stringify(previous, null, 1)}`
    : '';
  const {text, toolCalls} = await generateText({
    model,
    prompt: `${WRITE_PROMPT}${complaint}\n\n${JSON.stringify(facts, null, 1)}`,
    tools: {
      write_story: {description: '把这一趟交成两版文字', inputSchema: storySchema}
    },
    toolChoice: 'required',
    temperature: 0.8,
    maxOutputTokens: 1600,
    ...(providerOptions ? {providerOptions} : {}),
    ...(signal ? {abortSignal: signal} : {})
  });
  const call = (toolCalls || []).find(item => item.toolName === 'write_story');
  return readStory({toolInput: call?.input, text});
}

/* 超了就先让模型按着那几条改一次；改完还超，就带着 issues 交出去，
   界面上直说「这版哪儿不合规」，不替它遮掩，也不无限重试 ——
   每重试一次都是钱，而用户要的是能发的字，不是完美。

   重写是两版一起回去的，所以有一半可能会把原本合格的那一版改坏。
   按「哪一版的问题变少了」各取各的：小红书归小红书，朋友圈归朋友圈。 */
const ofXhs = issues => issues.filter(line => !line.startsWith('朋友圈'));
const ofMoment = issues => issues.filter(line => line.startsWith('朋友圈'));

export async function writeFromCard(input, options = {}) {
  if (!options.model) throw new Error('还没有配置模型');
  const first = await ask(input, options);
  const issues = auditStory(first);
  if (!issues.length) return {...first, issues: []};
  try {
    const second = await ask(input, {...options, fix: issues, previous: first});
    const now = auditStory(second);
    const merged = {
      xhs: ofXhs(now).length > ofXhs(issues).length ? first.xhs : second.xhs,
      moment: ofMoment(now).length > ofMoment(issues).length ? first.moment : second.moment
    };
    return {...merged, issues: auditStory(merged)};
  } catch (error) {
    console.warn('[story] 按问题重写没成功，交回第一版', error?.message);
    return {...first, issues};
  }
}
