import test from 'node:test';
import assert from 'node:assert/strict';
import { httpsPhoto, poiPhotoUrls, isAmapPhoto, photoContentType } from '../lib/photo-url.js';
import { validateCard } from '../lib/inspiration.js';
import { safePhoto } from '../lib/pick-model.js';

/* 2026-11-02：线上四张灵感卡里两张没图，查下来不是高德没有图，
   是高德的第二个图床 store.is.autonavi.com 只返回 http，
   而我们在四处都写了「只收 https」，于是整批图被丢掉 —— 12 处抽样里 7 处中招。
   这几条盯着那个坑，别把过滤写回去。 */

test('http 的图升级成 https，不丢', () => {
  assert.equal(httpsPhoto('http://store.is.autonavi.com/showpic/abc'), 'https://store.is.autonavi.com/showpic/abc');
  assert.equal(httpsPhoto('HTTP://store.is.autonavi.com/showpic/abc'), 'https://store.is.autonavi.com/showpic/abc');
});

test('本来就是 https 的原样返回', () => {
  const url = 'https://aos-comment.amap.com/B0FFFDRZ63/comment/a.jpg';
  assert.equal(httpsPhoto(url), url);
});

test('空值与非 http(s) 一律当没有', () => {
  for (const value of ['', '   ', null, undefined, 42, {}, 'ftp://x/y.jpg', 'data:image/png;base64,AAAA', 'store.is.autonavi.com/showpic/x']) {
    assert.equal(httpsPhoto(value), '', `应丢弃：${String(value)}`);
  }
});

test('两边空格不影响判断', () => {
  assert.equal(httpsPhoto('  http://store.is.autonavi.com/showpic/a.jpg  '), 'https://store.is.autonavi.com/showpic/a.jpg');
});

test('存卡时不把 http 的图判死', () => {
  const card = validateCard({ name: '花港观鱼', photo: 'http://store.is.autonavi.com/showpic/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' });
  assert.equal(card.photo, 'https://store.is.autonavi.com/showpic/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
});

test('给模型看图那条路也认 http 的图', () => {
  assert.equal(safePhoto('http://store.is.autonavi.com/showpic/a.jpg'), 'https://store.is.autonavi.com/showpic/a.jpg');
  assert.equal(safePhoto(''), null);
  assert.equal(safePhoto('ftp://x/y.jpg'), null);
});

test('同一地点先旧封面再备用图，去重、过滤失效地址并限制为四张',()=>{
 const base='https://store.is.autonavi.com/';
 const urls=poiPhotoUrls({photo:base+'a',photoUrls:[base+'a','http://store.is.autonavi.com/b','https://user:pass@example.test/sample','javascript:bad','https://','https://x/'+ 'a'.repeat(512)],photos:[{url:base+'c'},{url:base+'d'},{url:base+'e'}]});
 assert.deepEqual(urls,['a','b','c','d'].map(key=>base+key));
});

test('地点实景承接高德 CDN 的多图结果，前端与图片读取共用来源规则',()=>{
 const first='https://aos-cdn-image.amap.com/poi/first.jpg',next='https://aos-comment.amap.com/images/second.jpg';
 const c=validateCard({name:'永庆坊',placeId:'B0IUPDSJHU',photos:[{url:first},{url:next},{url:first}]});
 assert.deepEqual(c.photoUrls,[first,next]);
 assert.ok(c.photoUrls.every(isAmapPhoto));
 for(const bad of ['https://aos-cdn-image.amap.com.invalid/x','https://aos-cdn-image.amap.com:8888/x','https://foo@aos-cdn-image.amap.com/x','data:image/png,abc'])assert.equal(isAmapPhoto(bad),false);
});

test('分享回顾按图片内容识别通用二进制响应，拒绝错误页',()=>{
 assert.equal(photoContentType(new Uint8Array([255,216,255,224,0,16,74,70,73,70,0,1,1,0])),'image/jpeg');
 assert.equal(photoContentType(new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])),'image/png');
 assert.equal(photoContentType(Buffer.from('RIFF____WEBP')),'image/webp');
 for(const b of [null,new Uint8Array([255,216,255]),Buffer.from('<html>bad</html>'),Buffer.from('<svg onload="">')])assert.equal(photoContentType(b),'');
});
