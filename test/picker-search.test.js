import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import {bindDeviceLocation,locationIcon} from '../public/device-location.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import * as model from '../lib/pick-model.js';
// Drive the real controller's UI events through a minimal DOM adapter.
const source=(await readFile(new URL('../public/picker.js',import.meta.url),'utf8')).replace(/^import .*?;\n/gm,'').replace(/export function /g,'function ');
const fixtures=[{id:'a',name:'公园',category:'walk',location:[113.331,23.13],source:'sample'},{id:'b',name:'咖啡',category:'coffee',location:[113.332,23.13],source:'sample'}];
function setup(searchAPI,{A,initial=fixtures,onOrigin}={}){
 const elements=new Map();
 function element(id){if(!elements.has(id))elements.set(id,{setCustomValidity(){},value:'',innerHTML:'',textContent:'',dataset:{},classList:{toggle(){}},listeners:{},attributes:{},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];},addEventListener(type,fn){this.listeners[type]=fn;},querySelectorAll(){return [];}});return elements.get(id);}
 const host=element('host');host.querySelector=id=>element(id);host.querySelectorAll=()=>[];
 const create=vm.runInNewContext(source+'\ncreatePicker;',{...uiKit,...model,window:{AMap:A},document:{createElement:()=>({firstElementChild:{addEventListener(){}}})},setTimeout,clearTimeout,bindDeviceLocation,locationIcon,requestAnimationFrame(){},matchMedia:()=>({matches:true})});
 const picker=create(host,{api:url=>url==='/api/map-config'?Promise.resolve({enabled:!!A}):searchAPI(url),onRadius(){},hoursHtml:()=>'',onOrigin});
 picker.open({city:'广州',date:'2026-10-05',origin:{id:'origin',name:'区县参考地',location:[113.33,23.13],approximate:true},maxDistanceKm:10},initial);
 const click=(id,dataset={})=>host.listeners.click({target:{closest:()=>({id,dataset,hasAttribute:key=>Object.hasOwn(dataset,key.replace(/^data-/,''))})}});
 return {element,click,picker,search(value){element('#pick-query').value=value;click('pick-search-button');},pins:()=>element('#pick-demo-markers').innerHTML,panel:()=>element('#pick-panel').innerHTML,caption:()=>element('#pick-origin-caption').textContent};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('empty search click and Enter keep nearby pins and the selected itinerary',async()=>{
 let calls=0;const ui=setup(async()=>{calls++;return {items:[]};});const before=ui.pins(),panel=ui.panel();ui.search('  ');
 assert.equal(ui.pins(),before);assert.equal(ui.panel(),panel);assert.match(ui.caption(),/^区县参考中心/);
 ui.element('#pick-query').listeners.keydown({key:'Enter',preventDefault(){}});await settle();
 assert.equal(calls,0);assert.equal(ui.pins(),before);assert.match(ui.element('#pick-status').textContent,/当前地点已保留/);
});
test('pending and failed searches keep previous candidates visible',async()=>{
 let reject;const ui=setup(()=>new Promise((_,r)=>{reject=r;}));const before=ui.pins();ui.search('博物馆');
 assert.equal(ui.pins(),before);reject(Error('连接失败'));await settle();
 assert.equal(ui.pins(),before);assert.match(ui.element('#pick-status').textContent,/已保留上次地点/);
});
test('成功的空结果换掉候选，出发地图钉还在',async()=>{
 const ui=setup(async()=>({items:[],mode:'sample'}));ui.search('没有的地方');await settle();
 assert.doesNotMatch(ui.pins(),/data-marker="a"/);assert.doesNotMatch(ui.pins(),/data-marker="b"/);assert.match(ui.pins(),/pick-origin-pin/);assert.match(ui.panel(),/没有匹配地点/);assert.match(ui.caption(),/^区县参考中心/);
});

test('范围外的一处也能当出发地；缩范围不改变已定的出发地',async()=>{
 const far={id:'far',name:'远处公园',category:'walk',location:[113.45,23.13],source:'sample'};
 const origins=[];
 const ui=setup(async()=>({items:[far],mode:'sample'}),{onOrigin:p=>{origins.push(p);}});
 ui.search('远处公园');await settle();
 assert.match(ui.panel(),/超出推荐范围/);
 assert.doesNotMatch(ui.panel(),/data-origin="far" disabled/);
 ui.click('',{marker:'far'});await settle();
 assert.match(ui.panel(),/仍可从这儿出发/);
 ui.click('',{origin:'far'});
 assert.equal(origins.length,1);assert.equal(origins[0].id,'far');assert.equal(origins[0].approximate,false);
 assert.match(ui.caption(),/^出发位置：远处公园/);
 assert.match(ui.panel(),/已是出发地/);
 ui.element('#max-distance').value=1;ui.click('pick-apply-radius');await settle();
 assert.match(ui.caption(),/^出发位置：远处公园/);
});
test('页面能否决不在本区的出发地，地图不动',async()=>{
 const ui=setup(async()=>({items:[fixtures[1]]}),{onOrigin:()=>false});
 ui.search('咖啡');await settle();
 ui.click('',{origin:'b'});
 assert.match(ui.caption(),/^区县参考中心/);
});

const pause=()=>new Promise(resolve=>setTimeout(resolve,470));
function input(ui,value){ui.element('#pick-query').value=value;ui.element('#pick-query').listeners.input();}
test('keyword suggestions debounce, retain pins, escape names, and reuse search cache',async()=>{
 let calls=0;const place={...fixtures[1],name:'咖啡<店>',address:'路口 & 2号'};
 const ui=setup(async()=>{calls++;return {items:[place,place],mode:'sample'};});const before=ui.pins();
 input(ui,'咖');input(ui,'咖啡');await pause();
 assert.equal(calls,1);assert.equal(ui.pins(),before);
 assert.equal((ui.element('#pick-suggestion-list').innerHTML.match(/role="option"/g)||[]).length,1);
 assert.match(ui.element('#pick-suggestion-list').innerHTML,/咖啡&lt;店&gt;/);
 ui.search('咖啡');await settle();assert.equal(calls,1);assert.equal(ui.element('#pick-suggestions').hidden,true);
});
test('older suggestions cannot overwrite newer or empty input',async()=>{
 const pending=[];const ui=setup(()=>new Promise(resolve=>pending.push(resolve)));
 input(ui,'咖');await pause();input(ui,'公园');await pause();
 pending[1]({items:[fixtures[0]]});await settle();pending[0]({items:[fixtures[1]]});await settle();
 assert.match(ui.element('#pick-suggestion-list').innerHTML,/公园/);assert.doesNotMatch(ui.element('#pick-suggestion-list').innerHTML,/咖啡/);
 input(ui,'新的');await pause();input(ui,'');pending[2]({items:fixtures});await settle();assert.equal(ui.element('#pick-suggestions').hidden,true);
});
test('IME waits for committed Chinese, keyboard selects detail without adding to itinerary',async()=>{
 let calls=0;const ui=setup(async()=>{calls++;return {items:[fixtures[1]]};});
 const field=ui.element('#pick-query');field.listeners.compositionstart();input(ui,'ka');await pause();assert.equal(calls,0);
 field.value='咖啡';field.listeners.compositionend();await pause();assert.equal(calls,1);
 field.listeners.keydown({key:'ArrowDown',preventDefault(){}});field.listeners.keydown({key:'Enter',preventDefault(){}});await settle();
 assert.equal(ui.element('#pick-suggestions').hidden,true);assert.match(ui.panel(),/pick-detail/);assert.match(ui.panel(),/咖啡/);assert.match(ui.caption(),/^区县参考中心/);
});
test('clicking a suggestion opens details; empty and failed queries provide recovery',async()=>{
 let fail=false;const ui=setup(async()=>{if(fail)throw Error('网络中断');return {items:fixtures};});
 input(ui,'公园');await pause();ui.click('',{suggestion:'0'});await settle();assert.match(ui.panel(),/pick-detail/);
 input(ui,'失败');fail=true;await pause();assert.match(ui.element('#pick-suggestion-status').textContent,/网络中断/);
 ui.element('#pick-query').listeners.keydown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(ui.element('#pick-suggestions').hidden,true);
 const empty=setup(async()=>({items:[]}));input(empty,'没有');await pause();assert.match(empty.element('#pick-suggestion-status').textContent,/没有找到/);
});

test('native POI browsing shows labels without nearby requests; only explicit detail/category actions query',async()=>{
 const handlers={},calls=[];let options;
 class Layer {constructor(options){this.options=options;}}
 const A={Map:class {constructor(_,opts){options=opts;}on(name,fn){handlers[name]=fn;}remove(){}add(layers){assert.ok(layers.every(x=>!x.options.radius));}setCenter(){}lngLatToContainer(p){return {x:p[0],y:p[1]};}},Marker:Layer,Circle:Layer,Pixel:Layer};
 const ui=setup(async url=>{calls.push(url);return url.startsWith('/api/place-detail')?{item:{...fixtures[1],source:'amap'}}:{items:fixtures};},{A,initial:null});
 await settle();assert.match(ui.element('host').innerHTML,/id="pick-live-range"[^>]+pointer-events:none/);assert.match(ui.element('#pick-live-range-path').attributes.d,/^M.+ Z$/);handlers.mapmove();handlers.zoomchange();assert.ok(options.features.includes('point'));assert.equal(options.isHotspot,true);assert.equal(options.showLabel,true);assert.equal(calls.length,0);
 handlers.click({lnglat:{lng:113.3,lat:23.1}});await settle();assert.equal(calls.length,0);
 handlers.hotspotclick({id:'b',name:'咖啡',lnglat:{lng:113.332,lat:23.13}});handlers.click({lnglat:{lng:113.332,lat:23.13}});await settle();
 assert.equal(calls.length,1);assert.match(calls[0],/place-detail/);assert.match(ui.panel(),/pick-detail/);assert.match(ui.panel(),/从此出发/);
 ui.click('',{category:'walk'});await settle();assert.equal(calls.length,2);assert.match(calls[1],/category=walk/);
 ui.click('',{category:''});await settle();assert.equal(calls.length,2);assert.doesNotMatch(ui.pins(),/data-marker="b"/);assert.match(ui.pins(),/pick-origin-pin/);
});
