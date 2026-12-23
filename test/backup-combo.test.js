import test from 'node:test';
import assert from 'node:assert/strict';
import { canSwap, shortlistCombos, windowFor } from '../lib/backup-combo.js';

/* 一天里夹着两处可换的站，两边是必须按时到的站。
   要保证的是：中间随便怎么换，都不能把后面那站的时刻顶掉。 */

const near = [120.11, 30.20];
const far = [120.50, 30.20];

function makePlan({ startTime = '10:00', endTime = '21:00' } = {}) {
  return {
    request: { date: '2026-11-19', startTime, endTime, transport: 'walking' },
    stops: [
      { date: '2026-11-19', begin: '10:00', leave: '11:00', duration: 60, place: { id: 'p1', name: '锁定的一站', lock: 'all', fixedStart: '10:00', location: [120.10, 30.20] } },
      { date: '2026-11-19', begin: '11:14', leave: '12:14', duration: 60, place: { id: 'p2', name: '可换的甲', lock: 'none', location: near } },
      { date: '2026-11-19', begin: '12:21', leave: '13:21', duration: 60, place: { id: 'p3', name: '可换的乙', lock: 'none', location: [120.105, 30.20] } },
      { date: '2026-11-19', begin: '15:00', leave: '16:00', duration: 60, place: { id: 'p4', name: '守时的一站', lock: 'time', fixedStart: '15:00', location: [120.12, 30.20] } },
    ],
    backups: {},
    workspace: { days: [{ date: '2026-11-19', startTime, endTime, items: [] }] },
  };
}

const candidates = {
  1: [
    { duration: 60, place: { id: 'a1', name: '近的甲', location: near } },
    { duration: 60, place: { id: 'a2', name: '远的甲', location: far } },
  ],
  2: [
    { duration: 60, place: { id: 'b1', name: '近的乙', location: [120.105, 30.20] } },
    { duration: 60, place: { id: 'b2', name: '远的乙', location: far } },
  ],
};

test('窗口是「前一站离开」到「后一站必须到」', () => {
  const window = windowFor(makePlan(), [1, 2]);
  assert.equal(window.from, '11:00');
  assert.equal(window.to, '15:00');
  assert.equal(window.minutes, 240);
});

test('远的那几处进不了窗口，只留下走得通的组合', () => {
  const result = shortlistCombos(makePlan(), { indexes: [1, 2], candidates, transport: 'walking' });
  assert.ok(result);
  assert.equal(result.options.length, 1);
  const names = result.options[0].picks.map(pick => pick.name);
  assert.deepEqual(names, ['近的甲', '近的乙']);
  assert.ok(result.options[0].slack > 0);
});

test('一个组合都放不下时说清是窗口不够，而不是空着', () => {
  const tight = makePlan();
  tight.stops[3].begin = '11:20';
  tight.stops[3].place.fixedStart = '11:20';
  const result = shortlistCombos(tight, { indexes: [1, 2], candidates, transport: 'walking' });
  assert.equal(result.window.minutes, 20);
  assert.equal(result.options.length, 0);
  assert.match(result.reason, /都不够/);
});

test('哪一站没备东西就直说哪一站', () => {
  const result = shortlistCombos(makePlan(), { indexes: [1, 2], candidates: { 1: candidates[1] }, transport: 'walking' });
  assert.equal(result.options.length, 0);
  assert.match(result.reason, /第 3 站还没有备下的地方/);
});

test('备了但没坐标的那站要单独说「算不出」，不是「没备」', () => {
  const noGeo = { 1: [{ duration: 60, place: { id: 'x', name: '没坐标', location: null } }], 2: candidates[2] };
  const result = shortlistCombos(makePlan(), { indexes: [1, 2], candidates: noGeo, transport: 'walking' });
  assert.equal(result.options.length, 0);
  assert.match(result.reason, /第 2 站备的那几处没有坐标/);
});

test('可换与否看档位，不看它在第几站', () => {
  const plan = makePlan();
  assert.equal(canSwap(plan.stops[0]), false, '锁定点位不能换');
  assert.equal(canSwap(plan.stops[1]), true, '普通点位可以换');
  assert.equal(canSwap(plan.stops[3]), true, '守时点位地点可以换，时刻不能推');
  plan.stops[1].place.lock = 'must';
  assert.equal(canSwap(plan.stops[1]), false, '必去点位地点保留');
  plan.stops[1].place.lock = 'none';
  plan.stops[1].place.category = 'lodging';
  assert.equal(canSwap(plan.stops[1]), false, '住宿是天然锚点');
});

test('后面那站在第二天时，窗口退回当天的结束时刻，不跨天硬算', () => {
  const plan = makePlan();
  plan.stops[2].date = '2026-11-20';
  assert.equal(windowFor(plan, [1,2]), null);
  const window = windowFor(plan, [1]);
  assert.equal(window.to, '21:00');
  assert.equal(window.after, null);
});

test('次日的组合预览按同一个日历窗口计算：日内起止、前站绝对时刻、后站预约', () => {
  const plan=makePlan();
  const offset=3, date='2026-11-22';
  plan.workspace.days[0].date=date;
  for(const stop of plan.stops){
    stop.date=date;
    const [hour,minute]=stop.begin.split(':');
    stop.begin=(Number(hour)+offset*24)+':'+minute;
  }
  const result=shortlistCombos(plan,{indexes:[1,2],candidates,transport:'walking'});
  assert.equal(result.window.minutes,240);
  assert.equal(result.options.length,1);
  assert.equal(windowFor(plan,[0]).from,'10:00');
  assert.equal(windowFor(plan,[3]).to,'21:00');
});
