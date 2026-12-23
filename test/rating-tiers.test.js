import test from 'node:test';
import assert from 'node:assert/strict';
import {RATING_TIERS,RATING_FLOOR,FOOD_FLOOR,ASSUMED_RATING,GRADE_WEIGHTS,tierOf,ratingOf,scoreOf,keepsRating,gradeOf,tieredShuffle} from '../lib/rating-tiers.js';

/* 四档：5 分 / 4.5 以上 / 4.0 以上 / 3.8 以上，从高到低。
   门槛 3.8、权重 10:6:3:1 —— 往高分再偏一档（原来是 3.5 / 8:4:2:1）。 */
test('四档按 0.5 分切，档位从高到低，门槛 3.8', () => {
  assert.deepEqual(RATING_TIERS.map(tier => tier.min), [5, 4.5, 4, 3.8]);
  assert.deepEqual(RATING_TIERS.map(tier => tier.weight), [10, 6, 3, 1]);
  assert.equal(RATING_FLOOR, 3.8);
  /* 吃的门槛单列：餐饮评分挤在 4.6~4.9，拿景点那道等于没筛。 */
  assert.equal(FOOD_FLOOR, 4.3);
});

test('边界值落在正确的一档', () => {
  assert.equal(tierOf(5).key, 'perfect');
  assert.equal(tierOf(4.9).key, 'great');
  assert.equal(tierOf(4.5).key, 'great');
  assert.equal(tierOf(4.4).key, 'good');
  assert.equal(tierOf(4).key, 'good');
  assert.equal(tierOf(3.9).key, 'fair');
  assert.equal(tierOf(3.8).key, 'fair');
  assert.equal(tierOf(3.7), null);
  assert.equal(tierOf(2), null);
  /* 没有评分按 4.6 算 —— 西湖这类老景区没有大众评分，不该被当成 0 分。 */
  assert.equal(tierOf(null).key, 'great');
  assert.equal(tierOf(undefined).key, 'great');
  assert.equal(ASSUMED_RATING, 4.6);
});

test('评分读取：0 和空也当没分', () => {
  assert.equal(ratingOf({ rating: 4.8 }), 4.8);
  assert.equal(ratingOf({ rating: '4.5' }), 4.5);
  assert.equal(ratingOf({ rating: 0 }), null);
  assert.equal(ratingOf({ rating: null }), null);
  assert.equal(scoreOf({ rating: null }), 4.6);
  assert.equal(keepsRating({ rating: 3.8 }), true);
  assert.equal(keepsRating({ rating: 3.7 }), false);
  assert.equal(keepsRating({ rating: null }), true);
});

test('分档随机：3.8 以下一张不出，其余一张不丢', () => {
  const cards = [
    { id: 'p', rating: 5 }, { id: 'a', rating: 4.8 }, { id: 'b', rating: 4.2 },
    { id: 'c', rating: 3.9 }, { id: 'x', rating: 3.1 }, { id: 'n', rating: null },
  ];
  for (let i = 0; i < 40; i += 1) {
    const out = tieredShuffle(cards);
    assert.equal(out.length, 5);
    assert.deepEqual(new Set(out.map(card => card.id)), new Set(['p', 'a', 'b', 'c', 'n']));
  }
  assert.deepEqual(tieredShuffle([]), []);
});

test('分档随机：高分档明显更容易排在前头，但不是排死', () => {
  const cards = [
    { id: 'top', rating: 5 },
    { id: 'great', rating: 4.7 },
    { id: 'good', rating: 4.2 },
    { id: 'fair', rating: 3.9 },
  ];
  let topFirst = 0,fairFirst = 0;
  for (let i = 0; i < 200; i += 1) {
    const out = tieredShuffle(cards);
    if (out[0].id === 'top') topFirst += 1;
    if (out[0].id === 'fair') fairFirst += 1;
  }
  /* 权重 10:6:3:1 —— 满分层约一半机会出头。 */
  assert.ok(topFirst > 70, `满分那张只有 ${topFirst}/200 次排第一`);
  /* 低分档不是零机会 —— 严格排死等于永远看不见。 */
  assert.ok(fairFirst > 0, '3.8 那档一次都没排到过，等于被排死了');
  assert.ok(topFirst > fairFirst * 3, '高低档的差距不够明显');
});

test('质量档：有档就按档出牌，C 一张不出，没判过的当 B', () => {
  assert.deepEqual(GRADE_WEIGHTS, { S: 4, A: 4, B: 2, C: 0 });
  assert.equal(gradeOf({ grade: 's' }), 'S');
  assert.equal(gradeOf({ grade: 'X' }), null);
  assert.equal(gradeOf({}), null);
  const cards = [
    { id: 's', grade: 'S', rating: 4.4 },
    { id: 'a', grade: 'A', rating: 4.9 },
    { id: 'c', grade: 'C', rating: 4.8 },
    { id: 'n', rating: 4.6 }
  ];
  let sFirst = 0,aFirst = 0;
  for (let i = 0; i < 120; i += 1) {
    const out = tieredShuffle(cards);
    /* C 一张都不出，哪怕它分最高。 */
    assert.equal(out.length, 3);
    assert.ok(!out.some(card => card.id === 'c'));
    if (out[0].id === 's') sFirst += 1;
    if (out[0].id === 'a') aFirst += 1;
  }
  /* S 和 A 权重一样（4:4），头一张两边都该常见；没判过的那张权重 2，明显更少。 */
  assert.ok(sFirst > 25 && aFirst > 25, `S/A 出头机会不均：${sFirst}/${aFirst}`);
});

test('rng 可注入，结果能复现', () => {
  const cards = [{ id: 'a', rating: 4.8 }, { id: 'b', rating: 4.8 }, { id: 'c', rating: 4.2 }];
  const make = seed => {
    let state = seed;
    return () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
  };
  const one = tieredShuffle(cards, { rng: make(7) }).map(card => card.id);
  const two = tieredShuffle(cards, { rng: make(7) }).map(card => card.id);
  assert.deepEqual(one, two);
});
