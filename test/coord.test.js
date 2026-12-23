/* 手机 GPS（WGS84）和库里的高德坐标（GCJ-02）之间那道换算。
   钉三件事：只在国内转、转得准、该转的地方真的接上了。
   最后一条最要紧 —— 之前「到达提醒」就是漏了这一步，两边坐标直接相减，
   站在取景地正上方也差 480 米，那个 toast 永远不响。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {wgsToGcj,gcjToWgs,needsShift} from '../public/coord.js';
import {distanceKm} from '../lib/pick-model.js';

const meters=(a,b)=>distanceKm(a,b)*1000;

/* 库里真实存在的几条，坐标都取自高德 POI（GCJ-02）。 */
const PLACES=[
  ['重庆 皇冠大扶梯',[106.54921,29.552279]],
  ['北京 恭王府',[116.3833,39.9353]],
  ['上海 武康大楼',[121.4373,31.2045]],
  ['杭州 断桥',[120.1489,30.2596]],
];

test('国内转一次是四百到六百米，不是几十米：这个量级大过 50 米阈值',()=>{
  for(const [name,gcj] of PLACES){
    const gps=gcjToWgs(gcj);
    const shift=meters(gps,gcj);
    assert.ok(shift>400&&shift<700,`${name} 的偏移应在 400–700 米，实际 ${Math.round(shift)}`);
  }
});

test('转过去再转回来，误差小于一米：正反变换是同一套',()=>{
  for(const [name,gcj] of PLACES){
    const back=wgsToGcj(gcjToWgs(gcj));
    assert.ok(meters(back,gcj)<1,`${name} 往返后偏了 ${meters(back,gcj).toFixed(2)} 米`);
  }
});

test('站在取景地正上方：不转差 480 米判「没到」，转了才判得出「到了」',()=>{
  for(const [name,gcj] of PLACES){
    const gps=gcjToWgs(gcj);
    assert.ok(meters(gps,gcj)>50,`${name}：不转这一步，50 米内永远判不出来`);
    assert.ok(meters(wgsToGcj(gps),gcj)<1,`${name}：转了就该落在原地`);
  }
});

test('港澳台不加密：拿过去原样返回，不能被国内那个大矩形圈进去',()=>{
  /* 挑真有人去的地方：港岛、九龙、元朗、上水，澳门半岛，台北。 */
  const points=[[114.158,22.282],[114.172,22.297],[114.032,22.444],[114.128,22.501],[113.545,22.192],[121.520,25.040]];
  for(const p of points){
    assert.equal(needsShift(p[0],p[1]),false,`${p} 不该转`);
    assert.deepEqual(wgsToGcj(p),p,`${p} 转完应该一动不动`);
    assert.deepEqual(gcjToWgs(p),p);
  }
  /* 隔着一条深圳河的两岸，一边转一边不转 —— 边界不能糊。 */
  assert.equal(needsShift(114.118,22.545),true,'罗湖要转');
  assert.equal(needsShift(114.055,22.540),true,'福田要转');
  assert.equal(needsShift(113.551,22.216),true,'珠海拱北要转');
});

test('坐标缺失或不是数字时回 null，别把 NaN 当成位置算距离',()=>{
  for(const bad of [null,undefined,[],[NaN,22],['abc',22],[Infinity,22],{}])assert.equal(wgsToGcj(bad),null);
  for(const bad of [null,[NaN,22]])assert.equal(gcjToWgs(bad),null);
});

test('到达提醒和「当前位置」两条路都用上了这次换算',()=>{
  const mode=fs.readFileSync(new URL('../public/journey-mode.js',import.meta.url),'utf8');
  assert.match(mode,/import\s*\{\s*wgsToGcj\s*\}\s*from\s*'\.\/coord\.js'/,'旅途页要引入换算');
  assert.match(mode,/const here=wgsToGcj\(\[lng,lat\]\)/,'onFix 拿到的 GPS 要先转成高德坐标再比距离');

  const device=fs.readFileSync(new URL('../public/device-location.js',import.meta.url),'utf8');
  assert.match(device,/import\s*\{\s*wgsToGcj\s*\}\s*from\s*'\.\/coord\.js'/,'降级定位那条路也要引入');
  assert.match(device,/const location=wgsToGcj\(raw\)/,'浏览器原生定位拿到的是 WGS84，resolve 前要转');

  const files=fs.readFileSync(new URL('../lib/static-files.js',import.meta.url),'utf8');
  assert.match(files,/'\/coord\.js':\s*'coord\.js'/,'没登记就是 404，前端 import 直接挂');
});
