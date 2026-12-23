import test from 'node:test';
import assert from 'node:assert/strict';
import { themeFit, themeGated } from '../lib/theme-fit.js';

/* 词是召回用的，不是分类。这一组用的名字全是杭州那几页真实回包里抄的。 */

test('古镇：公园、湖区、溶洞不算古镇', () => {
  for (const name of ['龙门古镇', '塘栖古镇', '深澳古镇', '新登古城', '河桥古镇', '荻浦村落景区']) {
    assert.equal(themeFit('古镇', { name, typeLabel: '风景名胜' }), true, name);
  }
  /* 「文渊狮城旅游度假区」听着像古城，可它是度假区 —— 不是给人逛半天的那种古镇。
     「夏洲古村遗址」是荒了的村子、「观光巴士水下古城遗址」是车上的讲解点：
     标题写出来就是一块碑，不算能逛的镇子（11-16 用户指出这一张不该出牌）。 */
  for (const name of ['千岛湖风景区中心湖区', '瑶琳仙境', '八卦田遗址公园', '良渚古城遗址公园', '大慈岩', '芦茨湾', '文渊狮城旅游度假区', '夏洲古村遗址', '观光巴士水下古城遗址', '严州古城墙遗址']) {
    assert.equal(themeFit('古镇', { name, typeLabel: '风景名胜' }), false, name);
  }
  /* 拎走的只是「古镇」这一批：良渚是名胜古迹，那边不设闸，一张不少。 */
  assert.equal(themeFit('名胜古迹', { name: '良渚古城遗址公园', typeLabel: '风景名胜' }), true);
});

test('博物馆：公园和寺不算博物馆', () => {
  assert.equal(themeFit('博物馆', { name: '中国刀剪剑博物馆' }), true);
  assert.equal(themeFit('博物馆', { name: '浙东运河萧山展示馆' }), true);
  assert.equal(themeFit('博物馆', { name: '江墅铁路遗址公园' }), false);
  assert.equal(themeFit('博物馆', { name: '江寺' }), false);
});

test('美术馆：画廊、画室、艺术空间不算美术馆', () => {
  assert.equal(themeFit('美术馆', { name: '浙江美术馆' }), true);
  assert.equal(themeFit('美术馆', { name: '杭州工艺美术博物馆' }), true);
  assert.equal(themeFit('美术馆', { name: '半径画廊' }), false);
  assert.equal(themeFit('美术馆', { name: '郎朗艺术世界' }), false);
  /* 类型那一行也算数：名字看不出，typeLabel 里写着美术馆。 */
  assert.equal(themeFit('美术馆', { name: 'YS空间', typeLabel: '科教文化服务 · 美术馆' }), true);
});

test('名胜古迹、5A、吃的不设闸', () => {
  for (const theme of ['名胜古迹', '5A景区', '本地菜', '本地小吃']) {
    assert.equal(themeGated(theme), false, theme);
    assert.equal(themeFit(theme, { name: '随便一处' }), true);
  }
});
