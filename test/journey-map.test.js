import * as uiKit from '../public/navigation.js';
import {distanceKm,safePhoto} from '../lib/pick-model.js';
import test from 'node:test';
import {bindDeviceLocation,locationIcon} from '../public/device-location.js';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {layoutMapLabels} from '../lib/map-layout.js';
function element(){return {querySelectorAll:()=>[],innerHTML:'',textContent:'',hidden:false,style:{},events:{},children:[],attrs:{},focused:false,addEventListener(name,fn){const old=this.events[name];this.events[name]=old?(...args)=>{old(...args);return fn(...args);}:fn;},setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k]??null;},removeAttribute(k){delete this.attrs[k];},focus(){this.focused=true;},append(el){this.children.push(el);},getBoundingClientRect(){return {width:1280,height:656,top:64};}};}
function harness(api,A,{panelEl,getPanelRect,getMinPanelHeight,heading}={}){
 const svg=element(),canvas=element(),source=element(),tools=element(),live=element(),host=element(),detail=element(),detailBody=element(),filmBtn=element(),bubble=element(),toolsToggle=element(),toolsPanel=element(),filmState=element(),errorState=element(),locate=element(),documentEvents={};
 toolsPanel.inert=true;toolsPanel.setAttribute('aria-hidden','true');toolsToggle.setAttribute('aria-expanded','false');filmState.hidden=true;tools.contains=target=>target===toolsToggle||target===toolsPanel||target===filmBtn||target===locate;toolsPanel.contains=target=>target===filmBtn||target===locate||toolsPanel.children.includes(target);
 detail.hidden=true;filmBtn.hidden=true;bubble.hidden=true;
 const sheet={getBoundingClientRect:()=>({top:298,height:406})};
 const locationStatus=element(),doc={activeElement:null,createElement:element,addEventListener:(n,fn)=>documentEvents[n]=fn};
 toolsToggle.focus=()=>{toolsToggle.focused=true;doc.activeElement=toolsToggle;};
 locate.blur=()=>{if(doc.activeElement===locate)doc.activeElement=null;};
 canvas.querySelector=()=>svg;host.getClientRects=()=>[{}];host.parentElement={querySelector:s=>s==='.wb-heading-copy'?heading:sheet};host.querySelector=s=>({'.wb-poi-detail':detail,'.wb-poi-body':detailBody,'.wb-schematic':canvas,'.wb-map-source':source,'.wb-map-tools':tools,'.wb-live-map':live,'[data-locate]':locate,'.wb-location-status':locationStatus,'[data-layer="film"]':filmBtn,'.wb-film-bubble':bubble,'[data-map-tools-toggle]':toolsToggle,'.wb-map-tools-panel':toolsPanel,'.wb-map-tools-film-state':filmState,'.wb-map-tools-error-state':errorState}[s]);
 const context=vm.createContext({...uiKit,document:doc,window:{AMap:A},distanceKm,safePhoto,layoutMapLabels,locationIcon,bindDeviceLocation,categoryIcon:c=>`<svg data-cat="${c}"></svg>`,loadSDK:async()=>{if(A)return A;throw Error('SDK fixture failure');},filmPanel:()=>'<section class="film-panel">影视取景</section>',bindFilmPanel:()=>{}});
 vm.runInContext(fs.readFileSync(new URL('../public/journey-map.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function createJourneyMap','function createJourneyMap')+'\nthis.factory=createJourneyMap;',context);
 const map=context.factory(host,{api,onSelect:()=>{},panelEl,getPanelRect,getMinPanelHeight});return {map,canvas,source,tools,svg,detail,detailBody,host,filmBtn,bubble,toolsToggle,toolsPanel,filmState,errorState,live,locate,locationStatus,doc,documentEvents};
}
const origin={id:'origin',name:'origin',location:[113.3,23.1]},place={id:'p',name:'visit',location:[113.31,23.11],dayOffset:0};
const plan={id:'test',request:{origin},workspace:{pool:[],days:[{date:'2026-10-05',items:[place]}]},stops:[{place,travel:{source:'sample'}}],returnLeg:{source:'sample'}};
test('W08/W12: failed map configuration can retry without losing itinerary geometry',async()=>{
 let calls=0;const h=harness(async()=>{if(++calls===1)throw Error('offline');return {enabled:false};});
 await h.map.set(plan,'2026-10-05');assert.match(h.source.textContent,/地图暂不可用/);assert.equal(h.toolsPanel.children[0].hidden,false);
 assert.equal((h.svg.innerHTML.match(/<polyline /g)||[]).length,2);
 await h.toolsPanel.children[0].events.click();assert.equal(calls,2);assert.equal(h.toolsPanel.children[0].hidden,true);assert.match(h.source.textContent,/未连接真实地图/);assert.doesNotMatch(h.source.textContent,/地图暂不可用/);
});
test('W12: SDK rejection exposes retry while preserving schematic day selection',async()=>{
 const h=harness(async()=>({enabled:true,key:'fixture'}));await h.map.set(plan,'2026-10-05');
 assert.equal(h.toolsPanel.children[0].hidden,false);assert.match(h.svg.innerHTML,/data-pin="p"/);
});

const settle=()=>new Promise(resolve=>setImmediate(resolve));
function nativeHarness(api,optionsForHarness){
 const events={};let options,panCalls=0,zoom=12;const markers=[],painted=[];
 class Layer {constructor(opts){this.options=opts;}}
 // add/remove 要真的进出一个「画在地图上的」列表：图层的开关只在 remove 之后才算真收起。
 const A={Map:class {constructor(_,opts){options=opts;}on(name,fn){events[name]=fn;}remove(list){for(const item of list||[]){const at=painted.indexOf(item);if(at>=0)painted.splice(at,1);}}add(list){painted.push(...(list||[]));}setCenter(){panCalls++;}setFitView(){}getZoom(){return zoom;}setZoom(value){zoom=value;}},Marker:class extends Layer{constructor(opts){super(opts);markers.push(opts);}},Polyline:Layer,Pixel:class{constructor(x,y){this.x=x;this.y=y;}}};
 const h=harness(api,A,optionsForHarness);return {...h,events,options:()=>options,pans:()=>panCalls,zoom:()=>zoom,markers:()=>markers,onMap:()=>painted.map(item=>item.options||item)};
}

test('map tools toggle, close on Escape or outside, and return focus on Escape',async()=>{
 const h=harness(async()=>({enabled:false}));await h.map.set(plan,null);
 assert.equal(h.toolsPanel.inert,true);assert.equal(h.toolsPanel.getAttribute('aria-hidden'),'true');
 h.toolsToggle.events.click();assert.equal(h.toolsPanel.inert,false);assert.equal(h.toolsPanel.getAttribute('aria-hidden'),'false');assert.equal(h.toolsToggle.getAttribute('aria-expanded'),'true');
 h.documentEvents.pointerdown({target:h.toolsToggle});assert.equal(h.toolsPanel.inert,false);
 let prevented=0;h.documentEvents.keydown({key:'Escape',preventDefault(){prevented++;},stopPropagation(){}});
 assert.equal(prevented,1);assert.equal(h.toolsPanel.inert,true);assert.equal(h.toolsToggle.getAttribute('aria-expanded'),'false');assert.equal(h.toolsToggle.focused,true);
 h.toolsToggle.events.click();h.documentEvents.pointerdown({target:{}});assert.equal(h.toolsPanel.inert,true);
 h.toolsToggle.events.click();h.documentEvents.focusin({target:{}});assert.equal(h.toolsPanel.inert,true);
 h.toolsToggle.events.click();h.host.getClientRects=()=>[];
 h.documentEvents.keydown({key:'Escape',preventDefault(){prevented++;}});
 assert.equal(h.toolsPanel.inert,true);assert.equal(prevented,1);
});

test('clicking outside while a menu action is focused does not steal the destination focus',async()=>{
 const h=harness(async()=>({enabled:false}));await h.map.set(plan,null);h.toolsToggle.events.click();
 h.doc.activeElement=h.locate;h.toolsToggle.focused=false;
 h.documentEvents.pointerdown({type:'pointerdown',target:{}});
 assert.equal(h.toolsPanel.inert,true);assert.equal(h.doc.activeElement,null);assert.equal(h.toolsToggle.focused,false);
});

test('location action closes and returns focus while preserving its status message',async()=>{
 const h=harness(async()=>({enabled:false}));await h.map.set(plan,null);h.toolsToggle.events.click();h.doc.activeElement=h.locate;
 h.locate.events.click();assert.equal(h.toolsPanel.inert,true);assert.equal(h.doc.activeElement,h.toolsToggle);
 assert.match(h.locationStatus.textContent,/地图尚未就绪/);
});

test('map failure is discoverable on the trigger and retry returns focus',async()=>{
 let calls=0;const h=harness(async()=>{if(++calls===1)throw Error('offline');return {enabled:false};});
 await h.map.set(plan,null);const retry=h.toolsPanel.children[0];
 assert.equal(retry.hidden,false);assert.equal(h.errorState.hidden,false);assert.match(h.toolsToggle.getAttribute('aria-label'),/需要重新加载/);
 h.toolsToggle.events.click();h.doc.activeElement=retry;await retry.events.click();
 assert.equal(h.toolsPanel.inert,true);assert.equal(h.doc.activeElement,h.toolsToggle);assert.equal(retry.hidden,true);assert.equal(h.errorState.hidden,true);
});

test('lost map context points to the new retry location',async()=>{
 const h=nativeHarness(async url=>url==='/api/map-config'?{enabled:true}:{});await h.map.set(plan,null);
 h.live.events.webglcontextlost();assert.match(h.source.textContent,/地图工具里重新加载/);assert.equal(h.errorState.hidden,false);
 await h.map.set(plan,null);assert.match(h.source.textContent,/地图工具里重新加载/);
});

test('offline retry after a working map exposes the schematic and cleans up native-only tools',async()=>{
 let attempt=0;
 const h=nativeHarness(async url=>{
  if(url!=='/api/map-config')return {items:[{id:'f',location:[113.3,23.1]}]};
  if(++attempt===2)throw Error('offline');
  return {enabled:true};
 });
 await h.map.set(plan,null);
 assert.equal(h.canvas.hidden,true);
 await h.filmBtn.events.click();
 h.live.events.webglcontextlost();const retry=h.toolsPanel.children[0];
 await retry.events.click();
 assert.equal(h.canvas.hidden,false);assert.match(h.svg.innerHTML,/data-pin="p"/);
 assert.equal(h.filmBtn.hidden,true);assert.equal(h.filmState.hidden,true);
 assert.match(h.source.textContent,/地图暂不可用/);assert.equal(retry.hidden,false);
 await retry.events.click();
 assert.equal(h.canvas.hidden,true);assert.equal(h.filmBtn.hidden,false);assert.equal(retry.hidden,true);
});

test('an expanded mobile panel reserves separate space for the heading, status and map attribution',()=>{
 const rect=(left,right,top,bottom)=>({left,right,top,bottom,width:right-left,height:bottom-top});
 const box=(r)=>({offsetHeight:r.height,getBoundingClientRect:()=>r});
 const panel=rect(10,365,120,667),vars={},sheet={style:{setProperty:(k,v)=>vars[k]=v}};
 const h=harness(async()=>({enabled:false}),null,{panelEl:sheet,getPanelRect:()=>panel,heading:box(rect(10,160,64,117))});
 const nodes={'.amap-logo':box(rect(0,73,101,121)),'.amap-copyright':box(rect(74,275,101,121))};
 const orig=h.host.querySelector;
 h.host.querySelector=s=>nodes[s]||orig(s);
 h.host.style.setProperty=(k,v)=>vars[k]=v;h.host.classList={toggle(){}};
 h.host.getBoundingClientRect=()=>rect(0,375,56,667);
 h.source.getBoundingClientRect=()=>rect(10,155,124,144);
 h.map.credit();assert.equal(vars['--wb-map-clearance'],'116px');
 panel.top=56+116;h.map.credit();
 assert.ok(667-parseInt(vars['--wb-credit'])-20>144);
 h.locationStatus.textContent='定位权限未开启';
 h.locationStatus.getBoundingClientRect=()=>rect(10,250,156,210);
 h.map.credit();assert.equal(vars['--wb-map-clearance'],'182px');
});

test('compact map tools borrow space only while open, fit above attribution and scroll on short screens',()=>{
 const rect=(left,right,top,bottom)=>({left,right,top,bottom,width:right-left,height:bottom-top});
 const box=r=>({offsetHeight:r.height,getBoundingClientRect:()=>r});
 const style=()=>({values:{},setProperty(k,v){this.values[k]=v;},getPropertyValue(k){return this.values[k]||'';},removeProperty(k){delete this.values[k];}});
 const sheet={style:style()};let bottom=667,wantedTop=120;
 const sheetRect=()=>rect(10,365,Math.max(wantedTop,56+(parseInt(sheet.style.getPropertyValue('--wb-map-clearance'))||0)),bottom);
 const h=harness(async()=>({enabled:false}),null,{panelEl:sheet,getPanelRect:sheetRect,getMinPanelHeight:()=>bottom*.25,heading:box(rect(10,145,64,117))});
 const credit={'.amap-logo':box(rect(0,73,100,120)),'.amap-copyright':box(rect(74,292,100,120))};
 const orig=h.host.querySelector;h.host.querySelector=s=>credit[s]||orig(s);h.host.style=style();h.host.classList={toggle(){}};
 h.host.getBoundingClientRect=()=>rect(0,375,56,bottom);
 h.source.getBoundingClientRect=()=>rect(10,155,124,144);
 h.toolsPanel.style=style();
 h.toolsPanel.getBoundingClientRect=()=>rect(192,369,120,120+Math.min(276,parseInt(h.toolsPanel.style.getPropertyValue('--wb-tools-available'))||300));
 h.map.credit();
 const baseline=sheetRect().top;
 const verify=()=>{
  const creditBottom=bottom-parseInt(h.host.style.getPropertyValue('--wb-credit'));
  assert.ok(h.toolsPanel.getBoundingClientRect().bottom<creditBottom-20,'button labels must end above the attribution');
  assert.ok(creditBottom<sheetRect().top,'attribution must sit above the sheet');
 };
 h.toolsToggle.events.click();verify();assert.ok(sheetRect().top>baseline);
 h.toolsToggle.events.click();assert.equal(sheetRect().top,baseline,'expanded state restores');
 wantedTop=500;h.toolsToggle.events.click();verify();assert.equal(sheetRect().top,500);
 h.toolsToggle.events.click();assert.equal(sheetRect().top,500,'collapsed state restores');
 bottom=420;wantedTop=100;
 h.toolsToggle.events.click();verify();
 assert.ok(h.toolsPanel.getBoundingClientRect().height<276);
 assert.ok(sheetRect().height>=bottom*.25);
 h.toolsPanel.scrollTop=90;h.toolsToggle.events.click();h.toolsToggle.events.click();
 assert.equal(h.toolsPanel.scrollTop,0);
});

test('tools allow repeated zoom and close on actual map interaction and plan change',async()=>{
 const h=nativeHarness(async url=>url==='/api/map-config'?{enabled:true}:{});await h.map.set(plan,null);
 h.toolsToggle.events.click();
 const zoom={dataset:{zoom:'1'}},target={closest:s=>s==='[data-zoom]'?zoom:null};
 h.host.events.click({target});h.host.events.click({target});assert.equal(h.zoom(),14);assert.equal(h.toolsPanel.inert,false);
 const before=h.pans();h.host.events.click({target:{closest:s=>s==='[data-fit]'?{}:null}});assert.ok(h.pans()>before);assert.equal(h.toolsPanel.inert,false);
 h.events.click();assert.equal(h.toolsPanel.inert,true);
 h.toolsToggle.events.click();h.events.hotspotclick({id:'park',name:'公园',lnglat:{lng:113.31,lat:23.11}});assert.equal(h.toolsPanel.inert,true);assert.equal(h.detail.hidden,false);
 h.toolsToggle.events.click();await h.map.set({...plan,id:'another'},null);assert.equal(h.toolsPanel.inert,true);
});

test('failed film loading clears the visible enabled indicator and remains retryable',async()=>{
 let calls=0;const h=nativeHarness(async url=>{if(url==='/api/map-config')return {enabled:true};if(++calls===1)throw Error('offline');return {items:[{id:'f',name:'取景地',title:'电影',location:[113.31,23.11]}]};});
 await h.map.set(plan,null);h.toolsToggle.events.click();await h.filmBtn.events.click();
 assert.equal(h.filmBtn.getAttribute('aria-pressed'),'false');assert.equal(h.filmState.hidden,true);assert.equal(h.toolsToggle.getAttribute('aria-label'),'地图工具');
 await h.filmBtn.events.click();assert.equal(h.filmBtn.getAttribute('aria-pressed'),'true');assert.equal(h.filmState.hidden,false);assert.equal(calls,2);
});

test('film layer remains enabled and visible on the closed tools button',async()=>{
 const h=nativeHarness(async url=>url==='/api/map-config'?{enabled:true}:{items:[{id:'f',name:'取景地',title:'电影',location:[113.31,23.11]}]});
 await h.map.set(plan,null);h.toolsToggle.events.click();await h.filmBtn.events.click();
 assert.equal(h.filmBtn.getAttribute('aria-pressed'),'true');assert.equal(h.filmState.hidden,false);assert.match(h.toolsToggle.getAttribute('aria-label'),/已开启/);
 h.toolsToggle.events.click();assert.equal(h.toolsPanel.inert,true);h.toolsToggle.events.click();
 assert.equal(h.filmBtn.getAttribute('aria-pressed'),'true');assert.equal(h.onMap().filter(filmPin).length,1);
 await h.filmBtn.events.click();assert.equal(h.filmState.hidden,true);assert.equal(h.toolsToggle.getAttribute('aria-label'),'地图工具');
});
// 地图上的停靠点要以「小 logo」出现（分类图形 + 序号角标 + 名称胶囊），而不是一个光秃秃的数字圆点。
test('itinerary pins render as logo badges with order number and name label',async()=>{
 const h=nativeHarness(async url=>url==='/api/map-config'?{enabled:true}:{});
 await h.map.set(plan,null);
 const pins=h.markers().map(m=>m.content).filter(el=>el&&String(el.className).includes('wb-map-pin'));
 const visit=pins.find(el=>String(el.innerHTML).includes('>visit<'));
 assert.ok(visit,'应渲染 visit 的地图标记');
 assert.match(visit.innerHTML,/class="wb-pin-badge"[^>]*><svg data-cat=""/);   // 没有分类 → 退回「地点」图钉
 assert.match(visit.innerHTML,/class="wb-pin-no"[^>]*>1</);                   // 序号角标保留
 assert.match(visit.innerHTML,/class="wb-pin-name">visit</);                  // 名称胶囊
 const start=pins.find(el=>String(el.innerHTML).includes('>出发<'));
 assert.ok(start,'应渲染出发位置标记');
 assert.match(start.className,/wb-map-pin origin/);
 assert.match(start.innerHTML,/data-cat="origin"/);
 // 地图服务把 DOM 内容的左上角对齐到坐标点，所以要自己偏移半个盒子（曾漏掉这步 → 徽章整体右下偏 16px）。
 const visitPin=h.markers().find(m=>m.content&&String(m.content.innerHTML).includes('>visit<'));
 assert.ok(visitPin,'找不到 visit 的标记对象');
 assert.equal(visitPin.offset.x,-16);assert.equal(visitPin.offset.y,-16);
});
test('workbench native hotspot opens details without changing map view or itinerary',async()=>{
 const calls=[],h=nativeHarness(async url=>{calls.push(url);return url==='/api/map-config'?{enabled:true}:{item:{id:'park',name:'公园<南门>',address:'公园路',location:[113.31,23.11],typeLabel:'公园',hours:'08:00-18:00',source:'amap',photos:[{url:'javascript:bad'}]}};});
 await h.map.set(plan,null);const before=h.pans();assert.equal(h.options().isHotspot,true);
 h.events.hotspotclick({id:'park',name:'公园',lnglat:{lng:113.31,lat:23.11}});assert.equal(h.detail.hidden,false);assert.match(h.detailBody.innerHTML,/正在补充/);await settle();
 assert.match(h.detailBody.innerHTML,/公园&lt;南门&gt;/);assert.match(h.detailBody.innerHTML,/公园路/);assert.match(h.detailBody.innerHTML,/08:00-18:00/);assert.doesNotMatch(h.detailBody.innerHTML,/javascript:/);assert.equal(h.pans(),before);assert.equal(calls.length,2);
 h.events.hotspotclick({id:'park',name:'公园',lnglat:{lng:113.31,lat:23.11}});await settle();assert.equal(calls.length,2);
});
test('workbench detail ignores late responses after another selection, closing or plan change',async()=>{
 const pending=[],h=nativeHarness(url=>url==='/api/map-config'?Promise.resolve({enabled:true}):new Promise((resolve,reject)=>pending.push({resolve,reject})));
 await h.map.set(plan,null);const event=id=>({id,name:id,lnglat:{lng:113.31,lat:23.11}});
 h.events.hotspotclick(event('one'));h.events.hotspotclick(event('two'));pending[1].reject(Error('连接失败'));await settle();assert.match(h.detailBody.innerHTML,/连接失败/);pending[0].resolve({item:{name:'旧结果'}});await settle();assert.doesNotMatch(h.detailBody.innerHTML,/旧结果/);
 h.events.hotspotclick(event('three'));h.host.events.keydown({key:'Escape',preventDefault(){},stopPropagation(){}});pending[2].resolve({item:{name:'晚到结果'}});await settle();assert.equal(h.detail.hidden,true);
 h.events.hotspotclick(event('four'));await h.map.set({...plan,id:'another'},null);pending[3].resolve({item:{name:'跨行程结果'}});await settle();assert.equal(h.detail.hidden,true);
});

test('nonconsecutive trip dates retain the selected day route and return line',async()=>{
 const h=harness(async()=>({enabled:false}));
 const sparse={...plan,workspace:{pool:[],days:[{date:'2026-10-05',items:[]},{date:'2026-10-07',items:[{...place,dayOffset:2}]}]},stops:[{place:{...place,dayOffset:2},travel:{source:'sample'}}]};
 await h.map.set(sparse,'2026-10-07');assert.equal((h.svg.innerHTML.match(/<polyline /g)||[]).length,2);
 await h.map.set(sparse,'2026-10-05');assert.equal((h.svg.innerHTML.match(/<polyline /g)||[]).length,0);
});

/* 影视取景地图层：默认关。关着的时候既不请求、也不在地图上多一个点 ——
   彩蛋不能挤在动线上，这是这一层唯一不能破的规矩。 */
const filmPin=m=>m.content&&String(m.content.className).includes('wb-film-pin');
test('影视图层默认关：不点不请求、不点不放点，点开才出现取景地，再点收起',async()=>{
 const calls=[],h=nativeHarness(async url=>{
  calls.push(String(url));
  if(url==='/api/map-config')return {enabled:true};
  if(String(url).startsWith('/api/film-locations'))return {items:[
   {id:'f1',poiId:'B0FFF1',name:'取景地一',title:'某一部片',year:2019,location:[113.31,23.11]},
   {id:'f2',poiId:'B0FFF2',name:'取景地二',title:'另一部片',year:2020,location:[113.32,23.12]}
  ]};
  return {};
 });
 const withFilm={...plan,filmAvailable:true,stops:[{place:{...place,film:{id:'f1',name:'取景地一',title:'某一部片'}},travel:{source:'sample'}}]};
 await h.map.set(withFilm,null);
 assert.equal(h.filmBtn.hidden,false,'这座城市收录了取景地，开关应该露出来');
 assert.equal(h.filmBtn.getAttribute?.('aria-pressed')??'false','false');
 assert.equal(calls.some(url=>url.startsWith('/api/film-locations')),false,'没点开关就不该请求');
 assert.equal(h.onMap().filter(filmPin).length,0,'没点开关就不该往地图上放点');

 await h.filmBtn.events.click();await settle();
 assert.ok(calls.some(url=>url.startsWith('/api/film-locations')),'点开才去拉取景地');
 assert.equal(calls.some(url=>url.includes('city=')),false,'取景地不按这座城筛，拉的是全量');
 const pins=h.onMap().filter(filmPin); assert.equal(pins.length,2);
 // 迷你图标、低饱和，而且已经在行程里的那一处要认得出来（f1）。
 assert.equal(pins[0].content.innerHTML,uiKit.uiIcon('film'));
 assert.match(pins[0].content.className,/is-in-plan/);
 assert.equal(/is-in-plan/.test(pins[1].content.className),false);
 // 已经在行程里的那一处抬到行程标记上沿，免得两个圆叠成一团。
 assert.equal(pins[0].offset.x,-12);assert.equal(pins[0].offset.y,-48);
 assert.equal(pins[1].offset.y,-12);

 // 点一枚取景地：只弹「片名 + 点位名」两行，点这块进详情。
 pins[0].content.events.click({stopPropagation(){}});
 assert.equal(h.bubble.hidden,false);
 assert.match(h.bubble.innerHTML,/《某一部片》/);
 assert.match(h.bubble.innerHTML,/取景地一/);
 h.host.events.click({target:{closest:s=>s==='.wb-film-bubble'?{}:null}});await settle();
 assert.equal(h.bubble.hidden,true);
 assert.equal(h.detail.hidden,false);
 assert.match(h.detailBody.innerHTML,/影视取景/);

 await h.filmBtn.events.click();
 assert.equal(h.onMap().filter(filmPin).length,0,'收起图层后地图上不该留着取景地');
});

test('没收录的城市也给这个开关：地图是一整块地，不能把图层锁在几座城里',async()=>{
 const calls=[];
 const h=nativeHarness(async url=>{
  calls.push(String(url));
  if(url==='/api/map-config')return {enabled:true};
  if(String(url).startsWith('/api/film-locations'))return {items:[
   {id:'f1',poiId:'B0FFF1',name:'取景地一',title:'某一部片',year:2019,location:[113.31,23.11]}
  ]};
  return {};
 });
 // 方案城市没收录（filmAvailable=false），也照样能开，拉到的还是全量。
 await h.map.set({...plan,request:{...plan.request,city:'东方市'},filmAvailable:false},null);
 assert.equal(h.filmBtn.hidden,false,'地图起来了就该有这个开关');
 await h.filmBtn.events.click();await settle();
 assert.equal(calls.some(url=>url.includes('city=')),false);
 assert.equal(h.onMap().filter(filmPin).length,1,'拖到收录过的城市就能看见点');
});

test('system back consumes only visible map details or tools and then passes through',async()=>{
 const h=harness(async()=>({enabled:false}));await h.map.set(plan,null);
 const back=()=>{const event=new Event('app:map-back',{cancelable:true});h.host.events['app:map-back'](event);return event.defaultPrevented;};
 assert.equal(back(),false);
 h.toolsToggle.events.click();h.detail.hidden=false;
 assert.equal(back(),true);assert.equal(h.detail.hidden,true);assert.equal(h.toolsPanel.inert,false);
 assert.equal(back(),true);assert.equal(h.toolsPanel.inert,true);assert.equal(back(),false);
 h.toolsToggle.events.click();h.host.getClientRects=()=>[];
 assert.equal(back(),false);
});

test('schematic panning belongs to one pointer and capture loss ends the gesture',async()=>{
 const h=harness(async()=>({enabled:false}));await h.map.set(plan,null);
 h.canvas.setPointerCapture=()=>{};
 const point=(type,id,x)=>h.canvas.events[type]({pointerId:id,clientX:x,clientY:140,target:{closest:()=>null}});
 point('pointerdown',1,100);point('pointermove',1,120);
 const first=h.svg.innerHTML;
 point('pointerdown',2,260);point('pointermove',2,310);point('pointerup',2,310);
 assert.equal(h.svg.innerHTML,first);
 point('pointermove',1,160);assert.notEqual(h.svg.innerHTML,first);
 point('lostpointercapture',1,160);const ended=h.svg.innerHTML;
 point('pointermove',1,200);assert.equal(h.svg.innerHTML,ended);
});
test('keyboard zoom on the schematic stops at both zoom limits',async()=>{
 const h=harness(async()=>({enabled:false}));await h.map.set(plan,null);
 const zoom=key=>h.canvas.events.keydown({key,preventDefault(){},target:{closest:()=>null}});
 for(const direction of ['+','-']){
  for(let n=0;n<50;n++)zoom(direction);
  const reached=h.svg.innerHTML;zoom(direction);assert.equal(h.svg.innerHTML,reached);
  zoom(direction==='+'?'-':'+');assert.notEqual(h.svg.innerHTML,reached);
 }
});

test('320 × 568 离线图六个点都在收起的面板之上，密集同坐标不遮挡',async()=>{
 const h=harness(async()=>({enabled:false}),null,{getMinPanelHeight:()=>142});
 h.host.getBoundingClientRect=()=>({top:88,width:320,height:480});
 h.source.getBoundingClientRect=()=>({bottom:164});
 const pool=Array.from({length:4},(_,i)=>({...place,id:'pool'+i,name:'名字很长的地点'+i}));
 const current={...plan,workspace:{...plan.workspace,pool}};
 await h.map.set(current,'2026-10-05');
 const points=[...h.svg.innerHTML.matchAll(/data-pin="([^"]+)"[^>]+translate\(([^,]+),([^)]+)\)/g)].map(([,id,x,y])=>({id,x:+x,y:+y}));
 assert.equal(points.length,6);
 assert.equal(new Set(points.map(p=>p.id)).size,6);
 for(const p of points){
  assert.ok(p.y-22>76&&p.y+44<480-142,'圆和标注不能被页头或面板遮住');
  assert.ok(points.every(q=>p===q||Math.abs(p.x-q.x)>=54||Math.abs(p.y-q.y)>=70),'不能同心重叠');
  h.host.events.click({target:{closest:s=>s==='[data-pin]'?{dataset:{pin:p.id}}:null}});
  assert.equal(h.detail.hidden,false);
  assert.match(h.detailBody.innerHTML,/<h3>/);
 }
});

test('离线图可展开挤不下的地点，完整名称可读，选中仍能打开对应详情',async()=>{
 const h=harness(async()=>({enabled:false}),null,{getMinPanelHeight:()=>142});
 h.host.getBoundingClientRect=()=>({top:88,width:320,height:480});
 h.source.getBoundingClientRect=()=>({bottom:164});
 const pool=Array.from({length:24},(_,i)=>({...place,id:'p'+i,name:'同一条街上的长店名'+i}));
 await h.map.set({...plan,workspace:{...plan.workspace,pool}},'2026-10-05');
 assert.match(h.svg.innerHTML,/data-pin-group/);
 h.host.events.click({target:{closest:s=>s==='[data-pin-group]'?{}:null}});
 const ids=[...(h.svg.innerHTML+h.detailBody.innerHTML).matchAll(/data-pin="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,pool.length+2);
 assert.match(h.detailBody.innerHTML,/同一条街上的长店名23/);
 h.detail.scrollTop=230;
 h.host.events.click({target:{closest:s=>s==='[data-pin]'?{dataset:{pin:'p23'}}:null}});
 assert.match(h.detailBody.innerHTML,/<h3>同一条街上的长店名23<\/h3>/);
 assert.equal(h.detail.scrollTop,0);
});
