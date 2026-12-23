/* 打卡留文里的照片：点一下应该原地放大，不能另开标签页。
   这不是吹毛求疵 —— 新窗口会把「这是第几张、后面还有几张」全丢掉，
   手机上还得在两个窗口之间来回切，看完还得记着关掉那个标签。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');

test('打卡留文：照片格子里是按钮，不是新窗口链接', () => {
  const cell = app.slice(app.indexOf('const memoCell='), app.indexOf('const memoSortHint'));
  assert.match(cell, /data-memo-view=/);
  assert.doesNotMatch(cell, /target="_blank"/, '点图另开窗口会把上下文丢掉');
  assert.doesNotMatch(cell, /href="\/api\/media/, '不该有直接指向原图的链接');
});

test('打卡留文：灯箱能开、能翻、能关', () => {
  assert.match(app, /memoViewer\.showModal\(\)/, '要真的当一层模态盖上来');
  assert.match(app, /function stepMemoView/, '多张时要能左右翻');
  assert.match(app, /mv-stage.*\)memoViewer\.close\(\)|\.mv-stage'\)\)memoViewer\.close\(\)/, '点图或背景要能关掉');
  assert.match(css, /\.memo-viewer\{position:fixed/, '整屏一层，否则图放不大');
});

test('照片切换只在当前图加载后按方向进入，快速切换和关闭可打断', () => {
  const events={},animations=[],counter={}, img={animate(frames){const a={frames,cancelled:false,cancel(){this.cancelled=true;}};animations.push(a);return a;}};
  const viewer={open:true,querySelector:s=>s==='img'?img:counter,classList:{toggle(){}},addEventListener:(name,fn)=>{events[name]=fn;}};
  const scope={querySelectorAll:()=>['a','b','c'].map(id=>({dataset:{memoView:id}})),querySelector:()=>({getAttribute:()=>''})};
  const ctx=vm.createContext({memoViewer:viewer,window:{matchMedia:()=>({matches:false})},CSS:{escape:x=>x},document:{querySelector:()=>scope},stopDialog:scope,encodeURIComponent,setTimeout,clearTimeout});
  const start=app.indexOf('let memoViewIds=[]'),end=app.indexOf('/* 委托挂在 document 上',start);
  vm.runInContext(app.slice(start,end)+';this.openView=openMemoView;this.step=stepMemoView;',ctx);
  ctx.openView('a',scope);img.onload();assert.equal(animations.length,0);
  ctx.step(1);const oldLoad=img.onload;assert.equal(img.src,'/api/media/b');assert.equal(counter.textContent,'2 / 3');
  ctx.step(1);oldLoad();assert.equal(animations.length,0);img.onload();
  assert.equal(animations.length,1);assert.match(animations[0].frames[0].transform,/12px/);
  ctx.step(-1);assert.equal(animations[0].cancelled,true);img.onload();assert.match(animations[1].frames[0].transform,/-12px/);
  events.close();assert.equal(animations[1].cancelled,true);
});

test('减少动态时照片仍立即切换，不播放位移动画', () => {
  let animationCount=0;const count={},img={animate(){animationCount++;}};
  const viewer={open:true,querySelector:s=>s==='img'?img:count,classList:{toggle(){}},addEventListener(){}};
  const scope={querySelectorAll:()=>['a','b'].map(id=>({dataset:{memoView:id}})),querySelector:()=>null};
  const ctx=vm.createContext({memoViewer:viewer,window:{matchMedia:()=>({matches:true})},CSS:{escape:x=>x},document:{querySelector:()=>scope},stopDialog:scope,encodeURIComponent,setTimeout,clearTimeout});
  const start=app.indexOf('let memoViewIds=[]'),end=app.indexOf('/* 委托挂在 document 上',start);
  vm.runInContext(app.slice(start,end)+';this.openView=openMemoView;this.step=stepMemoView;',ctx);
  ctx.openView('a',scope);ctx.step(1);img.onload();assert.equal(img.src,'/api/media/b');assert.equal(count.textContent,'2 / 2');assert.equal(animationCount,0);
});

test('滑动照片不会把松手触发的点击误判为关闭，取消手势不翻页',()=>{
  const events={}, img={},count={};let closed=0;
  const viewer={open:true,querySelector:s=>s==='img'?img:count,classList:{toggle(){}},addEventListener:(n,fn)=>{events[n]=fn;},close(){closed++;}};
  const scope={querySelectorAll:()=>['a','b'].map(id=>({dataset:{memoView:id}})),querySelector:()=>null};
  const ctx=vm.createContext({memoViewer:viewer,window:{matchMedia:()=>({matches:true})},CSS:{escape:x=>x},document:{querySelector:()=>scope,addEventListener(){}},stopDialog:scope,encodeURIComponent,setTimeout,clearTimeout});
  const start=app.indexOf('let memoViewIds=[]'),end=app.indexOf('/* 拍摄：自己起摄像头',start);
  vm.runInContext(app.slice(start,end)+';this.openView=openMemoView;',ctx);ctx.openView('a',scope);
  const stage={closest:s=>s==='.mv-stage'?stage:null};
  events.pointerdown({target:stage,pointerId:1,clientX:100,clientY:10});events.pointerup({pointerId:1,clientX:30,clientY:10});
  assert.equal(count.textContent,'2 / 2');events.click({target:stage});assert.equal(closed,0);
  events.pointerdown({target:stage,pointerId:2,clientX:100,clientY:10});events.pointercancel({pointerId:2});events.pointerup({pointerId:2,clientX:30,clientY:10});assert.equal(count.textContent,'2 / 2');
  events.click({target:stage});assert.equal(closed,1);events.close();
});

test('播放过程中启用减少动态会取消动画，关闭重开时旧加载不生效',()=>{
  const events={},preference={matches:false,addEventListener(n,fn){this.change=fn;}},animations=[],img={animate(){const a={cancelled:false,cancel(){this.cancelled=true;}};animations.push(a);return a;}},count={};
  const viewer={open:true,querySelector:s=>s==='img'?img:count,classList:{toggle(){}},addEventListener:(n,fn)=>{events[n]=fn;},showModal(){this.open=true;}};
  const scope={querySelectorAll:()=>['a','b'].map(id=>({dataset:{memoView:id}})),querySelector:()=>null};
  const ctx=vm.createContext({memoViewer:viewer,window:{matchMedia:()=>preference},CSS:{escape:x=>x},document:{querySelector:()=>scope},stopDialog:scope,encodeURIComponent,setTimeout,clearTimeout});
  const start=app.indexOf('let memoViewIds=[]'),end=app.indexOf('/* 委托挂在 document 上',start);
  vm.runInContext(app.slice(start,end)+';this.openView=openMemoView;this.step=stepMemoView;',ctx);ctx.openView('a',scope);ctx.step(1);const staleLoad=img.onload;img.onload();
  preference.matches=true;preference.change({matches:true});assert.equal(animations[0].cancelled,true);
  viewer.open=false;events.close();ctx.openView('a',scope);staleLoad();assert.equal(animations.length,1);ctx.step(1);img.onload();assert.equal(animations.length,1);
});

test('缓存立即完成也可按方向过渡，加载失败不影响下一次选择',()=>{
  const events={},animations=[],count={};let mode='cached';
  const img={set src(value){this.url=value;if(mode==='cached')this.onload?.();},get src(){return this.url;},animate(frames){animations.push(frames);return {cancel(){}};}};
  const viewer={open:true,querySelector:s=>s==='img'?img:count,classList:{toggle(){}},addEventListener:(n,fn)=>{events[n]=fn;}};
  const scope={querySelectorAll:()=>['a','b','c'].map(id=>({dataset:{memoView:id}})),querySelector:()=>null};
  const ctx=vm.createContext({memoViewer:viewer,window:{matchMedia:()=>({matches:false})},CSS:{escape:x=>x},document:{querySelector:()=>scope},stopDialog:scope,encodeURIComponent,setTimeout,clearTimeout});
  const start=app.indexOf('let memoViewIds=[]'),end=app.indexOf('/* 委托挂在 document 上',start);
  vm.runInContext(app.slice(start,end)+';this.openView=openMemoView;this.step=stepMemoView;',ctx);ctx.openView('a',scope);ctx.step(1);assert.equal(animations.length,1);
  mode='error';ctx.step(1);assert.equal(img.src,'/api/media/c');assert.equal(count.textContent,'3 / 3');assert.equal(animations.length,1);
  mode='cached';ctx.step(-1);assert.equal(img.src,'/api/media/b');assert.equal(count.textContent,'2 / 3');assert.equal(animations.length,2);
});

test('加载失败可重试，切换照片后迟到的错误不能覆盖当前状态',()=>{
 const events={},error={hidden:true},count={},img={removeAttribute(name){if(name==='src')this.src='';}};
 const viewer={open:true,querySelector:s=>s==='img'?img:s==='[data-mv-error]'?error:count,classList:{toggle(){}},addEventListener:(n,fn)=>{events[n]=fn;}};
 const scope={querySelectorAll:()=>['a','b'].map(id=>({dataset:{memoView:id}})),querySelector:()=>null};
 const ctx=vm.createContext({memoViewer:viewer,window:{matchMedia:()=>({matches:true})},CSS:{escape:x=>x},document:{querySelector:()=>scope,addEventListener(){}},stopDialog:scope,encodeURIComponent,setTimeout,clearTimeout});
 const start=app.indexOf('let memoViewIds=[]'),end=app.indexOf('/* 拍摄：自己起摄像头',start);
 vm.runInContext(app.slice(start,end)+';this.openView=openMemoView;this.step=stepMemoView;',ctx);
 ctx.openView('a',scope);const staleError=img.onerror;img.onerror();assert.equal(error.hidden,false);assert.equal(img.hidden,true);
 let stopped=false;events.click({target:{closest:s=>s==='[data-mv-retry]'?{}:null},stopPropagation(){stopped=true;}});
 assert.equal(stopped,true);assert.equal(error.hidden,true);assert.equal(img.src,'/api/media/a');img.onload();assert.equal(img.hidden,false);
 ctx.step(1);staleError();assert.equal(error.hidden,true);assert.equal(img.hidden,false);assert.equal(count.textContent,'2 / 2');
 img.onerror();assert.equal(error.hidden,false);ctx.step(-1);assert.equal(error.hidden,true);assert.equal(img.hidden,false);
});

test('灯箱关闭重开后不会沿用旧手势，第二根手指不能覆盖第一根',()=>{
 const events={},img={},count={};
 const viewer={open:true,querySelector:s=>s==='img'?img:count,classList:{toggle(){}},addEventListener:(n,fn)=>{events[n]=fn;},showModal(){this.open=true;}};
 const scope={querySelectorAll:()=>['a','b'].map(id=>({dataset:{memoView:id}})),querySelector:()=>null};
 const ctx=vm.createContext({memoViewer:viewer,window:{matchMedia:()=>({matches:true})},CSS:{escape:x=>x},document:{querySelector:()=>scope,addEventListener(){}},stopDialog:scope,encodeURIComponent,setTimeout,clearTimeout});
 const start=app.indexOf('let memoViewIds=[]'),end=app.indexOf('/* 拍摄：自己起摄像头',start);
 vm.runInContext(app.slice(start,end)+';this.openView=openMemoView;',ctx);
 const stage={closest:()=>null};ctx.openView('a',scope);
 events.pointerdown({target:stage,pointerId:1,clientX:100,clientY:10});
 events.pointerdown({target:stage,pointerId:2,clientX:100,clientY:10});
 events.pointerup({pointerId:2,clientX:20,clientY:10});assert.equal(count.textContent,'1 / 2');
 events.pointerup({pointerId:1,clientX:20,clientY:10});assert.equal(count.textContent,'2 / 2');
 events.pointerdown({target:stage,pointerId:3,clientX:100,clientY:10});viewer.open=false;events.close();
 ctx.openView('a',scope);events.pointerup({pointerId:3,clientX:20,clientY:10});assert.equal(count.textContent,'1 / 2');
 events.pointerdown({target:stage,pointerId:4,clientX:100,clientY:10});events.pointerup({pointerId:4,clientX:20,clientY:10});assert.equal(count.textContent,'2 / 2');events.close();
});
