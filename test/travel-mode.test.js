import test from 'node:test';
import assert from 'node:assert/strict';
import {legMode, cabLegs, scenicLeg, SCENIC_ARTS, WALK_KM, BIKE_KM} from '../lib/travel-mode.js';

/* 「哪一段该打车」只看距离，不看「推荐哪种交通」。
   门槛的意义：一公里出头走过去比等车快，三公里往上走四十分钟不值。 */

test('一公里以内：走过去', () => {
  assert.equal(legMode(0.4), 'walk');
  assert.equal(legMode(1.1), 'walk');
  assert.equal(legMode(0), 'walk', '同一处两块钱的坐标不该被判成要打车');
});

test('一两公里到三公里：骑车', () => {
  assert.equal(legMode(WALK_KM), 'bike');
  assert.equal(legMode(2.4), 'bike');
  assert.equal(legMode(BIKE_KM - 0.01), 'bike');
});

test('三公里往上：打车', () => {
  assert.equal(legMode(BIKE_KM), 'cab');
  assert.equal(legMode(7.3), 'cab');
  assert.equal(legMode(18), 'cab');
});

test('坐标算不出来时不判打车：没有距离就没有建议', () => {
  /* NaN 会从「两处坐标都是空」那条路漏进来，不能顺手给个 cab */
  assert.equal(legMode(NaN), 'walk');
  assert.equal(legMode(undefined), 'walk');
  assert.equal(legMode(-3), 'walk');
});

test('只挑打车的几段，顺序保持原样', () => {
  const legs = [
    {from: '断桥', to: '孤山', km: 0.8},
    {from: '孤山', to: '灵隐寺', km: 6.2},
    {from: '灵隐寺', to: '良渚', km: 18.4},
    {from: '良渚', to: '拱宸桥', km: 2.0}
  ];
  assert.deepEqual(cabLegs(legs).map(leg => leg.from), ['孤山', '灵隐寺']);
  assert.deepEqual(cabLegs([]), []);
  assert.deepEqual(cabLegs(null), []);
});

test('一到三公里那几段不算「要打车」，但它们骑车更合适', () => {
  const legs = [{from: 'A', to: 'B', km: 2.0}];
  assert.deepEqual(cabLegs(legs), []);
  assert.equal(legMode(legs[0].km), 'bike');
});

/* 景区那一类：公园、寺庙、山里、湖边、步行街 —— 车停不到门口。
   博物馆、书店、咖啡馆不算：那些临街，下车就是门。 */
test('景区只看两头，有一头是就算', () => {
  assert.equal(scenicLeg({from: 'A', to: 'B', km: 5, fromScenic: false, toScenic: true}), true);
  assert.equal(scenicLeg({from: 'A', to: 'B', km: 5, fromScenic: true, toScenic: false}), true);
  assert.equal(scenicLeg({from: 'A', to: 'B', km: 5, fromScenic: false, toScenic: false}), false);
  assert.equal(scenicLeg(null), false);
});

test('类别清单：插画那一套里哪几类算景区', () => {
  for (const art of ['park', 'temple', 'garden', 'mountain', 'water', 'street']) {
    assert.ok(SCENIC_ARTS.has(art), art);
  }
  for (const art of ['museum', 'book', 'coffee', 'food', 'school', 'other']) {
    assert.ok(!SCENIC_ARTS.has(art), `${art} 不该算景区门口`);
  }
});
