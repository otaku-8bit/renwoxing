import test from 'node:test';
import assert from 'node:assert/strict';
import {curlMesh,gust,dragFold} from '../public/print-wind.js';

test('微风从静止到回落，主风过后只有较弱的余风',()=>{
  assert.equal(gust(0),0);
  assert.equal(gust(.31),1);
  assert.ok(gust(.74)>0&&gust(.74)<.3);
  for(let i=0;i<=120;i++)assert.ok(gust(i/100)>=0&&gust(i/100)<=1);
  assert.equal(gust(1),0);
});
test('三种风力保留上沿，卷角高度递增，卷曲截面保持弧长',()=>{
  for(const [w,h] of [[116,110],[161,215],[236,215]]){
    let last=0;
    const flat=curlMesh(w,h,0);
    for(const k of [0,1,2]){
      const data=curlMesh(w,h,1,k);
      assert.deepEqual(data.slice(0,8),flat.slice(0,8));
      const end=data.length-4;
      assert.ok(data[end+2]>last);
      last=data[end+2];
      const span=Math.hypot(data[28]-data[24],data[29]-data[25])*.62*Math.sqrt(1-.62**2);
      for(let i=24;i<data.length;i+=8){
        const a=data[i+3],radius=span/data[end+3];
        assert.ok(Math.abs(data[i+2]-radius*(1-Math.cos(a)))<.001);
        assert.ok(Math.abs(Math.hypot(data[i+4]-data[i],data[i+5]-data[i+1])*.62*Math.sqrt(1-.62**2)+radius*a-span)<.002);
      }
    }
  }
});
test('改变来风方向时几何镜像，照片上沿不动',()=>{
 const right=curlMesh(163,213,.9),left=curlMesh(163,213,.9,1,true);
 for(let i=0;i<right.length;i+=4){
   assert.ok(Math.abs(right[i]+left[i]-163)<.001);
   for(let j=1;j<=3;j++)assert.equal(left[i+j],right[i+j]);
   if(right[i+1]===0)assert.equal(right[i+2],0);
 }
});

test('手动翻折左右两角互为镜像，拉回起点摊平',()=>{
  const fold=(left,top)=>dragFold(160,215,left,top,left?55:-55,top?42:-42);
  assert.equal(dragFold(160,215,false,false,0,0),null);
  for(const top of [true,false]){
    const right=fold(false,top),left=fold(true,top);
    assert.ok(right.tip>right.edge);
    for(const part of ['front','back','outline']){
      right[part].forEach(([x,y],i)=>{
        assert.ok(Math.abs(x+left[part][i][0]-160)<1e-6);
        assert.equal(y,left[part][i][1]);
      });
    }
  }
  assert.ok(fold(true,true).span<fold(true,false).span);
});
test('改变拖动方向改变折线，远拖不越出纸面或掀开胶带',()=>{
  for(const [w,h] of [[116,110],[161,215],[236,215]]){
    const fold=(dx,dy,top=false)=>dragFold(w,h,true,top,dx,dy);
    assert.ok(fold(75,-13).direction>fold(13,-75).direction);
    assert.ok(fold(84,-84).span>fold(23,-23).span);
    for(const top of [true,false])for(const dx of [-1400,-40,1,55,1200])for(const dy of [-1000,-42,3,87,500]){
      const shape=fold(dx,dy,top);
      if(top)assert.ok(shape.outline.at(-1)[0]<w*.31);
      for(const [x,y] of [...shape.outline,...shape.back]){
        assert.ok(x>=-1e-6&&x<=w+1e-6&&y>=-1e-6&&y<=h+1e-6);
      }
    }
  }
});
