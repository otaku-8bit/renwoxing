import test from 'node:test';
import assert from 'node:assert/strict';
import { artOf } from '../lib/provider.js';

/* 卡面左上角那个小标签（展览 / 古建 / 水边 / 公园…）。
   它不是高德直接给的一个字段，是我们从高德的 type 串里判出来的；
   原来只按名字猜，实测杭州那一批六个里五个不对。 */

const card = (name, typeLabel = '') => ({ name, typeLabel });

test('高德写了「博物馆」就按博物馆算，哪怕名字里没有这三个字', () => {
  assert.equal(artOf(card('良渚博物院', '科教文化服务 · 博物馆 · 博物馆')), 'museum');
  assert.equal(artOf(card('杭州国家版本馆', '科教文化服务 · 博物馆 · 博物馆')), 'museum');
  assert.equal(artOf(card('杭州国画院', '科教文化服务 · 美术馆 · 美术馆')), 'museum');
});

test('名字里有「湾」不等于水边 —— 艺术馆先按展览算', () => {
  /* 这条是被实测撞出来的：钱塘湾艺术馆的 type 是「展览馆」，
     只按名字判会被「湾」拉去水边，卡面配成一条河。 */
  assert.equal(artOf(card('钱塘湾艺术馆', '科教文化服务 · 展览馆 · 展览馆')), 'museum');
});

test('高德没有分类时才退回名字', () => {
  assert.equal(artOf(card('某某美术馆')), 'museum');
  assert.equal(artOf(card('拱宸桥')), 'water');
  assert.equal(artOf(card('灵隐寺')), 'temple');
  assert.equal(artOf(card('西溪国家湿地公园')), 'park');
});

test('两样都判不出来的落到「地方」，不硬塞一个', () => {
  assert.equal(artOf(card('有美大厦', '商务住宅 · 楼宇 · 商务写字楼')), 'other');
  assert.equal(artOf({}), 'other');
  assert.equal(artOf(null), 'other');
});

test('高德说是寺庙就是寺庙，名字里的「宫」不该抢', () => {
  assert.equal(artOf(card('南宋德寿宫遗址博物馆', '科教文化服务 · 博物馆 · 博物馆')), 'museum');
  assert.equal(artOf(card('抱朴道院', '风景名胜 · 寺庙道观 · 道观')), 'temple');
});

test('名字里带水字的场馆先按展览算', () => {
  /* 湘湖艺术中心、钱塘湾艺术馆：两个都是「湖 / 湾」在前面，
     不把场馆词排到水边前面，它们永远会被判成一条河。 */
  assert.equal(artOf(card('湘湖艺术中心')), 'museum');
  assert.equal(artOf(card('中国美术学院象山校区艺术中心')), 'museum');
});
