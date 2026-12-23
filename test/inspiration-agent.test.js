import test from 'node:test';
import assert from 'node:assert/strict';
import {compactForModel, answerIsUsable, askedStyle, INSPIRATION_PROMPT, createInspirationTools,
  planStep, SHAPES, MODE_LABELS, sceneSource} from '../lib/agent/inspiration.js';
import {MODES, modeText, pickScenes} from '../lib/agent/scenes.js';

/* 给模型的这一份只留能判断的东西。照片、描述、地址全文放进去没用，
   还会把注意力从「怎么串起来」引到「这地方多好看」。 */
test('给模型的地点只留白名单字段', () => {
  const out = compactForModel({
    id: 'B0FFH2RSTG',
    name: '西湖风景名胜区',
    city: '杭州',
    district: '西湖区',
    typeLabel: '风景名胜 · 国家级景点',
    rating: 4.7,
    hours: '24小时',
    costPerPerson: null,
    location: [120.149385, 30.245342],
    photos: [{url: 'https://example.com/a.jpg'}],
    blurb: '一大段描述',
    address: '西湖区龙井路 1 号',
  });
  assert.equal(out.name, '西湖风景名胜区');
  assert.equal(out.where, '杭州西湖区');
  assert.equal(out.rating, 4.7);
  assert.deepEqual(out.location, [120.149385, 30.245342]);
  assert.ok(!('photos' in out), '照片不该进提示词');
  assert.ok(!('blurb' in out), '描述不该进提示词');
  assert.ok(!('address' in out), '地址全文不该进提示词');
  assert.ok(!('costPerPerson' in out), '没有人均时不该出现这个键');
});

test('没有名字就不给模型', () => {
  assert.equal(compactForModel({rating: 4.5}), null);
  assert.equal(compactForModel(null), null);
});

test('坐标不是两个数就不往下传', () => {
  assert.ok(!('location' in compactForModel({name: '某处', location: ['120.1']})));
  assert.ok(!('location' in compactForModel({name: '某处', location: '120.1,30.2'})));
});

/* 这几条是「不许乱来」的那部分，以前被人手删过，钉在测试里。
   删掉任何一条，模型就会开始编门票、编店名，或者写成一篇长攻略。 */
test('提示词里那几条硬约束还在', () => {
  for (const line of [
    '三百五十字',
    '不许编数字',
    '硬约束',
    '门票价格高德不提供',
    '返程地点与截止时间',
    '预算是上限',
    '只核实可能改变结论的关键路段',
    '返程终点或耗时未知就明说',
  ]) {
    assert.ok(INSPIRATION_PROMPT.includes(line), `提示词里缺了「${line}」`);
  }
});

/* 「一次给三套」是这一版拿掉的东西：信息不够的时候那三套只能靠猜，
   一次六百字，人还没决定要不要出门就被灌了一屏。
   默认只问一句；问出来了只写那一套；他明说要对比，才给两三套。 */
test('只写一套时，标题必须是那三个名字之一', () => {
  assert.ok(SHAPES.one.includes('只写一套'));
  for (const label of MODE_LABELS) assert.ok(SHAPES.one.includes(label), `标题名缺了「${label}」`);
  assert.ok(!/两到三套/.test(SHAPES.one));
});

test('要多套那条只在明确要求时才有，而且必须真的不同', () => {
  assert.ok(SHAPES.all.includes('两到三套'));
  assert.ok(SHAPES.all.includes('不能是同一批地点换顺序'));
  assert.ok(SHAPES.all.includes('至少有两样不一样'), '说不出哪里不一样，就等于三套换顺序');
  /* 「都行 / 你定」是另一条路：他自己挑一套，不是把三套都摆出来。 */
  assert.ok(SHAPES.any.includes('自己挑一套'));
  assert.ok(!/两到三套/.test(SHAPES.any));
});

/* 第二轮他只回了一个「② 安静待着」。时间和预算全在第一轮那句里 ——
   只看这一句，「预算 200」「明天下午」都会丢，半天被排成一整天，
   而且是那种「看着挺对、细看不对」的错。 */
test('上一轮说过的时间和预算，这一轮只回一个数字也要接着算', () => {
  const history = [
    { role: 'user', content: '明天下午有空，预算 200，别太远' },
    { role: 'assistant', content: '今天想怎么过？① 出去逛 ② 安静待着 ③ 有点仪式感' },
    { role: 'user', content: '②' },
  ];
  const source = sceneSource('安静待着', history);
  assert.match(source, /预算 200/);
  const keys = pickScenes({ text: source });
  assert.ok(keys.includes('budget'), '预算丢了');
  assert.ok(keys.includes('time'), '半天丢了');
  /* 只有他自己说的那两句；我上一轮回复里的猜测不带进来。 */
  assert.ok(!source.includes('出去逛'), '把我自己说的话也当成他的了');
});

/* 这一段直接决定「问完会不会被自己那句『没说完』推着继续往下写」。
   判错两个方向都难受：判太松，方案段里带个问号就提前截断；
   判太紧，问一句之后又被逼出三套 —— 等于没改。 */
test('问一句的回复认得出，带方案的回复认不出', () => {
  const ask = '今天想怎么过？\n① 出去逛 —— 多走多看\n② 安静待着 —— 少赶路\n③ 有点仪式感 —— 一顿正经饭';
  assert.equal(askedStyle(ask), true);
  /* 三套方案里也会出现这三个名字，但它是长文、也没有那个问号。 */
  assert.equal(askedStyle('安静待着：茶叶博物馆 · 17:30 回 · 估 140。出去逛：湖滨→花港 · 18:00 回 · 估 180。有没有更合适的？'), false);
  assert.equal(askedStyle('好的，我看看。'), false);
  /* 问句里常常先复述一句「按你预算 200 算」—— 那是背景，不是方案，
     不能因为这个数字把这一轮判成「已经给过方案」，否则它问完还会被推着往下写。 */
  assert.equal(askedStyle('按明天下午出发、预算 200、地铁公交来算。今天想怎么过？\n① 出去逛 —— 多走多看\n② 安静待着 —— 少赶路\n③ 有点仪式感 —— 一顿正经饭'), true);
});

test('三个过法各有各的筛法、走法、写法', () => {
  for (const mode of MODES) {
    const text = modeText(mode.key);
    assert.ok(text.includes('【这一次按「' + mode.label + '」写】'), `${mode.label} 没标出来`);
    assert.match(text, /筛：类型落在/, `${mode.label} 没说筛什么`);
    assert.match(text, /走：\d/, `${mode.label} 没说怎么走`);
    assert.match(text, /写：/, `${mode.label} 没说怎么写`);
  }
  /* 差异要能验证：安静那一套一处至少坐满一小时，出去逛一处只停 40–60 分。 */
  assert.match(modeText('quiet'), /久坐时可以留满 1 小时/);
  assert.match(modeText('wander'), /40–60 分钟/);
  assert.match(modeText('ritual'), /只安排 1 个高光/);
});

/* 什么时候算说完 —— 这条判据直接决定「用户拿到的是方案还是半句话」。
   以前是数步数，步数一到就停，停在「我先核实一下」上，人只看到这半句。 */
test('过程话术不算说完', () => {
  assert.equal(answerIsUsable('接下来我先核实一下营业时间和路线用时。'), false);
  assert.equal(answerIsUsable('我看到你存过花港观鱼和虎跑，都在西湖附近，正好可以串成一条路线。接下来我先核实一下营业时间和路线用时。'), false);
});

test('只有一句寒暄不算说完', () => {
  assert.equal(answerIsUsable('好的，我看看。'), false);
});

test('给了方案且带时间或花费，就算说完', () => {
  assert.equal(answerIsUsable('安静待着：2 处 · 湖滨 → 花港 · 17:30 回 · 估 90'), true);
  assert.equal(answerIsUsable('出去逛：3 处 · 断桥 → 西泠印社 → 花港 · 约 18:00 回'), true);
});

/* 有同行身份时三套按「过法」写，不写「几处」。判据只认「N 处」的话，
   这种回复会被当成没说完，白跑好几轮。 */
/* 模型爱加粗、爱用「·」代替冒号。标点一换就判成「没说完」，它会再跑一轮 ——
   这一轮的钱是白花的，用户还多等十几秒。 */
test('加粗、圆点、标题带括号，都算说完了', () => {
  const text = [
    '安静待着（明天下午 14:00 出门，坐地铁，预算 200）',
    '**做什么** · 先去咖啡书吧坐两小时，再去茶馆坐到天黑。',
    '**去哪** · 1013咖啡书吧 → 且让茶馆，中间地铁 23 分钟。',
    '**几点回** · 18:00 前后到家。',
    '**花多少** · 咖啡 40 加茶 60，车费 10，合计 110。',
  ].join('\n');
  assert.equal(answerIsUsable(text), true);
});

test('按过法写的那一套也算说完了', () => {
  const text = [
    '**安静待着**',
    '· 做什么：茶叶博物馆看茶文化，坐下来喝杯茶再走。',
    '· 几点回：18:00 前后到家。',
    '· 花多少：吃 100 + 门票 0 + 车费 40，约 140。',
  ].join('\n');
  assert.equal(answerIsUsable(text), true);
});

/* ---------- 方案纸条：模型交出「第几处」，界面换回那一张卡 ---------- */

const seed = [
  {key: 'wish-1', name: '湖滨银泰', city: '杭州', artLabel: '街巷', location: [120.16, 30.25]},
  {key: 'wish-2', name: '花港观鱼', city: '杭州', artLabel: '公园', location: [120.13, 30.23]},
  {key: 'wish-3', name: '浙江省博物馆（孤山馆区）', city: '杭州', artLabel: '展览', location: [120.14, 30.25]},
];

function collect(plans) {
  let got = null;
  const tools = createInspirationTools({db: {}, provider: {}, city: '杭州', seed, onPlans: value => { got = value; }});
  return tools.present_plans.execute({plans}).then(() => got);
}

/* 清单里的序号是唯一的依据。名字在回来的路上会被改（「浙江省博物馆（孤山馆区）」
   变成「浙博孤山」），所以换回来的必须是 key，不是名字。 */
test('编号换回的是那张卡的 key', async () => {
  const got = await collect([{title: '安静待着', stops: [3, 1], backAt: '17:30', cost: 90}]);
  assert.equal(got.length, 1);
  assert.equal(got[0].title, '安静待着');
  assert.deepEqual(got[0].stops.map(stop => stop.key), ['wish-3', 'wish-1']);
  assert.equal(got[0].stops[0].name, '浙江省博物馆（孤山馆区）');
  assert.equal(got[0].backAt, '17:30');
  assert.equal(got[0].cost, 90);
});

test('编号是字符串也认', async () => {
  const got = await collect([{title: 'A', stops: ['2', '1']}]);
  assert.deepEqual(got[0].stops.map(stop => stop.key), ['wish-2', 'wish-1']);
});

/* 越界的编号要丢掉，而且不能因为丢了一个就把整套扔了 ——
   模型多数是好的，错一处不该让另外两处也按不了。 */
test('越界的编号单丢掉，不连累这一套', async () => {
  const got = await collect([{title: 'A', stops: [1, 9, 0, -2, 2]}]);
  assert.deepEqual(got[0].stops.map(stop => stop.key), ['wish-1', 'wish-2']);
});

test('一处都换不回来，这一套就不收', async () => {
  const got = await collect([{title: 'A', stops: [7, 8]}, {title: 'B', stops: [1]}]);
  assert.equal(got.length, 1);
  assert.equal(got[0].title, 'B');
});

test('同一处写两遍只算一处', async () => {
  const got = await collect([{title: 'A', stops: [1, 1, 2]}]);
  assert.deepEqual(got[0].stops.map(stop => stop.key), ['wish-1', 'wish-2']);
});

test('没给花费时是 null，不是 0 —— 0 会在纸条上印成「约 0」', async () => {
  const got = await collect([{title: 'A', stops: [1], cost: '大概一百'}]);
  assert.equal(got[0].cost, null);
});

/* 没有清单也要给这一段，只是「这几处怎么指」不同：
   有清单优先用编号（改不了），没清单就写查到的原样地名。 */
test('没有清单时也让交骨架，只是改用地名指', () => {
  assert.equal(planStep(0).includes('present_plans'), true);
  assert.equal(planStep(0).includes('原样名字'), true);
  assert.equal(planStep(0).includes('1 到'), false);
  assert.equal(planStep(3).includes('1 到 3'), true);
});

/* ---------- 地点不在卡组里：模型自己查回来的也要能成纸条 ---------- */

/* 一条假的 provider：只回答 search_places。形状照高德那一份（provider 给的
   原始 POI），因为 remember 存的就是它。 */
const fakeProvider = {
  search: async () => [
    {id: 'B0FFH00001', name: '青芝坞一家小咖啡馆', city: '杭州', district: '西湖区',
     typeLabel: '餐饮服务 · 咖啡厅 · 咖啡厅', location: [120.128, 30.264], rating: 4.4},
    {id: 'B0FFH00002', name: '玉泉路河边步道', city: '杭州', district: '西湖区',
     typeLabel: '风景名胜 · 景点', location: [120.131, 30.262], rating: 4.6},
  ],
};

async function ask(tools, plans) {
  let got = null;
  const made = createInspirationTools({db: {}, provider: fakeProvider, city: '杭州', onPlans: value => { got = value; },
    seed: []});
  await made.search_places.execute({query: '咖啡馆'});
  await made.present_plans.execute({plans});
  return got;
}

/* 这就是以前那一版最大的洞：没划卡（清单空的）时纸条一张都出不来，
   模型查了一堆地方、正文写得挺好，但按不了。 */
test('清单是空的，查到的地点照样能交成纸条', async () => {
  const got = await ask(null, [{title: '安静待着', stops: ['青芝坞一家小咖啡馆', '玉泉路河边步道'], backAt: '17:00', cost: 120}]);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0].stops.map(stop => stop.name), ['青芝坞一家小咖啡馆', '玉泉路河边步道']);
  /* 没有 key：这两处不在卡组里，前端要现造一张卡。 */
  assert.equal(got[0].stops[0].key, '');
  /* 落地要靠这两样：坐标决定能不能排路线，placeId 决定进到行程里还能不能导航。 */
  assert.deepEqual(got[0].stops[0].location, [120.128, 30.264]);
  assert.equal(got[0].stops[0].placeId, 'B0FFH00001');
  assert.ok(got[0].stops[0].art);
});

/* 模型编一个没查过的地名 —— 不能变成纸条上的一站，否则用户按下去
   会得到一处不存在的地方。 */
test('没查过的地名过不去', async () => {
  const got = await ask(null, [{title: 'A', stops: ['西湖边那家网红咖啡馆']}]);
  assert.deepEqual(got, [], '一站都换不回来，这一套就不收');
});

/* 带括号注解的地名很常见（模型喜欢补个区名）。去掉括号要能认回来。 */
test('带括号注解的地名也认', async () => {
  const got = await ask(null, [{title: 'A', stops: ['玉泉路河边步道（西湖区）']}]);
  assert.equal(got[0].stops[0].name, '玉泉路河边步道');
});

/* 编号和地名可以混着给：划过的卡用编号，路上补的用名字。 */
test('编号与地名混用', async () => {
  let got = null;
  const made = createInspirationTools({db: {}, provider: fakeProvider, city: '杭州', seed, onPlans: value => { got = value; }});
  await made.search_places.execute({query: '咖啡馆'});
  await made.present_plans.execute({plans: [{title: 'A', stops: [1, '玉泉路河边步道']}]});
  assert.equal(got[0].stops[0].key, 'wish-1');
  assert.equal(got[0].stops[0].placeId, '', '用户存的卡不该带高德 id');
  assert.equal(got[0].stops[1].key, '');
  assert.equal(got[0].stops[1].placeId, 'B0FFH00002');
});

/* 同一处写两遍只算一站 —— 现在按名字去重（工具查回来的没有 key，
   按 key 去重会把它们全当成同一处）。 */
test('地名重复只算一站', async () => {
  const got = await ask(null, [{title: 'A', stops: ['玉泉路河边步道', '玉泉路河边步道']}]);
  assert.equal(got[0].stops.length, 1);
});

/* 这一版实测到的第三种写法：字段名后面既不加粗也不加冒号，直接空格接正文。
   判成「没说完」的代价是多跑一轮模型 —— 白花钱，还让人干等。 */
test('行首的字段名，不加标点也算说完了', () => {
  const text = [
    '安静待着 · 明天下午出发，18:30 前回来，坐地铁，预算 200',
    '',
    '做什么 先在定安路的咖啡馆坐满一个下午，人均 96。',
    '去哪 两处都在上城区：咖啡馆 → 吴山茶室，走过去 0.73 公里。',
    '几点回 17:40 前后到家。',
    '花多少 咖啡 96 + 茶 85 + 车费 10 = 190。',
  ].join('\n');
  assert.equal(answerIsUsable(text), true);
});
