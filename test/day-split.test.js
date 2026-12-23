import test from 'node:test';
import assert from 'node:assert/strict';
import {splitAcross, DAY_ROOM} from '../lib/day-split.js';

const cards = n => Array.from({length: n}, (_, i) => ({id: `c${i + 1}`, name: `第 ${i + 1} 处`}));
const days = n => Array.from({length: n}, (_, i) => `2026-11-${String(4 + i).padStart(2, '0')}`);
const counts = result => result.groups.map(group => group.cards.length);

test('一天：全放进这天，顺序不动', () => {
  const result = splitAcross(cards(5), days(1));
  assert.deepEqual(counts(result), [5]);
  assert.deepEqual(result.groups[0].cards.map(card => card.id), ['c1', 'c2', 'c3', 'c4', 'c5']);
  assert.equal(result.leftover.length, 0);
});

test('两天五处：3 + 2，靠前的天多一处', () => {
  const result = splitAcross(cards(5), days(2));
  assert.deepEqual(counts(result), [3, 2]);
  /* 顺序整体不变：第一天拿前三处，第二天拿后两处 */
  assert.deepEqual(result.groups[0].cards.map(card => card.id), ['c1', 'c2', 'c3']);
  assert.deepEqual(result.groups[1].cards.map(card => card.id), ['c4', 'c5']);
});

test('三天六处：2 + 2 + 2', () => {
  assert.deepEqual(counts(splitAcross(cards(6), days(3))), [2, 2, 2]);
});

test('三天八处：3 + 3 + 2', () => {
  assert.deepEqual(counts(splitAcross(cards(8), days(3))), [3, 3, 2]);
});

test('处数少于天数：先给前面的天，后面的空着（不硬凑）', () => {
  const result = splitAcross(cards(2), days(3));
  assert.deepEqual(counts(result), [1, 1, 0]);
  assert.equal(result.leftover.length, 0);
});

test('某天已经排满：这一天不再分到，剩下的往后挪', () => {
  /* 第一天只剩 1 个位置，第二天满的，第三天有 12 个 */
  const result = splitAcross(cards(6), days(3), {room: [1, 0, 12]});
  assert.deepEqual(counts(result), [1, 0, 5]);
});

test('每天都满：一处都不丢，全退成 leftover 让人知道', () => {
  const result = splitAcross(cards(4), days(2), {room: [0, 0]});
  assert.deepEqual(counts(result), [0, 0]);
  assert.equal(result.leftover.length, 4);
  assert.deepEqual(result.leftover.map(card => card.id), ['c1', 'c2', 'c3', 'c4']);
});

test('一天封顶 12：room 给大了也不越过', () => {
  const result = splitAcross(cards(20), days(1), {room: [99]});
  assert.deepEqual(counts(result), [DAY_ROOM]);
  assert.equal(result.leftover.length, 20 - DAY_ROOM);
  assert.equal(DAY_ROOM, 12);
});

test('一天封顶 12 摊到两天：均分优先（10 + 10），不是「先把第一天填满」', () => {
  /* 12 是硬上限，但不是目标。先把第一天灌到 12 再给第二天 8，
     等于第二天的人手比第一天轻一半，而这两天本来就该一样累。 */
  assert.deepEqual(counts(splitAcross(cards(20), days(2))), [10, 10]);
});

test('第二天已经排了几处：按剩下的位置分，分不完才退成 leftover', () => {
  /* 第一天空（12 个位），第二天已有 5 项（剩 7 个位） */
  const result = splitAcross(cards(20), days(2), {room: [12, 7]});
  assert.deepEqual(counts(result), [12, 7]);
  assert.equal(result.leftover.length, 1);
});

test('空输入不炸：没有卡、没有日子都回空', () => {
  assert.deepEqual(splitAcross([], days(2)).groups.map(group => group.cards.length), [0, 0]);
  assert.deepEqual(splitAcross(cards(3), []), {groups: [], leftover: cards(3)});
  assert.deepEqual(splitAcross(null, null).leftover, []);
});

test('分完之后总数不变：没有卡凭空多出来或消失', () => {
  for (const n of [1, 3, 7, 11, 12, 18]) {
    for (const k of [1, 2, 3, 5]) {
      const result = splitAcross(cards(n), days(k));
      const total = result.groups.reduce((sum, group) => sum + group.cards.length, 0) + result.leftover.length;
      assert.equal(total, n, `${n} 处 / ${k} 天`);
    }
  }
});
