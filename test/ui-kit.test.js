import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync, readdirSync} from 'node:fs';
import {staticFiles} from '../lib/static-files.js';
import {uiAction,uiName,uiIcon,quickAction,zoomMap,sendShortcut,mountUi,landing} from '../public/navigation.js';

const source=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const main=source('public/index.html'),shell=source('public-shell/index.html');
const sites=[main,shell];

test('页面与打包共用已登记的图标、配色和手势模块',()=>{
 for(const name of ['navigation.js','remake.css']){
  assert.equal(staticFiles['/'+name],name);
  assert.ok(source('public/'+name).length>0);
 }
 for(const html of sites)assert.match(html,/href="\/remake\.css"/);
 assert.match(source('public/remake.css'),/body svg\.ui-icon\s*\{[^}]*pointer-events:\s*none;[^}]*stroke:\s*currentColor;/);
});

test('主导航、计划入口和辅助首页的中文名称来自同一份定义',()=>{
 for(const html of sites) {
  for(const key of ['home','inspiration','profile','plan','trips','live']){
   assert.ok(html.includes('data-ui-label="'+key+'"')||html.includes('data-ui-caption="'+key+'"'));
   assert.ok(html.includes(uiName(key)));
  }
  for(const [,key] of html.matchAll(/data-ui-(?:label|caption|hint)="([^"]+)"/g)){
    assert.ok(uiName(key).trim());
  }
 }
 assert.equal(uiName('plan'),'创建计划');
 assert.equal(uiName('pack'),'准备清单');
 assert.equal(uiName('assistant'),'行程助手');
 assert.match(source('public/app.js'), /requested==='live'.*?\{[\s\S]*?await openLiveTrip\(\$\('home-live'\)\)/);
 assert.doesNotMatch(source('public-shell/shell.js'),/\/api\/plans|pickLivePlan/);
});

test('静态和动态界面上所有已知图形都有定义，不会意外回退为地点',()=>{
 const found=new Set();
 for(const dir of ['public','public-shell']){
  for(const file of readdirSync(new URL('../'+dir+'/',import.meta.url)).filter(f=>/\.(?:js|html)$/.test(f))){
   const body=source(dir+'/'+file);
   for(const [,key] of body.matchAll(/(?:data-ui-slot="|(?:uiIcon|uiAction)\(['"])([\w-]+)/g)) {
    if(!['place','places'].includes(key))assert.notEqual(uiIcon(key),uiIcon('place'),file+' '+key);
    assert.match(uiIcon(key),/^<svg class="ui-icon" data-ui-icon="\w+" viewBox="0 0 24 24" fill="none" stroke="currentColor"[^>]*aria-hidden="true" focusable="false">/);
    found.add(key);
   }
  }
 }
 assert.ok(found.size>=30);
 for(const [a,b] of [['home','time'],['nextStop','nextMonth'],['prevMonth','back'],['relationships','people'],['zoomIn','add'],['zoomOut','minus'],['reader','paperclip'],['ask','assistant']])assert.equal(uiIcon(a),uiIcon(b));
 assert.notEqual(uiName('ask'),uiName('assistant'));
 assert.notEqual(uiIcon('ask'),uiIcon('trips'));
});

test('静态插槽原位替换时保留图标容器和按钮文字，不插入任意外部内容',()=>{
 const slot={dataset:{uiSlot:'ask'},className:'inbox'},label={dataset:{uiLabel:'reader'}},text={nodeType:3,textContent:'原名'};
 const caption={dataset:{uiCaption:'home'},childNodes:[{nodeType:1},text]};
 const stub={'[data-ui-slot]':[slot],'[data-ui-label]':[label],'[data-ui-caption]':[caption]};
 mountUi({querySelectorAll:key=>stub[key]||[]});
 assert.equal(slot.outerHTML,uiIcon('ask','inbox'));
 assert.equal(label.textContent,'贴攻略');
 assert.equal(text.textContent,'计划');
 assert.equal(uiIcon('__proto__','xx" onload="bad'),uiIcon('place'));
 assert.equal(uiIcon('"><script>'),uiIcon('place'));
 assert.throws(()=>uiName('constructor'),RangeError);
});

test('两侧松手提示和菜单选择指向相同动作，拖动回中间可取消',()=>{
 for(const [side,x,edge,key,label] of [['right',52,'left','reader','贴攻略'],['left',348,'right','ask','问 AI']]){
  const dest=landing(side,x,400);
  assert.equal(dest,edge);
  assert.equal(quickAction(dest),key);
  assert.equal(uiName(key),label);
  assert.equal(uiAction(key),uiIcon(key)+'<span>'+label+'</span>');
  assert.equal(landing(edge,x,400),null);
  assert.equal(landing(side,200,400,true),null);
 }
 assert.equal(landing('right',121,400,false),null);
 assert.equal(landing('right',121,400,true),'left');
 assert.equal(quickAction('other'),null);
});

test('地图真图每次只调一级，示意图缩放互逆，非法步长不触发',()=>{
 let z=8,scale=1,calls=0;
 const sdk={getZoom:()=>z,setZoom:v=>{z=v;calls++}};
 zoomMap(sdk,'1');assert.equal(z,9);
 zoomMap(sdk,-1);assert.equal(z,8);
 for(const step of [0,2,NaN,undefined])zoomMap(sdk,step);
 assert.equal(calls,2);
 for(const step of [1,-1])zoomMap(null,step,v=>{scale*=v;});
 assert.equal(scale,1);
});

test('两处对话统一快捷键，输入法选词、换行、重复按键、已处理事件不会误发',()=>{
 const event={key:'Enter',ctrlKey:true};
 assert.ok(sendShortcut(event));
 assert.ok(sendShortcut({key:'Enter',metaKey:true}));
 for(const patch of [{isComposing:true},{repeat:true},{keyCode:229},{key:'Tab'},{shiftKey:true},{altKey:true},{defaultPrevented:true},{ctrlKey:false}])
  assert.ok(!sendShortcut({...event,...patch}));
 assert.ok(sendShortcut({key:'Enter'},{singleLine:true}));
 for(const file of ['public/assistant.js','public/inspiration.js']){
  assert.match(source(file),/if\s*\([^)\n]*sendShortcut\((?:event|e)\)\)/);
 }
});

test('日期编辑只保留固定底栏保存入口，旧侧边保存不会再触发第二次提交',()=>{
 assert.doesNotMatch(source('public/date-calendar.js'),/data-save/);
 assert.match(main,/id="builder-save"/);
 assert.equal((source('public/app.js').match(/\$\('builder-save'\)\.addEventListener\('click',saveBuilderPanel\)/g)||[]).length,1);
});

test('普通弹层统一关闭图形并保留语义，保存和关闭两个动作不能混淆',()=>{
 const files=['index.html','interests.js','story.js','packing.js','journey-map.js','workbench.js','inspiration.js'];
 for(const file of files){
  const src=source('public/'+file);
  assert.doesNotMatch(src,/>关闭<\/button>/);
  assert.match(src,/data-ui-dismiss/);
 }
 const insp=source('public/inspiration.js');
 for(const attr of ['data-insp-city-close','data-insp-day-close']){
  assert.equal(insp.split("hasAttribute('"+attr+"')").length,1);
  assert.equal(insp.split("querySelector('["+attr+"]').addEventListener('click'").length,2);
 }
 assert.match(source('public/app.js'),/data-close-record aria-label="保存并关闭">保存并关闭/);
});
