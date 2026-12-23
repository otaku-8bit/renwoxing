import test from 'node:test';
import assert from 'node:assert/strict';
import {validateWish, decorateWishes, purgeTargets} from '../lib/wishes.js';

/* 这一组守的是「想去的地方」的三条口径：
   ① 收录时的清洗：名字必填、坐标格式不对就丢、来源只认四个值；
   ② 「排进过没有」看的是行程里的站，不是另一张表 —— 草稿不算，去过就整条移出；
   ③ 存了多久按北京日期算，不能拿毫秒除出个 41.99 天。 */

const wish = (over = {}) => ({
  id: 'w1', name: '天河那家咖啡', placeId: 'B0J2PS9H1Y', city: '广州',
  address: '', location: '', category: 'coffee', source: 'search', reason: '同事说手冲有橘子味',
  createdAt: '2026-10-01T02:00:00.000Z', updatedAt: '2026-10-01T02:00:00.000Z', ...over
});

const journey = ({id = 'p1', date = '2026-11-02', draft = false, stops = [], run = null} = {}) => ({
  id,
  plan: {request: {date, city: '广州', isDraft: draft}, stops},
  run,
  entries: {}
});

const stopOf = (id, name, city = '广州') => ({date: '2026-11-02', begin: '10:00', place: {id, name, city}});

test('名字必填，两边空白会先去掉', () => {
  assert.throws(() => validateWish({name: '   '}), /请填写地点名称/);
  assert.throws(() => validateWish(null), /请填写地点名称/);
  assert.equal(validateWish({name: '  沙面  '}).name, '沙面');
});

test('超长字段截断而不是拒绝', () => {
  const value = validateWish({name: 'x'.repeat(200), reason: 'y'.repeat(500), city: 'z'.repeat(100)});
  assert.equal(value.name.length, 80);
  assert.equal(value.reason.length, 200);
  assert.equal(value.city.length, 40);
});

test('坐标格式不对就当没有，别把坏值写进库', () => {
  assert.equal(validateWish({name: 'a', location: '113.2,23.1'}).location, '113.2,23.1');
  assert.equal(validateWish({name: 'a', location: '天河区'}).location, '');
  assert.equal(validateWish({name: 'a', location: '113.2, 23.1'}).location, '');
});

test('来源只认五个值，别的一律按手写', () => {
  assert.equal(validateWish({name: 'a', source: 'stamp'}).source, 'stamp');
  /* 卡组上「感兴趣」存进来的那一批，来源要是自己的 —— 列表里才写得出「素材里挑的」，
     写不成「搜索时存的」。 */
  assert.equal(validateWish({name: 'a', source: 'inspiration'}).source, 'inspiration');
  assert.equal(validateWish({name: 'a', source: 'pin'}).source, 'manual');
  assert.equal(validateWish({name: 'a'}).source, 'manual');
});

test('还没排进任何行程的，都算「想去」', () => {
  const result = decorateWishes([wish()], [], '2026-10-31');
  assert.equal(result.open.length, 1);
  assert.equal(result.planned.length, 0);
  assert.equal(result.visited, 0);
});

test('排进了未来的行程 → 挪到「已经排进日程」，并带上那一天', () => {
  const result = decorateWishes([wish()], [journey({stops: [stopOf('B0J2PS9H1Y', '天河那家咖啡')]})], '2026-10-31');
  assert.equal(result.open.length, 0);
  assert.equal(result.planned.length, 1);
  assert.equal(result.planned[0].plannedDate, '2026-11-02');
});

test('草稿不算排进 —— 日期随时会变，写成「已排进」比不写更糟', () => {
  const result = decorateWishes([wish()], [journey({draft: true, stops: [stopOf('B0J2PS9H1Y', '天河那家咖啡')]})], '2026-10-31');
  assert.equal(result.open.length, 1);
  assert.equal(result.planned.length, 0);
});

test('去过的那一条整条移出列表，只留一个数', () => {
  const run = {status: 'ended', events: [{type: 'complete', place: {id: 'B0J2PS9H1Y'}, at: '2026-10-28T03:00:00.000Z'}]};
  const result = decorateWishes([wish()], [journey({date: '2026-10-28', stops: [stopOf('B0J2PS9H1Y', '天河那家咖啡')], run})], '2026-10-31');
  assert.equal(result.open.length, 0);
  assert.equal(result.planned.length, 0);
  assert.equal(result.visited, 1);
});

test('历史行程缺少结束来源和逐站事件时，保留原有的结束推断', () => {
  const run = {status: 'ended', events: []};
  const result = decorateWishes([wish()], [journey({date: '2026-10-28', stops: [stopOf('B0J2PS9H1Y', '天河那家咖啡')], run})], '2026-10-31');
  assert.equal(result.visited, 1);
});

test('提前结束时按站记录到访，没走到的站保留心愿或另一趟有效排期', () => {
  const stops = ['A', 'B', 'C', 'D'].map(id => stopOf(id, id));
  const wishes = stops.map(({place}) => wish({id: place.id, placeId: place.id, name: place.name}));
  const run = {status: 'ended', endedBy: 'manual', events: [{type: 'complete', place: stops[0].place}]};
  const ended = journey({stops, run});
  const result = decorateWishes(wishes, [ended], '2026-11-02');
  assert.equal(result.visited, 1);
  assert.deepEqual(result.open.map(w => w.id), ['B', 'C', 'D']);
  assert.equal(result.planned.length, 0);

  run.events.push({type: 'arrive', place: stops[1].place}, {type: 'skip', place: stops[2].place});
  const next = journey({id: 'next', stops: [{...stops[3], date: '2026-11-20'}]});
  const recurring = decorateWishes(wishes, [ended, next], '2026-11-02');
  assert.equal(recurring.visited, 2);
  assert.deepEqual(recurring.open.map(w => w.id), ['C']);
  assert.deepEqual(recurring.planned.map(w => [w.id, w.plannedPlanId, w.plannedDate]), [['D', 'next', '2026-11-20']]);
});

test('新行程直接结束、仅跳过或抵达后又跳过，都不推断已到访', () => {
  const place = stopOf('B0J2PS9H1Y', '天河那家咖啡');
  for (const types of [[], ['skip'], ['arrive', 'skip']]) {
    const run = {status: 'ended', endedBy: 'manual', events: types.map(type => ({type, place: place.place}))};
    const result = decorateWishes([wish()], [journey({stops: [place], run})], '2026-11-02');
    assert.equal(result.visited, 0);
    assert.equal(result.open.length, 1);
    assert.equal(result.planned.length, 0);
  }
});

test('同一行程的站各显示自己的日期，旅途中收藏也能找到后续安排', () => {
  const stop = (id, date) => ({...stopOf(id, id), date});
  const stops = [stop('A', '2026-11-20'), stop('B', '2026-11-21')];
  const pair = [wish({id: 'A', placeId: 'A'}), wish({id: 'B', placeId: 'B'})];
  const trip = journey({date: '2026-11-20', stops});
  const both = decorateWishes(pair, [trip], '2026-11-01');
  assert.deepEqual(both.planned.map(w => [w.id, w.plannedDate]), [['A', '2026-11-20'], ['B', '2026-11-21']]);

  const duringTrip = wish({placeId: 'B', createdAt: '2026-11-09T03:00:00Z'});
  const ongoing = journey({date: '2026-11-08', stops: [stop('B', '2026-11-10')], run: {status: 'active', events: []}});
  assert.equal(decorateWishes([duringTrip], [ongoing], '2026-11-09').planned[0].plannedDate, '2026-11-10');
});

test('站点缺日期时，沿用当天工作区、旧跨日小时或行程首日', () => {
  const place = stopOf('B0J2PS9H1Y', '天河那家咖啡').place;
  const trip = journey({date: '2026-11-08', stops: [{place, begin: '10:00'}]});
  const date = () => decorateWishes([wish()], [trip], '2026-11-01').planned[0].plannedDate;
  assert.equal(date(), '2026-11-08');
  trip.plan.stops[0].begin = '34:00';
  assert.equal(date(), '2026-11-09');
  trip.plan.workspace = {days: [{date: '2026-11-10', items: [place]}]};
  assert.equal(date(), '2026-11-10');
});

test('当天到访后再次收藏，旧到访也不会冲掉新的排期', () => {
  const stop = stopOf('B0J2PS9H1Y', '天河那家咖啡');
  const run = {status: 'ended', endedBy: 'manual', events: [{type: 'complete', place: stop.place, at: '2026-11-02T01:00:00Z'}]};
  const savedAgain = wish({createdAt: '2026-11-02T03:00:00Z'});
  const old = journey({stops: [stop], run});
  assert.equal(decorateWishes([savedAgain], [old], '2026-11-02').open.length, 1);
  const next = journey({id: 'again', stops: [{...stop, date: '2026-11-21'}]});
  assert.equal(decorateWishes([savedAgain], [old, next], '2026-11-02').planned[0].plannedPlanId, 'again');
});

test('手填地点没有 id，按「同名同城」认', () => {
  const manual = wish({placeId: '', name: '江边那棵大树', city: '广州'});
  const result = decorateWishes([manual], [journey({stops: [stopOf('', '江边那棵大树')]})], '2026-10-31');
  assert.equal(result.planned.length, 1);
});

test('以前去过的地方也能存，不会一存就消失', () => {
  /* 「想再去」是这条功能最常见的用法：那家店去年去过，今年还想再去。
     如果拿全部行程去比，它一存进去就被判成「去过」当场消失。 */
  const run = {status: 'ended', events: [{type: 'complete', place: {id: 'B0J2PS9H1Y'}, at: '2026-09-20T03:00:00.000Z'}]};
  const old = journey({date: '2026-09-20', stops: [stopOf('B0J2PS9H1Y', '天河那家咖啡')], run});
  const result = decorateWishes([wish()], [old], '2026-10-31');
  assert.equal(result.open.length, 1);
  assert.equal(result.visited, 0);
});

test('同名不同城不算同一个地方', () => {
  const manual = wish({placeId: '', name: '中山公园', city: '广州'});
  const result = decorateWishes([manual], [journey({stops: [stopOf('', '中山公园', '厦门')]})], '2026-10-31');
  assert.equal(result.open.length, 1);
});

test('城市写法不同仍算同一座城（广州 / 广州市）', () => {
  const manual = wish({placeId: '', name: '江边那棵大树', city: '广州'});
  const result = decorateWishes([manual], [journey({stops: [stopOf('', '江边那棵大树', '广州市')]})], '2026-10-31');
  assert.equal(result.planned.length, 1);
});

test('存了多久按北京日期算，不按毫秒除', () => {
  // 10-01 02:00Z = 北京时间 10-01 10:00；到 10-31 就是 30 天，不是 29.9
  assert.equal(decorateWishes([wish()], [], '2026-10-31').open[0].days, 30);
  assert.equal(decorateWishes([wish({createdAt: '2026-10-30T02:00:00.000Z'})], [], '2026-10-31').open[0].days, 1);
  // 北京时间 10-31 00:30 存下的，当天算 0 天 —— 不能因为 UTC 还是 30 号就写成 1 天
  assert.equal(decorateWishes([wish({createdAt: '2026-10-30T16:30:00.000Z'})], [], '2026-10-31').open[0].days, 0);
  assert.equal(decorateWishes([wish({createdAt: '2026-10-31T01:00:00.000Z'})], [], '2026-10-31').open[0].days, 0);
});

test('新存的排在前面', () => {
  const result = decorateWishes([
    wish({id: 'old', createdAt: '2026-09-01T02:00:00.000Z'}),
    wish({id: 'new', createdAt: '2026-10-20T02:00:00.000Z'})
  ], [], '2026-10-31');
  assert.deepEqual(result.open.map(item => item.id), ['new', 'old']);
});

/* ---------- 分边清库存 ----------
   卡组里「感兴趣」存下来的，记着当时是从哪一边划的。那枚「删掉……挑的」只清一边：
   另一边的、搜索/印记/手写的，都得留着。 */

test('从哪一边挑的记在这一条上，认不出的留空', () => {
  assert.equal(validateWish({name: 'a', shelf: 'online'}).shelf, 'online');
  assert.equal(validateWish({name: 'a', shelf: 'local'}).shelf, 'local');
  /* 写坏了不留一个半对的值：空着的永远不会被那枚按钮带走。 */
  assert.equal(validateWish({name: 'a', shelf: 'somewhere'}).shelf, '');
  assert.equal(validateWish({name: 'a'}).shelf, '');
});

test('删线上只删线上，本地那几条和别处存的都不动', () => {
  const open = [
    wish({id: 'o1', shelf: 'online', source: 'inspiration'}),
    wish({id: 'l1', shelf: 'local', source: 'inspiration'}),
    wish({id: 's1', source: 'search'}),
    wish({id: 'm1', source: 'manual'})
  ];
  assert.deepEqual(purgeTargets(open, 'online'), ['o1']);
  assert.deepEqual(purgeTargets(open, 'local'), ['l1']);
});

test('没这一边、或者边名不对，一条也不删', () => {
  const open = [wish({id: 'l1', shelf: 'local', source: 'inspiration'})];
  assert.deepEqual(purgeTargets(open, 'online'), []);
  assert.deepEqual(purgeTargets(open, ''), []);
  assert.deepEqual(purgeTargets(open, '*'), []);
  assert.deepEqual(purgeTargets([], 'local'), []);
});

test('已经排进日程的不在 open 里，所以不会被删 —— 那批归行程管', () => {
  const journeyWithStop = journey({stops: [stopOf('B0J2PS9H1Y', '天河那家咖啡')]});
  const carried = wish({id: 'p1', shelf: 'local', source: 'inspiration'});
  const result = decorateWishes([carried], [journeyWithStop], '2026-10-31');
  assert.equal(result.open.length, 0);
  assert.deepEqual(purgeTargets(result.open, 'local'), []);
});

test('这一栏跟着记录一路带出来，界面才分得清哪条属于哪一边', () => {
  const result = decorateWishes([wish({id: 'o1', shelf: 'online'})], [], '2026-10-31');
  assert.equal(result.open[0].shelf, 'online');
});
