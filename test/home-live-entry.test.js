import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* 首页那一行「在路上」点下去只有两种去处：
   今天有票 → 进那一趟；今天没有 → 行程页停在「待出发」，顶上写着「今日暂无计划」。
   以前是「没有就送去行程页的『全部』」—— 一落地是十几张旧票，用户看不出
   今天到底有没有安排，还得自己在筛选条上再点一下。这条测试守住新的落点。 */
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const js = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('首页「在路上」：今日没有安排时，落点是「待出发」不是「全部」', () => {
  // 页面里要真有这句话，且在筛选条之前 —— 它说的是「今天」，不是某一栏
  const note = html.indexOf('id="trips-today"');
  const bar = html.indexOf('class="trips-bar"');
  assert.ok(note > 0, '行程页顶上要有「今日暂无计划」这一句');
  assert.ok(bar > 0 && note < bar, '这句在筛选条之前，读者先看今天，再看往后');
  assert.ok(html.slice(note, bar).includes('今日暂无计划'), '写的就是这四个字，别换说法');

  // 点了以后：设成「待出发」并把这句话打开
  assert.match(js, /tripsFilter='future';\s*\n\s*tripsToday=true;/, '没有今天就落在待出发');
  assert.ok(js.includes("showView('trips')"), '落点是行程页');
  assert.ok(js.includes("$('trips-today')"), '渲染时要认这个节点');
});

test('首页「在路上」：今天有票就进那一趟，判定只有一处', () => {
  // 首页那一行怎么认、点下去怎么认，必须同一套 —— 分开写就会出现
  // 「看着有票，点进去却是行程页」
  assert.ok(js.includes('function liveEntryOf'), '要有统一的判定');
  const calls = js.split('liveEntryOf(').length - 1;
  assert.ok(calls >= 3, '定义一处、首页刷新一处、点击时一处');
  assert.ok(js.includes(".entry?.id||''"), '点击时用同一份判定补问一次');

  // 今天有票时走的是「进旅途」，不是行程页
  assert.ok(js.includes('if(id)return enterJourney(id,{from:\'home\',button})'), '有票直接进那一趟');
});

test('今日提示是一句话，不是常设：一动筛选就收掉', () => {
  assert.ok(js.includes('tripsToday=false'), '离开这条路径时要收');
  assert.match(js, /todayNote\.hidden=!\(tripsToday&&!showDeletedPlans\)/, '「已删除」抽屉里不谈今天');
});
