import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, categoryOf, categoryForArt, categoryMenu } from '../lib/category.js';
import { classicThemes } from '../lib/provider.js';

/* 卡面那一行点开的大类。分错了一次就白干：选「古建」给你一堆西湖，
   比不给筛选还气人。这里钉住三件事：词表是真的、arts 覆盖得到、
   菜单第一项是「全部」。 */

test('五个大类，词都写在线上能搜的那七个里', () => {
  assert.equal(CATEGORIES.length, 5);
  for (const item of CATEGORIES) {
    assert.ok(item.words.length >= 1, `${item.label} 没有词表`);
    for (const word of item.words) {
      assert.ok(classicThemes.includes(word), `${item.label} 里的「${word}」不是线上会搜的词`);
    }
  }
});

test('每个大类都筛得到东西：arts 与 artOf 出的值对得上', () => {
  const arts = new Set(CATEGORIES.flatMap(item => item.arts));
  for (const art of ['museum', 'temple', 'park', 'mountain', 'water', 'street', 'food']) {
    assert.ok(arts.has(art), `「${art}」没有归到任何一类，筛选时会漏掉`);
  }
});

test('art 反查大类：卡面写「自然」，不写「公园 / 山野 / 水边」', () => {
  assert.equal(categoryForArt('museum').label, '展览');
  assert.equal(categoryForArt('temple').label, '古建');
  assert.equal(categoryForArt('water').label, '自然');
  assert.equal(categoryForArt('mountain').label, '自然');
  assert.equal(categoryForArt('street').label, '街巷');
  assert.equal(categoryForArt('food').label, '美食');
  assert.equal(categoryForArt('other'), null, '判不出来的不该硬塞进某一类');
  assert.equal(categoryForArt(''), null);
});

test('菜单第一项是「全部」，认不出来的 key 当没筛', () => {
  const menu = categoryMenu();
  assert.deepEqual(menu[0], { key: '', label: '全部' });
  assert.equal(menu.length, 6);
  assert.equal(categoryOf(''), null);
  assert.equal(categoryOf('不存在'), null);
  assert.equal(categoryOf('exhibition').label, '展览');
});

test('古建和街巷共用同一批词，但筛出来的东西不一样', () => {
  /* 两个都靠「名胜古迹 / 古镇」召回，真正分开它们的是 arts：
     古建留寺庙，街巷留街区。词表撞了不要紧，两类完全一样才该报错。 */
  const seen = new Set();
  for (const item of CATEGORIES) {
    const key = `${[...item.words].sort().join('|')}#${[...item.arts].sort().join('|')}`;
    assert.ok(!seen.has(key), `${item.label} 和另一类完全重合`);
    seen.add(key);
  }
  const heritage = categoryOf('heritage');
  const street = categoryOf('street');
  assert.notDeepEqual(heritage.arts, street.arts);
});
