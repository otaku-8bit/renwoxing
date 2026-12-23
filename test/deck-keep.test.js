import test from 'node:test';
import assert from 'node:assert/strict';
import {pruneKeep, dropLocal, batchSplit, isOnlineCard} from '../lib/deck-keep.js';

/* 卡：本地的没有 source 字段，线上的带 source:'online'。
   键跟界面上一致 —— 本地是库里的 id，线上是高德的 poi id。 */
const localCard = id => ({id, name: `本地${id}`});
const onlineCard = id => ({id, name: `线上${id}`, source: 'online'});

function world(entries) {
  const cards = new Map(entries.map(([key, card]) => [key, card]));
  return key => cards.get(key);
}

test('本地池子变了，线上挑的那几张不能跟着掉', () => {
  const cardOf = world([['a', localCard('a')], ['b', localCard('b')], ['p', onlineCard('p')]]);
  const kept = ['a', 'p'];
  /* 本地把 a 删了：只剩 b 在池子里 */
  assert.deepEqual(pruneKeep(kept, ['b'], cardOf), ['p']);
});

test('本地还在的那张照旧留下，顺序不动', () => {
  const cardOf = world([['a', localCard('a')], ['b', localCard('b')], ['p', onlineCard('p')]]);
  assert.deepEqual(pruneKeep(['b', 'p', 'a'], ['a', 'b'], cardOf), ['b', 'p', 'a']);
});

test('线上那一批换掉了（卡只在缓存里）也照样留下', () => {
  const cardOf = world([['a', localCard('a')], ['p', onlineCard('p')]]);
  assert.deepEqual(pruneKeep(['a', 'p'], ['a'], cardOf), ['a', 'p']);
});

test('认不出来的键（卡和缓存都没了）不留在这一批里', () => {
  const cardOf = world([['a', localCard('a')]]);
  assert.deepEqual(pruneKeep(['a', 'ghost'], ['a'], cardOf), ['a']);
});

test('重新洗一遍只收本地挑的，线上挑的留着', () => {
  const cardOf = world([['a', localCard('a')], ['p', onlineCard('p')], ['q', onlineCard('q')]]);
  assert.deepEqual(dropLocal(['a', 'p', 'q'], cardOf), ['p', 'q']);
});

test('一批全是本地 / 全是线上时说「混着」是假话', () => {
  assert.deepEqual(batchSplit([localCard('a'), localCard('b')]), {total: 2, online: 0, local: 2, mixed: false});
  assert.deepEqual(batchSplit([onlineCard('p')]), {total: 1, online: 1, local: 0, mixed: false});
});

test('两边都有才叫混着', () => {
  const split = batchSplit([localCard('a'), onlineCard('p'), localCard('b')]);
  assert.deepEqual(split, {total: 3, online: 1, local: 2, mixed: true});
});

test('空的一批：不混、没有数', () => {
  assert.deepEqual(batchSplit([]), {total: 0, online: 0, local: 0, mixed: false});
});

test('只有线上卡带 source，本地卡的 source 是别的字段也不该误判', () => {
  assert.equal(isOnlineCard(onlineCard('p')), true);
  assert.equal(isOnlineCard(localCard('a')), false);
  assert.equal(isOnlineCard({id: 'x', source: 'search'}), false);
  assert.equal(isOnlineCard(null), false);
});
