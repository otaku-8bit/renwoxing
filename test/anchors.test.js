import test from 'node:test';
import assert from 'node:assert/strict';
import {stopAnchor, isAnchor, replaceBlocked, swapImpact, stayBudget, lockLevel, lockLabel, LOCK_LEVELS} from '../lib/anchors.js';
import {editedPlace} from '../lib/planner.js';

const stop = (id, extra = {}, stopExtra = {}) => ({
  place: {id, name: id, category: 'activity', ...extra},
  date: '2026-11-16', begin: '10:00', leave: '11:00', duration: 60,
  travel: {minutes: 15}, buffer: 10, ...stopExtra,
});
const plan = stops => ({request: {date: '2026-11-16'}, stops, issues: []});

test('锚点只有三种来源：指定了时间、一定要去、住宿与跨城', () => {
  assert.equal(isAnchor(stop('a')), false);
  assert.equal(stopAnchor(stop('a', {fixedStart: '10:00'})).type, 'time');
  assert.equal(stopAnchor(stop('a', {mustGo: true})).type, 'must');
  assert.equal(stopAnchor(stop('a', {category: 'lodging'})).label, '住宿');
  assert.equal(stopAnchor(stop('a', {category: 'journey'})).label, '跨城交通');
  assert.equal(stopAnchor(stop('a', {fixedStart: '10:00', mustGo: true})).type, 'time', '两个都有时报固定时间');
});

test('锚点不能换，提示里带它的说法', () => {
  assert.equal(replaceBlocked(stop('a')), '');
  assert.match(replaceBlocked(stop('a', {mustGo: true})), /一定要去/);
  assert.match(replaceBlocked(stop('a', {fixedStart: '15:00'})), /15:00/);
});

test('换了这一处：后面哪几站被推后、冒出哪些新冲突', () => {
  const before = plan([stop('a'), stop('b', {}, {begin: '11:25'}), stop('c', {}, {begin: '13:00'})]);
  const after = plan([stop('a'), stop('b', {}, {begin: '11:40'}), stop('c', {}, {begin: '13:15'})]);
  after.issues = ['b 与营业时间冲突：安排 11:40—12:40，营业 09:00-11:00'];
  const impact = swapImpact(before, after, 0);
  assert.deepEqual(impact.delayed.map(item => [item.name, item.minutes]), [['b', 15], ['c', 15]]);
  assert.equal(impact.conflicts.length, 1);
  assert.match(impact.conflicts[0], /营业时间/);
});

test('换的那一站自己不算「被推后」', () => {
  const before = plan([stop('old'), stop('b', {}, {begin: '11:25'})]);
  const after = plan([stop('new'), stop('b', {}, {begin: '11:25'})]);
  assert.deepEqual(swapImpact(before, after, 0).delayed, []);
});

test('到下一个锚点之前还剩多少余量', () => {
  const trip = plan([
    stop('a', {}, {begin: '14:00', leave: '15:00', duration: 60}),
    stop('dinner', {fixedStart: '16:00', category: 'dinner'}, {begin: '16:00', travel: {minutes: 15}}),
  ]);
  const budget = stayBudget(trip, 0);
  assert.equal(budget.name, 'dinner');
  assert.equal(budget.minutes, 35, '16:00 减 15:00 离开、再减过去 15 分与 10 分缓冲');
});

test('余量已经是负的：说明顶上了', () => {
  const trip = plan([
    stop('a', {}, {begin: '14:00', leave: '16:00', duration: 120}),
    stop('dinner', {fixedStart: '16:00', category: 'dinner'}, {begin: '16:20', travel: {minutes: 20}}),
  ]);
  assert.ok(stayBudget(trip, 0).minutes < 0);
});

test('没有下一个锚点时不给上限', () => {
  assert.equal(stayBudget(plan([stop('a'), stop('b')]), 0), null);
});

test('「一定要去」跟着手动地点一起存下来', () => {
  const saved = editedPlace({source: 'manual', category: 'activity', name: '老城墙', mustGo: true});
  assert.equal(saved.mustGo, true);
  assert.equal(editedPlace({source: 'manual', category: 'activity', name: '老城墙'}).mustGo, undefined);
});

/* 四档状态：普通 / 必去 / 守时 / 锁定。档位存在 place.lock，
   老数据没有这个字段时按 mustGo / fixedStart 推出来。 */
test('没存过档位时按旧字段推', () => {
  assert.equal(lockLevel({}), 'none');
  assert.equal(lockLevel({mustGo: true}), 'must');
  assert.equal(lockLevel({fixedStart: '09:00'}), 'time');
  assert.equal(lockLevel({mustGo: true, fixedStart: '09:00'}), 'all');
});

test('存过档位就以档位为准', () => {
  assert.equal(lockLevel({lock: 'time', mustGo: false}), 'time');
  assert.equal(lockLevel({lock: 'all'}), 'all');
  assert.equal(lockLabel({lock: 'must'}), '必去点位');
  assert.equal(lockLabel({lock: 'time'}), '守时点位');
  assert.equal(lockLabel({lock: 'all'}), '锁定点位');
});

test('四档的名字不重复，从松到紧', () => {
  assert.deepEqual(LOCK_LEVELS.map(level => level.key), ['none', 'must', 'time', 'all']);
  assert.equal(new Set(LOCK_LEVELS.map(level => level.label)).size, 4);
});

test('固定开场前的余量在首日、次日和不连续日期一致，也兼容本地时刻', () => {
  for (const [date, begin, fixedBegin] of [
    ['2026-11-16', '10:00', '14:00'],
    ['2026-11-17', '34:00', '38:00'],
    ['2026-11-19', '82:00', '86:00'],
    ['2026-11-19', '10:00', '14:00'],
  ]) {
    const trip = plan([
      stop('展馆', {}, {date, begin, duration: 80}),
      stop('车站', {fixedStart: '14:00'}, {date, begin: fixedBegin, travel: {minutes: 44}}),
    ]);
    assert.equal(stayBudget(trip, 0).minutes, 106);
    delete trip.stops[1].place.fixedStart;
    trip.stops[1].place.mustGo = true;
    assert.equal(stayBudget(trip, 0).minutes, 106);
  }
});

test('午夜后的实际到达仍然要对照原定日期的约定，超时保留负数', () => {
  const late = plan([
    stop('夜游', {}, {date:'2026-11-17', begin:'47:30', duration:60}),
    stop('预约', {dayOffset:1, fixedStart:'23:50'}, {date:'2026-11-18', begin:'48:55'}),
  ]);
  assert.equal(stayBudget(late,0).minutes,-65);
  late.stops[1].place = {id:'预约', name:'预约', dayOffset:2, fixedStart:'01:10'};
  assert.equal(stayBudget(late,0).minutes,15);

  const earlier=plan([stop('a'),stop('b',{}, {date:'2026-11-17',begin:'47:50'})]);
  const later=plan([stop('x'),stop('b',{}, {date:'2026-11-18',begin:'48:10'})]);
  assert.equal(swapImpact(earlier,later,0).delayed[0].minutes,20);
});
