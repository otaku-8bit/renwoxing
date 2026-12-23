import {uiIcon,uiName,sendShortcut,bindQuickEntry} from './navigation.js';
/* 模型爱用 ** 强调。原样印出来是四个星号，看着像没渲染的代码。
   只认这一种最轻的写法，其余 markdown 一律按纯文本显示 —— 宁可少一层排版，
   也不要为一个气泡引一个 markdown 解析器。
   抽成函数是因为「正在想…」那条是直接改文本的，以前绕过了这里，
   第一句回复里的星号就原样露出来了。 */
function chatHtml(text) {
  return esc(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

/* 灵感 · 素材库（前端）
   这一页从上到下是三件事：贴一条 → 一张一张过 → 想去的沉到下面。
   ① 上面那个框：读链接或正文，拆出地点。拆点不碰高德，确认要哪几处之后才核坐标
     （高德按处计费、一天 333 次，一篇十二处里可能只要两处；先问再花钱）。
  ② 中间是卡组：攒下来的地方一张一张摊在眼前，像交友卡片那样左右翻 ——
     往右是「感兴趣」，往左是「不感兴趣」，底下两枚按钮做同一件事。
     卡组顺序洗过牌，所以它同时是「不知道去哪就随手抽一张」：一张一张过来，留下几张。
  ③ 感兴趣的会存进下面「想去的地方」，原文那句形容跟着变成「为什么想去」。
     这一页的两种东西就这样接上，不用再让人抄一遍名字。
  不感兴趣不删库：手一滑就把收藏删掉，代价太大。只在这一轮不再出现。
  「摊开」是另一套读法 —— 一屏看全部，带它去排行程、回原文、删掉都在那儿。

   卡片优先显示同一高德地点的实景。没有可用图片时，保留地点和邮戳。
   绝不去抓原笔记的多宫格图：那是拆散的，p3 到底对应哪一处只有作者知道。
*/

import {collectWish, mountInspiration, setWishShelf, syncWishPicks, applyWishes} from '/wishes.js';
import {ensureShelf, changeShelf, shelfChanges} from '/inspiration-shelf.js';
import {poiPhotoUrls,isAmapPhoto} from '/photo-url.js';
import {tripDates, tripDate} from '/trip.js';
import {deckStop as deckStopRule} from '/deck-quota.js';
import {splitAcross, DAY_ROOM} from '/day-split.js';
/* 这一轮放进去要花多久、跑多远、还差什么 —— 三个数在本地算，不调地图也不开对话。
   这一屏没有行程，助手打不开；而「挑哪天」要的判断，一小时、一公里就够了。 */
import {dayBudget, orderHint, PLAN_KIND, PLAN_MINUTES} from '/day-budget.js';
/* 相邻两处怎么去：按距离分档（走过去／骑车／打车），不看「推荐哪种交通」。
   走向和「哪几段要打车」最后拼成一句（travelBrief），跟模型给的那几条排在一起。 */
import {SCENIC_ARTS, travelBrief, kmText} from '/travel-mode.js';
/* 卡面标签的五个大类 + 「全部」。词表和 arts 与后端共用一份
   （lib/category.js），不然界面上写着「古建」、服务端筛的是别的东西。 */
import {categoryMenu, categoryOf, categoryForArt} from '/category.js';
import {loadInterests, preferThemesFrom} from '/interests.js';
/* 日期就是日历那一套 —— 建行程的「时间」格已经在用，带「灵活出行」。
   这一页没有别的理由再写一遍两个原生日期框：那个弹出的系统日历比这张纸大一圈，
   而且不连续的几天它根本不支持。 */
import {createDateCalendar} from '/date-calendar.js';

/* city 是**卡组正在看的**那座城（'' = 全部）。它同时管两处：
   卡组只抽这座城的，摊开也只摊这座城的 —— 两屏看到的是同一批东西，
   否则切一次视图就换一批牌，人会以为东西丢了。
   home 是「我人在这座城」，只用来决定默认看哪座、以及名单里谁排第一。
   cityPicked 一旦为真就不再被 home 覆盖 —— 手选过就听手的。 */
const state = {wall: [], packs: [], view: 'deck', city: '', home: '', cityPicked: false, parsed: null, picked: new Set(), cands: [], candQuery: '', fitTimer: 0, liked: [], plans: null, source: 'local', planBatch: null, planTitle: ''};
/* 线上那一屏：高德按「城 + 一个类型词」找的经典去处。
   不并进 state 里 —— 它有自己的城市（跟本地筛的那座可以不在一处）、
   自己的加载/出错状态、自己的「换一批」游标。混在一起等于给 state 加半套状态机。
   page/skip/move 是「换一批」那套游标：同一个词往后翻页，翻完了换下一个词。
   move 由服务端算好（它知道一个词有几页、哪几个词这轮已经看过），
   前端只管原样传回去 —— 自己重算一遍就等于两处各记一份，迟早对不上。 */
/* seen 是这一轮（这一座城）已经给出去过的点，跨词跨页都算。
   没有它，「换一批」换的只是类型词：名胜古迹里有灵隐寺，换到寺庙还是灵隐寺 ——
   人会觉得「怎么老是这几处」，「换一批」按十下也就那点东西。
   有了它，换多少批都不重样，直到这座城真挖干（那时进 drained 那一屏）。

   **这两个游标要落盘（localStorage）**：它们原来只活在内存里，一刷新、
   一从别的页面切回来，served 归零、seen 清空 —— 于是又从「名胜古迹 第 1 页」
   重新开始，看到的就是刚才那几张。翻到第 4 批的人关掉浏览器再进来，
   不该被告知「这是这一轮的第一批」。按城存一份，换城各记各的。 */
const ONLINE_STORE = 'date-agent.online-batch';
const readOnlineStore = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(ONLINE_STORE) || 'null');
    if (!saved || typeof saved !== 'object') return null;
    return {
      city: String(saved.city || ''),
      served: Math.max(Math.floor(Number(saved.served)) || 0, 0),
      pages: saved.pages && typeof saved.pages === 'object' ? saved.pages : {},
      move: saved.move && typeof saved.move === 'object' ? saved.move : null,
      /* 用户在下拉里选了哪个大类（'' = 全部）。刷新之后要还是那个类，
         不然刚切完一刷新又回到「全部」。 */
      category: String(saved.category || ''),
      /* 最近两批各自用过哪几个类型词。只避上一批时，隔一批又会撞回来
         （实测「古镇 + 名胜古迹」在八批里出现三次），看着还是「没换」。 */
      recent: Array.isArray(saved.recent)
        ? saved.recent.map(batch => (Array.isArray(batch) ? batch.map(String) : [])).slice(0, 2)
        : [],
      seen: Array.isArray(saved.seen) ? saved.seen.map(String) : []
    };
  } catch { return null; }
};
const onlineSaved = readOnlineStore();
const online = {
  city: onlineSaved?.city || '', theme: '', items: [], next: '',
  page: 1,
  served: onlineSaved?.served || 0,
  pages: onlineSaved?.pages || {},
  move: onlineSaved?.move || null,
  category: onlineSaved?.category || '',
  /* themes 是这一批是哪几个类型词（服务端给）。现在一批只出一个词，
     所以标签就是那个词本身；留着数组是因为续流时标题还得认「这一批」。 */
  themes: [],
  recent: onlineSaved?.recent || [],
  status: 'idle', error: '', fetchedAt: '', skipped: 0, dup: 0, offcity: false,
  /* 正在续下一批（划到底了，后端还在挑）。这段时间卡片区写「接着找」，
     不写「过　完　了」—— 那一屏是「这组没了」，而这里只是「还没到」。 */
  more: false,
  seen: new Set(onlineSaved?.seen || [])
};
/* 写回时把 seen 截到 400 条：一座城挖干也就一百多处，够用；
   不截的话一天翻十批、翻上几个月，这个键会一直长。 */
function saveOnlineStore() {
  try {
    localStorage.setItem(ONLINE_STORE, JSON.stringify({
      city: online.city,
      served: online.served,
      pages: online.pages,
      move: online.move,
      category: online.category || '',
      recent: (online.recent || []).slice(0, 2),
      seen: [...online.seen].slice(-400)
    }));
  } catch { /* 存不下就当没存：游标回到内存模式，不该因为这个把这一屏废掉 */ }
}
/* 一批里每一张都看过了，就静默再要下一批。连追两批还空，说明池子见底了 ——
   不设这个上限，池子挖干之后点「换一批」会一次一次地空转，每次都花一次检索。 */
const ONLINE_HOPS = 2;
/* 卡组只活在这一屏里：洗好的顺序、过了几张。
   不落库 —— 换台电脑还想接着上次那一张，是另一件事。
   留下的那几张记在 state.liked 里，攒成一批再一次性放进某一天。
   kept 是「这一批留了几张」，跟 liked（这一轮跨批累计）分开：
   停在半路问「够不够」时要说的是这一批，而「挑一天 · N」要的是这一轮。
   stop 是停下来的理由（'enough' / 'flat'），空字符串就是在正常划；
   asked 记住这一批已经问过一次，点了「接着看」就别再拦。
   本地、线上各一本：两池子牌各过各的，切回去还在原来那张上 ——
   共用一本的话，去线上看一眼再回来，本地又从第一张重新划一遍。 */
const makeDeck = () => ({queue: [], total: 0, done: 0, flying: false, receipt: null, kept: 0, stop: '', asked: false, hinted: false, seen: new Set()});
const deckLocal = makeDeck();
const deckOnline = makeDeck();
let deck = deckLocal;
/* 留下的那几张要能跨批找回来：新批一到 online.items 就整批换掉，
   上一批的卡再按 id 去 online.items 里找就是 undefined。 */
const likedCache = new Map();

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

/* 地址里能用的分类，跟 lib/notes.js 的 ART_KINDS 对齐。多出来的一律当 other。 */
const ART_LABEL = {
  park:'公园', temple:'古建', garden:'园林', museum:'展览', book:'书店', coffee:'咖啡',
  food:'美食', street:'街巷', mountain:'山野', water:'水边', show:'演出', school:'学府'
};

// 图源只取这个 POI 已有的照片。逐张试，失败不补查地点详情，也不把别处的实景当作封面。
function photoHtml(card, variant = 'review') {
  const urls = card.placeId ? poiPhotoUrls(card).filter(isAmapPhoto) : [];
  const image = urls.length ? `<img class="insp-photo" src="${esc(urls[0])}" data-insp-photos="${esc(JSON.stringify(urls.slice(1)))}" alt="${esc(card.name)}实景" loading="${variant==='deck'?'eager':'lazy'}" draggable="false" referrerpolicy="no-referrer"><span class="insp-photo-credit">图源 高德地图</span>` : '';
  const city = Array.from(cityKey(card.city) || kindText(card) || '灵感').slice(0,4).join('');
  const stamp = `<span class="insp-postmark" aria-hidden="true"><svg viewBox="0 0 84 28" fill="none" stroke="currentColor"><path d="M0 6q10-7 21 0t21 0t21 0t21 0M0 14q10-7 21 0t21 0t21 0t21 0M0 22q10-7 21 0t21 0t21 0t21 0"/></svg><span>${uiIcon('activity')}${esc(city)}</span></span>`;
  return image + stamp;
}
document.addEventListener('error', event => {
  const image = event.target;
  if (!image.matches?.('img[data-insp-photos]') || !image.isConnected) return;
  const remaining = JSON.parse(image.dataset.inspPhotos);
  const next = remaining.shift();
  if (next) {
    image.dataset.inspPhotos = JSON.stringify(remaining);
    image.src = next;
    return;
  }
  const frame = image.parentElement;
  frame.querySelector('.insp-photo-credit')?.remove();
  image.remove();
  if (frame.closest('#insp-deck')) requestAnimationFrame(fitDeck);
}, true);
document.addEventListener('load', event => {
  if (event.target.matches?.('img[data-insp-photos]')) event.target.classList.add('is-ready');
}, true);

const whereText = card => [card.city, card.district].filter(Boolean).join(' · ');
/* 类别是有用的一行：「广州 · 海珠区」答的是在哪，「园林」答的是这是什么。
   这个分类原本只用来在没有实景图时挑插画，界面上从没露过面 —— 白算的。 */
/* 线上那一批也走同一套字 —— 高德的分类树在景区这一片只有「风景名胜」一种答案，
   用了会让一屏十几张写着同一行字。kindLabel 留着给以后有更细分类的卡用。 */
/* 卡面这一行写**大类**（展览 / 古建 / 自然 / 街巷 / 美食），不再写
   「公园 / 山野 / 水边」那套细类 —— 同一件事的三种样子，记七个词没意义。
   兜底的（书店、学府）还是写自己：它们不属于任何一类，装大类里会是撒谎。

   **判不出来就不写，尤其不写「地方」。** 「地方」不是一个类别，是「没判断出来」的
   兜底词：印在卡上等于告诉用户「这地方属于『地方』」，而这套五大类里根本没有它。
   空着就好 —— 下面还有「杭州 · 萧山区」说明这是哪儿。 */
const kindText = card => {
  const cat = categoryForArt(card.art);
  if (cat) return cat.label;
  if (!card.art || card.art === 'other') return '';
  return card.kindLabel || ART_LABEL[card.art] || '';
};

/* 卡面那一行：线上是可点的 —— 点开挑一个大类，整屏就刷成那一类。
   本地那一屏不接这个：那些卡是自己攒的，按类别筛一遍只剩几张，不如直接翻。 */
function kindHtml(card) {
  const text = kindText(card);
  if (!text) return '';
  const label = esc(text);
  if (state.source !== 'online') return `<p class="insp-kind">${uiIcon('activity')}${label}</p>`;
  return `<button type="button" class="insp-kind is-pick" data-insp-cat-pick aria-haspopup="dialog"><span>${label}</span>${uiIcon('down')}</button>`;
}

/* 网格墙上的一张卡（「摊开」那一边）。三个动作平时收起来，鼠标落上去才出现 ——
   攒着看的时候不该被按钮吵到，要动手时它就在，不用为此切到另一个视图。
   卡组那张另有一套（`deckCardHtml`），动作不同，别混用。 */
function cardHtml(card) {
  const key = esc(card.id || card.name);
  return `<article class="insp-card" data-insp-card="${key}">
    <div class="insp-figure">${photoHtml(card,'grid')}</div>
    <div class="insp-body">
      ${kindHtml(card)}
      <h3 class="insp-name">${esc(card.name)}</h3>
      ${whereText(card) ? `<p class="insp-where">${esc(whereText(card))}</p>` : ''}
      ${card.blurb ? `<p class="insp-blurb">${esc(card.blurb)}</p>` : ''}
      ${card.tags?.length ? `<p class="insp-tags">${card.tags.slice(0, 3).map(tag => `<span>${esc(tag)}</span>`).join('')}</p>` : ''}
      <p class="insp-actions">
        <button type="button" data-insp-send="${key}">带它去排行程</button>
        ${card.note?.url ? `<a href="${esc(card.note.url)}" target="_blank" rel="noreferrer noopener">${card.note.platform === 'web' ? '原文' : '原笔记'}</a>` : ''}
        <button type="button" data-insp-drop-card="${key}">删掉</button>
      </p>
    </div>
  </article>`;
}

function packHtml(pack) {
  /* 整条存下来的路线，包里也要留一个回到出处的口子 ——
     五处地名排成一列时，最容易想不起这是从哪篇抄来的。
     存的如果是直接粘的正文，没有链接，这一项就不出现。 */
  const source = pack.noteUrl ? `<a href="${esc(pack.noteUrl)}" target="_blank" rel="noreferrer noopener">原文</a>` : '';
  /* 整条包不进卡组那一轮（那边问的是一处一处），所以这里只有「去排行程」一条路：
     把人连同这几处一起送到「安排一次出发」，顺序由那边保着。 */
  return `<section class="insp-pack" data-insp-pack="${esc(pack.id)}">
    <header class="insp-pack-head">
      <div><p class="insp-pack-kind">路　线</p><h3>${esc(pack.name)}</h3><p class="insp-pack-meta">${pack.items.length} 处 · 按顺序</p></div>
      <p class="insp-pack-acts">${source}<button type="button" data-insp-send-pack="${esc(pack.id)}">整条去排</button><button type="button" data-insp-drop-pack="${esc(pack.id)}">删掉</button></p>
    </header>
    <ol class="insp-pack-list">${pack.items.map((item, index) => `<li><span class="insp-pack-no">${String(index + 1).padStart(2, '0')}</span><span class="insp-pack-name">${esc(item.name)}</span><span class="insp-pack-where">${esc(item.district || item.city || '')}</span></li>`).join('')}</ol>
  </section>`;
}

/* 抽卡池：墙上散存的 + 各条路线包里的。包里那几处也是「我收藏的地方」，
   没道理只因为当初是整条存的就抽不到。按 id 去重 —— 现在两边的边界是互斥的
   （有 pack_id 的进包、没有的进墙），去重只是防以后这里改了口径。 */
function poolCards() {
  const seen = new Set();
  return [...state.wall, ...state.packs.flatMap(pack => pack.items)]
    .filter(card => {
      const key = card.id || card.name;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    /* 挑了一座城就只抽这座城。原先这里写着「卡组始终给全部，先筛城再抽就不是随手了」——
       那是城里只有一处收藏时的想法。现在一座城能攒十几处，混着抽等于每次都跨三个省，
       排在行程里根本走不动，也就不叫灵感了。 */
    .filter(card => !state.city || cityKey(card.city || '') === state.city);
}

/* 城市归一：和 `lib/stamps.js` 的 cityKey 同一套规则。
   为什么不直接 import 那一份 —— `stamps.js` 没进 `server.js` 的静态表，
   而它整份是「按市归集的印章」，把 8KB 的印记逻辑拉进这一页只为借十行归一，不划算。
   所以这里是副本。**两边规则必须一起改**：这边一漂，同一条「杭州市」在「我的空间」
   是杭州、在这一排是杭州市，人会觉得库里多了一座城。 */
const CITY_SUFFIXES = ['特别行政区', '自治区', '地区', '市', '省', '区', '县'];
function cityKey(name) {
  let s = String(name || '').trim();
  if (s.length > 2 && s.endsWith('城区')) s = s.slice(0, -2);
  for (const suffix of CITY_SUFFIXES) {
    if (s.length > suffix.length + 1 && s.endsWith(suffix)) { s = s.slice(0, -suffix.length); break; }
  }
  return s;
}

/* 墙上有哪些城，各几处。`city` 是高德/模型给的地级市，归一交给 cityKey ——
   同一个地方被写成「杭州市」「浙江杭州」也得落在同一枚上，否则筛出来是两座城。
   没有 city 的（粘正文、模型没抽出来）不占一枚，也不参与筛选：它们不是某座城的东西。 */
function cityTally(cards) {
  const map = new Map();
  for (const card of cards) {
    const key = cityKey(card.city || '');
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
}

/* 路线包算哪座城：包里第一处写了城的那一张。没有包级 city 的老数据也能筛。 */
const packCity = pack => cityKey(pack.city || '') || cityKey((pack.items || []).find(item => item.city)?.city || '');

function cityBar(cities, total) {
  const bar = $('insp-cities');
  if (!bar) return;
  /* 只有一座城时不摆这一排：一枚「杭州 4」孤零零挂着，既筛不掉什么，
     又把「素材」和卡片之间多空出一行。 */
  if (cities.length < 2 || state.view !== 'grid') { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  const chip = (value, label, count) => `<button type="button" data-insp-city="${esc(value)}" aria-pressed="${String(state.city === value)}">${esc(label)}<i>${count}</i></button>`;
  bar.innerHTML = chip('', '全部', total) + orderCities(cities).map(([name, count]) => chip(name, name, count)).join('');
  bar.querySelectorAll('[data-insp-city]').forEach(button => {
    button.addEventListener('click', () => pickCity(button.dataset.inspCity));
  });
}

/* 城的顺序：人在的那座永远排最前，然后是存得多的。
   不按字母排 —— 「先看自己身边的」比「先看 B 打头的」有用。 */
function orderCities(cities) {
  const score = ([name]) => (state.home && name === state.home ? 0 : 1);
  return [...cities].sort((a, b) => score(a) - score(b) || b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
}

function pickCity(value) {
  if (value === state.city) return;
  readingSpot = null;
  state.cityPicked = true;
  state.city = value;
  render();
}


/* 上一次画卡组时用的是哪座城的池子。render 里靠它发现「换城了」。 */
let paintedCity = null;

/* ---------- 两颗切换：本地 / 线上 ----------
   本地灵感 = 我自己贴进来、拆出来的那批（存在库里）；
   线上灵感 = 高德按城市找的经典去处（一次请求一批，不落库，只落缓存）。
   为什么要它：前期一处都没攒的时候，这一页空着，「找点想去的地方」这件事等于没发生。
   两边产出的卡是同一个形状（名字/坐标/图/类别），所以后面的划卡、
   存进「想去的地方」、「挑一天」都不用分叉 —— 只有「从哪儿拿牌」不一样。 */
const deckPool = () => state.source === 'online' ? online.items : poolCards();

const localTotal = () => state.wall.length + state.packs.reduce((sum, pack) => sum + pack.items.length, 0);

function paintSources() {
  const total = localTotal();
  document.querySelectorAll('[data-insp-source]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.inspSource === state.source));
  });
  const count = document.getElementById('insp-local-count');
  if (count) count.textContent = total ? String(total) : '';
}

// 页内使用稳定的卡片 ID 记住阅读位置。返回时即使上方新增了一条素材，仍从原卡片继续。
let readingSpot = null, restoringGrid = false;
const gridKey = () => [state.source, state.view, state.city].join('|');
const readingGrid = () => document.body.dataset.view === 'inspiration' && state.source === 'local' && state.view === 'grid';
const gridAnchors = () => document.querySelectorAll('#insp-grid [data-insp-card], #insp-packs [data-insp-pack], #wish-list [data-wish]');
const anchorKey = el => el?.dataset.inspCard || el?.dataset.inspPack || el?.dataset.wish;
function rememberGrid() {
  if (!readingGrid() || restoringGrid) return;
  if (scrollY < 1) { readingSpot = null; return; }
  const first = [...gridAnchors()].find(el => el.getBoundingClientRect().bottom > 0);
  readingSpot = {key:gridKey(), id:anchorKey(first), y:first?.getBoundingClientRect().top, scrollY};
}
function restoreGrid() {
  if (!readingGrid() || !readingSpot || readingSpot.key !== gridKey()) return;
  const card = [...gridAnchors()].find(el => anchorKey(el) === readingSpot.id);
  const top = card ? scrollY + card.getBoundingClientRect().top - readingSpot.y : readingSpot.scrollY;
  window.scrollTo({top, behavior:'instant'});
}
window.addEventListener('scroll', rememberGrid, {passive:true});
document.addEventListener('click', event => {
  if (!readingGrid()) return;
  if (event.target.closest('#bottom-nav [data-root-view="inspiration"]')) {
    readingSpot = null;
    window.scrollTo({top:0, behavior:'instant'});
  } else if (event.target.closest('#bottom-nav, [data-insp-send], [data-insp-send-pack]')) rememberGrid();
}, true);
new MutationObserver(() => {
  if (!readingGrid() || !readingSpot) return;
  restoringGrid = true;
  restoreGrid();
  requestAnimationFrame(() => { restoreGrid(); restoringGrid = false; });
}).observe($('inspiration-area'), {attributes:true, attributeFilter:['hidden']});

function render() {
  paintSources();
  /* 线上那一屏是另一套东西：没有路线包、没有「摊开」、没有按收藏城市筛。
     硬塞进下面这段会到处写 if，不如让它单独走一条。 */
  if (state.source === 'online') { renderOnline(); return; }
  document.querySelector('.insp-shelf')?.classList.remove('is-online');
  const {wall, packs} = state;
  const total = wall.length + packs.reduce((sum, pack) => sum + pack.items.length, 0);
  /* 挑过一座城、那座城的卡又被删光了 —— 别留一个空墙，
     悄悄退回「全部」，人不会以为自己把东西弄丢了。 */
  const cities = cityTally([...wall, ...packs.flatMap(pack => pack.items)]);
  if (state.city && !cities.some(([name]) => name === state.city)) state.city = '';
  /* 没挑过、或者挑的那座已经不在了 —— 默认看自己所在的那座城。
     只在「这座城真攒了东西」时才默认选，否则默认选一个空池子等于一打开就空屏。 */
  if (!state.city && !state.cityPicked && state.home && cities.some(([name]) => name === state.home)) state.city = state.home;
  const city = state.city;
  /* 不再按「今天挑的是哪条行程」把某个城提到前面 ——
     这一页现在先挑后放，挑日子之前根本没有「那天」。摊开就照收藏本的顺序。 */
  const shownWall = city ? wall.filter(card => cityKey(card.city || '') === city) : wall;
  const shownPacks = city ? packs.filter(pack => packCity(pack) === city) : packs;

  $('insp-empty').hidden = total > 0;
  document.querySelector('.insp-shelf')?.classList.toggle('is-empty', !total);
  /* 挑了一座城时要把「筛出来几处 / 一共几处」都说出来。
     只写总数的话，右上角写着「9 处」、下面只有 3 张，看着像漏了一半没加载。
     光是「N 处」就留空 —— 左边那颗 tab 上已经挂着同一个数（`insp-local-count`
     取的就是 `localTotal()`），同一行说两遍只是多一行灰字。 */
  const shownCount = shownWall.length + shownPacks.reduce((sum, pack) => sum + pack.items.length, 0);
  $('insp-summary').textContent = !total
    ? ''
    : city
      ? `${shownCount} / ${total} 处`
      : packs.length ? `含 ${packs.length} 条路线` : '';

  /* 两屏看的是同一批：挑了一座城，卡组和网格都只看这座城里的东西。
     路线包跟着城走（包里第一处写了城就算这包的），所以挑城之后下面不会冒出别处的包。 */
  const visiblePacks = shownPacks;
  $('insp-deck').hidden = state.view !== 'deck' || !total;
  $('insp-grid').hidden = state.view !== 'grid' || !total;
  $('insp-packs').hidden = !visiblePacks.length;
  cityBar(cities, total);

  if (total) {
    $('insp-grid').innerHTML = shownWall.map(card => cardHtml(card)).join('');
    $('insp-packs').innerHTML = visiblePacks.map(packHtml).join('');
    /* 挑了一座城、那座城里一张散卡都没有（只有路线包）时，
       网格是空的但上面照样有字，说一句这是筛出来的空，别像加载失败。 */
    if (city && !shownWall.length) {
      $('insp-grid').innerHTML = `<p class="insp-grid-none">${esc(city)}这一批都存成路线了，看下面的路线包。</p>`;
    }
    /* 换了一座城就是换了一池子牌，上一座的「过到第几张」不能带过来 ——
       带着会让计数写着「第 9 / 12」而城里只有 4 张，下面直接「过完了」。
       盯 state.city 而不是在 pickCity 里改：默认选城、城被删空退回全部，
       都会走到这里，只在一个地方重置才不会漏。 */
    if (paintedCity !== state.city) {
      paintedCity = state.city;
      deck.queue = [];
      deck.total = 0;
      deck.done = 0;
      deck.seen.clear();
      deck.receipt = null;
    }
    syncDeck();
    paintDeck();
  }
  document.querySelectorAll('[data-insp-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.inspView === state.view)));
  paintDay();
  // 切回时数据可能晚于首帧到达，仍以屏幕里的第一张卡为锚点。
  if (readingSpot) restoreGrid();
}

/* ---------- 线上那一屏 ----------
   一次只问一个类型词（「名胜古迹」「5A景区」…），问回来是一批现成的卡。
   滑完点「换一批」= 换下一个词 = 高德那边一次计费；同一个城同一个词六小时内再翻
   都走服务端缓存，不再花钱。 */
function renderOnline() {
  if (state.source !== 'online') return;
  const shelf = document.querySelector('.insp-shelf');
  /* 还没取过牌：先去取。这一步会自己再回来画一次，所以这里不用往下走 ——
     否则「idle」会落进下面「一处都没有」那条，第一眼看到的是「这座城没有推荐」。 */
  if (online.status === 'idle') { ensureOnline(); return; }
  /* 本地空着时 .is-empty 会把「挑一天」和两枚视图按钮藏起来 ——
     线上这一屏有牌可划，那两枚得在。 */
  shelf?.classList.remove('is-empty');
  /* 线上没有「摊开」：那一屏的牌是刚问来的，库里的墙跟它没关系。
     两枚视图按钮留着只会点下去没反应。 */
  shelf?.classList.add('is-online');
  $('insp-empty').hidden = true;
  $('insp-grid').hidden = true;
  $('insp-packs').hidden = true;
  $('insp-cities').hidden = true;
  $('insp-deck').hidden = false;
  document.querySelectorAll('[data-insp-view]').forEach(button => button.setAttribute('aria-pressed', 'false'));
  /* 取了牌之后右上角留空：卡组底下那行已经写着「杭州」，
     同一件事写两遍只是让人多看一行。那行底下还是换城的键，
     删它才删不动，所以让这一行让位。
     只有正在问高德时它才有话说 —— 那时底下还没有那行。
     翻到底那屏也**不报「看过 N 处」**：那个数跟在城市名后面同样会被读成总量。 */
  $('insp-summary').textContent = online.status === 'loading' ? '问高德…' : '';
  const box = $('insp-deck');
  if (online.status === 'checking') { box.innerHTML = onlineShell('<p class="insp-online-title">正在检查连接…</p>'); paintDay(); return; }
  if (online.status === 'unavailable') {
    box.innerHTML = onlineShell(`<p class="insp-service" role="status">${serviceHint('map', true)}</p>
      <p class="insp-online-copy">${services?.failed ? '检查连接后可重试。本地灵感仍可用。' : '连接高德后可以按城市找地点。'}</p>
      <p class="insp-online-acts"><button type="button" data-insp-source="local">看本地灵感</button></p>`);
    paintDay();
    return;
  }
  if (online.status === 'loading') { box.innerHTML = onlineWaitHtml(); paintDay(); return; }
  if (online.status === 'need-city') { box.innerHTML = onlineCityHtml(); paintDay(); return; }
  if (online.status === 'error') { box.innerHTML = onlineErrorHtml(); paintDay(); return; }
  if (online.status === 'drained' && online.seen.size) { box.innerHTML = onlineDoneHtml(); paintDay(); return; }
  if (!online.items.length) { box.innerHTML = onlineBlankHtml(); paintDay(); return; }
  syncDeck();
  paintDeck();
  paintDay();
}

// 这里只读取公开的布尔状态。设置关闭后重新核对，不自动提交原先的问题。
let services = null, checking = null, settingsOrigin = null;
function checkServices(refresh = false) {
  if (checking) return checking;
  if (services && !refresh && !services.failed) return Promise.resolve(services);
  checking = (async () => {
    try {
      const response = await fetch('/api/agent/settings');
      if (!response.ok) throw new Error();
      const config = await response.json();
      services = {model: config.ready === true, map: config.configured?.amapWebKey === true};
    } catch {
      services = {map:false, model:false, failed:true};
    } finally { checking = null; }
    return services;
  })();
  return checking;
}

function serviceHint(service, manual = false) {
  if (services?.[service]) return '';
  const reason = !services ? '正在检查连接…' : services.failed ? '暂时读不到连接状态' :
    service === 'map' ? '尚未连接高德' : '尚未连接模型';
  const fix = !services ? '' : services.failed ? '<button type="button" data-insp-service-retry>重新检查</button>'
    : '<button type="button" data-ai-settings data-insp-settings>去设置</button>';
  return `<span>${reason}</span>${fix}${manual && services ? '<button type="button" data-insp-manual>手动添加</button>' : ''}`;
}

function paintService(container, service, manual) {
  const hint = container?.querySelector('.insp-service');
  if (!hint) return;
  const content = serviceHint(service, manual);
  hint.hidden = !content;
  if (hint.innerHTML !== content) hint.innerHTML = content;
}

async function refreshQuickServices() {
  await checkServices(true);
  if (chatBox()?.dataset.open === 'true') syncChatInput(chatBox().querySelector('[data-insp-chat-input]'));
  if (isQuickOpen()) { syncVerb(); fitBubble(); }
}

function onlineUnavailable() {
  online.status = 'unavailable';
  online.more = false;
  if (state.source === 'online') renderOnline();
}

document.addEventListener('close', async event => {
  if (!event.target.matches?.('dialog.ai-dialog')) return;
  const origin = settingsOrigin;
  settingsOrigin = null;
  // 弹出设置之前发出的检查可能仍在路上。等它结束，再读取刚保存的状态。
  if (checking) await checking;
  await refreshQuickServices();
  if (!origin) return;
  if (origin === 'analysis' && document.querySelector('.insp-day-dialog[open]')) {
    document.querySelector('[data-insp-analyze]')?.focus({preventScroll:true});
    if (analysisOpen) {
      setAnalysis(false);
      paintAnalysis();
    }
  } else if (origin === 'online' && state.source === 'online' && document.body.dataset.view === 'inspiration') {
    // 返回后让用户自行决定何时查询，避免保存设置即产生地图请求。
    if (services.map) {
      online.status = 'need-city';
      renderOnline();
      const input = $('insp-online-city');
      if (input) { input.value = online.city || state.home || allCities()[0]?.[0] || ''; input.focus({preventScroll:true}); }
    } else {
      onlineUnavailable();
      $('insp-deck')?.querySelector('[data-insp-settings]')?.focus({preventScroll:true});
    }
  } else if (origin === activeQuickPanel()) {
    origin.querySelector('textarea')?.focus({preventScroll:true});
  }
}, true);

const onlineShell = (body, modifier = '') => `<div class="insp-online-state ${modifier}">${body}</div>`;

function onlineWaitHtml() {
  return onlineShell(`
    <p class="insp-online-title">正在问高德，${esc(online.city || '这座城')}有哪些经典去处</p>
    <p class="insp-online-copy">一次只问一类。问到的这一批会留在这儿，来回翻不用再等。</p>
    <p class="insp-online-bar" aria-hidden="true"><i></i></p>`);
}

/* 还没有「我人在哪座城」。不猜 —— 猜错了一座城，这一屏给的全是别人城市的地方。 */
function onlineCityHtml() {
  return onlineShell(`<h2 class="insp-online-title">想去哪座城？</h2>
    <form class="insp-online-city" data-insp-online-form>
      <input id="insp-online-city" name="city" maxlength="20" placeholder="输入城市名" aria-label="城市名" autocomplete="off" enterkeyhint="search">
      <button type="submit">看这座城</button>
    </form>
    <p class="insp-online-alt"><button type="button" data-insp-here>用当前位置</button></p>`, 'insp-city-postcard');
}

function onlineErrorHtml() {
  const quota = /额度|上限/.test(online.error);
  return onlineShell(`
    <p class="insp-online-title">${esc(online.error)}</p>
    <p class="insp-online-copy">${quota ? '额度是每天恢复的，明天再来看；这期间本地灵感照样能用。' : '可以换个城市名再试，或者过一会儿再来 —— 本地灵感不受影响。'}</p>
    <p class="insp-online-acts"><button type="button" data-insp-online-retry>再试一次</button><button type="button" data-insp-source="local">看本地灵感</button></p>`);
}

/* 空着的三种原因得分开说：高德这一批真没有、「有但每处你都已经收着了」、
   这座城高德根本没认出来。混成一句「这座城没有这一类的地方」，
   明明收藏夹里躺着好几处，会让人以为查错了。 */
function onlineBlankHtml() {
  if (online.offcity) {
    return onlineShell(`
      <p class="insp-online-title">暂时没查到「${esc(online.city)}」的匹配地点</p>
      <p class="insp-online-copy">本次结果都在其他城市，请核对城市名再试。</p>
      <p class="insp-online-acts"><button type="button" data-insp-online-city>换个城市</button></p>`);
  }
  const mine = online.skipped > 0;
  return onlineShell(`
    <p class="insp-online-title">${mine ? '这一批的几处你都存过了' : `这次没查到${esc(online.city)}的「${esc(online.theme)}」`}</p>
    <p class="insp-online-copy">${mine ? '高德这边给的，素材库和「想去的地方」里已经有了。换一批会跳到别的地方。' : '本次高德查询没有符合条件的地点，可以换一批或换个城市。'}</p>
    <p class="insp-online-acts"><button type="button" data-insp-online-more>换一批</button><button type="button" data-insp-online-city>换个城市</button></p>`);
}

/* 池子见底：七个类型词（五个看的 + 两个吃的）翻到底，能给的新地方都给过了。
   这一屏必须存在 —— 没有它，「换一批」会一直转，每转一次花一次检索，
   而人看到的永远是「正在问高德」，不知道是自己太挑还是这城就这么大。
   文案不劝人「够了」：他要的可能是「别处」，那正是下面那枚「换个城市」。 */
function onlineDoneHtml() {
  return onlineShell(`
    <p class="insp-online-title">${esc(online.city)}的经典，都翻过了</p>
    <p class="insp-online-copy">这一轮按词翻的，都翻到最后一页了。想再看一遍就重新翻，顺序会重新打乱。</p>
    <p class="insp-online-acts"><button type="button" data-insp-online-restart>从头再翻一遍</button><button type="button" data-insp-online-city>换个城市</button></p>`);
}

/* 切换从哪儿看。牌池换了，换的是**另一本**账（各自过到第几张）；
   挑的那一批两边共用，不清 —— 本地和线上是两个池子牌，
   「这一趟想去哪儿」只有一个答案。清了的话，在线上挑三处、切回本地一看
   「挑一天 · 0」，人就以为刚才白挑了。 */
function setSource(name) {
  if (name === state.source) return;
  readingSpot = null;
  state.source = name;
  deck = name === 'online' ? deckOnline : deckLocal;
  /* 「想去的地方」那枚「删掉……挑的」跟着换边：现在看的是哪一边，删的就是哪一边。 */
  setWishShelf(name);
  paintSources();
  paintDay();
  if (name === 'online') ensureOnline(); else render();
}

const onlineInView = () => state.source === 'online' && document.body.dataset.view === 'inspiration';
async function ensureOnline() {
  if (!services) { online.status = 'checking'; renderOnline(); }
  await checkServices();
  if (!onlineInView()) { if (online.status === 'checking') online.status = 'idle'; return; }
  if (!services.map) { onlineUnavailable(); return; }
  if (online.status === 'checking' || online.status === 'idle') online.status = online.items.length ? 'ready' : 'idle';
  /* drained 也是「已经问过了」的一种：切到本地再切回来，不该又去问一遍 ——
     那一屏说的是「这座城都翻过了」，重新拉一次只会让人再翻一轮同样的。 */
  if (online.items.length || ['loading', 'error', 'drained'].includes(online.status)) { renderOnline(); return; }
  if (!online.city && !state.home && !allCities().length) { online.status = 'need-city'; renderOnline(); return; }
  /* 从 localStorage 接着上次那一格：move 指向的是「下一批」，
     用它而不是 served —— served 是上一批自己的位置，按它算会先把上一批再取一遍
     （虽然 seen 会剔掉，但那是白花一次检索）。 */
  loadOnline(online.move ? { ...online.move } : {});
}

/* 「换一批」要的那一份参数。服务端每次回来都带着 move（同一个词翻下一页，
   翻完了换下一个词），这里只负责在它缺失时兜个底 —— 别让按钮变成死键。 */
/* 下一批的游标。服务端算好（served / pages）交给这里，原样传回去 ——
   两边各记一份迟早对不上，而错一次的代价是同一批再看一遍。
   没有 move 时（第一批还没回来）从零开始。 */
function nextBatch() {
  if (online.move) return online.move;
  return {served: online.served, pages: online.pages};
}

let onlineSeq = 0;
async function loadOnline({city = '', theme = '', page = 1, served = null, pages = null, avoid = '', hops = ONLINE_HOPS, append = false, category = null} = {}) {
  /* 看哪座城：显式给的 → 上次在线上看的 → 我人在的那座 → 收藏最多的那座。
     最后那一档是为了「有收藏、但没定位」的人：切过去就该有牌，而不是被问一次城名
     —— 收藏最多的那座城，八成就是他正关心的那座。空库时这一档是空的，才轮到问。 */
  const fallback = state.home || allCities()[0]?.[0] || '';
  const target = String(city || online.city || fallback).trim().slice(0, 20);
  if (!target) { online.status = 'need-city'; renderOnline(); return; }
  /* 连着点两座城时，先发出去的那条可能后回来 —— 只认最后那一次。 */
  const seq = ++onlineSeq;
  /* 换城 = 换一副牌：这一轮看过的词、翻到第几页、看过哪些点，全从零算。
     不过城市不清 skip 的话，新城市第一批就会平白跳过几个类型。 */
  const sameCity = cityKey(target) === online.city;
  if (!sameCity) {
    online.seen = new Set(); online.dup = 0;
    /* 游标也当场归零，不是等成功回来才归：这一条请求失败时 online.city 已经是新城，
       下次进这一屏会被当成「同一座城」，把旧城的 served 接着用 —— 新城第一批
       直接从「本地菜」开始。 */
    online.served = 0; online.pages = {}; online.move = null;
    online.themes = []; online.recent = [];
    /* 换城只换一副牌看，**不动已经挑的那几张**。
       它们手里有自己的坐标和名字（likedCache 存着整张卡），落到哪趟行程都认得出；
       清掉的话，去另一座城看一眼回来，刚才挑的全没了 —— 跟换 tab 清空是同一种毛病。
       但「过到第几张」得归零：新城的牌跟旧的没关系，接着上一本账会写「第 6 / 12」
       而这座城只有 5 张。 */
    deckOnline.queue = []; deckOnline.total = 0; deckOnline.done = 0;
    deckOnline.kept = 0; deckOnline.stop = ''; deckOnline.asked = false; deckOnline.hinted = false;
    deckOnline.seen.clear();
    deckOnline.receipt = null;
  }
  /* 换城 = 换一副牌：游标归零，否则新城市第一批会从上一个城的第 5 批接下去，
     直接跳到「本地菜」或者干脆判定「都翻过了」。 */
  const cursorServed = sameCity ? (served === null ? online.served : Number(served) || 0) : 0;
  const cursorPages = sameCity ? (pages && typeof pages === 'object' ? pages : online.pages) : {};
  online.city = cityKey(target);
  online.error = '';
  /* 续流不换整屏：卡片区还在，只是划到底了。整屏转成「正在加载」
     会让人以为这一批被换掉了，而他刚划的那几张还在「挑一天」里。 */
  if (append) online.more = true;
  else { online.status = 'loading'; renderOnline(); }
  const query = new URLSearchParams({city: target});
  if (theme) query.set('theme', theme);
  /* 用户选的大类。'' = 全部，不传。 */
  const catKey = category === null ? (online.category || '') : String(category || '');
  if (catKey) query.set('category', catKey);
  if (cursorServed > 0) query.set('served', String(cursorServed));
  /* 每个词给过哪几页，写成 `词:m2|4`（m 是「这是页码列表」的标记，
     否则单页 `词:3` 会被服务端当成老游标的「1、2、3 都给过」）。 */
  const pageValue = value => (Array.isArray(value) ? `m${value.join('|')}` : String(value));
  const pagePairs = Object.entries(cursorPages || {}).map(([word, turn]) => `${word}:${pageValue(turn)}`).join(',');
  if (pagePairs) query.set('pages', pagePairs);
  /* 上一批、上上批用过哪几个词 —— 服务端据此避开，别连着两批同一类型。 */
  const avoidWords = [...new Set([
    ...(sameCity ? (online.recent || []).flat() : []),
    ...String(avoid || '').split(',').map(word => word.trim()),
    ...(sameCity ? online.themes : [])
  ].filter(Boolean))];
  if (avoidWords.length) query.set('avoid', avoidWords.join(','));
  /* 这一轮已经给过的点（服务端不知道人翻过几批，只有前端手里有这本账）。
     光靠前端剔不够：一整页都被剔光时，服务端以为这一页有货、给了，人看到的是
     「转了一会儿，什么也没多」—— 那一页的检索就白花了。带过去让它自己剔，
     剔完不够它会用下一页补上。
     只带最近 120 个：更早的已经翻过去了，不值得把 URL 撑长。 */
  const skipIds = [...online.seen].slice(-120);
  if (skipIds.length) query.set('skip', skipIds.join(','));
  /* 这个人的口味（见 interests.js）。只在他没选大类时带 ——
     他自己点了「美食」，那是比口味更明确的一次选择，不该被口味拉回去。
     服务端只拿它决定「先挑哪一类」，偏好那几类翻满了照旧给别的。 */
  if (!catKey) {
    const liked = preferThemesFrom(await loadInterests());
    if (liked.length) query.set('prefer', liked.join(','));
  }
  // 切走或换城时不为旧页面发出检索，也不在后台追空批。
  if (seq !== onlineSeq) return;
  if (!onlineInView()) {
    online.more = false;
    if (!append) {
      if (!sameCity) online.items = [];
      online.status = online.items.length ? 'ready' : 'idle';
    }
    return;
  }
  try {
    const response = await fetch('/api/inspiration/online?' + query);
    const data = await response.json();
    if (seq !== onlineSeq) return;
    if (data.mode === 'sample') {
      services = {...services, map: false};
      onlineUnavailable();
      return;
    }
    if (!response.ok) throw new Error(data.error || '没能问到高德的推荐');
    online.fetchedAt = data.fetchedAt || new Date().toISOString();
    online.city = cityKey(data.city || target);
    online.theme = data.theme || '';
    online.themes = Array.isArray(data.themes) ? data.themes.map(String) : [];
    online.category = String(data.category || '');
    /* 记下最近两批的主题，下一批请求会带上它们让服务端避开。
       只记一批时，隔一批就撞回来 —— 八批里「古镇 + 名胜古迹」出现三次。 */
    if (online.themes.length) online.recent = [online.themes, ...(online.recent || [])].slice(0, 2);
    online.page = Number(data.page) || 1;
    /* 跨批去重：这一轮给过的点不再给。服务端只管「这一批里有什么」，
       它不知道人已经翻过几批 —— 只有前端手里有这个集合。
       所以「换一批」换的是「没看过的」，不是「另一个词的第 1 页」。 */
    const raw = Array.isArray(data.items) ? data.items : [];
    const cardKey = item => String(item.placeId || item.id || item.name || '');
    const fresh = raw.filter(item => !online.seen.has(cardKey(item)))
      .map(item => ({...item, fetchedAt:item.fetchedAt || online.fetchedAt}));
    fresh.forEach(item => online.seen.add(cardKey(item)));
    /* 续流时 items 是累积的（旧卡片还要能被 findCard 找到，刚划的那几张
       还在「挑一天」里等着）。这一句先不动，下面按 append 决定拼接还是替换。 */
    online.items = append ? [...online.items, ...fresh] : fresh;
    online.dup = raw.length - fresh.length;
    online.next = data.next || '';
    online.skipped = Number(data.skipped) || 0;
    online.offcity = Boolean(data.offcity);
    online.served = Number(data.served) || 0;
    online.pages = data.pages && typeof data.pages === 'object' ? data.pages : {};
    /* 游标整份收下来，下一批原样送回去。shape 是 {served, pages, avoid}，没有 theme ——
       哪个词、第几页都由服务端按游标算，前端不猜。
       avoid 是「这一批用过哪几个词」，下一批避开它们：随机不保证不撞，
       连着两批都是「名胜古迹 + 美术馆」就是「换了几次还是这些」。 */
    online.move = data.move && typeof data.move === 'object'
      ? {
        served: Number(data.move.served) || 0,
        pages: data.move.pages && typeof data.move.pages === 'object' ? data.move.pages : {},
        avoid: String(data.move.avoid || '')
      }
      : null;
    /* 服务端说「七个词都翻满了」。这时不该再自动追批 —— 追也是空。 */
    if (data.done) { online.more = false; online.status = 'drained'; saveOnlineStore(); renderOnline(); return; }

    online.status = 'ready';
    /* 新批到了 = 这一批从头过。写 deckOnline 而不是 deck：
       等这批的时候人可能已经切回本地，deck 已经指向本地那一本了，
       拿它清会把本地过到一半的进度抹掉。

       **app = 划到底了，接着往下续**：不清、不重置，把新卡片接在队尾，
       总数累加。用户要的是「一条流」，不是「一组一组」——
       每十张弹一次「过　完　了」，再让他点「换一批」，就是一组一组。 */
    const app = append && !deckOnline.stop;
    if (app) {
      /* 队里存的是 key，卡片本身在 online.items 里找，所以两份都要接上。 */
      const known = new Set(deckOnline.seen);
      const added = fresh.map(card => deckKey(card)).filter(key => !known.has(key));
      deckOnline.queue.push(...added);
      added.forEach(key => deckOnline.seen.add(key));
      deckOnline.total = deckOnline.done + deckOnline.queue.length;
    } else {
      deckOnline.queue = fresh.map(deckKey);
      deckOnline.total = deckOnline.queue.length;
      deckOnline.done = 0;
      deckOnline.kept = 0; deckOnline.stop = ''; deckOnline.asked = false; deckOnline.hinted = false;
      deckOnline.seen = new Set(deckOnline.queue);
      deckOnline.receipt = null;
    }
    // 已选地点独立于卡组、城市和来源。
    /* 空批的三种来历，只有一种该继续追：
       ①这批都在「想去的地方」或素材库里了（服务端剔光）；
       ②这批全都翻过了（上面剔光）—— 这两种都静默再要下一批；
       ③城名没认出（offcity）—— 不追，再追只会把「打错了」这句话换掉。
       追到 hops 用完还空，就是池子见底，进 drained 那一屏；
       否则点「换一批」会一批一批地空转，每转一次都是一次检索。

       **判空要用「这一批」的 fresh，不能用 online.items**：续流时 items 是累积的，
       新批一张都没有它也是非空的 —— 那样就永远不追，直接掉到「过　完　了」那一屏，
       而下一批其实还在（用户截图：「这个步骤存在的意义是什么 反正也要点换一批」）。 */
    if (!fresh.length && online.move && hops > 0 && !online.offcity && onlineInView()) {
      loadOnline({...online.move, hops: hops - 1, append});
      return;
    }
    if (!fresh.length && !online.offcity && hops <= 0) online.status = 'drained';
    /* 一批到手就落盘：刷新之后从这一格接着往后翻，不再从「名胜古迹 第 1 页」重来。 */
    saveOnlineStore();
  } catch (error) {
    if (seq !== onlineSeq) return;
    online.status = 'error';
    online.error = error instanceof TypeError ? '高德查询未完成，请检查网络连接' : error.message || '高德查询未完成';
  }
  online.more = false;
  renderOnline();
}

/* 划到底了，静默续下一批。和「换一批」的区别：
   换一批是用户说「这些不对味」，重开一队、计数归零；
   这里是「还没看完」，新卡片接在队尾，数字继续往上走 —— 一条流。 */
function continueOnline() {
  if (!onlineInView() || deckOnline.stop || online.more) return;
  if (!online.move || online.status === 'drained') return;
  loadOnline({...online.move, append: true});
}

/* ---------- 过一遍（卡组） ----------
   像交友卡片那样一张一张过：往右是「感兴趣」，往左是「不感兴趣」。
   顺序洗过牌，所以它同时是「不知道去哪就随手抽一张」—— 一张一张过来，
   留下几张，剩下的这一轮不再问。抽与过在这里是同一件事。
*/

const sleep = ms => new Promise(done => setTimeout(done, ms));
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const deckKey = card => card.id || card.name;
const deckCards = () => deck.queue.map(key => findCard(key)).filter(Boolean);

function shuffled(keys) {
  const list = [...keys];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/* 队列跟着库里那批走：新存的追加到队尾，删掉的从队里拿掉。
   整队重来只在第一次（或点了「重新洗一遍」）时发生 —— 过到一半把顺序打乱，
   人会以为卡片被换了。
   seen 记的是「这一轮进过队的卡」，不是「还没过的」：只拿 queue 判新增的话，
   已经划过的那几张会被当成新的再加一遍 —— 切个 tab 回来就从 4 张变 6 张。 */
function syncDeck() {
  const keys = deckPool().map(deckKey);
  if (!keys.length) {
    deck.queue = []; deck.total = 0; deck.done = 0; deck.seen.clear();
    return;
  }
  if (!deck.total) {
    /* 本地那批洗牌，是为了「不知道去哪就随手抽一张」；线上那批正好相反 ——
       高德的顺序本身就是相关性（灵隐寺在第一个），洗掉等于把「最经典的」埋在中间。
       想换角度有「换一批」，换的是另一个类型词。 */
    deck.queue = state.source === 'online' ? [...keys] : shuffled(keys);
    deck.total = keys.length;
    deck.done = 0;
    deck.kept = 0; deck.stop = ''; deck.asked = false; deck.hinted = false;
    deck.seen = new Set(keys);
    return;
  }
  // 换城市、来源和重洗只改眼前的队列。待加入的地点由收藏记录单独维护。
  const live = new Set(keys);
  /* 池子里删掉的卡：队里的拿掉；已经划过的那几张，done 也要跟着减 ——
     不减的话「第 5 / 6」会一直挂着一张已不存在的卡。 */
  const dropped = [...deck.seen].filter(key => !live.has(key));
  const droppedQueued = dropped.filter(key => deck.queue.includes(key)).length;
  deck.seen = new Set([...deck.seen].filter(key => live.has(key)));
  deck.queue = deck.queue.filter(key => live.has(key));
  deck.done = Math.max(0, deck.done - (dropped.length - droppedQueued));
  const added = keys.filter(key => !deck.seen.has(key));
  if (added.length) {
    /* 线上那批按高德给的顺序接在后面，不洗 —— 理由同上。 */
    deck.queue.push(...(state.source === 'online' ? added : shuffled(added)));
    added.forEach(key => deck.seen.add(key));
  }
  deck.total = deck.done + deck.queue.length;
}

function restartDeck() {
  deck.queue = shuffled(deckPool().map(deckKey));
  deck.total = deck.queue.length;
  deck.done = 0;
  deck.kept = 0; deck.stop = ''; deck.asked = false; deck.hinted = false;
  deck.seen = new Set(deck.queue);
  deck.receipt = null;
  paintDeck();
  paintDay();
}

/* 卡组最上面那张。跟「摊开」的卡不是一套：
   那边是管理（带它去排 / 回原文 / 删掉），这边只问「想不想去」。
   两枚小印平时不显形，拖的时候跟着位移淡进来 —— 手指还在犹豫，
   卡先告诉你它会怎么落。 */
function deckCardHtml(card) {
  const where = whereText(card) || card.address;
  const description = card.blurb || (card.address && card.address !== where ? card.address : '');
  const source = card.note?.url ? `<a class="insp-deck-src" href="${esc(card.note.url)}" target="_blank" rel="noreferrer noopener">${card.note.platform === 'web' ? '原文' : '原笔记'}</a>` : '';
  const time = card.source==='online' && card.fetchedAt ? new Date(card.fetchedAt) : null;
  const checked = time && Number.isFinite(time.getTime()) ? `<small class="insp-checked">高德地图 · ${esc(time.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))} 查询</small>` : '';
  return `<article class="insp-deck-card${Array.from(card.name).length > 7 ? ' has-long-name' : ''}" data-insp-deck-card tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight" aria-label="${esc(card.name)}，左键跳过，右键感兴趣">
    <div class="insp-deck-figure">${photoHtml(card,'deck')}</div>
    <div class="insp-deck-body">
      <h3 class="insp-name">${esc(card.name)}</h3>
      ${where ? `<p class="insp-where">${uiIcon('place')}<span>${esc(where)}</span></p>` : ''}
      ${description ? `<p class="insp-blurb">${esc(description)}</p>` : ''}
      ${kindHtml(card)}
      ${source}${checked}
    </div>
    <span class="insp-deck-stamp is-yes" aria-hidden="true">想去</span>
    <span class="insp-deck-stamp is-no" aria-hidden="true">算了</span>
  </article>`;
}

/* ---------- 挑够了就停 ----------
   判据在 lib/deck-quota.js（那里能在 node 里跑，门槛改一次影响所有人手速，不能靠肉眼试）。
   这一屏只负责「停下来的样子」：跟「过　完　了」共用那道纸和按钮版式，
   但底下那句是问句 —— 卡片还剩着，人随时可以回去接着划。 */
function deckStop() {
  return deckStopRule({
    source: state.source,
    asked: deck.asked,
    status: online.status,
    theme: online.theme,
    total: deck.total,
    done: deck.done,
    kept: deck.kept,
  });
}


/* 挑够了说一句就够，不铺一屏弹窗。
   「一天走不完」是个提醒，不是要他做决定 —— 一张浅灰的小纸条浮出来，
   两秒多自己就走，卡片和按钮都不受影响（用户原话：
   「只需要在这个页面窗口弹一个小的灰色的窗口 告诉用户单日行程可能走不完哦」）。
   只在第一次够的时候说，同一批里不重复。 */
function openDayWarn() {
  toast('单日行程可能走不完哦', true);
}

/* 划到底、还在续下一批的那几秒。不写「过　完　了」—— 根本没完，
   只是下一张还没到。这一屏不该有按钮：它自己会走过去。 */
function deckMoreHtml() {
  return `<div class="insp-deck-done">
    <p class="insp-deck-done-kicker">接着找</p>${receiptHtml()}
    <p class="insp-deck-done-copy">正在找下一张…</p>
  </div>`;
}

function receiptHtml() {
  const receipt = deck.receipt;
  if (!receipt) return '';
  return `<span class="insp-receipt"><span>${esc(receipt.label + receipt.card.name)}</span>${receipt.added
    ? `<button type="button" data-insp-undo aria-label="撤销${receipt.created ? '收藏' : '选入'}${esc(receipt.card.name)}">撤销</button>` : ''}</span>`;
}

function deckDoneHtml() {
  const all = state.liked.length;
  const isOnline = state.source === 'online';
  return `<div class="insp-deck-done">
    <p class="insp-deck-done-kicker">过完了</p>
    <p class="insp-deck-done-count">看过 <b>${deck.total}</b> 处${all ? ` · 待加入 <b>${all}</b> 处` : ''}</p>
    ${receiptHtml()}
    <p class="insp-deck-done-copy">${isOnline ? '换一批，继续找找。' : '想再看一眼？「查看全部」里还有这些地点。'}</p>
    <p class="insp-deck-done-acts">
      ${all ? `<button type="button" data-insp-day>为这天去</button>` : ''}
      ${isOnline
        ? '<button type="button" data-insp-online-more>换一批</button>'
        : `<button type="button" data-insp-reshuffle>重新洗一遍</button>
      <button type="button" data-insp-view="grid">摊开看看</button>`}
    </p>
  </div>`;
}

const allCities = () => cityTally([...state.wall, ...state.packs.flatMap(pack => pack.items)]);
const caret = uiIcon('down','insp-deck-caret');
/* 线上那一格左边的针：这行小字本来就能点开换城（「杭州 名胜古迹 第 3 / 12 ⌄」），
   但光一个城市名加个三角，看着像在报位置，不像能改。一枚 10px 的针把「这是哪座城」
   这层意思点出来，一个字都没多占 —— 这一屏的预算全给了卡片，多一行说明就顶到按钮上了。 */
const pin = uiIcon('place','insp-deck-pin');

/* ---------- 只看一类（卡面那一行就地弹开的小菜单） ----------
   卡面本来只是「这是什么地方」的一行小字。让它可点，是因为人划着划着会冒出
   「我现在只想想看展」—— 那就得能就地换，而不是一路划过去等运气。
   选完立刻重刷，不再走「换一批」：换一批是「这些不对味」，换类是「我只要这一类」。

   就地弹开，不铺一屏弹窗：这是换一个小条件，不是进另一个页面。
   卡片是 overflow:hidden，绝对定位会被裁掉，所以用 fixed 按按钮的位置摆。 */
let catPopClose = null;

function closeCatPicker() {
  if (typeof catPopClose === 'function') catPopClose();
  catPopClose = null;
}

function openCatPicker() {
  closeCatPicker();
  const trigger = document.querySelector('button.insp-kind.is-pick');
  if (!trigger) return;
  const now = online.category || '';
  const pop = document.createElement('div');
  pop.className = 'insp-cat-pop';
  pop.setAttribute('role', 'menu');
  pop.innerHTML = categoryMenu().map(item => {
    const on = item.key === now;
    return `<button type="button" role="menuitem" data-insp-cat-go="${esc(item.key)}" aria-pressed="${on}"><span>${esc(item.label)}</span>${on ? '<small>正在看</small>' : ''}</button>`;
  }).join('');
  document.body.append(pop);
  const rect = trigger.getBoundingClientRect();
  /* 往左偏 6px：菜单内边距是 5，这样第一项的字正好对着上面那行字，
     像从它底下抽出来的一张纸，而不是另开一个东西。 */
  pop.style.left = `${Math.max(10, Math.min(rect.left - 6, window.innerWidth - pop.offsetWidth - 10))}px`;
  pop.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - pop.offsetHeight - 10)}px`;

  const onDoc = event => { if (!pop.contains(event.target)) closeCatPicker(); };
  const onScroll = () => closeCatPicker();
  const onKey = event => { if (event.key === 'Escape') closeCatPicker(); };
  /* 这一下点击还在冒泡，等它走完再挂「点外面关」，否则菜单一开就关。 */
  const timer = setTimeout(() => document.addEventListener('click', onDoc), 0);
  window.addEventListener('scroll', onScroll, {passive: true, once: true});
  document.addEventListener('keydown', onKey);
  catPopClose = () => {
    clearTimeout(timer);
    document.removeEventListener('click', onDoc);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', onScroll);
    pop.remove();
  };
}

/* 换一类 = 换一副牌，但**城市和挑过的几张都不动**。
   游标、看过的点、这一批的进度全归零 —— 新的这一类跟旧的没关系，
   接着上一本的「第 12 处」会让人以为已经看过这么多。 */
function switchCategory(key) {
  const next = String(key || '');
  if ((online.category || '') === next) return;
  online.category = next;
  online.served = 0; online.pages = {}; online.move = null;
  online.themes = []; online.recent = [];
  deckOnline.queue = []; deckOnline.total = 0; deckOnline.done = 0;
  deckOnline.kept = 0; deckOnline.stop = ''; deckOnline.asked = false; deckOnline.hinted = false;
  deckOnline.seen.clear();
  saveOnlineStore();
  loadOnline({city: online.city, category: next, served: 0, pages: {}, avoid: ''});
}

/* ---------- 换一座（城市名单） ----------
   为什么是名单而不是一张要滑的牌：这一屏的高度已经全给了卡片（卡图压到 112 才装得下两枚按钮），
   再占一屏的代价太大；而且「挑城市」是导航，「感兴趣」是表态，不该共用同一个左右手势 ——
   同一页里一个手势两种意思，划一下都不知道自己是存了还是翻页了。
   名单第一项固定是「全部」，随手抽那条路不能被筛掉。 */
const HOME_KEY = 'insp-home-city';

function cityDialog() {
  let box = document.querySelector('dialog.insp-city-dialog');
  if (box) return box;
  box = document.createElement('dialog');
  box.className = 'insp-dialog insp-city-dialog';
  box.setAttribute('aria-labelledby', 'insp-city-title');
  box.innerHTML = `<header>
    <h2 id="insp-city-title">看哪座城</h2>
    <button type="button" data-insp-city-close aria-label="关闭" data-ui-dismiss>${uiIcon('close')}</button>
  </header>
  <div class="insp-dialog-body">
    <div class="insp-city-list" id="insp-city-list"></div>
    <p class="insp-city-note" id="insp-city-note" role="status" aria-live="polite"></p>
    <div class="insp-city-extra" id="insp-city-extra" hidden>
      <input id="insp-city-input" maxlength="20" placeholder="打一座城的名字，比如 成都" aria-label="城市名" autocomplete="off">
      <button type="button" data-insp-city-go>看这座城</button>
    </div>
    <div class="insp-dialog-foot"><button type="button" data-insp-here>用当前位置</button></div>
  </div>`;
  box.querySelector('[data-insp-city-close]').addEventListener('click', () => box.close());
  /* 手打城名，回车就去看。⇧回车留给换行？这里只有一行，不需要。 */
  box.querySelector('#insp-city-input')?.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    cityByName();
  });
  box.addEventListener('click', event => { if (event.target === box) box.close(); });
  document.body.append(box);
  return box;
}

function paintCityList() {
  /* 先保证那张纸在：这一页可能还没弹过它，直接查 list 会拿到 null，
     名单就永远空着（点了没反应，也不报错）。 */
  const box = cityDialog();
  const list = box.querySelector('#insp-city-list');
  if (!list) return;
  const cities = allCities();
  const total = cities.reduce((sum, [, count]) => sum + count, 0);
  const isOnline = state.source === 'online';
  const row = (value, name, count, tag) => `<button type="button" data-insp-city="${esc(value)}" aria-pressed="${String((isOnline ? online.city : state.city) === value)}">
    <b>${esc(name)}</b>${tag ? `<small>${esc(tag)}</small>` : ''}${count === null ? '' : `<i>${count} 处</i>`}
  </button>`;
  const near = state.home && cities.some(([name]) => name === state.home);
  /* 线上那一屏的名单里先放「正在看的这座」—— 它可能一处收藏都没有（空库就是这样），
     但那是这一屏的来处，得看得见。处数在线上没有意义，不印。 */
  list.innerHTML = isOnline
    ? [online.city, ...orderCities(cities).map(([name]) => name)]
      .filter((name, index, all) => name && all.indexOf(name) === index)
      .map(name => row(name, name, null, name === state.home ? '你在这儿' : name === online.city ? '正在看' : ''))
      .join('')
    : row('', '全部城市', total, '混着抽')
      + orderCities(cities).map(([name, count]) => row(name, name, count, name === state.home ? '你在这儿' : '')).join('');
  /* 定位到的那座城一处收藏都没有 —— 这句话要说出来，否则名单里找不到「我的城市」，
     人会以为定位没成功。线上那一屏不适用：那里本来就不看收藏。 */
  const note = document.querySelector('.insp-city-dialog #insp-city-note');
  if (note) note.textContent = isOnline ? '' : (near || !state.home ? '' : `${state.home}还没有收藏。`);
  /* 线上能看的城不止「收藏过的」：手打一个名字就去问高德。本地那一屏不给这个口子 ——
     没收藏的城点进去是一面空墙。 */
  const extra = box.querySelector('#insp-city-extra');
  if (extra) extra.hidden = !isOnline;
  list.querySelectorAll('[data-insp-city]').forEach(button => button.addEventListener('click', () => {
    const value = button.dataset.inspCity;
    /* 线上这一屏点城 = 换一座去问高德，不是把本地的牌筛一遍。 */
    if (isOnline) {
      cityDialog().close();
      if (value && value !== online.city) loadOnline({city: value});
      return;
    }
    pickCity(value);
    cityDialog().close();
  }));
}

/* 名单里手打的那座城：直接交给 loadOnline，「有没有这座城」由高德那边回话 ——
   空结果会明说，比在本地猜一张区划表准。 */
function cityByName() {
  const input = document.querySelector('#insp-city-input');
  const name = String(input?.value || '').trim();
  if (!name) { input?.focus(); return; }
  cityDialog().close();
  loadOnline({city: name});
}

function openCityPicker() {
  paintCityList();
  const box = cityDialog();
  if (!box.open) box.showModal();
}

/* 定位只在「已经允许过」时才自己跑。第一次进这一页就弹权限框太唐突 ——
   人只是想看看攒了些什么，不该先被问一次能不能定位。名单里有「用当前位置」，
   想开的人自己按。 */
async function syncHomeCity({ask = false} = {}) {
  const cached = localStorage.getItem(HOME_KEY) || '';
  if (cached && !state.home) { state.home = cached; paintCityList(); render(); }
  if (!navigator.geolocation) return;
  if (!ask) {
    const status = await navigator.permissions?.query?.({name: 'geolocation'}).then(result => result.state).catch(() => 'prompt');
    if (status !== 'granted') return;
  }
  const note = document.querySelector('.insp-city-dialog #insp-city-note');
  const capabilities = await checkServices();
  if (!capabilities.map) {
    if (ask && note) note.textContent = capabilities.failed ? '暂时无法检查连接，请稍后再试。' : '尚未连接高德，请手动选择城市。';
    return;
  }
  if (note) note.textContent = '正在定位…';
  try {
    const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, {enableHighAccuracy: true, timeout: 12000, maximumAge: 300000}));
    const {longitude, latitude} = position.coords;
    const response = await fetch('/api/whereami?location=' + longitude + ',' + latitude);
    const data = await response.json();
    if (data.mode === 'sample') throw new Error('尚未连接高德，请手动选择城市。');
    if (!response.ok || !data.city) throw new Error(data.error || '暂未查到所在城市');
    state.home = cityKey(data.city);
    localStorage.setItem(HOME_KEY, state.home);
    /* 自己按了「用当前位置」就是明确要回本地，这时不管之前手选过哪座城。
       自动定位（已授权那一次）则不能盖掉手选 —— 那等于偷偷把牌换了。 */
    if (ask || !state.cityPicked) {
      state.cityPicked = false;
      state.city = '';
      render();
    }
    /* 线上这一屏是按城市取牌的：刚认出来的这座城就该是它看的那座。
       自己按的（ask）算明确要回本地；自动定位只在还没牌的时候补上。 */
    if (state.source === 'online' && (ask || online.status === 'need-city')) loadOnline({city: state.home});
    paintCityList();
    const tip = document.querySelector('.insp-city-dialog #insp-city-note');
    if (tip) tip.textContent = `定位到${state.home}。`;
  } catch (error) {
    const tip = document.querySelector('.insp-city-dialog #insp-city-note');
    if (tip) tip.textContent = /denied|permission|权限/i.test(error.message || '') ? '没有定位权限。可以在系统设置里允许，或直接从上面挑一座城。' : (error.message || '定位失败，直接从上面挑一座城也一样。');
  }
}

function deckHtml() {
  const cards = deckCards();
  /* 刚好划到最后一张时，「过　完　了」比停下来问一句更对，所以判空在前。
     线上是**一条流**：划到底就静默续下一批，这一屏只写「接着找」——
     每十张弹一次「过　完　了」再让人点「换一批」，那就是一组一组地发牌。
     还有下一批可要（`online.move`）就绝不显示「过完了」：那一屏只有一个
     「换一批」按钮，而它本来自己就会续 —— 用户原话「这个步骤存在的意义是什么
     反正也要点换一批」。 */
  if (!cards.length && state.source === 'online' && (online.more || (online.move && online.status === 'ready'))) {
    if (!online.more) continueOnline();
    return deckMoreHtml();
  }
  if (!cards.length) return deckDoneHtml();
  const [top, ...rest] = cards;
  /* 左边这一格是这一屏唯一能换城的地方：城市名 + 「第 3 / 4」。
     写在一起，是因为只有名字（「杭州」）看不出这一池子有多深，
     只有计数（「第 3 / 4」）又看不出看的是哪一座。
     全部收藏都落在一座城里时不摆这一枚 —— 点了也只有那一座可选。 */
  const switchable = allCities().length >= 2;
  const isOnline = state.source === 'online';
  /* 线上这一格**不报数**。原来写「已看 99 处」，本意是进度，可它跟在城市名后面
     （「杭州 · 已看 99 处」），读起来就是「杭州只有 99 处」—— 实际池子七百上下。
     划到底会自动续批，任何分母都是假的；进度这一件事本来也不值得占这一行。
     本地仍是「第 N / M」：那是固定的库，报分母是真的。 */
  const counter = isOnline
    ? ''
    : `<span>第 ${Math.min(deck.done + 1, deck.total)} / ${deck.total} 张</span>`;
  /* 线上这一格只写城市：类型词会让人以为「这一组是名胜古迹」，
     而下一张可能已经是美术馆了 —— 一批里本来就有两三个类型。
     选了大类时才补一句「只看展览」：不写的话，人会忘了自己在筛选里，
     以为这座城就这么点东西。 */
  const catLabel = online.category ? (categoryOf(online.category) || {}).label || '' : '';
  const left = isOnline
    ? `<button type="button" class="insp-deck-city" data-insp-online-city aria-haspopup="dialog">${pin}<b>${esc(online.city)}</b>${catLabel ? `<span class="insp-deck-theme">只看${esc(catLabel)}</span>` : ''}${counter}${caret}</button>`
    : switchable
      ? `<button type="button" class="insp-deck-city" data-insp-city-pick aria-haspopup="dialog"><b>${esc(state.city || '全部城市')}</b>${counter}${caret}</button>`
      : `<span>${state.city ? `<b>${esc(state.city)} · </b>` : ''}第 ${Math.min(deck.done + 1, deck.total)} / ${deck.total} 张</span>`;
  /* 右边这一格只放动作，不放说明。
     原来这里还有半句「往右感兴趣，也能拖」—— 底下两枚按钮本来就写着
     「不感兴趣 / 感兴趣」，等于把已经写在按钮上的话再念一遍。 */
  const right = isOnline
    ? (deck.hinted && deck.kept
      /* 挑够了：不拦手、不提问、也不再放一枚「挑一天」——页头那枚就在同一屏。
         这里只留一句实话。写「已留 3 处」会和左边「已看 3 处」凑成两条账
         （看和留本来不是一个数），所以只说够不够。 */
      ? '<span class="insp-deck-enough">够排一天了</span>'
      : '<button type="button" class="insp-deck-more" data-insp-online-more>换一批</button>')
    : '<span></span>';
  return `<div class="insp-deck-stage">
    ${rest.length > 1 ? '<div class="insp-deck-ghost is-far" aria-hidden="true"></div>' : ''}
    ${rest.length ? '<div class="insp-deck-ghost is-near" aria-hidden="true"></div>' : ''}
    ${deckCardHtml(top)}
  </div>
  <p class="insp-deck-count">${left}${receiptHtml() || right}</p>
  <div class="insp-deck-acts">
    <button type="button" class="insp-deck-no" data-insp-no aria-label="不感兴趣，看下一张">
      ${uiIcon('close')}
      <span>不感兴趣</span>
    </button>
    <button type="button" class="insp-deck-yes" data-insp-yes aria-label="感兴趣，存进想去的地方">
      ${uiIcon('like')}
      <span>感兴趣</span>
    </button>
  </div>`;
}

function paintDeck() {
  const box = $('insp-deck');
  if (!box) return;
  box.innerHTML = deckPool().length ? deckHtml() : '';
  bindDeckDrag();
  watchDeckWidth(box);
  requestAnimationFrame(fitDeck);
}

/* render() 有可能跑在面板还 hidden 的时候（尺寸全是 0，什么都量不出来）。
   面板一亮，宽度会从 0 跳到 600 —— 那才是能量的时刻，借它再算一次。
   只盯宽度：fitDeck 改的是卡图高度，看高度会自己触发自己。 */
let deckWidth = -1;
function watchDeckWidth(box) {
  if (box.dataset.fitWatched) return;
  box.dataset.fitWatched = '1';
  new ResizeObserver(entries => {
    const width = Math.round(entries[0].contentRect.width);
    if (width === deckWidth) return;
    deckWidth = width;
    requestAnimationFrame(fitDeck);
  }).observe(box);
}

/* 动态量出底栏前可用的高度，按钮优先。卡片内容较长时保留页面滚动。 */
function fitDeck() {
  const box = $('insp-deck');
  const stage = box?.querySelector('.insp-deck-stage');
  const actions = box?.querySelector('.insp-deck-acts');
  if (!stage || !actions || !box.offsetWidth) return;
  const nav = $('bottom-nav');
  const limit = nav?.offsetWidth ? nav.getBoundingClientRect().top : innerHeight;
  const gap = Math.min(24, Math.max(14, (innerHeight - 560) * .085));
  const head = stage.getBoundingClientRect().top + scrollY;
  const tail = actions.getBoundingClientRect().bottom - stage.getBoundingClientRect().bottom;
  // 优先留下判断按钮和底栏。大字体或长标题需要时让纸页自然长高，仍然可以竖滚。
  const available = Math.floor(limit - gap - head - tail);
  box.style.setProperty('--insp-space', `${Math.max(0, available)}px`);
  box.classList.toggle('is-tight', available < 280);
}

let fitTimer = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(fitTimer);
  fitTimer = requestAnimationFrame(fitDeck);
});

// 浏览器接管纵向滚动时会发送坐标为零的 pointercancel。只有明确横拖后正常抬手才表态。
function bindDeckDrag() {
  const card = document.querySelector('.insp-deck-card');
  if (!card) return;
  const yes = card.querySelector('.insp-deck-stamp.is-yes');
  const no = card.querySelector('.insp-deck-stamp.is-no');
  let start = null, timer;
  const horizontal = (x, y) => Math.abs(x) > Math.abs(y) * 1.35;
  function reset() {
    start = null;
    card.classList.remove('is-dragging');
    if (!calm() && card.style.transform) {
      card.classList.add('is-back');
      timer = setTimeout(() => card.classList.remove('is-back'), 240);
    }
    card.style.transform = '';
    if (yes) yes.style.opacity = 0;
    if (no) no.style.opacity = 0;
  }
  card.addEventListener('pointerdown', event => {
    if (deck.flying || start || !event.isPrimary || event.button !== 0 || event.target.closest('a, button')) return;
    clearTimeout(timer);
    card.classList.remove('is-back');
    start = {x:event.clientX, y:event.clientY, id:event.pointerId, dragging:false};
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener('pointermove', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.dragging) {
      if (Math.hypot(dx, dy) < 8) return;
      if (!horizontal(dx, dy)) { reset(); return; }
      start.dragging = true;
      card.classList.add('is-dragging');
    }
    card.style.transform = `translate(${dx}px,${calm()?0:dy*.2}px) rotate(${calm()?0:dx/32}deg)`;
    const opacity = Math.min(1, Math.abs(dx) / 96);
    if (yes) yes.style.opacity = dx > 0 ? opacity : 0;
    if (no) no.style.opacity = dx < 0 ? opacity : 0;
  });
  card.addEventListener('pointerup', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.dragging || !horizontal(dx,dy) || Math.abs(dx) <= 96) { reset(); return; }
    start = null;
    card.classList.remove('is-dragging');
    decide(dx > 0 ? 'yes' : 'no', card);
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    card.addEventListener(type, event => { if (start?.id === event.pointerId) reset(); });
  }
}

/* 感兴趣 = 存进「想去的地方」，不是点个赞。原文那句形容就是「为什么想去」——
   一年后地名没有意义，那句话才有。 */
async function wishFromCard(card) {
  try {
    const response = await fetch('/api/wishes', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        name: card.name,
        city: card.city || '',
        placeId: card.placeId || '',
        address: card.address || '',
        location: card.location || '',
        category: card.category || '',
        source: 'inspiration', preserveReason: true,
        /* 从哪一边划来的，跟着这条一起记下来 —— 「想去的地方」里那枚
           「删掉线上灵感挑的」才分得清哪几条是这一边存的。 */
        shelf: card.source === 'online' ? 'online' : 'local',
        /* 本地卡的「为什么想去」是原文里那句形容；线上卡没有原文，
           它那行「4.7 分 · 5A景区 · 08:00-19:00」是事实不是理由 —— 宁可空着。 */
        reason: card.source === 'online' ? '' : (card.blurb || '')
      })
    });
    const data = await response.json();
    if (!response.ok || !data.id) throw new Error(data.error || '没能存进想去的地方');
    const item = data.open?.find(row => row.id === data.id);
    return {id: data.id, item, data, created: response.status === 201 && Boolean(item)};
  } catch (error) {
    toast('没存成功，请再试一次', 'fail');
    return null;
  }
}

/* ---------- 放进哪天 ----------
   这一页本来只到「存下来」为止：要排进某一天，人得跳到「安排行程」再找一遍、
   再翻一遍地点。把日期先定在这里，卡组往右就直接落在那天的末尾（待排序），
   回去只调先后。
   日期不是凭空写的：只能挑现有行程里还没走的那几天 —— 没有「那一天」，
   就谈不上「放进那一天」。走着的、走完的都不列，那边本来也锁着排程。 */

const md = value => String(value || '').slice(5);
const beijingToday = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai'}).format(new Date());
/* 周几给一个就够了：日期本身是数字，「周几」才决定这天能不能出门。 */
function weekdayOf(date) {
  const at = new Date(`${date}T00:00:00+08:00`);
  if (!Number.isFinite(at.getTime())) return '';
  return `周${'日一二三四五六'[at.getDay()]}`;
}

/* 一张卡 → 行程里的一站。有坐标的按坐标走（能算通勤），没有的按手填点走
   ——「没有坐标，排的时候自己选点」这条路行程那边本来就有，不该在这一页断掉。
   类别怎么翻、每类停多久，在 lib/day-budget.js 里跟预算共用一份：
   两处各写一遍，迟早一边改了另一边没改。 */
function dayPlace(card) {
  const kind = PLAN_KIND[card.art] || 'activity';
  const [lng, lat] = String(card.location || '').split(',').map(Number);
  const grounded = Boolean(card.placeId) && Number.isFinite(lng) && Number.isFinite(lat);
  return {
    id: card.placeId || `insp-${card.id || card.name}`,
    name: card.name,
    address: card.address || '',
    city: card.city || '',
    location: grounded ? [lng, lat] : null,
    category: kind,
    ...(kind==='dinner'?{mealPeriod:card.mealPeriod||'any'}:{}),
    source: grounded ? 'search' : 'manual',
    duration: PLAN_MINUTES[kind],
    /* 原文那句形容跟过来当备注：回到行程里还认得出当初为什么想放它。 */
    note: card.blurb || ''
  };
}
const dayTargetId = card => dayPlace(card).id;

/* 这一轮留下的那几张，按划过的顺序。挑一天时整批交出去，顺序就是划的顺序 ——
   已经是「我挑的先后」，进到行程里只差微调。
   先查 likedCache：线上那一批换掉之后，旧卡只在缓存里还活着。 */
const likedCards = () => state.liked.map(key => likedCache.get(key) || findCard(key)).filter(Boolean);

/* 这一次要放进某一天的是哪几处。
   两条路：自己划完点「挑一天」→ 就是这一轮留下的全部；
   问 AI 得了一套方案、按了那枚「按这套挑一天」→ 只是那一套里的几处，
   划过的其余几张还留在货架上，不该跟着一起走。
   只在弹层开着的时候有值，关掉就清 —— 留着会让下一次点「挑一天」
   莫名少几处，而页头那枚写的是「挑一天 · 6」。 */
// null means the whole liked batch; an explicit empty batch must stay empty
// after a partially failed or reconciled AI-plan submission.
const dayCards = () => (Array.isArray(state.planBatch) ? state.planBatch : likedCards());

/* 这一批地方在哪座城。
   挑日子那一屏以前不分城：这四处都在杭州，底下却摆着「上海城区 2 天」「青岛市 1 天」——
   把西湖边上的四处排进上海的第二天，是两件不相干的事放在同一张纸上，人当然看不懂
   这是在问什么。只列同一座城的行程；这一批真跨了城（少见）就不过滤，
   宁可全列出来，也不要悄悄只留一半。 */
function batchCity(cards) {
  const tally = new Map();
  cards.forEach(card => {
    const key = cityKey(card.city);
    if (key) tally.set(key, (tally.get(key) || 0) + 1);
  });
  let city = '', most = 0;
  tally.forEach((n, key) => { if (n > most) { most = n; city = key; } });
  return {city, spread: tally.size > 1};
}

/* 记下的日期留在入口上，挑地点时仍知道它们要去的那一天。 */
function paintDay() {
  const button = $('insp-day');
  if (!button) return;
  const label = button.querySelector('span');
  persistSelection();
  const n = state.liked.length;
  const saved = savedDay();
  const date = saved?.dates?.[0] || saved?.date || '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= beijingToday() ? date : '';
  const savedDates=(saved?.dates||[]).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>=beijingToday());
  const dateText = savedDates.length>1?`${savedDates.length}天`:validDate ? `${Number(validDate.slice(5,7))}月${Number(validDate.slice(8,10))}日` : '';
  button.classList.toggle('is-set', n > 0);
  /* 本地一条素材都没有、这一轮却挑着线上的几处：空态样式会把这枚按钮藏掉，
     藏的是「没东西可放」，而这一批恰恰有东西。 */
  document.querySelector('.insp-shelf')?.classList.toggle('has-batch', n > 0);
  if (label) label.textContent = [dateText || '为这天去', n ? `待加入 ${n} 处` : ''].filter(Boolean).join(' · ');
  button.setAttribute('aria-label', dateText
    ? `已选${dateText}${n ? `，已挑${n}处` : '，可以继续挑地点'}；点击查看日期`
    : n ? `把这一轮留下的 ${n} 处放到某一天` : '选择日期，再挑想去的地方');
}

/* 未出发、未走完的行程里，还没过去的那几天。
   used = 这天已经排了几项：分的时候就按剩下的位置算，预览才不会答应一件做不到的事。 */
function openDays(plans) {
  const today = beijingToday();
  return plans
    .filter(plan => !plan.runTouched && !['active', 'ended'].includes(plan.status) && !(plan.status === 'draft' && plan.hasDraftContent === false && !plan.hasPendingEdit))
    .map(plan => {
      const all = Array.isArray(plan.selectedDates) && plan.selectedDates.length ? plan.selectedDates : [plan.date];
      const stops = Array.isArray(plan.stops) ? plan.stops : [];
      const days = all
        .map((date, i) => ({date, index: i + 1, used: stops.filter(stop => stop.date === date).length}))
        .filter(item => item.date >= today);
      return {...plan, days, dayCount: all.length};
    })
    .filter(plan => plan.days.length);
}

function dayDialog() {
  let box = document.querySelector('dialog.insp-day-dialog');
  if (box) return box;
  box = document.createElement('dialog');
  box.className = 'insp-dialog insp-day-dialog';
  box.setAttribute('aria-labelledby', 'insp-day-title');
  box.innerHTML = `<header>
    <h2 id="insp-day-title">为这天去</h2>
    <button type="button" data-insp-day-close aria-label="关闭" data-ui-dismiss>${uiIcon('close')}</button>
  </header>
  <div class="insp-dialog-body">
    <div class="insp-day-list" id="insp-day-list"></div>
    <!-- 别的城那几趟为什么没列在这儿，或者同城一趟都没有时该怎么办。
         以前没有这一行：上面写着「上海城区」「青岛市」，人一看就懵了。 -->
    <p class="insp-day-away" id="insp-day-away" hidden></p>
    <p class="insp-day-other" id="insp-day-other" hidden><button type="button" data-insp-cal-open>要去别处？另挑几天</button></p>
    <div class="insp-day-cal" id="insp-day-cal" hidden>
      <div class="insp-selection-row">
        <div id="insp-day-lead" aria-label="待加入" hidden></div>
        <button type="button" class="insp-multi-toggle" data-insp-multi aria-pressed="false">选多天</button>
      </div>
      <div id="insp-day-removed" hidden></div>
      <div id="insp-day-cal-host" class="date-calendar"></div>
      <p class="insp-day-split" id="insp-day-new-split"></p>
      <p class="insp-day-new"><button type="button" data-insp-new-day>去定这几天</button></p>
    </div>
    <!-- 这一批放进这几天合不合适：天气、放不放得下、先走哪一处。
         以前它是纸最上面那三行，弹层一打开，日历就被挤到下半截 ——
         而这一屏的正事是挑日子。现在收成右下角一行字，点开才查、才问模型。 -->
    <div class="insp-day-analysis" id="insp-day-analysis" hidden>
      <div class="insp-service" role="status" hidden></div>
      <p class="insp-day-analysis-facts" id="insp-day-analysis-facts"></p>
      <!-- 一条一行，行首两三个字加粗：打车／怎么去、天气、放得下、吃饭、走法。
           以前这里是一段一百四十字的正文，天气和吃饭挤在同一句里，
           得整段读完才知道哪句在管哪件事 —— 摊成几行，扫一眼就找得到。 -->
      <ul class="insp-day-points" id="insp-day-points" hidden></ul>
      <p class="insp-day-analysis-text" id="insp-day-analysis-text" aria-live="polite"></p>
    </div>
    <p class="insp-day-analyze" id="insp-day-analyze" hidden><button type="button" data-insp-analyze aria-expanded="false" aria-controls="insp-day-analysis"><span>AI 行程分析</span><i aria-hidden="true"></i></button></p>
    <p class="insp-dialog-error" id="insp-day-note" role="alert"></p>
  </div>`;
  box.querySelector('[data-insp-day-close]').addEventListener('click', () => { if (!dayLanding) box.close(); });
  /* 点遮罩关掉：目标是 dialog 自己而不是内容时，才算点在框外面。 */
  box.addEventListener('click', event => { if (event.target === box && !dayLanding) box.close(); });
  box.addEventListener('cancel', event => { if (dayLanding) event.preventDefault(); });
  /* 关上就把分析收回去：下次打开是另一批人要看，不该带着上一次的天气。 */
  box.addEventListener('close', () => { if (!box.open) setAnalysis(false); });
  /* 「只放这一套」是这一次打开的事，关掉就散。
     不清的话，下一次从卡组点「挑一天」，会莫名只剩上一套的几处，
     而页头那枚写着「挑一天 · 6」。 */
  box.addEventListener('close', () => { if (!box.open) { state.planBatch = null; state.planTitle = ''; } });
  // When several trips share a date, the explicit choice follows the calendar
  // and its confirmation button, so it remains in the user's visual path.
  box.querySelector('#insp-day-cal').append(box.querySelector('#insp-day-list'));
  document.body.append(box);
  return box;
}

/* 弹层里选中的日子，键是 `行程id|日期`。
   为什么要多选：挑了 8 处、行程有 3 天，一天一天放就得开关弹层三次，
   而「哪天放哪几处」本来是一件事。 */
const dayPick = new Set();

const dayKeys = planId => [...dayPick]
  .filter(key => key.startsWith(`${planId}|`))
  .map(key => key.slice(planId.length + 1))
  .sort();

/* 均分结果写出来给人看：按下之前就该知道哪天会多一处。
   一个数字都没有的那天写成「—」—— 写「0 处」像出错，写「空着」又太啰嗦。 */
function splitLine(cards, dates, room) {
  const {groups, leftover} = splitAcross(cards, dates, {room});
  const line = groups
    .map(group => `${md(group.date)} ${group.cards.length || '—'}${group.cards.length ? ' 处' : ''}`)
    .join(' · ');
  /* 放不下的要说出来。沉默地少放几处，人要到行程里才发现少了一个。 */
  return `${line}${leftover.length ? `（还有 ${leftover.length} 处这几天排不下）` : ''}`;
}

/* ---------- 这一轮要花多久 ----------
   挑哪天之前，人心里缺的其实是另一个数：这一批塞进一天够不够、会不会一天都在路上。
   量都在本地算（lib/day-budget.js）：停留按类别、距离按坐标直线 —— 不查地图，
   因为这一屏连出发地都还没有，而它只是要判「放不放得下」。
   时间只算「待着」的那部分，不算路上：怎么去这一屏不知道，折进去就等于替他选了走路。
   数字必须说清口径（「大约」「直线」「逛的时间」），这一屏最贵的就是一个没出处的数。 */

/* 分钟说成人话，取整到 5 分钟 —— 「3 小时 33 分」精确得不像估出来的。 */
function spans(minutes) {
  const total = Math.max(0, Math.round(minutes / 5) * 5);
  if (total < 60) return `${total} 分钟`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`;
}

/* 「直线」二字跟着数走，不单独拼 —— 不然「直线 不到 1 公里」里那个空格很碍眼。 */
function kms(km) {
  return `直线 ${kmText(km)}`;
}

/* 这一批占多大地方：几个钟头、多少公里、缺什么、哪一段该打车。
   以前它是纸最上面那两行，弹层一打开就先看两行数、日历被压到下半截。
   现在只有「AI 行程分析」摊开时才用得上 —— 数还是本地算的（lib/day-budget.js），
   模型只是拿它去说一句判断。 */
function budgetFacts(days = 1) {
  const cards = dayCards();
  if (!cards.length) return null;
  const items = cards.map(card => {
    const place = dayPlace(card);
    return {
      kind: place.category,
      location: place.location,
      name: place.name,
      /* 「景区」按插画那一套类别判（公园、寺庙、山里、湖边、街巷）。
         行程那五类分不出来 —— 公园和书店在那边都是 activity。 */
      scenic: SCENIC_ARTS.has(card.art)
    };
  });
  const result = dayBudget(items, {days});
  const blind = result.lost === result.stops;

  /* 量出来的那一行。只报「逛的时间」，不报「含路上」——
     怎么去这一屏不知道，按步速折一个总时长，等于替他选了走路。 */
  const facts = [`逛的时间大约 ${spans(result.stay)}`];
  /* 一处、或者全都没坐标：没有第二段路可算，就不摆一个 0 公里的数。 */
  if (!blind && result.km > 0 && !result.lost) facts.push(kms(result.km));
  else if (!blind && result.km > 0) facts.push(`${kms(result.km)}，${result.lost} 处没坐标没算进去`);
  /* 有坐标的算得准、没坐标的算不全：把漏掉的那几处说出来，不让人以为这个数是整批的。 */
  else if (!blind && result.lost) facts.push(`${result.lost} 处没坐标，路没算`);

  return {
    facts,
    legs: result.legs,
    holes: holesText(result.holes, days),
    /* 一处饭都没有、而且全在公园寺庙山水里 —— 这一趟从早到晚都在景区转。 */
    allScenic: cards.length > 1 && items.every(item => item.scenic)
  };
}

/* 哪一段该打车、整条路怎么走：一句说完，拼法在 lib/travel-mode.js 的 travelBrief。
   这里不再各写一半 —— 以前「走法」（模型说顺序）和「打车」（本地列段落）
   在同一屏上说的是同一趟路，站名出现两遍。 */

/* 判断那半句：交给模型的那份要全给，别再截两条 ——
   六处景点时「走得赶」「要跑 54 公里」会占满两个位置，「没留吃饭」永远轮不到，
   而人真正会吃亏的正是最后那条。 */
function holesText(holes, days) {
  const say = (holes || []).map(hole => {
    /* 只有一处时不说「一天就这一处」：选了几天的时候，它摊在第一天，
       这句话会跟底下「分进 2 天」打架。只说「只有这一处」，两种天数都成立。 */
    if (hole.kind === 'lonely') return '只有这一处，一天空着大半';
    if (hole.kind === 'loose') return `还有 ${hole.n} 天是空的`;
    if (hole.kind === 'packed') return days > 1 ? `每天 ${hole.n} 处，走得赶` : `${hole.n} 处挤在一天，走得赶`;
    if (hole.kind === 'sprawl') return `一天要跑 ${hole.km} 公里`;
    if (hole.kind === 'meal') return '中间没留吃饭';
    return '';
  }).filter(Boolean);
  return say;
}

/* ---------- 天气、假期、走法 ----------
   这一批是「外面这几天什么情况」，得去查。查不到的就不说，不留「暂无数据」。

   查到的这几行，会连同本地算的时长距离一起交给模型（见 paintAnalysis）：
   模型看到的和界面上摆着的是同一份，所以它嘴里的天气、省下的公里数，
   人当场核得对得上。查得到的事本来不该让模型复述，但「这天要不要换个走法」
   是要连起来看的 —— 它负责连，数字一个都不许它自己算。 */

/* WMO 天气代码 → 一个词。挑的都是「要不要带伞、穿多少」用得上的那几档，
   不区分「小毛毛雨」和「零星阵雨」—— 对出门的人来说，那是同一件事。 */
function weatherWord(code) {
  if (code == null) return '';
  if (code === 0) return '晴';
  if (code <= 2) return '多云';
  if (code === 3) return '阴';
  if (code === 45 || code === 48) return '有雾';
  if ([51, 53, 55, 56, 57].includes(code)) return '小雨';
  if ([61, 63, 65, 66, 67].includes(code)) return '有雨';
  if ([80, 81, 82].includes(code)) return '阵雨';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '有雪';
  if (code >= 95) return '雷雨';
  return '';
}

/* 这一批地方在哪座城。同城的取第一个带坐标的点 —— 城市级预报，同一座城问一次就够。
   spread = 城市不止一座（那天气行要写明按哪座城报的）。 */
function briefPoint(cards) {
  const tally = new Map();
  cards.forEach(card => { if (card.city) tally.set(card.city, (tally.get(card.city) || 0) + 1); });
  let city = '';
  let most = 0;
  tally.forEach((n, name) => { if (n > most) { most = n; city = name; } });
  const card = cards.find(item => (!city || item.city === city) && String(item.location || '').includes(','));
  const spread = [...new Set(cards.map(item => item.city).filter(Boolean))].length > 1;
  if (!card) return {city, point: null, spread};
  const [lng, lat] = String(card.location).split(',').map(Number);
  return {city, point: Number.isFinite(lng) && Number.isFinite(lat) ? {lat, lng} : null, spread};
}

/* 一行天气。只报选中的那几天里查得到的：7 天之外的那几天不硬凑，
   单独说一句「还报不准」——比给一个看着很确定的数诚实。
   city 只在「这一批跨了城」时传进来：那时说「11-05 阴」等于没说清是哪儿的阴。 */
function weatherLine(dates, weather, city = '') {
  if (!weather || weather.status !== 'ready' || !Array.isArray(weather.days) || !weather.days.length) return '';
  const byDate = new Map(weather.days.map(day => [day.date, day]));
  const known = dates.map(date => byDate.get(date)).filter(Boolean);
  const where = city ? `${city}的预报：` : '';
  if (!known.length) {
    const last = weather.days[weather.days.length - 1];
    return last ? `${where}${md(dates[0])} 这几天离得还远，${md(last.date)} 前后才报得准。` : '';
  }
  const shown = known.slice(0, 2).map(day => {
    const word = weatherWord(day.code);
    const span = day.low != null && day.high != null ? `${Math.round(day.low)}–${Math.round(day.high)}°` : '';
    return [md(day.date), word, span].filter(Boolean).join(' ');
  });
  const rainy = known.some(day => (day.rain ?? 0) >= 60 || [61, 63, 65, 80, 81, 82, 95, 96, 99].includes(day.code));
  const more = known.length > shown.length ? ` 等 ${known.length} 天` : '';
  const miss = known.length < dates.length ? `（还有 ${dates.length - known.length} 天太远，查不到）` : '';
  return `${where}${shown.join('、')}${more}${rainy ? '，多半要带伞' : ''}${miss}。`;
}

/* 一行假期。人流那句话必须带「通常」—— 它是常识，不是查到的客流数。
   写成「预计拥堵指数 8.2」就成了另一回事了。 */
function holidayLine(holidays) {
  if (!holidays) return '';
  const parts = [];
  const span = (holidays.spans || [])[0];
  if (span) {
    const range = span.from === span.to ? md(span.from) : `${md(span.from)} 到 ${md(span.to)}`;
    parts.push(`这几天在${span.name}里（${range}，共 ${span.length} 天）`);
    /* 头两天和后一天最挤 —— 大家都挑这时候出门、也都赶着回来。 */
    if (span.at <= 2 && span.length >= 3) parts.push('头两天景点通常最挤，能早就早');
    else if (span.at >= span.length) parts.push('最后一天往回赶的人多，路上通常更慢');
  }
  const work = (holidays.workdays || [])[0];
  if (work) parts.push(`${md(work.date)} 是${work.name}的调休上班日`);
  if (!parts.length) return '';
  /* 只有「调休上班」时不该说「这几天」：那一天根本不是玩的日子。 */
  return span ? `${parts.join('，')}。` : `${parts.join('，')}。`;
}

/* 顺序值不值得换：orderHint 给最省走法和能省几公里，省不到门槛就是 null。
   取一次就够了 —— 「行程」那一条和喂给模型的那份清单用的是同一份数。 */
const routeHint = cards => orderHint((cards || []).map(card => ({name: card.name, location: card.location})));

/* ---------- AI 行程分析 ----------
   收着的时候只是右下角一行字。点开才去查天气、才问模型 ——
   一打开弹层就查，等于每次「挑一天」都先花掉一次调用，而多数人只是想放两天。
   选中的日子变了要重算，但连着点几下不能发好几条：等手停下来再说（delay）。 */
let analysisOpen = false;
let analysisTimer = 0;
let analysisToken = 0;
const analysisCache = new Map();

/* 同一批人、同样这几天：问过就不再问。来回切日子不该重复付钱。 */
const analysisKey = (cards, dates) => `${dates.join(',')}|${cards.map(card => `${card.id || card.name}@${card.location || ''}`).join('|')}`;

/* 现在是哪几天。弹层里有两处能选日子，认正在用的那一处：
   列出已有行程时是那几枚日期（dayPick），摊开日历时是日历里勾的（dayCal）。
   只认 dayPick 的话，从日历上选的这几天会被当成「还没选日子」—— 明明纸下面
   已经写着「这 3 处都进 11-06 这一天」，上面却说查不到天气。 */
function pickedDates() {
  const cal = document.getElementById('insp-day-cal');
  const visible = Boolean(cal && !cal.hidden);
  const list = visible
    ? (dayCal ? dayCal.state().dates || [] : [])
    : [...dayPick].map(key => key.split('|')[1]);
  return [...new Set(list)].filter(Boolean).sort();
}

function setAnalysis(open) {
  analysisOpen = Boolean(open);
  const row = document.getElementById('insp-day-analyze');
  const button = row?.querySelector('[data-insp-analyze]');
  if (button) {
    button.setAttribute('aria-expanded', analysisOpen ? 'true' : 'false');
    const label = button.querySelector('span');
    if (label) label.textContent = analysisOpen ? '收起分析' : 'AI 行程分析';
  }
  const box = document.getElementById('insp-day-analysis');
  if (box && !analysisOpen) box.hidden = true;
  analysisToken += 1;
  clearTimeout(analysisTimer);
}

async function paintAnalysis({delay = 0} = {}) {
  const row = document.getElementById('insp-day-analyze');
  const box = document.getElementById('insp-day-analysis');
  const factsBox = document.getElementById('insp-day-analysis-facts');
  const pointsBox = document.getElementById('insp-day-points');
  const textBox = document.getElementById('insp-day-analysis-text');
  if (!row || !box) return;
  clearTimeout(analysisTimer);
  /* 每进来一次就作废上一轮：日子变了，慢回来那条不能盖掉新的。 */
  analysisToken += 1;
  const token = analysisToken;

  const cards = dayCards();
  /* 一处都没挑，就没有可分析的东西 —— 这一枚也不该露出来。 */
  row.hidden = !cards.length;
  if (!cards.length) {
    setAnalysis(false);
    return;
  }
  if (!analysisOpen) {
    box.hidden = true;
    return;
  }
  if (delay) {
    analysisTimer = setTimeout(() => paintAnalysis(), delay);
    return;
  }

  const dates = pickedDates();
  const days = Math.max(1, dates.length || 1);
  const budget = budgetFacts(days);
  const hint = routeHint(cards);
  /* 这一批跨了城，天气就得点名是哪座城的 —— 不说的话，
     「杭州 11-05 阴」会被当成广州那两处也是阴。 */
  const {city, point, spread} = briefPoint(cards);
  let weatherText = '';
  let holidayText = '';

  /* 那一天挤不挤：假期表里查得到，周末从日期上就看得出来。
     景区门口堵不堵只跟这个有关，跟「走路还是打车」无关。 */
  const crowded = () => Boolean(holidayText)
    || dates.some(date => [0, 6].includes(new Date(`${date}T12:00:00+08:00`).getDay()));

  /* 一份纸上的东西，分三层：最上面那行是量出来、查出来的数（口径在那儿），
     中间是一列带标签的短句，最下面只剩「正在查」「没查成」这类状态。 */
  const draw = (text, busy, points = []) => {
    if (token !== analysisToken) return;
    const rows = [];
    if (dates.length) {
      /* 天气那句自带句号，拼进「 · 」串里要摘掉 —— 「14–19°。 · 大约」中间那一点很扎眼。 */
      if (weatherText) rows.push(weatherText.replace(/。$/, ''));
    } else {
      /* 不查天气不是省事，是没法查：哪几天都还没定，报哪天的阴晴都是猜的。 */
      rows.push('还没选日子 —— 选了才查得到那几天的天气');
    }
    if (budget?.facts.length) rows.push(budget.facts.join(' · '));
    if (factsBox) {
      factsBox.textContent = rows.join(' · ');
      factsBox.hidden = !rows.length;
    }

    /* 一条一行。本地那条「行程」插在天气后面：先知道这天什么天，
       再知道从哪到哪、哪几段打车，然后才是放不放得下、吃不吃得上饭。 */
    const list = [...points];
    const brief = travelBrief({
      legs: budget?.legs,
      saved: hint?.saved || 0,
      crowded: crowded(),
      holiday: Boolean(holidayText)
    });
    if (brief) {
      const at = list.findIndex(item => item.label === '天气');
      list.splice(at >= 0 ? at + 1 : 0, 0, brief);
    }
    if (pointsBox) {
      pointsBox.innerHTML = '';
      for (const item of list) {
        const line = document.createElement('li');
        /* 标签可能空着（模型忘了起名），那条就只写后半句 —— 不要一个空的加粗位。 */
        if (item.label) {
          const head = document.createElement('b');
          head.textContent = item.label;
          line.append(head);
        }
        const body = document.createElement('span');
        body.textContent = item.text;
        line.append(body);
        pointsBox.append(line);
      }
      pointsBox.hidden = !list.length;
    }

    /* 状态那一句只在没有分条时露出来：结果已经在上面了，
       底下再挂一句「正在分析…」只会让人以为还没完。 */
    if (textBox) {
      const say = list.length && !busy ? '' : text;
      textBox.textContent = say;
      textBox.dataset.busy = busy ? 'true' : 'false';
      textBox.hidden = !say;
    }
  };

  box.hidden = false;
  const capabilities = await checkServices();
  if (token !== analysisToken) return;
  paintService(box,'model');
  if (!capabilities.model) {
    draw('', false);
    return;
  }
  draw(dates.length ? '正在看这几天的天气…' : '正在看这一批怎么走…', true);

  if (point && dates.length) {
    const query = new URLSearchParams({dates: dates.join(','), lat: String(point.lat), lng: String(point.lng)});
    try {
      const response = await fetch(`/api/trip-brief?${query}`);
      const data = response.ok ? await response.json() : null;
      if (token !== analysisToken) return;
      weatherText = weatherLine(dates, data?.weather, spread ? city : '');
      holidayText = holidayLine(data?.holidays);
    } catch { /* 查不到就不谈天气：少说一句，比给一个猜的数好 */ }
  }

  /* 交给模型的就是下面这几行 —— 和界面上摆着的是同一份，它编不出别的。
     「从哪到哪、怎么过去」不在里面：那是上面那条「行程」本地拼的。
     给了它就会照着复述一遍，而同一屏上不该有两行在说同一条路。 */
  const found = [
    `这一批 ${cards.length} 处：${cards.map(card => card.name).join('、')}`,
    dates.length ? `放进这几天：${dates.map(date => `${md(date)} ${weekdayOf(date)}`).join('、')}` : '还没选日子，按一天算',
    dates.length ? (weatherText ? `那几天：${weatherText}` : '那几天的天气查不到') : '',
    holidayText ? `假期：${holidayText}` : (crowded() && dates.length ? '这几天里有周末' : ''),
    budget ? `这一批：${budget.facts.join(' · ')}` : '',
    budget?.allScenic ? '这一批全是公园、寺庙、山水这类景点，没有一处是吃饭的地方' : '',
    budget?.holes.length ? `缺什么：${budget.holes.join('；')}` : ''
  ].filter(Boolean);

  const key = analysisKey(cards, dates);
  if (analysisCache.has(key)) {
    const hit = analysisCache.get(key);
    draw(hit.text, false, hit.points);
    return;
  }
  draw('正在分析…', true);
  try {
    const response = await fetch('/api/inspiration/analyze', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({cards: cards.map(card => ({name: card.name})), facts: found})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || '这次没分析出来，再点一次试试');
    if (token !== analysisToken) return;
    /* 存整份：分条和那段兜底的话都要留着，切回来时不用再问一次模型。 */
    const saved = {text: String(data.text || ''), points: Array.isArray(data.points) ? data.points : []};
    analysisCache.set(key, saved);
    draw(saved.text, false, saved.points);
  } catch (error) {
    /* 模型没配好也把上面那行数留着：那是本地算的、查的，不靠模型。
       这里不装作分析成功，也不把报错堆成一段技术话。 */
    if (token !== analysisToken) return;
    draw(error.message, true);
  }
}

/* 一个行程那一段的预览行 + 按钮。点一枚日子就重画这一处，
   不整屏重绘 —— 重绘会丢掉焦点，键盘用户点完一枚就找不到自己点到哪了。 */
function paintPick(planId) {
  const dates = dayKeys(planId);
  const cards = dayCards();
  const plan = state.plans.find(item => item.id === planId);
  /* 分析开着的时候跟着眼前选的日子走：日历和「已有的几天」两条路都调，
     只在其中一处调，另一条路上的人会一直看到上一组日子的天气。
     连着点几下先不查，等手停下来（600ms）再发。 */
  paintAnalysis({delay: 600});
  /* 每天还剩几个位置：一天封顶 12 项是服务端的硬规矩，分的时候就得按这个来。 */
  const room = dates.map(date => {
    const used = plan?.days?.find(item => item.date === date)?.used ?? 0;
    return Math.max(0, DAY_ROOM - used);
  });
  const line = document.querySelector(`[data-insp-day-split="${planId}"]`);
  const go = document.querySelector(`[data-insp-day-land="${planId}"]`);
  /* 一处都没挑时这一屏不列日子（列的是行程，见 paintOwnTrips）——
     所以这里不会再出现「先记下这几天」那套。真走到这儿也只早退，
     不写「0 处分进 1 天」这种话。 */
  if (!cards.length) return;
  if (line) {
    line.textContent = dates.length > 1
      ? `这 ${cards.length} 处分进 ${dates.length} 天：${splitLine(cards, dates, room)}。`
      : dates.length
        ? `这 ${cards.length} 处都放进 ${md(dates[0])}，排在当天末尾。`
        : '点上面的一天，再按下面的按钮；也可以接连点几天分开排。';
  }
  if (go) {
    go.disabled = !dates.length;
    /* 没选日子时不许按，字就别写「放进这一天」—— 一枚灰着的「放进这一天」
       看着像坏了，而不是「还差一步」。写明它缺的是哪一步。 */
    go.textContent = dates.length > 1 ? `分进这 ${dates.length} 天` : dates.length ? `放进 ${md(dates[0])}` : '先选一天';
  }
}

/* 保留单一日历，普通挑选和 AI 方案都可逐处移出。 */
function paintDayLead() {
  const lead = document.getElementById('insp-day-lead');
  if (!lead) return;
  const cards = dayCards();
  const spread = batchCity(cards).spread;
  lead.hidden = !cards.length;
  const title = state.planBatch && state.planTitle && cards.length ? `<strong>${esc(state.planTitle)}</strong>` : '';
  lead.innerHTML = title + cards.map((card, index) => {
    const name = spread && card.city ? `${card.city} · ${card.name}` : card.name;
    return `<button type="button" data-insp-unpick="${index}" aria-label="从本次安排移出${esc(name)}，保留收藏"><span>${esc(name)}</span>${uiIcon('close')}</button>`;
  }).join('');
}

function paintDays(plans) {
  const list = document.getElementById('insp-day-list');
  const away = document.getElementById('insp-day-away');
  if (list) { list.hidden = true; list.innerHTML = ''; }
  paintDayLead();
  if (away) { away.hidden = true; away.textContent = ''; }
  dayPick.clear();
  paintAnalysis();
  showCal(true, false);
  paintCalSplit();
}

/* 别的城那几趟为什么没列出来。
   不写这一句，日历会凭空冒出来 —— 人刚在别处看见「上海城区」「青岛市」，
   一按就没了，会以为自己刚才看错了。 */
function paintAway({near, away, city, count}) {
  const box = document.getElementById('insp-day-away');
  if (!box) return;
  const cities = [...new Set(away.map(plan => cityKey(plan.city)).filter(Boolean))];
  /* 同城一趟都没有：这一屏只剩「先定日子、再建一趟」，得把这句话说出来，
     否则日历上那枚「去定这几天」没人知道是在建什么。 */
  const none = city && !near.length ? `${city}还没有排着的行程 —— 定下这几天，建一趟新的，这 ${count} 处就排进去。` : '';
  const other = cities.length
    ? `你在${cities.join('、')}那几趟没列：${none ? '不在同一座城' : `和这 ${count} 处不在同一座城`}。`
    : '';
  box.textContent = none + other;
  box.hidden = !none && !other;
}

function paintTrips(trips) {
  const list = document.getElementById('insp-day-list');
  if (!list) return;
  list.innerHTML = trips.map(plan => `<section class="insp-day-trip">
    <h3>${esc(plan.city || '行程')}<small>${plan.dayCount} 天 · ${md(plan.date)} 起</small></h3>
    <div class="insp-day-chips">${plan.days.map(item =>
      `<button type="button" data-insp-day-pick="${esc(plan.id)}|${esc(item.date)}" aria-pressed="false"><b>${md(item.date)}</b><small>${weekdayOf(item.date)} · 第${item.index}天</small></button>`
    ).join('')}</div>
    <p class="insp-day-split" data-insp-day-split="${esc(plan.id)}"></p>
    <p class="insp-day-new"><button type="button" data-insp-day-land="${esc(plan.id)}" disabled>先选一天</button></p>
  </section>`).join('');
  trips.forEach(plan => paintPick(plan.id));
  presetDays(trips);
}

/* 一处没挑时列行程：只要「哪一趟、几天、什么时候」和一扇进去的门。
   这里不放日子芯片 —— 一格一格挑日子是「这一批放进哪天」的说法，
   而他这会儿手上没有一批，要的是先进去，再自己决定哪天加什么。 */
function paintOwnTrips(trips) {
  const list = document.getElementById('insp-day-list');
  if (!list) return;
  dayPick.clear();
  list.innerHTML = trips.map(plan => `<section class="insp-day-trip">
    <h3>${esc(plan.city || '行程')}<small>${plan.dayCount} 天 · ${md(plan.date)} 起</small></h3>
    <p class="insp-day-new"><button type="button" data-insp-day-open="${esc(plan.id)}">进去自己加</button></p>
  </section>`).join('');
}

/* 上一轮已经记下的日子（挑了地方之前先定下的）：打开时替人勾上。
   不勾的话，人挑完地方回来打开，会看到一个空白的日期表 —— 而日子明明已经定过了。
   只认还在的行程、还没过去的日子，别的照常从空开始。 */
function presetDays(trips) {
  const saved = savedDay();
  if (!saved?.planId) return;
  const plan = trips.find(item => item.id === saved.planId);
  if (!plan) return;
  const dates = Array.isArray(saved.dates) && saved.dates.length ? saved.dates : (saved.date ? [saved.date] : []);
  const hit = dates.filter(date => plan.days.some(day => day.date === date));
  if (!hit.length) return;
  hit.forEach(date => dayPick.add(`${plan.id}|${date}`));
  document.querySelectorAll(`[data-insp-day-pick^="${plan.id}|"]`).forEach(item => {
    item.setAttribute('aria-pressed', dayPick.has(item.dataset.inspDayPick) ? 'true' : 'false');
  });
  paintPick(plan.id);
}

/* 日历是同一套（/date-calendar.js）：它带「灵活出行」，勾上就能挑不连续的几天。
   只在真用到时才建 —— 建一次就把自己画进 host，早建等于白画一遍。 */
let dayCal = null;
let calOpen = false;
let dayPlansReady = false;
let dayPlansFailed = false;
let dayPickerVersion = 0;
let dayLanding = false;
let dayMulti = false;

function ensureCalendar() {
  if (dayCal) return dayCal;
  const host = document.getElementById('insp-day-cal-host');
  if (!host) return null;
  dayCal = createDateCalendar(host, {today: beijingToday, empty: true, single: true, onChange: () => paintCalSplit()});
  return dayCal;
}

/* open = 日历露出来；trips = 上面有没有「已有的这几天」。
   两条路不同时摊开：摆着现成的日子，底下又一张月历和另一枚「去定」，
   人会不知道该按哪一个；而先按的那个把这一批带走了就回不来。
   收着的时候那行小字问「要去别处？」，摊开之后它变成回来的路。 */
function showCal(open, trips) {
  const box = document.getElementById('insp-day-cal');
  const other = document.getElementById('insp-day-other');
  const list = document.getElementById('insp-day-list');
  if (!box) return;
  if (open) ensureCalendar();
  box.hidden = !open;
  /* 没有行程时 list 里那句「还没有待出发的行程」要留着 —— 它才是这一屏的说明。 */
  if (list) list.hidden = Boolean(open && trips);
  if (other) {
    /* 一处还没挑时不给「另挑几天」：那时摊开日历只能另建一趟行程，
       而这一批还没有东西可放 —— 多出来的那趟纯属多余。先记日子就够了。 */
    other.hidden = !trips || !dayCards().length;
    const toggle = other.querySelector('button');
    if (toggle) toggle.textContent = open ? '还是放回这几天' : '要去别处？另挑几天';
  }
}

/* 选定几天之后，先算出这一批怎么分 —— 按「去定这几天」之前就该看得见，
   不然到了建行程那边才知道 8 处全挤在第一天。 */
function dayMatches(date, cards) {
  const dates = Array.isArray(date) ? date : [date];
  const place = batchCity(cards);
  return openDays(state.plans || []).filter(plan =>
    dates.every(date => plan.days.some(day => day.date === date)) &&
    (!place.city || place.spread || !plan.city || cityKey(plan.city) === place.city));
}

function paintCalSplit() {
  const line = document.getElementById('insp-day-new-split');
  const go = document.querySelector('[data-insp-new-day]');
  const list = document.getElementById('insp-day-list');
  if (!line) return;
  const dates = dayCal?.state().dates || [], date = dates[0], cards = dayCards();
  if (list) { list.hidden = true; list.innerHTML = ''; }
  delete line.dataset.bad;
  const matches = date && cards.length && dayPlansReady ? dayMatches(dates, cards) : [];
  const target = matches[0];
  const names = target?.places?.filter(place => place.t === date).slice(0, 3).map(place => place.n).filter(Boolean) || [];
  line.textContent = !date || !cards.length || !dayPlansReady ? '' : matches.length === 1
    ? `${[target.city, target.title].filter(Boolean).join(' · ') || '行程'} · 已有 ${target.startTime || '时间未定'} ${names.join('、') || '当天还没有地点'}${target.hasPendingEdit ? ' · 继续编辑' : target.status === 'draft' ? ' · 草稿' : ''}`
    : matches.length ? `${dates.length>1?'这几天':'这一天'}有多个行程，下一步选择要加入的行程。` : cards.length > 6
      ? `${dates.length>1?'这几天':'这一天'}没有匹配的行程，将新建行程并带入前 6 处；其余 ${cards.length - 6} 处仍留在灵感里。`
      : `${dates.length>1?'这几天':'这一天'}没有匹配的行程，将新建行程。`;
  if (dates.length > 1 && cards.length && dayPlansReady) {
    const room = dates.map(d => Math.max(0, DAY_ROOM - (target?.places || []).filter(p => p.t === d).length));
    if(matches.length>1)line.textContent = `已选 ${dates.length} 天，请选择行程；分配为预估，重复地点以提交时核对为准。`;
    else {const distribution = splitLine(matches.length ? cards : cards.slice(0,6), dates, room);
     line.textContent = `${matches.length ? '预计分配' : '新行程预计分配'}：${distribution}。${matches.length?'重复地点以提交时核对为准。':''}${line.textContent}`;}
  } else if (dates.length > 1 && !cards.length) line.textContent = `已选 ${dates.length} 天，挑好地点后再安排。`;
  if (line.textContent && batchCity(cards).spread) {
    line.textContent = `不同城市 · ${[...new Set(cards.map(c => c.city).filter(Boolean))].join('、')}。${line.textContent}`;
  }
  if (go && !dayPlansReady && dayPlansFailed && cards.length) {
    go.disabled = false;
    go.textContent = '重新读取行程';
  } else if (go) {
    go.disabled = !date || (cards.length > 0 && !dayPlansReady);
    const selected = dates.length > 1 ? `所选 ${dates.length} 天` : date ? `${Number(date.slice(5,7))} 月 ${Number(date.slice(8,10))} 日` : '';
    go.textContent = !date ? '先选择日期' : !cards.length ? '确定日期' : !dayPlansReady ? '正在读取行程'
      : matches.length === 1 ? `将 ${cards.length} 处加入 ${selected}`
      : matches.length > 1 ? `为 ${cards.length} 处选择行程` : `新建行程并加入 ${Math.min(6,cards.length)} 处`;
  }
  paintAnalysis({delay: 600});
}

/* cards 可选：问 AI 那一套「按这套挑一天」会把这一套的几处交进来。
   不传就是老路 —— 这一轮划过的全部。两条路进的是同一张纸，
   分日子、分法、落地、AI 行程分析全都只有一份。
   title 只是那一套的名字（「安静待着」），用来在弹层最上面交代一句
   带进来的是什么 —— 从对话切过来的人，背后没有卡组可看。 */
async function openDayPicker(cards = null, title = '', brief = []) {
  const box = dayDialog();
  box.querySelector('.insp-day-brief')?.remove();
  if (Array.isArray(brief) && brief.length && cards?.length) {
    const label=document.createElement('label'), toggle=document.createElement('input');
    label.className='insp-day-brief';
    toggle.type='checkbox'; toggle.checked=true;
    toggle.value=brief.join('、');
    label.append(toggle, '仅这次参考 · '+toggle.value);
    box.querySelector('#insp-day-cal-host').before(label);
  }
  const version = ++dayPickerVersion;
  const note = box.querySelector('#insp-day-note');
  if (note) note.textContent = '';
  state.planBatch = Array.isArray(cards) && cards.length ? [...cards] : null;
  state.planTitle = state.planBatch ? String(title || '') : '';
  state.dayRemoved = [];
  paintRemoved();
  /* 每次打开都从「收着的日历」开始：上次展开过，不代表这一批也要另起一趟。 */
  calOpen = true;
  /* 上一次那份分析跟着收回：关掉再打开，人要看的是这一批、这几天。 */
  setAnalysis(false);
  dayPlansReady = false;
  dayPlansFailed = false;
  paintDays([]);
  dayMulti = false; dayCal?.clear(); dayCal?.setMulti(false);
  const multi = box.querySelector('[data-insp-multi]');if(multi){multi.setAttribute('aria-pressed','false');multi.textContent='选多天';}
  const remembered = savedDay();
  const rememberedDates = (remembered?.dates || (remembered?.date ? [remembered.date] : [])).filter(d=>d>=beijingToday()).sort();
  const rememberedDate = rememberedDates[0];
  if (rememberedDates.length>1){dayMulti=true;dayCal?.setMulti(true);if(multi){multi.setAttribute('aria-pressed','true');multi.textContent='切回单日';}}
  if (rememberedDate) dayCal?.set(rememberedDates.length>1?{date:rememberedDate,endDate:rememberedDates.at(-1),dateMode:'flexible',selectedDates:rememberedDates}:{date: rememberedDate, endDate: rememberedDate});
  else dayCal?.clear();
  box.showModal();
  box.querySelector('#insp-day-cal [aria-current="date"]')?.focus({preventScroll: true});
  // A date can be remembered without reading or creating any itinerary.
  if (dayCards().length) await loadDayPlans(box, version);
}

async function loadDayPlans(box, version) {
  const note = box.querySelector('#insp-day-note');
  note.textContent = '';
  dayPlansFailed = false;
  paintCalSplit();
  try {
    /* 每次打开都重读：另一处刚建好的行程，这边不该还是旧的。 */
    const response = await fetch('/api/plans?view=edit');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '读不到行程');
    if (version !== dayPickerVersion || !box.open) return;
    state.plans = data.items || [];
    dayPlansReady = true;
    paintCalSplit();
  } catch (error) {
    if (version !== dayPickerVersion || !box.open) return;
    dayPlansFailed = true;
    note.textContent = error.message || '暂时无法读取行程';
    paintCalSplit();
    note.scrollIntoView?.({block:'nearest'});
  }
}

/* 会话只记日期，打开日历时重查最新计划，不会自行写入上一次的行程。 */
const DAY_KEY = 'date-agent-insp-day';
const rememberDay = value => { try { value ? sessionStorage.setItem(DAY_KEY, JSON.stringify(value)) : sessionStorage.removeItem(DAY_KEY); paintDay(); } catch { /* 存不了就只活在这一屏 */ } };
const savedDay = () => { try { return JSON.parse(sessionStorage.getItem(DAY_KEY) || 'null'); } catch { return null; } };

async function fetchPlan(id) {
  const response = await fetch(`/api/plans/${id}`);
  const plan = await response.json();
  if (!response.ok) throw new Error(plan.error || '读不到这条行程');
  // 旧行程只有 stops。和服务端 workspaceFromPlan 同一套日期，先在内存中核对容量与重复项。
  if (!plan.workspace && plan.request?.date && Array.isArray(plan.stops)) {
    const days = tripDates(plan.request).map(date => ({date, items: []}));
    const pool = [];
    for (const stop of plan.stops) {
      const date = stop.place?.category === 'lodging' ? stop.place.checkIn : stop.date ||
        tripDate(plan.request.date, Math.floor(Number(String(stop.begin).split(':')[0]) / 24) || 0);
      if (stop.place) (days.find(day => day.date === date)?.items || pool).push(stop.place);
    }
    plan.workspace = {days,pool};
  }
  return plan;
}

/* 一批并进去。409 是版本过期（别的窗口刚改过）—— 重读一次、拿新版本再放一遍，
   只重试一次：两条标签页互相顶着时，多试几遍只是把同一件事撞得更久。 */
async function addBatch(planId, date, batch, version, attempt = 0, outingBrief) {
  const response = await fetch(`/api/plans/${planId}/edit`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({type: 'workspace', action: 'addMany', date, value: batch, version, outingBrief})
  });
  const data = await response.json();
  if (response.ok) return data;
  if (response.status === 409 && !attempt) {
    const latest = await fetchPlan(planId);
    return addBatch(planId, date, batch, latest.version, 1, outingBrief);
  }
  throw new Error(data.error || '没放进这天');
}

/* 整批落进某一天，落完直接进行程编辑页 ——
   时间和地点在这两下里都定完了，留在这页没有下一步可做。
   一次 addMany 而不是逐张 add：逐张会把整趟行程重排 N 遍，高德的路况也要重查 N 遍。
   服务端一次最多收 12 处、一天封顶 12 项，所以按 12 切；放不下的照实说，不悄悄丢。 */
/* 整批落进选中的几天，落完直接进行程编辑页 ——
   时间和地点在这两下里都定完了，留在这页没有下一步可做。
   一次 addMany 而不是逐张 add：逐张会把整趟行程重排 N 遍，高德的路况也要重查 N 遍。
   服务端当天封顶 12 项，所以分的时候先按每天剩下的位置算，放不下的照实说，不悄悄丢。

   只选一天时它跟以前一样：全放进那天、排在末尾。选了几天就按顺序均分
   （见 lib/day-split.js）—— 分得对不对人不一定认，所以分完直接开编辑页让他调，
   而不是在这儿再问他「想怎么分」。 */
async function landDays(planId, picked) {
  const box = document.querySelector('dialog.insp-day-dialog');
  const note = box?.querySelector('#insp-day-note');
  const cards = dayCards();
  const dates = [...new Set(picked || [])].filter(Boolean).sort();
  if (!cards.length || !dates.length || dayLanding) return;
  const brief=box?.querySelector('.insp-day-brief input:checked')?.value?.split('、');
  dayLanding = true;

  const buttons = [...(box?.querySelectorAll('button') ?? [])];
  const disabledBefore = new Map(buttons.map(button => [button, button.disabled]));
  buttons.forEach(button => { button.disabled = true; });
  if (note) note.textContent = dates.length > 1 ? `正在分进这 ${dates.length} 天…` : '正在放进这一天…';

  const places = cards.map(dayPlace);
  const landed = [], landedPlaces = [];
  let pending = null, knownBefore = new Set(), requested = [];
  // Remove only cards confirmed in the server's returned workspace. This is
  // also used when a later day fails, so retry cannot re-submit earlier work.
  function releaseLanded() {
    const landedKeys = new Set();
    for (const place of landedPlaces) {
      const index = places.indexOf(place);
      const card = index >= 0 ? cards[index] : null;
      if (card) landedKeys.add(card.id || card.name);
    }
    state.liked = state.liked.filter(key => !landedKeys.has(key));
    for (const key of landedKeys) likedCache.delete(key);
    for (const book of [deckLocal, deckOnline]) {
      const gone = [...landedKeys].filter(key => book.seen.has(key)).length;
      book.kept = Math.max(0, book.kept - gone);
      if (book.stop) book.stop = '';
      book.asked = false;
    }
    if (state.planBatch?.length) state.planBatch = state.planBatch.filter(card => !landedKeys.has(card.id || card.name));
    paintDayLead();
    if (landedPlaces.length) {
      for (const book of [deckLocal, deckOnline]) if (landedKeys.has(book.receipt?.key)) book.receipt = null;
      mountInspiration();
      paintDay();
    }
  }
  function recordLanded(date, index, batch, workspace) {
    const items = (workspace?.days || []).find(item => item.date === date)?.items || [];
    const present = new Set(items.map(item => item.id));
    const confirmed = [];
    for (const place of batch) {
      if (!present.has(place.id) || knownBefore.has(place.id)) continue;
      knownBefore.add(place.id); confirmed.push(place); landedPlaces.push(place);
    }
    if (confirmed.length) landed.push({date, index, count: confirmed.length, after: items.length});
  }
  try {
    const plan = await fetchPlan(planId);
    const days = plan.workspace?.days || [];
    const at = date => days.findIndex(item => item.date === date);
    if (dates.some(date => at(date) < 0)) throw new Error('这几天已经不在这条行程里了');
    /* 服务端往一天里加东西时，是拿**整趟**去重的（同一处不该在一趟里出现两次），
       所以「已在别天」和「已在这天」都得先算出来，否则落地 0 处会被说成「这天满了」。 */
    const inTrip = new Set([...(plan.workspace?.pool || []), ...days.flatMap(item => item.items || [])].map(item => item.id));
    knownBefore = new Set(inTrip);
    const fresh = places.filter(place => !inTrip.has(place.id));
    requested = fresh;
    const already = places.length - fresh.length;
    const room = dates.map(date => Math.max(0, DAY_ROOM - days[at(date)].items.length));
    const {groups} = splitAcross(fresh, dates, {room});

    let version = plan.version;
    /* 真进去了的那几处。服务端是顺着加的，所以一组里进了 N 个就是前 N 个 ——
       只有它们该从「想去的地方」交出去，那天满了、没排上的还得留着。 */
    for (const group of groups) {
      if (!group.cards.length) continue;
      const index = at(group.date);
      for (let i = 0; i < group.cards.length; i += 12) {
        const batch = group.cards.slice(i, i + 12);
        pending = {date: group.date, index, batch};
        const data = await addBatch(planId, group.date, batch, version, 0, brief);
        if (!Array.isArray(data.workspace?.days)) throw new Error('无法确认加入结果');
        version = data.version ?? version;
        recordLanded(group.date, index, batch, data.workspace);
        pending = null;
      }
    }
    const total = landed.reduce((sum, item) => sum + item.count, 0);
    const over = fresh.length - total;
    if (!total) throw new Error(already === places.length ? '这些地点已在这趟行程中，没有重复添加。' : room.every(n => n === 0) ? '这些日期没有剩余位置，所选地点还留在灵感里。' : '这次没有新增地点，所选地点还留在灵感里。');

    /* 只交出真正排进去的那几张。
       以前这里是把 state.liked 整个清空 —— 那时「挑一天」放进的是这一轮划过的全部，
       清空恰好对。现在多了一条路：问 AI 之后只放它那一套的几处，
       划过的其余几张还在货架上等着，一起清掉它们就没了。 */
    releaseLanded();
    buttons.forEach(button => { button.disabled = disabledBefore.get(button); });
    box?.close();
    rememberDay(null);
    render();

    const missing = landedPlaces.filter(place => !place.location).length;
    /* 一句里只说一件事：分进几处，或者放进哪一天。混在一起会读成
       「11-06 1 处放进去 3 处」这种前半截一个意思、后半截又一个意思的句子。 */
    const where = dates.length > 1
      ? landed.map(item => `${md(item.date)} ${item.count} 处`).join(' · ')
      : `${md(dates[0])} · 第${(landed[0]?.index ?? at(dates[0])) + 1}天`;
    /* 三种「没进去」要说成三句话：已经在这趟里（跳过是对的）、这天满了（要挪走）、
       别的什么（不该走到这里，但别报成满）。 */
    toast(total
      ? `${dates.length > 1 ? `分进 ${dates.length} 天：${where}` : `${where}放进 ${total} 处`}${missing ? `；其中 ${missing} 处没有坐标，排的时候要自己选点` : ''}${over > 0 ? `；还有 ${over} 处未加入，仍留在灵感里` : ''}`
      : already ? `${md(dates[0])}这趟里本来就有这几处，没有再放一遍` : `这几天都已经排满了，先挪走几项再放`);

    /* 交给 app.js 开那条行程的编辑页：这一页不知道编辑页怎么进，
       也不该知道 —— 它只把「落到哪条行程的哪天、落了哪几处」说出来。
       带上第一处的 id，那边才能切到这天并滚到那儿：新加的排在末尾，
       不滚过去只看得到原来排在前面的几项。 */
    const first = landed.find(item => item.count) || landed[0];
    window.dispatchEvent(new CustomEvent('inspiration-day-landed', {detail: {planId, date: first?.date || dates[0], placeId: landedPlaces[0]?.id || ''}}));
  } catch (error) {
    // A failed response can arrive after the server committed. Re-read before
    // describing the result; if that also fails, keep the uncertain cards.
    let uncertain = false;
    if (pending) {
      try {
        const latest = await fetchPlan(planId);
        if (!Array.isArray(latest.workspace?.days)) throw new Error('无法确认加入结果');
        recordLanded(pending.date, pending.index, pending.batch, latest.workspace);
        const summary = state.plans?.find(item => item.id === planId);
        if (summary && latest.workspace?.days) {
          summary.places = latest.workspace.days.flatMap(day => (day.items || []).map(place => ({n: place.name || '', t: day.date})));
        }
      } catch { uncertain = true; }
    }
    if (landedPlaces.length) releaseLanded();
    buttons.forEach(button => { button.disabled = disabledBefore.get(button); });
    if (landedPlaces.length) paintCalSplit();
    if (note) {
      const success = landed.length ? `已在行程中：${landed.map(item => `${md(item.date)} ${item.count}处`).join('、')}。` : '';
      const allConfirmed = !uncertain && requested.length > 0 && requested.every(place => landedPlaces.includes(place));
      note.textContent = uncertain
        ? `${success}部分结果暂时无法确认，请先查看行程再重试。未确认的地点仍保留。`
        : allConfirmed
          ? `${success}已核实所选地点均已加入，可查看行程。`
          : `${success}${error.message || '未能全部加入'}；尚未加入的地点仍保留。重试会重新分配，请先查看预览。`;
      note.scrollIntoView?.({block:'nearest'});
    }
  } finally {
    dayLanding = false;
  }
}

/* 落地之后只更新本次待加入的选择。收藏由服务器按已确认行程识别去向。 */
/* 建行程时只移除服务端确认收到的灵感卡；其余卡继续留在这一轮。 */
window.addEventListener('inspiration-new-plan-created', event => {
  const keys = new Set(Array.isArray(event.detail?.keys) ? event.detail.keys : []);
  if (!keys.size) return;
  const cards = [...keys].map(key => likedCache.get(key) || findCard(key)).filter(Boolean);
  state.liked = state.liked.filter(key => !keys.has(key));
  for (const key of keys) likedCache.delete(key);
  for (const book of [deckLocal, deckOnline]) {
    const gone = [...keys].filter(key => book.seen.has(key)).length;
    book.kept = Math.max(0, book.kept - gone);
    if (book.stop) book.stop = '';
    book.asked = false;
  }
  if (state.planBatch?.length) state.planBatch = state.planBatch.filter(card => !keys.has(card.id || card.name));
  if (cards.length) {
    for (const book of [deckLocal, deckOnline]) if (keys.has(book.receipt?.key)) book.receipt = null;
    mountInspiration();
  }
  paintDay();
});

/* 在「想去的地方」移入、移出本次行程。会话中只记收藏 ID 和排程所需标识。
   名称、地址、理由从本地收藏重新读取。已删、已安排和去过的不会被重新选中。 */
const SELECTION_KEY = 'date-agent-insp-selection';
let selectionLoaded = false;

function persistSelection() {
  if (!selectionLoaded) return;
  const records = likedCards().filter(card => card.wishId).map(({wishId, id, art, mealPeriod}) => ({wishId, id, art, mealPeriod}));
  syncWishPicks(records.map(record => record.wishId));
  try {
    if (records.length) sessionStorage.setItem(SELECTION_KEY, JSON.stringify(records));
    else sessionStorage.removeItem(SELECTION_KEY);
  } catch { /* 禁用存储时仍可从收藏列表重新选入 */ }
}

function selectWish(item, original = {}) {
  if (likedCards().some(card => card.wishId === item.id)) return false;
  const local = [...state.wall, ...state.packs.flatMap(pack => pack.items)].find(card =>
    item.placeId && card.placeId ? item.placeId === card.placeId : item.name === card.name && cityKey(item.city) === cityKey(card.city));
  const card = {
    ...item, wishId: item.id, source: item.shelf || 'local',
    id: original.id || local?.id || `wish-${item.id}`,
    art: original.art || local?.art || ({dinner:'food', coffee:'coffee', cafe:'coffee', walk:'street', exhibition:'museum'}[item.category] || 'other'),
    mealPeriod: original.mealPeriod || local?.mealPeriod, blurb: item.reason || original.blurb || ''
  };
  if (state.liked.includes(card.id)) card.id = `wish-${item.id}`;
  state.liked.push(card.id);
  likedCache.set(card.id, card);
  return true;
}

function removePick(card) {
  const key = deckKey(card);
  state.liked = state.liked.filter(id => id !== key);
  likedCache.delete(key);
  for (const book of [deckLocal, deckOnline]) {
    if (book.receipt?.id === card.wishId) book.receipt = null;
    if (book.seen.has(key)) book.kept = Math.max(0, book.kept - 1);
    book.stop = '';
  }
}

window.addEventListener('inspiration-wishes-loaded', event => {
  const available = new Map(event.detail.open.map(item => [item.id, item]));
  if (!selectionLoaded) {
    selectionLoaded = true;
    try {
      const refs = JSON.parse(sessionStorage.getItem(SELECTION_KEY) || '[]');
      for (const ref of refs) {
        if (available.has(ref.wishId)) selectWish(available.get(ref.wishId), ref);
      }
    } catch { /* 收藏仍在，损坏的临时选择不自动恢复 */ }
  }
  const stale = likedCards().filter(card => !available.has(card.wishId));
  stale.forEach(removePick);
  if (stale.length && deckPool().length && !$('insp-deck')?.hidden) paintDeck();
  paintDay();
});

window.addEventListener('inspiration-wish-pick', event => {
  const item = event.detail.item;
  const card = likedCards().find(card => card.wishId === item.id);
  if (card) removePick(card);
  else selectWish(item);
  paintDay();
  if (!$('insp-deck')?.hidden && deckPool().length) paintDeck();
});

function paintRemoved() {
  const row = $('insp-day-removed');
  if (!row) return;
  const last = state.dayRemoved?.at(-1);
  row.hidden = !last;
  row.innerHTML = last ? `<button type="button" data-insp-restore>${uiIcon('add')}加回${esc(last.card.name)}</button>` : '';
}

function restoreDayPick() {
  if (dayLanding) return;
  const removed = state.dayRemoved?.pop();
  if (!removed) return;
  const {card, index} = removed;
  if (state.planBatch) state.planBatch.splice(index, 0, card);
  else if (!state.liked.includes(deckKey(card))) {
    const key = deckKey(card);
    state.liked.splice(index, 0, key);
    likedCache.set(key, card);
    paintDay();
  }
  paintRemoved();
  paintDayLead();
  paintCalSplit();
  $('insp-day-lead')?.querySelectorAll('button')[Math.min(index, dayCards().length - 1)]?.focus({preventScroll:true});
}

function unpickDay(index) {
  const card = dayCards()[index];
  if (!card || dayLanding) return;
  state.dayRemoved.push({card,index});
  paintRemoved();
  if (state.planBatch) state.planBatch.splice(index, 1);
  else {
    removePick(card);
    paintDay();
    if (deckPool().length) paintDeck();
  }
  paintDayLead();
  paintCalSplit();
  const next = Math.min(index, dayCards().length - 1);
  document.querySelector(next < 0 ? '[data-insp-multi]' : `[data-insp-unpick="${next}"]`)?.focus({preventScroll: true});
}

/* 一天的那种仍然按一天说 —— 问候语一样的道理，说得越具体越不像客气话。 */
const landDay = (planId, date) => landDays(planId, [date]);

async function undoDecision() {
  const book = deck;
  const receipt = book.receipt;
  if (!receipt?.added || book.flying || dayLanding) return;
  const picked = likedCards().find(card => card.wishId === receipt.id);
  if (!picked) return;
  book.flying = true;
  try {
    // 只撤销这一次实际新增的收藏，早先存的地点永不删除。
    if (receipt.created) {
      const response = await fetch(`/api/wishes/${encodeURIComponent(receipt.id)}`, {method: 'DELETE'});
      if (!response.ok) throw new Error();
      applyWishes(await response.json());
    } else removePick(picked);
    if (book.seen.has(receipt.key) && !book.queue.includes(receipt.key)) {
      book.queue.unshift(receipt.key);
      book.done = Math.max(0, book.done - 1);
    }
    book.receipt = null;
    paintDay();
    if (book === deck) {
      paintDeck();
      if (document.body.dataset.view === 'inspiration' && !document.querySelector('dialog[open]')) $('insp-deck')?.querySelector('[data-insp-deck-card]')?.focus({preventScroll:true});
    }
  } catch {
    toast('没能撤销，请重试', 'fail');
  } finally { book.flying = false; }
}

async function decide(verdict, cardEl = document.querySelector('.insp-deck-card')) {
  const book = deck;
  if (book.flying || dayLanding) return;
  const card = deckCards()[0];
  if (!card) return;
  const key = deckKey(card);
  const focus = document.activeElement;
  const restore = focus === cardEl ? '[data-insp-deck-card]' : focus?.matches('[data-insp-yes]') ? '[data-insp-yes]' : focus?.matches('[data-insp-no]') ? '[data-insp-no]' : '';
  book.flying = true;
  const saving = verdict === 'yes' ? wishFromCard(card) : null;
  if (!calm() && cardEl) {
    const sign = verdict === 'yes' ? 1 : -1;
    cardEl.classList.remove('is-back');
    cardEl.style.transition = 'transform .2s ease-in, opacity .2s ease-in';
    cardEl.style.transform = `translate(${sign * 110}%, -3%) rotate(${sign * 10}deg)`;
    cardEl.style.opacity = '.15';
    await sleep(190);
  }
  const result = await saving;
  book.flying = false;
  if (saving && !result) {
    const refocus = restore && focus === document.activeElement && book === deck;
    if (book === deck) paintDeck();
    if (refocus) $('insp-deck')?.querySelector(restore)?.focus({preventScroll: true});
    return;
  }
  // 上传期间可能已换城、换来源。不要让旧卡出队操作带走下一副的第一张。
  const current = book.queue[0] === key;
  if (current) {
    book.queue.shift();
    book.done += 1;
    book.receipt = null;
  }
  if (result) {
    const {id, created, item, data} = result;
    applyWishes(data);
    const added = item && selectWish(item, card);
    if (current) {
      if (added) book.kept += 1;
      const label = !item ? '已安排' : created ? '已收藏' : added ? '已选入' : '已在待加入中 · ';
      book.receipt = {id, key, card, created, added, label};
    }
    paintDay();
  }
  if (!current || book !== deck) return;
  /* 划完这一张，看看够不够排一天（判据在 lib/deck-quota.js）。
     够了就弹一次窗讲清楚「排不下」，关掉之后照常能划 —— 不是停下来问他
     「接着看，还是换一批」，那是个假选择：两个答案他本来都能直接做。
     计数行那句「够排一天了」一直留着，是常驻的旁注，不再承担说明的活。 */
  if (deckStop() === 'enough' && !deck.hinted) {
    deck.hinted = true;
    openDayWarn();
  }
  if (deck.queue.length <= 2 && state.source === 'online') continueOnline();
  const refocus = restore && focus === document.activeElement && document.body.dataset.view === 'inspiration';
  paintDeck();
  if (refocus) {
    const next = $('insp-deck')?.querySelector(restore) || $('insp-deck')?.querySelector('button');
    next?.focus({preventScroll:true});
  }
}

const findCard = key => state.wall.find(card => (card.id || card.name) === key)
  || state.packs.flatMap(pack => pack.items).find(card => (card.id || card.name) === key)
  /* 线上那一批不落库，但「挑一天」要拿得到它 —— 否则刚划的几张在
     likedCards() 里全变成 undefined，一整批只剩本地那几张。 */
  || online.items.find(card => (card.id || card.name) === key);

/* ---------- 粘贴与解析 ---------- */

function dialog() {
  let box = document.querySelector('dialog.insp-review-dialog');
  if (box) return box;
  box = document.createElement('dialog');
  box.className = 'insp-dialog insp-review-dialog';
  box.setAttribute('aria-labelledby', 'insp-review-title');
  box.innerHTML = `<header><h2 id="insp-review-title">选择地点</h2><button type="button" data-insp-close aria-label="关闭" data-ui-dismiss>${uiIcon('close')}</button></header><div class="insp-dialog-body"></div><footer class="insp-review-footer"></footer>`;
  document.body.append(box);
  box.addEventListener('click', event => {
    if (event.target === box) closeReview(box);
  });
  box.addEventListener('cancel', event => {
    if (reviewSave?.writing) event.preventDefault();
    else reviewSave?.controller.abort();
  });
  return box;
}

/* 四个页面复用同一个入口。移动或展开只改变界面，不请求模型、地点或攻略。 */
function quick() {
  return $('insp-quick');
}

function readBox() {
  return document.querySelector('[data-insp-form]');
}

function isQuickOpen() {
  return quick()?.dataset.open === 'true';
}

let quickEntry;
const fish = {box:null};
function activeQuickPanel() {
  if(isQuickOpen()) return readBox();
  return chatBox()?.dataset.open==='true' ? chatBox() : null;
}
function openQuickAction(action, opener=null) {
  quickEntry?.reset();
  if(action==='reader') openReader(opener);
  if(action==='ask') openChat();
  if(activeQuickPanel())fish.box.dataset.logo=action;
}
function prepareFish() {
  if(quickEntry)return;
  fish.box=$('insp-fish');
  if(!fish.box)return;
  quickEntry=bindQuickEntry(fish.box,{
    onSelect:openQuickAction, onDismiss:restQuickEntry, isPanelOpen:activeQuickPanel
  });
  $('insp-quick').querySelector('[data-insp-reader-close]').addEventListener('click',closeReader);
  $('insp-quick').querySelector('[data-insp-paste]').addEventListener('click',pasteText);
}

/* 问 AI 的本机历史与行程助手隔离。目录只读标题，正文只取选中的一篇；
   草稿仍随当前标签页，只有成功的问答才进入 IndexedDB。 */
const emptyThread = () => ({id:'', turns:[], who:''});
const chat = {bound:false, busy:false, loading:true, thread:emptyThread(), drafts:new Map(), temporary:new Map()};
const QUICK_DRAFT = 'date-agent-insp-quick-draft';
function restoreDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(QUICK_DRAFT) || 'null');
    if (!draft) return;
    const reader = readBox()?.querySelector('[data-insp-url]');
    if (reader && !reader.value && typeof draft.reader === 'string') reader.value = draft.reader;
    if (Array.isArray(draft.asks)) chat.drafts = new Map(draft.asks);
    else if (typeof draft.ask === 'string') chat.drafts.set('',draft);
  } catch { /* 存储不可用时仍保留当前页的草稿。 */ }
}

let chatDatabase;
function openChatDatabase() {
  if (!chatDatabase) chatDatabase = new Promise((resolve,reject) => {
    const req = indexedDB.open('renwoxing-quick-chat',1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('threads');
      req.result.createObjectStore('directory');
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); chatDatabase = null; };
      resolve(db);
    };
  }).catch(error => { chatDatabase = null; throw error; });
  return chatDatabase;
}
async function chatStore(mode, action) {
  const db = await openChatDatabase();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(['threads','directory'],mode);
    let result;
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(result);
    action(tx.objectStore('threads'),tx.objectStore('directory'),value => { result = value; });
  });
}

function chatControls() {
  const box = chatBox();
  const locked = chat.busy || chat.loading;
  for (const button of box.querySelectorAll('[data-thread-action]')) button.disabled = locked;
  box.querySelector('[data-insp-chat-input]').readOnly = locked;
  box.querySelector('[data-insp-chat-who]').disabled = locked;
  syncChatInput(box.querySelector('[data-insp-chat-input]'));
}

function showThread(thread) {
  chat.thread = thread || emptyThread();
  const box = chatBox(), draft = chat.drafts.get(chat.thread.id);
  box.querySelector('[data-insp-chat-input]').value = draft?.ask || '';
  box.querySelector('[data-insp-chat-who]').value = draft?.who || chat.thread.who || '';
  const scroll = box.querySelector('.insp-chat-scroll');
  scroll.replaceChildren();
  planSets.length = 0;
  box.querySelector('.insp-chat-hello').hidden = !!chat.thread.turns.length;
  const fragment = document.createDocumentFragment();
  for (const turn of chat.thread.turns) {
    chatSay('me',turn.text,fragment);
    const line = chatSay('ai',turn.reply,fragment);
    paintPlanTails(line,turn.plans);
    if (turn === chat.thread.turns.at(-1)) paintAskChips(line,turn.ask);
  }
  scroll.append(fragment);
  chatScrollToEnd();
}

async function resumeThread() {
  chatControls();
  try {
    const thread = await chatStore('readonly',(threads,directory,done) => {
      const active = directory.get('active');
      active.onsuccess = () => {
        if (!active.result) return;
        const req = threads.get(active.result);
        req.onsuccess = () => done(req.result);
      };
    });
    showThread(thread);
  } catch { showThread(); }
  finally { chat.loading = false; chatControls(); }
}

/* 保存前和发送前都核对本机版本。另一窗口刚删掉的上下文不能随下一句发给模型，
   也不能被迟到的响应重新写回。发生变化时由用户重新确认发送。 */
async function currentThreadMatches() {
  const {id,saved} = chat.thread;
  if (!saved) return true;
  const latest = await chatStore('readonly',(threads,directory,done) => {
    const check = directory.get(id);
    check.onsuccess = () => {
      if (check.result?.updated === saved) return done(true);
      const req = threads.get(id);
      req.onsuccess = () => done(req.result);
    };
  });
  if (latest === true) return true;
  chat.temporary.delete(id);
  if (!latest) chat.drafts.delete(id);
  showThread(latest);
  toast(latest ? '对话已在别处更新，请检查后重新发送。' : '这段对话已在别处删除。',true);
  return false;
}

async function saveTurn(text, data) {
  const old = chat.thread;
  const id = old.id || crypto.getRandomValues(new Uint32Array(4)).join('-');
  const turn = {text,reply:data.reply,plans:data.plans,ask:data.ask};
  const thread = {id,who:chatWho(),title:old.title || text.slice(0,60),updated:Date.now(),turns:[...old.turns,turn]};
  chat.drafts.delete(old.id);
  try {
    const changed = await chatStore('readwrite',(threads,directory,done) => {
      const check = directory.get(id);
      check.onsuccess = () => {
        // 另一窗口删除或更新的会话不能被旧页面的迟到响应覆盖。
        if (check.result?.updated !== old.saved) return done(true);
        thread.saved = thread.updated;
        threads.put(thread,id);
        directory.put({id,title:thread.title,updated:thread.updated},id);
        directory.put(id,'active');
      };
    });
    if (changed) { await currentThreadMatches(); return; }
    chat.thread = thread;
    chat.temporary.delete(id);
  } catch {
    chat.thread = thread;
    thread.saved = old.saved;
    chat.temporary.set(id,thread);
    toast('这次对话未能保存，暂时只在当前页面可见。',true);
  }
}

function setArchive(open) {
  const box = chatBox(), panel = box.querySelector('.insp-chat-archive');
  const button = box.querySelector('[data-thread-action="history"]');
  panel.hidden = !open;
  box.classList.toggle('is-history',open);
  button.textContent = open ? '返回' : '历史';
  button.setAttribute('aria-expanded',String(open));
  button.setAttribute('aria-label',open ? '返回对话' : '历史对话');
  if (!open) panel.replaceChildren();
  if (!box.inert) quickEntry.position(box);
}

async function listThreads() {
  const panel = chatBox().querySelector('.insp-chat-archive');
  let records = [], failed = false;
  try {
    records = await chatStore('readonly',(_,directory,done) => {
      const req = directory.getAll();
      req.onsuccess = () => done(req.result.filter(item => item.id));
    });
  } catch { failed = true; }
  if (chatBox().inert) return;
  const all = new Map(records.map(item => [item.id,item]));
  for (const [id,thread] of chat.temporary) all.set(id,thread);
  const label = document.createElement('p');
  label.textContent = failed ? '本机历史暂时不可用' : all.size ? '本机对话' : '还没有保存的对话';
  panel.replaceChildren(label);
  for (const record of [...all.values()].sort((a,b) => b.updated-a.updated)) {
    const row = document.createElement('div');
    row.dataset.threadId = record.id;
    row.innerHTML = '<button type="button" data-thread-action="open"><span></span><small></small></button><button type="button" data-thread-action="delete">删除</button>';
    row.querySelector('span').textContent = record.title;
    row.querySelector('small').textContent = [
      record.id === chat.thread.id ? '当前' : '',
      new Date(record.updated).toLocaleDateString('zh-CN'),
      chat.temporary.has(record.id) ? '未保存' : '',
      chat.drafts.has(record.id) ? '草稿' : ''
    ].filter(Boolean).join(' · ');
    row.querySelector('[data-thread-action="delete"]').setAttribute('aria-label','删除对话 '+record.title);
    panel.append(row);
  }
  setArchive(true);
}

async function threadAction(button) {
  if (chat.busy || chat.loading) return;
  const action = button.dataset.threadAction, box = chatBox();
  const row = button.closest('[data-thread-id]'), id = row?.dataset.threadId || '';
  if (action === 'delete') {
    button.outerHTML = '<button type="button" data-thread-action="cancel">取消</button><button type="button" data-thread-action="confirm">确认删除</button>';
    row.querySelector('[data-thread-action="cancel"]').focus({preventScroll:true});
    return;
  }
  chat.loading = true;
  chatControls();
  try {
    if (action === 'history' && box.classList.contains('is-history')) { setArchive(false); return; }
    if (action === 'history' || action === 'cancel') { await listThreads(); return; }
    if (action === 'confirm') {
      if (!chat.temporary.has(id) || chat.temporary.get(id).saved) {
        await chatStore('readwrite',(threads,directory) => {
          threads.delete(id);
          directory.delete(id);
          const active = directory.get('active');
          active.onsuccess = () => { if (active.result === id) directory.delete('active'); };
        });
      }
      chat.temporary.delete(id);
      chat.drafts.delete(id);
      if (id === chat.thread.id) showThread();
      await listThreads();
      return;
    }
    let thread = chat.temporary.get(id);
    if (!thread) {
      thread = await chatStore('readwrite',(threads,directory,done) => {
        if (!id) { directory.delete('active'); return; }
        const req = threads.get(id);
        req.onsuccess = () => {
          if (req.result) directory.put(id,'active');
          done(req.result);
        };
      }).catch(error => { if (id) throw error; toast('本机历史不可用，已开始临时对话。',true); });
    }
    if (id && !thread) { toast('这段对话已删除。',true); await listThreads(); return; }
    setArchive(false);
    showThread(thread);
  } catch { toast('暂时无法操作本机对话，请重试。',true); }
  finally {
    chat.loading = false;
    chatControls();
    if (!box.inert && !box.classList.contains('is-history')) box.querySelector('[data-insp-chat-input]').focus({preventScroll:true});
  }
}

function chatBox() {
  return $('insp-chat');
}

function chatScrollToEnd() {
  const scroll = chatBox()?.querySelector('.insp-chat-scroll');
  if (scroll) scroll.scrollTop = scroll.scrollHeight;
}

function chatSay(role, text, fragment) {
  const scroll = chatBox()?.querySelector('.insp-chat-scroll');
  if (!scroll) return;
  /* 说过第一句，开场那块就让位：它占着上半屏，聊两句之后再看它是浪费。 */
  chatBox().querySelector('.insp-chat-hello')?.setAttribute('hidden', '');
  const line = document.createElement('p');
  line.className = 'insp-chat-msg ' + (role === 'me' ? 'is-me' : 'is-ai');
  if (role === 'me') line.textContent = text;
  else line.innerHTML = chatHtml(text);
  (fragment || scroll).append(line);
  if (!fragment) chatScrollToEnd();
  return line;
}

/* 每一条回复带来的那几套骨架。按回复顺序攒着 ——
   纸条挂在气泡下面，人往上翻到第三条回复还能按，所以不能只留最新一份。 */
const planSets = [];

/* 一套方案一枚「排进行程」小条，接在它自己那段话的末尾。
   回复本来就是一点一点写的，点与点之间隔一行 —— 小条就插到那一点的末端，
   不挂在整段回复的最后。串了哪几处、几点回、花多少都不写：正文刚说过。

   不写「创建行程」：按下去先问的是「放你哪趟的哪一天」，
   有同城的行程就加进那趟、没有才新建一趟 —— 叫「创建」会让人以为
   按完就有一条新行程，落在一张问日子的纸上自然看不懂。 */
function planChipHtml(plan, setIndex, planIndex) {
  return `<button type="button" class="insp-plan" data-insp-plan="${setIndex}|${planIndex}">排进行程<i class="insp-plan-go" aria-hidden="true">${uiIcon('forward')}</i></button>`;
}

/* 回复是一个 <p>，换行都是真字符（pre-wrap），所以锚点用全文坐标算，
   再用 Range 切回去插。三步找一套方案的「段尾」：
   标题紧跟冒号 → 行首的标题 → 标题本身；都找不到就退到整段末尾。
   块尾 = 下一个空行 / 下一套的标题（看哪个先到），再把行尾的换行吐回去 ——
   小条永远落在这套正文最后一行的后面，自己占一行。 */
function planAnchors(node, plans) {
  const all = node.textContent;
  const marks = [];
  let from = 0;
  plans.forEach((plan, index) => {
    const name = String(plan.title || '').trim();
    let at = -1;
    if (name) {
      for (const needle of [`${name}：`, `${name}:`, `\n${name}`, name]) {
        const found = all.indexOf(needle, from);
        if (found >= 0) { at = found; break; }
      }
    }
    if (at < 0) { marks.push({index, at: all.length, fallback: true}); return; }
    const nextTitle = plans[index + 1]?.title ? all.indexOf(String(plans[index + 1].title), at + 1) : -1;
    /* 这一套的范围：从标题到下一套的标题（最后一套就到整段末尾）。
       不能按「第一处空行」切 —— 现在的写法是「标题⏎⏎一句总述⏎⏎· 做什么：…」，
       第一处空行在标题后头，小条会插在标题和正文之间，看着像标题的一部分。
       但末尾常跟着一段提醒（「出发前确认一下闭馆」），那一段不算这一套 ——
       从尾巴上往下剥，剥到最后一个还带着「做什么 / 几点回 / 花多少」的段落为止。 */
    let end = nextTitle >= 0 ? nextTitle : all.length;
    const chunks = all.slice(at, end).replace(/\s+$/, '').split('\n\n');
    while (chunks.length > 1 && !/(做什么|去哪|几点回|花多少|怎么走|→)/.test(chunks[chunks.length - 1])) chunks.pop();
    end = at + chunks.join('\n\n').length;
    from = at + 1;
    marks.push({index, at: Math.max(end, at)});
  });
  return marks;
}

/* 往「第 index 个字符」的位置插节点。文本节点直接给偏移；
   落进 <strong> 这类元素里时递归往下换算成「第几个孩子」。 */
function locateChar(node, index) {
  if (node.nodeType === 3) return {node, offset: index};
  let seen = 0;
  for (const child of node.childNodes) {
    const length = (child.textContent || '').length;
    if (index <= seen + length) return locateChar(child, index - seen);
    seen += length;
  }
  return {node, offset: node.childNodes.length};
}

/* 进 .insp-chat-msg 是有意的，所以对话历史读 textContent 时要先把小条摘掉，
   否则下一轮会把「创建行程」当成 AI 说过的话再喂给模型。
   锚点先在原文上一次算齐，再**从后往前**插 —— 后面的小条不影响前面几套的坐标。 */
// 两个互斥落点不串进同一天。每个按钮只把自己那一家传到选日页。
const choiceHistory=new WeakMap();
function paintChoices(node,plans,setIndex){
  if(plans.length!==2||plans[0].variant!=='primary'||plans[1].variant!=='alternative'||
     !plans.every(p=>p.detail&&p.stops?.length===1&&p.stops[0].placeId))return false;
  const raw=node.textContent;
  const split=raw.indexOf('\n\n');
  if(split<0)return false;
  choiceHistory.set(node,raw);
  const rows=plans.map((p,i)=>{
    const stop=p.stops[0],label=i?'备选':'首选';
    const photo=photoHtml({...stop,photoUrls:p.photoUrls},'choice');
    return `<button type="button" class="insp-plan insp-choice" data-insp-plan="${setIndex}|${i}" aria-label="${label}，${esc(stop.name)}，${esc(p.detail)}，排进行程"><span class="insp-choice-photo" aria-hidden="true">${photo}</span><span class="insp-choice-main"><span>${label} · ${esc(p.detail)}</span><b>${esc(stop.name)}</b></span>${uiIcon('forward')}</button>`;
  });
  const [headline,...details]=raw.slice(0,split).split('\n');
  node.replaceChildren(document.createTextNode(plans[0].choiceIntro||headline));
  node.insertAdjacentHTML('beforeend',`<span class="insp-choices">${rows.join('')}<span class="insp-choice-end"><span>选一家排进行程</span><button type="button" data-ask-change="${setIndex}">换个想法</button></span></span>`);
  if(details.length){
    const more=document.createElement('details');
    more.className='insp-choice-info';
    const summary=document.createElement('summary');
    summary.textContent='查看路线、费用与建议';
    more.append(summary,document.createTextNode(details.join('\n')+'\n'+raw.slice(split+2)));
    node.append(more);
  }
  return true;
}

function paintPlanTails(node, plans) {
  if (!node || !Array.isArray(plans) || !plans.length) return;
  const setIndex = planSets.push(plans) - 1;
  if(paintChoices(node,plans,setIndex))return;
  const marks = planAnchors(node, plans);
  marks.filter(mark => !mark.fallback).sort((a, b) => b.at - a.at).forEach(mark => {
    const range = document.createRange();
    const spot = locateChar(node, mark.at);
    range.setStart(spot.node, spot.offset);
    range.collapse(true);
    range.insertNode(range.createContextualFragment(`\n${planChipHtml(plans[mark.index], setIndex, mark.index)}`));
  });
  marks.filter(mark => mark.fallback).forEach(mark => {
    node.insertAdjacentHTML('beforeend', `\n${planChipHtml(plans[mark.index], setIndex, mark.index)}`);
  });
}

/* 它问「今天想怎么过」那一轮，在那句话底下摆三枚可选的小条。
   点一下就当他说了这三个字，直接发出去 —— 手机上一句话要打半天，人就不选了，
   不选就又回到「你猜我」那条老路上。
   三个名字由服务端给（和提示词里用的是同一份常量），前端不写死。 */
function paintAskChips(node, labels) {
  if (!node || !Array.isArray(labels) || !labels.length) return;
  const row = document.createElement('div');
  row.className = 'insp-chat-picks';
  labels.slice(0, 3).forEach(label => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'insp-pick';
    button.dataset.inspChatPick = label;
    button.textContent = label;
    row.append(button);
  });
  node.append(row);
}

/* 模型自己查回来、不在卡组里的那一处 —— 现造一张卡，形状和线上灵感那批牌一致。
   坐标和 placeId 都是它真查回来的，落地后进到行程里还能接着导航。
   没有坐标就不给，宁可少一站：把一处没有坐标的地方塞进一天，就排不出路线了。 */
function cardFromStop(stop) {
  const [lng, lat] = Array.isArray(stop.location) ? stop.location : [];
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return {
    id: stop.placeId || `ai-${stop.name}`,
    placeId: stop.placeId || '',
    name: stop.name,
    city: stop.city || '',
    district: stop.district || '',
    address: '',
    location: `${lng},${lat}`,
    art: stop.art || 'other',
    rating: null,
    hours: '',
    source: 'online',
  };
}

/* 按下那张纸条：把这一套的几处交给「挑一天」那同一张纸。
   不直接落库 —— 日子还没选，落到哪一天是人的事。
   这里是第二个入口，第一个是页头那枚「挑一天」；两个入口进的是同一个弹层。 */
function takePlan(setIndex, planIndex) {
  const plan = planSets[Number(setIndex)]?.[Number(planIndex)];
  if (!plan) return;
  const cards = plan.stops.map(stop => {
    /* 划过的卡：面板里本来就有那张牌，连同照片、评分、那句形容一起带过去。 */
    const card = (stop.key && (likedCache.get(stop.key) || findCard(stop.key))) || stop.savedCard || cardFromStop(stop);
    return card && stop.mealPeriod ? {...card, mealPeriod: stop.mealPeriod} : card;
  }).filter(Boolean);
  if (!cards.length) {
    toast('这一套里的几处对不上，换一句话再问问', 'warn');
    return;
  }
  /* 少了几处要说 —— 少了不吭声，人会以为弹层里那些就是这一套的全部。 */
  const missing = plan.stops.length - cards.length;
  openDayPicker(cards, plan.title, plan.brief);
  if (missing > 0) toast(`这一套里有 ${missing} 处没对上，先按剩下这几处挑`, 'warn');
}

/* 交给模型的是用户真正留下的那几处，不是「这一批的十张卡」——
   留的是他想去的，这一批里其余几张是我推的。
   照片和描述不给：它们只会把注意力从「怎么串起来」引到「这地方多好看」。
   key 是面板认卡的键：模型只回「第几处」，回来时靠它换回那一张卡 ——
   靠名字换，它把「浙江省博物馆（孤山馆区）」写成「浙博孤山」就断了。 */
function chatPlaces() {
  return likedCards().slice(0, 8).map(card => ({
    key: card.id || card.name,
    name: card.name,
    city: card.city,
    district: card.district,
    artLabel: kindText(card),
    rating: card.rating,
    hours: card.hours,
    /* 坐标也带上：有了它才能直接算两点之间的路，不用再搜一遍。 */
    location: card.location,
  })).filter(item => item.name);
}

/* 下拉里选的那一位。空字符串表示「未指定」——
   这时后端仍会从你那句话里认（说「和女朋友」就当两个人），不会因为没选就当你一个人。 */
function chatWho() {
  return chatBox()?.querySelector('[data-insp-chat-who]')?.value || '';
}

/* 仍然只从当前会话取最近六条，回看不会触发模型请求。
   「正在想」那条不算 —— 它不是说过的话。
   段尾那几枚方案小条也要摘掉：它们是我贴上去的按钮字，不是 AI 说的话。 */
function chatHistory() {
  const scroll = chatBox()?.querySelector('.insp-chat-scroll');
  if (!scroll) return [];
  return [...scroll.querySelectorAll('.insp-chat-msg:not(.is-pending):not(.is-error)')]
    .slice(-6)
    .map(node => {
      if(choiceHistory.has(node))return {role:"assistant",text:choiceHistory.get(node)};
      const copy = node.cloneNode(true);
      copy.querySelectorAll('.insp-plan, .insp-chat-picks').forEach(chip => chip.remove());
      return {
        role: node.classList.contains('is-me') ? 'user' : 'assistant',
        text: copy.textContent.trim(),
      };
    })
    .filter(item => item.text);
}

/* ---------- 把这块纸当窗口使 ----------
   初始位置靠近悬浮入口，拖过后可以单独移动。
   但问 AI 一答起来就长 —— 四百宽一行只放二十来个字，一段看完要往上推三屏；
   想一边看卡一边聊，就得能挪开、能摊大。
   所以长开之后切一次 fixed：把当时那个 rect 落成 left/top/width/height，之后只认这四个数。
   **不落盘**：关掉再开仍回设计位。记住一个位置，换个窄窗口打开就可能飘到屏外，
   而这块纸不是那种「摆好了就别动」的东西。 */
const chatFrame = {drag: null, ready: false};
const CHAT_MIN = {w: 300, h: 240};
const chatGap = 8;
const chatClamp = (value, min, max) => Math.min(Math.max(value, min), max);

function chatTake(box) {
  if (!box || box.dataset.free === 'true' || box.dataset.open !== 'true') return;
  const rect = box.getBoundingClientRect();
  box.dataset.free = 'true';
  box.style.left = rect.left + 'px';
  box.style.top = rect.top + 'px';
  box.style.width = rect.width + 'px';
  box.style.height = rect.height + 'px';
  chatFit(box);
}

/* 窗口变窄、或者拖到边外时，把这块纸夹回能看见的地方。 */
function chatFit(box) {
  if (!box || box.dataset.open !== 'true') return;
  const viewport = window.visualViewport;
  const visible = viewport && viewport.scale <= 1.01 ? viewport.height : window.innerHeight;
  const top = viewport && viewport.scale <= 1.01 ? viewport.offsetTop : 0;
  box.style.setProperty('--chat-visible', Math.floor(visible)+'px');
  box.style.setProperty('--chat-bottom', Math.max(0, Math.ceil(innerHeight-visible-top))+'px');
  box.classList.toggle('is-compact', visible<520);
  box.classList.toggle('is-short', visible<352);
  if (box.dataset.free !== 'true' || box.classList.contains('is-immersive')) return;
  const maxW = Math.max(240, window.innerWidth - chatGap * 2);
  const maxH = Math.max(200, visible - chatGap * 2);
  const width = chatClamp(box.offsetWidth, Math.min(CHAT_MIN.w, maxW), maxW);
  const height = chatClamp(box.offsetHeight, Math.min(CHAT_MIN.h, maxH), maxH);
  box.style.width = width + 'px';
  box.style.height = height + 'px';
  box.style.left = chatClamp(parseFloat(box.style.left) || 0, chatGap, window.innerWidth - chatGap - width) + 'px';
  box.style.top = chatClamp(parseFloat(box.style.top) || 0, top + chatGap, top + visible - chatGap - height) + 'px';
}

/* 拖哪条边就改哪个方向。'ne' 这类两字母的走两个方向，所以用 includes 判，
   不写八个分支 —— 八个分支里漏一个，那个角就是「按下去没反应」。 */
const CHAT_CURSOR = {
  n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
  nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize',
};

function chatDragTo(box, event) {
  const drag = chatFrame.drag;
  if (!drag) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (drag.kind === 'move') {
    box.style.left = chatClamp(drag.left + dx, chatGap, window.innerWidth - chatGap - drag.width) + 'px';
    box.style.top = chatClamp(drag.top + dy, chatGap, window.innerHeight - chatGap - drag.height) + 'px';
    return;
  }
  const dir = drag.grip || 'se';
  const maxW = Math.max(240, window.innerWidth - chatGap * 2);
  const maxH = Math.max(200, window.innerHeight - chatGap * 2);
  const minW = Math.min(CHAT_MIN.w, maxW);
  const minH = Math.min(CHAT_MIN.h, maxH);
  let width = drag.width;
  let height = drag.height;
  let left = drag.left;
  let top = drag.top;
  /* 宽度上限按「这一侧还剩多少地方」算，不是整个视口：从左边往左拉时，
     整块纸的右沿是钉住的，能长的只有左沿到屏幕边这一截。 */
  if (dir.includes('e')) {
    /* 右边没地方长了就把左沿往回让 —— 这块纸起手贴着屏幕右沿，
       只按「还能往右多少」算的话，一上手就只能长十几像素，看着像拖不动。 */
    width = chatClamp(drag.width + dx, minW, maxW);
    left = chatClamp(drag.left, chatGap, Math.max(chatGap, window.innerWidth - chatGap - width));
  } else if (dir.includes('w')) {
    width = chatClamp(drag.width - dx, minW, Math.min(maxW, drag.left + drag.width - chatGap));
    left = drag.left + (drag.width - width);
  }
  if (dir.includes('s')) {
    height = chatClamp(drag.height + dy, minH, maxH);
    top = chatClamp(drag.top, chatGap, Math.max(chatGap, window.innerHeight - chatGap - height));
  } else if (dir.includes('n')) {
    height = chatClamp(drag.height - dy, minH, Math.min(maxH, drag.top + drag.height - chatGap));
    top = drag.top + (drag.height - height);
  }
  box.style.width = width + 'px';
  box.style.height = height + 'px';
  box.style.left = left + 'px';
  box.style.top = top + 'px';
}

function expandChat(box, expanded) {
  const scroll = box.querySelector('.insp-chat-scroll');
  const end = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 12;
  const button = box.querySelector('[data-insp-chat-expand]');
  box.classList.toggle('is-immersive', expanded);
  button.setAttribute('aria-pressed', String(expanded));
  button.title = expanded ? '恢复小窗' : '展开对话';
  if (box.dataset.open !== 'true') return;
  chatFit(box);
  if (!expanded) quickEntry.position(box);
  if (end) chatScrollToEnd();
}

function openChat() {
  const box = chatBox();
  if (!box || box.dataset.open === 'true') return;
  closeReader();
  box.inert = false;
  box.dataset.open = 'true';
  chatFrame.ready = true;
  chatFit(box);
  quickEntry.position(box);
  const field=box.querySelector('[data-insp-chat-input]');
  syncChatInput(field);
  void refreshQuickServices();
  // 手机上先让人看见开场和同行人选项，点输入区再拉起键盘。
  const initial = window.matchMedia('(pointer:coarse)').matches ? box.querySelector('[data-insp-chat-expand]') : field;
  initial.focus({preventScroll:true});
}

function closeChat() {
  const box = chatBox();
  if (!box || box.dataset.open !== 'true') return;
  if (box.contains(document.activeElement)) focusQuickToggle();
  box.inert = true;
  setArchive(false);
  box.dataset.open = 'false';
  expandChat(box, false);
  chatFrame.drag = null;
  chatFrame.ready = false;
  document.body.style.cursor = '';
  box.classList.remove('is-moving','is-resizing');
  delete box.dataset.free;
  for(const name of ['width','height'])box.style.removeProperty(name);
  quickEntry?.rest();
}

function syncChatInput(field){
  if (!field) return;
  field.placeholder = chatBox().querySelector('.insp-chat-hello').hidden ? '还想聊点什么？' : '说说想去哪，没想好也可以';
  field.style.height='auto';
  field.style.height=Math.min(96,field.scrollHeight)+'px';
  paintService(chatBox(), 'model');
  const status=chatBox().querySelector('.insp-service span');
  if(status&&services&&!services.model&&!services.failed)status.textContent='本机建议 · 未连接模型';
  chatBox().querySelector('.insp-chat-send').disabled=chat.busy||chat.loading||chatBox().classList.contains('is-history')||!services||services.failed||!field.value.trim();
  if(!chatBox().inert)quickEntry?.position(chatBox());
  syncDraft();
}

function bindChat() {
  if (chat.bound) return;
  const box = chatBox();
  if (!box) return;
  chat.bound = true;
  for (const panel of [box, readBox()]) {
    panel?.querySelector('.quick-head')?.insertAdjacentHTML('afterend', '<div class="insp-service" role="status" hidden></div>');
  }
  box.querySelector('[data-insp-chat-expand]').insertAdjacentHTML('beforebegin',
    '<button type="button" data-thread-action="history" aria-expanded="false" aria-controls="insp-chat-archive" aria-label="历史对话">历史</button>'+
    '<button type="button" data-thread-action="new" aria-label="'+uiName('newChat')+'" title="'+uiName('newChat')+'">'+uiIcon('compose')+'</button>');
  box.querySelector('.insp-chat-scroll').insertAdjacentHTML('beforebegin','<div class="insp-chat-archive" id="insp-chat-archive" hidden></div>');
  restoreDraft();
  void resumeThread();
  box.querySelector('[data-insp-chat-who]')?.addEventListener('change', syncDraft);

  /* 点面板里面不能被当成「点外面」：document 上那几条收起规则全靠这个拦住。 */
  box.addEventListener('click', event => {
    if (event.target.closest('[data-insp-settings], [data-insp-service-retry]')) return;
    event.stopPropagation();
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-insp-chat-close')) { closeChat(); return; }
    if (button.hasAttribute('data-insp-chat-expand')) { expandChat(box, !box.classList.contains('is-immersive')); return; }
    if (button.dataset.threadAction) { void threadAction(button); return; }
    if (chat.loading) return;
    /* 方案纸条：按下就走「挑一天」那条路，只是装的不是这一轮全部，是这一套的几处。
       面板不关 —— 弹层盖在上面，人放完回来还能接着聊；关掉再开就得重新问。 */
    if(button.hasAttribute('data-ask-change')){
      const input=box.querySelector('[data-insp-chat-input]');
      if(!input||chat.busy||box.classList.contains('is-history'))return;
      if(!input.value.trim()){
        const names=planSets[Number(button.dataset.askChange)]?.map(p=>p.stops[0].name).join('、');
        if(!names)return;
        input.value='还是刚才的时间、人数和预算，除了'+names+'，帮我换个地方。';
        syncChatInput(input);
      }else toast('已保留正在编辑的内容。');
      input.focus();
      return;
    }
    if (button.hasAttribute('data-insp-plan')) {
      const [setIndex, planIndex] = String(button.dataset.inspPlan || '').split('|');
      takePlan(setIndex, planIndex);
      return;
    }
    /* 「出去逛 / 安静待着 / 有点仪式感」：点了就等于他回了这几个字，直接发。
       发完就把这一排收掉 —— 已经选过了，再摆着像没生效。 */
    if (button.hasAttribute('data-insp-chat-pick')) {
      if (chat.busy || !services?.model) return;
      const input = box.querySelector('[data-insp-chat-input]');
      if (input) input.value = button.dataset.inspChatPick || '';
      button.closest('.insp-chat-picks')?.remove();
      syncChatInput(input);
      box.requestSubmit();
      return;
    }
    const example = button.dataset.inspChatEg;
    if (example && !chat.busy) {
      const input = box.querySelector('[data-insp-chat-input]');
      if (input) { input.value = example; syncChatInput(input); input.focus(); }
    }
  });

  /* 拖标题条挪位置，拖右下角改大小。两条都走 pointer capture ——
     手指划出这块纸之后事件还归它，不然拖到一半就断在那儿。
     按在「关闭」上不算拖：那是按钮，不是把手。 */
  box.addEventListener('pointerdown', event => {
    if (event.button && event.button !== 0) return;
    const grip = event.target.closest('[data-insp-chat-grip]');
    const head = event.target.closest('.insp-chat-head');
    if (!grip && !(head && !event.target.closest('button'))) return;
    /* 长开的动画还没走完就先不接：这会儿的 rect 是半大，拖起来会跳。 */
    if (!chatFrame.ready || box.classList.contains('is-immersive')) return;
    const dir = grip ? String(grip.dataset.inspChatGrip || 'se') : '';
    chatFrame.drag = {
      kind: grip ? 'grip' : 'move',
      grip: dir,
      id: event.pointerId,
      x: event.clientX, y: event.clientY,
    };
    box.setPointerCapture(event.pointerId);
    box.classList.add(grip ? 'is-resizing' : 'is-moving');
    /* 光标钉在 body 上：手一划出边框，鼠标底下就不是那个把手了，
       光标会跳回默认箭头 —— 那看着像「拖丢了」。 */
    document.body.style.cursor = grip ? (CHAT_CURSOR[dir] || 'nwse-resize') : 'grabbing';
    event.preventDefault();
  });
  box.addEventListener('pointermove', event => {
    const drag = chatFrame.drag;
    if (drag?.id !== event.pointerId) return;
    if (!drag.width) {
      // 点击标题本身不脱离底栏，真正移动才切到自由窗口。
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
      chatTake(box);
      const {left,top,width,height} = box.getBoundingClientRect();
      Object.assign(drag,{left,top,width,height});
    }
    chatDragTo(box, event);
  });
  const chatRelease = event => {
    if (chatFrame.drag?.id !== event.pointerId) return;
    chatFrame.drag = null;
    document.body.style.cursor = '';
    box.classList.remove('is-moving', 'is-resizing');
  };
  box.addEventListener('pointerup', chatRelease);
  box.addEventListener('pointercancel', chatRelease);
  box.addEventListener('lostpointercapture', chatRelease);

  /* 窗口一变，拖到边上的那块纸就可能露不全 —— 夹回来。 */
  const fit = () => chatFit(box);
  window.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);

  box.addEventListener('submit', async event => {
    event.preventDefault();
    if (chat.busy || chat.loading || box.classList.contains('is-history') || !services || services.failed) return;
    const input = box.querySelector('[data-insp-chat-input]');
    const text = input?.value.trim() || '';
    if (!text) { input?.focus(); return; }
    chat.busy = true;
    chatControls();
    const draft = input.value;
    let ready = false;
    try { ready = await currentThreadMatches(); }
    catch { toast('暂时无法核对对话，问题已保留。请重试或新建对话。',true); }
    if (!ready) {
      if (!input.value) input.value = draft;
      chat.busy = false;
      chatControls();
      return;
    }
    box.querySelector('.insp-chat-msg.is-error')?.remove();
    const history = chatHistory();
    const question = chatSay('me', text);

    /* 先把一条「正在想」放上去，回来再把它改写成正文 ——
       空等半分钟没有任何动静，人会以为点漏了又点一次，白花一次钱。 */
    const scroll = box.querySelector('.insp-chat-scroll');
    const pending = document.createElement('p');
    pending.className = 'insp-chat-msg is-ai is-pending';
    pending.textContent = '正在想…';
    scroll?.append(pending);
    chatScrollToEnd();

    try {
      const offered = new Map(likedCards().slice(0,8).map(card => [card.id || card.name,card]));
      const response = await fetch('/api/inspiration/chat', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({text, ...(!services.model?{localOnly:true}:{}), places: chatPlaces(), history, city: online?.city || '', who: chatWho()}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '这次没接通，再说一句试试');
      if (!data.reply?.trim()) throw new Error('没有收到回复，请重试。');
      if (input.value === draft) input.value = '';
      pending.classList.remove('is-pending');
      pending.innerHTML = chatHtml(data.reply);
      // 线上卡组刷新后仍能选日期。只保留本次方案引用的位置，不拷贝图片、原文或整个收藏。
      for (const plan of data.plans || []) for (const stop of plan.stops || []) {
        const card = stop.key && offered.get(stop.key);
        if (!card) continue;
        const {id,placeId,name,city,district,location,art,source} = card;
        stop.savedCard = {id,placeId,name,city,district,location,art,source};
      }
      if (typeof data.memoryNotice === 'string' && data.memoryNotice) toast(data.memoryNotice);
      /* 小条接在这段话的末尾：一句话里有三套，末尾就有三枚。
         没有就不加 —— 没给出方案的回复照样可读，只是没有一键入口。 */
      paintPlanTails(pending, data.plans);
      /* 这一轮只是在问「想怎么过」：三个选项摆在那句话底下，点一下就往下走。 */
      scroll.querySelectorAll(".insp-chat-picks").forEach(row => row.remove());
      paintAskChips(pending, data.ask);
      await saveTurn(text,data);
      /* 话短就停在末尾（那几枚小条正好在眼前）；话长才回到开头 ——
         一屏装得下还硬滚回开头，等于把人从刚写好的结论那儿拽走。 */
      const view = (scroll?.clientHeight || 0) - 24;
      if (pending.offsetHeight > view && view > 0) {
        scroll?.scrollTo({top: Math.max(0, pending.offsetTop - 10), behavior: calm() ? 'instant' : 'smooth'});
      } else {
        chatScrollToEnd();
      }
    } catch (error) {
      question?.remove();
      pending.classList.remove('is-pending');
      pending.classList.add('is-error');
      pending.textContent = error instanceof TypeError ? '网络连接失败，问题已保留。' : error.message;
      if (!chatHistory().length) box.querySelector('.insp-chat-hello')?.removeAttribute('hidden');
      /* 原文退回框里：不然这句话就白打了，还得重敲一遍。 */
      if (!box.inert && !document.querySelector('dialog[open]')) input.focus({preventScroll:true});
      chatScrollToEnd();
    } finally {
      chat.busy = false;
      chatControls();
    }
  });


  box.addEventListener('input', event => {
    if (!event.target.matches('[data-insp-chat-input]')) return;
    syncChatInput(event.target);
  });

  /* 同一发送入口，组合输入和长按不会触发请求。 */
  box.addEventListener('keydown', event => {
    if (!event.target.matches('[data-insp-chat-input]')) return;
    if (sendShortcut(event)) {
      event.preventDefault();
      const send=box.querySelector('.insp-chat-send');
      if (!send.disabled) box.requestSubmit(send);
    }
  });

  document.addEventListener('keydown', event => {
    if (!event.defaultPrevented && event.key === 'Escape' && !document.querySelector('dialog[open]') && chatBox()?.dataset.open === 'true') {
      if (box.classList.contains('is-history')) box.querySelector('[data-thread-action="history"]').click();
      else closeChat();
    }
  });
}

/* ---------- 剪贴板里那条链接 ----------
   手机上多半是这样：在别处看到一篇攻略、复制了链接，切回来点「贴攻略」——
   最烦的一步是长按输入框再点粘贴。打开面板时顺手读一次剪贴板，有链接就填进来，
   并且明说它是从哪儿来的，人一眼能判断要不要用。

   只在原生里做：网页版读剪贴板要过浏览器授权，还多一次弹窗，反而更慢。 */
const CLIP_LINK = /https?:\/\/[^\s，。；、！？）)】"'<>]+/;

let pasteVersion=0;
async function pasteText(event) {
  const field=readBox()?.querySelector('[data-insp-url]');
  if(!field||!isQuickOpen())return;
  const old=field.value,start=field.selectionStart,end=field.selectionEnd;
  const attempt=++pasteVersion;
  const trigger=event.currentTarget;
  try{
    trigger.disabled=true;
    const content=window.Capacitor?.isNativePlatform?.()
      ? (await (await import('@capacitor/clipboard')).Clipboard.read()).value
      : await navigator.clipboard.readText();
    if(attempt!==pasteVersion||!isQuickOpen()||field.value!==old)return;
    if(!content?.trim()){bubbleSay('剪贴板里没有文字。');return;}
    field.setRangeText(content,start,end,'end');
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.focus({preventScroll:true});
  }catch{
    if(attempt===pasteVersion&&isQuickOpen())bubbleSay('无法读取剪贴板，请在输入框里粘贴。');
  }finally{trigger.disabled=false;}
}

async function clipboardLink() {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return '';
    const { Clipboard } = await import('@capacitor/clipboard');
    const { value } = await Clipboard.read();
    const found = String(value || '').match(CLIP_LINK);
    return found ? found[0] : '';
  } catch {
    return '';
  }
}

const clipHost = (link) => {
  try { return new URL(link).host.replace(/^www\./, ''); } catch { return link.slice(0, 24); }
};

function showClipHint(box, link, field) {
  const inner = box.querySelector('.insp-quick-inner');
  const label = inner?.querySelector('.insp-read-field');
  if (!inner || !label) return;
  let hint = inner.querySelector('[data-insp-clip]');
  if (!hint) {
    hint = document.createElement('p');
    hint.dataset.inspClip = '';
    hint.className = 'insp-read-clip';
    /* 只留「不用」：输入框里已经填好了，右边那颗「读一读」就是确认，
       再多一颗「读它」等于把同一件事摆两遍，人反而要停下来选。 */
    hint.innerHTML = '<span class="insp-clip-text"></span>'
      + '<button type="button" class="insp-clip-drop" data-insp-clip-drop>不用</button>';
    label.after(hint);
  }
  hint.querySelector('.insp-clip-text').textContent = `来自剪贴板 · ${clipHost(link)}`;
  hint.hidden = false;
  hint.querySelector('[data-insp-clip-drop]').onclick = () => {
    hint.hidden = true;
    field.value = '';
    field.style.removeProperty('height');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    syncVerb();
    fitBubble();
    field.focus({ preventScroll: true });
  };
}

/* 同一条链接只问一次：收起再打开，不该又冒出来一遍。 */
async function offerClipboardLink(box, field) {
  if (!field || field.value.trim()) return;
  const attempt=++pasteVersion;
  const link = await clipboardLink();
  if (attempt!==pasteVersion||!isQuickOpen() || !link || field.value.trim() || state.clipAsked === link) return;
  state.clipAsked = link;
  field.value = link;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  showClipHint(box, link, field);
  /* 一条公众号链接在这个宽度里要折成两行，框默认只有一行高，后半截看不见。
     撑到实际内容（上限还是 CSS 里那个 92）。 */
  field.style.height = 'auto';
  field.style.height = `${Math.min(field.scrollHeight, 92)}px`;
  syncVerb();
  fitBubble();
}

let readerOpener = null;
let readerRequest = null;
let reviewSave = null;

function beginReaderRequest(button, label) {
  if (readerRequest) return null;
  const request = {controller: new AbortController(), button, label: button.getAttribute?.('aria-label')||button.textContent};
  readerRequest = request;
  button.disabled = true;
  button.setAttribute?.('aria-label',label);
  const verb = button.form?.querySelector('.quick-verb');
  if(verb)verb.textContent=label;
  bubbleSay('');
  paintCands(null);
  return request;
}

function finishReaderRequest(request) {
  if (request !== readerRequest) return;
  readerRequest = null;
  request.button.disabled = false;
  request.button.setAttribute?.('aria-label',request.label);
  syncVerb();
}

function cancelReaderRequest() {
  if (!readerRequest) return;
  readerRequest.controller.abort();
  finishReaderRequest(readerRequest);
}

function closeReview(box) {
  if (reviewSave?.writing) return;
  reviewSave?.controller.abort();
  box.close();
}

function openReader(opener = null) {
  const box = quick();
  if (!box || isQuickOpen()) return;
  closeChat();
  readerOpener = opener;
  readBox().inert = false;
  box.dataset.open = 'true';
  quickEntry?.position(readBox());
  fitBubble();
  syncVerb();
  const field = box.querySelector('[data-insp-url]');
  if (field?.value) {
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 96)}px`;
  }
  void refreshQuickServices();
  /* 剪贴板里有链接就填进来（只在手机上、且输入框还是空的）；
     读得慢也没关系，人这时候正在等纸长开。 */
  void offerClipboardLink(box, field);
  if(!document.querySelector('dialog[open]'))field?.focus({preventScroll:true});
}

function closeReader() {
  const box = quick();
  if (!box || !isQuickOpen()) return;
  cancelReaderRequest();
  const form = readBox();
  if (form.contains(document.activeElement)) {
    if (readerOpener?.isConnected && readerOpener.getClientRects().length) readerOpener.focus({preventScroll:true});
    else focusQuickToggle();
  }
  readerOpener = null;
  pasteVersion++;
  form.inert = true;
  box.dataset.open = 'false';
  quickEntry?.rest();
  /* 候选跟这一次输入绑在一起：收起就清掉，下次打开是干净的。 */
  state.cands = [];
  state.candQuery = '';
  paintCands(null);
  const paid = box.querySelector('[data-insp-paid]');
  if (paid) paid.hidden = true;
}

function focusQuickToggle() {
  fish.box?.querySelector('.insp-fish-toggle')?.focus({preventScroll: true});
}

function syncDraft() {
  const box = fish.box;
  if(!box)return;
  const reader=readBox()?.querySelector('[data-insp-url]')?.value || '';
  const ask=chatBox()?.querySelector('[data-insp-chat-input]')?.value || '';
  box.classList.toggle('has-draft',Boolean(reader.trim() || ask.trim()));
  try {
    if (!chat.loading) {
      if (ask) chat.drafts.set(chat.thread.id,{ask,who:chatWho()});
      else chat.drafts.delete(chat.thread.id);
    }
    if (reader || chat.drafts.size) sessionStorage.setItem(QUICK_DRAFT, JSON.stringify({reader, asks:[...chat.drafts]}));
    else sessionStorage.removeItem(QUICK_DRAFT);
  } catch { /* 当前页的草稿仍在输入框内 */ }
}

/* ---------- 泡里的两件事 ----------
   同一个框认得出两种东西：
   ・一条链接、一整篇正文 → 拆成地点，摆到下面的卡组里一张一张过；
   ・一个地名（短、没链接、没标点）→ 直接问高德是哪一处，选一个存进「想去的地方」。
   地名为什么不一概当正文拆：地名是已经决定的地方，再拆一遍、再过一次卡、
   再核一遍坐标，每一步都在问一个已经有答案的问题；而且「高德没找到」时它还得存得下来。
   为什么不在打字时就搜：高德按次计费、一天 333 次，每敲一个字搜一次谁也受不了。 */

/* 「一段话」和「一个地名」的分界。宁可判错成正文（多花一次模型调用、还能删），
   也别把一整篇攻略当地名去搜（搜不到，还会被当成一个奇怪的地方存下来）。 */
const NAME_HINT = /怎么|如何|攻略|路线|行程|推荐|合集|清单|几天|两天|三天|周末|必去|打卡|哪|值得|好吃|好玩|注意|避雷|费用|门票|交通/;
function looksLikeName(text) {
  const value = String(text || '').trim();
  if (!value || value.length > 24) return false;
  if (/\/\/|www\./i.test(value)) return false;
  if (/\n/.test(value)) return false;
  if (/[\s，。、；：！？,.;:!?（）()]/.test(value)) return false;
  return !NAME_HINT.test(value);
}

/* 报错的长度没法预判（多半是接口原话），所以泡的高度是量出来的：
   把看得见的那几块加在一起，刚够装下就停 —— 宁可多 6px，也别把字切掉。 */
function bubbleSay(message) {
  const error = readBox()?.querySelector('.insp-read-error');
  if (error) error.textContent = message;
  fitBubble();
}

function fitBubble() {
  if(isQuickOpen())quickEntry?.position(readBox());
}

/* 候选一列：高德给的名字与地址。一行一个按钮，末行是「空结果」的退路。 */
function paintCands(query) {
  const box = document.querySelector('[data-insp-cands]');
  if (!box) return;
  state.candQuery = query || '';
  if (!query) { box.hidden = true; box.innerHTML = ''; fitBubble(); return; }
  const items = state.cands || [];
  box.hidden = false;
  box.innerHTML = items.length
    ? `<p class="insp-cands-hint">高德地图 · ${esc(state.searchedAt || '')} 查询 · 选一处存下</p>${items.map((item, index) => `<button type="button" class="insp-cand" data-insp-cand="${index}"><b>${esc(item.name)}</b><span>${esc(item.address || [item.city, item.district].filter(Boolean).join(' · '))}</span></button>`).join('')}`
    : `<p class="insp-cands-hint">本次高德查询没找到「${esc(query)}」</p><button type="button" class="insp-cand is-plain" data-insp-cand="plain"><b>就按这个名字存</b><span>没有坐标，去排行程时自己选点</span></button>`;
  fitBubble();
}

async function searchName(text, button) {
  const request = beginReaderRequest(button, '正在查找…');
  if (!request) return;
  try {
    /* 不带 city：地名可能是任何城市的。接口那一头有个默认城市，但它只是召回加权
       （city_limit=false），照样能跨省；一次搜回 0 条时还会去掉城市再搜一遍全国。 */
    const response = await fetch(`/api/search?q=${encodeURIComponent(text)}`, {signal:request.controller.signal});
    const data = await response.json();
    if (readerRequest !== request) return;
    if (data.mode === 'sample') {
      services = {...services, map:false};
      state.cands = [];
      paintCands(null);
      return;
    }
    if (!response.ok) throw new Error(data.error || '高德查询失败，请重试');
    state.searchedAt = new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
    /* 只摆三处：泡是浮在卡组上的，列四五行就把整页盖住了；三处里头挑不着，
       多半是人打得太笼统，往上补一个城市比重列一屏更有用。 */
    state.cands = (data.items || []).slice(0, 3);
    paintCands(text);
  } catch (e) {
    if (readerRequest === request) bubbleSay(e instanceof TypeError ? '网络连接失败，原文已保留，请重试。' : e.message);
  } finally {
    finishReaderRequest(request);
  }
}

/* 点中一处：收起泡，浮上来的是预填好的「存一个想去的地方」——
   名字、城市、地址、坐标都带过去，人只需要写一句为什么想去。 */
function clearReaderDraft(text) {
  const field = readBox()?.querySelector('[data-insp-url]');
  if (!field || !text || text !== field.value.trim()) return;
  field.value = '';
  field.style.removeProperty('height');
  syncDraft();
  syncVerb();
  closeReader();
}

function pickCand(value) {
  const field = readBox()?.querySelector('[data-insp-url]');
  const typed = field?.value.trim() || '';
  const item = value === 'plain' ? null : state.cands?.[Number(value)];
  if (value !== 'plain' && !item) return;
  /* 打完地名又改过几个字，候选就作废了（input 里已经清过一次，这里再兜一层）。 */
  const name = item ? item.name : (typed || state.candQuery);
  if (!name) return;
  state.cands = [];
  state.candQuery = '';
  closeReader();
  const saved = () => clearReaderDraft(typed);
  if (!item) { collectWish({name, source: 'manual'}, saved); return; }
  collectWish({
    name: item.name,
    city: item.city || '',
    address: item.address || '',
    placeId: item.id || '',
    location: Array.isArray(item.location) ? item.location.join(',') : '',
    category: item.category === 'origin' ? '' : item.category || '',
    source: 'search'
  }, saved);
}

/* 打字时就判一次，别等到按下去才说「这句其实不是素材」。
   判得准时只出一条灰旁注（「这句像在问，交给 AI」），
   判不出来才变成两枚能点的：解析成素材 / 交给 AI。
   判据全在 lib/input-route.js，那边有测试；这里只管怎么显示。 */
function syncVerb() {
  const field = document.querySelector('[data-insp-url]');
  const button = document.querySelector('[data-insp-read]');
  if (!field || !button || readerRequest) return;
  const text=field.value.trim();
  const label = uiName(looksLikeName(text)?'findPlace':'read');
  button.setAttribute('aria-label',label);
  button.form.querySelector('.quick-verb').textContent=text?label:'';
  const search = looksLikeName(text);
  const needed = search ? 'map' : 'model';
  paintService(readBox(), needed, search);
  button.disabled = !text || !services?.[needed];
  fitBubble();
}

function submitBubble(button) {
  if (readerRequest || button.disabled) return;
  const textarea = readBox()?.querySelector('[data-insp-url]');
  const text = textarea?.value.trim() || '';
  if (!text) {
    bubbleSay('先粘一条链接、一段正文，或者打一个地名');
    textarea?.focus();
    return;
  }
  if (!looksLikeName(text)) { readLink(button); return; }
  /* 同一个名字已经搜过一遍、候选还摆着：不再搜第二次。 */
  if (state.candQuery === text && !readBox()?.querySelector('[data-insp-cands]')?.hidden) return;
  searchName(text, button);
}


function resultStep(data, message = '', text = '') {
  state.reviewText = text;
  const box = dialog();
  box.querySelector('header h2').textContent = `拆出 ${data.cards.length} 处`;
  state.parsed = data;
  state.picked = new Set(data.cards.map((_, index) => index));
  const note = data.note || {};
  const title = note.title || data.routeName || '';
  box.querySelector('.insp-dialog-body').innerHTML = `
    ${title || note.author ? `<div class="insp-note">${note.author ? `<p class="insp-note-author">${esc(note.author)}</p>` : ''}${title ? `<p class="insp-note-title">${esc(title)}</p>` : ''}${data.routeName && data.routeName !== title ? `<p class="insp-note-route">${esc(data.routeName)}</p>` : ''}</div>` : ''}
    ${data.notice ? `<p class="insp-notice">${esc(data.notice)}</p>` : ''}
    <div class="insp-review">${data.cards.map((card, index) => `<label class="insp-review-row${state.picked.has(index) ? ' is-picked' : ''}"><input type="checkbox" data-insp-pick="${index}" ${state.picked.has(index) ? 'checked' : ''}><span class="insp-review-figure">${photoHtml(card)}</span><span class="insp-review-text"><b>${esc(card.name)}</b>${whereText(card) ? `<em>${esc(whereText(card))}</em>` : ''}${card.blurb ? `<span>${esc(card.blurb)}</span>` : ''}</span></label>`).join('')}</div>`;
  box.querySelector('.insp-review-footer').innerHTML = `
    <p class="insp-read-note insp-pick-count" role="status"></p>
    <p class="insp-dialog-error" role="alert">${esc(message)}</p>
    <div class="insp-dialog-foot">
      ${data.isRoute && data.cards.length > 1 ? '<button type="button" data-insp-save="split">分开保存</button><button type="button" class="primary" data-insp-save="pack">存成路线</button>' : '<button type="button" class="primary" data-insp-save="split">保存地点</button>'}
    </div>`;
  /* 勾选数要实时说出来：它不只是一个筛选，还是这次要花的高德检索次数。
     先勾点、后核对，就是为了让人在花之前看见「要花几处」。 */
  const count = box.querySelector('.insp-pick-count');
  const paintCount = () => {
    const n = state.picked.size;
    count.textContent = !n ? '请先选择地点' : services?.map ? `将向高德核对 ${n} 处地点的坐标` : `尚未连接高德，将保存 ${n} 处地点，坐标可稍后补。`;
    box.querySelectorAll('[data-insp-save]').forEach(button => { button.disabled = !n; });
  };
  paintCount();
  box.querySelectorAll('[data-insp-pick]').forEach(input => {
    input.addEventListener('change', () => {
      const index = Number(input.dataset.inspPick);
      if (input.checked) state.picked.add(index); else state.picked.delete(index);
      input.closest('.insp-review-row').classList.toggle('is-picked', input.checked);
      paintCount();
    });
  });
  if (!box.open) box.showModal();
  /* 焦点落在弹层上，不落在「关闭」上：showModal 默认把焦点交给第一个可聚焦元素，
     右上角那枚「关闭」就带出一圈描边，看着像被按下了。 */
  box.setAttribute('tabindex', '-1');
  box.focus({preventScroll: true});
}

async function readLink(button, {paid = false} = {}) {
  const form = readBox();
  const textarea = form?.querySelector('[data-insp-url]');
  const text = textarea?.value.trim() || '';
  if (!text) return;
  const request = beginReaderRequest(button, paid ? '正在读取…' : '正在读…');
  if (!request) return;
  const paidButton = form.querySelector('[data-insp-paid]');
  if (paidButton && !paid) paidButton.hidden = true;
  try {
    const response = await fetch('/api/inspiration/parse', {method: 'POST', signal:request.controller.signal, headers: {'content-type': 'application/json'}, body: JSON.stringify(paid ? {text, paid: true} : {text})});
    const data = await response.json();
    if (readerRequest !== request) return;
    /* 免费那一路没读到，但还有付费那条腿 —— 服务端不会自己换，把这一下留给用户按。 */
    if (data.code === 'paid-required') {
      bubbleSay(data.error || '免费通道没读到这篇');
      if (paidButton) paidButton.hidden = false;
      fitBubble();
      return;
    }
    if (!response.ok) throw new Error(data.error || '没读出来');
    if (!data.cards?.length) throw new Error('这篇笔记里没找到能去的地方');
    // 解析成功后还要确认保存。关闭确认页时保留输入，存入后再清空。
    closeReader();
    syncDraft();
    resultStep(data, '', text);
  } catch (e) {
    if (readerRequest === request) bubbleSay(e instanceof TypeError ? '网络连接失败，原文已保留，请重试。' : e.message);
  } finally {
    finishReaderRequest(request);
  }
}

/* 只核勾中的这几处。拆点那次没碰高德，坐标、地址、实景图都还没拿到 ——
   放在「点了存」之后、写库之前补上，失败就停在弹层里，不会留下半张没坐标的卡。 */
async function groundPicked(cards, city, signal) {
  const response = await fetch('/api/inspiration/ground', {method: 'POST', signal, headers: {'content-type': 'application/json'}, body: JSON.stringify({cards, city: city || ''})});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '坐标没核对成，再试一次');
  if (!data.cards?.length) throw new Error('坐标没核对成，再试一次');
  return data.cards;
}

async function save(mode) {
  const data = state.parsed;
  if (!data) return;
  const box = dialog();
  const error = box.querySelector('.insp-dialog-error');
  /* 勾选按序号过滤：卡片可能没有 id（还没入库），用序号最稳。 */
  const picked = data.cards.filter((_, index) => state.picked.has(index));
  if (!picked.length) { error.textContent = '至少留一处'; return; }
  if (reviewSave && !reviewSave.controller.signal.aborted) return;
  const request = {controller:new AbortController(), writing:false};
  reviewSave = request;
  const controls = box.querySelectorAll('[data-insp-save], [data-insp-pick]');
  const close = box.querySelector('[data-insp-close]');
  controls.forEach(control => { control.disabled = true; });
  const action = box.querySelector(`[data-insp-save="${mode}"]`);
  const label = action?.textContent;
  error.textContent = '';
  const mapConnected = Boolean(services?.map);
  try {
    if (action && mapConnected) action.textContent = '核对坐标…';
    const grounded = mapConnected ? await groundPicked(picked, data.city, request.controller.signal) : picked;
    if (request.controller.signal.aborted || !box.open || state.parsed !== data) return;
    request.writing = true;
    close.disabled = true;
    if (action) action.textContent = '正在保存…';
    const cards = mode === 'pack' ? grounded.map((card, index) => ({...card, order: index + 1})) : grounded;
    const body = {cards};
    if (mode === 'pack') body.pack = {name: data.routeName || data.note?.title || '一条路线', city: data.city || '', url: data.note?.url || '', title: data.note?.title || ''};
    const result = await changeShelf('/api/inspiration', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
    box.close();
    clearReaderDraft(state.reviewText);
    const missing = grounded.filter(card => !card.placeId);
    const tail = !missing.length ? '' : !mapConnected ? '，尚未连接高德，坐标可稍后补'
      : missing.some(card => card.geoError) ? `，${missing.length} 处坐标尚未核实，请稍后重试`
      : `，本次高德查询未匹配到 ${missing.length} 处，坐标可稍后补`;
    toast(result.saved ? (mode === 'pack' ? `存成一条路线，${result.saved} 处${tail}` : `存下 ${result.saved} 处${tail}`) : '这几处之前已经存过了','ok');
  } catch (e) {
    if (!request.controller.signal.aborted && box.open && state.parsed === data) error.textContent = e.message;
  } finally {
    if (reviewSave === request) {
      reviewSave = null;
      close.disabled = false;
      controls.forEach(control => { control.disabled = false; });
      if (action && label) action.textContent = label;
    }
  }
}

/* ---------- 投递 ---------- */

/* 投递只把点位交给「安排行程」，不带来源、不带顺序、不排时间。
   那边有自己的助手和排程引擎，这里越俎代庖就会做出第二套排程 —— 那正是要避免的。 */
function send(cards, label) {
  if (!cards.length) return;
  window.dispatchEvent(new CustomEvent('inspiration-drop', {detail: {cards, label}}));
}

async function drop(url, message) {
  try {
    await changeShelf(url, {method: 'DELETE'});
    if (message) toast(message, 'ok');
  } catch (e) {
    toast(e.message, 'fail');
  }
}

shelfChanges.addEventListener('change', event => {
  if (document.body.dataset.view === 'inspiration') apply(event.detail);
});

function apply(payload) {
  if (state.wall === payload.wall && state.packs === payload.packs) return;
  state.wall = payload.wall || [];
  state.packs = payload.packs || [];
  render();
}

let toastTimer = 0;
function toast(text, quiet = false) {
  let box = document.querySelector('.insp-toast');
  if (!box) { box = document.createElement('p'); box.className = 'insp-toast'; box.setAttribute('role', 'status'); document.body.append(box); }
  /* quiet = 浅灰那张。深色那张是「刚存进去了」这类结果，灰的那张是提醒 ——
     两件事不该长得一样。 */
  box.classList.toggle('is-quiet', Boolean(quiet));
  box.textContent = text;
  box.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('is-on'), quiet ? 2800 : 2600);
}

/* 这枚圆不只属于灵感页（11-20）：它挂在外壳上，计划、行程、灵感、个人四页都能看到。
   所以「认下部件、挂上事件」和「每次切页把它收回待机」要分成两步，
   由 app.js 在启动时调一次 mountQuickEntry，每次切页调一次 restQuickEntry。
   mountShelf 里也留着（幂等），免得哪天别的入口先把它叫起来。 */
export function mountQuickEntry() {
  prepareFish();
  bindChat();
}

/* 换页只收起当前层，不重置停靠位置和文本。 */
export function restQuickEntry() {
  closeReader();
  closeChat();
  quickEntry?.reset();
}

export async function mountShelf() {
  mountQuickEntry();
  restQuickEntry();
  try {
    apply(await ensureShelf({refresh: true}));
  } catch {
    /* 读不到就先空着。这是这一页的第一块，不该因为它没加载出来把「想去的地方」也拦住。 */
    render();
  }
  /* 一进来是「本地灵感」那一边：下面那枚「删掉……挑的」得认对边。 */
  setWishShelf(state.source);
  /* 空库时也要认路：线上灵感是按城市取牌的，「不知道你在哪」就只剩手打一个城名。
     这一步不会弹权限框 —— syncHomeCity 只在已经授权过时才自己定位。 */
  syncHomeCity();
  /* 一处都没攒过：先给线上那一屏。这一页的意义是「找点想去的地方」，
     让新用户先看一页「还没有素材」等于什么都没发生。 */
  if (!localTotal()) setSource('online');
  /* 旧版本可能留下自动接力的 planId。只保留日期，剩余地点须由用户再次确认。 */
  const saved = savedDay();
  const savedDates = Array.isArray(saved?.dates) && saved.dates.length ? saved.dates : (saved?.date ? [saved.date] : []);
  if (saved?.planId && savedDates.length) rememberDay({dates:savedDates});
}

document.addEventListener('click', event => {
  if(event.target.closest('#insp-fish,dialog.ai-dialog'))return;
  if (event.target.closest('[data-insp-settings]')) {
    settingsOrigin = event.target.closest('.insp-day-dialog') ? 'analysis' : activeQuickPanel() || 'online';
    return;
  }
  if (event.target.closest('[data-insp-service-retry]')) {
    const analysis = event.target.closest('#insp-day-analysis');
    refreshQuickServices().then(() => {
      if (analysis) { if (analysisOpen) paintAnalysis(); return; }
      if (!activeQuickPanel() && state.source === 'online' && document.body.dataset.view === 'inspiration') ensureOnline();
    });
    return;
  }
  if (event.target.closest('[data-insp-manual]')) {
    const name = isQuickOpen() ? readBox()?.querySelector('textarea')?.value.trim() || '' : '';
    collectWish({name, city: !name ? online.city || state.home || '' : '', source:'manual'}, () => clearReaderDraft(name));
    return;
  }
  const opener=event.target.closest('[data-insp-import]');
  if(opener){event.preventDefault();openQuickAction('reader',opener);return;}
  /* 面板开着的时候，点它外面就收 —— 和胶囊同一条规矩。
     **弹层开着时不算「外面」**：从 AI 那张纸条点进来的人，正在这层里挑日子，
     弹层和面板在视觉上本来就是两层纸。以前这里不管弹层，于是点日子、
     点「放进这一天」全被这一条吃掉 —— 按钮按下去什么都不发生、控制台干净，
     因为它压根没走到后面那几个分支。 */
  if (chatBox()?.dataset.open === 'true'
    && !event.target.closest('.insp-chat')
    && !event.target.closest('dialog')) {
    closeChat();
    return;
  }
  /* 点纸外面收起。弹层开着时不算：那时人是在做「勾哪几处」这件事。 */
  if (isQuickOpen() && !event.target.closest('.insp-quick') && !event.target.closest('dialog') && !document.querySelector('dialog[open]')) {
    closeReader();
  }
  if (event.target.closest('[data-insp-restore]')) { restoreDayPick(); return; }
  const unpick = event.target.closest('[data-insp-unpick]');
  if (unpick) { unpickDay(Number(unpick.dataset.inspUnpick)); return; }
  if (event.target.closest('[data-insp-undo]')) { undoDecision(); return; }
  const button = event.target.closest('[data-insp-view],[data-insp-no],[data-insp-yes],[data-insp-reshuffle],[data-insp-cand],[data-insp-save],[data-insp-send],[data-insp-send-pack],[data-insp-drop-card],[data-insp-drop-pack],[data-insp-paid],[data-insp-close],[data-insp-day],[data-insp-day-pick],[data-insp-day-land],[data-insp-day-open],[data-insp-go-plan],[data-insp-new-day],[data-insp-cal-open],[data-insp-multi],[data-insp-calendar-plan],[data-insp-analyze],[data-insp-city-pick],[data-insp-here],[data-insp-source],[data-insp-online-more],[data-insp-online-city],[data-insp-online-retry],[data-insp-online-restart],[data-insp-city-go],[data-insp-cat-pick],[data-insp-cat-go]');
  if (!button) return;
  /* 两颗切换里，线上那一颗要是已经有牌就直接换过去，没有才去问高德。 */
  if (button.dataset.inspSource) { event.preventDefault(); setSource(button.dataset.inspSource); return; }
  if (button.hasAttribute('data-insp-online-more')) { event.preventDefault(); loadOnline(nextBatch()); return; }
  /* 池子见底之后「从头再翻一遍」：看过哪些、看过哪些词全清掉，
     但城市留着 —— 要的是同一座城重新洗一遍，不是换一座。 */
  if (button.hasAttribute('data-insp-online-restart')) {
    event.preventDefault();
    online.seen = new Set();
    online.dup = 0;
    online.served = 0;
    online.pages = {};
    online.move = null;
    online.themes = [];
    online.recent = [];
    /* 落盘也跟着归零：不写这一下，刷新之后又恢复成「都翻过了」那一格。 */
    saveOnlineStore();
    loadOnline({city: online.city, theme: '', page: 1, served: 0, pages: {}});
    return;
  }
  if (button.hasAttribute('data-insp-online-retry')) { event.preventDefault(); loadOnline({}); return; }
  if (button.hasAttribute('data-insp-online-city')) { event.preventDefault(); openCityPicker(); return; }
  /* 卡面那一行点开「看哪一类」；选完就地重刷，不再点「换一批」。 */
  if (button.hasAttribute('data-insp-cat-pick')) { event.preventDefault(); openCatPicker(); return; }
  if (button.hasAttribute('data-insp-cat-go')) {
    event.preventDefault();
    const key = button.dataset.inspCatGo || '';
    closeCatPicker();
    switchCategory(key);
    return;
  }
  if (button.hasAttribute('data-insp-city-go')) { event.preventDefault(); cityByName(); return; }
  if (button.hasAttribute('data-insp-close')) { closeReview(dialog()); return; }
  if (button.hasAttribute('data-insp-city-pick')) { event.preventDefault(); openCityPicker(); return; }
  if (button.hasAttribute('data-insp-here')) { event.preventDefault(); syncHomeCity({ask: true}); return; }
  if (button.hasAttribute('data-insp-day')) {
    event.preventDefault();
    // 日历以待加入集合为准，等正在写入或撤回的那一张落定再打开。
    if (deckLocal.flying || deckOnline.flying) { toast('正在更新地点，请稍候'); return; }
    openDayPicker();
    return;
  }
  /* 一处没挑时那一扇门：关掉这张纸，直接开那趟行程的编辑页。
     不经过「挑日子」—— 他手上没有东西要放，进去是为了自己往里加。 */
  if (button.dataset.inspDayOpen) {
    event.preventDefault();
    const planId = button.dataset.inspDayOpen;
    document.querySelector('dialog.insp-day-dialog')?.close();
    if (planId) window.dispatchEvent(new CustomEvent('inspiration-open-plan', {detail: {planId}}));
    return;
  }
  /* 点一枚日子是「选中」，不是「就是它」。多选之后立刻落地会让人没法改主意，
     而选错一天要退回重来一遍 —— 落地交给下面那枚按钮。 */
  if (button.dataset.inspDayPick) {
    event.preventDefault();
    const [planId, date] = button.dataset.inspDayPick.split('|');
    if (!planId || !date) return;
    const key = `${planId}|${date}`;
    /* 一次只放一条行程：跨两条行程选日子，落地时只认得了其中一条。 */
    [...dayPick].forEach(item => { if (!item.startsWith(`${planId}|`)) dayPick.delete(item); });
    if (dayPick.has(key)) dayPick.delete(key); else dayPick.add(key);
    button.setAttribute('aria-pressed', dayPick.has(key) ? 'true' : 'false');
    document.querySelectorAll(`[data-insp-day-pick^="${planId}|"]`).forEach(item => {
      if (item !== button) item.setAttribute('aria-pressed', dayPick.has(item.dataset.inspDayPick) ? 'true' : 'false');
    });
    paintPick(planId);
    return;
  }
  if (button.dataset.inspDayLand) {
    event.preventDefault();
    const planId = button.dataset.inspDayLand;
    const dates = dayKeys(planId);
    /* 一枚日子都没选时那枚按钮是灰的，按不到这儿；一处没挑时这一屏也不列日子
       （见 paintOwnTrips），所以今天只有一种情形会进来：有东西要放、日子选好了。 */
    if (!dates.length) return;
    landDays(planId, dates);
    return;
  }
  /* 右下角那一枚：点开才去查天气、才问模型。再点一下收起 ——
     它就在纸的最下面，收起来之后日历还在原处，不必滚回去找。 */
  if (button.hasAttribute('data-insp-analyze')) {
    event.preventDefault();
    const open = !analysisOpen;
    setAnalysis(open);
    paintAnalysis();
    if (open) {
      /* 分析长在按钮上面，摊开时会把按钮往下顶：不把人送到那块字上，
         他按完就看到「正在分析…」闪一下，然后什么都没有。 */
      const box = document.getElementById('insp-day-analysis');
      if (box) requestAnimationFrame(() => box.scrollIntoView({block: 'nearest'}));
    }
    return;
  }
  /* 已经有一条行程，但这一批要去别的日子：把同一张日历放下来，另起一趟。
     再按一次就收回去 —— 收起来的时候，上面那几天还是原来那样可点。 */
  if (button.hasAttribute('data-insp-cal-open')) {
    event.preventDefault();
    calOpen = !calOpen;
    showCal(calOpen, true);
    if (calOpen) {
      paintCalSplit();
      document.querySelector('#insp-day-cal [aria-current="date"]')?.focus({preventScroll: true});
    } else {
      button.focus({preventScroll: true});
    }
    return;
  }
  /* 还没有行程（或另起一趟）时当场把这几天定下来：日期带过去，人到了那边只差选省市区。
     日期和这一批地方一起走 —— 光带日期的话，那边建出来是一张空行程，
     他刚挑的几处还在货架上躺着，等于白挑一遍。
     出发地不问：这几处在哪座城，就从那座城出门（见 public/app.js 的 cityOnly）。
     连续几天和不连续的几天走同一个请求：日历自己知道现在是什么模式。 */
  if (button.hasAttribute('data-insp-multi')) {
    event.preventDefault();
    const next=!dayMulti;
    if(!dayCal?.setMulti(next))return;
    dayMulti=next;button.setAttribute('aria-pressed',String(next));button.textContent=next?'切回单日':'选多天';return;
  }
  if (button.hasAttribute('data-insp-new-day')) {
    event.preventDefault();
    if (!dayPlansReady && dayPlansFailed && dayCards().length) {
      loadDayPlans(dayDialog(), ++dayPickerVersion);
      return;
    }
    const dates = [...(dayCal?.state().dates || [])].sort(), date=dates[0];
    if (!date) return;
    if (date < beijingToday()) {
      const note = document.getElementById('insp-day-note');
      if (note) { note.textContent = '所选日期已过去，请重新选择。'; note.scrollIntoView?.({block:'nearest'}); }
      dayCal.refresh({dropPast:true});
      return;
    }
    const cards = dayCards();
    if (!cards.length) {
      rememberDay({dates});
      document.querySelector('dialog.insp-day-dialog')?.close();
      toast('日期已记下，挑好想去的地方再加入');
      return;
    }
    if (!dayPlansReady) return;
    const matches = dayMatches(dates, cards);
    if (matches.length === 1) { landDays(matches[0].id, dates); return; }
    if (matches.length > 1) {
      const list = document.getElementById('insp-day-list');
      if (list) {
        list.hidden = false;
        list.innerHTML = `<p>选择要加入的行程，编排后再确认</p>${matches.map((plan, index) => {
          const names = (plan.places || []).filter(place => dates.includes(place.t)).slice(0, 3).map(place => place.n).filter(Boolean);
          const preview=dates.length>1?` · 预计 ${splitLine(cards,dates,dates.map(d=>Math.max(0,DAY_ROOM-(plan.places||[]).filter(p=>p.t===d).length)))}`:'';
          return `<button type="button" data-insp-calendar-plan="${esc(plan.id)}">${esc([plan.city, plan.title].filter(Boolean).join(' · ') || '行程')} · ${esc(plan.startTime || '时间未定')} · ${esc(names.join('、') || '当天还没有地点')} · 行程 ${index + 1}${plan.hasPendingEdit ? ' · 继续编辑' : plan.status === 'draft' ? ' · 草稿' : ''}${esc(preview)}</button>`;
        }).join('')}`;
        list.querySelector?.('[data-insp-calendar-plan]')?.focus({preventScroll: false});
      }
      return;
    }
    const place = batchCity(cards);
    const brief=document.querySelector('.insp-day-brief input:checked')?.value?.split('、');
    document.querySelector('dialog.insp-day-dialog')?.close();
    window.dispatchEvent(new CustomEvent('inspiration-day-request', {
      detail: {date, ...(brief?.length?{outingBrief:brief}:{}), endDate: dates.at(-1), dateMode: dates.length>1?'flexible':'range',selectedDates:dates, cards: cards.map(card => ({...dayPlace(card), placeId: card.placeId || '', inspirationKey:card.id || card.name})), city: place.spread ? '' : place.city}
    }));
    return;
  }
  if (button.dataset.inspCalendarPlan) {
    event.preventDefault();
    const dates = dayCal?.state().dates || [], id = button.dataset.inspCalendarPlan;
    if (dates.length && dayMatches(dates, dayCards()).some(plan => plan.id === id)) landDays(id, dates);
    return;
  }
  /* 还没有行程：把人送到「安排一次出发」，日期是那边的事，这边只负责指路。 */
  if (button.hasAttribute('data-insp-go-plan')) {
    event.preventDefault();
    document.querySelector('dialog.insp-day-dialog')?.close();
    document.querySelector('[data-root-view="plan"]')?.click();
    return;
  }
  if (button.dataset.inspView) { readingSpot = null; state.view = button.dataset.inspView; render(); return; }
  if (button.hasAttribute('data-insp-no')) { event.preventDefault(); decide('no'); return; }
  if (button.hasAttribute('data-insp-yes')) { event.preventDefault(); decide('yes'); return; }
  if (button.hasAttribute('data-insp-reshuffle')) { event.preventDefault(); restartDeck(); return; }
  if (button.hasAttribute('data-insp-cand')) { event.preventDefault(); pickCand(button.dataset.inspCand); return; }
  /* 用户自己按的这一下才走付费：上面那句报错说清了为什么免费没成，这一枚是他付的钱。 */
  if (button.hasAttribute('data-insp-paid')) {
    event.preventDefault();
    const read = readBox()?.querySelector('[data-insp-read]');
    if (read) readLink(read, {paid: true});
    return;
  }
  if (button.dataset.inspSave) { save(button.dataset.inspSave); return; }
  if (button.dataset.inspSend) {
    const card = findCard(button.dataset.inspSend);
    if (card) send([card], card.name);
    return;
  }
  if (button.dataset.inspSendPack) {
    const pack = state.packs.find(item => item.id === button.dataset.inspSendPack);
    if (pack) send(pack.items, pack.name);
    return;
  }
  if (button.dataset.inspDropCard) { drop(`/api/inspiration/${encodeURIComponent(button.dataset.inspDropCard)}`, '删掉了'); return; }
  if (button.dataset.inspDropPack) { drop(`/api/inspiration/packs/${encodeURIComponent(button.dataset.inspDropPack)}`, '整条删掉了'); }
});

/* 回车就办：这个框只有一件事，多按一次按钮是多余的。
   Shift + 回车留给换行 —— 粘整篇正文时还是要能分行。 */
document.addEventListener('keydown', event => {
  /* Esc 收起那张纸。焦点在纸上时先让浏览器自己处理（textarea 里没有 Esc 的含义），
     这里只兜底：纸开着就收。 */
  if (event.key === 'Escape' && isQuickOpen() && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    closeReader();
    return;
  }
  /* 候选摆着的时候，再回车不该再搜一次：同一个名字搜两遍是白花一次高德检索，
     而候选已经在眼前了 —— 这一步该动手的是「点哪一个」。 */
  const field = event.target.closest?.('[data-insp-url]');
  if (field && sendShortcut(event, {singleLine:true})) {
    event.preventDefault();
    const button = field.closest('[data-insp-form]')?.querySelector('[data-insp-read]');
    if (button && !button.disabled) button.form.requestSubmit(button);
    return;
  }
  /* 卡组上左右键 = 两张按钮。焦点在输入框或弹层里时不抢。
     线上那一屏没有「摊开」，所以它的 view 永远是 deck —— 不能用 state.view 判。 */
  if (!['ArrowRight', 'ArrowLeft'].includes(event.key) || event.defaultPrevented || event.repeat
    || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (document.body.dataset.view !== 'inspiration' || document.querySelector('dialog[open]')
    || isQuickOpen() || chatBox()?.dataset.open === 'true' || fish.box?.classList.contains('is-on')) return;
  const target = event.target;
  if (!target.matches?.('[data-insp-deck-card], [data-insp-yes], [data-insp-no]') || !target.closest?.('#insp-deck')) return;
  if (target.isContentEditable || target.closest?.('input, textarea, select, [role="tablist"], [role="slider"]')) return;
  if (state.source !== 'online' && state.view !== 'deck') return;
  if (!deckCards().length) return;
  if (event.key === 'ArrowRight') { event.preventDefault(); decide('yes'); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); decide('no'); }
});

document.addEventListener('submit', event => {
  /* 线上那一屏还没有城市时，那一屏本身就是一张「打一座城」的纸。 */
  const onlineForm = event.target.closest?.('[data-insp-online-form]');
  if (onlineForm) {
    event.preventDefault();
    const name = String(onlineForm.querySelector('#insp-online-city')?.value || '').trim();
    if (name) loadOnline({city: name});
    return;
  }
  const form = event.target.closest?.('[data-insp-form]');
  if (!form) return;
  event.preventDefault();
  const button = form.querySelector('[data-insp-read]');
  if (button) submitBubble(button);
});

document.addEventListener('input', event => {
  if (!event.target.closest?.('[data-insp-url]')) return;
  pasteVersion++;
  cancelReaderRequest();
  bubbleSay('');
  syncDraft();
  event.target.style.height='auto';
  event.target.style.height=Math.min(96,event.target.scrollHeight)+'px';
  fitBubble();
  /* 地名先检索，链接和正文先解析。
     改过字以后候选就作废 —— 留着几行旧名字，点下去存的是另一处。 */
  syncVerb();
  /* 一改字，「再读一次」就作废：那枚按钮说的是刚才那条链接。
     留着它，人会以为改完还得再按一下。 */
  const paid = document.querySelector('[data-insp-paid]');
  if (paid && !paid.hidden) { paid.hidden = true; fitBubble(); }
  if (state.cands.length || !document.querySelector('[data-insp-cands]')?.hidden) {
    const text = event.target.value.trim();
    if (text !== state.candQuery) { state.cands = []; paintCands(null); }
  }
});

