import test from 'node:test';
import assert from 'node:assert/strict';
import { mixCells, CELL_MAX, BATCH_MAX } from '../lib/batch-mix.js';

const many = (theme, count) => ({
  theme,
  items: Array.from({ length: count }, (_, index) => ({ name: `${theme}${index + 1}` }))
});

test('一格给二十条，只端五条 —— 整批不该变成一张饭馆清单', () => {
  const out = mixCells([many('本地菜', 20)]);
  assert.equal(out.length, CELL_MAX);
  assert.deepEqual(out.map(item => item.name), ['本地菜1', '本地菜2', '本地菜3', '本地菜4', '本地菜5']);
});

test('两格按 A B A B 交错，不是 A 一整段接 B 一整段', () => {
  const out = mixCells([many('名胜古迹', 5), many('本地菜', 5)]);
  assert.deepEqual(out.map(item => item.name), [
    '名胜古迹1', '本地菜1',
    '名胜古迹2', '本地菜2',
    '名胜古迹3', '本地菜3',
    '名胜古迹4', '本地菜4',
    '名胜古迹5', '本地菜5'
  ]);
});

test('一格短了不影响另一格继续往下走', () => {
  const out = mixCells([many('古镇', 2), many('博物馆', 5)]);
  assert.deepEqual(out.map(item => item.name), [
    '古镇1', '博物馆1',
    '古镇2', '博物馆2',
    '博物馆3', '博物馆4', '博物馆5'
  ]);
});

test('空格子直接跳过，不占轮次', () => {
  const out = mixCells([many('古镇', 0), { theme: '空的' }, many('美术馆', 3)]);
  assert.deepEqual(out.map(item => item.name), ['美术馆1', '美术馆2', '美术馆3']);
  assert.deepEqual(mixCells([]), []);
  assert.deepEqual(mixCells(null), []);
});

test('整批有上限，别一口气端十二张以上', () => {
  const out = mixCells([many('A', 10), many('B', 10), many('C', 10)]);
  assert.equal(out.length, BATCH_MAX);
});

test('同一批里同类不相邻 —— 每轮各取一张，最长同段不超过两格', () => {
  const out = mixCells([many('本地菜', 5), many('本地小吃', 5)]);
  /* 两个词都是吃的，交错之后仍然是 A B A B —— 这里只钉住「不整段堆在一起」，
     一批只留一格吃的，那是 server 那边的挑选规则（见 isFoodTheme）。 */
  assert.equal(out[0].name, '本地菜1');
  assert.equal(out[1].name, '本地小吃1');
});

test('cellMax / batchMax 可调，但极端值不至于崩', () => {
  const out = mixCells([many('A', 3), many('B', 3)], { cellMax: 1, batchMax: 100 });
  assert.deepEqual(out.map(item => item.name), ['A1', 'B1']);
  assert.equal(mixCells([many('A', 3)], { batchMax: 0 }).length, 0);
  assert.equal(mixCells([many('A', 3)], { cellMax: 0 }).length, 1);
});
