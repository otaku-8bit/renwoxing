import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStamps, cityKey} from '../lib/stamps.js';

/* 这一组守的是「一枚印章 = 一座市」的归集口径：
   立案条件是这一市里有实际到访并留下图或字的站；
   分市看的是每一站自己的市，不是这趟行程写的是哪个市。 */

const place = (id, city, extra = {}) => ({id, name: id, city, ...extra});
const stop = (name, city, extra = {}) => ({date: '2026-10-28', begin: '10:00', place: place(name, city, extra)});
const journey = ({id = 'p1', date = '2026-10-28', city = '', stops = [], events = stops.map(s=>({type:'complete',place:s.place,at:s.date+'T06:00:00Z'})), status = 'ended', entries = {}}) => ({
  id,
  plan: {request: {date, endDate: date, city}, stops},
  run: {status, events},
  entries,
});
const pic = id => ({id, kind: 'image', createdAt: '2026-10-28T12:00:00.000Z'});
const arrived = (name, at = '2026-10-28T02:00:00.000Z') => ({type: 'arrive', place: {id: name}, at});
const done = (name, at = '2026-10-28T03:00:00.000Z') => ({type: 'complete', place: {id: name}, at});

test('城市名归一：后缀剥掉，「XX城区」先收敛再剥', () => {
  assert.equal(cityKey('广州市'), '广州');
  assert.equal(cityKey('广州'), '广州');
  assert.equal(cityKey('上海市'), '上海');
  assert.equal(cityKey('上海城区'), '上海', '高德对直辖市写「上海城区」，不能变成「上海城」');
  assert.equal(cityKey('北京城区'), '北京');
  assert.equal(cityKey('丽江'), '丽江');
  assert.equal(cityKey(''), '');
});

test('一趟跨两城：有记录的市立案，没记录的市只进页尾', () => {
  const {cities, bare} = buildStamps([journey({
    stops: [stop('粤菜馆', '广州市'), stop('祖庙', '佛山市')],
    entries: {'粤菜馆': {note: '', media: [pic('m1')]}},
  })]);
  assert.equal(cities.length, 1);
  assert.equal(cities[0].key, '广州');
  assert.equal(cities[0].count, 1);
  assert.deepEqual(bare.map(city => city.key), ['佛山'], '佛山一张没拍，一次都不记');
  assert.equal(bare[0].visits.length, 1);
});

test('一趟跨两城、两边都有记录：各记一次，互不影响', () => {
  const {cities} = buildStamps([journey({
    stops: [stop('粤菜馆', '广州市'), stop('祖庙', '佛山市')],
    entries: {'粤菜馆': {note: '很好吃'}, '祖庙': {media: [pic('m2')]}},
  })]);
  assert.deepEqual(cities.map(city => city.key).sort(), ['佛山', '广州']);
  for (const city of cities) assert.equal(city.count, 1);
});

test('没有图也没有字，只有消费和评分，不算记录', () => {
  const {cities, bare} = buildStamps([journey({
    stops: [stop('咖啡', '广州市')],
    entries: {'咖啡': {note: '   ', actualCost: 58, rating: 4}},
  })]);
  assert.equal(cities.length, 0);
  assert.equal(bare[0].key, '广州');
});

test('同一座城去两次：「广州市」和「广州」并成一枚，趟数累加', () => {
  const {cities} = buildStamps([
    journey({id: 'p1', date: '2026-08-16', stops: [stop('a', '广州市')], entries: {a: {note: '第一次'}}}),
    journey({id: 'p2', date: '2026-10-28', stops: [stop('b', '广州')], entries: {b: {media: [pic('m1')]}}}),
  ]);
  assert.equal(cities.length, 1);
  assert.equal(cities[0].count, 2);
  assert.equal(cities[0].first, '2026-08-16');
  assert.equal(cities[0].last, '2026-10-28');
  assert.equal(cities[0].trips[0].date, '2026-10-28', '最近那趟排在最前');
});

test('没走完的一趟不算；没有 run 的更不算', () => {
  const active = journey({status: 'active', stops: [stop('a', '广州市')], entries: {a: {note: '在这'}}});
  const noRun = {...journey({stops: [stop('a', '广州市')], entries: {a: {note: '在这'}}}), run: null};
  assert.deepEqual(buildStamps([active, noRun]).cities, []);
});

test('站自己没写市就退回行程的市', () => {
  const {cities} = buildStamps([journey({
    city: '南京市',
    stops: [stop('玄武区少年宫', '')],
    entries: {'玄武区少年宫': {note: '夜风冷冷'}},
  })]);
  assert.equal(cities[0].key, '南京');
});

test('跨天的行程不会被行程的市吞掉：站自己的市优先', () => {
  const {cities} = buildStamps([journey({
    city: '广州市',
    stops: [stop('粤菜馆', '广州市'), stop('祖庙', '佛山市')],
    entries: {'粤菜馆': {note: 'x'}, '祖庙': {note: 'y'}},
  })]);
  const keys = cities.map(city => city.key).sort();
  assert.deepEqual(keys, ['佛山', '广州']);
});

test('补记：点「逛完了」的那天不是行程那天，要标出来', () => {
  const {cities} = buildStamps([journey({
    stops: [stop('药房', '广州市')],
    /* 行程是 10-28，10-30 才补点（北京时间 10-31 01:51） */
    events: [arrived('药房', '2026-10-28T06:00:00.000Z'), done('药房', '2026-10-30T17:51:00.000Z')],
    entries: {'药房': {media: [pic('m1')]}},
  })]);
  const record = cities[0].trips[0].stops[0];
  assert.equal(record.late, true);
  assert.equal(record.doneDate, '2026-10-31');
  assert.equal(record.done, '01:51');
});

test('补记：同一天但比计划开始还早，也算补记', () => {
  /* 线上真事：09:00 的少年宫，逛完时刻是凌晨 04:14 —— 在被窝里整理出来的。 */
  const {cities} = buildStamps([journey({
    stops: [stop('少年宫', '南京市')],
    events: [done('少年宫', '2026-10-25T20:14:00.000Z')],
    entries: {'少年宫': {note: '夜风冷冷'}},
  })]);
  const record = cities[0].trips[0].stops[0];
  assert.equal(record.done, '04:14');
  assert.equal(record.late, true);
});

test('正常逛完：比计划开始晚，不标补记', () => {
  const {cities} = buildStamps([journey({
    stops: [stop('公园', '广州市')],
    events: [done('公园', '2026-10-28T06:30:00.000Z')],
    entries: {'公园': {note: '到'}},
  })]);
  assert.equal(cities[0].trips[0].stops[0].late, false);
  assert.equal(cities[0].trips[0].stops[0].done, '14:30');
});

test('打卡时刻按北京时间取，不按 UTC', () => {
  const {cities} = buildStamps([journey({
    stops: [stop('公园', '广州市')],
    events: [arrived('公园', '2026-10-28T06:00:00.000Z')],
    entries: {'公园': {note: '到'}},
  })]);
  assert.equal(cities[0].trips[0].stops[0].arrived, '14:00');
});

test('跳过不算逛完，留了文字或照片也不点亮城市', () => {
  const {cities} = buildStamps([journey({
    stops: [stop('展馆', '广州市')],
    events: [{type: 'skip', place: {id: '展馆'}, at: '2026-10-28T03:00:00.000Z'}],
    entries: {'展馆': {note: '改天再来'}},
  })]);
  assert.deepEqual(cities, []);
  assert.deepEqual(buildStamps([journey({
    stops:[stop('展馆','广州市')],events:[],entries:{'展馆':{media:[pic('first')]}}
  })]),{cities:[],bare:[]},'提前结束、尚未到访时，预存照片不证明去过');

});

test('封面只能用这座城自己的照片', () => {
  const good = buildStamps([journey({
    stops: [stop('a', '广州市')],
    entries: {a: {media: [pic('m1')]}},
  })], {广州: 'm1'});
  assert.equal(good.cities[0].cover, 'm1');

  const foreign = buildStamps([journey({
    stops: [stop('a', '广州市')],
    entries: {a: {media: [pic('m1')]}},
  })], {广州: 'other-city-photo'});
  assert.equal(foreign.cities[0].cover, '', '指向别处就退回插画，不留一个坏图');
});

test('封面只认照片，视频不当门面', () => {
  const {cities} = buildStamps([journey({
    stops: [stop('a', '广州市')],
    entries: {a: {media: [{id: 'v1', kind: 'video'}]}},
  })], {广州: 'v1'});
  assert.equal(cities[0].cover, '');
});

test('页尾那些只打卡的城，按最近一趟排', () => {
  const {bare} = buildStamps([
    journey({id: 'p1', date: '2026-08-16', stops: [stop('a', '苏州市')]}),
    journey({id: 'p2', date: '2026-10-27', stops: [stop('b', '潜江市')]}),
  ]);
  assert.deepEqual(bare.map(city => city.key), ['潜江', '苏州']);
});

test('站的坐标跟着带出来：印记里收进灵感时，那张卡要能排进行程', () => {
  const {cities} = buildStamps([journey({
    stops: [{date: '2026-10-28', begin: '10:00', place: place('a', '广州市', {location: [113.33, 23.13]})}],
    entries: {a: {note: '好吃'}},
  })]);
  assert.equal(cities[0].trips[0].stops[0].location, '113.33,23.13');
});

test('没有坐标的站不编一个：空着，界面那边会提示自己选点', () => {
  const {cities} = buildStamps([journey({
    stops: [stop('a', '广州市')],
    entries: {a: {note: '好吃'}},
  })]);
  assert.equal(cities[0].trips[0].stops[0].location, '');
});
