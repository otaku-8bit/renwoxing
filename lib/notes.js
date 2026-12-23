/* 灵感 · 从一篇攻略里抽出点位
   这一层只做四件事：认链接 → 取正文 → 让模型拆 → 拿高德核对。
   它不排日程、不写草稿 —— 排程是「安排行程」里那位的活，这里越界就同质化了。

   后两件事中间隔着用户的一次确认，所以拆成两段（`extractPoints` 和 `groundPoints`）：
   高德按处计费、一天只有 333 次，一篇攻略十二处里可能只想要两处，
   先问「要哪几处、整条还是几处」，再去核对。别先花钱再让用户删。

   正文从哪来，有三种：
   ① 小红书 / 抖音：走 TikHub 的正文接口；
   ② 其它网址（公众号、攻略站、博客）：`lib/webnote.js` 直接读页面抽正文；
   ③ 没有链接、只有文字：当正文用，谁都读不到的时候还有这一条（占位符见 resolveSource）。

   三条硬约束（都是实测踩出来的）：
   ① 模型的 json 模式不可靠。DeepSeek 的 `response_format: json_object` 要求提示词里
      出现 json 字样，而 AI SDK 的 generateObject 走的是 json_schema，直接 400。
      所以这里用 generateText + 自己抠 JSON + schema 校验，校验不过就报错，不猜。
   ② 模型会往点位里混城市名和区名（实测抽出过「海珠」「江南西」「广州市区」）。
      所以名字抽完必须拿高德核一遍：核不上的不进库，宁可少一张卡。
   ③ 模型不许改地名。`name` 原样摘取，`blurb` 原样摘取原文里那句形容；
      原文没有形容就给空串，不许现编 —— 编出来的是书评，不是攻略。

   配图不用原笔记的多宫格图（那是拆散的，对不上点位），用高德 POI 实景图。
   高德没图时才落 on 兜底插画，插画是程序画的 SVG，不是模型画的。
*/

import {generateText} from 'ai';
import {z} from 'zod';
import {cityKey} from './stamps.js';
import {poiPhotoUrls} from './photo-url.js';

/* 公众号那种长文，一万二千字也见过。给 8000 是有意的上限：
   再长模型也拆不完（点位最多 12 处），多给的只是 token。
   小红书正文一般不到一千字，这条上限对它没有影响。 */
const MAX_BODY = 8000;
const MAX_POINTS = 12;

/* 认链接。分两种待遇：
   - 小红书和抖音：有专门的接口，能拿到正文、作者、发布时间，走 TikHub；
   - 其它一切 http(s)：当普通网页读（`lib/webnote.js`），公众号、攻略站、博客都算。

   前两种各有四种写法：/explore/{24hex}、/discovery/item/{24hex}、
   小红书短链、抖音 v.douyin.com 短链。前两种能直接抠出编号，后两种得跟着跳一次。

   用户粘进来的往往不是干净的链接，而是 App 那一整段分享文案
   （「28 xxx发布了一篇小红书笔记… http://xhslink.com/a/xxx，复制本条信息…」），
   所以先从文本里挑出第一个网址，再认。 */

/* 小红书短链的后缀不只有 .com：App 现在还会发 xhslink.cn。
   只写 `.com` 是有代价的 —— `.cn` 那条认不出来，就掉进下面「其余网址一律当网页」，
   抓回来是短链页自己的 404，界面上看着像「小红书读不了」，其实是压根没走 TikHub。
   所以后缀不写死，凡是 xhslink 这个域名都按短链处理。 */
const XHS_SHORT = /^https?:\/\/(?:[\w-]+\.)*xhslink\.[a-z]{2,4}(?:[/?#]|$)/i;
const SHORT_LINK = /^https?:\/\/(?:(?:[\w-]+\.)*xhslink\.[a-z]{2,4}|(?:[\w-]+\.)*v\.douyin\.com)(?:[/?#]|$)/i;

/* 从聊天软件、Markdown 文档里复制出来的链接常带包装：
   `[https://…](https://…)`、`<https://…>`、`（https://…）`、`https://…]。`
   不剥掉的话，`]` 会被当成链接的一部分 —— 短链拿一个畸形地址去展开，
   报「没跟通」，界面上看着像小红书读不了，其实是链接多了个尾巴。 */
const unwrapUrl = value => String(value)
  .split('](')[0]
  .replace(/^[<（(【「[]+/, '')
  .replace(/[>\])】」】]+$/, '');

export function parseNoteUrl(text) {
  const raw = String(text ?? '').trim();
  if (!raw) throw new Error('请先粘贴链接，或者把文章正文粘进来');
  const found = raw.match(/https?:\/\/[^\s，,。！!）)"'」]+/i);
  const url = found ? unwrapUrl(found[0]) : /^[\w.-]+\.[a-z]{2,}\//i.test(raw) ? `https://${raw}` : raw;
  const xhs = /xiaohongshu\.com\/(?:explore|discovery\/item|note)\/([a-f0-9]{24})/i.exec(url);
  /* `shareUrl` 是「原样粘进来的那条」，只给读取层用：网页通道要里面的 `xsec_token`，
     而 `url`（干净链接）要存库、要在界面上显示、要能贴给别人。
     token 是会过期的，绝不能写进库里那条链接 —— 半年后打开就是 404。 */
  if (xhs) return {platform: 'xiaohongshu', id: xhs[1], url: `https://www.xiaohongshu.com/explore/${xhs[1]}`, shareUrl: url, short: false};
  const dy = /douyin\.com\/(?:video|note)\/(\d{15,25})/.exec(url);
  if (dy) return {platform: 'douyin', id: dy[1], url: `https://www.douyin.com/video/${dy[1]}`, short: false};
  if (SHORT_LINK.test(url)) return {platform: '', id: '', url, short: true};
  /* 小红书的其它页面（首页、个人主页、搜索页、商品页）都不能当普通网页去读：
     那些页要登录，抓回来只有一堆脚本，最后报「没读出正文」——
     用户看到这句会以为「不支持小红书」，其实是这条链接本来就不是某一篇笔记。
     所以在这里就说是哪一种，别让它走到「读网页」那一步。 */
  if (/^https?:\/\/(?:www\.)?xiaohongshu\.com\//i.test(url)) {
    if (/\/goods-detail\//i.test(url)) throw new Error('这条链接指向的是商品，不是笔记。点开要读的那一篇再复制链接');
    if (/\/user\/profile\//i.test(url)) throw new Error('这是一位作者的主页，不是某一篇笔记。点开要读的那一篇，再「分享 → 复制链接」');
    throw new Error('这个小红书链接里没有笔记编号。别从首页或搜索页复制，点开那一篇再「分享 → 复制链接」');
  }
  /* 其余网址一律当网页。不在这里判「能不能读」—— 判不出来，只有真去读一次才知道。
     内网地址在 webnote 那边挡（那里要逐跳查，判断只能落在那一层）。 */
  if (/^https?:\/\//i.test(url)) return {platform: 'web', id: '', url, short: false};
  throw new Error('这段文字里没找到链接。要读某一篇，把网址粘进来；或者直接把正文粘进来。');
}

/* 粘进来的可能不是链接，而是整篇正文（从 App 里复制、从 PDF 里拷、别人转给你的）。
   有链接就按链接认；一点链接都没有、但中文够长，就当正文用。
   阈值 60 字：比一条分享文案长，又比一篇真有内容的游记短得多。 */
export function resolveSource(text) {
  const raw = String(text ?? '').trim();
  if (!raw) throw new Error('请先粘贴链接，或者把文章正文粘进来');
  const hasUrl = /https?:\/\//i.test(raw) || /^[\w.-]+\.[a-z]{2,}\//i.test(raw);
  if (!hasUrl) {
    const han = (raw.match(/[\u4e00-\u9fa5]/g) || []).length;
    if (han >= 60) return {platform: 'text', id: '', url: '', short: false, body: raw};
  }
  return parseNoteUrl(raw);
}

/* 短链要跟一次重定向才能拿到真链接。跟不到就报「请展开链接再复制」——
   别拿猜测的编号去查，查错了会存进一个毫不相干的地方。

   实测踩到的一处：失效的短链（笔记删了、链接过期）会 307 到 `www.xiaohongshu.com`
   这个光秃秃的首页。旧写法把首页当「别家网页」交给读取层，最后报
   「这个页面里没读出正文」—— 看着像不支持小红书。所以这里要认得出两种情况：
   落到小红书的**某个页面但不是笔记**，说明这条短链已经指不到东西了，直说；
   落到**别的站**（短链跳到公众号之类），照旧当网页读。

   UA 用完整的一条：`Mozilla/5.0` 这种半截 UA 在小红书的短链服务上容易吃到风控页，
   跟出来是个登录墙，一样拿不到编号。超时也得有 —— 短链站不回话时，
   原来这个 fetch 能一直挂着，界面上就是转圈转到天荒地老。 */
const SHORT_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export async function expandShortUrl(url, {fetchImpl = fetch, signal} = {}) {
  let target = url;
  for (let hop = 0; hop < 5; hop++) {
    let response;
    try {
      const timeout = signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000);
      response = await fetchImpl(target, {method: 'GET', redirect: 'manual', headers: {'user-agent': SHORT_UA}, signal: timeout});
    } catch {
      /* 网络断了、被墙了、目标站不回话 —— 都属于「这条短链跟不到」。
         和「笔记删了」分开说，但都别把原始的 fetch 报错甩给用户看。 */
      throw new Error('这条短链接没跟通，网络可能不太顺。在 App 里重新「分享 → 复制链接」再粘一次，或者把正文粘进来');
    }
    const location = response.headers?.get?.('location');
    if (!location) break;
    target = new URL(location, target).href;
    if (/^https?:\/\/(?:www\.)?xiaohongshu\.com\/goods-detail\//i.test(target)) {
      throw new Error('这条短链接指向的是商品，不是笔记');
    }
    let hit = null;
    try {
      hit = parseNoteUrl(target);
    } catch {
      /* 落到小红书的首页/个人主页 —— 不是笔记，再跟也跟不出来，往下走到统一的那句报错。 */
      if (/^https?:\/\/(?:www\.)?xiaohongshu\.com\//i.test(target)) break;
      /* 落到不是小红书的地址（短链跳去了别家），那就是一篇普通网页。 */
      if (!XHS_SHORT.test(target)) return {platform: 'web', id: '', url: target, short: false};
    }
    /* 短链展开出来的那条是**带 token 的原链接** —— 这正是网页通道要的东西，
       所以整条留成 shareUrl，别让它跟 `url` 一起被洗干净。 */
    if (hit && !hit.short) return {...hit, shareUrl: target};
  }
  throw new Error('短链接没能展开，可能是这篇笔记已经删了或链接过期了。在 App 里点开那一篇，重新「分享 → 复制链接」再粘一次');
}

/* 模型这一侧只认「点位」和「那句话」。
   isRoute 用来决定默认是「拆成多张卡」还是「打包成路线包」，不是让我们自己排路线。 */
const extractSchema = z.object({
  city: z.string().max(20).nullable(),
  isRoute: z.boolean(),
  routeName: z.string().max(40).nullable(),
  tags: z.array(z.string().max(16)).max(6),
  points: z.array(z.object({
    name: z.string().min(1).max(40),
    blurb: z.string().max(60),
    order: z.number().int().min(1).max(MAX_POINTS).nullable()
  })).max(MAX_POINTS)
});

const EXTRACT_PROMPT = `从这篇旅行笔记里抽出可去的具体地点，按 json 输出。

规则：
1. 只抽能落到具体场所的点（公园、寺庙、餐厅、书店、展览、街区、山、湖）。城市名、区名、街道名、地铁站、商场泛称都不算。
2. name 只能是一个地名，原样摘取，不改写、不补全、不翻译。绝对不要把形容、动作、数量、方位带进去：
   原文「穿过恩宁路连绵千米的骑楼街」，地名是「恩宁路」，不是「恩宁路连绵千米的骑楼街」；
   原文「拐进怀德大街，十香园藏在巷子深处」，地名是「十香园」，不是「藏在巷子深处的十香园」。
   原文写「十香园」就写「十香园」，不要写「十香园纪念馆」。
3. blurb 必须是原文里对这个点的一句形容，原样摘取，不超过 40 字。原文没有形容就给空字符串，绝对不许自己写。
4. 原文给了先后顺序（1️⃣2️⃣3️⃣ 或 ➡️ 箭头串）就把 order 填 1、2、3；没给就全部填 null。
5. tags 从原文的 #话题 里取，最多 5 个，去掉「#」。
6. isRoute 只在原文明确给出了一条有先后的走法时为 true —— 典型是「路线：A→B→C」这种带箭头的连续串，
   或者「第一站…第二站…第三站…」这种编号走法。routeName 填原文给这条路线的叫法，没有就 null。
   反过来有两种情况必须填 false：
   · 原文是好几条并列的路线（比如「广州 10 条 Citywalk」，每条各自带箭头）—— 那是十篇里摘的十套走法，
     合成一条就是错的，这种情况 isRoute 填 false，order 也全部填 null；
   · 原文只是罗列「必去清单」「打卡点合集」，彼此之间没有先后关系。

输出格式：{"city":"广州或null","isRoute":true,"routeName":"海珠一日citywalk路线或null","tags":["广州citywalk"],"points":[{"name":"纯阳观","blurb":"在海珠繁华闹市的烟火之中，藏着一方不被打扰的中式净土。","order":2}]}`;

/* 从模型的自由文本里抠出 JSON。它常带 ```json 围栏或前面说一句话。
   抠不出来就抛错 —— 宁可让用户重点一次，也不要把半截结果写进库。 */
export function readJson(text) {
  const body = String(text ?? '');
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(body);
  const candidate = fenced ? fenced[1] : body;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  // 连个 `{` 都没有，说明模型压根没在给结构；有 `{` 没 `}` 是截断了。
  if (start < 0) throw new Error('没能从这篇笔记里读出地点，换一篇或稍后再试');
  if (end <= start) throw new Error('没能读懂这篇笔记的结构，换一篇或稍后再试');
  let parsed;
  try {
    parsed = JSON.parse(candidate.slice(start, end + 1));
  } catch {
    throw new Error('没能读懂这篇笔记的结构，换一篇或稍后再试');
  }
  return checkExtraction(parsed);
}

/* 模型会把「没有」写成字符串 `"null"`，而不是 JSON 的 null。
   实测踩到过一次：routeName 填了 "null"，界面上就出现「这条叫「null」」，
   整条存下来之后路线包的名字也叫 null。zod 认它是合法字符串，拦不住，
   所以出模型之后统一洗一遍。顺带把空串和「无」这类也当没有。 */
const JUNK = /^(?:null|undefined|none|nil|n\/a|-|无|暂无|没有)$/i;
const textOrNull = value => {
  const text = String(value ?? '').trim();
  return !text || JUNK.test(text) ? null : text;
};

export function checkExtraction(parsed) {
  const result = extractSchema.safeParse(parsed);
  if (!result.success) throw new Error('这篇笔记抽出来的内容不对，换一篇或稍后再试');
  const data = result.data;
  return {
    ...data,
    city: textOrNull(data.city),
    routeName: textOrNull(data.routeName),
    tags: (data.tags || []).map(textOrNull).filter(Boolean),
    /* 名字洗成空的点直接扔掉 —— 一个叫 "null" 的点查出来也是别的地方。 */
    points: data.points
      .map(point => ({...point, name: textOrNull(point.name) || '', blurb: textOrNull(point.blurb) || ''}))
      .filter(point => point.name)
  };
}

/* 为什么非要用工具：线上配的是 deepseek-flash，它会把两千来个 token 先花在思考上，
   然后无视「按这个格式输出」，只回一句 {"locations":[...]}，甚至把 key 写成中文
   （实测 outputTokens 315 里有 279 是 reasoningTokens）。工具参数走 json schema，
   绕不过去 —— 但前提是把思考关掉，flash 的思考模式不接受 tool_choice:required。
   所以 providerOptions 必须由调用方传进来（关思考那一段在 agent/model.js 里）。
   不用 generateObject 是因为它走 response_format: json_schema，DeepSeek 直接 400。 */
export function readExtraction({toolInput, text}) {
  if (toolInput && typeof toolInput === 'object') {
    const result = extractSchema.safeParse(toolInput);
    if (result.success) return result.data;
  }
  return readJson(text);
}

export async function extractPoints({title = '', content = ''}, {model, signal, providerOptions} = {}) {
  if (!model) throw new Error('还没有配置模型');
  const body = `${title ? `标题：${title}\n` : ''}正文：\n${String(content ?? '').slice(0, MAX_BODY)}`;
  const {text, toolCalls} = await generateText({
    model,
    prompt: `${EXTRACT_PROMPT}\n\n${body}`,
    tools: {
      keep_points: {
        description: '把这篇笔记里能去的地点交出来',
        inputSchema: extractSchema
      }
    },
    toolChoice: 'required',
    maxOutputTokens: 2000,
    ...(providerOptions ? {providerOptions} : {}),
    ...(signal ? {abortSignal: signal} : {})
  });
  const call = (toolCalls || []).find(item => item.toolName === 'keep_points');
  return readExtraction({toolInput: call?.input, text});
}

/* 高德核对。命中就把 id、坐标、地址、区、首图都补上；没命中就留空 ——
   留空的卡在界面上说「没在高德找到」，仍然可以存，只是投递时得先选点。
   绝不拿笔记里的地名去猜坐标。

   一串点连着查会撞高德的每秒请求上限（CUQPS_HAS_EXCEEDED_THE_LIMIT），
   而被吞掉的错误和「真没这个地方」在界面上长得一模一样 —— 实测一篇 12 个点的文章，
   花城广场、沙湾古镇明明查得到，却有三次静默失败。所以这里分两手：
   先重试一次；两次都失败就记下 `geoError`，让界面说「这次没查成」而不是「没找到」。 */
export async function groundPoints(points, {provider, city} = {}) {
  const out = [];
  for (const point of points) {
    const clean = {name: point.name, blurb: point.blurb || '', order: point.order ?? null, placeId: '', city: city || '', district: '', address: '', location: '', category: '', typecode: '', photo: '', photoUrls: [], hours: null, geoError: ''};
    if (provider?.mode === 'sample') clean.geoError = '尚未连接高德';
    else if (provider) {
      let hits = null;
      for (let attempt = 0; attempt < 2 && hits === null; attempt++) {
        try {
          hits = await provider.search(point.name, 'origin', city || '', 3);
        } catch (error) {
          /* 配额和单次上限都是确定性的：重试只会再撞一次，还多记一笔账。 */
          if (error?.safeMap || error?.status === 429) { clean.geoError = error.message; break; }
          if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 520));
          else clean.geoError = error?.message || '查询失败';
        }
      }
      if (hits) {
        /* 先认名字完全相同的，没有才退到第一条。
           「十香园」高德叫「十香园纪念馆」—— 名称不同但确实是同一处，允许退一条；
           但如果第一条差得离谱（名字连前两个字都不沾），就当没找到。
           注意 `?:` 的优先级比 `||` 低：这里必须把括号写全，
           否则 `exact || cond ? loose : null` 会被解析成 `(exact || cond) ? loose : null`，
           有精确命中时反而返回第一条 —— 看着对，是因为精确命中恰好总在第一条。 */
        hits = hits.filter(item => item && item.source !== 'sample' && sameCity(item.city, city));
        const exact = hits.find(item => item.name === point.name);
        const loose = hits[0];
        const near = Boolean(loose) && (loose.name.startsWith(point.name.slice(0, 2)) || point.name.startsWith(loose.name.slice(0, 2)));
        /* 「镇海楼」在高德里叫「广州博物馆(镇海楼展区)」—— 名字被括在后面，
           前两个字完全不沾，按 near 判会当成没找到。所以再给一条包含关系，
           但只在名字够长（三个字以上）时才用，免得「沙面」这种两字名到处误命中。 */
        const inside = Boolean(loose) && point.name.length >= 3 && loose.name.includes(point.name);
        const pick = exact || (near || inside ? loose : null);
        if (pick) {
          clean.placeId = pick.id || '';
          clean.city = pick.city || clean.city;
          clean.district = pick.district || '';
          clean.address = pick.address || '';
          clean.location = Array.isArray(pick.location) ? pick.location.join(',') : '';
          clean.category = pick.category || '';
          /* 高德的分类码比 category（英文那套）有用得多，带着走。 */
          clean.typecode = pick.typecode || '';
          clean.hours = pick.hours || null;
          /* 图片来源见 lib/photo-url.js：高德老二图床只给 http，不能丢掉，要升到 https。 */
          // 名称相似的店铺、出入口可能就在附近，但不能拿它们的照片替代原地点。
          clean.photoUrls = clean.placeId && exact ? poiPhotoUrls({photos: pick.photos}) : [];
          clean.photo = clean.photoUrls[0] || '';
        }
      }
    }
    out.push(clean);
  }
  return out;
}

export const ART_KINDS = ['park', 'temple', 'garden', 'museum', 'book', 'coffee', 'food', 'street', 'mountain', 'water', 'school', 'other'];

/* 高德的 POI 分类码 → 卡片类别。长的写前面：先撞 110205（寺庙道观），
   再落 1102（风景名胜整体）。码查得到就以码为准，名字一个字都不看。 */
const CODE_RULES = [
  ['110205', 'temple'],
  ['110101', 'park'], ['110102', 'park'], ['110103', 'park'], ['110104', 'park'],
  ['140100', 'museum'], ['140300', 'museum'], ['140400', 'museum'],
  ['140500', 'book'],
  ['141201', 'school'], ['141202', 'school'],
  ['050500', 'coffee'], ['0505', 'coffee'],
  /* 1101 整段是公园广场；11 开头其它（风景名胜、国家级景点、世界遗产）
     高德只给到大类 —— 湖、潭、寺、塔都同一个码，再往下猜就是编，归 other。 */
  ['1101', 'park'],
  ['11', 'other'],
  ['1903', 'street'],
  ['05', 'food']
];

/* 兜底插画的类别。**先看高德的分类码**，码里没有的才按名字里的字猜。
   名字规则是后补的、带误伤：「花港观鱼」就曾因为名字里的「观」被当成道观，
   画了个屋顶，而它其实是西湖边一片柳树和金鱼。
   这仍然只为「无图也有一张不同颜色的卡」，不是为了让插画看起来像那个地方 ——
   画得像反而更假，只求不空、不重复。 */
export function artKind(name, category, typecode = '') {
  const code = String(typecode ?? '').replace(/\D/g, '');
  if (code) {
    const hit = CODE_RULES.find(([prefix]) => code.startsWith(prefix));
    if (hit) return hit[1];
  }
  const text = `${name ?? ''}${category ?? ''}`;
  const rules = [
    ['park', /公园|绿地|植物园|湿地|草坪/],
    /* 「宫」是后补的：三元宫、三元宫里那座清代道观，原先被判成 other（通用插画）。
       「观」只当它是个结尾（纯阳观、白云观）：后面还跟着「鱼／景／潮」的是看东西，
       不是道观 —— 花港观鱼就是这么被画成屋顶的。 */
    ['temple', /寺|庙|祠|庵|宫|教堂|礼拜|观(?!鱼|景|潮|鸟|星|月)/],
    /* 书店和咖啡馆必须排在「馆」前面：否则「某某咖啡馆」「图书馆」都会被
       那条笼统的 `馆` 抢走，一页咖啡店全画成博物馆。 */
    ['book', /书店|书房|图书馆|书局/],
    ['coffee', /咖啡|coffee|茶室|茶馆/i],
    /* 学校要在「山」前面：中山大学、暨南大学都带「山」字，不然会被画成一座山。
       国子监是古代最高学府，别归进庙里。 */
    ['school', /大学|学院|学校|校区|书院|国子监/],
    /* 吃的那一类必须排在「馆」前面，否则「面馆」「小馆」全成博物馆。
       所以这里的词要具体：单写一个「面」会把「沙面岛」判成饭馆，单写「菜」会吃掉「菜市场」。 */
    ['food', /餐厅|餐馆|饭店|菜馆|酒楼|小馆|食堂|面馆|面店|拉面|米粉|肠粉|早茶|茶餐厅|火锅|烧烤|小吃|糖水|烧腊|甜品/],
    /* 具体场馆排在「园」「楼」前面：「逵园艺术馆」原先因为「园」被画成花园。 */
    ['museum', /博物馆|美术馆|艺术馆|展览馆|纪念馆|科技馆|博物|美术|展览|纪念/],
    ['garden', /园林|庭院|花园|庄园|故居|园/],
    /* 楼阁塔桥这一类人造建筑归街区：镇海楼原先因为「海」被画成一片水。
       古镇、老街、洋房也算这一类 —— 它们是一整片能走进去的地方。 */
    ['street', /街|路|巷|里|坊|市集|老城|古镇|广场|洋房|洋楼|公馆|会馆|楼|阁|塔|桥|门/],
    ['mountain', /山|岭|峰|岩/],
    /* 「涌」「溪」「岛」「洲」都是水边：荔枝湾涌、沙面岛原先没被判进水里。 */
    ['water', /江|河|湖|海|湾|堤|瀑|涌|溪|岛|洲/]
  ];
  return rules.find(([, pattern]) => pattern.test(text))?.[0] || 'other';
}

/* 拆解结果 → 待存卡片。这里只整理形状，不写库。
   来源信息（笔记标题、链接、平台、标签）每张卡都带一份：卡片可能被单独投递出去，
   离开这一页之后，它得还知道自己是从哪篇笔记里看来的。
   grounded 是高德核过的同一批点（顺序对齐），有就用它的坐标与图，没有就留空。 */
export function buildCards(extracted, source, grounded = []) {
  /* 模型给的是「广州」，高德给的是「广州市」—— 同一张页面上两种写法并排出现很扎眼。
     统一去掉末尾那个「市」：界面上的城市名从来不写这个字。 */
  const cityName = value => String(value || '').trim().replace(/市$/, '');
  const city = cityName(extracted.city);
  const tags = (extracted.tags || []).map(tag => String(tag).trim().replace(/^#/, '')).filter(Boolean).slice(0, 6);
  return extracted.points.map((point, index) => {
    const candidate = grounded[index];
    const geo = candidate?.name === point.name && sameCity(candidate.city, city) ? candidate : {};
    const photoUrls = geo.placeId ? poiPhotoUrls(geo) : [];
    return {
      name: point.name,
      blurb: point.blurb || '',
      city: cityName(geo.city || city),
      district: geo.district || '',
      address: geo.address || '',
      location: geo.location || '',
      category: geo.category || '',
      placeId: geo.placeId || '',
      photo: photoUrls[0] || '',
      photoUrls,
      hours: geo.hours || null,
      /* 高德那一次没查成（限流、超时），跟「查了但没有这一处」要分开说：
         前者是临时的，重新解析一次可能就有了。 */
      geoError: geo.geoError || '',
      art: artKind(point.name, geo.category || '', geo.typecode),
      order: point.order ?? index + 1,
      tags,
      note: {
        platform: source.platform || '',
        id: source.id || '',
        title: String(source.title || '').trim().slice(0, 120),
        url: source.url || '',
        author: String(source.author || '').trim().slice(0, 60)
      }
    };
  });
}

/* 核对结果回填到卡片上。
   为什么要有这一步、而不是像早先那样在拆完点当场核：
   高德是按处计费的，一天只有 333 次。一篇攻略拆出十二处，用户可能只想留两处 ——
   先让他在「哪几处、整条还是几处」上点头，再花钱去核。所以拆点和核对被拆成了两次请求，
   中间隔着用户在弹层里勾选的那一下。
   回填时要重算 `art`：拆点那一刻还不知道高德分类，只能按名字判，
   核完拿到 category 再判一次更准（「逵园艺术馆」这种名字里带园、分类是艺术馆的）。 */
export function applyGrounding(cards, grounded = []) {
  return cards.map((card, index) => {
    const candidate = grounded[index];
    const geo = candidate?.name === card.name && sameCity(candidate.city, card.city) ? candidate : {};
    const photoUrls = geo.placeId ? poiPhotoUrls(geo) : [];
    return {
      ...card,
      city: String(geo.city || card.city || '').trim().replace(/市$/, ''),
      district: geo.district || '',
      address: geo.address || '',
      location: geo.location || '',
      category: geo.category || '',
      placeId: geo.placeId || '',
      photo: photoUrls[0] || '',
      photoUrls,
      hours: geo.hours || null,
      geoError: geo.geoError || '',
      art: artKind(card.name, geo.category || '', geo.typecode)
    };
  });
}

/* 城市写法归一，跟 wishes 一致：同城不同写法不该被当成两座城。 */
export const sameCity = (a, b) => !a || !b || cityKey(a) === cityKey(b);
