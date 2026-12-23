import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNoteUrl, resolveSource, expandShortUrl, readJson, artKind, buildCards, groundPoints, applyGrounding} from '../lib/notes.js';
import {validateCard, cardKey, dedupeCards, groupInspirations, rowToCard} from '../lib/inspiration.js';
import {readPage, pickContent, pickTitle, htmlToText, isPrivateHost, canonicalUrl, sourceId, sliceElement} from '../lib/webnote.js';

/* 这一组守的是素材库的四条口径：
   ① 链接只认认得的形态，认不出编号的不猜；但普通网页是认得的 —— 交给 webnote 去读；
   ② 模型给的 JSON 要能挡住「说一句话再给 JSON」「围栏包着」「字段不对」三种情况；
   ③ 卡片清洗：名字必填、http 图丢弃、坏坐标丢弃；
   ④ 路线包里的顺序是内容的一部分，单独的卡按时间倒序 —— 两种排序不能混。 */

const card = (over = {}) => ({
  name: '纯阳观', blurb: '藏着一方不被打扰的中式净土。', city: '广州', district: '海珠区',
  address: '漱珠岗', location: '113.27,23.09', category: 'temple', placeId: 'B00140UG0V',
  photo: 'https://store.is.autonavi.com/showpic/x.jpg', art: 'temple', order: 2,
  tags: ['广州citywalk'], note: {platform: 'xiaohongshu', id: 'n1', title: '海珠半日', url: 'https://www.xiaohongshu.com/explore/n1', author: ''},
  ...over
});

test('链接：四种分享形态都能直接抠出编号', () => {
  const xhs = parseNoteUrl('https://www.xiaohongshu.com/explore/000000000000000000001000?xsec_token=AB');
  assert.equal(xhs.platform, 'xiaohongshu');
  assert.equal(xhs.id, '000000000000000000001000');
  assert.equal(xhs.short, false);
  // 去掉那一串 query，存进库里的链接不该带着自己的会话参数
  assert.equal(xhs.url, 'https://www.xiaohongshu.com/explore/000000000000000000001000');

  assert.equal(parseNoteUrl('https://www.xiaohongshu.com/discovery/item/000000000000000000001000').id, '000000000000000000001000');
  assert.equal(parseNoteUrl('https://www.douyin.com/video/0000000000000001001').platform, 'douyin');
  assert.equal(parseNoteUrl('https://v.douyin.com/DemoShare0/').short, true);
});

test('链接：从聊天软件复制带包装的，也得剥干净再认', () => {
  /* 从聊天记录、文档里复制常见三种包装。`]` 不在排除字符里，
     剥不掉的话短链会带着 `](https://…` 去展开，报「没跟通」——
     看着像小红书读不了，其实是链接多长了一截。 */
  for (const wrapped of [
    '[https://xhslink.cn/o/DemoShare1](https://xhslink.cn/o/DemoShare1)',
    '<https://xhslink.cn/o/DemoShare1>',
    '（https://xhslink.cn/o/DemoShare1）',
    'https://xhslink.cn/o/DemoShare1 戳【小红书】围观这篇内容！'
  ]) {
    const link = parseNoteUrl(wrapped);
    assert.equal(link.url, 'https://xhslink.cn/o/DemoShare1', wrapped);
    assert.equal(link.short, true, wrapped);
  }
  // 带 token 的直接链接，尾巴上的括号也不能粘进 token 里
  const tidy = parseNoteUrl('看这个 https://www.xiaohongshu.com/explore/000000000000000000001000?xsec_token=AB1) 复制');
  assert.equal(tidy.id, '000000000000000000001000');
  assert.equal(tidy.shareUrl, 'https://www.xiaohongshu.com/explore/000000000000000000001000?xsec_token=AB1');
});

test('链接：认不出编号的不猜，但普通网址当网页读', () => {
  assert.throws(() => parseNoteUrl(''), /请先粘贴链接/);
  // 微博没有专门接口，但它是网页 —— 认，能不能读出正文交给 webnote 那一层判
  assert.equal(parseNoteUrl('https://weibo.com/1234/abcd').platform, 'web');
  assert.equal(parseNoteUrl('https://mp.weixin.qq.com/s?__biz=MzA3&mid=1&idx=1').platform, 'web');
  // 短链能认出「要跟一次」，但绝不在这里瞎填一个 id
  const short = parseNoteUrl('http://xhslink.com/a/DemoShare2');
  assert.equal(short.short, true);
  assert.equal(short.id, '');
  // 一段既没链接又不是正文的话，不能说成「读不了网页」
  assert.throws(() => parseNoteUrl('今天天气不错'), /没找到链接/);
});

/* 小红书这一路有个容易踩空的地方：整段分享文案里的短链是 `xhslink.com`，
   它不带笔记编号，得跟着跳一次才拿得到。跳过去之后可能落到三种地方：
   ① 笔记页（/explore/… 或 /discovery/item/…）→ 能用；
   ② 小红书首页（笔记删了、链接过期，实测就是这么跳的）→ 不能用；
   ③ 商品页（很多短链本来就是商品）→ 不是笔记。
   ①：跟出来；②③：说清楚是哪种，别让用户以为「不支持小红书」。 */
test('链接：小红书短链跟出笔记算成功', async () => {
  const hops = {
    'http://xhslink.com/a/DemoShare3': 'https://www.xiaohongshu.com/discovery/item/000000000000000000001000?xsec_token=AB&source=app_share'
  };
  const fetchImpl = async url => ({status: 307, headers: {get: () => hops[url] || null}});
  const hit = await expandShortUrl('http://xhslink.com/a/DemoShare3', {fetchImpl});
  assert.equal(hit.platform, 'xiaohongshu');
  assert.equal(hit.id, '000000000000000000001000');
});

test('链接：短链跳到小红书首页（笔记没了）要说没能展开，不能说成读网页', async () => {
  const fetchImpl = async () => ({status: 307, headers: {get: () => 'http://www.xiaohongshu.com'}});
  await assert.rejects(expandShortUrl('http://xhslink.com/a/dead', {fetchImpl}), /短链接没能展开/);
});

test('链接：短链跳到商品页，说的是商品不是笔记', async () => {
  const fetchImpl = async () => ({status: 302, headers: {get: () => 'https://www.xiaohongshu.com/goods-detail/000000000000000000001002?xsec_token=XB'}});
  await assert.rejects(expandShortUrl('https://xhslink.com/m/Xp7aMiLANM', {fetchImpl}), /商品/);
});

test('链接：短链跳到别家网站，还是当网页读', async () => {
  const fetchImpl = async () => ({status: 302, headers: {get: () => 'https://mp.weixin.qq.com/s?__biz=MzA3&mid=1&idx=1'}});
  const hit = await expandShortUrl('http://xhslink.com/a/x', {fetchImpl});
  assert.equal(hit.platform, 'web');
});

/* 实测踩到的一处：用户 11-02 贴的是 `xhslink.cn`（App 现在两种后缀都会发），
   识别里只写了 `.com`，于是这条掉进「当普通网页读」，抓回来是短链页自己的 404。
   界面上看着像「小红书读不了」，其实是压根没走 TikHub 那条接口。 */
test('链接：xhslink.cn 也是小红书短链，不能当网页去抓', async () => {
  const short = parseNoteUrl('http://xhslink.cn/a/DemoShare2');
  assert.equal(short.short, true);
  assert.equal(short.id, '');
  const fetchImpl = async () => ({status: 307, headers: {get: () => 'https://www.xiaohongshu.com/explore/000000000000000000001000?xsec_token=AB'}});
  const hit = await expandShortUrl('http://xhslink.cn/a/DemoShare2', {fetchImpl});
  assert.equal(hit.platform, 'xiaohongshu');
  assert.equal(hit.id, '000000000000000000001000');
});

test('链接：别家网页的地址里带 xhslink 字样，不能被当成小红书短链', () => {
  // 域名才作数，路径里出现什么都不算
  assert.equal(parseNoteUrl('https://example.com/xhslink.cn/a/x').platform, 'web');
  assert.equal(parseNoteUrl('https://notxhslink.com/a/x').platform, 'web');
});

test('链接：小红书的首页、作者主页、商品页各自有话说，不混成「没读出正文」', () => {
  assert.throws(() => parseNoteUrl('https://www.xiaohongshu.com/'), /没有笔记编号/);
  assert.throws(() => parseNoteUrl('https://www.xiaohongshu.com/explore'), /没有笔记编号/);
  assert.throws(() => parseNoteUrl('https://www.xiaohongshu.com/user/profile/5b9d1d1e'), /作者的主页/);
  assert.throws(() => parseNoteUrl('https://www.xiaohongshu.com/goods-detail/69b7b0'), /商品/);
});

test('链接：连正文一起粘进来也算，纯正文也认', () => {
  const prose = '广州 citywalk 路线推荐。第一站去十香园，藏在巷子深处，岭南画派的摇篮，院子小但很干净。'
    + '从江南西地铁站出来，先在老社区里穿行，独立咖啡店和糖水铺交错分布，走十分钟就到。';
  assert.equal(resolveSource(prose).platform, 'text');
  assert.equal(resolveSource(prose).body, prose);
  // 带链接的分享文案，仍然是链接优先
  assert.equal(resolveSource('看看这个 https://www.douyin.com/video/0000000000000001001 复制打开').platform, 'douyin');
  // 太短的一行字不算正文：那多半是手滑粘了半句
  assert.throws(() => resolveSource('广州'), /没找到链接/);
});

/* ---------- 读网页 ---------- */

const 公众号页 = `
<html><head>
<title>广州10条Citywalk路线 | 用脚步认识广州</title>
<meta property="og:title" content="广州10条Citywalk路线 | 用脚步认识广州">
</head><body>
<div class="rich_media_area">
  <h1 class="rich_media_title" id="activity-name"> 广州10条Citywalk路线 </h1>
  <a id="js_name">来穗见面</a>
  <div class="rich_media_content" id="js_content" style="visibility:hidden;">
    <section><p>荔湾线以永庆坊为起点，穿过恩宁路连绵千米的骑楼街。</p></section>
    <section><div><p>拐进逢源路、多宝路，脚下是麻石路，头顶是满洲窗。</p></div></section>
    <section><p>最后在荔枝湾涌边坐下来，看小舟划过水面，尝一碗传统糖水。</p></section>
  </div>
</div>
<script>var msg = "这段不该出现";</script>
</body></html>`;

test('读网页：公众号正文从 #js_content 里取，脚本和标题栏都不混进来', () => {
  const text = pickContent(公众号页);
  assert.match(text, /永庆坊为起点/);
  assert.match(text, /荔枝湾涌边坐下来/);
  assert.doesNotMatch(text, /不该出现/, 'script 里的内容不能当正文');
  assert.doesNotMatch(text, /visibility/, 'style 属性不能漏进正文');
  assert.equal(pickTitle(公众号页), '广州10条Citywalk路线');
});

test('读网页：嵌套的 section 要配平，不能截在第一个 </div>', () => {
  const box = /<div[^>]*id="js_content"/i.exec(公众号页);
  const block = sliceElement(公众号页, box.index);
  assert.match(block, /荔枝湾涌边坐下来/, '第三个 section 必须在里面');
  assert.doesNotMatch(block, /<\/body>/, '不能一口吞到整页结尾');
});

test('读网页：没结构的时候靠段落密度兜底', () => {
  const plain = `<html><body><div><nav><a>首页</a><a>关于</a></nav>
    <div>${'<p>这条巷子藏在老城深处，走进去能看见红砖墙和一整排榕树，安静得很。</p>'.repeat(4)}</div></body></html>`;
  assert.match(pickContent(plain), /红砖墙和一整排榕树/);
  // 只有导航、没有内容块的页面，抽不出东西就说抽不出，不硬凑
  assert.equal(pickContent('<html><body><nav><a>首页</a></nav></body></html>'), '');
});

test('读网页：正文太短就说读不出，不拿导航栏充数', async () => {
  await assert.rejects(
    readPage('https://example.com/x', {fetchImpl: async () => new Response('<html><body><nav>首页 关于 联系</nav></body></html>', {status: 200, headers: {'content-type': 'text/html'}})}),
    /没读出正文/
  );
});

test('读网页：403 说的是「不让读」，不是「网络不好」', async () => {
  await assert.rejects(
    readPage('https://zhuanlan.zhihu.com/p/1', {fetchImpl: async () => new Response('', {status: 403})}),
    /不让程序读/
  );
  await assert.rejects(
    readPage('https://example.com/gone', {fetchImpl: async () => new Response('', {status: 404})}),
    /404/
  );
});

/* 这一条是线上真遇到的：人自己复制的链接浏览器里打得开，程序去读却吃到 404 ——
   带反爬的站对「没有 referer 的直连」就是这个反应。所以 404 不能当场下结论，
   先带上 referer 再敲一次；只有第二遍也不成，才按 404 说给用户听。 */
test('读网页：404 先带 referer 再敲一次门，第二遍读到正文就算读到了', async () => {
  const seen = [];
  const body = '<html><head><title>沙面半日</title></head><body><article><p>'
    + '沙面岛上的老洋房沿着珠江一路排开，下午四点光线最好，从沙面南街走到北街，再折回沙面北街看教堂。'.repeat(3)
    + '</p></article></body></html>';
  const note = await readPage('https://example.com/a-post', {
    fetchImpl: async (url, init) => {
      seen.push(init.headers.referer || '');
      return seen.length === 1
        ? new Response('', {status: 404})
        : new Response(body, {status: 200, headers: {'content-type': 'text/html; charset=utf-8'}});
    }
  });
  assert.equal(seen.length, 2, '404 之后应该还有一次');
  assert.equal(seen[0], '', '第一遍不带 referer');
  assert.equal(seen[1], 'https://example.com/a-post', '第二遍把这一页自己当 referer');
  assert.equal(note.title, '沙面半日');
  assert.match(note.content, /沙面岛/);
});

test('读网页：跳去内网的链接一律不读', async () => {
  // 第一跳是公网，302 到 192.168 —— 只查第一跳就会漏过去
  const hops = [];
  await assert.rejects(
    readPage('https://example.com/go', {
      fetchImpl: async url => {
        hops.push(String(url));
        return new Response('', {status: 302, headers: {location: 'http://192.168.1.1/admin'}});
      }
    }),
    /本机或内网/
  );
  assert.equal(hops.length, 1, '到内网那一跳就该停，不该继续请求');

  for (const host of ['localhost', '127.0.0.1', '10.0.0.5', '172.20.1.1', '169.254.169.254', '192.168.31.1', '[::1]']) {
    assert.equal(isPrivateHost(host), true, `${host} 应该被挡住`);
  }
  for (const host of ['mp.weixin.qq.com', 'example.com', '8.8.8.8', '172.32.0.1']) {
    assert.equal(isPrivateHost(host), false, `${host} 是公网，不该挡`);
  }
});

test('读网页：同一篇的不同分享链接算出同一个编号', () => {
  const a = 'https://mp.weixin.qq.com/s?__biz=MzA3&mid=10000001&idx=1&sn=abc&chksm=def&scene=21#rd';
  const b = 'http://mp.weixin.qq.com/s?__biz=MzA3&mid=10000001&idx=1&sn=zzz&chksm=qqq';
  assert.equal(sourceId(a), sourceId(b), '同一篇，编号必须一样');
  assert.notEqual(sourceId(a), sourceId('https://mp.weixin.qq.com/s?__biz=MzA3&mid=10000001&idx=2'));
  // 跟踪参数不该留在存下来的链接里
  assert.doesNotMatch(canonicalUrl('https://example.com/a?utm_source=x&id=7'), /utm_source/);
  assert.match(canonicalUrl('https://example.com/a?utm_source=x&id=7'), /id=7/);
});

test('读网页：反过来从页面 HTML 里解实体、换行', () => {
  assert.equal(htmlToText('<p>十香园&nbsp;&amp;&nbsp;晓港</p>'), '十香园 & 晓港');
  assert.equal(htmlToText('<p>一去</p><p>二来</p>'), '一去\n二来');
  assert.equal(htmlToText('&#x5e7f;&#24030;'), '广州');
});

test('模型输出：围栏、前导话、裸 JSON 都能读', () => {
  const body = '{"city":"广州","isRoute":true,"routeName":"海珠半日","tags":[],"points":[{"name":"纯阳观","blurb":"","order":1}]}';
  assert.equal(readJson(body).points[0].name, '纯阳观');
  assert.equal(readJson('好的，这是结果：\n' + body).points.length, 1);
  assert.equal(readJson('```json\n' + body + '\n```').city, '广州');
});

test('模型输出：坏 JSON 与不合 schema 的都报错，不写半截结果', () => {
  assert.throws(() => readJson('这篇笔记写得真好'), /没能从这篇笔记里读出地点/);
  assert.throws(() => readJson('{"points":[{"name"'), /没能读懂/);
  // order 超出上限、points 不是数组，都属于「读懂了但不是要的东西」
  assert.throws(() => readJson('{"city":"广州","isRoute":true,"routeName":null,"tags":[],"points":"纯阳观"}'), /抽出来的内容不对/);
});

test('地名清洁：城市名、区名不当年点，名字原样保留', () => {
  // 模型实测会把「海珠」「江南西」当点位混进来，这里守的是「别在代码里替它补正」
  assert.equal(validateCard(card({name: '  中山大学广州南校区 '})).name, '中山大学广州南校区');
  assert.throws(() => validateCard({name: '   '}), /没有地名/);
  assert.throws(() => validateCard({}), /没有地名/);
});

test('卡片清洗：http 图升级保留，坏坐标丢掉', () => {
  /* 这条原来是「http 图丢掉」，2026-11-02 改了：高德老二图床只给 http，
     丢掉等于把一半景点图扔了。升级成 https 再收，坏坐标照旧不算数。 */
  const dirty = validateCard(card({photo: 'http://store.is.autonavi.com/x.jpg', location: '海珠区漱珠岗'}));
  assert.equal(dirty.photo, 'https://store.is.autonavi.com/x.jpg');
  assert.equal(dirty.location, '');
  assert.equal(validateCard(card({photo: 'javascript:alert(1)'})).photo, '');
  assert.equal(validateCard(card({location: '113.27,23.09'})).location, '113.27,23.09');
});

test('标签最多六个，空的和带井号的都收拾干净', () => {
  const value = validateCard(card({tags: ['#广州', ' ', 'citywalk', 'a', 'b', 'c', 'd', 'e']}));
  assert.equal(value.tags.length, 6);
  assert.equal(value.tags[0], '#广州');
});

test('判重：同一篇笔记里的同名点算同一个，不同笔记的同名点不算', () => {
  assert.equal(cardKey(card()), 'xiaohongshu:n1:纯阳观');
  // 手填的卡没有笔记，退回「地名 + 城市」
  assert.equal(cardKey(card({note: {}})), 'manual:广州:纯阳观');
  // 「广州」和「广州市」是同一座城，不能被当成两张卡
  assert.equal(cardKey(card({note: {}, city: '广州市'})), 'manual:广州:纯阳观');

  const {fresh, skipped} = dedupeCards([card(), card(), card({note: {platform: 'xiaohongshu', id: 'n2'}})], []);
  assert.equal(fresh.length, 2);
  assert.deepEqual(skipped, ['纯阳观']);
});

test('判重：库里已有的不重复存', () => {
  const {fresh, skipped} = dedupeCards([card(), card({name: '十香园', order: 4})], [card()]);
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].name, '十香园');
  assert.deepEqual(skipped, ['纯阳观']);
});

test('分组：包里的按顺序，包外的按时间倒序', () => {
  const rows = [
    rowToCard({id: 'a', name: '十香园', packId: 'p', orderIndex: 4, createdAt: '2026-11-01T10:00:00Z', tags: '[]'}),
    rowToCard({id: 'b', name: '中山大学南校区', packId: 'p', orderIndex: 1, createdAt: '2026-11-01T10:00:00Z', tags: '[]'}),
    rowToCard({id: 'c', name: '沙面', packId: '', orderIndex: 0, createdAt: '2026-11-01T09:00:00Z', tags: '[]'}),
    rowToCard({id: 'd', name: '东山口', packId: '', orderIndex: 0, createdAt: '2026-11-01T11:00:00Z', tags: '[]'})
  ];
  const grouped = groupInspirations(rows, [{id: 'p', name: '海珠半日', createdAt: '2026-11-01T10:00:00Z'}]);
  assert.deepEqual(grouped.packs[0].items.map(i => i.name), ['中山大学南校区', '十香园']);
  assert.deepEqual(grouped.wall.map(i => i.name), ['东山口', '沙面']);
  assert.equal(grouped.total, 4);
});

test('分组：包被删了，里面的卡回到墙上，不凭空消失', () => {
  const rows = [rowToCard({id: 'a', name: '纯阳观', packId: 'gone', orderIndex: 1, createdAt: '2026-11-01T10:00:00Z', tags: '[]'})];
  const grouped = groupInspirations(rows, []);
  assert.equal(grouped.packs.length, 0);
  assert.deepEqual(grouped.wall.map(i => i.name), ['纯阳观']);
});

test('插画类别：按名字里的字判，判不出归 other', () => {
  assert.equal(artKind('晓港公园'), 'park');
  assert.equal(artKind('纯阳观'), 'temple');
  assert.equal(artKind('十香园'), 'garden');
  assert.equal(artKind('青铜器博物馆'), 'museum');
  assert.equal(artKind('某某咖啡馆'), 'coffee');
  assert.equal(artKind('天河路'), 'street');
  assert.equal(artKind('白云山'), 'mountain');
  assert.equal(artKind('珠江'), 'water');
  assert.equal(artKind('无名小店'), 'other');
  // 高德给的分类也算线索：名字看不出来时靠它
  assert.equal(artKind('未知场所', '公园'), 'park');
});

test('插画类别：这几处是真文章里判错过的，逐条钉住', () => {
  // 「面」被当成饭馆 —— 沙面岛是一个岛
  assert.equal(artKind('沙面岛'), 'water');
  // 「海」被当成水 —— 镇海楼是一座楼
  assert.equal(artKind('镇海楼'), 'street');
  // 「宫」原先不在道观那一类里，落到了 other
  assert.equal(artKind('三元宫'), 'temple');
  // 「园」比「艺术馆」先命中，被画成花园
  assert.equal(artKind('逵园艺术馆'), 'museum');
  // 「湾」「河」抢在「古镇」「洋房」前面，被画成一片水
  assert.equal(artKind('沙湾古镇'), 'street');
  assert.equal(artKind('新河浦民国洋房群'), 'street');
  // 收紧 food 之后，「面馆」还得能认出来
  assert.equal(artKind('竹升面馆'), 'food');
  assert.equal(artKind('老字号糖水铺'), 'food');
  // 学校要压过「山」：中山大学不是一座山
  assert.equal(artKind('中山大学广州南校区'), 'school');
});

test('插画类别：有高德分类码就以码为准，名字一个字都不看', () => {
  // 花港观鱼名字里带「观」，按名字会被画成道观；码是 110200（风景名胜），判不出就归 other
  assert.equal(artKind('花港观鱼', '', '110200'), 'other');
  // 真正的道观，高德在第三级分出来了
  assert.equal(artKind('法喜讲寺', '', '110205'), 'temple');
  assert.equal(artKind('三元宫', '', '110205'), 'temple');
  // 公园广场整段
  assert.equal(artKind('杭州植物园', '', '110103'), 'park');
  assert.equal(artKind('湖滨公园', '', '110101'), 'park');
  // 科教文化
  assert.equal(artKind('浙江省博物馆', '', '140100'), 'museum');
  assert.equal(artKind('浙江西湖美术馆', '', '140400'), 'museum');
  assert.equal(artKind('大屋顶书馆', '', '140500'), 'book');
  assert.equal(artKind('中国美术学院', '', '141201'), 'school');
  // 餐饮与咖啡（0505 必须比 05 先命中，否则咖啡被当成饭馆）
  assert.equal(artKind('某某咖啡', '', '050501'), 'coffee');
  assert.equal(artKind('某某面馆', '', '050100'), 'food');
  // 码为空时退回名字
  assert.equal(artKind('晓港公园', '', ''), 'park');
});

test('模型把「没有」写成字符串 null：当没有处理，别让「null」出现在界面上', () => {
  /* 实测一次解析里 routeName 回的是字符串 "null"，结果弹层写着「这条叫「null」」，
     存下来那条路线的名字也叫 null。zod 认它是合法字符串，只能在出模型之后洗。 */
  const data = readJson(JSON.stringify({
    city: '广州', isRoute: true, routeName: 'null', tags: ['广州citywalk', 'null'],
    points: [{name: '十香园', blurb: 'null', order: 1}, {name: 'null', blurb: '', order: 2}]
  }));
  assert.equal(data.routeName, null);
  assert.deepEqual(data.tags, ['广州citywalk']);
  assert.equal(data.points.length, 1);
  assert.equal(data.points[0].blurb, '');
  // 真名字要留下，别把「无名小店」这种也当成没写
  assert.equal(readJson(JSON.stringify({city: '广州', isRoute: false, routeName: null, tags: [], points: [{name: '无名小店', blurb: '', order: null}]})).points[0].name, '无名小店');
});

test('组卡：高德核到的坐标与图补进卡，核不到就留空', async () => {
  const extracted = {
    city: '广州', isRoute: true, routeName: '海珠半日', tags: ['广州citywalk'],
    points: [{name: '纯阳观', blurb: '中式净土', order: 1}, {name: '楼下那家', blurb: '', order: null}]
  };
  const grounded = [
    {name: '纯阳观', placeId: 'B00140UG0V', city: '广州市', district: '海珠区', address: '漱珠岗', location: '113.27,23.09', category: 'temple', photo: 'https://x/a.jpg'},
    {name: '楼下那家', placeId: '', city: '', district: '', address: '', location: '', category: '', photo: ''}
  ];
  const cards = buildCards(extracted, {platform: 'xiaohongshu', id: 'n1', title: '海珠半日', url: 'https://x/n1', author: '阿岚'}, grounded);
  assert.equal(cards[0].placeId, 'B00140UG0V');
  /* 高德给的是「广州市」，界面上一律写「广州」——
     不然同一张卡上「广州市 · 海珠区」，别处又写「广州 · 海珠区」。 */
  assert.equal(cards[0].city, '广州');
  assert.equal(cards[0].art, 'temple');
  assert.equal(cards[1].placeId, '');
  assert.equal(cards[1].photo, '');
  // 没有 order 的点按出现先后补位，卡片列表里不能有空号
  assert.equal(cards[1].order, 2);
  // 每张卡都带着来源，单独投递出去之后还知道从哪来
  assert.equal(cards[1].note.author, '阿岚');
});

test('核对回填：只补坐标那一栏，名字、原话、来源、顺序一个字都不动', async () => {
  /* 拆点与核对分两次请求之后，第二次拿回来的只有 geo 那一份，
     卡片本来的东西必须原样带过去 —— 否则用户勾选时看到的那句话，
     存完就没了，看起来像被程序改写了一遍。 */
  const extracted = {
    city: '广州', isRoute: true, routeName: '海珠半日', tags: ['广州citywalk'],
    points: [{name: '十香园', blurb: '红砖小楼', order: 1}, {name: '楼下那家', blurb: '', order: 2}]
  };
  const cards = buildCards(extracted, {platform: 'xiaohongshu', id: 'n1', title: '海珠半日', url: 'https://x/n1', author: '阿岚'});
  // 拆点那一刻还没有高德分类，只能按名字判成「园林」
  assert.equal(cards[0].art, 'garden');
  const out = applyGrounding(cards, [
    {name: '十香园', placeId: 'B0', city: '广州市', district: '海珠区', address: '江南大道中', location: '113.3,23.1', category: '纪念馆', photo: 'https://x/a.jpg'},
    {name: '楼下那家', placeId: '', city: '', district: '', address: '', location: '', category: '', photo: '', geoError: '查询失败'}
  ]);
  assert.equal(out[0].placeId, 'B0');
  assert.equal(out[0].city, '广州');
  assert.equal(out[0].district, '海珠区');
  assert.equal(out[0].photo, 'https://x/a.jpg');
  // 拿到分类之后要重判一次，「园」不再把它画成花园
  assert.equal(out[0].art, 'museum');
  assert.equal(out[0].blurb, '红砖小楼');
  assert.equal(out[0].order, 1);
  assert.equal(out[0].note.author, '阿岚');
  assert.equal(out[0].tags[0], '广州citywalk');
  // 没核上的留空，但仍带着城市；失败原因留着，跟「没这一处」分开
  assert.equal(out[1].placeId, '');
  assert.equal(out[1].city, '广州');
  assert.match(out[1].geoError, /查询失败/);
});

test('核对回填：核对结果比卡片少也不会错位或抛错', async () => {
  const extracted = {city: '广州', isRoute: false, routeName: null, tags: [], points: [{name: '纯阳观'}, {name: '十香园'}]};
  const cards = buildCards(extracted, {platform: 'web', id: '', title: '一篇', url: 'https://x/a', author: ''});
  const out = applyGrounding(cards, [{name: '纯阳观', placeId: 'B1', city: '广州市'}]);
  assert.equal(out[0].placeId, 'B1');
  assert.equal(out[1].placeId, '');
  assert.equal(out[1].photo, '');
  assert.equal(out[1].city, '广州');
});

test('高德核对：名字完全一致的优先，沾边的退一条，差太远的不认', async () => {
  const provider = {
    search: async name => {
      if (name === '十香园') return [{id: 'A', name: '十香园纪念馆', city: '广州市', photos: []}];
      if (name === '纯阳观') return [{id: 'B', name: '纯阳观', city: '广州市', photos: [{url: 'https://x/b.jpg'}]}];
      return [{id: 'C', name: '完全不相干的地方', city: '广州市', photos: []}];
    }
  };
  const out = await groundPoints([{name: '十香园'}, {name: '纯阳观'}, {name: '沙面'}], {provider, city: '广州'});
  assert.equal(out[0].placeId, 'A');
  assert.equal(out[1].placeId, 'B');
  assert.equal(out[1].photo, 'https://x/b.jpg');
  assert.equal(out[2].placeId, '');
  // 底稿城市仍然保留，不至于因为没查到就整张卡没有城市
  assert.equal(out[2].city, '广州');
});

test('高德核对：查询抛错不影响其余点位', async () => {
  const provider = {
    search: async name => {
      if (name === '坏点') throw new Error('额度用完了');
      return [{id: 'B', name, city: '广州市', photos: []}];
    }
  };
  const out = await groundPoints([{name: '坏点'}, {name: '纯阳观'}], {provider, city: '广州'});
  assert.equal(out[0].placeId, '');
  assert.equal(out[1].placeId, 'B');
  // 抛错和「没这一处」要分得开：前者是临时的，重新解析一次可能就有了
  assert.match(out[0].geoError, /额度用完/);
  assert.equal(out[1].geoError, '');
});

test('高德核对：名字被括起来也认，但两字名不乱认', async () => {
  const provider = {
    search: async name => {
      if (name === '镇海楼') return [{id: 'Z', name: '广州博物馆(镇海楼展区)', city: '广州市', photos: []}];
      // 两字名只走「前两字相同」这一条，绝不靠包含关系乱认
      return [{id: 'Y', name: '某某沙面商场', city: '广州市', photos: []}];
    }
  };
  const out = await groundPoints([{name: '镇海楼'}, {name: '沙面'}], {provider, city: '广州'});
  assert.equal(out[0].placeId, 'Z');
  assert.equal(out[1].placeId, '');
});

test('高德核对：配额撞墙不重试，白花一次调用', async () => {
  let calls = 0;
  const provider = {
    search: async () => {
      calls++;
      throw Object.assign(new Error('已达到本次规划地图调用上限'), {safeMap: true});
    }
  };
  const out = await groundPoints([{name: '十香园'}], {provider, city: '广州'});
  assert.equal(calls, 1, '配额问题重试也会再撞，没必要');
  assert.match(out[0].geoError, /调用上限/);
});

test('空包不显示：连存两次同一篇笔记留下的空壳不该出现在列表里', () => {
  const rows = [rowToCard({id: 'a', name: '纯阳观', packId: 'p', orderIndex: 1, createdAt: '2026-11-01T10:00:00Z', tags: '[]'})];
  const grouped = groupInspirations(rows, [
    {id: 'p', name: '海珠半日', createdAt: '2026-11-01T10:00:00Z'},
    {id: 'empty', name: '海珠半日', createdAt: '2026-11-01T10:00:00Z'}
  ]);
  assert.equal(grouped.packs.length, 1);
  assert.equal(grouped.packs[0].id, 'p');
});

test('只有原城市同名且有 POI 的命中提供照片，兄弟地点和异地同名不借图',async()=>{
 const urls=['https://store.is.autonavi.com/one','https://aos-comment.amap.com/two'];
 const row=(id,name,city,photos=urls)=>({id,name,city,photos:photos.map(url=>({url}))});
 let calls=0;
 const provider={search:async name=>{
   calls++;
   return [row('wrong-city',name,'苏州'), row('store',name+'小吃店','广州'), ...(name==='永庆坊'?[row('expected',name,'广州市')]:[])];
 }};
 const points=[{name:'永庆坊'},{name:'西关大屋'}];
 const grounded=await groundPoints(points,{city:'广州',provider});
 assert.equal(calls,2);assert.equal(grounded[0].placeId,'expected');
 assert.deepEqual(grounded[0].photoUrls,urls);assert.deepEqual(grounded[1].photoUrls,[]);
 const built=buildCards({city:'广州',points},{},grounded);
 const saved=validateCard(built[0]);
 assert.deepEqual(rowToCard({...saved,photoUrls:JSON.stringify(saved.photoUrls)}).photoUrls,urls);
 assert.deepEqual(rowToCard({...saved,photoUrls:'broken'}).photoUrls,[urls[0]]);
 assert.deepEqual(applyGrounding(points,grounded)[0].photoUrls,urls);
 assert.deepEqual(applyGrounding(points,grounded.reverse())[1].photoUrls,[]);
});
test('示例模式不查找地点，也不把样例坐标或照片填入真实攻略',async()=>{
 let calls=0;
 const [card]=await groundPoints([{name:'广州塔'}],{city:'广州',provider:{mode:'sample',search:()=>{calls++;return [];}}});
 assert.equal(calls,0);assert.equal(card.location,'');assert.deepEqual(card.photoUrls,[]);
 assert.match(card.geoError,/尚未连接/);
});
