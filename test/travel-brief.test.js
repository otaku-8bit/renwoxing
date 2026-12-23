/* 「行程」那一条：从哪到哪、每一段怎么过去，一条链说完。
   这条以前是两个函数拼出来的（模型给「走法」、本地给「打车」），
   同一趟路在两行里各说一遍 —— 测试盯的就是它不许再分家。 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {travelBrief, kmText} from '../lib/travel-mode.js';

const leg = (from, to, km, extra = {}) => ({from, to, km, fromScenic: false, toScenic: false, ...extra});

/* 用户 11-06 那一批的真实形状：五处、能省 3.7 公里，中间两段要打车。 */
const hangzhou = [
  leg('南宋御街', '鼓楼', 0.6),
  leg('鼓楼', '香积寺', 6.8),
  leg('香积寺', '拱宸桥', 2.2),
  leg('拱宸桥', '运河·塘栖古镇', 18)
];

test('有要打车的段：一条链逐段说走法，不再分两条', () => {
  const point = travelBrief({legs: hangzhou, saved: 3.7});
  assert.equal(point.label, '行程');
  assert.equal(
    point.text,
    '南宋御街 → 鼓楼 走过去 → 香积寺 6.8 公里打车 → 拱宸桥 骑车 → 运河·塘栖古镇 18 公里打车，比现在少 3.7 公里'
  );
});

test('一条链只有一份站名：不会在后面的「要打车」里再念一遍', () => {
  const {text} = travelBrief({legs: hangzhou, saved: 3.7});
  assert.equal(text.split('拱宸桥').length - 1, 1);
  assert.equal(text.split('运河·塘栖古镇').length - 1, 1);
  assert.ok(!text.includes('要打车：'), '不再另起一段打车清单');
});

test('省下的公里数说在句尾，而且主语是整条路', () => {
  const {text} = travelBrief({legs: hangzhou, saved: 3.7});
  assert.match(text, /打车，比现在少 3\.7 公里$/);
  assert.ok(!text.includes('少 3.7 公里；'), '不许把「少多少」挂在某一段后面当额度');
});

test('整条都走得到：一句话说完，不逐段念「走过去」', () => {
  const point = travelBrief({
    legs: [leg('一公园', '二公园', 0.6), leg('二公园', '三公园', 0.9)],
    saved: 0
  });
  assert.equal(point.text, '一公园 → 二公园 → 三公园；都走得到');
});

test('两三公里的段说骑车，别说「都走得到」', () => {
  const point = travelBrief({
    legs: [leg('西湖', '灵隐寺', 2.4), leg('灵隐寺', '法喜寺', 1.2)],
    saved: 0
  });
  assert.equal(point.text, '西湖 → 灵隐寺 → 法喜寺；都在三公里内，骑车或走过去');
});

test('没打车但顺序值得换：也要说省了多少', () => {
  const point = travelBrief({
    legs: [leg('甲', '乙', 0.8), leg('乙', '丙', 0.9)],
    saved: 4.2
  });
  assert.equal(point.text, '甲 → 乙 → 丙；都走得到，比现在少 4.2 公里');
});

test('链最多四段：再长就截断，不摆成时刻表', () => {
  const long = [
    leg('A', 'B', 0.5), leg('B', 'C', 0.5), leg('C', 'D', 0.5),
    leg('D', 'E', 0.5), leg('E', 'F', 0.5)
  ];
  const {text} = travelBrief({legs: long, saved: 0});
  assert.equal(text, 'A → B → C → D → E…；都走得到');
  assert.ok(!text.includes('F'), '第五段之后不该出现');
});

test('截断时打车信息也只覆盖链里的段，不引用链外站名', () => {
  const long = [
    leg('A', 'B', 0.5), leg('B', 'C', 0.5), leg('C', 'D', 0.5),
    leg('D', 'E', 0.5), leg('E', 'F', 12), leg('F', 'G', 9)
  ];
  const {text} = travelBrief({legs: long, saved: 0});
  assert.equal(text, 'A → B 走过去 → C 走过去 → D 走过去 → E 走过去 → …');
  assert.ok(!text.includes('F'), '链外的站名不该在句子里冒出来');
});

test('站名超长截断，括号换成「·」不留下半个括号', () => {
  const point = travelBrief({legs: [leg('京杭大运河杭州景区', '拱宸桥', 18)], saved: 0});
  assert.equal(point.text, '京杭大运河杭州景区 → 拱宸桥 18 公里打车');
  const bracketed = travelBrief({legs: [leg('浙江省博物馆(孤山馆区)', '西湖博物馆', 2)], saved: 0});
  assert.match(bracketed.text, /^浙江省博物馆·孤山馆区 → 西湖博物馆；都在三公里内/);
  const tooLong = travelBrief({legs: [leg('南宋德寿宫遗址博物馆西侧入口', '鼓楼', 1.4)], saved: 0});
  assert.match(tooLong.text, /^南宋德寿宫遗址博物馆西侧… → 鼓楼；都在三公里内/);
});

test('假期在景区之间打车：补一句门口会堵', () => {
  const point = travelBrief({
    legs: [leg('灵隐寺', '法喜寺', 4.2, {fromScenic: true, toScenic: true})],
    saved: 0,
    crowded: true,
    holiday: true
  });
  assert.match(point.text, /假期灵隐寺、法喜寺这类景区门口常堵，打到门口也要走一截$/);
});

test('没坐标（legs 空）就不出这一条', () => {
  assert.equal(travelBrief({legs: []}), null);
  for(const km of [null,undefined,'',NaN,-2]) {
    assert.equal(travelBrief({legs:[leg('甲','乙',0.2),leg('乙','丙',km)]}),null,'缺距离不补成「都走得到」');
  }
  assert.equal(travelBrief({}), null);
});

test('公里数：不到一公里、一位小数、十公里取整', () => {
  assert.equal(kmText(0.4), '不到 1 公里');
  assert.equal(kmText(7.24), '7.2 公里');
  assert.equal(kmText(18.4), '18 公里');
});
