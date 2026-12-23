/* 灵感 · 从一篇网页里读正文
   这一层只做一件事：给一个网址，交回「标题 + 正文」。
   拆点位、核对坐标、做卡片都在别处，这里不碰 —— 换了来源，后面几步不该跟着改。

   能读与不能读（都实测过）：
   - 公众号 mp.weixin.qq.com：正文在 `#js_content` 里，未登录就能拿到，页面 3.5MB 但文字只有一两千字。这条最稳。
   - 普通网站 / 博客：靠 `<article>`、常见正文 class、再不行按段落密度取最厚的一丛。
   - 知乎 403、马蜂窝 202、小红书网页版要登录 —— 这些站就是不让程序读，不硬碰。
     读不到时界面给一条退路：直接把正文粘进来（`platform: 'text'`），一样能拆。

   三条硬约束：
   ① 不读内网。这个服务只绑 127.0.0.1，让人粘一个链接就把本机当跳板去探局域网，不行。
      重定向要自己一跳跃一跳跃地跟，每跳都查一次 —— 否则一个公网域名 302 到 192.168 就绕过去了。
   ② 不猜正文。抽不出够长的中文就报错，不要把导航栏、页脚、推荐位当正文喂给模型。
   ③ 同一篇文章要判成同一篇。分享链接上常挂一堆跟踪参数（utm_*、chksm、scene…），
      去掉它们再算 id，否则同一篇粘两次会存成两份。
*/

import {createHash} from '#runtime';

const MAX_BYTES = 8_000_000;
const MAX_CHARS = 12000;
/* 60 字是这个门槛：低于它的页面基本只剩导航、标题、页脚。
   门槛不能定太高 —— 短一点的公告、只有三五行的活动通知也是能用的攻略，
   真拆不出点位，后面那一步会明说「没找到能去的地方」，比这里拦掉更准确。 */
const MIN_HAN = 60;

/* 一屏可见的字符量。低于这个数就认为「这个页面没把正文给出来」，
   不值得再往下走（后面还要花一次模型调用和十几次高德查询）。 */
export const hanCount = text => (String(text ?? '').match(/[\u4e00-\u9fa5]/g) || []).length;

/* 内网与保留地址。宁可多拒几个，也不要漏一个。
   IPv6 字面量在 URL 里带方括号，先剥掉。 */
export function isPrivateHost(hostname) {
  const host = String(hostname ?? '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === '::1' || host === '::') return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;          // 链路本地 / 云厂商元数据
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // 运营商级 NAT
    return false;
  }
  /* fc00::/7（唯一本地地址）与 fe80::/10（链路本地）。 */
  if (/^f[cd][0-9a-f]{0,2}:/.test(host) || /^fe[89ab][0-9a-f]?:/.test(host)) return true;
  return false;
}

const TRACKING = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'from', 'share_from', 'share_source', 'share_medium', 'share_token', 'share_time',
  'scene', 'subscene', 'ascene', 'clicktime', 'enterid', 'devicetype', 'version',
  'nettype', 'abtest_cookie', 'fontscale', 'passport_enable', 'wx_header', 'sessionid',
  'exportkey', 'key', 'chksm', 'rd', 'isappinstalled', 'sourcetype', 'timestamp', 'spm'
]);

/* 同一篇文章的两种分享链接不该算两篇。
   公众号认 biz+mid+idx：这三个才是「哪一篇」，sn 和 chksm 只是校验与来源标记。 */
export function canonicalUrl(input) {
  let url;
  try { url = new URL(input); } catch { return String(input ?? ''); }
  url.hash = '';
  const params = [...url.searchParams.entries()].filter(([key]) => !TRACKING.has(key.toLowerCase()));
  if (/(^|\.)mp\.weixin\.qq\.com$/i.test(url.hostname)) {
    const keep = params.filter(([key]) => ['__biz', 'mid', 'idx'].includes(key));
    url.search = new URLSearchParams(keep).toString();
  } else {
    params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    url.search = new URLSearchParams(params).toString();
  }
  url.hostname = url.hostname.replace(/^www\./i, '');
  url.protocol = 'https:';
  return url.href;
}

/* 判重用的稳定编号。存卡时 `platform:id:name` 里的 id 就取它 ——
   同一篇的两次分享算出同一个值，换个域名（www 与否）也算同一个。 */
export const sourceId = input => createHash('sha1').update(canonicalUrl(input)).digest('hex').slice(0, 16);

const ENTITIES = {
  nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', mdash: '—', ndash: '–',
  middot: '·', bull: '·', times: '×', divide: '÷', copy: '©', reg: '®', deg: '°', laquo: '«', raquo: '»'
};

export function decodeEntities(text) {
  return String(text ?? '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === '#') {
      const code = /^#[xX]/.test(body) ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/* HTML → 纯文本。块级闭合换成换行，其余标签换成空格：
   换成空串会把「广州<span>塔</span>」粘成「广州塔」（正好对），
   但也会把「2024<span>年</span>」这种没事找事 —— 空格至少不会粘错词。 */
export function htmlToText(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<(script|style|noscript|svg|iframe|template)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|li|h[1-6]|blockquote|tr|figcaption)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\u00a0\u3000]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* 从 openIndex 处的那个标签开始，按同名标签配平，切出整个元素。
   公众号正文里有大量嵌套 <section>（排版用的），不能靠「下一个 </div>」找结尾。 */
export function sliceElement(html, openIndex) {
  const body = String(html ?? '');
  if (openIndex < 0 || openIndex >= body.length) return '';
  const tag = /^<([a-z0-9]+)/i.exec(body.slice(openIndex, openIndex + 32))?.[1]?.toLowerCase();
  if (!tag) return '';
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = openIndex;
  let depth = 0;
  let match;
  while ((match = re.exec(body))) {
    if (match[1]) {
      depth--;
      if (depth === 0) return body.slice(openIndex, match.index + match[0].length);
      if (depth < 0) return '';
    } else {
      // 自闭合（<img/> 之类）不参与配平。
      if (!/\/>$/.test(match[0])) depth++;
    }
  }
  return body.slice(openIndex);
}

const openingOf = (html, index) => sliceElement(html, html.lastIndexOf('<', index));

/* 段落回收：只在看不见结构的时候用（结构认不出来时的退路）。 */
function paragraphs(html) {
  const out = [];
  const re = /<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = re.exec(String(html ?? '')))) {
    const text = htmlToText(match[2]);
    if (text.length >= 12) out.push(text);
  }
  return out;
}

/* 正文候选，按可信度从上到下。第一个「中文够多」的就收下。
   公众号那一条放最前：它的 `#js_content` 是编辑后台直接给的正文容器，最干净。 */
const CONTAINERS = [
  /<div[^>]*\bid=["']js_content["']/i,
  /<article\b[^>]*>/i,
  /<(?:div|section|main)[^>]*\bclass=["'][^"']*\b(?:article[-_]?content|content[-_]?article|post[-_]?content|entry[-_]?content|article[-_]?body|rich_media_content|markdown[-_]?body|story[-_]?body)\b[^"']*["']/i
];

export function pickContent(html) {
  for (const pattern of CONTAINERS) {
    const hit = pattern.exec(String(html ?? ''));
    if (!hit) continue;
    const text = htmlToText(openingOf(html, hit.index));
    if (hanCount(text) >= MIN_HAN) return text;
  }
  const dense = paragraphs(html).join('\n');
  if (hanCount(dense) >= MIN_HAN) return dense;
  return '';
}

const metaContent = (html, key) => {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, 'i');
  const hit = re.exec(String(html ?? ''));
  return decodeEntities(hit ? hit[1] ?? hit[2] ?? '' : '').trim();
};

export function pickTitle(html) {
  const activity = /<h1[^>]*\bid=["']activity-name["'][^>]*>([\s\S]*?)<\/h1>/i.exec(String(html ?? ''));
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(String(html ?? ''));
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  const raw = activity?.[1] || metaContent(html, 'og:title') || h1?.[1] || title?.[1] || '';
  return htmlToText(raw).replace(/\s+/g, ' ').trim().slice(0, 120);
}

export function pickAuthor(html) {
  const name = /<[^>]*\bid=["']js_name["'][^>]*>([\s\S]*?)<\//i.exec(String(html ?? ''));
  const raw = name?.[1] || metaContent(html, 'author') || metaContent(html, 'og:article:author') || '';
  return htmlToText(raw).replace(/\s+/g, ' ').trim().slice(0, 60);
}

function decodeBody(buffer, contentType) {
  const sniff = buffer.subarray(0, 4096).toString('latin1');
  const declared = /charset=["']?([\w-]+)/i.exec(contentType || '')?.[1]
    || /<meta[^>]+charset=["']?([\w-]+)/i.exec(sniff)?.[1]
    || 'utf-8';
  const label = /^(gb2312|gbk|gb18030)$/i.test(declared) ? 'gb18030' : declared.toLowerCase();
  try { return new TextDecoder(label).decode(buffer); } catch { return buffer.toString('utf8'); }
}

async function readBody(response) {
  const reader = response.body?.getReader?.();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      chunks.push(value);
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* 一套「像人从站内点进来」的请求头。第一遍只带最基本的三样；
   430/403/401 时第二遍补上 referer 与禁缓存 —— 不少站见到没有 referer 的请求
   直接回 404 或 403，而人从浏览器复制的那条链接自己明明打得开。
   referer 填这一页自己的地址：从站内点进来，比从空白页跳过去可信。 */
function pageHeaders(url, {referer = false} = {}) {
  const headers = {
    'user-agent': UA,
    'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': 'zh-CN,zh;q=0.9,en;q=0.6'
  };
  if (referer) {
    headers.referer = url;
    headers['cache-control'] = 'no-cache';
    headers.pragma = 'no-cache';
    headers['upgrade-insecure-requests'] = '1';
  }
  return headers;
}

/* 自己跟重定向，每一跳都查一次内网。
   fetch 的 redirect:'follow' 会一口气跳完，跳到哪里我们看不见。 */
async function openPage(url, {fetchImpl, signal, referer = false}) {
  let target = String(url);
  for (let hop = 0; hop < 5; hop++) {
    let parsed;
    try { parsed = new URL(target); } catch { throw new Error('这个网址格式不对'); }
    if (!/^https?:$/.test(parsed.protocol)) throw new Error('只读 http 或 https 的网页');
    if (isPrivateHost(parsed.hostname)) throw new Error('这个地址指向本机或内网，不读');
    const timeout = signal ? AbortSignal.any([signal, AbortSignal.timeout(18000)]) : AbortSignal.timeout(18000);
    let response;
    try {
      response = await fetchImpl(parsed.href, {
        redirect: 'manual',
        headers: pageHeaders(parsed.href, {referer}),
        signal: timeout
      });
    } catch (error) {
      if (signal?.aborted) throw new Error('读取已停止');
      throw new Error(error?.name === 'TimeoutError' ? '这个页面太久没响应，换一篇试试' : '这个页面打不开，可能网络不通');
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel?.().catch(() => {});
      if (!location) throw new Error('这个链接跳转到了空地址，打不开');
      target = new URL(location, parsed.href).href;
      continue;
    }
    return {response, url: parsed.href};
  }
  throw new Error('这个链接跳了太多次，打不开');
}

/* 读一篇网页。成功时返回的形状跟小红书那条 `social.detail` 对齐，
   这样 `parseNote` 下游一行都不用改。 */
export async function readPage(url, {fetchImpl = fetch, signal} = {}) {
  let {response, url: finalUrl} = await openPage(url, {fetchImpl, signal});

  /* 401 / 403 / 404 先别下结论：带上 referer 再敲一次门。
     很多站对「直连」和「站内跳转」回不同的状态 —— 人自己复制的那条链接浏览器里
     清清楚楚，程序去读却吃到 404，多半就是这一层。第二遍能救回一部分。
     救不回来才按第一遍的状态码说原因（第二遍自己的报错不盖掉它）。 */
  if ([401, 403, 404].includes(response.status)) {
    await response.body?.cancel?.().catch(() => {});
    try {
      const again = await openPage(url, {fetchImpl, signal, referer: true});
      response = again.response;
      finalUrl = again.url;
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }

  if (!response.ok) {
    /* 上游的状态码记一笔：用户说「读不出来」时，看日志能分清是哪一种 404 ——
       站点拦了程序，还是这条链接真的指不到东西。 */
    console.warn('[webnote]', response.status, new URL(finalUrl).hostname);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error('这个网站不让程序读（要登录，或者拦了爬虫）');
  }
  /* 404 不等于文章删了：带反爬的站对「不像人的请求」也回 404。
     两件事都写上，别让人跑去核对一条其实还在的链接。 */
  if (response.status === 404) throw new Error('这个链接打开是 404，可能这篇已经删了，也可能这个站不让程序去读');
  if (!response.ok) throw new Error(`这个页面返回 ${response.status}，读不到内容`);

  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) throw new Error('这个页面太大了，不读');
  const type = response.headers.get('content-type') || '';
  if (type && !/html|text\/plain|xml/i.test(type)) throw new Error('这个链接不是网页（是图片、文件或接口），只读文章');

  const html = decodeBody(await readBody(response), type);
  const content = pickContent(html);
  if (hanCount(content) < MIN_HAN) {
    throw new Error('这个页面里没读出正文，可能内容要登录或跑脚本才出得来');
  }
  return {
    platform: 'web',
    id: sourceId(finalUrl),
    url: canonicalUrl(finalUrl),
    title: pickTitle(html),
    author: pickAuthor(html),
    content: content.slice(0, MAX_CHARS),
    host: new URL(finalUrl).hostname.replace(/^www\./, '')
  };
}
