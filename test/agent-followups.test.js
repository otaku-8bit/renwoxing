import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFollowUps} from '../lib/agent/followups.js';

/* 这一组守的是 docs/FOLLOW-UPS.md 的红线。建议行是「用户的话」，
   一旦出现指代、动作或者编造的数字，用户点下去就会得到一句自己没说过的话。 */
const stop = (name, extra = {}) => ({date: '2026-11-02', begin: '09:00', duration: 60, place: {id: name, name, category: 'sight', ...extra}});
const day = (date, names = []) => ({date, items: names.map(n => ({id: n, name: n, category: 'sight', duration: 60})), note: '', companions: null, startTime: '09:00', endTime: '21:00'});
const plan = ({days = [day('2026-11-01'), day('2026-11-02')], pool = [], stops = [], issues = [], status = 'estimated-feasible'} = {}) => ({
 id: 'p1', version: 1, status, issues, stops,
 request: {date: days[0].date, endDate: days.at(-1).date, startTime: '09:00', endTime: '21:00'},
 workspace: {pool: pool.map(name => ({id: name, name, category: 'sight', duration: 60})), days}
});
const run = ({status = 'active', cursor = 0} = {}) => ({status, cursor});
const TODAY = '2026-11-01';
const HAN = /[\u4e00-\u9fa5]/g;
const BANNED = ['采用', '另存', '删除', '撤销', '进入旅途', '开始出行', '这个呢', '那家', '那个', '再便宜点', '还有呢', '更适合', '值得多留'];

/* 不管哪个状态，产出的东西都得先过这一关。 */
function assertClean(items, label) {
 assert.ok(items.length <= 3, `${label}：最多三枚`);
 assert.equal(new Set(items.map(x => x.text)).size, items.length, `${label}：彼此不能重复`);
 let total = 0;
 for (const x of items) {
  const n = (x.text.match(HAN) || []).length;
  total += n;
  assert.ok(n <= 16, `${label}：每条 ≤16 汉字 → ${x.text}`);
  for (const w of BANNED) assert.ok(!x.text.includes(w), `${label}：出现红线词「${w}」→ ${x.text}`);
 }
 assert.ok(total <= 60, `${label}：整行 ≤60 汉字 → ${total}`);
}

test('排程有问题时先给冲突，再给待安排与空白天', () => {
 const items = buildFollowUps({plan: plan({days: [day('2026-11-01')], pool: ['甲', '乙'], issues: ['甲 到 乙 的通勤时间待填写', '晚餐开始时间晚于默认窗口'], status: 'infeasible'}), today: TODAY});
 assertClean(items, '冲突');
 assert.deepEqual(items.map(x => x.text), ['看看这 2 处冲突怎么解', '今天空着，排点什么', '把待安排的 2 个地点排进去']);
});

test('已经走完的一趟只给回顾，不给任何会被服务端拒掉的建议', () => {
 const items = buildFollowUps({plan: plan({stops: [stop('甲'), stop('乙')]}), run: run({status: 'ended'}), today: TODAY});
 assertClean(items, '结束');
 assert.deepEqual(items.map(x => x.text), ['回顾走过哪几站、各停多久', '这趟一共花了多少', '这趟哪一站最值得再来']);
});

test('出行中不给建议：排程锁着，消息发不出去', () => {
 const items = buildFollowUps({plan: plan({stops: [stop('甲'), stop('乙')]}), run: run({cursor: 0}), today: TODAY});
 assert.deepEqual(items, [], '路上点一枚只会弹「出行正在进行」');
});

test('没配置的能力一条都不出', () => {
 const filled = plan({days: [day('2026-11-01', ['甲']), day('2026-11-02', ['乙'])], stops: [stop('故宫')]});
 const bare = buildFollowUps({plan: filled, today: TODAY, capability: {search: false, social: false}});
 assertClean(bare, '无能力');
 assert.ok(!bare.some(x => x.text.includes('开门')), '没有 Tavily 不该让人去查营业时间');
 assert.ok(!bare.some(x => x.text.includes('小红书')), '没有 TikHub 不该让人去查攻略');
 const full = buildFollowUps({plan: filled, today: TODAY, capability: {search: true, social: true}});
 assert.ok(full.some(x => x.text === '故宫几点开门'));
 assert.ok(full.some(x => x.text.includes('小红书')));
});

test('档案里的避开项撞上已排的站，才出偏好建议', () => {
 const hit = buildFollowUps({plan: plan({stops: [stop('麻辣烫店')]}), today: TODAY, profiles: [{avoid: '辣、生食'}]});
 assert.ok(hit.some(x => x.text === '有人不吃辣，麻辣烫店还去吗'), JSON.stringify(hit));
 const miss = buildFollowUps({plan: plan({stops: [stop('美术馆')]}), today: TODAY, profiles: [{avoid: '辣'}]});
 assert.ok(!miss.some(x => x.id === 'C1'), '没撞上就不许编');
});

test('点过的句子七天内不再给；全给过就干脆空着', () => {
 const p = plan({days: [day('2026-11-01')], pool: ['甲']});
 const first = buildFollowUps({plan: p, today: TODAY});
 assert.equal(first[0].text, '今天空着，排点什么');
 const second = buildFollowUps({plan: p, today: TODAY, sent: [first[0].text]});
 assert.ok(!second.some(x => x.text === first[0].text));
 const none = buildFollowUps({plan: p, today: TODAY, weatherSeen: true, sent: ['今天空着，排点什么', '把待安排的 1 个地点排进去']});
 assert.deepEqual(none, []);
});

test('天气只在出行七天以内出现，查过就不再问', () => {
 const soon = buildFollowUps({plan: plan({stops: [stop('甲')]}), today: '2026-10-30'});
 assert.ok(soon.some(x => x.text === '看看出行那几天天气'));
 const far = buildFollowUps({plan: plan({days: [day('2026-12-20'), day('2026-12-21')], stops: [stop('甲')]}), today: TODAY});
 assert.ok(!far.some(x => x.text === '看看出行那几天天气'));
 const seen = buildFollowUps({plan: plan({stops: [stop('甲')]}), today: '2026-10-30', weatherSeen: true});
 assert.ok(!seen.some(x => x.text === '看看出行那几天天气'));
});

test('草稿还没采用时提醒去比一比', () => {
 const items = buildFollowUps({plan: plan({stops: [stop('甲')]}), today: TODAY, proposal: {applied: false}});
 assert.ok(items.some(x => x.text === '这份草稿和现在差在哪'));
 const applied = buildFollowUps({plan: plan({stops: [stop('甲')]}), today: TODAY, proposal: {applied: true}});
 assert.ok(!applied.some(x => x.text === '这份草稿和现在差在哪'));
});

test('上一轮露过面的先让位，但不会因此把整行清空', () => {
 const p = plan({days: [day('2026-11-01')], pool: ['甲'], stops: [stop('甲')]});
 const full = buildFollowUps({plan: p, today: TODAY});
 const next = buildFollowUps({plan: p, today: TODAY, prev: [full[0].id]});
 assert.ok(next.length >= 2, '状态没变也至少给两枚');
 assert.notEqual(next[0].id, full[0].id, '第一枚换成还没露过面的');
});

test('没有任何可说的就不硬凑', () => {
 assert.deepEqual(buildFollowUps({plan: {id: 'p', status: 'estimated-feasible', issues: [], stops: [], request: {}, workspace: {pool: [], days: []}}, today: TODAY, capability: {search: false, social: false}}), []);
 assert.deepEqual(buildFollowUps({}), []);
});
