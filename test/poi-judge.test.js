import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildJudgePrompt, parseVerdicts, createVerdictStore, createPoiJudge, VERDICT_TTL } from '../lib/poi-judge.js';

const card = (over = {}) => {
  const id = over.id || 'B1';
  return { id, placeId: over.placeId || id, name: '浙江美术馆', typeLabel: '科教文化服务 · 美术馆', address: '南山路138号', rating: 4.9, ...over, placeId: over.placeId || id };
};

/* 模型回话千奇百怪：包代码围栏、用中文竖线、把「合格」说成「适合」。
   认不出的行一律按「没判过」放行 —— 判废一行的代价是少一处推荐，
   判错一行的代价是把一间画室推到人脸上，两个都不是好结果，前者便宜得多。 */
test('解析：标准行、中文竖线、代码围栏都能认', () => {
  const items = [card({ id: 'a', name: '浙江美术馆' }), card({ id: 'b', name: '咕咚艺术儿童美术馆' })];
  const text = ['```', '1 | 合格 | 省馆 | S', '2 ｜ 不合格 ｜ 儿童培训 ｜ C', '```'].join('\n');
  const out = parseVerdicts(text, items);
  assert.equal(out.get('a').ok, true);
  assert.equal(out.get('a').grade, 'S');
  assert.equal(out.get('b').ok, false);
  assert.equal(out.get('b').grade, 'C');
});

test('解析：序号越界、说合格却给 C、乱写的行都不算数', () => {
  const items = [card({ id: 'a' }), card({ id: 'b' })];
  const out = parseVerdicts(['9 | 合格 | 越界 | A', '1 | 合格 | 含糊 | C', '这条没有竖线'].join('\n'), items);
  assert.equal(out.size, 0);
});

test('解析：没给等级时合格记 B、不合格记 C', () => {
  const items = [card({ id: 'a' }), card({ id: 'b' })];
  const out = parseVerdicts('1 | 合格 | ｜\n2 | 不合格 | 公司', items);
  assert.equal(out.get('a').grade, 'B');
  assert.equal(out.get('b').grade, 'C');
});

test('提示词只带字段，不带个人偏好，也不让它补人均', () => {
  const text = buildJudgePrompt([card(), card({ id: 'c', name: '某某小吃', rating: null, address: '' })]);
  assert.match(text, /禁止编造/);
  assert.match(text, /严禁脑补/);
  assert.match(text, /浙江美术馆/);
  assert.match(text, /评分：未知/);
  assert.doesNotMatch(text, /人均/);
});

test('判定表：按 POI 落库，30 天后过期', () => {
  const db = new DatabaseSync(':memory:');
  const store = createVerdictStore(db);
  const now = Date.parse('2026-11-16T00:00:00Z');
  store.put('B1', { ok: false, grade: 'C', reason: '儿童培训' }, now);
  assert.equal(store.get('B1', now + 86400000).ok, false);
  assert.equal(store.get('B1', now + VERDICT_TTL + 1), null);
  assert.equal(store.get('没有这条', now), null);
});

test('判定器：判过的直接用缓存，不再问模型', async () => {
  const db = new DatabaseSync(':memory:');
  const store = createVerdictStore(db);
  let calls = 0;
  const judge = createPoiJudge({
    store,
    getConfig: () => ({ apiKey: 'k', baseURL: 'https://api.deepseek.com', model: 'deepseek-chat' }),
    generate: async () => { calls += 1; return { text: '1 | 不合格 | 画室 | C' }; }
  });
  const items = [card({ id: 'x' })];
  const first = await judge.judge(items);
  assert.deepEqual([...first.drop], ['x']);
  const second = await judge.judge(items);
  assert.deepEqual([...second.drop], ['x']);
  assert.equal(calls, 1);
});

test('判定器：没配模型、模型报错，都当没判过放行', async () => {
  const db = new DatabaseSync(':memory:');
  const store = createVerdictStore(db);
  const off = createPoiJudge({ store, getConfig: () => ({}), generate: async () => { throw new Error('不该被调用'); } });
  assert.equal((await off.judge([card()])).drop.size, 0);
  const broken = createPoiJudge({
    store,
    getConfig: () => ({ apiKey: 'k', baseURL: 'https://x', model: 'm' }),
    generate: async () => { throw new Error('timeout'); }
  });
  const out = await broken.judge([card()]);
  assert.equal(out.drop.size, 0);
  assert.equal(out.grades.size, 0);
});

test('判定器：连续失败两次就停十分钟，别一直烧钱', async () => {
  const db = new DatabaseSync(':memory:');
  const store = createVerdictStore(db);
  let calls = 0;
  const judge = createPoiJudge({
    store,
    getConfig: () => ({ apiKey: 'k', baseURL: 'https://x', model: 'm' }),
    generate: async () => { calls += 1; throw new Error('boom'); }
  });
  await judge.judge([card({ id: 'a' })]);
  await judge.judge([card({ id: 'b' })]);
  await judge.judge([card({ id: 'c' })]);
  assert.equal(calls, 2);
});

test('判定器：给了档位就带回来，不合格的一律 C', async () => {
  const db = new DatabaseSync(':memory:');
  const store = createVerdictStore(db);
  const judge = createPoiJudge({
    store,
    getConfig: () => ({ apiKey: 'k', baseURL: 'https://x', model: 'm' }),
    generate: async () => ({ text: '1 | 合格 | 值得 | S\n2 | 合格 | 顺路 | B' })
  });
  const out = await judge.judge([card({ id: 'a' }), card({ id: 'b' })]);
  assert.equal(out.grades.get('a'), 'S');
  assert.equal(out.grades.get('b'), 'B');
  assert.equal(out.drop.size, 0);
});
