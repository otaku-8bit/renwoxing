import test from 'node:test';
import assert from 'node:assert/strict';
import {createProvider, classicThemes, foodThemes, isFoodTheme, CLASSIC_PAGES, rankClassics, orderClassics, pickClassic} from '../lib/provider.js';

/* 「线上灵感」这一批牌的取法：一个类型词换一批人。
   这里钉住三件容易回退的事：
   ① 同一次搜索会把「灵隐寺」和「灵隐寺-道济禅师殿」一起给回来 —— 子点不能进卡组；
   ② 混在结果里的商圈、步行街不是经典，判类别看类型码不看名字；
   ③ 有评分却明显偏低的（3.9 分的小庙）是长尾，不该占「经典」的位置。 */
const poi = (over = {}) => ({
  id: over.id || 'p1',
  name: over.name || '灵隐寺',
  location: '120.101,30.240',
  typecode: over.typecode || '110202',
  type: over.type || '风景名胜;风景名胜;国家级景点',
  cityname: over.cityname || '杭州市',
  adname: over.adname || '西湖区',
  address: over.address || '法云弄1号',
  photos: over.photos ?? [{ url: 'http://store.is.autonavi.com/showpic/a' }],
  business: over.business ?? { rating: '4.8', keytag: '寺庙', opentime_today: '07:30-18:00' },
});

const serve = pois => createProvider({
  key: 'test',
  fetcher: async () => ({ ok: true, json: async () => ({ status: '1', pois }) }),
});

test('子点不进卡组：同一处的门殿塔只留最长的那条', async () => {
  const p = serve([
    poi({ id: 'a', name: '灵隐寺' }),
    poi({ id: 'b', name: '灵隐寺-道济禅师殿' }),
    poi({ id: 'c', name: '杭州西湖风景名胜区-钱王祠' }),
    poi({ id: 'd', name: '杭州西湖风景名胜区-敕建净慈禅寺' }),
  ]);
  const { items } = await p.classics('杭州');
  assert.deepEqual(items.map(item => item.name), ['灵隐寺']);
});

test('商圈与步行街不进卡组，判类别看类型码', async () => {
  const p = serve([
    poi({ id: 'shop', name: '湖滨步行街', typecode: '060100', type: '购物服务;特色商业街;步行街' }),
    poi({ id: 'park', name: '虎跑公园', typecode: '110101', type: '风景名胜;公园广场;公园' }),
  ]);
  const { items } = await p.classics('杭州');
  assert.deepEqual(items.map(item => item.id), ['park']);
});

test('3.8 分以下才是长尾；没有评分的老景区仍然留下', async () => {
  const p = serve([
    poi({ id: 'low', name: '南禅净寺', business: { rating: '3.9', keytag: '寺庙' } }),
    poi({ id: 'bad', name: '某处小庵', business: { rating: '3.2', keytag: '寺庙' } }),
    poi({ id: 'good', name: '雷峰塔景区', business: { rating: '4.8', keytag: '4A景区' } }),
    poi({ id: 'plain', name: '西湖', business: undefined }),
  ]);
  const { items } = await p.classics('杭州');
  /* 3.9 留着（分档最下一层，排得靠后），3.2 一张都不给。 */
  assert.deepEqual(new Set(items.map(item => item.id)), new Set(['low', 'good', 'plain']));
});

/* region 只影响召回权重，不管范围：城名打错时高德不报错，直接给全国的结果。
   实测「不存在城」搜出来是北京的天坛。不按 cityname 认一遍，
   界面会煞有介事地写「不存在城的经典去处」。 */
test('认城市：别的城的结果不进这一屏', async () => {
  const p = serve([
    poi({ id: 'right', name: '灵隐寺', cityname: '杭州市' }),
    poi({ id: 'wrong', name: '天坛公园', cityname: '北京市' }),
    poi({ id: 'blank', name: '某个按省命名的景区', cityname: '' }),
  ]);
  const { items } = await p.classics('杭州');
  assert.deepEqual(items.map(item => item.id), ['right', 'blank']);
  const gz = serve([poi({ id: 'gz1', name: '陈家祠', cityname: '广州市' })]);
  assert.equal((await gz.classics('广州')).items.length, 1);
});

test('卡面：城市归一、坐标成串、图上 https、事实行拼评分与营业时间', async () => {
  const p = serve([poi()]);
  /* 用「名胜古迹」而不是「古镇」：这一处是灵隐寺，古镇那道主题闸会把它拦掉
     （见 lib/theme-fit.js），这条测的是卡面不是主题。 */
  const { items, theme, next, page } = await p.classics('杭州', '名胜古迹');
  const card = items[0];
  assert.equal(theme, '名胜古迹');
  assert.equal(page, 1);
  /* 轮转：这一圈给了「名胜古迹」，下一个就是数组里排在它后面的那个词。 */
  assert.equal(next, classicThemes[classicThemes.indexOf('名胜古迹') + 1]);
  assert.equal(card.city, '杭州');
  assert.equal(card.location, '120.101,30.24');
  assert.match(card.photo, /^https:/);
  assert.equal(card.blurb, '4.8 分 · 寺庙 · 07:30-18:00');
  assert.equal(card.source, 'online');
  assert.equal(card.art, 'temple');
  /* 顶上那行小字走的是插画那一套字，不是高德的「国家级景点」——不然一屏全是同一行。 */
  assert.equal(card.kindLabel, undefined);
});

test('类型词只在白名单里轮换，乱传的退回第一个', async () => {
  const p = serve([]);
  const odd = await p.classics('杭州', '随便一个词');
  assert.equal(odd.theme, classicThemes[0]);
  for (const word of classicThemes) {
    const { theme } = await p.classics('杭州', word);
    assert.equal(theme, word);
  }
});

/* 轮转：一圈七个词各给一页，轮完一圈回头翻第 2 页。
   这条链断在任何一环，要么同一批重复出现，要么某个词的后面几页永远看不到。 */
test('每个词一圈只给一页，轮完一圈回头翻第二页', async () => {
  const served = 0;
  const pages = {};
  const seen = [];
  let served_ = served;
  let pages_ = pages;
  for (let i = 0; i < classicThemes.length; i += 1) {
    const pick = pickClassic('', { served: served_, pages: pages_ });
    assert.equal(pick.page, 1, `第 ${i + 1} 批不该翻到第 ${pick.page} 页`);
    seen.push(pick.theme);
    served_ = pick.move.served;
    pages_ = pick.move.pages;
  }
  /* 七个词各出现一次、一个不落，顺序就是数组顺序。 */
  assert.deepEqual(seen, classicThemes);
  /* 第二圈从第一个词的第 2 页开始。 */
  const second = pickClassic('', { served: served_, pages: pages_ });
  assert.equal(second.theme, classicThemes[0]);
  assert.equal(second.page, 2);
});

test('一个词翻满五页就跳过；七个词全翻满就收尾', async () => {
  /* 把「名胜古迹」记成已翻满，下一批就该绕开它。 */
  const skipOne = pickClassic('', { served: 0, pages: { 名胜古迹: CLASSIC_PAGES } });
  assert.notEqual(skipOne.theme, '名胜古迹');
  /* 七个词全翻满 → null，界面据此出「都翻过了」那一屏。 */
  const full = Object.fromEntries(classicThemes.map(word => [word, CLASSIC_PAGES]));
  assert.equal(pickClassic('', { served: 0, pages: full }), null);
  assert.equal(pickClassic('', { served: 99, pages: full }), null);
});

/* 「一直换」靠的是轮转 + 跨批去重。轮转保证词在变，去重（前端）保证点不重复。
   这条测轮转本身：任意连续 30 批里，同一个词不该连着出现两次以上。 */
test('连续换三十批，类型一直在变', async () => {
  let served = 0;
  let pages = {};
  const words = [];
  for (let i = 0; i < 30; i += 1) {
    const pick = pickClassic('', { served, pages });
    if (!pick) break;
    words.push(pick.theme);
    served = pick.move.served;
    pages = pick.move.pages;
  }
  assert.ok(words.length >= 25, `只换得出 ${words.length} 批，太少了`);
  for (let i = 1; i < words.length; i += 1) {
    assert.notEqual(words[i], words[i - 1], `第 ${i} 批和第 ${i + 1} 批是同一个词`);
  }
  /* 七个词都在用，吃食也在里面 —— 不然「换一批」换的还是庙和馆。 */
  assert.deepEqual(new Set(words), new Set(classicThemes));
  assert.ok(words.some(isFoodTheme), '三十批里一口吃的都没有');
});

test('吃的排得够早：第四批就该是吃的', async () => {
  let served = 0;
  let pages = {};
  const firstFour = [];
  for (let i = 0; i < 4; i += 1) {
    const pick = pickClassic('', { served, pages });
    firstFour.push(pick.theme);
    served = pick.move.served;
    pages = pick.move.pages;
  }
  /* 五个景点词全翻完才给吃的 = 人要滑二十五批才见到第一碗面，那时候早走了。 */
  assert.ok(firstFour.some(isFoodTheme), `前四批全是景点：${firstFour.join(' / ')}`);
});

/* 第一次进这一屏给最稳的那批；随机从第二屏才开始。 */
test('一个词都没看过时给第一个词', async () => {
  const p = serve([]);
  const { theme } = await p.classics('杭州', '');
  assert.equal(theme, classicThemes[0]);
});

/* 分档随机：4.5 以上那层先出、出得多，4.0 那层往后走，3.8 以下不给；
   同一层里谁先谁后每回不同。排序是读缓存之后才做的，所以这里直接测 rankClassics。 */
test('按 0.5 分档随机：高分先出、档内不固定、低分不越档', async () => {
  const cards = [
    { id: 'top', rating: 5 },
    { id: 'a', rating: 4.8 }, { id: 'b', rating: 4.8 },
    { id: 'd', rating: 4.4 }, { id: 'e', rating: 4.1 },
    { id: 'plain', rating: null },
    { id: 'g', rating: 3.9 },
    { id: 'bad', rating: 3.5 },
  ];
  const firsts = new Set();
  let topBeforeLow = 0;
  for (let i = 0; i < 120; i += 1) {
    const items = rankClassics(cards);
    /* 3.8 以下一张都不出现。 */
    assert.ok(!items.some(item => item.id === 'bad'));
    assert.equal(items.length, 7);
    /* 5 分那张（在最高一档、该档只有它）大多排在 4.4 之前，但不是每次 —— 这就是「分级随机」。 */
    const at = id => items.findIndex(item => item.id === id);
    if (at('top') < at('d')) topBeforeLow += 1;
    firsts.add(items[0].id);
  }
  assert.ok(topBeforeLow > 60, `满分那张只有 ${topBeforeLow}/120 次排在 4.4 前面，档位没起作用`);
  assert.ok(firsts.size > 1, '头一张每次都是同一处，随机等于没做');
  assert.deepEqual(rankClassics([]), []);
});

test('没有配置地图时给空的，不编造推荐', async () => {
  const p = createProvider({ key: '' });
  const { items, mode } = await p.classics('杭州');
  assert.deepEqual(items, []);
  assert.equal(mode, 'sample');
  await assert.rejects(() => p.classics(''), /先选一座城/);
});

/* 「一直在推相同的东西」的根因就在这条链上：
   server 已经算好「这个词、第 2 页」再调进来，provider 以前只认 served / pages，
   拿空 pages 又算一遍 —— 每个词每次都算回第 1 页。词在轮换、地点没换，
   五页的池子实际只用了第一页。所以 page 必须由调用方说了算。 */
test('调用方给第几页就取第几页，不再自己从 served 重算', async () => {
  const asked = [];
  const p = createProvider({
    key: 'test',
    fetcher: async url => {
      asked.push(url.searchParams.get('page_num'));
      return { ok: true, json: async () => ({ status: '1', pois: [poi()] }) };
    },
  });
  const second = await p.classics('杭州', '博物馆', { page: 2 });
  assert.equal(second.page, 2);
  assert.equal(asked.at(-1), '2');
  assert.equal(second.theme, '博物馆');
  /* 传了 page 就不再理 served / pages：那两个是「从哪开始算」，
     这里已经算完了，再算一次就是回到第一页。 */
  const again = await p.classics('杭州', '博物馆', { page: 3, served: 0, pages: {} });
  assert.equal(again.page, 3);
  assert.equal(asked.at(-1), '3');
  /* 页码上限跟词页上限一致：高德第 10 页起一律空，不能翻过去。 */
  const over = await p.classics('杭州', '博物馆', { page: CLASSIC_PAGES + 3 });
  assert.equal(over.page, CLASSIC_PAGES);
});

test('同一个词连给满页，每页都换 page_num，不回头', async () => {
  const asked = [];
  const p = createProvider({
    key: 'test',
    fetcher: async url => {
      asked.push(Number(url.searchParams.get('page_num')));
      return { ok: true, json: async () => ({ status: '1', pois: [poi()] }) };
    },
  });
  for (let page = 1; page <= CLASSIC_PAGES; page += 1) {
    const got = await p.classics('杭州', '古镇', { page });
    assert.equal(got.page, page);
  }
  assert.deepEqual(asked, Array.from({ length: CLASSIC_PAGES }, (_, index) => index + 1));
});

/* 吃的走另一套门槛。11-03 实测：杭州「杭帮菜」25 条里 6 条 4.9、14 条 4.7、
   6 条 4.6 —— 餐饮评分普遍就是 4.6~4.9，门槛定在 4.3 等于只剔掉明显不合格的。
   而没有人均的餐厅说不清是哪一档，卡上那句事实会空掉。 */
test('吃的：4.3 分 + 必须有人均，类型码走 05', async () => {
  const dish = (over = {}) => poi({
    typecode: over.typecode || '050100',
    type: '餐饮服务;中餐厅;中餐厅',
    business: over.business ?? { rating: '4.7', cost: '77.00', keytag: '浙江菜', opentime_today: '10:30-21:00' },
    ...over,
  });
  const p = serve([
    dish({ id: 'ok', name: '杭州酒家(延安路店)' }),
    dish({ id: 'low', name: '某家小馆', business: { rating: '4.2', cost: '50.00', keytag: '浙江菜' } }),
    dish({ id: 'free', name: '没标人均的店', business: { rating: '4.8', keytag: '浙江菜' } }),
    dish({ id: 'hall', name: '明日宾馆', typecode: '050000', business: { rating: '4.9', cost: '300.00' } }),
  ]);
  const { items, theme } = await p.classics('杭州', '本地菜');
  assert.equal(theme, '本地菜');
  assert.deepEqual(items.map(item => item.name), ['杭州酒家(延安路店)']);
  const card = items[0];
  assert.equal(card.art, 'food');
  /* 事实行：人均在最前 —— 这类卡唯一能拿来比价的就是这个数。 */
  assert.equal(card.blurb, '人均 ￥77 · 4.7 分 · 浙江菜');
  assert.equal(card.costPerPerson, 77);
});

/* 景点卡不能被食品那套门槛误伤：4.3 分、没有人均的老景区照样要留下（西湖）。 */
test('景点不受食品门槛影响：4.3 分、没有人均也留下', async () => {
  const p = serve([
    poi({ id: 'lake', name: '西湖', business: { rating: '4.3' } }),
    poi({ id: 'temple', name: '灵隐寺', business: { rating: '4.8', keytag: '寺庙', opentime_today: '07:30-18:00' } }),
  ]);
  const { items } = await p.classics('杭州', '名胜古迹');
  assert.deepEqual(items.map(item => item.id), ['lake', 'temple']);
  assert.equal(items[0].art, 'water');
  assert.equal(items[0].costPerPerson, null);
});

/* 吃的保持高德原序，景点才分桶洗牌。
   这条是实测逼出来的：杭州「本地菜」原序头一个是杭州酒家（￥77），
   按分数分桶之后头一个变成 4.9 分的「欧记大排档·江西景德菜」—— 给杭州人推江西菜，
   比「头一张总是同一家」更糟。而高德对「本地菜」的排序里本来就含了本地这层判断。 */
test('吃的按原序，景点才分桶', async () => {
  const food = [
    { id: 'a', rating: 4.7, name: '杭州酒家' },
    { id: 'b', rating: 4.9, name: '欧记大排档·江西景德菜' },
    { id: 'c', rating: 4.6, name: '楼外楼' },
  ];
  for (let i = 0; i < 8; i += 1) {
    assert.deepEqual(orderClassics(food, true).map(item => item.id), ['a', 'b', 'c']);
  }
  /* 景点那张走分档随机：4.8 那两张（高分档）大多排在 4.4 前面，但不能是死的 ——
     严格排死会让低一档的永远露不了面（一批只端几张，队尾的等于没有）。 */
  const sight = [
    { id: 'a', rating: 4.8 }, { id: 'b', rating: 4.8 }, { id: 'c', rating: 4.4 },
  ];
  const firsts = new Set();
  let lowLast = 0;
  for (let i = 0; i < 60; i += 1) {
    const out = orderClassics(sight, false);
    if (out[2].id === 'c') lowLast += 1;
    firsts.add(out[0].id);
  }
  assert.ok(lowLast > 15, `4.4 那张只有 ${lowLast}/60 次排在最后，档位没起作用`);
  assert.ok(firsts.size > 1);
});

test('实景候选仅来自当前高德地点，多图保持顺序，原有无图过滤仍生效',async()=>{
 const urls=['https://store.is.autonavi.com/a','https://aos-comment.amap.com/b'];
 const p=serve([poi({id:'yes',photos:urls.map(url=>({url}))}),poi({id:'no',name:'青山寺',photos:[]})]);
 const {items}=await p.classics('杭州');
 assert.deepEqual(items.map(card=>card.placeId),['yes']);assert.deepEqual(items[0].photoUrls,urls);
 assert.equal(items[0].photo,urls[0]);
});
