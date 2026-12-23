import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* 行程页有两个装票的容器：「正在路上」那块和下面的列表 —— 它们是兄弟节点，
   不是父子。所以事件委托必须各挂一次；只挂列表时，正在走的那趟点了完全没反应，
   而且不报错、不弹提示，看起来像数据坏了。这条测试就守住这一点。 */
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const js = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('行程页：装票的容器都挂了点击委托，「正在路上」不是列表的子节点', () => {
  assert.ok(html.includes('id="trips-now"'), '页面里要有「正在路上」这块');
  assert.ok(html.includes('id="trips-list"'), '页面里要有票的列表');
  const now = html.indexOf('id="trips-now"');
  const list = html.indexOf('id="trips-list"');
  assert.ok(now > 0 && list > 0 && now < list, '两块是并列的，正在路上在前面');
  // 不是嵌套：正在路上那块在列表之前就闭合了
  const between = html.slice(now, list);
  assert.ok(between.includes('</section>'), '正在路上那块在列表开始前已闭合，说明不在列表里');
  assert.ok(js.includes("bindPlanBook('trips-now'"), '「正在路上」这块也要挂 bindPlanBook');
  assert.ok(js.includes("bindPlanBook('trips-list'"), '列表照旧要挂');
});

test('行程页：票根带着状态，正在走的那趟点开进「旅途」', () => {
  // 没有状态属性就分不出「正在走」和「走完了」，点开一律进编排台
  assert.ok(js.includes('data-plan-status="'), '票根要带 data-plan-status');
  assert.ok(js.includes("rec.dataset.planStatus==='active'"), '要按状态分流');
  assert.ok(js.includes('enterJourney('), '要有一处统一的「进旅途」入口');
  // 进去的地方决定退出来回哪儿：首页来的回首页，行程页来的回行程页
  assert.ok(js.includes('journeyFromView'), '要记住是从哪儿进的旅途');
  assert.ok(js.includes("showView('trips')"), '从行程页进去的，退出要回行程页');
});
