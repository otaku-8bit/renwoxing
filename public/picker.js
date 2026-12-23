import {uiIcon,uiName,zoomMap} from './navigation.js';
import {bindDeviceLocation,locationIcon} from './device-location.js';
import {distanceKm,mergePlaces,movePlace,outsideRange,safePhoto} from '/pick-model.js';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 高德返回的 address 只有街道地址，不含省市；补上省/市/区，便于跨省同名地点辨识。
const placeWhere=p=>{const parts=[p.province,p.city,p.district].filter(Boolean),detail=String(p.address||'').trim();return [...parts.filter((part,i)=>part!==parts[i-1]&&!detail.includes(part)),detail].filter(Boolean).join(' · ')||'地址待核实';};
const names={activity:'景点',coffee:'咖啡',exhibition:'展馆',dinner:'餐厅',walk:'公园'};
// 同一地点在搜索列表、路线图钉和工作台中使用相同图形。
const icon=category=>uiIcon(category||'place');
export function categoryIcon(category){return uiIcon(category||'place','map-glyph');}
let sdkPromise;
/* 安全密钥只跟 JS 专用的那把 Key 成对出现。只填了 Web 服务 Key 时服务端
   不返回 jscode —— 这时千万别设 serviceHost，否则 AMap 会把每个内部请求都
   丢给 /_AMapService 并附一个空 jscode，反而把能出图的地图弄成一片空白。 */
export function loadSDK(config){if(window.AMap)return Promise.resolve(window.AMap);if(sdkPromise)return sdkPromise;if(config.jscodeConfigured)window._AMapSecurityConfig={serviceHost:location.origin+'/_AMapService'};sdkPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://webapi.amap.com/maps?v=2.0&key='+encodeURIComponent(config.key);const timer=setTimeout(()=>reject(Error('地图加载超时，可重试或使用搜索')),12000);script.onload=()=>{clearTimeout(timer);window.AMap?resolve(window.AMap):reject(Error('地图初始化失败'));};script.onerror=()=>{clearTimeout(timer);reject(Error('地图无法连接，可使用搜索选点'));};document.head.append(script);}).catch(e=>{sdkPromise=null;throw e;});return sdkPromise;}
export function createPicker(host,{api,onRadius,hoursHtml,onOrigin}){
 let req,candidates=[],active=null,category='',pane='nearby',center,explore=null,span=10,version=0,detailVersion=0,ready=false,map=null,overlays=[],busy=false,detailBusy=false,detailError='',message='',mapMessage='',cache=new Map(),config=null,overlay=false,originId='',compact=true;
 const $=id=>host.querySelector('#'+id);
 host.innerHTML=`<div class="pick-toolbar"><div class="pick-search"><input id="pick-query" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="pick-suggestion-list" autocomplete="off" maxlength="60" aria-label="搜索游玩地点" placeholder="搜索店铺、景点或地址"><button id="pick-search-button" type="button">搜索</button><div id="pick-suggestions" class="pick-suggestions" hidden><p id="pick-suggestion-status" role="status" aria-live="polite"></p><div id="pick-suggestion-list" role="listbox" aria-label="相关地点"></div></div></div></div>
 <div class="pick-filters" aria-label="地点类型">${[['','全部'],...Object.entries(names)].map(([key,label])=>`<button type="button" data-category="${key}" aria-pressed="${key===''}">${key?icon(key):''}${label}</button>`).join('')}</div>
 <p id="pick-browse-hint" class="pick-browse-hint">点地图上的地点，就设成这一趟的出发地；也可以搜名称，或点上面的分类</p>
 <div class="pick-map-layout"><section class="pick-map-section" aria-label="地图探索"><div class="pick-map-window" id="pick-map-window"><div id="pick-live-map"></div><svg id="pick-live-range" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" hidden><path id="pick-live-range-path" fill="#f27b4714" stroke="#a94728" stroke-width="1.5"/></svg><div id="pick-demo-map" tabindex="0" role="application" aria-label="坐标示意：方向键平移，加减键缩放，回车搜索中心附近"><svg viewBox="0 0 600 600" aria-hidden="true"><circle id="pick-radius-circle" fill="#f27b4719" stroke="#a94728" stroke-width="1.5" stroke-dasharray="5 5"/><g id="pick-demo-grid" stroke="#deded4" fill="none"><path d="M0 300H600M300 0V600"/></g></svg><div id="pick-demo-markers"></div></div><p id="pick-map-label" class="pick-map-label"></p></div>
 <div class="pick-map-tools"><div class="pick-map-controls"><button type="button" id="pick-home">回出发点</button><button type="button" id="pick-locate" class="device-location-button" title="点击后请求设备定位，用于地图展示">${locationIcon}${uiName('locate')}</button><button type="button" id="pick-here" disabled title="先在地图上选择一个地点">所选地点附近</button><button type="button" id="pick-zoom-out" aria-label="${uiName('zoomOut')}">${uiIcon('zoomOut')}</button><button type="button" id="pick-zoom-in" aria-label="${uiName('zoomIn')}">${uiIcon('zoomIn')}</button></div>
 <p id="pick-location-status" class="device-location-status" role="status" aria-live="polite"></p><div class="pick-radius-control"><span class="pick-radius-label">推荐范围</span><button type="button" id="pick-radius-open" class="pick-radius-value" aria-haspopup="dialog" aria-label="推荐范围，点开选择 1 到 50 公里">10 公里以内</button><input id="max-distance" type="hidden" value="10"></div></div><details class="pick-map-note"><summary>${uiIcon('forward','ui-disclosure')}出发位置与地图说明</summary><div><p id="pick-origin-caption" class="pick-caption"></p><p id="pick-map-message" class="pick-caption" role="status"></p><button type="button" id="pick-map-retry" class="text-link" hidden>${uiName('reload')}</button></div></details></section>
 <div class="pick-sidebar"><aside class="pick-side" aria-label="地点详情"><div class="pick-side-heading"><h2 id="pick-panel-title">附近地点</h2><button type="button" id="pick-window-handle" hidden aria-label="拖动地点详情窗口；也可使用方向键移动"><span id="pick-window-title">地点详情</span> ${uiIcon('move')}</button><button type="button" id="pick-panel-expand" aria-expanded="false">展开附近</button><button type="button" id="pick-panel-back" hidden>返回附近</button></div><p id="pick-status" role="status"></p><div id="pick-panel"></div></aside></div></div>
 <div class="pick-wheel" id="pick-wheel" hidden><div class="pick-wheel-box" role="dialog" aria-modal="true" aria-label="选择推荐范围"><p class="pick-wheel-title">推荐范围</p><div class="pick-wheel-drum" id="pick-wheel-drum" tabindex="0" role="listbox" aria-label="1 到 50 公里"></div><div class="pick-wheel-actions"><button type="button" id="pick-wheel-cancel">取消</button><button type="button" id="pick-apply-radius" class="primary">确定</button></div></div></div>`;
 const deviceLocation=bindDeviceLocation({button:$('pick-locate'),status:$('pick-location-status'),getMap:()=>map,isActive:()=>host.getClientRects().length>0,centerOn:(loc)=>centerInView(loc)});
 let floatPosition=null,floatDrag=null;
 const setMessage=text=>{$('pick-status').textContent=text;};
 function animate(element){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;element.getAnimations().forEach(a=>a.cancel());element.animate([{opacity:.4,transform:'translateX(12px)'},{opacity:1,transform:'translateX(0)'}],{duration:220,easing:'cubic-bezier(.16,1,.3,1)'});}
 function dist(p){return p.location?distanceKm(req.origin.location,p.location):null;}
 function out(p){return outsideRange(p,req.origin.location,req.maxDistanceKm);}
// 行程城市之外的地点仍然可选（region 只作召回加权），但必须让用户一眼看出它在哪个城市。
function awayCity(p){if(!req?.city||!p.city)return false;const strip=s=>String(s).replace(/[省市自治区特别行政区]+$/,'');return strip(p.city)!==strip(req.city);}
 function originCaption(){return (req.origin.approximate?'区县参考中心：':'出发位置：')+req.origin.name.replace(/^示例·/,'')+' · 推荐范围为直线半径，范围外地点也可手动加入';}
 function isHere(p){return Boolean(originId&&p.id===originId);}
 /* 「从此出发」：这一页只定一件事 —— 这一趟从哪一处迈出门。
    定完重画：出发图钉挪过去、范围圈重新套住它，再把结果交给页面自己收尾。 */
 function setOrigin(p){
  if(!p?.location)return;
  const next={...p,approximate:false,category:'origin'};
  /* 页面可以拒（比如这一处不在选定的区县里）：说个理由就把话贴在详情上方，地图不动。 */
  const veto=onOrigin?.({...next});
  if(typeof veto==='string'){setMessage(veto);return;}
  if(veto===false)return;
  req.origin=next;originId=p.id;
  center=[...next.location];explore=null;span=req.maxDistanceKm*1.15;
  if(map)map.setCenter(center);
  fitRadius();drawMap();renderPanel();
  $('pick-origin-caption').textContent=originCaption();
 }
 function viewPanel(next){detailVersion++;pane=next;overlay=next!=='nearby';renderPanel();host.querySelector('.pick-side').scrollTop=0;animate($('pick-panel'));}
 function row(p){const d=dist(p),away=awayCity(p),here=isHere(p);return `<article class="pick-place-row"><button type="button" class="pick-place-open" data-open="${escape(p.id)}"><span class="pick-type-art">${icon(p.category)}</span><span><strong>${escape(p.name.replace(/^示例·/,''))}</strong><small class="pick-place-where">${escape(placeWhere(p))}</small><small class="pick-place-meta">${escape(names[p.category]||'地点')} · ${d==null?'位置待补':d.toFixed(1)+' 公里'}${!away&&out(p)?' · 超出推荐范围':''}</small>${away?`<em class="pick-place-away">不在${escape(req.city)}</em>`:''}</span></button><button type="button" class="pick-add" data-origin="${escape(p.id)}" ${here?'disabled':''} aria-label="${here?'已是出发地':'从'+escape(p.name)+'出发'}">${here?'出发地':'从此出发'}</button></article>`;}
 function renderPanel(){
 const floating=overlay;host.querySelector('.pick-side').hidden=!floating;host.querySelector('.pick-side').classList.toggle('is-floating',floating);
 $('pick-window-title').textContent=pane==='detail'?'地点详情':explore?'所选位置附近':'地点搜索';
 $('pick-window-handle').setAttribute('aria-label',pane==='detail'?'拖动地点详情窗口；也可使用方向键移动':'拖动地点结果窗口；也可使用方向键移动');
 $('pick-window-handle').hidden=!floating;$('pick-panel-title').hidden=floating;
 if(floating)requestAnimationFrame(positionFloat);

 const nearbyAnchor=active?.location||explore;$('pick-here').disabled=!nearbyAnchor;$('pick-here').title=nearbyAnchor?'查找所选地点附近的场所':'先在地图上选择一个地点';
 host.querySelector('.pick-side').dataset.overlay=String(overlay);host.querySelector('.pick-side').dataset.pane=pane;host.querySelector('.pick-side').dataset.compact=String(compact);$('pick-panel-expand').hidden=overlay;$('pick-panel-expand').setAttribute('aria-expanded',String(overlay));
 $('pick-panel-back').hidden=pane==='nearby'&&!overlay;$('pick-panel-back').textContent='关闭';$('pick-panel-back').setAttribute('aria-label',pane==='detail'?'关闭地点详情':'关闭地点结果');
 $('pick-panel-title').textContent=pane==='detail'?'地点详情':explore?'此处附近':'出发位置附近';setMessage(pane==='detail'?'':message);
 if(pane==='detail'&&active){
 const p=active,d=dist(p),near=explore&&p.location?distanceKm(explore,p.location):null,photos=(p.photos||[]).filter(x=>safePhoto(x.url));
 $('pick-panel').innerHTML=`<article class="pick-detail"><div class="pick-detail-summary"><div class="pick-detail-photos">${photos.length?photos.map(x=>`<img src="${escape(x.url)}" alt="${escape(x.title||p.name)}" referrerpolicy="no-referrer">`).join(''):`<div class="pick-photo-empty" aria-label="${detailBusy?'正在读取地点照片':'暂无地点照片'}">${icon(p.category)}</div>`}</div><div class="pick-detail-copy"><h3>${escape(p.name.replace(/^示例·/,''))}</h3><p class="pick-detail-type">${escape(p.typeLabel||names[p.category]||'地点')}</p>${hoursHtml(p,req.date)}</div></div><div class="pick-detail-action"><div class="pick-distance"><strong>${d==null?'位置待补':d.toFixed(1)+' 公里'}</strong><span>距${req.origin.approximate?'区县参考中心':'出发位置'} · 直线</span></div><button class="primary" type="button" data-origin="${escape(p.id)}" ${isHere(p)?'disabled':''}>${isHere(p)?'已是出发地':'从此出发'}</button></div><p class="pick-wish"><button type="button" data-wish-collect data-wish-name="${escape(p.name.replace(/^示例·/,''))}" data-wish-city="${escape(p.city||'')}" data-wish-address="${escape(p.address||'')}" data-wish-place-id="${escape(p.id||'')}" data-wish-location="${escape(Array.isArray(p.location)?p.location.join(','):'')}" data-wish-category="${escape(p.category||'')}" data-wish-source="search">存着，改天再去</button></p><button type="button" id="pick-detail-expand" class="text-link pick-detail-expand">详情</button><details class="pick-detail-more"><summary>${uiIcon('forward','ui-disclosure')}地址与更多信息</summary><p>${escape(p.address||'暂无地址')}</p>${near!=null?'<p>距探索点 '+near.toFixed(1)+' 公里</p>':''}<p class="pick-caption">${p.source==='sample'?'示例地点，非真实商家介绍':'地图分类信息 · 非 AI 生成'}</p>${photos.length?'':'<p class="pick-caption">暂无地点照片</p>'}</details>${out(p)?'<p class="pick-range-warning">超出推荐范围，仍可从这儿出发</p><button type="button" id="pick-expand-range">扩大范围以包含这里</button>':''}<p class="pick-caption pick-detail-status" role="status">${detailBusy?'正在补充地点详情…':escape(detailError)}</p>${detailError?'<button type="button" id="pick-detail-retry">重试详情</button>':''}</article>`;
 $('pick-panel').querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{img.replaceWith(Object.assign(document.createElement('p'),{textContent:'照片暂时无法加载'}));},{once:true}));return;
 }
 $('pick-panel').innerHTML=`${busy?'<p class="pick-loading">正在查找地点…</p>':''}<div class="pick-nearby-strip">${candidates.map(row).join('')||(!busy?'<p class="pick-empty">没有匹配地点。试试其他分类、搜索名称，或调整范围。</p>':'')}</div><button type="button" id="pick-retry" class="text-link">刷新附近地点</button>`;
 }
 function render(){if(!req)return;renderPanel();drawMap();}
 function all(){return mergePlaces(active?[...candidates,active]:candidates,[]);}
 function markerContent(p){return `<button type="button" class="pick-pin ${active?.id===p.id?'is-active':''}" data-marker="${escape(p.id)}" aria-label="查看${escape(p.name)}">${icon(p.category)}</button>`;}
 function project(location){const scale=250/span;return [300+(location[0]-center[0])*111.32*Math.cos(center[1]*Math.PI/180)*scale,300-(location[1]-center[1])*111.32*scale];}
 function unproject(x,y){return [center[0]+(x-300)*span/250/(111.32*Math.cos(center[1]*Math.PI/180)),center[1]-(y-300)*span/250/111.32];}
 function drawLiveRange(){
 if(!map||!req)return;
 // Draw in a pointer-transparent DOM layer: a native Circle intercepts POI hits,
 // even with bubbling enabled (it forwards map clicks, not native hotspot hits).
 const points=[],rad=Math.PI/180,lat=req.origin.location[1]*rad,lng=req.origin.location[0]*rad,arc=req.maxDistanceKm/6371;
 for(let i=0;i<=96;i++){
 const bearing=i*2*Math.PI/96;
 const phi=Math.asin(Math.sin(lat)*Math.cos(arc)+Math.cos(lat)*Math.sin(arc)*Math.cos(bearing));
 const lambda=lng+Math.atan2(Math.sin(bearing)*Math.sin(arc)*Math.cos(lat),Math.cos(arc)-Math.sin(lat)*Math.sin(phi));
 const pixel=map.lngLatToContainer([lambda/rad,phi/rad]);points.push(`${i?'L':'M'}${pixel.x},${pixel.y}`);
 }
 $('pick-live-range-path').setAttribute('d',points.join(' ')+' Z');$('pick-live-range').removeAttribute('hidden');
 }
 function drawMap(){
 if(!req)return;
 if(map){map.remove(overlays);overlays=[];const A=window.AMap;
 drawLiveRange();
 overlays.push(new A.Marker({position:req.origin.location,content:'<span class="pick-origin-pin">出发</span>',offset:new A.Pixel(-18,-12)}));
 if(explore)overlays.push(new A.Marker({position:explore,content:'<span class="pick-explore-dot"></span>',offset:new A.Pixel(-7,-7)}));
 for(const p of all().filter(p=>p.location)){const node=document.createElement('div');node.innerHTML=markerContent(p);node.firstElementChild.addEventListener('click',e=>{e.stopPropagation();select(p,{fromMarker:true});});overlays.push(new A.Marker({position:p.location,content:node,offset:new A.Pixel(-18,-18),zIndex:active?.id===p.id?200:100}));}map.add(overlays);return;
 }
 const pos=project(req.origin.location),circle=$('pick-radius-circle');circle.setAttribute('cx',pos[0]);circle.setAttribute('cy',pos[1]);circle.setAttribute('r',req.maxDistanceKm*250/span);
 let html=`<span class="pick-origin-pin" style="left:${pos[0]/6}%;top:${pos[1]/6}%">出发</span>`;
 if(explore){const q=project(explore);html+=`<span class="pick-explore-dot" style="left:${q[0]/6}%;top:${q[1]/6}%"></span>`;}
 for(const p of all().filter(p=>p.location)){const [x,y]=project(p.location);html+=`<div class="pick-pin-position" style="left:${x/6}%;top:${y/6}%">${markerContent(p)}</div>`;}$('pick-demo-markers').innerHTML=html;
 }
 async function setupMap(){if(ready)return;ready=true;$('pick-map-retry').hidden=true;
 try{config=config||await api('/api/map-config');if(!config.enabled){mapMessage='尚未连接地图：当前仅为坐标示意，无真实街道。可拖动、缩放并用搜索选点。';return;}
 const A=await loadSDK(config);map=new A.Map($('pick-live-map'),{center:req.origin.location,zoom:14,features:['bg','point','road','building'],showLabel:true,isHotspot:true,viewMode:'2D',mapStyle:'amap://styles/normal'});$('pick-demo-map').hidden=true;
 for(const event of ['mapmove','zoomchange','resize','complete']){map.on(event,drawLiveRange);map.on(event,positionFloat);}
 // 地图就绪后按活动半径定一次默认缩放（此后完全交给用户，不再自动改）。
 map.on('complete',()=>{if(!radiusFitted)fitRadius();});
 // Native POI labels are rendered by the basemap, not a paged search result.
 let hotspotAt=0;
 map.on('click',e=>{if(Date.now()-hotspotAt<300)return;closeSuggestions();explore=[e.lnglat.lng,e.lnglat.lat];active=null;detailVersion++;overlay=false;pane='nearby';render();});
 map.on('hotspotclick',e=>{
 hotspotAt=Date.now();closeSuggestions();
 const lng=Number(e.lnglat?.lng??e.lnglat?.getLng?.()),lat=Number(e.lnglat?.lat??e.lnglat?.getLat?.());
 if(!e.id||!e.name||!Number.isFinite(lng)||!Number.isFinite(lat))return;
 explore=null;select({id:String(e.id),name:String(e.name),location:[lng,lat],source:'amap'}, {fromMarker:true});
 });
 mapMessage='高德原生地点随缩放显示；点击地点查看详情。点空白处后，可按「所选地点附近」查询。';drawMap();
 }catch(e){ready=false;mapMessage=e.message;$('pick-map-retry').hidden=false;}finally{$('pick-map-message').textContent=mapMessage;$('pick-map-label').textContent=map?'':'坐标示意 · 非真实地图';}
 }
 // Suggestions share the search cache, but never replace map results while typing.
 let suggestTimer,suggestVersion=0,suggestions=[],suggestIndex=-1,composing=false;
 const searchURL=query=>'/api/search?q='+encodeURIComponent(query)+'&city='+encodeURIComponent(req.city)+(req.region?.district?.adcode?'&district='+encodeURIComponent(req.region.district.adcode):'');
 function closeSuggestions(){clearTimeout(suggestTimer);suggestVersion++;suggestions=[];suggestIndex=-1;$('pick-suggestions').hidden=true;$('pick-query').setAttribute('aria-expanded','false');$('pick-query').removeAttribute('aria-activedescendant');}
 function showSuggestions(text){$('pick-suggestions').hidden=false;$('pick-query').setAttribute('aria-expanded','true');$('pick-suggestion-status').textContent=text;}
 function renderSuggestions(){
 $('pick-suggestion-list').innerHTML=suggestions.map((p,i)=>{
 const d=dist(p),address=placeWhere(p);
 return `<button type="button" role="option" id="pick-suggestion-${i}" data-suggestion="${i}" aria-selected="${i===suggestIndex}"><span class="pick-suggestion-icon">${icon(p.category)}</span><span class="pick-suggestion-copy"><strong>${escape(p.name.replace(/^示例·/,''))}</strong><small>${escape(address||'地址待核实')}</small></span><span class="pick-suggestion-distance">${d==null?'':d.toFixed(1)+' 公里'}<small>${d==null?'':'直线'}</small></span></button>`;
 }).join('');
 }
 async function loadSuggestions(query,n){
 const url=searchURL(query);
 try{
 const data=cache.get(url)||await api(url);
 if(n!==suggestVersion||query!==$('pick-query').value.trim())return;
 cache.set(url,data);if(cache.size>40)cache.delete(cache.keys().next().value);
 suggestions=[...new Map((data.items||[]).filter(p=>p.id&&p.location).map(p=>[p.id,p])).values()].slice(0,6);
 renderSuggestions();showSuggestions((data.mode==='sample'?'示例地点 · ':'')+(suggestions.length?'相关地点 · 优先 '+req.city+'，也可选其他城市':'没有找到相关地点，试试完整名称或其他关键词'));
 }catch(e){if(n!==suggestVersion)return;showSuggestions('地点查询失败：'+e.message+'。可点击搜索重试。');}
 }
 function suggest(){
 closeSuggestions();if(composing||!req)return;
 const query=$('pick-query').value.trim();if(!query)return;
 const n=suggestVersion;renderSuggestions();showSuggestions('正在查找相关地点…');
 suggestTimer=setTimeout(()=>loadSuggestions(query,n),450);
 }
 function chooseSuggestion(index){
 const p=suggestions[index];if(!p)return;
 closeSuggestions();$('pick-query').value=p.name.replace(/^示例·/,'');explore=null;
 if(map)map.panTo(p.location);else center=[...p.location];
 select(p,{fromMarker:true});
 }
 $('pick-suggestion-list').addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')e.preventDefault();});
 host.addEventListener('focusout',e=>{if(e.target===$('pick-query')&&!$('pick-suggestions').contains(e.relatedTarget))closeSuggestions();});
 async function discover(search=false){if(!req)return;closeSuggestions();
 // Validate before touching the current results, selection or exploration anchor.
 const query=$('pick-query').value.trim();
 if(search&&!query){setMessage('请输入地点名称，当前地点已保留。');$('pick-query').setCustomValidity?.('请输入地点名称');$('pick-query').reportValidity?.();return;}
 $('pick-query').setCustomValidity?.('');
 if(search){explore=null;overlay=true;}
 const n=++version;detailVersion++;active=null;detailBusy=false;pane='nearby';busy=true;message='';render();
 const around=explore||req.origin.location;
 const url=search?searchURL(query):'/api/nearby?location='+around.join(',')+'&radius='+(explore?Math.min(2,req.maxDistanceKm):req.maxDistanceKm)+'&category='+category;
 try{const data=cache.has(url)?cache.get(url):await api(url);if(n!==version)return;cache.set(url,data);if(cache.size>40)cache.delete(cache.keys().next().value);
 candidates=data.items.filter(p=>p.location&&p.id!==req.origin.id).map(p=>({...p,distanceKm:dist(p)})).filter(p=>search||!out(p));
 message=(data.mode==='sample'?'示例地点，非真实推荐。':'')+(search?`搜索结果 · 每行标出所在城市，跨城市也能加入。${candidates.length&&candidates.every(p=>awayCity(p))?`这些地点都在${req.city}之外；要换省市，先关掉这张地图，在「地点」里改活动区域。`:''}`:explore?'距探索点 '+Math.min(2,req.maxDistanceKm)+' 公里内，且位于推荐范围内。':'按地图服务返回的候选展示，非全部地点。');
 }catch(e){if(n!==version)return;message=e.message+(candidates.length?'。已保留上次地点，可重试或修改搜索。':'，可重试或改用搜索。');}finally{if(n===version){busy=false;render();animate($('pick-panel'));}}
 }
 function refreshBrowse(){if(config?.enabled&&!category){++version;++detailVersion;candidates=[];active=null;busy=false;overlay=false;pane='nearby';render();}else discover();}
 function queryAt(point){overlay=true;explore=point;discover();}
 async function select(p,{fromMarker=false}={}){++version;busy=false;const n=++detailVersion;active={...p};pane=fromMarker?'detail':'nearby';overlay=true;compact=true;host.querySelector('.pick-side').scrollTop=0;detailError='';detailBusy=fromMarker&&p.source!=='manual'&&p.source!=='sample';render();animate($('pick-panel'));
 if(!fromMarker&&p.location){if(map)centerInView(p.location);else{const q=project(p.location);if(Math.hypot(q[0]-300,q[1]-300)>240){center=[...p.location];drawMap();}}}
 if(!detailBusy)return;try{const url='/api/place-detail?id='+encodeURIComponent(p.id),data=cache.get(url)||await api(url);if(n!==detailVersion)return;cache.set(url,data);active={...p,...data.item,category:data.item.category||p.category};}catch(e){if(n===detailVersion)detailError='详情暂时无法读取：'+e.message;}finally{if(n===detailVersion){detailBusy=false;renderPanel();}}
 }
 let radiusFitted=false;
 // 圆形窗口里要看到**完整**的活动范围 —— 默认缩放不再写死，而是按半径自适应。
 // 原来写死 zoom 14：430px 的圆窗在这个纬度只有约 4 km 视野，而默认半径是 10 km，
 // 半径圈整个落在窗外，看起来就像"根本没有范围"。
 function fitRadius(){
  if(!map||!req||!req.origin||!req.origin.location)return;
  const radius=Math.max(1,Number(req.maxDistanceKm)||10);
  try{map.setFitView([new window.AMap.Circle({center:req.origin.location,radius:radius*1000})],false,[26,26,26,26]);}
  catch{centerInView(req.origin.location);}
  radiusFitted=true;
 }
 function changeRadius(value){const radius=Number(value);if(!Number.isFinite(radius)||radius<1||radius>50){setMessage('范围要在 1～50 公里之间');return;}paintRadius(radius);req.maxDistanceKm=radius;onRadius(radius);span=radius*1.15;center=[...req.origin.location];explore=null;drawMap();fitRadius();refreshBrowse();}
 function zoom(amount){zoomMap(map,amount,factor=>{span=Math.max(.1,Math.min(100,span*factor));drawMap();});}

 host.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-suggestion')){chooseSuggestion(Number(b.dataset.suggestion));return;}
 const p=all().find(p=>p.id===(b.dataset.open||b.dataset.marker||b.dataset.origin));if(b.dataset.open||b.dataset.marker){if(p)select(p,{fromMarker:!!b.dataset.marker});return;}if(b.dataset.origin){if(p)setOrigin(p);return;}
 if(b.hasAttribute('data-category')){const selected=new Set(category.split('|').filter(Boolean)),key=b.dataset.category;if(!key)selected.clear();else if(selected.has(key))selected.delete(key);else selected.add(key);category=[...selected].sort().join('|');host.querySelectorAll('[data-category]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.category?selected.has(x.dataset.category):!selected.size)));refreshBrowse();}
 if(b.id==='pick-panel-expand'){overlay=true;renderPanel();animate($('pick-panel'));}
 if(b.id==='pick-panel-back'){const closing=pane==='detail';viewPanel('nearby');if(closing)focusActiveMarker();}
 if(b.id==='pick-search-button')discover(true);
 if(b.id==='pick-retry')discover();
 if(b.id==='pick-detail-retry'&&active)select(active,{fromMarker:true});
 if(b.id==='pick-detail-expand'){compact=false;renderPanel();animate($('pick-panel'));return;}
 if(b.id==='pick-radius-open'){openWheel();return;}
 if(b.id==='pick-wheel-cancel'){closeWheel();return;}
 if(b.id==='pick-apply-radius'){closeWheel();changeRadius($('max-distance').value);}
 if(b.id==='pick-expand-range'&&active){const r=Math.ceil(dist(active));if(r>50)setMessage('该地点超过 50 公里，请修改活动区域。');else changeRadius(r);}
 if(b.id==='pick-home'){center=[...req.origin.location];span=req.maxDistanceKm*1.15;explore=null;if(map)fitRadius();drawMap();refreshBrowse();}
 if(b.id==='pick-here'){const point=active?.location||explore;if(point)queryAt([...point]);}
 if(b.id==='pick-zoom-in')zoom(1);if(b.id==='pick-zoom-out')zoom(-1);
 if(b.id==='pick-map-retry')setupMap();
 });
 $('pick-query').addEventListener('input',()=>{$('pick-query').setCustomValidity('');suggest();});
 $('pick-query').addEventListener('compositionstart',()=>{composing=true;closeSuggestions();});
 $('pick-query').addEventListener('compositionend',()=>{composing=false;suggest();});
 $('pick-query').addEventListener('focus',()=>{if($('pick-query').value.trim())suggest();});
 $('pick-query').addEventListener('keydown',e=>{
 if(e.isComposing||composing)return;
 if(e.key==='Escape'&&!$('pick-suggestions').hidden){e.preventDefault();e.stopPropagation();closeSuggestions();return;}
 if(['ArrowDown','ArrowUp'].includes(e.key)&&suggestions.length){
 e.preventDefault();suggestIndex=(suggestIndex+(e.key==='ArrowDown'?1:suggestIndex<0?0:-1)+suggestions.length)%suggestions.length;
 renderSuggestions();$('pick-query').setAttribute('aria-activedescendant','pick-suggestion-'+suggestIndex);$('pick-suggestion-'+suggestIndex)?.scrollIntoView?.({block:'nearest'});return;
 }
 if(e.key==='Enter'){e.preventDefault();if(suggestIndex>=0)chooseSuggestion(suggestIndex);else discover(true);}
 });
 /* 推荐范围用滚轮选，不再让人在手机上敲数字再点一次「应用」——
     那个数字框和按钮正好被底栏压着，而且 1 到 50 一格格滚比打字快得多。 */
 const WHEEL_ITEM=44,drum=$('pick-wheel-drum');
 drum.innerHTML=Array.from({length:50},(_,i)=>`<button type="button" class="pick-wheel-item" role="option" data-km="${i+1}" aria-selected="false">${i+1}</button>`).join('');
 let wheelOpen=false,wheelTimer=0;
 function paintRadius(value){const km=Math.min(50,Math.max(1,Math.round(Number(value)||10)));$('max-distance').value=String(km);$('pick-radius-open').textContent=km+' 公里以内';drum.querySelectorAll('.pick-wheel-item').forEach(el=>el.setAttribute('aria-selected',String(Number(el.dataset.km)===km)));return km;}
 function wheelIndex(){return Math.min(50,Math.max(1,Math.round((drum.scrollTop||0)/WHEEL_ITEM)+1));}
 function openWheel(){const km=paintRadius($('max-distance').value);wheelOpen=true;$('pick-wheel').hidden=false;drum.scrollTop=(km-1)*WHEEL_ITEM;requestAnimationFrame(()=>{drum.scrollTop=(km-1)*WHEEL_ITEM;drum.focus?.({preventScroll:true});});}
 function closeWheel(){clearTimeout(wheelTimer);wheelOpen=false;$('pick-wheel').hidden=true;}
 drum.addEventListener('scroll',()=>{if(!wheelOpen)return;clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>paintRadius(wheelIndex()),40);});
 drum.addEventListener('click',e=>{const item=e.target.closest?.('.pick-wheel-item');if(item)drum.scrollTo?.({top:(Number(item.dataset.km)-1)*WHEEL_ITEM,behavior:'smooth'});});
 drum.addEventListener('keydown',e=>{if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;e.preventDefault();const km=paintRadius(wheelIndex()+(e.key==='ArrowDown'?1:-1));drum.scrollTop=(km-1)*WHEEL_ITEM;});
 $('pick-wheel').addEventListener('click',e=>{if(e.target.id==='pick-wheel')closeWheel();});

 function focusActiveMarker(){[...host.querySelectorAll('[data-marker]')].find(el=>el.dataset.marker===active?.id)?.focus({preventScroll:true});}
 // 窄屏下 CSS 会把浮层还原成正常排版（position 不是 fixed），这时 --float-* 无效、拖拽也该停手。
 function panelFloats(){const panel=host.querySelector('.pick-side');return !!panel&&typeof getComputedStyle==='function'&&getComputedStyle(panel).position==='fixed';}
 /* 手机上详情卡是「气泡」：绝对定位在地图容器里、贴着被点的那一处。
   原来它贴在容器底边，高度再被截一刀，「从此出发」正好落在看不见的地方。 */
 function panelIsBubble(){const panel=host.querySelector('.pick-side');return !!panel&&typeof getComputedStyle==='function'&&getComputedStyle(panel).position==='absolute';}
 function bubbleAnchor(){
  const win=$('pick-map-window');
  if(!win||!active?.location||typeof win.getBoundingClientRect!=='function')return null;
  const wr=win.getBoundingClientRect();
  if(!wr.width||!wr.height)return null;
  if(map&&typeof map.lngLatToContainer==='function'){const px=map.lngLatToContainer(active.location);if(px&&Number.isFinite(px.x))return {x:wr.left+px.x,y:wr.top+px.y};}
  const q=project(active.location);return {x:wr.left+q[0]/600*wr.width,y:wr.top+q[1]/600*wr.height};
 }
 function positionBubble(panel){
  const win=$('pick-map-window'),layout=host.querySelector('.pick-map-layout'),anchor=bubbleAnchor();
  if(!win||!layout||!anchor||typeof layout.getBoundingClientRect!=='function')return;
  const wr=win.getBoundingClientRect(),lr=layout.getBoundingClientRect();
  if(!lr.width||wr.width<80)return;
  /* 卡片宽度跟着圆形地图收：小屏上地图只有 190px，270px 的卡片会整个溢出容器。 */
  const w=Math.max(160,Math.min(272,wr.width-16));
  panel.style.setProperty('--pop-w',w+'px');
  const rect=panel.getBoundingClientRect();
  const h=rect.height||Math.min(240,wr.height*.6);
  const viewH=Number(globalThis.innerHeight)||0;
  /* 优先落在点位的正下方 —— 上边缘只到地图窗口顶，下边缘可以溢出圆、压到工具条上，
     这样窄的紧凑气泡就能紧挨着点位、还留出大半张地图。下方真放不下才翻到上方。 */
  const section=host.querySelector('.pick-map-section');
  const secBottom=section&&typeof section.getBoundingClientRect==='function'?section.getBoundingClientRect().bottom:wr.bottom;
  const minY=wr.top-lr.top+8,maxY=Math.max(minY+h,Math.min(secBottom,viewH||secBottom)-lr.top-8);
  let top,below;
  {
    const belowY=anchor.y-lr.top+12,aboveY=anchor.y-lr.top-h-12;
    if(belowY+h<=maxY){top=belowY;below=true;}
    else if(aboveY>=minY){top=aboveY;below=false;}
    else{top=Math.max(minY,Math.min(anchor.y-lr.top-h/2,maxY-h));below=top>=anchor.y-lr.top;}
  }
  const minX=wr.left-lr.left+8,maxX=wr.right-lr.left-8;
  const cx=Math.min(Math.max(anchor.x-lr.left,Math.min(minX+w/2,maxX-w/2)),Math.max(minX+w/2,maxX-w/2));
  panel.style.setProperty('--pop-x',cx+'px');
  panel.style.setProperty('--pop-y',Math.max(8,top)+'px');
  panel.dataset.pop=below?'below':'above';
 }
 function positionFloat(){
  if(!overlay)return;
  const panel=host.querySelector('.pick-side');
  if(!panel)return;
  if(panelIsBubble()){positionBubble(panel);return;}
  if(!panelFloats())return;
  const rect=panel.getBoundingClientRect(),mapRect=$('pick-map-window').getBoundingClientRect();
 const edge=12,maxX=Math.max(edge,innerWidth-rect.width-edge),maxY=Math.max(edge,innerHeight-rect.height-edge);
 if(!floatPosition)floatPosition={x:mapRect.right+12<=maxX?mapRect.right+12:maxX,y:Math.max(edge,mapRect.top+32)};
 floatPosition.x=Math.max(edge,Math.min(maxX,floatPosition.x));floatPosition.y=Math.max(edge,Math.min(maxY,floatPosition.y));
 panel.style.setProperty('--float-x',floatPosition.x+'px');panel.style.setProperty('--float-y',floatPosition.y+'px');
 }
 // 选中地点之后侧栏会变成浮层（.pick-side.is-floating：position:fixed、312px、z-index 40）——
 // 小地图本来就不大，浮层常常正好压在容器正中，setCenter 按容器居中等于把目标藏到浮层底下。
 // 这里取「地图窗口 − 浮层」剩下的最大一块当可见区，反算地图该有的中心。
 // 算法与行程地图（journey-map.js 的 visibleCenter/centerFor）同一套：Web Mercator，世界像素 = 256 × 2^zoom。
 // 选点页只 setCenter 不改缩放，所以没有「缩放动画读到旧 zoom」那个坑。
 const PICK_TILE=256;
 const pickMercX=lng=>(lng+180)/360, pickMercY=lat=>(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2;
 const pickUnMercX=x=>x*360-180, pickUnMercY=y=>180/Math.PI*Math.atan(Math.sinh(Math.PI*(1-2*y)));
 function pickFrame(){
  const el=typeof map?.getContainer==='function'?map.getContainer():null;
  const r=el&&typeof el.getBoundingClientRect==='function'?el.getBoundingClientRect():null;
  if(!r||!r.width||!r.height)return null;
  return {left:r.left,top:r.top,w:r.width,h:r.height};
 }
 function pickObstacle(){
  const side=host.querySelector('.pick-side');
  if(!side||side.hidden||typeof side.getBoundingClientRect!=='function')return null;
  if(typeof side.classList?.contains==='function'&&!side.classList.contains('is-floating'))return null;
  const r=side.getBoundingClientRect();
  if(!r.width||!r.height)return null;
  return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};
 }
 // 容器被障碍切成左/右/上/下四块，取面积最大（且 >40px）那块的中心当「正中间」。
 function pickVisibleCenter(frame,ob){
  if(!ob||!(ob.right>frame.left&&ob.left<frame.left+frame.w&&ob.bottom>frame.top&&ob.top<frame.top+frame.h))return {x:frame.w/2,y:frame.h/2};
  const x1=Math.max(0,Math.max(frame.left,ob.left)-frame.left),x2=Math.min(frame.w,Math.min(frame.left+frame.w,ob.right)-frame.left);
  const y1=Math.max(0,Math.max(frame.top,ob.top)-frame.top),y2=Math.min(frame.h,Math.min(frame.top+frame.h,ob.bottom)-frame.top);
  const zones=[{x:x1/2,y:frame.h/2,w:x1,h:frame.h},{x:x2+(frame.w-x2)/2,y:frame.h/2,w:frame.w-x2,h:frame.h},{x:frame.w/2,y:y1/2,w:frame.w,h:y1},{x:frame.w/2,y:y2+(frame.h-y2)/2,w:frame.w,h:frame.h-y2}]
   .filter(z=>z.w>40&&z.h>40).sort((a,b)=>(b.w*b.h-a.w*a.h)||(Math.hypot(a.x-frame.w/2,a.y-frame.h/2)-Math.hypot(b.x-frame.w/2,b.y-frame.h/2)));
  return zones[0]||{x:frame.w/2,y:frame.h/2};
 }
 function centerInView(location){
  if(!map||!location)return;
  const frame=pickFrame();
  if(!frame){map.setCenter(location);return;}
  if(overlay)positionFloat();                 // 浮层刚显示，先把位置落定再量，否则读到的是默认位置
  const want=pickVisibleCenter(frame,pickObstacle());
  const z=Number(typeof map.getZoom==='function'?map.getZoom():0)||14;
  const scale=PICK_TILE*Math.pow(2,z);
  const px=pickMercX(Number(location[0]))*scale+frame.w/2-want.x, py=pickMercY(Number(location[1]))*scale+frame.h/2-want.y;
  map.setCenter([pickUnMercX(px/scale),pickUnMercY(py/scale)]);
 }
 host.addEventListener('pointerdown',e=>{
  if(!overlay||!e.target.closest('#pick-window-handle')||e.button!==0||!panelFloats())return;
 e.preventDefault();positionFloat();floatDrag={id:e.pointerId,x:e.clientX,y:e.clientY,start:{...floatPosition}};host.setPointerCapture(e.pointerId);host.querySelector('.pick-side').classList.add('is-moving');
 });
 host.addEventListener('pointermove',e=>{if(!floatDrag||e.pointerId!==floatDrag.id)return;floatPosition={x:floatDrag.start.x+e.clientX-floatDrag.x,y:floatDrag.start.y+e.clientY-floatDrag.y};positionFloat();});
 function finishFloat(e){if(!floatDrag||e.pointerId!==floatDrag.id)return;floatDrag=null;host.querySelector('.pick-side').classList.remove('is-moving');if(host.hasPointerCapture(e.pointerId))host.releasePointerCapture(e.pointerId);}
 host.addEventListener('pointerup',finishFloat);host.addEventListener('pointercancel',finishFloat);host.addEventListener('lostpointercapture',finishFloat);
 host.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&wheelOpen){e.preventDefault();e.stopPropagation();closeWheel();return;}
 if(!overlay)return;
 if(e.key==='Escape'){e.preventDefault();viewPanel('nearby');focusActiveMarker();return;}
 if(e.target.id!=='pick-window-handle'||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
 e.preventDefault();positionFloat();floatPosition.x+=e.key==='ArrowLeft'?-20:e.key==='ArrowRight'?20:0;floatPosition.y+=e.key==='ArrowUp'?-20:e.key==='ArrowDown'?20:0;positionFloat();
 });
 globalThis.addEventListener?.('resize',()=>{if(overlay)positionFloat();});
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(overlay)positionFloat();}).observe(host.querySelector('.pick-side'));

 const demo=$('pick-demo-map');let drag;
 demo.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;drag={x:e.clientX,y:e.clientY,center:[...center],moved:false};demo.setPointerCapture(e.pointerId);});
 demo.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.moved ||=Math.hypot(dx,dy)>5;const scale=600/demo.clientWidth;center=[drag.center[0]-dx*scale*span/250/(111.32*Math.cos(drag.center[1]*Math.PI/180)),drag.center[1]+dy*scale*span/250/111.32];drawMap();});
 demo.addEventListener('pointerup',e=>{if(!drag)return;if(!drag.moved){const r=demo.getBoundingClientRect();queryAt(unproject((e.clientX-r.left)*600/r.width,(e.clientY-r.top)*600/r.height));}drag=null;});demo.addEventListener('pointercancel',()=>{drag=null;});
 demo.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1:-1);},{passive:false});
 demo.addEventListener('keydown',e=>{if(e.target!==demo)return;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','Enter'].includes(e.key)){e.preventDefault();if(e.key==='Enter')queryAt(center);else if(e.key==='+'||e.key==='-')zoom(e.key==='+'?1:-1);else{center=[center[0]+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)*span/400,center[1]+(e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0)*span/400];drawMap();}}});
 return {open(request,fixtures){closeSuggestions();composing=false;closeWheel();deviceLocation.reset();req=request;req.maxDistanceKm=Number(req.maxDistanceKm)||10;floatPosition=null;originId=req.origin&&!req.origin.approximate?req.origin.id:'';candidates=[];message='';$('pick-query').value='';center=[...req.origin.location];span=req.maxDistanceKm*1.15;explore=null;active=null;overlay=false;pane='nearby';busy=false;detailBusy=false;category='';host.querySelectorAll('[data-category]').forEach(x=>x.setAttribute('aria-pressed',String(!x.dataset.category)));++detailVersion;++version;paintRadius(req.maxDistanceKm);$('pick-origin-caption').textContent=originCaption();render();const opening=version,mapReady=setupMap();if(map)map.setCenter(center);if(fixtures){candidates=fixtures;message='只读示例地点';render();}else mapReady.then(()=>{if(opening===version&&!config?.enabled)discover();});},preview(mode){if(mode==='detail'&&candidates[0])select(candidates[0],{fromMarker:true});},refresh:render};
}
