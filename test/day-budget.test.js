import test from 'node:test';
import assert from 'node:assert/strict';
import {dayBudget, routeOrder, routeKm, orderHint, parseLocation, stayMinutes} from '../lib/day-budget.js';

/* 杭州几个真坐标，量出来的数才好核：西湖断桥、灵隐、良渚、运河拱宸桥。 */
const DUANQIAO = '120.150000,30.258000';
const LINGYIN = '120.101000,30.241000';
const LIANGZHU = '120.000000,30.383000';
const GONGCHEN = '120.142000,30.322000';

const place = (location, kind = 'walk', name = '一处') => ({name, kind, location});
const holes = result => result.holes.map(hole => hole.kind);

test('一处：只给「这一天太空」，不说路远也不说每天几处', () => {
  const result = dayBudget([place(DUANQIAO)]);
  assert.equal(result.stops, 1);
  assert.equal(result.stay, stayMinutes('walk'));
  assert.equal(result.km, 0);
  assert.deepEqual(result.legs, []);
  assert.deepEqual(holes(result), ['lonely']);
});

test('一处也照样算停留：类别不同，时长跟着不同', () => {
  assert.equal(dayBudget([place(DUANQIAO, 'coffee')]).stay, 70);
  assert.equal(dayBudget([place(DUANQIAO, 'dinner')]).stay, 90);
  assert.equal(dayBudget([place(DUANQIAO, 'exhibition')]).stay, 80);
  /* 不认识的类别退回 60 分钟，不给 0 —— 0 会让「大约 X 小时」变成假话 */
  assert.equal(dayBudget([place(DUANQIAO, '不知道')]).stay, 60);
});

test('两处相邻：只给距离和这一段，不折成路上时间', () => {
  /* 断桥到拱宸桥约 7.3 公里（直线）。以前这里会按步速折成 97 分钟「含路上」，
     等于替人决定了用脚走 —— 现在时间只算待着的那部分，路上只有距离。 */
  const result = dayBudget([place(DUANQIAO), place(GONGCHEN)]);
  assert.ok(result.km > 6.8 && result.km < 7.8, `直线 ${result.km}`);
  assert.equal(result.stay, stayMinutes('walk') * 2);
  assert.equal(result.move, undefined, '不该再有「路上多少分钟」这个数');
  assert.equal(result.legs.length, 1);
  assert.ok(result.legs[0].km > 6.8 && result.legs[0].km < 7.8);
});

test('相邻两处带着名字和「是不是景区」：只给坐标的话，算完不知道是谁到谁', () => {
  const result = dayBudget([
    {name: '灵隐寺', kind: 'activity', location: LINGYIN, scenic: true},
    {name: '良渚', kind: 'walk', location: LIANGZHU, scenic: true}
  ]);
  assert.equal(result.legs.length, 1);
  assert.deepEqual([result.legs[0].from, result.legs[0].to].sort(), ['灵隐寺', '良渚']);
  assert.equal(result.legs[0].fromScenic, true);
  assert.equal(result.legs[0].toScenic, true);
  assert.ok(Math.abs(result.legs[0].km - result.km) < 0.001, '六段加起来就是总里程');
});

test('三处以上：每一段接的是上一段的终点，不缺也不重', () => {
  const result = dayBudget([place(DUANQIAO, 'walk', '断桥'), place(LINGYIN, 'walk', '灵隐'), place(LIANGZHU, 'walk', '良渚')]);
  assert.equal(result.legs.length, 2);
  assert.equal(result.legs[0].to, result.legs[1].from);
  const total = result.legs.reduce((sum, leg) => sum + leg.km, 0);
  assert.ok(Math.abs(total - result.km) < 0.001, `${total} 与 ${result.km}`);
});

test('距离不认划卡的先后：刷到什么算什么，不是想走的次序', () => {
  /* 西湖 → 良渚 → 西湖边。按划的顺序是 21+21=42 公里，
     实际串一趟只有 21 公里多一点。 */
  const ordered = [place(DUANQIAO), place(LIANGZHU), place(LINGYIN)];
  const shuffled = [place(DUANQIAO), place(LINGYIN), place(LIANGZHU)];
  const a = dayBudget(ordered).km;
  const b = dayBudget(shuffled).km;
  assert.ok(Math.abs(a - b) < 0.01, `${a} 与 ${b} 应当一致`);
  assert.ok(a < 30, `一趟串下来 ${a} 公里`);
});

test('没坐标的处数单独数出来：那些路没法算', () => {
  const result = dayBudget([place(DUANQIAO), place(''), place(null)]);
  assert.equal(result.stops, 3);
  assert.equal(result.lost, 2);
  /* 只剩一个点，凑不成一段路 */
  assert.equal(result.km, 0);
  assert.deepEqual(result.legs, []);
});

test('一处都没有：不报错，什么都不说', () => {
  const result = dayBudget([]);
  assert.equal(result.stops, 0);
  assert.equal(result.stay, 0);
  assert.deepEqual(result.holes, []);
  assert.deepEqual(dayBudget(null).holes, []);
});

test('三天平台上的两处：报「还有几天空着」，不是「太空」', () => {
  const result = dayBudget([place(DUANQIAO), place(GONGCHEN)], {days: 3});
  assert.equal(result.holes[0].kind, 'loose');
  assert.equal(result.holes[0].n, 1);
});

test('一天六处：报「走得赶」', () => {
  const result = dayBudget(Array.from({length: 6}, (_, i) => place(`${120.15 + i * 0.005},30.25`)));
  assert.equal(result.stops, 6);
  assert.deepEqual(holes(result).filter(kind => kind === 'packed'), ['packed']);
});

test('一天五处不报赶：五处正好是能好好走完的上限', () => {
  const result = dayBudget(Array.from({length: 5}, (_, i) => place(`${120.15 + i * 0.004},30.25`)));
  assert.ok(!holes(result).includes('packed'), holes(result).join(','));
});

test('两头离得远：报一天要跑多少公里', () => {
  /* 断桥到良渚直线约 14 公里，一天一趟就超过 12 */
  const result = dayBudget([place(DUANQIAO), place(LIANGZHU)]);
  assert.equal(result.holes[0].kind, 'sprawl');
  assert.ok(result.holes[0].km >= 12);
});

test('一处饭都没有：说一句；已经排了饭就不提', () => {
  const noMeal = dayBudget([place(DUANQIAO, 'walk'), place(GONGCHEN, 'walk'), place(LINGYIN, 'walk')]);
  assert.ok(holes(noMeal).includes('meal'));
  const withMeal = dayBudget([place(DUANQIAO, 'walk'), place(GONGCHEN, 'dinner'), place(LINGYIN, 'walk')]);
  assert.ok(!holes(withMeal).includes('meal'));
});

test('两处时不提吃饭：两处还谈不上一天', () => {
  const result = dayBudget([place(DUANQIAO), place(GONGCHEN)]);
  assert.ok(!holes(result).includes('meal'));
});

test('「太远」和「缺饭」可以同时说，且太远排在前面', () => {
  const result = dayBudget([place(DUANQIAO), place(LIANGZHU), place(LINGYIN)]);
  const list = holes(result);
  assert.equal(list[0], 'sprawl');
  assert.ok(list.includes('meal'));
});

test('只有一处时不同时报「缺饭」：一处不构成一顿的安排', () => {
  assert.deepEqual(holes(dayBudget([place(DUANQIAO, 'walk')])), ['lonely']);
});

test('坐标解析：空串不能被当成 (0,0)', () => {
  assert.equal(parseLocation(''), null);
  assert.equal(parseLocation('  '), null);
  assert.equal(parseLocation(null), null);
  assert.equal(parseLocation(undefined), null);
  assert.deepEqual(parseLocation('120.1,30.2'), [120.1, 30.2]);
  assert.deepEqual(parseLocation([120.1, 30.2]), [120.1, 30.2]);
  assert.equal(parseLocation('不是坐标'), null);
});

test('两个点以上才有路程：一个点回 0，不虚构一段', () => {
  assert.equal(routeKm([[120.1, 30.2]]), 0);
  assert.equal(routeKm([]), 0);
});

test('每天几处按天数摊：两天十一处报六处', () => {
  const result = dayBudget(Array.from({length: 11}, (_, i) => place(`${120.15 + i * 0.002},30.25`)), {days: 2});
  const packed = result.holes.find(hole => hole.kind === 'packed');
  assert.ok(packed, holes(result).join(','));
  assert.equal(packed.n, 6);
});

/* ---------- 顺序建议 ----------
   orderHint 只在「真能省出一公里以上」时说话。门槛这么定，是因为
   最近邻只是近似的最优，真到路上还会微调 —— 省半公里的建议没有价值。 */

test('顺序已经顺了：不给建议，免得为了改而改', () => {
  /* 断桥 → 中间 → 灵隐 本来就是从东往西一条线，再怎么排也是这五公里 */
  const hint = orderHint([place(DUANQIAO, 'walk', '断桥'), place('120.130,30.250', 'walk', '中间'), place(LINGYIN, 'walk', '灵隐')]);
  assert.equal(hint, null);
});

test('顺序绕了：说出来省多少、先走哪几处', () => {
  /* 断桥 → 良渚 → 灵隐：先在北边，再折回西湖西边 */
  const hint = orderHint([
    place(DUANQIAO, 'walk', '断桥'),
    place(LIANGZHU, 'walk', '良渚'),
    place(LINGYIN, 'walk', '灵隐')
  ]);
  assert.ok(hint, '该看出绕了');
  assert.ok(hint.saved > 1);
  assert.equal(hint.names.length, 3);
  assert.ok(hint.bestKm < hint.nowKm);
  /* 良渚离另外两处都远，最省的走法里它在一头，不会是中间那站 */
  assert.notEqual(hint.names[1], '良渚', hint.names.join('→'));
});

test('少于三处不给建议：两处怎么排都一样长', () => {
  assert.equal(orderHint([place(DUANQIAO), place(LIANGZHU)]), null);
});

test('省得不多就闭嘴：一公里以内不提', () => {
  /* 三个点挤在三百米内，怎么绕都省不出多少 */
  const hint = orderHint([
    place('120.1500,30.2580', 'walk', 'A'),
    place('120.1530,30.2580', 'walk', 'B'),
    place('120.1515,30.2575', 'walk', 'C')
  ]);
  assert.equal(hint, null);
});

test('没坐标的不参与顺序，也不影响别人', () => {
  const hint = orderHint([place(DUANQIAO, 'walk', '断桥'), place('', 'walk', '无坐标'), place(LIANGZHU, 'walk', '良渚')]);
  /* 只剩两处能算，等于怎么排都一样 */
  assert.equal(hint, null);
});

test('routeOrder 给的次序对得回原下标', () => {
  const {order} = routeOrder([[120.0, 30.0], [120.2, 30.2], [120.01, 30.01]]);
  assert.equal(order.length, 3);
  assert.deepEqual([...order].sort(), [0, 1, 2]);
});
