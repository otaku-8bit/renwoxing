import test from 'node:test';
import assert from 'node:assert/strict';
import {deckStop, deckQuota, isFoodWord, STOP_QUOTA, STOP_QUOTA_FOOD, STOP_FLAT, STOP_TAIL} from '../lib/deck-quota.js';

/* 「挑够了就停」这一条：一批 18~23 处，不让它非划完不可。
   钉住四件容易回退的事：
   ① 数的是「留下几张」，不是「划了几张」—— 改成划几张就等于回到原来那套；
   ② 门槛按品类分叉，餐厅 2 张、景点 3 张；
   ③ 剩不到 3 张就不拦，让人自然过完；
   ④ 「接着看」之后这一批不再问第二遍（asked）。
   参数全走对象，是因为前端当时的状态就是这几个数，测的等于跑在跑的那份。 */
const grid = (over = {}) => ({
  source: 'online',
  asked: false,
  status: 'ready',
  theme: '名胜古迹',
  total: 18,
  done: 0,
  kept: 0,
  ...over,
});

test('挑够了才停：景点留 3 张、餐厅留 2 张', () => {
  assert.equal(STOP_QUOTA, 3);
  assert.equal(STOP_QUOTA_FOOD, 2);
  assert.equal(deckQuota('名胜古迹'), 3);
  assert.equal(deckQuota('博物馆'), 3);
  assert.equal(deckQuota('本地菜'), 2);
  assert.equal(deckQuota('本地小吃'), 2);
  assert.ok(isFoodWord('本地菜') && isFoodWord('本地小吃'));
  assert.ok(!isFoodWord('5A景区'));
});

test('景点：留两张还不停，第三张才停', () => {
  assert.equal(deckStop(grid({done: 5, kept: 2})), '');
  assert.equal(deckStop(grid({done: 6, kept: 3})), 'enough');
});

test('餐厅：留两张就停 —— 一天吃不了三顿', () => {
  const food = {theme: '本地菜', total: 23};
  assert.equal(deckStop(grid({...food, done: 4, kept: 1})), '');
  assert.equal(deckStop(grid({...food, done: 5, kept: 2})), 'enough');
});

test('数的是留下的张数，不是划过的张数', () => {
  /* 一张没留不再停下来问「要不要换一批」—— 线上是一条流，划到底会自动
     续下一批，而下一批会避开这一批的类型。停下来只是把人打断。 */
  assert.equal(deckStop(grid({done: 7, kept: 0})), '');
  assert.equal(deckStop(grid({done: 12, kept: 0})), '');
  /* 反过来：只划了 3 张就留够了，立刻停 —— 不必先划满多少张。 */
  assert.equal(deckStop(grid({done: 3, kept: 3})), 'enough');
});

test('剩不到三张就不拦：让人划两下自然过完', () => {
  assert.equal(STOP_TAIL, 3);
  /* 18 张剩 2 张，留够了也不停 —— 就两张，划完比停下来问一句快 */
  assert.equal(deckStop(grid({total: 18, done: 16, kept: 3})), '');
  /* 剩 3 张就还来得及停 */
  assert.equal(deckStop(grid({total: 18, done: 15, kept: 3})), 'enough');
});

test('点了「接着看」这一批不再问第二遍', () => {
  assert.equal(deckStop(grid({done: 6, kept: 3})), 'enough');
  assert.equal(deckStop(grid({done: 6, kept: 3, asked: true})), '');
  /* 接着看之后又留了一张，也不该再弹 */
  assert.equal(deckStop(grid({done: 9, kept: 4, asked: true})), '');
});

test('只有线上那一批会停：本地素材库是自己的收藏，不拦', () => {
  assert.equal(deckStop(grid({source: 'local', done: 6, kept: 6})), '');
  /* 加载中 / 出错 / 见底那几屏本来就没卡可划，别在这儿插一屏 */
  assert.equal(deckStop(grid({status: 'loading', done: 6, kept: 3})), '');
  assert.equal(deckStop(grid({status: 'drained', done: 6, kept: 3})), '');
  assert.equal(deckStop(grid({status: 'error', done: 6, kept: 3})), '');
});

test('门槛贴着上限走：一批给几处都拦得住', () => {
  /* 短批（古镇 4 处、5A景区 3 处）不会因为「总数小」就提前停 */
  assert.equal(deckStop(grid({theme: '古镇', total: 4, done: 1, kept: 0})), '');
  assert.equal(deckStop(grid({theme: '古镇', total: 4, done: 2, kept: 3})), '');
  /* 长批（本地菜 23 处）第一批就留够两家，立刻停 */
  assert.equal(deckStop(grid({theme: '本地菜', total: 23, done: 2, kept: 2})), 'enough');
});

test('划满一整批不会停在同一屏两次', () => {
  /* 划到最后一张时 total-done 为 0 —— 停的条件不成立，
     这时该出「过　完　了」，不该出「够　了」（两张纸长得像，容易叠）。 */
  assert.equal(deckStop(grid({total: 18, done: 18, kept: 3})), '');
  assert.equal(deckStop(grid({total: 18, done: 17, kept: 3})), '');
});

test('STOP_FLAT 不再是停车理由：一处没留也一直陪着他划', () => {
  for (let done = 1; done <= STOP_FLAT * 3; done += 1) {
    assert.equal(deckStop(grid({done, kept: 0})), '', `划了 ${done} 张一处没留，不该停`);
  }
});
