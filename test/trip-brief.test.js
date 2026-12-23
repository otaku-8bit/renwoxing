import test from 'node:test';
import assert from 'node:assert/strict';
import {holidaySpans, holidayBrief} from '../lib/trip-brief.js';

/* 2026 那一年的真实切法（国务院 2025 年 11 月那份通知）。
   只取几段有代表性的：春节 8 天连休 + 两个调休上班日、国庆 7 天、中秋 3 天。 */
const days2026 = [
  {name: '元旦', date: '2026-01-01', isOffDay: true},
  {name: '元旦', date: '2026-01-02', isOffDay: true},
  {name: '元旦', date: '2026-01-03', isOffDay: true},
  {name: '元旦', date: '2026-01-04', isOffDay: false},
  {name: '春节', date: '2026-02-14', isOffDay: false},
  {name: '春节', date: '2026-02-15', isOffDay: true},
  {name: '春节', date: '2026-02-16', isOffDay: true},
  {name: '春节', date: '2026-02-17', isOffDay: true},
  {name: '春节', date: '2026-02-18', isOffDay: true},
  {name: '春节', date: '2026-02-19', isOffDay: true},
  {name: '春节', date: '2026-02-20', isOffDay: true},
  {name: '春节', date: '2026-02-21', isOffDay: true},
  {name: '春节', date: '2026-02-22', isOffDay: true},
  {name: '春节', date: '2026-02-28', isOffDay: false},
  {name: '中秋节', date: '2026-09-25', isOffDay: true},
  {name: '中秋节', date: '2026-09-26', isOffDay: true},
  {name: '中秋节', date: '2026-09-27', isOffDay: true},
  {name: '国庆节', date: '2026-09-20', isOffDay: false},
  {name: '国庆节', date: '2026-10-01', isOffDay: true},
  {name: '国庆节', date: '2026-10-02', isOffDay: true},
  {name: '国庆节', date: '2026-10-03', isOffDay: true},
  {name: '国庆节', date: '2026-10-04', isOffDay: true},
  {name: '国庆节', date: '2026-10-05', isOffDay: true},
  {name: '国庆节', date: '2026-10-06', isOffDay: true},
  {name: '国庆节', date: '2026-10-07', isOffDay: true},
  {name: '国庆节', date: '2026-10-10', isOffDay: false}
];
const payload = {year: 2026, days: days2026};

test('连休按连续排成一段：春节八天就是一段，不拆成八条', () => {
  const spans = holidaySpans(payload);
  const spring = spans.find(item => item.name === '春节');
  assert.equal(spring.length, 8);
  assert.equal(spring.from, '2026-02-15');
  assert.equal(spring.to, '2026-02-22');
});

test('调休上班的日子不算假期：元旦四号是上班，不并进那三天', () => {
  const spans = holidaySpans(payload);
  const newYear = spans.find(item => item.name === '元旦');
  assert.equal(newYear.length, 3);
  assert.equal(newYear.to, '2026-01-03');
});

test('没撞上任何假期：两边都是空的，不拿周末凑', () => {
  const brief = holidayBrief(['2026-11-05', '2026-11-06'], payload);
  assert.deepEqual(brief.spans, []);
  assert.deepEqual(brief.workdays, []);
});

test('撞上假期：说清是哪一段、选中的是哪几天、是第几天', () => {
  const brief = holidayBrief(['2026-10-03', '2026-10-01'], payload);
  assert.equal(brief.spans.length, 1);
  const [span] = brief.spans;
  assert.equal(span.name, '国庆节');
  assert.equal(span.length, 7);
  /* 只列选中的，且按日期排好 —— 界面上「这几天」的顺序不能跟日历相反 */
  assert.deepEqual(span.hits, ['2026-10-01', '2026-10-03']);
  assert.equal(span.at, 1);
});

test('中秋挂在十一段上的位置：二号去的算第二天', () => {
  const brief = holidayBrief(['2026-09-26'], payload);
  assert.equal(brief.spans[0].name, '中秋节');
  assert.equal(brief.spans[0].at, 2);
  assert.equal(brief.spans[0].length, 3);
});

test('同一天既在假期里也在调休日里：两样分开报', () => {
  const brief = holidayBrief(['2026-10-01', '2026-09-20'], payload);
  assert.equal(brief.spans.length, 1);
  assert.deepEqual(brief.workdays, [{name: '国庆节', date: '2026-09-20'}]);
});

test('只按名字相同的才连：中秋跟国庆挨着也不并成一段', () => {
  /* 9-27 中秋最后一天、10-01 国庆第一天，中间还空着两天 */
  const spans = holidaySpans(payload);
  const names = spans.map(item => item.name);
  assert.ok(names.includes('中秋节'));
  assert.ok(names.includes('国庆节'));
  assert.notEqual(spans.find(item => item.name === '中秋节').to, '2026-10-01');
});

test('日期格式不对的整条丢掉，不让坏数据变成「这一天是假期」', () => {
  const brief = holidayBrief(['2026-10-01', '今年国庆', ''], {days: [...days2026, {name: '假的', date: '10-01', isOffDay: true}]});
  assert.equal(brief.spans.length, 1);
  assert.equal(brief.spans[0].name, '国庆节');
});

test('表是空的（那年还没公布）：什么都不说', () => {
  assert.deepEqual(holidayBrief(['2026-10-01'], null), {spans: [], workdays: []});
  assert.deepEqual(holidayBrief(['2026-10-01'], {days: []}), {spans: [], workdays: []});
});

