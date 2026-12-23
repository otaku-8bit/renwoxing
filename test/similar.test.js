import test from 'node:test';
import assert from 'node:assert/strict';
import {familyOf, similarTypes, isSimilar, familyLabel, looksLikeSameSpot} from '../lib/similar.js';

/* 「换一处」给的是不是同一类地方。判据用的是高德自己的六位类别码 ——
   只看排程类目的话，一家青旅（被推成 activity）会配上教堂、公园、健身房。 */

test('六位类别码取前四位当家族', () => {
  assert.equal(familyOf({typecode: '100103'}), '1001');
  assert.equal(familyOf({typecode: '050500'}), '0505');
  assert.equal(familyOf({typecode: ''}), '');
  assert.equal(familyOf(null), '');
});

test('住宿不会退回到「活动」那一大类里找', () => {
  assert.equal(similarTypes({typecode: '100103', category: 'activity'}), '100100');
  assert.equal(similarTypes({typecode: '050500', category: 'coffee'}), '050500');
});

test('没有类别码时按排程类目挑一个细分类，不碰「什么都算」的大类', () => {
  assert.equal(similarTypes({category: 'coffee'}), '050500');
  assert.equal(similarTypes({category: 'walk'}), '110100');
  assert.equal(similarTypes({category: 'unknown'}), '');
  assert.equal(similarTypes({}), '');
});

test('同类：族内算，跨族不算', () => {
  const hostel = {typecode: '100103', category: 'activity'};
  assert.equal(isSimilar(hostel, {typecode: '100100', category: 'activity'}), true);
  assert.equal(isSimilar(hostel, {typecode: '110200', category: 'activity'}), false); // 教堂
  assert.equal(isSimilar(hostel, {typecode: '080100', category: 'activity'}), false); // 健身房
  assert.equal(isSimilar(hostel, {typecode: '110101', category: 'activity'}), false); // 公园
});

test('一边没码时退回粗类目，两边都没类目就不收', () => {
  assert.equal(isSimilar({category: 'coffee'}, {category: 'coffee'}), true);
  assert.equal(isSimilar({category: 'coffee'}, {category: 'walk'}), false);
  assert.equal(isSimilar({}, {}), false);
});

test('人话标签：住宿 / 咖啡馆', () => {
  assert.equal(familyLabel({typecode: '100103'}), '住宿');
  assert.equal(familyLabel({typecode: '050500'}), '咖啡馆');
  assert.equal(familyLabel({typecode: '999999'}), '');
});

/* 同一处的分区不算备选：广州塔 → 广州塔C区 / 广州塔-摩天轮，换过去还是广州塔。 */
test('原名加后缀的子点位算同一处', () => {
  const tower = {name: '广州塔', typecode: '110202'};
  assert.equal(looksLikeSameSpot(tower, {name: '广州塔C区', distanceKm: 0.01}), true);
  assert.equal(looksLikeSameSpot(tower, {name: '广州塔-摩天轮', distanceKm: 0.01}), true);
  assert.equal(looksLikeSameSpot(tower, {name: '二沙岛艺术公园', distanceKm: 1.2}), false);
});

test('连锁的另一家店不算同一处（先去掉括号里的门店名）', () => {
  const shop = {name: '星巴克(静安嘉里店)', typecode: '050500'};
  assert.equal(looksLikeSameSpot(shop, {name: '星巴克(南京西路店)', distanceKm: 0.9}), false);
  /* 同一个商场里紧挨着的两家，脚下就是同一个点，不收 */
  assert.equal(looksLikeSameSpot(shop, {name: '星巴克(静安嘉里二店)', distanceKm: 0.05}), true);
});
