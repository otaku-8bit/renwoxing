import {uiIcon,uiName,zoomMap} from './navigation.js';
import {distanceKm,safePhoto} from '/pick-model.js';
import {bindDeviceLocation,locationIcon} from './device-location.js';
import {loadSDK,categoryIcon} from './picker.js';
import {layoutMapLabels} from './map-layout.js';
import {filmPanel,bindFilmPanel} from './film.js';
const colors=['#285e50','#3e6a77','#726092','#9b6f22','#356c93','#945766','#516938'];
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let mapToolsInstance=0;
export function createJourneyMap(host,{api,onSelect,onPreview,onAdd,canAdd=()=>true,onFit,getPanelRect,getMinPanelHeight,panelEl}){
 let map,overlays=[],plan,date=null,center=[113.33,23.13],span=5,ready=false,failed=false,stamp=0,drag=null;
 /* 影视取景地图层：默认关。关了就是一个字节都不请求，也不在地图上多一个点 ——
    地图首先是用来排行程的，彩蛋不能挤在动线上。 */
 let filmOn=false,filmPoints=[],filmLoaded=false,filmBusy=false,filmBubble=null;
 const toolsId=`wb-map-tools-panel-${++mapToolsInstance}`;
 host.innerHTML=`<div class="wb-live-map"></div><div class="wb-schematic" tabindex="0" role="application" aria-label="行程坐标示意图，方向键平移，加减键缩放"><svg viewBox="0 0 1000 700" preserveAspectRatio="none"></svg></div>
 <div class="wb-map-tools">
  <button type="button" data-map-tools-toggle aria-expanded="false" aria-controls="${toolsId}" aria-label="${uiName('mapTools')}" title="${uiName('mapTools')}">${uiIcon('mapTools')}<span class="wb-map-tools-film-state" hidden>影视已开</span><span class="wb-map-tools-error-state" aria-hidden="true" hidden></span></button>
  <div class="wb-map-tools-panel" id="${toolsId}" aria-hidden="true" inert>
   <button type="button" data-locate class="device-location-button" title="点击后请求设备定位，用于地图展示"><span class="wb-map-action-icon" aria-hidden="true">${locationIcon}</span><span class="wb-map-action-label">${uiName('locate')}</span></button>
   <button type="button" data-fit><span class="wb-map-action-icon" aria-hidden="true">${uiIcon('fit')}</span><span class="wb-map-action-label">${uiName('fit')}</span></button>
   <button type="button" data-zoom="1" aria-label="${uiName('zoomIn')}"><span class="wb-map-action-icon" aria-hidden="true">${uiIcon('zoomIn')}</span><span class="wb-map-action-label">${uiName('zoomIn')}</span></button>
   <button type="button" data-zoom="-1" aria-label="${uiName('zoomOut')}"><span class="wb-map-action-icon" aria-hidden="true">${uiIcon('zoomOut')}</span><span class="wb-map-action-label">${uiName('zoomOut')}</span></button>
   <button type="button" data-layer="film" aria-pressed="false" aria-label="影视取景地图层" hidden><span class="wb-map-action-icon" aria-hidden="true">${uiIcon('film')}</span><span class="wb-map-action-label">${uiName('film')}</span></button>
  </div>
 </div><p class="wb-location-status device-location-status" role="status" aria-live="polite"></p><p class="wb-map-source" role="status">正在加载地图…</p><button type="button" class="wb-film-bubble" hidden></button><aside class="wb-poi-detail" aria-label="地点详情" hidden><header><h2>地点详情</h2><button type="button" data-poi-close aria-label="关闭地点详情" data-ui-dismiss>${uiIcon('close')}</button></header><div class="wb-poi-body" aria-live="polite"></div></aside>`;
 const canvas=host.querySelector('.wb-schematic'),liveBox=host.querySelector('.wb-live-map'),svg=canvas.querySelector('svg'),status=host.querySelector('.wb-map-source');
 const tools=host.querySelector('.wb-map-tools'),toolsToggle=host.querySelector('[data-map-tools-toggle]'),toolsPanel=host.querySelector('.wb-map-tools-panel'),filmState=host.querySelector('.wb-map-tools-film-state'),errorState=host.querySelector('.wb-map-tools-error-state');
 function toolsOpen(){return toolsToggle.getAttribute('aria-expanded')==='true';}
 function setTools(open,{focus=false,externalPointer=false}={}){
  const changed=open!==toolsOpen();
  if(!open&&toolsPanel.contains(document.activeElement)){
   if(externalPointer||!host.getClientRects().length)document.activeElement?.blur?.();else toolsToggle.focus?.({preventScroll:true});
  }
  toolsToggle.setAttribute('aria-expanded',String(open));toolsPanel.inert=!open;toolsPanel.setAttribute('aria-hidden',String(!open));
  if(changed){if(open)toolsPanel.scrollTop=0;placeCredit();}
  if(focus&&host.getClientRects().length)toolsToggle.focus?.({preventScroll:true});
 }
 function showFilmState(){filmState.hidden=!filmOn;errorState.hidden=retry.hidden;toolsToggle.setAttribute('aria-label',['地图工具',filmOn?'影视取景地图层已开启':'',!retry.hidden?'地图需要重新加载':''].filter(Boolean).join('，'));}
 toolsToggle.addEventListener('click',()=>setTools(!toolsOpen()));
 toolsPanel.addEventListener('transitionend',e=>{if(e.target===toolsPanel&&e.propertyName==='visibility')placeCredit();});
 function dismissToolsOutside(event){
  if(toolsOpen()&&!tools.contains(event.target))setTools(false,{externalPointer:event.type==='pointerdown'});
 }
 document.addEventListener('pointerdown',dismissToolsOutside);
 document.addEventListener('focusin',dismissToolsOutside);
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!toolsOpen())return;
  if(!host.getClientRects().length){setTools(false);return;}
  event.preventDefault();event.stopPropagation();setTools(false,{focus:true});
 });
 const retry=document.createElement('button');retry.type='button';retry.innerHTML=`<span class="wb-map-action-icon" aria-hidden="true">${uiIcon('reload')}</span><span class="wb-map-action-label">${uiName('reload')}</span>`;retry.setAttribute('data-map-retry','');retry.hidden=true;toolsPanel.append(retry);
 const detail=host.querySelector('.wb-poi-detail'),detailBody=host.querySelector('.wb-poi-body');
 // 地图服务会把「logo + 版权（含审图号 GS…）」两个标识固定在容器左下角，并且自带 z-index 160 ——
 // 底部行程面板挡不住它们，反过来是它们压在面板文字上（窄屏时尤其明显）。
 // 这两个标识是合规要求、必须始终可见，所以**绝不隐藏**：只在被面板盖住时，把它们顶到面板上沿之上。
 // 只改 bottom，left 保持地图服务的原值，所以版权行的右边界始终稳定，可用来判断是否真的被压住。
 const headingCopy=host.parentElement.querySelector('.wb-heading-copy'),locationStatus=host.querySelector('.wb-location-status');
 let creditLogo=null,creditCopy=null,creditValue=null,creditFrame=0;
 function placeCredit(){
  creditLogo=creditLogo?.isConnected?creditLogo:host.querySelector('.amap-logo');
  creditCopy=creditCopy?.isConnected?creditCopy:host.querySelector('.amap-copyright');
  const panel=getPanelRect?.();
  if(!panel||!panelEl)return;
  const frame=host.getBoundingClientRect();
  if(!frame.width||!frame.height)return;
  // 系统大字和多行城市名会撑高标题。先让出文字占用的高度，再算面板与地图标识的边界。
  if(headingCopy && frame.width<=640){
   const headingEnd=Math.ceil(headingCopy.getBoundingClientRect().bottom-frame.top);
   host.style.setProperty?.('--wb-source-y',Math.max(56,headingEnd+4)+'px');
   const sourceEnd=Math.ceil(status.getBoundingClientRect().bottom-frame.top);
   host.style.setProperty?.('--wb-location-y',Math.max(84,sourceEnd+6)+'px');
  }
  const notices=[headingCopy,status,locationStatus.textContent&&locationStatus].filter(Boolean);
  const rects=notices.map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
  const creditHeight=Math.max(creditLogo?.offsetHeight||0,creditCopy?.offsetHeight||0);
  const creditRight=Math.max(creditLogo?.getBoundingClientRect().right||0,creditCopy?.getBoundingClientRect().right||0);
  const crosses=rect=>panel.left<rect.right&&panel.right>rect.left;
  const creditCrosses=creditHeight>0&&panel.left<creditRight&&panel.right>frame.left;
  const creditSpace=creditCrosses?creditHeight+8:0;
  const menu=toolsPanel.getBoundingClientRect();
  // 退出动画仍可见时，等文字和圆钮收完再还给面板。
  const visibleMenu=toolsOpen()||typeof getComputedStyle==='function'&&getComputedStyle(toolsPanel).visibility==='visible';
  if(frame.width<=640&&visibleMenu&&crosses(menu)){
   const viewport=window.visualViewport;
   const screenBottom=viewport?(viewport.offsetTop||0)+viewport.height:(window.innerHeight||frame.bottom);
   const lastPixel=Math.min(frame.bottom-(getMinPanelHeight?.()||0),screenBottom)-creditSpace-6;
   // 把手与摘要始终有位置，极矮的窗口在按钮列内部滚动，收起入口留在列外。
   const available=Math.max(44,Math.floor(lastPixel-menu.top));
   toolsPanel.style.setProperty('--wb-tools-available',available+'px');
   rects.push(toolsPanel.getBoundingClientRect());
  }else if(toolsPanel.style.getPropertyValue?.('--wb-tools-available')){
   toolsPanel.style.removeProperty('--wb-tools-available');
  }
  const chromeBottom=Math.max(frame.top,...rects.filter(r=>crosses(r)||creditCrosses&&r.left<creditRight).map(r=>r.bottom));
  const clearance=Math.ceil(chromeBottom-frame.top)+creditSpace;
  panelEl.style.setProperty('--wb-map-clearance',clearance+'px');
  if(!creditLogo||!creditCopy)return;
  const panelTop=getPanelRect().top;
  const value=creditCrosses&&panelTop<frame.bottom?Math.ceil(frame.bottom-panelTop+3)+'px':'';
  if(value===creditValue)return;
  creditValue=value;
  if(value)host.style.setProperty('--wb-credit',value);else host.style.removeProperty('--wb-credit');
  host.classList.toggle('is-credit-raised',Boolean(value));
 }
 // 兜底：地图服务把这两个标识插入 DOM 的时机不固定，出现后再校正一次（测试用的极简 DOM 里没有该 API，跳过即可）。
 if(typeof MutationObserver==='function'){const creditObserver=new MutationObserver(()=>{if(creditFrame)return;creditFrame=(typeof requestAnimationFrame==='function'?requestAnimationFrame(placeCredit):setTimeout(placeCredit,0))||1;});creditObserver.observe(host,{childList:true,subtree:true});}
 // 行程面板的高度是带 240ms 过渡的，改完立刻测量只会拿到旧值 —— 用 ResizeObserver 跟着动画一路校正。
 if(typeof ResizeObserver==='function'&&panelEl){
  const observer=new ResizeObserver(placeCredit);
  for(const el of [panelEl,headingCopy,status,locationStatus,toolsPanel])if(el)observer.observe(el);
 }
 let poi=null,poiVersion=0,poiLoading=false,poiError='',poiFocus=null;
 const detailsCache=new Map();
 function closeDetail(){++poiVersion;poi=null;detail.hidden=true;poiFocus?.focus?.({preventScroll:true});poiFocus=null;}
 function renderDetail(){
 if(!poi)return;detail.hidden=false;
 const photo=(poi.photos||[]).find(x=>safePhoto(x.url)),d=poi.location&&plan.request.origin.location?distanceKm(plan.request.origin.location,poi.location):null;
 const existing=[...plan.workspace.pool,...plan.workspace.days.flatMap(d=>d.items)].some(p=>p.id===poi.id);
 const editable=canAdd();
 detailBody.innerHTML=`<h3>${escape(poi.name)}</h3><p>${escape(poi.typeLabel||'地点信息')}</p>${photo?`<img src="${escape(photo.url)}" alt="${escape(photo.title||poi.name)}" referrerpolicy="no-referrer">`:''}<p>${escape(poi.address||'地址待查询')}</p><p>${d==null?'位置待确认':`距${plan.request.origin.approximate?'区县参考中心':'出发位置'} ${d.toFixed(1)} 公里 · 直线`}</p><p>${poi.hours?`地图营业时间：${escape(poi.hours)}${poi.hoursDate?'（'+escape(poi.hoursDate)+'）':''}`:'营业时间待确认'}</p><p class="wb-poi-status">${poiLoading?'正在补充地点详情…':escape(poiError)}</p>${poiError?'<button type="button" data-poi-retry>重试详情</button>':''}${!editable?'':existing?'<button type="button" class="primary" data-poi-edit>查看行程中的安排</button>':poi.category&&!poiLoading&&poi.id!==plan.request.origin?.id?'<button type="button" class="primary" data-poi-add>加入待安排</button>':''}${typeof filmPanel==='function'?filmPanel(poi):''}`;
 detailBody.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;},{once:true}));
 if(typeof bindFilmPanel==='function')bindFilmPanel(detailBody);
 }
 async function showDetail(p){
 if(!p?.id||!plan)return;onPreview?.(p.id);setTools(false);const token=++poiVersion,planId=plan.id;
 const inPanel=detail.contains?.(document.activeElement);
 if(!inPanel)poiFocus=document.activeElement;
 poi={...p};poiLoading=p.source==='amap';poiError='';renderDetail();
 // 列表最后一项也从名称开始读。关闭后回到原地图按钮，不把焦点留在已移除的列表项上。
 detail.scrollTop=0;
 if(inPanel)detail.querySelector?.('[data-poi-close]')?.focus?.({preventScroll:true});
 if(!poiLoading)return;
 try{const cached=detailsCache.get(p.id),data=cached&&Date.now()-cached.time<600000?cached.data:await api('/api/place-detail?id='+encodeURIComponent(p.id));
 if(token!==poiVersion||plan.id!==planId)return;
 detailsCache.set(p.id,{time:Date.now(),data});if(detailsCache.size>40)detailsCache.delete(detailsCache.keys().next().value);
 poi={...p,...data.item,...(data.film?{film:data.film}:{})};
 }catch(e){if(token===poiVersion)poiError='详情暂时无法读取：'+e.message;}
 finally{if(token===poiVersion){poiLoading=false;renderDetail();}}
 }
 function showPin(id){const p=[plan.request.origin,...plan.workspace.pool,...plan.workspace.days.flatMap(d=>d.items)].find(p=>p.id===id);if(p)showDetail(p);}
 // 「跳到画面正中间」不是地图容器的正中间 —— 行程面板会盖住地图（桌面盖中间、手机盖下面约 80%），
 // 直接 setCenter 会把目标点压在面板下面。这里算「可见区域」里最大的一块，把目标点放到那块正中。
 // 行程面板的矩形（用它判断「哪一块没被盖住」）。
 function sheetRect(){const s=document.querySelector('.wb-sheet');if(!s||typeof s.getBoundingClientRect!=='function')return null;const r=s.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};}
 // 地图视口的真实矩形：用地图服务自己的容器（.wb-live-map），不是外层 .wb-map。
 function mapFrame(){
  const el=(typeof map?.getContainer==='function'&&map.getContainer())||host.querySelector('.wb-live-map')||host;
  const r=el.getBoundingClientRect();
  return {left:r.left,top:r.top,w:r.width||1,h:r.height||1};
 }
 function visibleCenter(){
  const f=mapFrame(),W=f.w,H=f.h;
  const sr=sheetRect();
  const hit=sr&&sr.right>f.left&&sr.left<f.left+W&&sr.bottom>f.top&&sr.top<f.top+H;
  if(!hit)return {x:W/2,y:H/2};
  const ix1=Math.max(0,Math.max(f.left,sr.left)-f.left),ix2=Math.min(W,Math.min(f.left+W,sr.right)-f.left);
  const iy1=Math.max(0,Math.max(f.top,sr.top)-f.top),iy2=Math.min(H,Math.min(f.top+H,sr.bottom)-f.top);
  const mid={x:W/2,y:H/2};
  const zones=[{x:ix1/2,y:H/2,w:ix1,h:H},{x:ix2+(W-ix2)/2,y:H/2,w:W-ix2,h:H},{x:W/2,y:iy1/2,w:W,h:iy1},{x:W/2,y:iy2+(H-iy2)/2,w:W,h:H-iy2}].filter(z=>z.w>40&&z.h>40);
  zones.sort((a,b)=>(b.w*b.h-a.w*a.h)||(Math.hypot(a.x-mid.x,a.y-mid.y)-Math.hypot(b.x-mid.x,b.y-mid.y)));
  return zones[0]||mid;
 }
 // 把「目标点 + 期望落点」换算成地图该有的中心坐标。用 Web Mercator（256px/瓦片）自己算，
 // 而不是先 setCenter 再 panBy 校正 —— 后者会撞上地图的平移动画，量到的是动画前的旧位置，反而把点带走。
 // ⚠️ 世界像素 = 256 × 2^zoom，漏掉 256 会让纬度整体飞掉（第一版就栽在这，期望落点偏离正中心时直接飞出地图）。
 const TILE=256;
 const mercX=lng=>(lng+180)/360, mercY=lat=>(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2;
 const unMercX=x=>x*360-180, unMercY=y=>180/Math.PI*Math.atan(Math.sinh(Math.PI*(1-2*y)));
 function centerFor(location,zoom){
  // zoom 没给（例如定位）时必须退回地图当前缩放，否则当成 zoom 0 算，地图会直接飞出界。
  const z=Number(zoom)||Number(typeof map?.getZoom==='function'?map.getZoom():0)||12;
  const want=visibleCenter(),f=mapFrame(),scale=TILE*Math.pow(2,z);
  const px=mercX(location[0])*scale+f.w/2-want.x, py=mercY(location[1])*scale+f.h/2-want.y;
  return [unMercX(px/scale),unMercY(py/scale)];
 }
 // 一次到位：让 location 正好落在可见区域的正中间（zoom 给了就同时设缩放）。
 function jumpTo(location,zoom){
  if(!map||!location)return;
  try{
   const target=centerFor(location,zoom);
   if(zoom&&typeof map.setZoomAndCenter==='function')map.setZoomAndCenter(zoom,target);
   else if(typeof map.setCenter==='function')map.setCenter(target);
  }catch{}
 }
 function centerInView(location){jumpTo(location);}
 // 「在地图上查看」：移到这个地点并把详情卡打开（详情卡本身不会移动地图，所以这里显式移动）。
 function focus(id,{preview=false}={}){
  const p=[plan?.request?.origin,...(plan?.workspace?.pool||[]),...(plan?.workspace?.days||[]).flatMap(d=>d.items)].find(x=>x&&x.id===id);
  if(!p||!plan)return;
  if(p.location){
   center=[...p.location];span=Math.max(.35,span*.4);
   if(map){
    // setCenter 是按「地图容器」居中的，而容器正中间可能正在面板下面 —— 这里直接算好该有的中心坐标。
    jumpTo(p.location,15);
    // 手机上「在地图上查看」会把行程面板收起（240ms 过渡），可见区域随之变化 —— 等它落定后再居中一次。
    const before=JSON.stringify(sheetRect());
    setTimeout(()=>{if(JSON.stringify(sheetRect())!==before)jumpTo(p.location,15);},320);
   }
   draw();
  }
  if(preview)closeDetail();else showDetail(p);
 }
 host.addEventListener('app:map-back',event=>{
  if(!host.getClientRects().length)return;
  if(!detail.hidden)closeDetail();
  else if(toolsOpen())setTools(false,{focus:true});
  else if(filmBubble&&!filmBubbleNode()?.hidden)hideFilmBubble();
  else return;
  event.preventDefault();
 });
 host.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(toolsOpen()){e.preventDefault();e.stopPropagation();setTools(false,{focus:true});return;}if(!detail.hidden){e.preventDefault();e.stopPropagation();closeDetail();}});
 // 地图服务只会按「建图那一刻的容器尺寸」定下画布大小，之后再不会自己纠正 ——
 // 切进编辑页的那一帧，外面那层 flex 高度可能还没算完（量到 0×0），建出来的画布就是空的：
 // 工具栏、logo、版权全在，底图一片空白，看着像「地图没加载」，其实一次都没报错。
 // 这里先等它量出真尺寸；实在等不到也照建，交给下面的 ResizeObserver 补。
 function sized(){const r=liveBox.getBoundingClientRect();return r.width>=2&&r.height>=2;}
 const nextFrame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 // 测试用的极简 DOM 里没有定时器，两处都得能跑空（返回 0 就当没排上）。
 const later=(fn,ms)=>typeof setTimeout==='function'?setTimeout(fn,ms):0;
 const cancelLater=id=>{if(id&&typeof clearTimeout==='function')clearTimeout(id);};
 let gateTimer=0,mapSizeObserver=null,sizeFrame=0,contextLost=false;
 const reloadMessage='地图被系统打断了 · 在地图工具里重新加载';
 async function initialize(){
  if(ready)return;ready=true;retry.hidden=true;showFilmState();status.textContent='正在加载地图…';
  const token=++stamp;
  try{
   const config=await api('/api/map-config');if(!config.enabled){failed=false;draw();return;}
   const A=await loadSDK(config);if(token!==stamp)return;
   for(let i=0;i<8&&!sized();i++)await nextFrame();
   if(token!==stamp)return;
   map=new A.Map(liveBox,{center,zoom:12,viewMode:'2D',features:['bg','point','road','building'],showLabel:true,isHotspot:true});
   map.on('click',()=>setTools(false));
   map.on('hotspotclick',e=>{const lng=Number(e.lnglat?.lng??e.lnglat?.getLng?.()),lat=Number(e.lnglat?.lat??e.lnglat?.getLat?.());if(!e.id||!e.name||!Number.isFinite(lng)||!Number.isFinite(lat))return;showDetail({id:String(e.id),name:String(e.name),location:[lng,lat],source:'amap'});});
   if(typeof map.on==='function'){const afterMove=()=>{hideFilmBubble();scheduleLayout();};map.on('zoomend',afterMove);map.on('moveend',afterMove);}
   // 容器尺寸后来变了（布局落定、横竖屏、面板拖拽、手机键盘）也要跟着重算画布，
   // 不然上面那种「建图时量小了」的情况还得靠人手拉一下窗口才能好。
   if(typeof ResizeObserver==='function'){
    mapSizeObserver=new ResizeObserver(()=>{if(!map||sizeFrame)return;sizeFrame=requestAnimationFrame(()=>{sizeFrame=0;map?.resize();placeCredit();});});
    mapSizeObserver.observe(liveBox);
   }
   canvas.hidden=true;failed=false;draw();fit();syncFilmButton();
   // 建好之后还要盯两件事，它们都会让底图变成一片空白，而且一声不响：
   // ① 画布尺寸和容器对不上（建图那帧量小了）—— 补一次 resize 就好；
   // ② 渲染上下文被系统收走（切后台回来、显卡驱动重置）—— 只能整张重建。
   // 两种情况都要把「重新加载地图」露出来，否则用户没有任何按钮能救。
   cancelLater(gateTimer);
   gateTimer=later(()=>{
    if(token!==stamp||!map)return;
    const c=liveBox.querySelector('canvas'),box=liveBox.getBoundingClientRect();
    if(c&&typeof c.getBoundingClientRect==='function'){const r=c.getBoundingClientRect();if(box.width-r.width>8||box.height-r.height>8)map.resize();}
   },1500);
  }catch{ready=false;failed=true;retry.hidden=false;showFilmState();draw();}
 }
 // 渲染上下文丢了：底图会直接空掉，标记还留在原处 —— 只能拆了重建。
 liveBox.addEventListener('webglcontextlost',()=>{
  cancelLater(gateTimer);
  contextLost=true;status.textContent=reloadMessage;
  retry.hidden=false;showFilmState();
 },true);
 // 点「重新加载地图」：把旧的那张拆掉重来（旧 DOM 也得清空，不然新画布会叠在旧的上）。
 async function rebuild(){
 cancelLater(gateTimer);contextLost=false;
 mapSizeObserver?.disconnect();mapSizeObserver=null;
 if(sizeFrame){cancelAnimationFrame(sizeFrame);sizeFrame=0;}
 deviceLocation.reset();
 if(map){try{map.destroy?.();}catch{}map=null;}
 overlays=[];pinLabels=[];filmOverlays=[];hideFilmBubble();
 canvas.hidden=false;
 if(filmButton)filmButton.hidden=true;
 liveBox.innerHTML='';
  ready=false;failed=false;retry.hidden=true;showFilmState();status.textContent='正在加载地图…';
  await initialize();
  syncFilmButton();
 }
 retry.addEventListener('click',()=>{setTools(false,{focus:true});return rebuild();});
 const locateButton=host.querySelector('[data-locate]');
 const deviceLocation=bindDeviceLocation({button:locateButton,status:host.querySelector('.wb-location-status'),getMap:()=>map,isActive:()=>host.getClientRects().length>0,centerOn:(location,zoom)=>jumpTo(location,zoom)});
 locateButton.addEventListener('click',()=>setTools(false,{focus:true}));
 const items=()=>plan.workspace.days.flatMap((d,i)=>date&&d.date!==date?[]:d.items.map((p,n)=>({p,number:n+1,color:colors[i%colors.length]})));
 function lines(){const legs=plan.stops.filter(s=>!date||plan.workspace.days.find(d=>d.date===date)?.items.some(p=>p.id===s.place.id)).map(s=>{const idx=plan.stops.indexOf(s),from=idx?plan.stops[idx-1].place:plan.request.origin;return {s,from,color:colors[(s.place.dayOffset||0)%colors.length]};});const last=plan.stops.at(-1);if(last&&plan.returnLeg&&(!date||plan.workspace.days.find(d=>d.date===date)?.items.some(p=>p.id===last.place.id)))legs.push({s:{place:plan.request.origin,travel:plan.returnLeg},from:last.place,color:colors[(last.place.dayOffset||0)%colors.length]});return legs;}
 const dimensions=()=>{const r=host.getBoundingClientRect();return {w:r.width||1000,h:r.height||700};};
 // 示意图标记的圆与文字一起占位。坐标与真实路线端点保留在原处。
 let morePins=[];
 function schematicFrame(){
  const {w,h}=dimensions(),rect=host.getBoundingClientRect();
  const noticeBottom=Math.max(...[status,headingCopy,locationStatus.textContent&&locationStatus].filter(Boolean)
   .map(el=>el.getBoundingClientRect().bottom-rect.top).filter(Number.isFinite),72);
  const top=noticeBottom+26;
  const sheet=getPanelRect?.()?.height||getMinPanelHeight?.()||(window.visualViewport?.height||window.innerHeight||h)*.25;
  const compact=h-sheet<220;
  const bottom=Math.max(top,h-sheet-(compact?24:56));
  const scale=Math.min(w-84,Math.max(44,bottom-top))/span;
  const project=([lng,lat])=>[w/2+(lng-center[0])*111*Math.cos(center[1]*Math.PI/180)*scale,(top+bottom)/2-(lat-center[1])*111*scale];
  return {w,h,project,compact,bounds:{left:12,right:w-60,top,bottom}};
 }
 function labelPins(data,project,bounds,compact){
  const {left,right,top,bottom}=bounds;
  const columns=Math.max(1,Math.floor((right-left)/(compact?46:91))),rows=Math.max(1,Math.floor((bottom-top)/76)+1);
  const capacity=columns*rows;
  morePins=data.length>capacity?data.slice(capacity-1):[];
  const labels=morePins.length?[...data.slice(0,capacity-1),{p:morePins[0].p,label:'+'+morePins.length,group:true,color:'#345f50'}]:data;
  const entries=labels.map(entry=>{
   const name=entry.group?'更多地点':entry.p.name.replace(/^示例·/,'');
   const title=Array.from(name).length>5?Array.from(name).slice(0,4).join('')+'…':name;
   return {...entry,title,width:compact?34:Math.max(50,Array.from(title).length*15),point:project(entry.p.location)};
  });
  const positions=layoutMapLabels(entries,bounds);
  // 贪心排布只要有一处重叠，就按距原坐标最近的空位重新放置整组。
  const overlap=positions.some(([x,y],i)=>positions.some(([a,b],j)=>j<i&&Math.abs(x-a)<(entries[i].width+entries[j].width)/2+8&&Math.abs(y-b)<70));
  const slots=overlap?Array.from({length:capacity},(_,i)=>[
   left+(i%columns+.5)*(right-left)/columns,
   rows===1?(top+bottom)/2:top+Math.floor(i/columns)*(bottom-top)/(rows-1)]):[];
  return entries.map((entry,i)=>{
   const distance=([x,y])=>Math.hypot(x-entry.point[0],y-entry.point[1]);
   // 只能放一行时，按站序平铺，细线仍连回每个实际坐标。
   const pos=compact&&rows===1&&overlap?[left+(i+.5)*(right-left)/entries.length,(top+bottom)/2]:
    overlap?slots.sort((a,b)=>distance(a)-distance(b)).shift():positions[i];
   return {...entry,pos};
  });
 }
 function showMorePins(){
  if(!morePins.length)return;
  ++poiVersion;poi=null;poiFocus=document.activeElement;
  detail.hidden=false;detail.scrollTop=0;
  detailBody.innerHTML=`<h3>更多地点</h3>${morePins.map(({p,pending})=>`<button type="button" class="wb-pin-choice" data-pin="${escape(p.id)}">${escape(p.name.replace(/^示例·/,''))}${pending?' <small>· 待安排</small>':''}</button>`).join('')}`;
  detailBody.querySelector?.('button')?.focus();
 }
 function fit(){const list=[plan.request.origin,...items().map(x=>x.p),...plan.workspace.pool].filter(p=>p.location);if(!list.length)return;const xs=list.map(p=>p.location[0]),ys=list.map(p=>p.location[1]);center=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];span=Math.max(1,(Math.max(...xs)-Math.min(...xs))*111,(Math.max(...ys)-Math.min(...ys))*111)*1.35;if(map){map.setCenter(center);map.setFitView(overlays,false,[120,60,Math.ceil((window.visualViewport?.height||window.innerHeight||dimensions().h)*.25)+40,60]);}draw();}
 // 地图上的小 logo 标记：分类图形 + 当天配色 + 序号角标 + 名称胶囊。
 // 盒子固定 32×32，名称用绝对定位溢出显示 —— 不改变盒子尺寸，锚点才稳定。
 // ⚠️ 地图服务把 DOM 内容的**左上角**对齐到坐标点（不是中心），所以必须自己偏移半个盒子。
 const PIN_BOX=32;
 const pinOffset=()=>{const A=window.AMap;return typeof A?.Pixel==='function'?new A.Pixel(-PIN_BOX/2,-PIN_BOX/2):undefined;};
 // 靠近右边界时把名称翻到徽章左侧，免得被地图容器裁掉。
 function pinFlip(location){
  if(typeof map?.lngLatToContainer!=='function')return false;
  try{const px=map.lngLatToContainer(location),x=Number(px?.x??px?.getX?.()),w=map.getSize?.()?.width;return Number.isFinite(x)&&Number.isFinite(w)&&x>w*.58;}catch{return false;}
 }
 function pinNode({p,number,color,pending=false,origin=false,text,flip=false}){
  const tag=p.id?'button':'div';
  const b=document.createElement(tag);
  b.className='wb-map-pin'+(pending?' pending':'')+(origin?' origin':'')+(flip?' is-left':'');
  if(tag==='button')b.type='button';else b.setAttribute('role','img');
  if(color){if(typeof b.style.setProperty==='function')b.style.setProperty('--pin',color);else b.style.background=color;}
  b.setAttribute('aria-label',(origin?'出发位置：':pending?'待安排：':number?'第 '+number+' 站：':'')+p.name);
  const glyph=pending?`<span class="wb-pin-plus" aria-hidden="true">${uiIcon('add')}</span>`:categoryIcon(origin?'origin':String(p.category||''));
  b.innerHTML=`<span class="wb-pin-badge" aria-hidden="true">${glyph}</span>${number?`<b class="wb-pin-no" aria-hidden="true">${number}</b>`:''}<span class="wb-pin-name">${escape(text||String(p.name||'').replace(/^示例·/,''))}</span>`;
  if(tag==='button')b.addEventListener('click',()=>showDetail(p));
  return b;
 }
 // 名称胶囊避让：默认贴在徽章右侧，密集时会互相叠压 —— 按「出发位置 → 当天顺序 → 待安排」贪心排布，
 // 每个标签依次试 原位 / 左侧 / 上方 / 下方（再各带 ±28px 上下错开），撞车或出界就只留图标（点开仍有详情）。
 // ⚠️ 平移、缩放之后屏幕坐标全变了 —— 建标记时算一次是不够的（pinFlip 就只有这一锤子买卖），
 // 所以挂在 zoomend / moveend 上重算，pinFlip 退化为「还没排过」时的兜底。
 // 盒子仍是 32×32（锚点靠 offset(-16,-16) 对齐），移动的是标签本身，不影响标记定位。
 const LABEL_H=24,LABEL_EDGE=4,LABEL_GAP=6,LABEL_NUDGE=28,PIN_HALF=16;
 let pinLabels=[],layoutFrame=0;
 function trackPin(content,location,rank){pinLabels.push({el:content,label:typeof content.querySelector==='function'?content.querySelector('.wb-pin-name'):null,location,rank});}
 function labelWidth(label){const r=typeof label.getBoundingClientRect==='function'?label.getBoundingClientRect():null;const w=Number(r&&r.width);return Math.max(40,Math.min(160,w||String(label.textContent||'').length*13+20));}
 function labelCandidates(x,y,w){
  const base=[
   {dir:'right',dx:0,dy:0,x1:x+PIN_HALF+LABEL_EDGE,x2:x+PIN_HALF+LABEL_EDGE+w,y1:y-LABEL_H/2,y2:y+LABEL_H/2},
   {dir:'left',dx:0,dy:0,x1:x-PIN_HALF-LABEL_EDGE-w,x2:x-PIN_HALF-LABEL_EDGE,y1:y-LABEL_H/2,y2:y+LABEL_H/2}
  ];
  const lift=PIN_HALF+LABEL_EDGE+LABEL_H/2,side=-w/2-PIN_HALF-LABEL_EDGE;
  base.push({dir:'right',dx:side,dy:-lift,x1:x-w/2,x2:x+w/2,y1:y-lift-LABEL_H/2,y2:y-lift+LABEL_H/2});
  base.push({dir:'right',dx:side,dy:lift,x1:x-w/2,x2:x+w/2,y1:y+lift-LABEL_H/2,y2:y+lift+LABEL_H/2});
  for(const dy of [-LABEL_NUDGE,LABEL_NUDGE])for(const b of [base[0],base[1]])base.push({...b,dy,y1:b.y1+dy,y2:b.y2+dy});
  return base;
 }
 function layoutPins(){
  // 极简测试 DOM 里没有 lngLatToContainer / getSize —— 直接返回，保持原来的「右侧 + 贴边翻左」行为。
  if(!map||typeof map.lngLatToContainer!=='function')return;
  const size=typeof map.getSize==='function'?map.getSize():null;
  const W=Number(size&&size.width)||0,H=Number(size&&size.height)||0;
  if(!W||!H)return;
  const hits=(a,b)=>a.x1<b.x2+LABEL_GAP&&b.x1<a.x2+LABEL_GAP&&a.y1<b.y2+LABEL_GAP&&b.y1<a.y2+LABEL_GAP;
  const placed=[];
  for(const entry of [...pinLabels].sort((a,b)=>a.rank-b.rank)){
   const {el,label,location}=entry;
   if(!el||!label)continue;
   let point=null;try{point=map.lngLatToContainer(location);}catch{continue;}
   const x=Number(point&&(point.x??point.getX?.())),y=Number(point&&(point.y??point.getY?.()));
   if(!Number.isFinite(x)||!Number.isFinite(y))continue;
   const w=labelWidth(label);
   const chosen=labelCandidates(x,y,w).find(c=>c.x1>=0&&c.y1>=0&&c.x2<=W&&c.y2<=H&&placed.every(p=>!hits(c,p)));
   if(!chosen){label.style.display='none';continue;}
   label.style.display='';
   if(typeof el.classList?.toggle==='function')el.classList.toggle('is-left',chosen.dir==='left');
   // 标签本身自带 translateY(-50%)，偏移要叠在它上面；写成 calc(-50% - Npx) 而不是 calc(-50% + -Npx)，后者有的浏览器不认。
   label.style.transform=(chosen.dx||chosen.dy)?`translate(${Math.round(chosen.dx)}px, calc(-50% ${chosen.dy<0?'-':'+'} ${Math.abs(Math.round(chosen.dy))}px))`:'';
   placed.push(chosen);
  }
 }
 function scheduleLayout(){
  if(layoutFrame)return;
  const run=()=>{layoutFrame=0;layoutPins();};
  if(typeof requestAnimationFrame==='function')layoutFrame=requestAnimationFrame(run);else run();
 }
 function draw(){
  if(!plan)return;const nodes=items(),pending=plan.workspace.pool.filter(p=>p.location),missing=nodes.filter(x=>!x.p.location).length;
  if(map){
   const A=window.AMap;map.remove(overlays);overlays=[];pinLabels=[];
   for(const [index,{p,number,color}] of nodes.entries()){if(!p.location)continue;const content=pinNode({p,number,color,flip:pinFlip(p.location)});trackPin(content,p.location,10+index);overlays.push(new A.Marker({position:p.location,content,offset:pinOffset(),zIndex:120}));}
   pending.forEach((p,index)=>{const content=pinNode({p,pending:true,flip:pinFlip(p.location)});trackPin(content,p.location,100+index);overlays.push(new A.Marker({position:p.location,content,offset:pinOffset(),zIndex:110}));});
   if(plan.request.origin?.location){const content=pinNode({p:plan.request.origin,origin:true,text:'出发',flip:pinFlip(plan.request.origin.location)});trackPin(content,plan.request.origin.location,0);overlays.push(new A.Marker({position:plan.request.origin.location,content,offset:pinOffset(),zIndex:130}));}
   let approximate=false;
   for(const {s,from,color} of lines()){const geometry=s.travel.geometry?.length?s.travel.geometry:from.location&&s.place.location&&s.place.category!=='journey'?[[from.location,s.place.location]]:[];if(!s.travel.geometry?.length&&geometry.length)approximate=true;for(const path of geometry)overlays.push(new A.Polyline({path,strokeColor:color,strokeWeight:5,strokeStyle:s.travel.geometry?.length?'solid':'dashed',showDir:true}));}
   map.add(overlays);paintFilmNodes(A);scheduleLayout();status.textContent=contextLost?reloadMessage:(approximate?'部分路径缺失，虚线仅为位置连线':'路线为查询时估算')+(missing?' · '+missing+' 项缺少坐标':'');return;
  }
  status.textContent=(failed?'地图暂不可用 · ':'未连接真实地图 · ')+'路线仅为示意'+(missing?' · '+missing+' 项缺少坐标':'');
  const {w,h,project,bounds,compact}=schematicFrame();
  const paths=lines().map(({s,from,color})=>{if(!from.location||!s.place.location||s.place.category==='journey')return '';const list=s.travel.geometry?.length?s.travel.geometry:[[from.location,s.place.location]];return list.map(points=>`<polyline points="${points.map(p=>project(p).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="3" ${s.travel.geometry?.length?'':'stroke-dasharray="7 7"'} opacity=".65"/>`).join('');}).join('');
  const pinData=[{p:{...plan.request.origin,name:'出发位置'},label:'起',color:'#272b29'},...nodes.map(({p,number,color})=>({p,label:number,color})),...pending.map(p=>({p,label:'＋',color:'',pending:true}))].filter(x=>x.p.location);
  const markers=labelPins(pinData,project,bounds,compact);
  const leaders=markers.map(({group,point:[ax,ay],pos:[x,y],color})=>group?'':`<circle cx="${ax}" cy="${ay}" r="3" fill="${color||'#66685f'}"/><path d="M${ax} ${ay}L${x} ${y}" stroke="${color||'#66685f'}" stroke-width="1" opacity=".55"/>`).join('');
  const pin=({p,title,label,color,pending=false,group,pos:[x,y]})=>{
   const attrs=group?`data-pin-group aria-label="另有 ${morePins.length} 处地点，展开列表"`:`data-pin="${escape(p.id)}" aria-label="${escape((pending?'待安排 ':'')+p.name)}"`;
   return `<g role="button" tabindex="0" ${attrs} transform="translate(${x},${y})"><circle r="${compact?15:21}" fill="${pending?'#fffdf7':color}" stroke="${pending?'#aaa99c':'#fffdf7'}" stroke-width="2"/><text text-anchor="middle" dy="6" fill="${pending?'#66685f':'#fffdf7'}" font-size="16" font-weight="700">${label}</text><text visibility="${compact?'hidden':'visible'}" text-anchor="middle" y="40" fill="#444a43" font-size="14">${escape(title)}</text></g>`;
  };
  svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
  svg.innerHTML=`<g pointer-events="none">${paths}${leaders}</g>${markers.map(pin).join('')}`;
 }
  /* ── 影视取景地图层 ──────────────────────────────────────────────
   开关默认关，关着的时候一个字节都不请求、地图上也不多一个点：地图的第一职责是排行程，
   彩蛋不能挤在动线上。只有用户自己按了那个按钮，才去拉取景地。
   拉的是全部收录，不按计划城市筛 —— 地图是一整块地，视野里有什么就该看到什么：
   在上海排行程，杭州的点也该在，拖一下地图就过去了。 */
const filmButton=typeof host.querySelector==='function'?host.querySelector('[data-layer="film"]'):null;
const filmBubbleNode=()=>typeof host.querySelector==='function'?host.querySelector('.wb-film-bubble'):null;
let filmOverlays=[];
function clearFilmNodes(){if(map&&filmOverlays.length){try{map.remove(filmOverlays);}catch{}}filmOverlays=[];}
// 「已加入行程」用 film.id 比 —— plan 里的地点已经由服务端补过 film 摘要，不用再猜一遍。
function filmInPlan(){
 const set=new Set(),add=p=>{if(p?.film?.id)set.add(String(p.film.id));};
 [...(plan?.workspace?.pool||[]),...(plan?.workspace?.days||[]).flatMap(d=>d.items||[]),...(plan?.stops||[]).map(s=>s.place)].forEach(add);
 return set;
}
function hideFilmBubble(){filmBubble=null;const b=filmBubbleNode();if(b)b.hidden=true;}
// 小卡片贴在标记上方，靠近边缘时往里收 —— 别让它被地图容器裁掉半边。
function placeFilmBubble(location){
 const b=filmBubbleNode();if(!b)return;
 let x=null,y=null;
 if(map&&typeof map.lngLatToContainer==='function'){try{const point=map.lngLatToContainer(location);x=Number(point?.x??point?.getX?.());y=Number(point?.y??point?.getY?.());}catch{}}
 if(!Number.isFinite(x)||!Number.isFinite(y)){b.style.left=b.style.top=b.style.bottom=b.style.transform='';return;}
 const width=Number(host.getBoundingClientRect?.().width)||360,half=Math.min(120,Math.max(60,width/2-16));
 b.style.left=Math.round(Math.min(Math.max(x,half+12),Math.max(half+12,width-half-12)))+'px';
 b.style.top=Math.round(Math.max(52,y-10))+'px';
 b.style.bottom='auto';
 b.style.transform='translate(-50%,-100%)';
}
// 浮层只有两行：片名 + 点位名。没有简介、没有「查看详情」按钮 —— 整块就是那个按钮。
function showFilmBubble(point){
 const b=filmBubbleNode();if(!b||!point)return;
 filmBubble=point;
 b.innerHTML=`<strong>《${escape(point.title)}》</strong><span>${escape(point.name)}</span>`;
 b.hidden=false;
 placeFilmBubble(point.location);
}
// 取景地要能当普通地点打开详情 —— 这里是那次转译。带 poiId 就走高德补详情，否则就用种子里的字段。
function filmAsPlace(point){
 return {
  id:String(point.poiId||point.id),
  name:point.name,
  address:point.address||'',
  city:point.city||'',
  location:point.location,
  source:point.poiId?'amap':'film',
  film:{id:point.id,name:point.name,title:point.title,year:point.year,kind:point.kind,scene:point.scene,shot:point.shot}
 };
}
function paintFilmNodes(A){
 if(!map||!A)return;
 clearFilmNodes();
 if(!filmOn||!filmPoints.length)return;
 const inPlan=filmInPlan();
 for(const point of filmPoints){
  if(!Array.isArray(point.location))continue;
  const inside=inPlan.has(String(point.id));
  const node=document.createElement('button');
  node.type='button';
  node.className='wb-film-pin'+(inside?' is-in-plan':'');
  node.innerHTML=uiIcon('film');
  node.setAttribute('aria-label',`影视取景地：《${point.title}》· ${point.name}`);
  node.addEventListener('click',event=>{event.stopPropagation();setTools(false);showFilmBubble(point);});
  /* 已经排进行程的那一处，行程标记本身就压在这个坐标上（32px）。
     再放一个 24px 的圆在同一处，两个点会叠成一团 —— 把它抬到行程标记的上沿（连同左上角那枚序号角标一起让开），
     读起来是「这一站是个取景地」，而不是「这里有两个地方」。 */
  const offset=typeof A.Pixel==='function'?new A.Pixel(-12,inside?-48:-12):undefined;
  filmOverlays.push(new A.Marker({position:point.location,content:node,offset,zIndex:90}));
 }
 map.add(filmOverlays);
}
async function loadFilmPoints(){
 if(filmBusy)return;
 filmBusy=true;
 try{
  const data=await api('/api/film-locations');
  filmPoints=Array.isArray(data?.items)?data.items:[];
  filmLoaded=true;
 }catch{filmPoints=[];filmLoaded=false;}
 finally{filmBusy=false;if(filmOn)draw();}
}
// 地图起来了就给这个开关 —— 不收城市限制。地图上这会儿没有点，是因为视野里确实没有收录，
// 不是这座城市被排除在外：往收录过的城市拖过去，点就在。
function syncFilmButton(){
 if(!filmButton)return;
 filmButton.hidden=!map;
 if(!map&&filmOn){filmOn=false;filmButton.setAttribute('aria-pressed','false');hideFilmBubble();paintFilmNodes(window.AMap);}
 showFilmState();
}
if(filmButton&&typeof filmButton.addEventListener==='function')filmButton.addEventListener('click',async()=>{
 filmOn=!filmOn;
 filmButton.setAttribute('aria-pressed',filmOn?'true':'false');
 showFilmState();
 hideFilmBubble();
 if(!filmOn){clearFilmNodes();return;}
 if(filmLoaded){draw();return;}
 filmButton.setAttribute('aria-busy','true');
 await loadFilmPoints();
 filmButton.removeAttribute('aria-busy');
 if(!filmPoints.length){filmOn=false;filmButton.setAttribute('aria-pressed','false');showFilmState();}
});
host.addEventListener('click',e=>{
 if(e.target.closest('.wb-film-bubble')){const point=filmBubble;hideFilmBubble();if(point)showDetail(filmAsPlace(point));return;}
 if(e.target.closest('[data-pin-group]'))return showMorePins();
 if(e.target.closest('[data-poi-close]')){closeDetail();return;}if(e.target.closest('[data-poi-add]')&&poi){onAdd?.(poi);return;}if(e.target.closest('[data-poi-retry]')&&poi){showDetail(poi);return;}if(e.target.closest('[data-poi-edit]')&&poi){const id=poi.id;closeDetail();onSelect(id);return;}const pin=e.target.closest('[data-pin]');if(pin)showPin(pin.dataset.pin);const z=e.target.closest('[data-zoom]');if(z){zoomMap(map,z.dataset.zoom,zoomSchematic);}if(e.target.closest('[data-fit]')){if(!map)setTools(false,{focus:true});onFit?.();fit();}});
 function zoomSchematic(factor){
  const next=Math.min(100,Math.max(.3,span*factor));
  if(span!==next){span=next;draw();}
 }
 canvas.addEventListener('keydown',e=>{
  const pin=e.target.closest('[data-pin]');
  if(e.target.closest('[data-pin-group]')&&['Enter',' '].includes(e.key)){e.preventDefault();showMorePins();return;}
  if(pin&&['Enter',' '].includes(e.key)){e.preventDefault();showPin(pin.dataset.pin);return;}
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key))return;
  e.preventDefault();
  if(e.key==='+'||e.key==='-')return zoomMap(null, e.key==='+'?1:-1,zoomSchematic);
  center[0]+=(e.key==='ArrowLeft'?-.01:e.key==='ArrowRight'?.01:0);
  center[1]+=(e.key==='ArrowUp'?.01:e.key==='ArrowDown'?-.01:0);draw();
 });
 canvas.addEventListener('pointerdown',e=>{
  if(drag||e.target.closest('[data-pin],[data-pin-group]'))return;
  drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,center:[...center]};
  canvas.setPointerCapture(e.pointerId);
 });
 canvas.addEventListener('pointermove',e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  center=[drag.center[0]-(e.clientX-drag.x)*span/250/111,drag.center[1]+(e.clientY-drag.y)*span/250/111];draw();
 });
 for(const name of ['pointerup','pointercancel','lostpointercapture']){
  canvas.addEventListener(name,e=>{if(drag&&drag.pointer===e.pointerId)drag=null;});
 }
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoomSchematic(e.deltaY>0?1.12:.89);},{passive:false});
 return {set:async(p,d)=>{
  if(plan?.id!==p.id){setTools(false);deviceLocation.reset();closeDetail();}
  const changed=plan?.id!==p.id||date!==d;plan=p;date=d;syncFilmButton();draw();if(poi)renderDetail();if(changed)fit();if(!ready&&!failed)await initialize();placeCredit();},resize:()=>{map?.resize?.();draw();placeCredit();},reflow:()=>{if(!map)draw();else scheduleLayout();},credit:placeCredit,focus,closeDetail,fit};
}
