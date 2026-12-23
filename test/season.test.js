import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonLine } from '../lib/agent/season.js';

/* 时令那一段只说「现在几月」和「怎么判断」。
   这里刻意钉住「不许再写具体物产」—— 一旦写上「11 月有银杏和大闸蟹」，
   模型会把它当成标准答案，用户问明年三月也往银杏上靠。 */

test('带着月份和季节，但不带具体物产', () => {
  const line = seasonLine(new Date('2026-11-11T10:00:00+08:00'));
  assert.match(line, /11 月/);
  assert.match(line, /秋/);
  for (const word of ['银杏', '大闸蟹', '羊肉', '柑橘', '荷花', '春笋', '樱花']) {
    assert.ok(!line.includes(word), `不该写死「${word}」——那会成为强约束`);
  }
});

test('判断方法写进去了：当季、常年、过季', () => {
  const line = seasonLine(new Date('2026-06-10T10:00:00+08:00'));
  assert.match(line, /当季/);
  assert.match(line, /常年都有/);
  assert.match(line, /明显过季的不要推荐/);
  assert.match(line, /花期/);
});

test('跨月的行程按出发那天算，不按今天', () => {
  assert.match(seasonLine(new Date('2026-11-11T10:00:00+08:00')), /按\*\*出发那天\*\*算/);
});

test('月份按北京时间算：UTC 的月末晚上不能算成下个月', () => {
  /* 2026-11-30 20:00 UTC = 12 月 1 日 04:00 北京，应该算 12 月 */
  assert.match(seasonLine(new Date('2026-11-30T20:00:00Z')), /12 月/);
  /* 北京时间 11 月 30 日 23:00 = UTC 15:00，仍是 11 月 */
  assert.match(seasonLine(new Date('2026-11-30T15:00:00Z')), /11 月/);
});

test('四季分得对', () => {
  const season = month => seasonLine(new Date(`2026-${String(month).padStart(2, '0')}-10T10:00:00+08:00`)).match(/（(.)）/)[1];
  assert.equal(season(4), '春');
  assert.equal(season(7), '夏');
  assert.equal(season(10), '秋');
  assert.equal(season(1), '冬');
});
