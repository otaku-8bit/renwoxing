import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* 编排台里那一站左边的把手，原来只会上下调序。多天行程里想把它换到另一天，
   得先「移回待安排」再在那天重新加一遍 —— 中间要打开编辑面板两次。
   现在把把手拖到上面那排日期上就落在那一天（末尾），走的还是 assign 那个动作。 */
const wb = fs.readFileSync(new URL('../public/workbench.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');

test('拖动经过日期标签时认得出来', () => {
  assert.match(wb, /elementFromPoint\(e\.clientX,e\.clientY\)[^\n]*\n[^\n]*closest\?\.\('\.wb-day-tab'\)\?\.querySelector\('\[data-day\]'\)/, '要用指针坐标找日期标签：拖动期间事件一直在把手上，e.target 永远是把手');
  assert.match(wb, /drag\.day=tab&&tab\.dataset\.day!==selected/, '拖到当前这一天不算换天（那只是路过，想排到第一位）');
});

test('松手落在别的日期上：换天走 assign，不再走 reorder', () => {
  assert.match(wb, /if\(into\)\{[^}]*save\('assign',\{id,date:into\}\)/, '换天要调 assign（后端自己把这一站从那一天挪走，不会再插一份）');
  const up = wb.slice(wb.indexOf("content.addEventListener('pointerup'"), wb.indexOf("content.addEventListener('pointercancel'"));
  assert.ok(up.indexOf('if(into)') < up.indexOf("save('reorder'"), '换天那条要先返回，别掉进当天的排序里');
});

test('停在日期行上时不挑当天的插入位置', () => {
  const move = wb.slice(wb.indexOf("content.addEventListener('pointermove'"), wb.indexOf("/* 卡片上的状态下拉"));
  assert.match(move, /if\(tab\)\{content\.querySelectorAll\('\.is-drop-target'\)/, '两个落点同时亮着，人分不清松手会落在哪儿');
});

test('拖动时别的那几天显形，三条出口都要收干净', () => {
  assert.match(css, /\.wb-sheet\.is-sorting \.wb-tabs button:not\(\[aria-selected="true"\]\)\{outline:1px dashed/, '不显形，人不知道还能往这儿扔');
  assert.match(css, /\.wb-tabs button\.is-drop-day\{[^}]*outline:2px solid/, '指针停住的那一天要坐实');
  const adds = wb.match(/sheet\.classList\.add\('is-sorting'\)/g) || [];
  const removes = wb.match(/sheet\.classList\.remove\('is-sorting'\)/g) || [];
  assert.equal(adds.length, 1, '只该在拿起把手时加一次');
  assert.equal(removes.length, 2, '松手和取消都要移除，否则虚线框一直挂在日期上');
});

test('出行中不给拖：排程已经锁定', () => {
  assert.match(wb, /const handle=e\.target\.closest\('\[data-sort\]'\);if\(!handle\|\|busy\|\|getRun\(\)\)return/, '行程走起来之后拖拽也要一起停');
});
