import test from 'node:test';
import assert from 'node:assert/strict';
import {classicThemes, CLASSIC_PAGES, pickRandomClassic, givenPages, PAGE_WINDOW} from '../lib/provider.js';

/* 「每次重新打开都是同样这几处」有两个来源，都比缓存靠前：
   ① 取格子的顺序写死（名胜古迹 → 博物馆 → …），浏览器没记住游标时
      每次都从第一格开始；
   ② 每个词都从第 1 页给起 —— 词换了，池子还是那七页，每页头五张
      就是「八卦田、柳浪闻莺、龙门古镇」。
   现在游标记到「哪几页给过」，所以每个词的五页都能给满、顺序随机。
   这里钉住六条底线：随机真的会变、跳过已给的页、每格只给一次、
   一批里不重复同一个词、词之间分配均衡、rng 可复现。 */

const allPages = () => Array.from({ length: CLASSIC_PAGES }, (_, index) => index + 1);
const allSpent = () => Object.fromEntries(classicThemes.map(word => [word, allPages()]));

test('每次挑的格子不一样：同一组游标下结果会变', () => {
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) seen.add(pickRandomClassic({}).theme);
  assert.ok(seen.size >= 5, `40 次只挑到 ${seen.size} 个词，随机等于没做`);
});

test('已经给过的页跳过，只从剩下的页里挑', () => {
  const pages = allSpent();
  pages['博物馆'] = [1, 2];
  for (let i = 0; i < 20; i += 1) {
    const pick = pickRandomClassic(pages);
    assert.equal(pick.theme, '博物馆', '翻满的词不该再被挑到');
    assert.ok(![1, 2].includes(pick.page), `给过的第 ${pick.page} 页又给了一次`);
    assert.ok(pick.page >= 1 && pick.page <= CLASSIC_PAGES);
  }
});

test('同一个词的五页能全给到，顺序随机（不再是一次就翻满）', () => {
  const pages = {};
  const order = [];
  for (let i = 0; i < CLASSIC_PAGES; i += 1) {
    const pick = pickRandomClassic(pages, { exclude: classicThemes.slice(1) });
    order.push(pick.page);
    pages[pick.theme] = [...(pages[pick.theme] || []), pick.page];
  }
  assert.deepEqual([...order].sort(), allPages(), '五页该全给到，不能因为起点是第 5 页就只剩一次');
  assert.equal(pickRandomClassic(pages, { exclude: classicThemes.slice(1) }), null);
});

test('一格只给一次：走完所有格之前不重样，之后给 null', () => {
  const pages = {};
  const cells = [];
  for (let i = 0; i < classicThemes.length * CLASSIC_PAGES + 10; i += 1) {
    const pick = pickRandomClassic(pages);
    if (!pick) break;
    cells.push(`${pick.theme}#${pick.page}`);
    pages[pick.theme] = [...(pages[pick.theme] || []), pick.page];
  }
  assert.equal(cells.length, classicThemes.length * CLASSIC_PAGES);
  assert.equal(new Set(cells).size, cells.length, '同一格给了两次');
  assert.equal(pickRandomClassic(pages), null, '走完了要给 null');
});

test('一批里不重复同一个词（exclude）', () => {
  const used = ['名胜古迹', '博物馆'];
  for (let i = 0; i < 30; i += 1) {
    const pick = pickRandomClassic({}, { exclude: used });
    assert.ok(pick);
    assert.ok(!used.includes(pick.theme));
  }
  /* 只剩被 exclude 的那个词还有页 —— 一批拼到这儿就该停，别把它再给一遍。 */
  const left = allSpent();
  left['名胜古迹'] = [];
  assert.equal(pickRandomClassic(left, { exclude: used }), null);
});

test('每个词都轮到，不让某一个连着出现', () => {
  /* 用户原话：「连续加载了六个基本全是博物馆」。纯随机会这样 ——
     用得多的词在剩下的选择里仍然等概率。所以先按已给页数分档：
     谁还没给满就先轮到谁，同档再随机。 */
  const pages = {};
  const order = [];
  const count = {};
  for (let i = 0; i < classicThemes.length * 2; i += 1) {
    const pick = pickRandomClassic(pages);
    order.push(pick.theme);
    count[pick.theme] = (count[pick.theme] || 0) + 1;
    pages[pick.theme] = [...(pages[pick.theme] || []), pick.page];
  }
  assert.equal(new Set(order.slice(0, classicThemes.length)).size, classicThemes.length, '前七次该把七个词各轮一遍');
  const used = classicThemes.map(word => count[word] || 0);
  assert.ok(Math.max(...used) - Math.min(...used) <= 1, `分配不均：${used.join(',')}`);
});

test('老游标（数字 3 = 1、2、3 给过）也认', () => {
  assert.deepEqual([...givenPages(3)].sort(), [1, 2, 3]);
  assert.deepEqual([...givenPages([2, 4])].sort(), [2, 4]);
  assert.equal(givenPages(0).size, 0);
  assert.equal(givenPages('m2|4').size, 0, 'm 前缀由 server 解析，这里只认数字和数组');
});

test('挑页只在前面几页里挑：深页是长尾，不能一开屏就端上来', () => {
  /* 杭州「美术馆」第 8 页整页是 3.8~4.2 的画廊，第 1 页才是浙江美术馆。
     九页一起随机，新开一屏就有机会直接落在第 8 页。 */
  const pages = {'名胜古迹': [], '博物馆': [], '古镇': [], '本地菜': [], '5A景区': [], '本地小吃': [], '美术馆': [1, 2]};
  for (let i = 0; i < 60; i += 1) {
    const pick = pickRandomClassic(pages, {only: ['美术馆']});
    assert.ok(pick.page >= 3 && pick.page <= 2 + PAGE_WINDOW, `挑到了第 ${pick.page} 页`);
  }
  /* 前三页用掉之后窗口往后挪，不会就此卡死。 */
  const later = {'名胜古迹': [], '博物馆': [], '古镇': [], '本地菜': [], '5A景区': [], '本地小吃': [], '美术馆': [1, 2, 3]};
  for (let i = 0; i < 40; i += 1) {
    const pick = pickRandomClassic(later, {only: ['美术馆']});
    assert.ok(pick.page >= 4 && pick.page <= 3 + PAGE_WINDOW);
  }
});

test('rng 固定时结果可复现（测试与调试用）', () => {
  assert.deepEqual(pickRandomClassic({}, { rng: () => 0 }), pickRandomClassic({}, { rng: () => 0 }));
  assert.equal(pickRandomClassic({}, { rng: () => 0 }).theme, classicThemes[0]);
  assert.equal(pickRandomClassic({}, { rng: () => 0.999 }).theme, classicThemes[classicThemes.length - 1]);
});
