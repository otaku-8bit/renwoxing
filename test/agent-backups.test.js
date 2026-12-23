import test from 'node:test';
import assert from 'node:assert/strict';
import { backupOptions } from '../lib/agent/tools.js';

/* 助手读计划时看不见备选，就会像没这回事一样答「没有找到备选方案」。
   这个函数就是喂给它的形状：按站列出，站号和卡片上的数字一致。 */

const plan = {
  stops: [
    { date: '2026-11-17', place: { id: 'p1', name: '海南岛' } },
    { date: '2026-11-17', place: { id: 'p2', name: '阿驼岭省级森林公园' } },
  ],
  backups: {
    p2: [
      { place: { id: 'b1', name: '尖峰岭' }, at: '2026-11-17T09:00:00.000Z' },
      { place: { id: 'b2', name: '霸王岭' }, at: '2026-11-17T09:01:00.000Z' },
    ],
  },
};

test('备选按站列出来，站号就是卡片上的数字', () => {
  assert.deepEqual(backupOptions(plan), [
    { station: '第 2 站', forStop: '阿驼岭省级森林公园', date: '2026-11-17', options: ['尖峰岭', '霸王岭'] },
  ]);
});

test('没有备选时给空数组，别让模型看到 null', () => {
  assert.deepEqual(backupOptions({ stops: plan.stops }), []);
  assert.deepEqual(backupOptions({}), []);
  assert.deepEqual(backupOptions(null), []);
});

test('站点已经被移走的备选不报出来', () => {
  const stale = { stops: plan.stops, backups: { gone: [{ place: { id: 'b9', name: '幽灵地点' } }] } };
  assert.deepEqual(backupOptions(stale), []);
});

test('空的备选列表不算一条', () => {
  assert.deepEqual(backupOptions({ stops: plan.stops, backups: { p1: [] } }), []);
});
