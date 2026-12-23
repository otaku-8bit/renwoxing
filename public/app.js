import {setPostcardScene} from '/home-cover.js';
import {bindPostcard} from '/home-postcard.js';
import {quickAction} from '/navigation.js';
import {scanTickets} from '/ticket-import.js';
import {createDiary} from '/diary.js';
import { createPlanDeparture } from '/plan-departure.js';
import {createDateCalendar} from '/date-calendar.js';
import {CONTACT_TYPES,contactProfile,isTempContact,tempCompanion,unlistedCompanions} from '/contact-types.js';
import {beijingToday,watchDay,tripReminderAt} from '/clock.js';
import {createAssistant,mountTravelReview} from '/assistant.js';
import {createWorkbench} from '/workbench.js';
import {dayOffset,tripDate,tripDays,localClock,tripDates} from '/trip.js';
import {createNavigation,resolveView,createViewMotion,mountUi,uiIcon,uiName} from '/navigation.js';
import {createPicker} from '/picker.js';
import {openRelationships,leaveRelationshipEditor,requestRelationship,requestNewRelationship} from '/relationships.js';
import '/companions.js';
import {renderPersonal,renderStampsPage} from '/personal.js';
import {openInterests,loadInterests,metaText} from '/interests.js';
import {mountInspiration,toast} from '/wishes.js';
import {mountShelf, mountQuickEntry, restQuickEntry} from '/inspiration.js';
import {cityKey} from '/stamps.js';
import {openStory} from '/story.js';
import {hoursForDate} from '/hours.js';
import {MEMO_TEMPLATES,memoTemplateOf,memoVariantOf,memoLayout,paintMemoCard,cardLine,cityName,memoCardName,MEMO_CROPS,MEMO_RATIOS,DEFAULT_TEMPLATE,DEFAULT_RATIO,ratioOf,MEMO_FILTERS,EDIT_DEFAULT} from '/memo-card.js';
import {mealWindow} from '/day-budget.js';
import {buildFactCard} from '/story-facts.js';
import {PIXELS_PER_MINUTE,minuteAfterDrag,minuteX,arcY,planMidnight,timeParts,offscreenStops,activeStopAt,timelinePhase} from '/timeline.js';
import {filmPanel,bindFilmPanel} from '/film.js';
const $=id=>document.getElementById(id);
const state={origin:null,mode:'sample',plan:null,placeAction:null,run:null,selectedPlaceId:null,routeEditingPlaceId:null,entries:{},view:'plan',placeReturnView:'route',detailReturnView:'edit'};
const form=$('plan-form');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const placeName=value=>esc(String(value??'').replace(/^示例·/,''));
// 高德返回的 address 只有街道地址，不含省市；补上省/市/区，便于跨省同名地点辨识。
const placeWhere=place=>{const parts=[place.province,place.city,place.district].filter(Boolean),detail=String(place.address||'').trim();return [...parts.filter((part,i)=>part!==parts[i-1]&&!detail.includes(part)),detail].filter(Boolean).join(' · ')||'地址待核实';};
const displayClock=value=>{const [hour,minute]=String(value||'').split(':').map(Number);return Number.isFinite(hour)&&hour>=24?`第 ${Math.floor(hour/24)+1} 天 ${String(hour%24).padStart(2,'0')}:${String(minute).padStart(2,'0')}`:String(value||'');};
/* 「今天」全站只有一个来源：clock.js（北京时间）。跨零点自动换天，
   日历下界、票面倒计时、未来/历史的分界都跟着走。 */
let today=beijingToday();
/* 日期不预填：时间格一打开就是空的，日历里没有一天被选中。
   以前这里直接把今天写进隐藏框、日历也默认选中今天，结果「时间」看着像已经答过，
   点「进入行程编排」直接跳到地点那一步 —— 人根本没挑过日期。 */
const dateCalendar=createDateCalendar($('trip-calendar'),{today:()=>today,empty:true,onNotice:message=>{
  const status=$('builder-status');
  if(!$('builder-inline')?.contains($('trip-calendar'))||!status)return false;
  if(message){status.dataset.calendar='true';status.textContent=/7|七/.test(message)?(message.includes('取消')?'最多选 7 天，先取消一天再选。':'连续出行最多 7 天，请重选结束日。'):message;}
  else if(status.dataset.calendar){delete status.dataset.calendar;status.textContent='';}
  return true;
 },onChange:s=>{$('date').value=s.dates[0]||'';$('trip-end-date').value=s.dates.at(-1)||'';updateBuilder();}});
watchDay(next=>{
 today=next;
 // 编辑老计划时不丢日期：那趟本来就是过去的，日期要原样留着
 dateCalendar.refresh({dropPast:document.body.dataset.view!=='edit'});
 const view=document.body.dataset.view;
 if(view==='trips')loadTrips();
 else if(view!=='edit')primeHomeTrips();
});
let builderVersion=0,contactSave=null,createRetry=null,contactRetry=null;
let builder={planId:null,lodgingIndex:null,timeReady:false,companions:[],peopleItems:null,peopleTouched:false,placesDone:false,panel:null,returnView:'plan',nodes:[],busy:false,autoStart:false,cityOnly:''};
/* 「安排一次出发」摊在页面上的那几块，原来住在哪儿（见 mountPlanInline）。 */
const inlineParked=[];

async function api(url,options){
  let response,body;
  try{response=await fetch(url,options);}catch(error){
    if(error.name==='AbortError')throw error;
    throw new Error('暂时连不上任我行，请稍后重试。');
  }
  try{body=await response.json();}catch{throw new Error('暂时读不到服务响应，请重试。');}
  if(!response.ok)throw new Error(body.error||'请求失败');
  return body;
}

async function init(){
  mountUi(document);
  mountQuickEntry();
  const params=new URLSearchParams(location.search);
  const requested=resolveView(params.get('view')||'home');
  const direct=['home','plan','trips','inspiration','diary','profile','stamps','relationships'];
  const startView=direct.includes(requested)?requested:'home';
  showView(startView,{scroll:false});
  if(startView==='trips')void loadTrips();
  void loadStartupServices();
  const planId=params.get('plan');
  if(requested==='live' && !planId){
    await openLiveTrip($('home-live'));
  }else if(/^[a-f0-9-]{36}$/i.test(planId||'')){
    await enterJourney(planId,{from:'trips'});

  }
}

async function loadStartupServices(){
  const version=regionVersion;
  try{
    const health=await api('/api/health');
    state.mode=health.mode;
    document.body.dataset.mapMode=health.mode;
    $('map-availability').textContent=health.mode==='sample'?'演示模式 · 地点与通勤为示例数据':'通勤由高德估算，生成后可调整交通方式。';
  }catch{
    document.body.dataset.mapMode='down';
  }
  await initRegions(version);
}
let regionVersion=0,nearbyVersion=0;
function setRegionOptions(id,items,label){
 $(id).innerHTML=`<option value="">${label}</option>`+items.map(item=>`<option value="${esc(id==='city'?item.name:item.adcode)}" data-code="${esc(item.adcode)}" data-center="${esc(item.center||'')}" data-citycode="${esc(item.citycode||'')}">${esc(item.name)}</option>`).join('');
}
function currentRegion(){return Object.fromEntries(['province','city','district'].map(id=>{const option=$(id).selectedOptions[0];return [id,{name:option?.value?option.textContent:'',adcode:option?.dataset.code||'',center:option?.dataset.center||'',citycode:option?.dataset.citycode||''}];}));}
function restoreRegion(req){
 if(req.region){for(const id of ['province','city','district']){const item=req.region[id];if(item?.adcode){const value=id==='city'?item.name:item.adcode;if(!Array.from($(id).options).some(option=>option.value===value)){const option=new Option(item.name,value);option.dataset.code=item.adcode;option.dataset.center=item.center||'';option.dataset.citycode=item.citycode||'';$(id).add(option);}$(id).value=value;}}}
 else if(req.city&&!Array.from($('city').options).some(o=>o.value===req.city)){
 setRegionOptions('city',[{name:req.city,adcode:''}],'选择城市');$('city').value=req.city;setRegionOptions('district',[],'请重新选择区县');
 }
}
function clearNearby(){nearbyVersion++;}
/* 地图上挑过的那一处（approximate=false）；没挑过就按区县参考中心估。 */
function originPlace(){return state.origin&&!state.origin.approximate&&Array.isArray(state.origin.location)?state.origin:null;}
function clearOrigin(){originVersion++;state.origin=null;clearNearby();}
async function ensureRegionOrigin(){
 const region=currentRegion(),code=region.district.adcode,version=regionVersion;
 if(!code)throw new Error('请先选择省、市、区');
 /* 地图上挑过出发地就别再拿区县中心盖掉它 —— 换了区县才重算。 */
 const picked=originPlace();
 if(picked&&(!picked.regionCode||picked.regionCode===code))return;
 if(!region.district.center){const items=await regionChildren(region.city.adcode);if(version!==regionVersion)throw new Error('区域已更改，请重试');const item=items.find(item=>item.adcode===code);if(item)Object.assign(region.district,item);}
 const location=String(region.district.center||'').split(',').map(Number);
 if(location.length!==2||location.some(n=>!Number.isFinite(n)))throw new Error('无法获取区县参考中心，请重新选择区域');
 state.origin={id:'region-'+code,name:region.district.name+'区域参考点',location,adcode:code,category:'origin',source:state.mode,approximate:true,address:region.province.name+region.city.name+region.district.name,citycode:region.district.citycode||region.city.citycode||region.city.adcode};
}
let originVersion=0;
async function regionChildren(code){return (await api('/api/districts?code='+encodeURIComponent(code))).items;}
let retryRegionLoad=null;
function regionFeedback(error=null,retry=null){
 retryRegionLoad=retry;
 $('region-retry').hidden=!retry;
 $('region-message').textContent=error?(error.message||'地区暂时读不到。'):
  document.body.dataset.mapMode==='sample'?'演示模式仅提供示例地点。':'';
}
async function initRegions(version=regionVersion){
 regionFeedback();
 try{
  const provinces=await regionChildren('100000');
  const selected=$('province').selectedOptions[0];
  setRegionOptions('province',provinces,'选择省份');
  if(selected?.value){
   if(!provinces.some(p=>p.adcode===selected.value))$('province').add(selected);
   $('province').value=selected.value;
  }else if(version===regionVersion&&state.mode==='sample'&&provinces.some(p=>p.adcode==='440000')){
   $('province').value='440000';await loadCities(true);
  }
 }catch(error){regionFeedback(error,()=>initRegions());}
}
async function loadCities(chooseDefault=false){
 const version=++regionVersion;
 clearOrigin();regionFeedback();setRegionOptions('city',[],'选择城市');setRegionOptions('district',[],'选择区县');updateBuilder();
 if(!$('province').value)return;
 try{
  const items=await regionChildren($('province').value);
  if(version!==regionVersion)return;
  if(items.length&&items.every(item=>item.level==='district')){
   const province=currentRegion().province;setRegionOptions('city',[province],'选择城市');$('city').value=province.name;setRegionOptions('district',items,'选择区县');
  }else{
   setRegionOptions('city',items,'选择城市');
   if(chooseDefault&&items.some(p=>p.adcode==='440100')){$('city').value='广州市';await loadDistricts(true);}
  }
 }catch(error){if(version===regionVersion)regionFeedback(error,()=>loadCities(chooseDefault));}
 updateBuilder();
}
async function loadDistricts(chooseDefault=false){
 const version=++regionVersion;
 clearOrigin();regionFeedback();setRegionOptions('district',[],'选择区县');updateBuilder();
 const code=currentRegion().city.adcode;if(!code)return;
 try{
  const items=await regionChildren(code);
  if(version!==regionVersion)return;
  setRegionOptions('district',items,'选择区县');
  if(chooseDefault&&items.some(p=>p.adcode==='440106'))$('district').value='440106';
 }catch(error){if(version===regionVersion)regionFeedback(error,()=>loadDistricts(chooseDefault));}
 updateBuilder();
}
$('region-retry').addEventListener('click',()=>retryRegionLoad?.());
$('province').addEventListener('change',()=>loadCities());
$('city').addEventListener('change',()=>loadDistricts());
$('district').addEventListener('change',()=>{regionVersion++;clearOrigin();regionFeedback();updateBuilder();});
const navigation=createNavigation();
let diaryTarget=null;
const diary=createDiary($('rx-paper-journey'),{api,onStage:stage=>{
 if(state.view!=='diary')return;
 document.body.dataset.diaryStage=stage;
 $('bottom-nav').hidden=stage!=='book';
 syncBackGuard();
}});
function openDiary(id,date){
 diaryTarget={id,date};journeyFromView=null;
 showView('diary');
}
const motionViewIds={home:'home-heading',diary:'rx-paper-journey',inspiration:'inspiration-area',profile:'profile-area',plan:'plan-page-heading',trips:'trips-area',stamps:'stamps-area',relationships:'relationships-area'};
const viewMotionPreference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
const departure=createPlanDeparture(document.querySelector('.journal-plane'),viewMotionPreference);
const animateView=createViewMotion({elementFor:view=>$(motionViewIds[view]),reduceMotion:()=>Boolean(viewMotionPreference?.matches),motionPreference:viewMotionPreference});
let footprintReturn=null,footprintVersion=0,planOpenVersion=0;
let tripTicketReturn=null,rootReturn=null;
function restoreRootFocus(view){
 const saved=rootReturn;rootReturn=null;
 if(!saved||saved.view!==view||!saved.trigger.isConnected)return;
 const restore=()=>{
  if(state.view!==view||!saved.trigger.isConnected)return;
  window.scrollTo({top:saved.scrollY,behavior:'instant'});
  saved.trigger.focus({preventScroll:true});
 };
 restore();requestAnimationFrame(restore);
}
function showView(view,{scroll=true,descend=false,motionDirection=null}={}){
  view=resolveView(view);
  if(motionDirection!=='departure'&&document.documentElement?.classList.contains('opening-journal'))departure.cancel();
  if(state.view==='relationships'&&view!=='relationships'&&!leaveRelationshipEditor())return;
  if(state.view!==view)planOpenVersion++;
  const previousPath=navigation.path;
  navigation.visit(view,{descend});
  const previousView=state.view;
  const returningTicket=view==='trips'&&previousView!=='trips'?tripTicketReturn:null;
  if(returningTicket||['home','inspiration','diary','profile','plan'].includes(view))tripTicketReturn=null;
  const returningFootprint=previousView==='date'&&view==='relationships'&&footprintReturn?.button.isConnected?footprintReturn:null;
  if(previousView==='date'&&view!=='date')footprintReturn=null;
  if(previousView==='relationships'&&view!=='relationships')footprintVersion++;
  if(previousView==='edit'&&view!=='edit')state.editScroll=window.scrollY;
  state.view=view;document.body.dataset.view=view;
  document.querySelectorAll('[data-home-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.homeView===view)));
  const root=['home','inspiration','diary','profile'].includes(view);
  $('rx-paper-journey').hidden=view!=='diary';
  if(view!=='diary'){delete document.body.dataset.diaryStage;if(previousView==='diary')diary.pause();}
  $('home-heading').hidden=view!=='home';
  $('plan-page-heading').hidden=view!=='plan';
  $('trips-area').hidden=view!=='trips';
  $('inspiration-area').hidden=view!=='inspiration';
  /* 每次进来都重读：在搜索里刚存下的一条，切回这页就该在。
     不在别处缓存 —— 这页的价格是一次几十行 JSON，缓存反而会让人看到旧列表。
     两块各读各的接口：素材库读不到不该把「想去的地方」也拦住。 */
  /* 这枚圆不属于任何一页，切页先把它收回待机：不收回的话，
     切换页面时收起工具和选择菜单，保留停靠位置。
     哪几页露出来由 CSS 白名单管（见 inspiration.css 末尾）。 */
  restQuickEntry();
  if(view==='inspiration'){mountInspiration();mountShelf();}
  $('profile-area').hidden=view!=='profile';
  if(view==='profile')renderPersonal();
  // 出行者印记是个人页下一级的独立页面：不占底栏、只在面包屑里留一条 个人 / 出行者印记
  $('stamps-area').hidden=view!=='stamps';
  if(view==='stamps')renderStampsPage();
  $('relationships-area').hidden=view!=='relationships';
  if(view==='relationships'&&!returningFootprint)openRelationships();
  $('bottom-nav').hidden=!root;
  if(view==='diary'){
    const target=diaryTarget;diaryTarget=null;
    void diary.open(target,{again:previousView==='diary'});
  }
  document.querySelectorAll('[data-root-view]').forEach(button=>button.setAttribute('aria-current',button.dataset.rootView===view||(button.closest('#bottom-nav')&&view==='trips'&&button.dataset.rootView==='home')||(view==='stamps'&&button.dataset.rootView==='profile')?'page':'false'));
  $('workspace').hidden=view!=='plan';
  $('result-area').hidden=true;
  $('workbench-area').hidden=view!=='edit';document.body.classList.toggle('is-workbench',view==='edit');if(view==='edit'&&state.plan)workbench.setPlan(state.plan);
  $('date-area').hidden=view!=='date';
  $('pick-area').hidden=view!=='pick';
  if(view==='plan')$('criteria-details').open=true;
  /* 「安排一次出发」把三样摊在页面上：进来就摊开，不用一行行点开。
     搬的是编排页里同一份 DOM（见 mountPlanInline），走的时候送回原处 ——
     日历、地区联动、勾选都只有一份，不另写一套。 */
  if(view==='plan')mountPlanInline();else unmountPlanInline();
  if(view==='route')requestAnimationFrame(updateTimelineClock);
  renderNavigation();
  updateBuilder();
  const issues=$('plan-result').querySelector('details.issues');if(issues)issues.open=view==='edit';
  if(returningFootprint){
    returningFootprint.button.focus({preventScroll:true});
    window.scrollTo({top:returningFootprint.scrollY,behavior:'instant'});
  }else if(returningTicket)restoreTripTicket(returningTicket);
  else if(scroll)window.scrollTo({top:view==='edit'&&['route','place'].includes(previousView)?state.editScroll||0:0,behavior:'instant'});
  /* 回到首页就重读一次计划：刚建好的那趟如果不在这里重新取，
     首页会一直停在打开页面那一刻的答案 —— 明明排好了，却看不见。 */
  if(view==='home')primeHomeTrips();
  if(['home','profile'].includes(view)&&previousView!==view)restoreRootFocus(view);
  syncBackGuard();
  animateView(previousView,view,previousPath,motionDirection);
}
/* 手机边缘滑动（网页里就是「后退」）。
   页面原来一条历史都不压，所以一滑就整个退出去了 —— 人还没回过神，页面已经没了。
   这里只在「有上一级」或「有弹层开着」时压一条哨兵：滑动先落在这条上，被我们接住，
   改成点画面里的「返回上一级」或关掉最上面的层；回到最外层就把哨兵收回来，
   再滑一次才是真的离开。
   层级仍由 navigation 说了算，历史只当一道闸 —— 不另起一套视图栈。 */
let backGuard=false,backSwallow=0;
function explicitQuickPanel(){
 return document.querySelector('#insp-quick[data-open="true"], #insp-chat[data-open="true"], #insp-fish[data-open="true"]');
}
function backNeeded(){return (state.view==='diary'&&diary.isNested())||navigation.path.length>1||Boolean(document.querySelector('dialog[open], .jm')||explicitQuickPanel());}
function syncBackGuard(){
 if(backNeeded()){if(!backGuard){backGuard=true;history.pushState({backGuard:1},'');}return;}
 if(backGuard){backGuard=false;backSwallow++;history.back();}
}
/* 弹层是各模块自己 showModal 的，这里不逐个去接：看 open 属性的变化就够了 */
new MutationObserver(syncBackGuard).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','data-open']});
function closeTopLayer(){
 const layers=[...document.querySelectorAll('dialog[open]')];
 const top=document.activeElement?.closest('dialog[open]')||layers.at(-1);
 if(top){
  // Use each dialog's cancel/close lifecycle, including unsaved entries and in-flight saves.
  if(typeof top.requestClose==='function')top.requestClose();
  else if(top.dispatchEvent(new Event('cancel',{cancelable:true})))top.close();
  return true;
 }
 const journey=document.querySelector('.jm');
 if(journey){journey.dispatchEvent(new Event('app:journey-back'));return true;}
 if(explicitQuickPanel()){restQuickEntry();return true;}
 if(state.view==='diary'&&diary.back())return true;
 const pickerCancel=document.querySelector('body[data-view="edit"] .wb-timepick header [data-wt-cancel]')||
  document.querySelector('body[data-view="edit"] .wb-daypick .wd-cancel');
 if(pickerCancel){pickerCancel.click();return true;}
 const map=document.querySelector('body[data-view="edit"] .wb-map');
 return Boolean(map&&!map.dispatchEvent(new Event('app:map-back',{cancelable:true})));
}
document.addEventListener('app:overlay-back',event=>{if(closeTopLayer())event.preventDefault();});
addEventListener('popstate',()=>{
 /* 收哨兵那一下是我们自己发的 */
 if(backSwallow>0){backSwallow--;return;}
 backGuard=false;
 if(closeTopLayer()){syncBackGuard();return;}
 const back=$('page-back');
 if(navigation.path.length>1&&back&&!back.hidden){syncBackGuard();back.click();}
});
/* personal.js 不认识导航：它只发事件，这里接住 —— 面包屑、返回、底栏高亮都走同一套 */
document.addEventListener('app:view',event=>{
 const view=String(event.detail||'');
 if(view)showView(view);
});
async function toggleCriteria(){if(entryBusy||contextSwitchBusy||state.view==='route'&&!await saveVisibleEntry())return;if(state.view==='route'&&state.plan){draftRequest=structuredClone(state.plan.request);chosenPlaces=selectedPlanPlaces(state.plan);}showView('plan',{descend:true});clearNearby();}
$('edit-criteria').addEventListener('click',toggleCriteria);
function navigationLabel(view,index){
 if(view==='plan')return navigation.path.slice(0,index).includes('edit')?'修改条件':uiName('plan');
 if(view==='route')return `${state.plan?.request?.city||''}行程`;
 return {home:'计划',diary:'日记',trips:'行程',pick:'选择地点',edit:'安排行程',date:'行程回顾',profile:'个人',stamps:'出行者印记',inspiration:'灵感',relationships:'关系档案'}[view]||view;
}
function renderNavigation(){
 const path=navigation.path,hasParent=path.length>1;
 $('page-back').hidden=!hasParent;$('page-back-label').textContent='返回上一级';
 $('page-back').setAttribute('aria-label',hasParent?'返回'+navigationLabel(path.at(-2),path.length-2):'返回上一级');
 $('page-path').hidden=!hasParent;
 $('page-path').innerHTML=path.map((view,i)=>`<li>${i<path.length-1?`<button type="button" data-path-index="${i}">${esc(navigationLabel(view,i))}</button><span aria-hidden="true">/</span>`:`<span aria-current="page">${esc(navigationLabel(view,i))}</span>`}</li>`).join('');
 if(path.at(-1)==='relationships'){
  const area=$('relationships-area'),editing=area.querySelector('#rel-form'),detail=area.querySelector('.rel-detail');
  const current=$('page-path').lastElementChild;
  if(current&&(editing||detail)){
    const wasEdit=editing&&editing.querySelector('h1')?.textContent==='编辑档案';
    const label=editing?(wasEdit?'编辑':'新建'):'查看档案';
    current.innerHTML=`<button type="button" data-rel="${editing?'cancel':'list'}">${wasEdit?'返回档案':'关系档案'}</button><span aria-hidden="true">/</span>`;
    $('page-path').insertAdjacentHTML('beforeend',`<li><span aria-current="page">${esc(label)}</span></li>`);
  }
 }
 if(hasParent)requestAnimationFrame(()=>{$('page-path').scrollLeft=$('page-path').scrollWidth;});
}
const relationshipNav=new MutationObserver(()=>{if(state.view==='relationships')renderNavigation();});
relationshipNav.observe($('relationships-area'),{childList:true});
async function returnToLevel(index){
 if(entryBusy||contextSwitchBusy||pickBusy||directTimeBusy||workbench.isBusy())return;
 if(state.view==='route'&&!await saveVisibleEntry())return;
 const target=navigation.path[index];
 if(!target||index>=navigation.path.length-1)return;
 if(state.view==='relationships'&&target!=='relationships'&&!leaveRelationshipEditor())return;
 // Revisiting selection after editing uses the latest saved stops, not an empty draft.
 if(['route','edit','date'].includes(state.view)&&['plan','pick'].includes(target)&&state.plan){
  draftRequest=structuredClone(state.plan.request);chosenPlaces=selectedPlanPlaces(state.plan);
 }
 const next=navigation.backTo(index);if(!next)return;
 if(next==='relationships'&&historyOrigin){requestRelationship(historyOrigin);historyOrigin=null;}
 showView(next,{motionDirection:'back'});
 if(next==='pick')renderPicks();
 if(next==='trips')await loadTrips();
}
$('page-back').addEventListener('click',()=>{/* 从素材库定的日子，在这里退出了就不再算数：回来也不该把那天的选择悄悄换掉 */if(state.view==='plan')inspirationDayPending=null;returnToLevel(navigation.path.length-2);});
$('page-path').addEventListener('click',event=>{const button=event.target.closest('[data-path-index]');if(button)returnToLevel(Number(button.dataset.pathIndex));});

let tripsVersion=0,showDeletedPlans=false;
// 当前标签与方向：这两个只活在内存里，刷新回到「全部 · 近→远」——
// 筛选是看一眼的姿势，不是要记住的设置
let tripsFilter='all',tripsOrderDesc=true;
/* 从首页「在路上」进来、而今天确实没有要走的行程时，行程页顶上挂着这句。
   它说的是「今天」，不是这一栏 —— 一动筛选（或从别的入口进来）就收掉。 */
let tripsToday=false;
// 行程页与首页小字共用同一份列表缓存：首页不该为了一句「3 趟 · 明天」再多发一次请求
let homeTripsCache=null;
const trashBtn=$('trips-trash');
if(trashBtn)trashBtn.addEventListener('click',()=>{showDeletedPlans=!showDeletedPlans;loadTrips();});
document.querySelectorAll('[data-trips-filter]').forEach(btn=>btn.addEventListener('click',()=>{
 const same=tripsFilter===btn.dataset.tripsFilter;
 const hadNote=tripsToday;
 tripsToday=false;
 if(same&&!hadNote)return;
 tripsFilter=btn.dataset.tripsFilter;
 redrawTrips();
}));
const tripsOrderBtn=$('trips-order');
if(tripsOrderBtn)tripsOrderBtn.addEventListener('click',()=>{tripsOrderDesc=!tripsOrderDesc;redrawTrips();});

/* ── 历史计划 · 票据 ─────────────────────────────────────────
   卡恒定 600×92：日期块 | 票身 | 票根
   点票身=向下抽附页（列全部途经点）  点票根=撕票进去
   1 站不抽附页，直接进详情，也不挂符号 */
const HP_MONTH=['一','二','三','四','五','六','七','八','九','十','十一','十二'];
// 地名归一：黄冈市→黄冈 / 上海城区→上海 / 英山县→英山 / 重庆郊县→重庆
const hpPlain=name=>{const raw=String(name||'').trim();return raw?raw.replace(/(特别行政区|自治区|自治州|地区|城区|郊县|林区|新区|市|省|县|区)$/,'')||raw:'';};
const hpShort=name=>{const text=String(name??'').replace(/^示例·/,'');return text.length>18?text.slice(0,17)+'…':text;};
const hpDateParts=date=>{
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date||''));
 if(!m)return{month:'',day:'--',week:''};
 const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
 return {month:HP_MONTH[Number(m[2])-1]+'月',day:m[3],week:'日一二三四五六'[d.getDay()]};
};
/* 会期的最后一天。计划可以跨天（endDate）也可以跳日（selectedDates），
   判断「这一趟算未来还是算过去」只能看最后一天 —— 用 date 会把
   昨天出发、明天返程的三天行程错判成过去。 */
const hpDates=plan=>{
 const dates=(Array.isArray(plan.selectedDates)?plan.selectedDates:[]).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d)));
 if(plan.dateMode==='flexible'&&dates.length)return [...new Set(dates)].sort();
 return [...new Set([plan.date,plan.endDate,...dates].filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d))))].sort();
};
const hpLastDate=plan=>hpDates(plan).at(-1)||'';
const hpFirstDate=plan=>hpDates(plan)[0]||'';
// 会期盖住今天没有：首页「在路上」不等到按下「逛完了」才出现，就靠它认「今天有票」
const hpCoversToday=plan=>{
 const first=hpFirstDate(plan),last=hpLastDate(plan);
 if(plan.dateMode==='flexible')return hpDates(plan).includes(today);
 return Boolean(first&&last)&&first<=today&&today<=last;
};
// 距今天几天：负=已过去，0=今天。时区必须锚在上海，否则跨零点会差一天。
const hpDaysAway=date=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||'')))return null;
 const day=t=>new Date(t+'T00:00:00+08:00').getTime();
 return Math.round((day(date)-day(today))/86400000);
};
const hpNextDate=plan=>hpCoversToday(plan)?today:hpDates(plan).find(date=>date>=today)||'';
const hpAwayText=days=>days===0?'今天':days===1?'明天':days===2?'后天':days>0?days+' 天后':'已过 '+(-days)+' 天';
// 大字按地理跨度三档：同城写市名 / 同省多市写省名+城数 / 跨省写「省 → 省」
function hpScope(places){
 const provs=[...new Set(places.map(p=>hpPlain(p.p)).filter(Boolean))];
 const cities=[...new Set(places.map(p=>hpPlain(p.c)).filter(Boolean))];
 if(provs.length>1)return{a:provs[0],b:provs[provs.length-1],arrow:true};
 if(cities.length>1)return{a:provs[0]||cities[0],more:cities.length+' 城'};
 return {a:cities[0]||provs[0]||'地点待补'};
}
// 首站 …… 末站：中间是一串牵引圆点（票面的写法），不是箭头
function hpSubline(places){
 if(!places.length)return '<b class="hp-empty">还没选地点</b>';
 if(places.length===1)return '<b class="hp-a">'+esc(hpShort(places[0].n))+'</b>';
 return '<b class="hp-a">'+esc(hpShort(places[0].n))+'</b><i class="hp-leader"></i><b class="hp-b">'+esc(hpShort(places[places.length-1].n))+'</b>';
}
// 附页行：行首是日期数字，同一天的第二站起退化成「·」
function hpRows(places){
 let lastDate='';
 return places.map((p,i)=>{
  const date=String(p.t||''),repeat=date&&date===lastDate;
  if(date)lastDate=date;
  const prevCity=i?hpPlain(places[i-1].c):hpPlain(p.c);
  const city=hpPlain(p.c);
  const tag=(i===0||!city||city===prevCity)?'':city;
  return {mark:repeat?'·':(date?date.slice(8):'·'),name:p.n,tag,repeat};
 });
}
function hpLeaf(places,id,when){
 const two=places.length>3;
 const limit=two?4:3;
 let rows=hpRows(places),rest=rows.length-limit;
 if(rest>0)rows=rows.slice(0,limit);
 const rowsHtml=rows.map(r=>'<li><b>'+esc(r.mark)+'</b><span>'+esc(hpShort(r.name))+'</span><i></i>'+(r.tag?'<em>'+esc(r.tag)+'</em>':'')+'</li>').join('');
 const foot=[rest>0?'还有 '+rest+' 处':'',when||''].filter(Boolean).join(' · ');
 return '<div class="hp-slot" aria-hidden="true" inert><div class="hp-leaf'+(two?' two':'')+'"'+(two?' style="--rows:'+Math.ceil(rows.length/2)+'"':'')+'>'
  +'<ol class="hp-rows">'+rowsHtml+'</ol>'
  +(foot?'<p class="hp-more">'+esc(foot)+'</p>':'')
  +'<button type="button" class="hp-leaf-remove" data-plan-delete="'+esc(id)+'">移到已删除</button></div></div>';
}
function hpRecord(plan,deleted,opts){
 const places=Array.isArray(plan.places)?plan.places:[];
 const n=places.length,dp=hpDateParts(plan.date),scope=n?hpScope(places):{a:plan.city||plan.title||'未选地点'},canOpen=!deleted;
 if(scope.a==='地点待补')scope.a=hpShort(plan.title||plan.city||places[0]?.n||'地点待补');
 const resume=!!(plan.hasPendingEdit&&!plan.runTouched&&!deleted);
 const pendingLabel='待确认';
 // 票面不再印时间窗口：每天几点出发、几点收工现在由日程里逐天决定，行程级的起止只是兜底默认值。
 // 四态都要印：漏了 planned 的时候，「下周要去」和「上周去过」在票面上长得一模一样。
 // 会期已过的两种「非结束」状态不能沿用原词，因为它们已经不在「未来出行」里了：
 //   进行中 → 没结束（走完了忘了点结束）
 //   待出发 → 已过期（定了日子但没去成；标签就叫「已过期」，别再换词）
 // 印原词的话，历史页会挂着一张三周前的「进行中」，读起来像数据坏了。
 const away=hpDaysAway(hpLastDate(plan)),overdue=away!==null&&away<0;
 // opts.state 可以把它整个压掉：正在路上那块已经有标题，票根再印一遍是同一句话说两次
 const stateLabel=opts&&opts.state!==undefined?opts.state:(plan.status==='active'?(overdue?'没结束':'进行中'):plan.status==='ended'?'已结束':plan.status==='draft'?'草稿':plan.status==='planned'?(overdue?'已过期':'待出发'):'');
 // 票根上现在只留一件事：走完的那趟，它是「分享行程」—— 撕下来就能把这一趟
 // 做成一段话和一张图（文案与出图都从这里进）。其余状态仍印状态词，
 // 因为一张票得先看得出自己在哪一段，再谈能不能带走。
 // 天数和票号都不在票根上了：天数挪到票身（城市后面），票号去掉 ——
 // 它本来是印刷感，但票根一旦要当按钮用，编号就成了按钮上的一行杂字。
 const shareable=plan.status==='ended'&&!deleted&&n>0;
 // 票根分两层：外层只管投影、内层才是那张纸。
 // 因为 mask 会把自身的 drop-shadow 一起裁掉 —— 纸的厚度就没了。
 // 分享、恢复与继续编辑均可使用键盘。其他状态沿用票身入口。
 const stubTag=shareable||resume||deleted?'button':'span';
 const stub='<'+stubTag+(stubTag==='button'?' type="button"':'')+' class="hp-stub'+(deleted?' hp-restore':shareable?' hp-stub-share':resume?' hp-resume':'')+'" title="'+(deleted?'恢复计划':resume?'继续编辑':shareable?'撕下票根，把这一趟做成图文':'撕下票根，进入这一趟')+'"'
  +(deleted?' data-plan-restore="'+esc(plan.id)+'"':shareable?' data-story-plan="'+esc(plan.id)+'"':' data-open-plan="'+esc(plan.id)+'"')+'>'
  +'<span class="hp-stub-paper">'
  +(deleted?'<span class="hp-state hp-reopen">恢复计划</span>':resume?'<span class="hp-state hp-reopen">继续编辑</span>':stateLabel?'<span class="hp-state'+(plan.status==='active'?' live':'')+'">'+stateLabel+'</span>':'')
  +(shareable?'<span class="hp-share">分享行程</span>'
   /* 状态被外层压掉了（「正在路上」那块，标题已经写着「正在路上 · 第 3 天」），
      票根不能就这么空着 —— 印总天数，跟标题里的「第 3 天」不是同一件事 */
   :deleted||stateLabel?'':'<span class="hp-stub-days">'+(Number(plan.dayCount)||1)+' 天</span>')
  +'</span></'+stubTag+'>';
 // data-plan-status：点击时要靠它分流 —— 正在走的那趟进「旅途」，其余的进「安排行程」
 return '<article class="hp-rec'+(canOpen?' can-open':'')+'" data-rec="'+esc(plan.id)+'" data-plan-status="'+esc(plan.status||'')+'">'
  +'<button '+(deleted?'disabled ':'')+'class="hp-card" type="button" data-open-plan="'+esc(plan.id)+'">'
  // 票身也是两层：外层只管投影、内层才是那张纸。
  // 原因是 mask 会把同一个元素自己的 box-shadow / filter 一起裁掉 ——
  // 之前票身这么做，投影只剩左右两个角，票根却有完整投影，两张纸的厚度就不一样了。
  +'<span class="hp-plate" aria-hidden="true"><span class="hp-plate-paper"></span></span>'
  +'<span class="hp-date"><i>'+esc(dp.month)+'</i><b>'+esc(dp.day)+'</b><s>'+(dp.week?'周'+dp.week:'')+'</s></span>'
  +'<span class="hp-body"><span class="hp-gl">'+esc(scope.a)
  +(scope.arrow?'<u>→</u>'+esc(scope.b):scope.more?'<span class="hp-scope-n">'+esc(scope.more)+'</span>':'')
  // 天数从票根挪到城市名后面：它是这一趟的量级，跟城市同级；
  // 票根那块地方让给了「分享行程」，一张 92px 的纸装不下两件事。
  // 正在走的那趟不印 —— 「历时」是走完之后的说法，它还没走完。
  +(plan.status==='active'||(Number(plan.dayCount)||1)<=1?'':'<span class="hp-days">'+plan.dayCount+' 天</span>')
  +(canOpen?'':(n?'<span class="hp-count">'+n+' 站</span>':''))+'</span>'
  +(resume?'<span class="hp-line hp-pending">'+pendingLabel+((plan.pendingStops||0)>plan.stops?'<span class="hp-added"> · 新增 '+(plan.pendingStops-plan.stops)+' 处</span>':'')+'</span>':n?'<span class="hp-line">'+hpSubline(places)+'</span>':'')+'</span>'
  +'</button>'
  // 孔壁的一圈暗边。它必须跨过接缝、画在票根之上 ——
  // 分给两侧各画半圈的话，接缝处会断成两个 C，像纸被剪开过
  +'<span class="hp-hole-ring" aria-hidden="true"></span>'
  // 票根与撕口残痕都是 card 的兄弟：撕的时候票身要能单独裁短，票根要能飞出卡外
  +stub
  // 手机也能从站数展开管理单站票，恢复操作在已删除的票根上。
  +(canOpen?'<button class="hp-expand" type="button" aria-expanded="false" aria-label="展开途经点和行程操作">'
   +(n?'<span class="hp-count">'+n+' 站</span>':'')+'<span class="hp-chev"></span></button>':'')
  +(canOpen?hpLeaf(places,plan.id):'')
  +(deleted?'':'<button type="button" class="history-delete" data-plan-delete="'+esc(plan.id)+'">删除计划</button>')
  +'</article>';
}
function hpToggle(rec,open){
 const slot=rec.querySelector('.hp-slot'),leaf=rec.querySelector('.hp-leaf'),expander=rec.querySelector('.hp-expand');
 if(!slot)return;
 rec.classList.toggle('open',open);
 slot.inert=!open;
 slot.setAttribute('aria-hidden',open?'false':'true');
 slot.style.height=open?(leaf.offsetHeight+8)+'px':'0px';
 if(expander){
  expander.setAttribute('aria-expanded',open?'true':'false');
  expander.setAttribute('aria-label',open?'收起途经点和行程操作':'展开途经点和行程操作');
 }
}
// 向下展开会把后面推下去：靠近页底的卡展开后可能出屏，回头拉一把
function hpEnsureVisible(rec){
 const reduce=Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
 setTimeout(()=>{
  const over=rec.getBoundingClientRect().bottom-(window.innerHeight-28);
  if(over>0)window.scrollBy({top:Math.min(over,220),behavior:reduce?'auto':'smooth'});
 },reduce?0:480);
}
// ── 版式：月份在左边距里当旁注（marginalia），票列本身不动
//    一张纯列表读作"网页"；有了月份栏和引线，它才读作"簿册"。
//    月份标签必须放到 600 列之外（left 负值），所以 #trips-area 不能 overflow:hidden
function hpGroupKey(plan){
 const m=/^(\d{4})-(\d{2})/.exec(String(plan.date||''));
 return m?m[1]+'-'+m[2]:'';
}
function hpGroupLabel(key){
 const m=/^(\d{4})-(\d{2})$/.exec(key||'');
 if(!m)return {year:'',month:'待定'};
 return {year:m[1],month:HP_MONTH[Number(m[2])-1]+'月'};
}
function hpGroupHead(key,count,showYear){
 const lb=hpGroupLabel(key);
 // 趟数不再甩到 600 列的最右端（那里离月份 500px，读作两个无关的标签），
 // 而是跟着月份一起留在页边 —— 页边注本来就是一整条
 return '<p class="hp-group" aria-hidden="true"><i>'+(showYear&&lb.year?'<u>'+esc(lb.year)+'</u>':'')+esc(lb.month)+'<b>'+count+' 趟</b></i></p>';
}
// 概览行：编辑版面必须有一行"数据"，否则刊头下面是空的
function hpSummary(items){
 const total=items.length;
 const cities=new Set(),days=items.reduce((s,p)=>s+(Number(p.dayCount)||1),0);
 items.forEach(p=>(Array.isArray(p.places)?p.places:[]).forEach(x=>{const c=hpPlain(x.c);if(c)cities.add(c);}));
 return [total+' 趟',cities.size+' 城',days+' 天'];
}
/* 票册：一段里的排法 —— 月份页边注 + 票。
   顺序由外层给：未去过是下一趟排最前（正序），其余从最近的往前翻（倒序）。

   段内只有一个月的时候不印月份注：段头已经说过这一段是什么时候的事，
   再挂一条「十月 · 1 趟」只是把同一句话说第二遍。跨月才需要页边注导航。 */
function hpBookHtml(list,deleted,{leadNote=true}={}){
 let last='',lastYear='',html='',first=true;
 const counts={};list.forEach(p=>{const k=hpGroupKey(p);counts[k]=(counts[k]||0)+1;});
 const monthNotes=Object.keys(counts).length>1;
 for(const plan of list){
  const key=hpGroupKey(plan),lb=hpGroupLabel(key);
  // 段内第一次换月不印注：它就压在段头正下方，两行字会挤成一块
  if(monthNotes&&key!==last){
   if(leadNote||!first)html+=hpGroupHead(key,counts[key],lb.year&&lb.year!==lastYear);
   last=key;
  }
  if(lb.year)lastYear=lb.year;
  html+=hpRecord(plan,deleted);
  first=false;
 }
 return html;
}
/* 排序用**票面日期**（哪天出发），不是会期末日 ——
   票上印的是起始日，按会期末日排会出现「10 月 15 在 10 月 16 上面」，
   明明是对的（那趟 15 号出发 17 号才回），读起来却像乱序。
   会期末日只用来判断"过去了没有"。 */
const hpSortDate=plan=>/^\d{4}-\d{2}-\d{2}$/.test(String(plan.date||''))?String(plan.date):'';
const hpByDate=(a,b,asc)=>{
 const da=hpSortDate(a),db=hpSortDate(b);
 if(!da&&!db)return 0; if(!da)return 1; if(!db)return -1;
 return asc?(da<db?-1:da>db?1:0):(db<da?-1:db>da?1:0);
};
/* ── 行程 · 一栏五筛 ────────────────────────────────────────
   一枚标签对应一种状态，不再分「大卷 / 小类」两层：

     全部    按出发日通读，方向可切（近→远 / 远→近）
     进行中  已经出发、还没结束的那趟
     待出发  日子定了、人还没走
     已结束  走完的
     已过期  日子过了、人没去
            判定只看两件事：状态还是「待出发」（没结束、也没被按下「逛完了」），
            并且会期最后一天早于今天。末日就是今天 → 仍算待出发；
            出发日过了但返程日还没到（跨天行程）→ 也仍算待出发。

   拆到这个粒度，每个标签下都只有一种票，所以节头一律不印 ——
   点「已结束」还要先读一行「已结束」，那是同一句话说两遍。

   草稿暂时不出现在这里（用户定的）：它是没填完的纸，不是行程。
   计数、列表、「以上共 N 张」都不含它。将来给草稿单独设计入口。

   进行中在两处出现，各有各的理由：
   - 「全部」里它被钉在筛选条下方（.trips-now），且不再进流水 ——
     按日期排它会淹没在十几张旧票里，而它是整页唯一需要现在动手的。
   - 「进行中」里它就是一枚普通票，票面报「第 N 天」，比再印一次
     「进行中」多给一条信息。 */
const tripsKind=plan=>{
 if(plan.status==='ended')return 'past';
 if(plan.status==='active')return 'active';
 if(plan.status==='draft')return 'draft';
 const last=hpLastDate(plan);
 if(!last)return 'future';               // 日子还没定，仍算要去的一趟
 const days=hpDaysAway(last);
 return days!==null&&days<0?'expired':'future';
};
// 行程页只认这五种里的四种：草稿先不显示
const TRIPS_HIDDEN_KIND='draft';
// 出发日到今天隔了几天 → 第几天（正在路上的那趟用）
const tripsDayOf=plan=>{
 const selected=hpDates(plan);
 if(plan.dateMode==='flexible'&&selected.length&&today<=selected.at(-1))return Math.max(1,selected.filter(date=>date<=today).length);
 const away=hpDaysAway(hpSortDate(plan));
 return away!==null&&away<=0?(-away+1):1;
};
/* 进行中的行程不会自己过期 —— 按下第一下「逛完了」就一直算在走，直到
   有人把它结束掉。所以真会出现「上个月出发、到今天还挂着」的票：
   这时候再报「第 21 天」，读起来像行程有 21 天，其实早就该收尾了。
   超过会期就换一种说法，提醒该结束了。 */
const tripsLiveLabel=(plan,long)=>{
 const day=tripsDayOf(plan),span=Math.max(1,plan.dayCount||1);
 // 多给一天：晚上出发、第二天早上才想起来点结束，是常事，不算「停住」
 if(day>span+1){
  const late=day-span;
  return long?'停了 '+late+' 天 · 点开收尾':'停 '+late+' 天';
 }
 return long?'第 '+day+' 天 · 点开继续':'第 '+day+' 天';
};
/* 一节：印哪些票、朝哪个方向翻。key 与标签同名，一一对应。
   future 是「最近要出发的先」，其余都是「最近的先」。 */
const TRIPS_SECTIONS=[
 {key:'active',title:'进行中',asc:false},
 {key:'future',title:'待出发',asc:true},
 {key:'past',title:'已结束',asc:false},
 {key:'expired',title:'已过期',asc:false}
];
const TRIPS_EMPTY={
 active:'现在没有正在走的行程。',
 future:'没有要出发的行程。',
 past:'还没有走完的行程。',
 expired:'没有过期的行程。'
};
/* 标签上的数就是那个标签里票的数量，点进去多少张这里就是多少。
   「全部」含正在路上那趟 —— 它也在页面上，漏掉它才对不上。 */
function tripsCounts(items){
 const counts={all:0,active:0,future:0,past:0,expired:0};
 items.forEach(plan=>{
  const kind=tripsKind(plan);
  if(kind===TRIPS_HIDDEN_KIND)return;
  counts.all+=1;
  if(counts[kind]!==undefined)counts[kind]+=1;
 });
 return counts;
}
function tripsFilterRender(counts){
 if(!counts)$('history-companions').hidden=true;
 document.querySelectorAll('[data-trips-filter]').forEach(btn=>{
  const key=btn.dataset.tripsFilter;
  const on=key===tripsFilter;
  btn.classList.toggle('is-on',on);
  btn.setAttribute('aria-selected',on?'true':'false');
  const n=counts?counts[key]||0:0;
  // 0 张的标签压淡：留着位置（顺序不能跳），但一眼知道是空的
  btn.classList.toggle('is-zero',Boolean(counts)&&!n);
  const em=btn.querySelector('em');
  if(em)em.textContent=n?String(n):'';
 });
 // 「已删除」是个只读抽屉：标签与方向对它没有意义
 const bar=document.querySelector('#trips-area .trips-bar');
 if(bar)bar.hidden=Boolean(showDeletedPlans);
 if(tripsOrderBtn){
  // 方向只对「全部」那份流水有意义：其余四个标签各自只有一种票，
  // 顺序是定好的（要出发的先来、过去的先近后远）。
  tripsOrderBtn.hidden=tripsFilter!=='all'||!counts||counts.all-counts.active<2;
  tripsOrderBtn.textContent=tripsOrderDesc?'新到旧 ↓':'旧到新 ↑';
  tripsOrderBtn.setAttribute('aria-label',tripsOrderDesc?'日期从新到旧，点按改为从旧到新':'日期从旧到新，点按改为从新到旧');
 }
}
/* 进行中：钉在筛选条下方的一枚独立票。
   页面上只有这一处是「现在」的语气，其余都是回头看 —— 所以给它一个
   自己的位置，而不是塞进流水里跟十几张旧票一起排队。
   只在「全部」出现：其余标签要么不关心它（待出发/已结束/已过期），
   要么它就是主角（进行中自己那一栏，走正常列表）。 */
function tripsNowRender(active,filter='all'){
 const box=$('trips-now');
 if(!box)return;
 if(!active.length||filter!=='all'){box.hidden=true;box.innerHTML='';return;}
 box.hidden=false;
 // 最近出发的在最上面 —— 那才是「正在走」的那趟；停住的老票排在后面，
 // 它自己票面上写着「停 N 天」，不用靠位置提醒。
 active=active.slice().sort((a,b)=>hpByDate(a,b,false));
 const head=active.length>1
  ?active.length+' 趟 正在走'
  :tripsLiveLabel(active[0],true);
 box.innerHTML='<p class="trips-now-head"><b><s aria-hidden="true"></s>正在路上</b>'
  +'<em>'+esc(head)+'</em></p>'
  +active.map(plan=>hpRecord(plan,false,{state:''})).join('');
}
// 「进行中」标签里的票：票面报第几天，比再印一次标签名多给一条信息
const tripsActiveHtml=list=>list.map(plan=>hpRecord(plan,false,{state:tripsLiveLabel(plan,false)})).join('');
/* head=false：这一节不印节头（标签下只有它，或是「已删除」抽屉）。
   收起时必须清空 body —— 留着旧票会让页面里凭空多出一堆不可见的 DOM，
   计数、无障碍树、调试都会读到它们。 */
function tripsGroupRender(key,title,note,html,show=true,head=true){
 const group=document.querySelector('#trips-list [data-trips-group="'+key+'"]');
 if(!group)return;
 group.hidden=!show;
 group.classList.toggle('is-headless',!head);
 if(!show){const stale=group.querySelector('.trips-group-body');if(stale)stale.innerHTML='';return;}
 const b=group.querySelector('b'),em=group.querySelector('em'),body=group.querySelector('.trips-group-body');
 if(b)b.textContent=title||'';
 if(em)em.textContent=note||'';
 if(body)body.innerHTML=html;
}
/* 第一个可见的节要抹掉上边框 —— 它头顶就是筛选条那根线。
   CSS 没有「第一个非 hidden 的兄弟」，只能渲染完再标一次。 */
function tripsMarkFirst(box){
 const first=box.querySelector('.trips-group:not([hidden])');
 box.querySelectorAll('.trips-group').forEach(group=>group.classList.toggle('is-first',group===first));
}
const tripsCloseAll=()=>{
 TRIPS_SECTIONS.forEach(s=>tripsGroupRender(s.key,'','','',false,true));
 tripsGroupRender('all','','','',false,false);
};
// 只在已结束的票据中筛选。保留未筛选的缓存，避免改变首页、垃圾箱或其他标签的计数。
let historyOrigin=null,historyChoice='',historyName='';
const historySelect=$('history-companion');
function resetHistoryChoice(){
 historyChoice='';historyName='';
}
function historyFilter(past){
 const bar=$('history-companions');
 bar.hidden=tripsFilter!=='past'||showDeletedPlans;
 if(bar.hidden)return past;
 const people=new Map(),counts=new Map();
 let solo=false;
 for(const ticket of past){
  if(ticket.historyCompanions?.length===0)solo=true;
  for(const person of ticket.historyCompanions||[]){
   const key='person:'+person.id;
   if(!people.has(key)){
    people.set(key,person);
    const label=person.source+':'+person.name;
    counts.set(label,(counts.get(label)||0)+1);
   }
  }
 }
 const options=[new Option('全部同行人','')];
 if(solo)options.push(new Option('独自出行','solo'));
 const sameName=new Map();
 for(const [key,person] of people){
  const label=person.source+':'+person.name;
  const index=(sameName.get(label)||0)+1;
  sameName.set(label,index);
  const origin=person.source==='temporary'?' · 临时':person.source==='snapshot'?' · 历史记录':'';
  const suffix=counts.get(label)>1?'（'+index+'）':'';
  options.push(new Option(person.name+suffix+origin,key));
 }
 if(historyChoice&&!options.some(o=>o.value===historyChoice))
  options.push(new Option(historyName,historyChoice));
 historySelect.replaceChildren(...options);
 historySelect.value=historyChoice;
 bar.hidden=!historyChoice&&options.length===1;
 const shown=historyChoice?past.filter(p=>historyChoice==='solo'?p.historyCompanions?.length===0:
   p.historyCompanions?.some(person=>'person:'+person.id===historyChoice)):past;
 $('history-matches').textContent=shown.length+' 趟';
 return shown;
}
historySelect.addEventListener('change',()=>{
 historyChoice=historySelect.value;historyName=historySelect.selectedOptions[0]?.textContent||'';
 redrawTrips();
});
$('relationships-area').addEventListener('click',event=>{
 const b=event.target.closest('[data-past-with]');
 if(!b||entryBusy||contextSwitchBusy||state.view!=='relationships')return;
 historyOrigin=b.dataset.pastWith;historyChoice='person:'+historyOrigin;historyName=b.dataset.name;
 tripsToday=false;showDeletedPlans=false;tripsFilter='past';
 showView('trips');loadTrips();
});
let tripsItems=null;
function redrawTrips(){
 if(tripsItems&&!showDeletedPlans){renderTrips(tripsItems);return;}
 loadTrips();
}
async function loadTrips(){
 const version=++tripsVersion;
 const list=$('trips-list'),message=$('trips-message');
 if(!list)return;
 list.setAttribute('aria-busy','true');
 try{
  const {items}=await api('/api/plans'+(showDeletedPlans?'?deleted=1':'?historyCompanions=1'));
  if(version!==tripsVersion)return;
  message.replaceChildren();
  if(!showDeletedPlans){
   tripsItems=items;
   homeTripsCache=items.map(({historyCompanions,...summary})=>summary);
   refreshHomeTrips(homeTripsCache);
  }
  refreshTripTickets(items);
 }catch(error){
  if(version!==tripsVersion)return;
  if(showDeletedPlans||!tripsItems){
   tripsCloseAll();tripsNowRender([]);$('trips-empty').hidden=true;tripsFilterRender(null);
  }else refreshTripTickets(tripsItems);
  message.innerHTML=esc(error.message)+' <button type="button" class="text-link" data-retry-trips>重试</button>';
  if(trashBtn)trashBtn.textContent=showDeletedPlans?'返回行程':'已删除';
 }finally{if(version===tripsVersion)list.removeAttribute('aria-busy');}
}
$('trips-message').addEventListener('click',event=>{if(event.target.closest('[data-retry-trips]'))loadTrips();});
// Only preserve the reader's place when refreshing data. Deliberate filter and
// sort changes continue to use renderTrips directly.
function refreshTripTickets(items){
 const focused=document.activeElement;
 const position=state.view==='trips'&&focused?.matches('.hp-card[data-open-plan],.trip-draft-row [data-open-plan]')?tripTicketPosition(focused):null;
 renderTrips(items);
 if(position)restoreTripTicket(position);
}
function renderDrafts(items){
 const box=$('trips-drafts');
 let unopened='';
 try{unopened=sessionStorage.getItem('rwx.unopenedPlan');}catch{}
 const drafts=items.filter(plan=>plan.status==='draft'?(plan.hasDraftContent||plan.id===unopened):!showDeletedPlans&&plan.hasPendingEdit&&plan.runTouched);
 box.hidden=(!showDeletedPlans&&tripsFilter!=='all')||!drafts.length;
 box.innerHTML=box.hidden?'':drafts.map(plan=>{
  const title=hpShort(plan.title||plan.city||plan.places?.[0]?.n||'未命名行程');
  const pending=plan.runTouched&&plan.hasPendingEdit;
  const count=pending?'':plan.stops?plan.stops+' 站':plan.poolCount?plan.poolCount+' 处待安排':'';
  const summary=[plan.date?.slice(5).replace('-','/'),title,count].filter(Boolean).map(text=>'<i>'+esc(text)+'</i>').join(' ');
  if(pending)return '<div class="trip-draft-row"><button type="button" data-detach-plan="'+esc(plan.id)+'"><span>原修改</span><b>'+summary+'</b><em>另存草稿</em></button></div>';
  return '<div class="trip-draft-row"><button type="button" data-open-plan="'+esc(plan.id)+'" '+(showDeletedPlans?'disabled':'')+'><span>草稿</span><b>'+summary+'</b>'+(showDeletedPlans?'':'<em>继续编辑</em>')+'</button>'
   +'<button type="button" data-plan-'+(showDeletedPlans?'restore':'delete')+'="'+esc(plan.id)+'" aria-label="'+(showDeletedPlans?'恢复':'删除')+esc(title)+'草稿">'+(showDeletedPlans?'恢复':'×')+'</button></div>';
 }).join('');
 return !box.hidden;
}
function renderTrips(items){
 const box=$('trips-list');
 if(!box)return;
 if(trashBtn)trashBtn.textContent=showDeletedPlans?'返回行程':'已删除';
 /* 「今日暂无计划」只在从首页「在路上」进来时挂着；「已删除」是另一个抽屉，
     那儿不谈今天。 */
 const todayNote=$('trips-today');
 if(todayNote)todayNote.hidden=!(tripsToday&&!showDeletedPlans);
 const end=$('trips-end'),empty=$('trips-empty'),hasDrafts=renderDrafts(items);
 if(empty)empty.hidden=true;
  /* 「已删除」是另一个抽屉：不分标签也不分节，整本按时间倒着印。
     它也不覆盖首页那份缓存 —— 否则回到首页会读成「全都被删了」。 */
  if(showDeletedPlans){
   // 草稿单独列出，也可单独恢复。
   const list=items.filter(plan=>tripsKind(plan)!==TRIPS_HIDDEN_KIND).sort((a,b)=>hpByDate(a,b,false));
   tripsCloseAll();
   tripsGroupRender('all','','',list.length?hpBookHtml(list,true):hasDrafts?'':'<p class="quiet-empty">没有已删除的计划。</p>',true,false);
   tripsFilterRender(null);
   tripsNowRender([]);
   tripsMarkFirst(box);
   /* 收尾那行原来靠「以上共 N 张」撑着；不带字的两截线读起来像断掉的东西，索性整行不用。 */
   if(end)end.hidden=true;
   return;
  }
  // 未确认的内容只进入上方草稿行。
  const visible=items.filter(plan=>tripsKind(plan)!==TRIPS_HIDDEN_KIND);
  const buckets={active:[],future:[],expired:[],past:[]};
  visible.forEach(plan=>{
   const kind=tripsKind(plan);
   if(buckets[kind])buckets[kind].push(plan);
  });
  buckets.past=historyFilter(buckets.past);
  const counts=tripsCounts(items);
  tripsFilterRender(counts);
  tripsNowRender(buckets.active,tripsFilter);
  let shown=0;
  if(tripsFilter==='all'){
   // 全部 = 一份流水。进行中已经在上面钉着，不在这儿再出现一次。
   tripsCloseAll();
   const list=visible.filter(plan=>tripsKind(plan)!=='active').sort((a,b)=>hpByDate(a,b,!tripsOrderDesc));
   // 这一节没有节头，月份只能靠页边注读 —— 首组的月份也要印
   tripsGroupRender('all','','',list.length?hpBookHtml(list,false):'',Boolean(list.length),false);
   shown=list.length+buckets.active.length;
  }else{
   tripsCloseAll();
   const sec=TRIPS_SECTIONS.find(s=>s.key===tripsFilter);
   const list=sec?buckets[sec.key].slice().sort((a,b)=>hpByDate(a,b,sec.asc)):[];
   if(sec){
    const html=sec.key==='active'?tripsActiveHtml(list):hpBookHtml(list,false);
    tripsGroupRender(sec.key,'','',list.length?html:'',Boolean(list.length),false);
   }
   shown=list.length;
  }
  tripsMarkFirst(box);
  if(empty){
   if(tripsFilter==='past'&&historyChoice&&!shown){
    empty.hidden=false;
    empty.innerHTML='<p class="quiet-empty">还没有符合条件的已结束行程。</p>';
   }else if(!visible.length&&hasDrafts){empty.hidden=true;}
   else if(!visible.length){
    empty.hidden=false;
    empty.innerHTML='<div class="up-empty"><p>还没有行程</p><button type="button" class="primary" data-new-plan>'+uiName('plan')+'</button></div>';
   }else if(!shown){
    // 有票、只是不在这个标签下：一句淡话，别摆一整个空版面。
    // 顶上刚说过「今日暂无计划」，这里就别再说一遍「没有要出发的」——
    // 换成往后那一半，两句各说各的。
    empty.hidden=false;
    const quiet=tripsFilter==='future'&&tripsToday
      ?'往后还没有定下日子的行程。'
      :(TRIPS_EMPTY[tripsFilter]||'这里还没有票。');
    empty.innerHTML='<p class="quiet-empty">'+quiet+'</p>';
   }
  }
  if(end)end.hidden=true;

}
/* 「今天该进哪一趟」只有一个判法：首页那一行这么认，点下去也这么认。
   正在走的优先，其次「待出发」里会期盖住今天的 ——
   「已结束」「已过期」的票会期也可能盖住今天，但那些不该再请人上路。 */
function liveEntryOf(items){
 const visible=(items||[]).filter(plan=>tripsKind(plan)!==TRIPS_HIDDEN_KIND);
 const active=visible.filter(plan=>tripsKind(plan)==='active').sort((a,b)=>hpByDate(a,b,false));
 /* 多趟同时在走时只带最近那一趟进去，其余在「行程 · 进行中」里。 */
 const running=active[0]||null;
 const onToday=running?null:(visible.filter(plan=>tripsKind(plan)==='future'&&hpCoversToday(plan)).sort((a,b)=>hpByDate(a,b,true))[0]||null);
 return {active,running,onToday,entry:running||onToday};
}
const coverDateFormat=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Shanghai'});
function updateCoverDate(){
 const label=$('journal-date');
 if(!label)return;
 const now=new Date();
 label.textContent=coverDateFormat.formatToParts(now)
   .map(part=>part.type==='weekday'?' '+part.value:part.value).join('');
 label.dateTime=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(now);
}
const updatePostcard=bindPostcard($('journal-postcard'),{
 ask(){
  const menu=$('insp-fish-choices');
  [...menu.querySelectorAll('[data-insp-fish-word]')].find(el=>quickAction(el.dataset.inspFishWord)==='ask')?.click();
  const input=$('insp-chat').querySelector('[data-insp-chat-input]');
  if(input&&!input.value&&!input.disabled&&!input.readOnly){
   input.value='想出去走走，还没想好去哪。';
   input.dispatchEvent(new Event('input',{bubbles:true}));
  }
 },
 journey:({id})=>enterJourney(id,{from:'home'}),
 edit:({id})=>openPlanEditor(id),
 async packing({id}){
  if(await openPlanEditor(id)!==false)$('workbench-area').querySelector('[data-packing]')?.click();
 },
 onCard:setPostcardScene,
 memory:({noteId})=>{diaryTarget={noteId};journeyFromView=null;showView('diary');},
 diary:({id,date})=>{diaryTarget={id,date,direct:true};journeyFromView=null;showView('diary');},
 onError:error=>toast(error.message||'没能打开，请再试一次','fail')
});
function refreshHomeTrips(items){
 const live=$('home-live');
 const source=items||homeTripsCache;
 if(!source)return;
 /* 这一行管的是「今天怎么办」：今天有票它就在，不必先去别处按过什么。
    已经走起来的、今天有票还没动手的，都从这一行进去 —— 点进去就是第一站，
    「逛完了」在那儿等着，按下它才算开场。 */
 const {active,running,entry}=liveEntryOf(source);
 const next=source.filter(item=>tripsKind(item)==='future'&&item.id!==entry?.id&&hpNextDate(item))
  .sort((a,b)=>hpNextDate(a).localeCompare(hpNextDate(b))||hpByDate(a,b,true))[0];
 const featured=entry||next;
 if(state.view==='home')void updatePostcard({items:source,entry,running,next,today,nextDate:next&&hpNextDate(next),tomorrow:next&&hpDaysAway(hpNextDate(next))===1,api});
 const intro=$('journal-title-intro'),place=$('journal-title-place');
 if(intro&&place){
  intro.textContent=featured?.city?(running?'旅途中，':'下一站，'):'我的';
  place.textContent=featured?.city||'旅行手账';
 }
 const nextLabel=$('journal-next'),liveLabel=$('journal-live-state');
 if(nextLabel)nextLabel.textContent=next?[featured===next?'':next.city,hpNextDate(next).replace(/^\d{4}-(\d{2})-(\d{2})$/,(_,m,d)=>Number(m)+'月'+Number(d)+'日')].filter(Boolean).join(' · '):'';
 if(liveLabel)liveLabel.textContent=entry?(running?'继续旅途':'今天出发'):uiName('emptyLive');
 if(!live)return;
 /* 这一条常驻，不随「今天有没有票」出现和消失。
    它是目次上的第三条，藏起来会让首页在两条与三条之间跳。
    没有要走的行程时它照旧在，点开去行程页。 */
 live.hidden=false;
 if(entry){
  live.dataset.livePlan=entry.id;
  live.dataset.liveState=running?'running':'today';
  /* 入口保留固定的位置，文字与读屏说明随当前行程更新。 */
  const spoken=running
    ?`正在路上${active.length===1?' '+tripsLiveLabel(running,true):''}，直接进入旅途`
    :'今天有行程，直接进入旅途';
  live.setAttribute('aria-label','在路上，'+spoken);
 }else{
  delete live.dataset.livePlan;
  live.dataset.liveState='none';
  live.setAttribute('aria-label','在路上，今天还没有行程'+(next?'，下次 '+hpNextDate(next):'')+'，打开行程页看看');
 }
}
/* 首页「叁 在路上」：直接进 B 面，不从编排台绕一次。
   先取计划、条目和这次出行的现场记录，再交给工作台建好 workspace ——
   B 面的日程是从 workspace 里读的，没有它连第一站都摆不出来。 */
/* 从哪儿进旅途的：退出时回哪儿。首页那一行回首页，行程页的票回行程页 ——
   两处入口进去，退出来却落在同一个地方，才是把人绕丢。 */
let journeyFromView=null;
async function enterJourney(id,{from='home',button=null}={}){
 if(!id||(button&&button.disabled))return false;
 if(button)button.disabled=true;
 const version=++planOpenVersion;
 try{
  const [entries,session]=await Promise.all([api('/api/plans/'+id+'/entries'),api('/api/plans/'+id+'/run')]);
  const plan={...session.plan,id};
  if(version!==planOpenVersion)return false;
  state.entries=entries.entries;state.run=session.run||null;
  state.selectedPlaceId=null;state.routeEditingPlaceId=null;
  document.body.classList.toggle('has-run',Boolean(state.run));
  render(plan,false);if(state.run)renderRun(state.run,plan);
  journeyFromView=from;
  showView('edit',{scroll:false});
  workbench.openJourney(plan.runTouched?undefined:today);
  return true;
 }catch(error){
  // 首页那一条下面不再有小字可写，改用浮起的一句；行程页那张票仍写在票脚下。
  if(version!==planOpenVersion)return false;
  const text=error.message||'没能打开这趟行程';
  if(from==='home')toast(text,'fail');
  else{const label=$('trips-message');if(label)label.textContent=text;}
  return false;
 }finally{if(button)button.disabled=false;}
}
/* 新通知带上发出它的行程。升级前排的通知没有这个字段，沿用最近打开的行程。 */
let notificationOpened=false;
async function notificationPlan(planId){
 const id=planId??localStorage.getItem('date-agent-last-plan');
 if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id))return null;
 notificationOpened=true;
 // 冷启动先让 init 安顿首页，再走和页面按钮相同的入口。
 await appReady;
 if(state.view==='relationships'&&!leaveRelationshipEditor())return null;
 return id;
}
globalThis.__openJourney=async planId=>{
 const id=await notificationPlan(planId);
 if(id)return enterJourney(id,{from:'home'});
};
globalThis.__openPacking=async planId=>{
 const id=await notificationPlan(planId);
 if(!id)return;
 try{
  if(await openPlanEditor(id)===false)return;
  document.querySelector('[data-packing]')?.click();
 }catch(error){toast(error.message||'没能打开这趟行程的准备清单','fail');}
};
/* 首页「在路上」点下去只有两种去处：
   今天有票 → 直接进那一趟（`enterJourney`，和行程页的票同一条路）；
   今天没有 → 行程页停在「待出发」，顶上写一句「今日暂无计划」，
   下面就是往后定好日子的票 —— 不拿一张旧票冒充今天。 */
async function openLiveTrip(button){
 if(!button||button.disabled)return;
 const version=planOpenVersion;
 let id=button.dataset.livePlan||'';
 if(!id){
  /* 开场那次列表还没回来（网慢、刚从别的页面切回首页）时 dataset 是空的：
     这里现场再问一次，别把「今天有票」的人送进行程页。 */
  button.disabled=true;
  try{
   const {items}=await api('/api/plans');
   if(Array.isArray(items)){homeTripsCache=items;refreshHomeTrips(items);id=liveEntryOf(items).entry?.id||'';}
  }catch(error){
   if(version===planOpenVersion)toast('读不到今天的行程，请点「在路上」重试。','fail');
   return;
  }finally{button.disabled=false;}
 }
 if(version!==planOpenVersion)return;
 if(id)return enterJourney(id,{from:'home',button});
 resetHistoryChoice();historyOrigin=null;
 showDeletedPlans=false;tripsFilter='future';
 tripsToday=true;
 showView('trips');
 await loadTrips();
}
const liveEntry=$('home-live');
if(liveEntry)liveEntry.addEventListener('click',()=>openLiveTrip(liveEntry));
/* 首页自己在启动时拉一次，之后每次回到首页都重拉一次（见 showView）：
   这一行的价值就是"一进门就知道今天有没有要出发的"，而计划是刚在别的页面建好的，
   缓存里那份往往还是上一次的答案。 */
let homeTripsAt=0,homeTripsBusy=false;
async function primeHomeTrips(){
 updateCoverDate();
 if(homeTripsBusy)return;
 homeTripsBusy=true;homeTripsAt=Date.now();
 try{const {items}=await api('/api/plans');homeTripsCache=items;refreshHomeTrips(items);}catch(error){}
 finally{homeTripsBusy=false;}
}
/* 页面在后台待久了再切回来（在别处改过计划、或者只是过了一夜），
   回到首页也该是现在这一刻的样子。 */
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'&&state.view==='home'&&Date.now()-homeTripsAt>1500)primeHomeTrips();
});
// 撕口：沿打孔线断开。
// 票据的撕口不是随机锯齿 —— 纸是沿着一排孔断的，每一枚孔被撕成
// 两个半圆豁口：票身留左边半个凹，票根留右边半个凹，合起来正好一枚整孔。
// 随机毛边（前后试了四版：白噪声 / 随机游走 / 单层样条 / 双层样条）
// 怎么调都读作"狗咬的"或"花边剪刀"——因为真实的撕口本来就不随机。
//
// ⚠ 弧线的 sweep 标志必须让豁口朝**纸里面**鼓：
// 票身是自下而上走过接缝（sweep 0 → 向左凹，凹进票身）；
// 票根是自上而下…不，是自下而上走过左边界，方向相同，
// 但要凹向**右**（凹进票根），所以 sweep 也得是 0。
// 之前给了 1，半圆从左边界向外鼓，整个落在元素框外被裁掉 ——
// 断口于是成了刀的直线。前三版一直以为是 mask 没生效，其实是画到框外了。
const HP_KEYS = 16;
// 孔排在纵向上整体下移了 0.9px（见 history.css 的 mask-position: 0 0.9px），
// 豁口必须跟着一起移，否则撕口会从孔的**上方** 0.9px 处切过去，
// 每枚孔都在纸边留一小片没断干净的月牙。
const HP_HOLE_DY = .9;
function hpTornPath(w, h, side, edge, r) {
  const pitch = h / HP_KEYS;
  const y = k => pitch * (k + .5) + HP_HOLE_DY;
  if (side === 'left') {
    // 票身：留左边。右边界在 edge 上，每个孔处向左凹一个半圆
    let d = 'M-2,-2 L' + edge + ',-2 ';
    for (let k = 0; k < HP_KEYS; k++) d += 'L' + edge + ',' + (y(k) - r).toFixed(2) + ' A' + r + ',' + r + ' 0 0 0 ' + edge + ',' + (y(k) + r).toFixed(2) + ' ';
    d += 'L' + edge + ',' + (h + 2) + ' L-2,' + (h + 2) + ' Z';
    return d;
  }
  // 票根：留右边。左边界在 0 上，每个孔处向右凹一个半圆
  let d = 'M' + (w + 2) + ',-2 L' + (w + 2) + ',' + (h + 2) + ' L0,' + (h + 2) + ' ';
  for (let k = HP_KEYS - 1; k >= 0; k--) d += 'L0,' + (y(k) + r).toFixed(2) + ' A' + r + ',' + r + ' 0 0 0 0,' + (y(k) - r).toFixed(2) + ' ';
  d += 'L0,-2 Z';
  return d;
}
function hpMaskUrl(d, w, h) {
  // fill-rule 用 evenodd：豁口是"凹进去"的简单多边形，两种规则都能画对，
  // 但 evenodd 不会因为绕向写反而把豁口填平 —— 这里踩过一次，留个保险。
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + w + ' ' + h + "' preserveAspectRatio='none'><path d='" + d + "' fill='white' fill-rule='evenodd'/></svg>";
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
/* ==========================================================
   撕票 · 纸是软的
   ----------------------------------------------------------
   上一版是**刚体**：一整个票根平移 + 旋转 14.5°。位移再准也是"卡片被抽走"，
   因为纸离开手指的那一下**自己的形状会变** —— 它塌、它卷、它一顿一顿地从
   纤维里脱出来。这几个参数就是那件事：

     droop 32   垂坠幅度   柔软感的主开关：纸离开票身之后往下塌多少
     curl  .30  卷曲率     纸自身弯多少（.30 ≈ 末态卷起 84°，像被卷了个角）
     dur  1500  撕裂时长
     snap  .55  分段顿挫   不是一口气滑出去，是"顿 — 顿 — 顿"三段脱开
     pow  1.3   悬垂指数   坠落的弧线形状：>1 = 先轻后沉，被自己的重量拽下去
     fade 520   消散时长   最后这 520ms 才淡，纸不会在半空变成一层灰影
     drift 22   漂移距离   横向

   ★ 为什么必须 JS 逐帧算，不能用 keyframes：
     弯曲需要把纸切成若干横带、逐带累积旋转（链式），角度随 droop/curl 连续变化。
     CSS 只能给整块元素一个 transform —— 一块元素是弯不起来的。

   ★ 为什么是横带、且**第 0 带不转**：纸的上缘是直的（还连着撕口的顶），
     从第 1 带开始才卷。全带同角度 = 整张纸被"旋转"而不是"卷曲"。
     δ = 总角度 / (带数 - 1)，等分即等曲率 = 一段圆弧。
   ========================================================== */
/* ★ 时长：原来 1500ms，两个毛病叠在一起 ——
   ① 纸全塌完才切视图，等于点一下要干等一秒半；
   ② 一秒半里那条 32px 的下坠摊得太稀，看着像慢镜头。
   现在 560ms 走完全程，并且**不等它走完**：
   `exit` 是"切视图的时刻"，占总时长的比例。
   约 350ms 处纸已经下坠 20px、卷到 70%，动作读得出来；
   剩下的 200ms 只是淡出 —— 那是给慢网兜底的，不是给人等的。 */
const HP_TEAR = { droop: 32, curl: .30, dur: 560, snap: .55, pow: 1.3, fade: 200, drift: 22, exit: .62 };
// 切视图的时刻（ms）：到这儿就走，不等动画收尾
const hpTearExit = () => Math.round(HP_TEAR.dur * HP_TEAR.exit);
/* 16 带 = 正好一个孔距一条（--hp-pitch = 92/16）。不是凑数：
   带越少，弯出来的弧越"折"，左缘会出现明显的台阶；16 带在 2x 下已经看不出折线。
   ★ 每带的裁剪框要比带高多 0.9px（overlap）：带一转，缝上就会露出桌面的发丝线，
     多出的那 0.9px 用下一带的纸盖住它 */
const HP_BANDS = 16, HP_OVERLAP = .9;
const hpClamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const hpEaseOut = t => 1 - Math.pow(1 - t, 3);
const hpSmooth = t => { t = hpClamp(t); return t * t * (3 - 2 * t); };
/* 分段顿挫：纸从纤维里一下一下脱出来。
   ★ 顿挫只能调**速度**，不能调位移 —— 这是上一版卡顿的真正原因：
   把 0..1 切四段、每段各自 easeOut 一遍，位移曲线首尾虽然接得上，
   但每段末速掉到平均的 0.16×，下一段又从 3.26× 起步（实测比值 20:1），
   一秒半里硬刹四次 —— 帧率明明是 60fps，眼睛看到的却是"顿、走、顿、走"。
   现在：位移 = 一条整体减速的基准线 + 一条正弦扰动。
   扰动只让速度在 0.58×~1.42× 之间来回（永不归零），四拍顿挫还在，
   帧与帧之间却没有断点。
   · base 用 1.55 次幂：起手就冲（点下去 100ms 内已经看得见纸动了），
     后半段自然收住。★ 原来是 1.25 —— 配上 pow 1.3 的双重减速，
     前 200ms 只走 4px，读作"没反应"，那正是"慢"的来源之一。
   · snap 只当振幅用，.55 对应 ±42% 的速度起伏 */
function hpJolt(p, snap) {
  const K = 4;
  const base = 1 - Math.pow(1 - p, 1.55);
  const amp = .42 * (snap / .55);
  const w = 2 * Math.PI * K;
  return base + (amp / w) * Math.sin(w * base);
}
// 造"会弯的票根"：把票根纸切成 HP_BANDS 条横带，每条带里放一份完整的纸
// （位置错开 -i*带高），再把带逐层嵌套 —— 这样子带的旋转会累积成一条弧。
function hpTearPrepare(rec) {
  const stub = rec.querySelector('.hp-stub'), card = rec.querySelector('.hp-card');
  const src = stub && stub.querySelector('.hp-stub-paper');
  if (!stub || !card || !src) return null;
  // 断口 = 沿打孔线的半圆豁口。票身的 mask 裁到接缝上、票根的在自身左边界，
  // 两侧用同一套 y 坐标与半径 —— 合上是一枚整孔，撕开正好各带半个凹口。
  const h = card.offsetHeight, w = card.offsetWidth, r = 1.2, cut = w - stub.offsetWidth;
  /* ★ mask 的坐标系是**被 mask 的那个元素自己的尺寸**，不是整张卡的尺寸。
     .hp-plate 只铺到接缝为止（inset: 0 var(--hp-stub) 0 0），宽 516；
     而这里以前传的是整卡宽 600 + 撕口线在 516 —— 加上 preserveAspectRatio='none'，
     SVG 被横向压进 516，撕口线于是落在 516 × (516/600) = 443.8。
     后果：票根前面 72px 的纸被整块裁掉，连「N 站 ⌄」一起悬在空气里。
     这就是"点完之后票根前面被吞掉一块"。现在用纸自己的宽度当画布。 */
  const plate = rec.querySelector('.hp-plate'), paper = rec.querySelector('.hp-stub-paper');
  const pw = plate ? plate.offsetWidth : cut;
  const sw = paper ? paper.offsetWidth : stub.offsetWidth;
  card.style.setProperty('--hp-tear-card', hpMaskUrl(hpTornPath(pw, h, 'left', pw, r), pw, h));
  stub.style.setProperty('--hp-tear-stub', hpMaskUrl(hpTornPath(sw, h, 'right', 0, r), sw, h));
  rec.classList.add('tearing');
  const old = stub.querySelector('.hp-curl'); if (old) old.remove();
  const sh = stub.offsetHeight, seg = sh / HP_BANDS;
  const root = document.createElement('div');
  root.className = 'hp-curl';
  const bands = []; let parent = root;
  for (let i = 0; i < HP_BANDS; i++) {
    const band = document.createElement('div');
    band.className = 'hp-curl-band';
    // 第 0 带贴在票根顶上，之后每带贴在上一带的底边 —— 这条链就是那根"筋"
    band.style.top = (i ? seg : 0) + 'px';
    band.style.height = seg + 'px';
    const clip = document.createElement('div');
    clip.className = 'hp-curl-clip';
    clip.style.height = (seg + HP_OVERLAP) + 'px';
    const copy = src.cloneNode(true);
    // ⚠ 类名要写死，不能继承 src 的 className —— src 自己带着 .hp-curl-src（opacity 0），
    // 继承过去每一片纸也都是透明的，整块票根凭空消失（排查了半天）
    copy.className = 'hp-stub-paper hp-curl-copy';
    copy.style.top = (-i * seg) + 'px';
    copy.style.height = sh + 'px';
    clip.appendChild(copy); band.appendChild(clip);
    parent.appendChild(band); parent = band; bands.push(band);
  }
  stub.appendChild(root);
  src.classList.add('hp-curl-src');
  /* 影子：整块纸是 3D 的，一旦给它 filter 就会被摊平（3D 子元素全塌回一个平面，
     链式卷曲直接失效）。所以影子不能挂在纸上，得是一块单独的、模糊的暗块，
     跟着纸走。它就是"纸离桌面有多远"的唯一证据 —— 没有它，纸片像贴在屏上的贴纸 */
  const oldS = rec.querySelector('.hp-curl-shadow'); if (oldS) oldS.remove();
  const shadow = document.createElement('div');
  shadow.className = 'hp-curl-shadow';
  rec.appendChild(shadow);
  /* 漂移量按"票根右边还剩多少视口"收：窄屏上票根就贴着右缘，
     硬走 22px 会把 390 顶出横向滚动条（以前用 --hp-tx: .3 硬压，两种宽度都得猜） */
  const room = Math.max(0, window.innerWidth - stub.getBoundingClientRect().right - 12);
  const driftK = hpClamp(room / HP_TEAR.drift, .12, 1);
  return { root, bands, src, stub, shadow, driftK, lastQ: 0 };
}
function hpTearFrame(t, handle) {
  // 每张纸各拿各的句柄：来回撕两张票时，两个循环互不干扰
  const h = handle || hpTearFrame.handles;
  if (!h) return;
  const P = HP_TEAR, dur = P.dur;
  // 只有一帧的"绷紧"就够 —— 再长，撕口已经出现了、纸却还杵在那儿，像没点动
  const t0 = dur * .015;
  const p = hpClamp((t - t0) / (dur - t0));
  const q = Math.max(h.lastQ || 0, hpJolt(p, P.snap));   // 时间轴只许往前，绝不回退
  h.lastQ = q;
  const sag = Math.pow(q, P.pow);
  const dy = P.droop * sag;
  const dx = P.drift * hpEaseOut(q) * (h.driftK == null ? 1 : h.driftK);
  // q=0 时必须是 0deg：票根在撕开前和票身严丝合缝，第一帧就带角度会"跳"一下
  const rot = 5 * q;
  /* 卷曲有两根轴，缺一根就只是"缩了一下"：
     · rotateX —— 下缘翻向看者（droop 的方向），纸在自己的重量下弯下去
     · rotateY —— 右缘（被抽走的那一侧，先动）先转过来，左缘落后
     两条一起才是"一张纸"，只有一条就还是一块硬板在转 */
  const bend = hpSmooth(hpClamp((q - .02) / .92));
  const deltaX = P.curl * 180 * bend / (HP_BANDS - 1);
  const deltaY = -P.curl * 180 * .62 * bend / (HP_BANDS - 1);
  const f = hpClamp((t - (dur - P.fade)) / P.fade);
  const op = 1 - hpSmooth(f);
  /* 逐帧只写"变了的东西"：前 980ms 的 opacity 一直是 1，16 条带的 transform
     在顿挫的低速段里也可能连续十几帧一模一样。以前每帧无条件写 18 条内联样式，
     每次都触发这些 3D 层的样式重算 —— 白白吃掉一帧里的时间片。 */
  const rt = 'translate3d(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px,0) rotate(' + rot.toFixed(2) + 'deg)';
  if (rt !== h.lastRt) { h.root.style.transform = rt; h.lastRt = rt; }
  const ot = op.toFixed(3);
  if (ot !== h.lastOp) { h.root.style.opacity = ot; h.lastOp = ot; }
  const tr = 'rotateX(' + deltaX.toFixed(3) + 'deg) rotateY(' + deltaY.toFixed(3) + 'deg)';
  if (tr !== h.lastTr) {
    // 第 0 带永远不转（纸的上缘还连着撕口），剩下 15 带同角度 = 等曲率的一段圆弧
    for (let i = 1; i < h.bands.length; i++) h.bands[i].style.transform = tr;
    h.lastTr = tr;
  }
  // 影子：纸一直没离桌面多远，所以它只是"跟着走"，不放大也不飞走；
  // 前 1/4 段才慢慢显出来 —— 撕开那一瞬它就压在纸底下，先亮出来会露一道边
  if (h.shadow) {
    const st =
      'translate3d(' + (dx * 1.18 + 1.4).toFixed(2) + 'px,' + (dy * 1.16 + 2.2).toFixed(2) + 'px,0)' +
      ' rotate(' + (rot * .8).toFixed(2) + 'deg) scale(1,.94)';
    if (st !== h.lastSt) { h.shadow.style.transform = st; h.lastSt = st; }
    const sot = (op * .92 * hpSmooth(q * 3.2)).toFixed(3);
    if (sot !== h.lastSop) { h.shadow.style.opacity = sot; h.lastSop = sot; }
  }
}
hpTearFrame.handles = null;
/* until：只等这么久就 resolve，动画本身继续跑完（淡出那 200ms 不等）。
   ★ 为什么不是"到点直接掐断"：万一接口比动画慢，掐断的纸会悬在半空不动，
     比多等 200ms 更怪。所以掐的是"等待"，不是"动画"。 */
function hpTearPlay(handle, reduce, until) {
  hpTearFrame.handles = handle;
  // 系统开了"减少动态"：一帧到位，别让人干等
  if (reduce) { hpTearFrame(HP_TEAR.dur, handle); return Promise.resolve(); }
  const waitTo = Math.min(until == null ? HP_TEAR.dur : until, HP_TEAR.dur);
  const t0 = performance.now();
  return new Promise(done => {
    let released = false;
    const step = now => {
      if (handle.stopped) { if (!released) { released = true; done(); } return; }
      const t = now - t0;
      hpTearFrame(t, handle);
      if (!released && t >= waitTo) { released = true; done(); }
      if (t < HP_TEAR.dur) requestAnimationFrame(step);
      else hpTearFrame.handles = null;
    };
    requestAnimationFrame(step);
  });
}
/* 收尾：视图已经切走，把 16 条 3D 层从 DOM 里摘掉（留在隐藏视图里会一直占着合成层） */
function hpTearSettle(rec, handle) {
  if (handle) handle.stopped = true;
  if (hpTearFrame.handles === handle) hpTearFrame.handles = null;
  if (!rec) return;
  rec.classList.remove('tearing');
  const curl = rec.querySelector('.hp-curl'); if (curl) curl.remove();
  const shadow = rec.querySelector('.hp-curl-shadow'); if (shadow) shadow.remove();
  const src = rec.querySelector('.hp-curl-src'); if (src) src.classList.remove('hp-curl-src');
}
// 逐帧预览（只给调试用：把动画定格在 t 毫秒，方便比对形态）
window.__hpTearP = HP_TEAR;
window.__hpTearPreview = (i, ms) => {
  const rec = document.querySelectorAll('.hp-rec')[i];
  if (!rec) return null;
  const h = hpTearPrepare(rec);
  if (!h) return null;
  hpTearFrame.handles = h;
  hpTearFrame(ms);
  return true;
};
/* 撕票根进去：接口与动画并行，但**不等动画走完** —— 只等 hpTearExit()。
   接口快了（本地通常 <50ms）：点下去约 400ms 就进详情，纸还在收尾的那一下。
   接口慢了：等的是接口，动画自己在后面把 200ms 的淡出走完，不会悬在半空。 */
function tripTicketPosition(button){
 const tickets=Array.from($('trips-area').querySelectorAll('.hp-card[data-open-plan],.trip-draft-row [data-open-plan]'));
 const index=tickets.findIndex(ticket=>ticket.dataset.openPlan===button.dataset.openPlan);
 if(index<0)return null;
 return {id:button.dataset.openPlan,index,top:tickets[index].getBoundingClientRect().top};
}
function restoreTripTicket(position){
 const tickets=Array.from($('trips-area').querySelectorAll('.hp-card[data-open-plan],.trip-draft-row [data-open-plan]'));
 const button=tickets.find(ticket=>ticket.dataset.openPlan===position.id)||tickets[Math.min(position.index,tickets.length-1)];
 if(!button)return;
 window.scrollBy({top:button.getBoundingClientRect().top-position.top,behavior:'instant'});
 button.focus({preventScroll:true});
}
// The main ticket and its tear-off edge can both open an itinerary. Record
// the card before either entry disables itself or starts the tear animation.
$('trips-area').addEventListener('click',event=>{
 const button=event.target.closest('[data-open-plan]');
 if(button&&!button.disabled)tripTicketReturn=tripTicketPosition(button);
},true);
async function hpEnter(button,rec,tear){
 if(!button||button.disabled)return;
 button.disabled=true;
 let ms=0,handle=null;
 if(tear&&rec){
  const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 开了"减少动态"就一帧都不演：连断口都不切，直接进详情
  if(!reduce){handle=hpTearPrepare(rec);if(handle){ms=hpTearExit();hpTearPlay(handle,false,ms);}}
 }
 try{
  const id=button.dataset.openPlan;
  await Promise.all([openPlanEditor(id),new Promise(done=>setTimeout(done,ms))]);
 }catch(error){toast(error.message||'这趟行程暂时打不开，请重试。','fail');}
 finally{hpTearSettle(rec,handle);button.disabled=false;}
}
/* 分享行程：也是撕票根，只是撕下来带走的东西不一样 ——
   进详情是「翻到这一趟里面」，分享是「把这一趟撕下来带出门」。
   纸的动作必须一模一样，否则同一个位置、同一张纸，按下去有两种反应，
   人会以为「分享」是另一个按钮，而不是这根票根的另一种去处。
   撕到纸快出画（hpTearExit）就把弹层交出来：接口和动画本来就并行，
   等动画走完再开，那 200ms 是白等；弹层自己有 240ms 的浮现，接得上。 */
async function hpShare(button){
 if(!button||button.disabled)return;
 const version=++planOpenVersion;
 const rec=button.closest('.hp-rec');
 button.disabled=true;
 let ms=0,handle=null;
 const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(rec&&!reduce){handle=hpTearPrepare(rec);if(handle){ms=hpTearExit();hpTearPlay(handle,false,ms);}}
 try{
  if(ms)await new Promise(done=>setTimeout(done,ms));
  if(version===planOpenVersion)await openStory(button.dataset.storyPlan);
 }catch(error){console.warn('没能打开分享',error);}
 finally{
  /* 弹层已经盖住票了，但纸的淡出还剩 200ms 左右 —— 这时候把 16 条 3D 层抽走，
     能看见的话就是「纸凭空消失」。等它走完再清。 */
  const rest=Math.max(0,HP_TEAR.dur-ms)+40;
  setTimeout(()=>hpTearSettle(rec,handle),rest);
  button.disabled=false;
 }
}
/* 打开一条行程的编辑页。票根列表和灵感页都从这里进 ——
   一个走撕票动画，一个刚从「挑一天」落完卡直接过来，但页面的状态是一样的。
   focusId：要落在哪一处（编辑页会切到它所在的那天并滚过去）。 */
async function openPlanEditor(id,focusId=null){
 const version=++planOpenVersion;
 let data;
 try{data=await Promise.all([api('/api/plans/'+id),api('/api/plans/'+id+'/entries'),api('/api/plans/'+id+'/run')]);}catch(error){if(version===planOpenVersion)throw error;return false;}
 if(version!==planOpenVersion)return false;
 builderVersion++;contactSave=null;contactRetry=null;builder.busy=false;resetContactForm();syncContactSaving();
 try{if(sessionStorage.getItem('rwx.unopenedPlan')===id)sessionStorage.removeItem('rwx.unopenedPlan');}catch{}
 const [plan,entries,session]=data;
 if(session.plan?.runTouched&&!plan.runTouched)throw Error('行程已更新，请重开这张票');
 state.entries=entries.entries;state.run=plan.runTouched===false?null:session.run||null;state.selectedPlaceId=null;state.routeEditingPlaceId=null;
 document.body.classList.toggle('has-run',Boolean(state.run));
 render(plan,false);if(state.run)renderRun(state.run,plan);showView('edit');
 if(focusId)workbench.focusPlace(focusId);
 return true;
}
// 「开始一趟新的」要清掉上一次留下的草稿状态，否则从空态点进去会带着旧条件
/* 从灵感页「挑一天」过来时记一笔：行程建好之后，把这一天留在素材库的「挑一天」上。
   只在这一次建的是那趟时才写 —— 平时自己建的行程不该动那一页的选择。 */
let inspirationDayPending=null;
/* 只交出服务端确认排进日程的卡，草稿里被移除的和超过上限的仍留在灵感。 */
function confirmedInspirationCards(pending, plan){
 const ids=new Set((plan?.workspace?.days||[]).flatMap(day=>(day.items||[]).map(place=>place.id)));
 const confirmed=[];
 for(const card of pending?.cards||[]){
  if(card.key&&card.id&&ids.has(card.id)){confirmed.push(card.key);ids.delete(card.id);}
 }
 return confirmed;
}
/* 每次从主页新开一次「安排一次出发」，上一趟填过的东西全部清掉 ——
   省市区、具体地点、同行人、锁定过的日子，都不该跟着下一趟走。
   日期回到「还没选」：日历停在今天这个月，但一天都不勾 —— 时间得自己选一次，
   否则看着像上一趟的日期还留着，也看不出这一步到底答没答。
   演示数据只有广州一块区域，清了就选不出东西，所以那种模式下留着手上的默认值。 */
function resetPlanDraft(){
 builderVersion++;peopleLoadVersion++;contactSave=null;createRetry=null;contactRetry=null;builder.busy=false;
 resetContactForm();syncContactSaving();
 draftRequest=null;chosenPlaces=[];builder.planId=null;builder.timeReady=false;builder.companions=[];builder.peopleItems=null;builder.peopleTouched=false;builder.placesDone=false;builder.autoStart=false;builder.cityOnly='';
 state.origin=null;dateCalendar.set({});
}
/* 新开一趟，省市区一律空白 —— 这一趟去哪儿是新问题，答案不该由上一趟代填。
   以前这里会「记住上一趟那片区域、开新一趟时填回去」，理由是不想让人重复选同一座城；
   但那样一进来就摆着一个不是他选的答案，还得先删掉才能填对，比空着更费事（11-17 再次要求）。
   演示模式只有广州一块，清了就选不出东西，所以那种模式下留着手上的默认值。 */
function resetRegionChoice(){
 if(state.mode==='sample')return;
 $('province').value='';
 setRegionOptions('city',[],'选择城市');setRegionOptions('district',[],'选择区县');
 builder.placesDone=false;
 state.origin=null;
}
/* 灵感页把素材投过来：这里只负责「带着几张卡进创建流程」。
   日期、交通、几站排到几点，一概不动 —— 那是接下来几步的事，也是行程助手的事。
   素材页要是也去排时间，就成了第二个排程器，两头会打架。 */
window.addEventListener('inspiration-drop',event=>{
 const cards=(event.detail?.cards||[]).filter(card=>card&&card.name);
 if(!cards.length)return;
 resetPlanDraft();
 /* 一条行程最多 6 站（地方太多排不进一天），多出来的不悄悄丢，直接在页上说一句。 */
 const kept=adoptCards(cards);
 showView('plan');
 const status=$('builder-status');
 if(status)status.textContent=cards.length>kept
  ?`已从灵感带来 ${kept} 处（一条行程最多 6 站，多出的先留在灵感里）；日期和交通还需要你定。`
  :`已从灵感带来 ${kept} 处，在「地点」里；日期和交通还需要你定。`;
});
/* 灵感页那一批卡收进这一趟的草稿。两条路都走它：
   「带它去排行程」要先摆到「地点」里给人看，从「挑一天」定完日子过来的则直接建。
   返回真收下的处数 —— 多出来的不悄悄吞掉，由调用方说一句。 */
function adoptCards(cards){
 const kept=(cards||[]).filter(card=>card&&card.name).slice(0,6);
 chosenPlaces=kept.map(card=>({
  id:card.placeId||card.id||'manual-'+crypto.randomUUID(),
  name:card.name,
  address:card.address||'',
  location:card.location||'',
  city:card.city||'',
  category:card.category&&card.category!=='walk'?card.category:'walk',
  ...(card.category==='dinner'&&card.mealPeriod?{mealPeriod:card.mealPeriod}:{}),
  source:card.placeId?'search':'manual',
  duration:card.duration||60,
  note:card.note||''
 }));
 return chosenPlaces.length;
}
/* 这一批地方主要在哪座城：按出现次数取多数。跨城的一批返回空 ——
   那种批次没有一座城能代表出发点，宁可问一次，也不把通勤算到另一座城头上。 */
function cityOfBatch(cards){
 const tally=new Map();
 (cards||[]).forEach(card=>{const key=cityKey(card?.city||'');if(key)tally.set(key,(tally.get(key)||0)+1);});
 let city='',most=0;
 tally.forEach((n,key)=>{if(n>most){most=n;city=key;}});
 return tally.size===1?city:'';
}
/* 灵感页的「挑一天」发现一条待出发的行程都没有时，让人就地定下出发那几天。
   日期和那一批地方一起过来（见 inspiration.js 的「去定这几天」），所以到了这一屏
   什么都不用再问：日子是他刚点的、地方是他刚划的、出发地就是这批地方所在的那座城。
   开场那一版还要他选省市区 —— 等于把「刷到这几处」这件事又降级成一张登记表，
   而这条线上真正的主语是这几处地方。
   连续几天、灵活出行（不连续的几天）都接 —— 那边用的就是同一张日历，
   只写 date 的话，挑剔出来的不连续日子会连成一片。 */
window.addEventListener('inspiration-day-request',async event=>{
 const detail=event.detail||{};
 const date=String(detail.date||'');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
 /* 只挡「正在建」这一种：正在建的时候再点一次会建出两条。 */
 if(builder.busy)return;
 const endDate=/^\d{4}-\d{2}-\d{2}$/.test(String(detail.endDate||''))&&detail.endDate>=date?String(detail.endDate):date;
 /* 灵活出行只在真的一天以上时才算：一天的话两种模式是同一件事，
    带着 selectedDates 反而要多校对一遍。 */
 const picked=(Array.isArray(detail.selectedDates)?detail.selectedDates:[]).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d));
 const flexible=detail.dateMode==='flexible'&&picked.length>1&&picked[0]===date&&picked.at(-1)===endDate;
 resetPlanDraft();
 /* 这一批地方跟着日期一起收进草稿。少这一步，建出来的是一张空行程。 */
 adoptCards(detail.cards||[]);
 /* 记下这一趟是「从素材库定日子」来的：建好之后那一页要接着用。 */
 inspirationDayPending={date,endDate,outingBrief:detail.outingBrief,cards:(detail.cards||[]).filter(card=>card&&card.name).slice(0,6).map(card=>({key:card.inspirationKey,id:card.placeId||card.id}))};
 /* 走日历自己的 set：它会把 date 和 trip-end-date 两个隐藏框一起写对，
    时间那一格的摘要也才是「11/04 — 11/06」。只写 date 的话，建出来还是一天的行程。 */
 dateCalendar.set(flexible?{date,endDate,dateMode:'flexible',selectedDates:[...picked].sort()}:{date,endDate,dateMode:'range'});
 builder.timeReady=true;
 /* 这几处在哪座城，就从那座城出门 —— 不再问省、市、区。
    这条线的起点是「我刷到这几处」，出发地只是陪衬；让他为已经挑好的地方再点三个下拉，
    等于把刚做完的事再做一遍（11-17 用户：「不需要这个东西」）。
    上一趟恰好也在同一座城时沿用那份地区：区县参考点比几何中心更贴，且不用再算一次。 */
 const city=String(detail.city||'').trim()||cityOfBatch(detail.cards);
 const sameCity=Boolean(city)&&cityKey(city)===cityKey(currentRegion().city.name||'');
 // 旧区县只能用于同城。跨城或无法确定城市时，清掉它及尚未完成的区域请求，
 // 以免误用上一趟的出发地，也让需要手选区域的情况从空白开始。
 if(!sameCity){
  regionVersion++;clearOrigin();$('province').value='';
  setRegionOptions('city',[],'选择城市');setRegionOptions('district',[],'选择区县');
 }
 // 这里只认当前下拉框：regionReady 还可能读到编辑中旧行程的 request。
 const selectedDistrict=Boolean(currentRegion().district.adcode);
 if(city&&!(sameCity&&selectedDistrict))builder.cityOnly=city;
 if(selectedDistrict||builder.cityOnly){
  try{await createItinerary();return;}
  catch(error){
   /* 服务端也算不出出发点（这一批连坐标都没有）时，才退回问一次「从哪儿出发」。
      其余错误（比如日子超过 7 天）不该拿省市选择去挡 —— 那一步解决不了它。 */
   if(!builder.cityOnly||!String(error.message||'').includes('这几处都没有坐标，选一次从哪儿出发')){showView('plan');updateBuilder();$('builder-status').textContent=error.message;return;}
   builder.cityOnly='';builder.autoStart=true;
   document.body.dataset.builderStart='true';
   openBuilderPanel('places');
   $('builder-status').textContent=error.message;
   return;
  }
 }
 /* 连城市都推不出来（这一批横跨几座城、卡片又没写城）：只剩这一种情况才问一句。 */
 builder.autoStart=true;
 document.body.dataset.builderStart='true';
 openBuilderPanel('places');
});
/* 灵感页把那一批卡落进某一天之后，直接开这条行程的编辑页。
   日期和地点都已经定了，人下一步就是调先后 —— 让他回列表再点一次票，只是多一次点击。 */
window.addEventListener('inspiration-day-landed',async event=>{
 const id=event.detail?.planId;
 if(!id)return;
 try{await openPlanEditor(id,event.detail?.placeId||null);}
 catch(error){console.warn('没能打开这条行程',error);}
});
/* 灵感页「挑一天」里一处都没挑时，那一扇门是「进去自己加」：
   手上没有东西可放，进去是为了自己往里添。直接开那趟的编辑页。 */
window.addEventListener('inspiration-open-plan',async event=>{
 const id=event.detail?.planId;
 if(!id)return;
 try{await openPlanEditor(id);}
 catch(error){console.warn('没能打开这条行程',error);}
});
// WebView 可能在放手时才设置 :active；按住期间用指针状态驱动反馈。
let pressedHomeButton=null;
function releaseHomeButton(){
 if(!pressedHomeButton)return;
 pressedHomeButton.removeAttribute('data-pressed');
 pressedHomeButton=null;
}
document.addEventListener('pointerdown',event=>{
 if(!event.isPrimary||event.button!==0)return;
 releaseHomeButton();
 const button=event.target.closest?.('#bottom-nav button, #home-heading .journal-action');
 if(button&&!button.disabled){pressedHomeButton=button;button.dataset.pressed='true';}
},{passive:true});
document.addEventListener('pointermove',event=>{
 if(!pressedHomeButton||!event.isPrimary)return;
 if(!pressedHomeButton.contains(document.elementFromPoint(event.clientX,event.clientY)))releaseHomeButton();
},{passive:true});
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,event=>{
 if(event.isPrimary)releaseHomeButton();
},{capture:true,passive:true});
window.addEventListener('blur',releaseHomeButton);
document.addEventListener('visibilitychange',releaseHomeButton);
// 由原按钮进入真实日期页；快照只用于视觉交接，导航仍走 showView。
document.addEventListener('click',event=>{
 const trigger=event.target.closest?.('#profile-area [data-root-view],#home-heading [data-root-view],#home-live');
 if(!trigger||!['home','profile'].includes(state.view))return;
 rootReturn={trigger,view:state.view,scrollY:window.scrollY};
},true);
function departToPlan(button){
 departure.start(button,()=>{
  if(state.view!=='home')return;
  resetPlanDraft();resetRegionChoice();
  showView('plan',{motionDirection:'departure'});clearNearby();
 });
}
// 同行人、统计与历史仍走原页面栈，返回时回到个人页。
$('profile-area').addEventListener('click',async event=>{
 const b=event.target.closest('[data-personal-stat],[data-personal-add],[data-personal-mate]');
 if(!b||entryBusy||contextSwitchBusy||state.view!=='profile')return;
 historyOrigin=null;
 if(b.hasAttribute('data-personal-add'))requestNewRelationship();
 if(b.dataset.personalMate)requestRelationship(b.dataset.personalMate);
 if(b.dataset.personalStat==='past'){
   resetHistoryChoice();historyOrigin=null;
   showDeletedPlans=false;tripsFilter='past';tripsToday=false;
   showView('trips');await loadTrips();return;
 }
 showView(b.dataset.personalStat||'relationships');
});
document.querySelectorAll('[data-root-view]').forEach(button=>button.addEventListener('click',async()=>{
 if(entryBusy||contextSwitchBusy||state.view==='route'&&!await saveVisibleEntry())return;
 if(button.dataset.rootView==='relationships')historyOrigin=null;
 if(button.dataset.rootView==='plan'&&state.view==='home'){departToPlan(button);return;}
 /* 「行程」是这一页自己的入口：回默认的「全部」，也把「今日暂无计划」
    那句收掉 —— 它是首页「在路上」带过来的话，不是这一页的常设。 */
 if(button.dataset.rootView==='trips'){resetHistoryChoice();historyOrigin=null;showDeletedPlans=false;tripsFilter='all';tripsToday=false;}
 showView(button.dataset.rootView);if(button.dataset.rootView==='plan')clearNearby();if(button.dataset.rootView==='trips')await loadTrips();
}));
/* 行程页的票共用一套点击：撕票进详情、展开途经点、删除/恢复。
   四段都在同一个容器里，所以事件委托只需要挂一次。
   messageId：错误小字在哪个容器 —— 「正在路上」那块和列表是两个兄弟节点，
   它旁边没有自己的 -message，只能共用 <p id="trips-message">。 */
function bindPlanBook(boxId,reload,messageId){
 const box=$(boxId);
 if(!box)return;
 box.addEventListener('click',async event=>{
  const detach=event.target.closest('[data-detach-plan]');
  if(detach){
    if(detach.disabled||!confirm('已出发的行程保持原样。把之前未确认的修改另存为一份新草稿？'))return;
    detach.disabled=true;
    const version=++planOpenVersion;
    try{
      const draft=await api('/api/plans/'+detach.dataset.detachPlan+'/detach-edit',{method:'POST'});
      if(version===planOpenVersion)await openPlanEditor(draft.id);
    }catch(error){
      if(version===planOpenVersion){toast(error.message||'未能打开草稿，请查看行程列表','fail');await reload();}
    }finally{detach.disabled=false;}
    return;
  }
  const action=event.target.closest('[data-plan-delete],[data-plan-restore]');
  if(action){
    if(action.disabled)return;const restore=action.hasAttribute('data-plan-restore'),id=restore?action.dataset.planRestore:action.dataset.planDelete;action.disabled=true;
    const message=$(messageId||boxId.replace('-list','-message'));
    try{await api('/api/plans/'+id+(restore?'/restore':''),{method:restore?'POST':'DELETE'});if(state.view==='trips')toast(restore?'计划已恢复':'已移到「已删除」，可恢复');if(!restore&&state.plan?.id===id){state.plan=null;state.run=null;state.entries={};$('plan-result').innerHTML='';$('date-content').innerHTML='';document.body.classList.remove('has-run','has-plan');}await reload();}catch(error){if(message)message.textContent=error.message;action.disabled=false;}return;
  }
  // 展开途经点与管理操作。票身和票根保留独立入口。
  const expander=event.target.closest('.hp-expand');
  if(expander){
    const rec=expander.closest('.hp-rec');
    if(!rec)return;
    const open=!rec.classList.contains('open');
    // 不复用「开一张收一张」：几趟并排比对是这里的常规用法
    hpToggle(rec,open);
    if(open)hpEnsureVisible(rec);
    return;
  }
  // 「分享行程」那根票根：撕票，再开弹层。先于 data-open-plan 判 ——
  // 它俩都在 .hp-rec 里，但票根只有一枚，别让票身的规则把它接走
  const share=event.target.closest('[data-story-plan]');
  if(share){await hpShare(share);return;}
  const button=event.target.closest('[data-open-plan]');if(!button||button.disabled)return;
  const rec=button.closest('.hp-rec');
  // 还在走的那趟：跟首页那一行一样直接进「旅途」，别从编排台绕。
  // 同一张票在「全部」和「进行中」两处会出现，行为必须一致。
  if(rec&&rec.dataset.planStatus==='active'&&!button.matches('.hp-resume')){await enterJourney(button.dataset.openPlan,{from:'trips',button});return;}
  await hpEnter(button,rec,true);
 });
}
async function openFootprintRecap(button){
 if(button.disabled)return;
 const version=++footprintVersion,id=button.dataset.openPlan;
 const stillHere=()=>version===footprintVersion&&state.view==='relationships'&&button.isConnected;
 button.disabled=true;
 try{
  const [session,entries]=await Promise.all([api('/api/plans/'+id+'/run'),api('/api/plans/'+id+'/entries')]);
  if(!stillHere())return;
  if(session.run?.status!=='ended')throw Error('这趟行程暂时没有回顾。');
  footprintReturn={button,scrollY:window.scrollY};
  state.entries=entries.entries;
  state.selectedPlaceId=null;
  state.routeEditingPlaceId=null;
  showView('date',{descend:true});
  renderRun(session.run,{...session.plan,id});
 }catch(error){
  if(stillHere())toast(error.message||'暂时打不开这次行程，请重试','fail');
 }finally{button.disabled=false;}
}
$('relationships-area').addEventListener('click',event=>{
 const button=event.target.closest('[data-open-plan]');
 if(button)openFootprintRecap(button);
});
bindPlanBook('trips-list',loadTrips);
// 「正在路上」那块是列表的兄弟节点，不单独绑就一个也点不动
bindPlanBook('trips-now',loadTrips,'trips-message');
bindPlanBook('trips-drafts',loadTrips,'trips-message');
$('trips-list').addEventListener('click',event=>{
 if(!event.target.closest('[data-new-plan]'))return;
 resetPlanDraft();clearNearby();showView('plan');
});


function stopNavHtml(stop,index,selected){
  const categories={coffee:'咖啡',exhibition:'展览',dinner:'晚餐',walk:'散步',activity:'活动'};
  const categoryName=mealWindow(stop.place)?.label||categories[stop.place.category]||'地点';
  const entry=state.entries[stop.place.id],hasEntry=Boolean(entry?.note?.trim()||entry?.media?.length||entry?.actualCost!=null);
  const begin=stop.place.fixedStart||(!stop.timeUncertain?localClock(stop.begin):'');
  const beginMinute=begin?planMinute(begin):null;
  const endMinute=beginMinute===null?null:beginMinute+Number(stop.duration);
  const end=endMinute!==null?localClock(clockMinute(endMinute)):'';
  const editing=state.routeEditingPlaceId===stop.place.id;
  const related=(state.plan?.issues||[]).filter(issue=>issue.includes(stop.place.name));
  const problem=related.some(issue=>/冲突|超过|无法|晚于/.test(issue))?'时间需调整':'';
  return `<div class="route-item" id="route-stop-${index}"><div class="route-item-main"><span class="route-stop-number">${String(index+1).padStart(2,'0')}</span><div class="route-item-content">${tripDays(state.plan.request)>1?`<label class="stop-day">日期 <select data-stop-day="${index}" aria-label="第 ${index+1} 站日期">${tripDates(state.plan.request).map((date,i)=>`<option value="${dayOffset(state.plan.request.date,date)}" ${date===stop.date?'selected':''}>第 ${i+1} 天 · ${date}</option>`).join('')}</select></label>`:''}<div class="route-item-time-range"><label class="route-direct-time"><span class="route-time-label">开始</span><input type="time" data-direct-time="${index}" value="${esc(begin)}" aria-label="第 ${index+1} 站 ${placeName(stop.place.name)} 的开始时间；修改后自动保存"></label><span class="route-time-dash" aria-hidden="true">—</span><label class="route-direct-time"><span class="route-time-label">结束</span><input type="time" data-direct-end="${index}" value="${esc(end)}" ${begin?'':'disabled'} aria-label="第 ${index+1} 站 ${placeName(stop.place.name)} 的结束时间；修改后自动保存"></label></div><div class="route-stop-name"><strong>${placeName(stop.place.name)}</strong></div><div class="route-stop-meta"><span class="route-stop-category">${categoryName}</span>${stop.place.fixedStart?`<button type="button" class="route-time-auto" data-direct-clear-time="${index}" aria-label="取消第 ${index+1} 站指定时间，恢复自动安排">恢复自动</button>`:''}${!stop.place.fixedStart?'<span class="route-stop-category">自动排时</span>':''}${problem?`<span class="route-stop-problem">${problem}</span>`:''}${hasEntry?'<span class="route-stop-recorded">已记录</span>':''}${Math.floor(endMinute/1440)>Math.floor(planMinute(stop.begin)/1440)?`<span class="route-stop-problem">结束于第 ${Math.floor(endMinute/1440)+1} 天 ${localClock(stop.leave)}</span>`:''}</div><p class="route-direct-message" role="status"></p></div><button type="button" class="route-edit-trigger" data-route-edit="${index}" aria-expanded="${editing}" aria-label="调整第 ${index+1} 站 ${placeName(stop.place.name)}">${editing?'收起':'调整'}</button></div>${legEditorHtml(stop.travel,index,index===0?'从出发地':'从上一站')}<label class="route-duration">停留 <select data-stop-duration="${index}" aria-label="第 ${index+1} 站停留时长">${[...new Set([30,50,60,70,80,90,120,180,stop.duration])].sort((a,b)=>a-b).map(n=>`<option value="${n}" ${n===stop.duration?'selected':''}>${n} 分钟</option>`).join('')}</select></label><div class="route-place-extras">${hoursHtml(stop.place,stop.date||state.plan.request.date)}<button type="button" data-record-stop="${index}">详情与记录${uiIcon('forward')}</button></div>${editing?routeEditHtml(stop,index):''}</div>`;
}

function legEditorHtml(travel,index,label){
  // 「不看出发点」时这一段通勤根本不存在，不显示任何编辑控件。
  if(travel?.source==='none')return '';
  const mode=travel.transport||state.plan?.request?.transport||'walking';
  const options=[['walking','步行'],['transit','公交'],['driving','自驾'],['taxi','打车']].map(([value,name])=>`<option value="${value}" ${mode===value?'selected':''}>${name}</option>`).join('');
  const manual=travel.source==='unknown'||travel.source==='user';
  const duration=manual?`<label class="route-leg-duration"><input type="number" min="1" max="240" step="1" inputmode="numeric" data-leg-minutes="${index}" value="${travel.source==='user'?esc(travel.minutes):''}" placeholder="待填" aria-label="${label}通勤分钟数">分钟</label><button type="button" class="route-leg-save" data-leg-save="${index}" aria-label="保存${label}的通勤时间">保存</button>`:`<span class="route-leg-estimate">约 ${esc(travel.minutes)} 分钟${travel.source==='amap'?' · 高德估算':' · 演示估算'}</span>`;
  return `<div class="route-leg-row"><span class="route-leg-label">${label}</span><select data-leg-transport="${index}" aria-label="${label}的通勤方式">${options}</select>${duration}<p class="route-direct-message" role="status"></p></div>`;
}

function routeEditHtml(stop,index){
  const issues=(state.plan.issues||[]).filter(issue=>issue.includes(stop.place.name));
  return `<div class="route-inline-editor" aria-label="调整${placeName(stop.place.name)}">${issues.length?`<div class="inline-issues">${issues.map(issue=>`<p>${esc(issue)}</p>`).join('')}</div>`:''}<div class="inline-order-actions"><button type="button" data-edit="move" data-index="${index}" data-value="${index-1}" ${index===0?'disabled':''}>上移</button><button type="button" data-edit="move" data-index="${index}" data-value="${index+1}" ${index===state.plan.stops.length-1?'disabled':''}>下移</button><button type="button" data-add-at="${index+1}" ${state.plan.stops.filter(s=>s.place.category!=='lodging').length>=6?'disabled':''}>在此后加一站</button><button type="button" data-replace="${index}">${stop.place.source==='manual'?'编辑地点与通勤':'更换地点'}</button><button type="button" data-edit="remove" data-index="${index}" class="remove">删除</button></div><p class="inline-message" role="status"></p></div>`;
}

const orbitState={planId:null,minute:null,drag:null,previewPlaceId:null};
let contextSwitchBusy=false;
const planMinute=value=>{const [hour,minute]=String(value||'').split(':').map(Number);return Number.isInteger(hour)&&Number.isInteger(minute)&&hour>=0&&minute>=0&&minute<60?hour*60+minute:null;};
function timelineStopMinute(stop){
  if(stop.place.fixedStart)return planMinute(stop.place.fixedStart)+(stop.place.dayOffset||0)*1440;
  return stop.timeUncertain?null:planMinute(stop.begin);
}
function routeTimelineHtml(plan){
  if(orbitState.planId!==plan.id){orbitState.planId=plan.id;orbitState.minute=null;}
  // 时间轴的跨度跟着实际站点走：行程级的起止只是默认值，某一天单独提前或拖晚都不会被截断。
  const marks=plan.stops.flatMap(s=>[planMinute(s.begin),planMinute(s.leave)]).filter(Number.isFinite);
  const start=Math.min(...[planMinute(plan.request?.startTime),...marks].filter(Number.isFinite));
  const end=Math.max(...[planMinute(plan.request?.endTime),...marks].filter(Number.isFinite));
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return '';
  const markers=plan.stops.map((stop,index)=>{
    const minute=timelineStopMinute(stop);
    return minute===null?'':`<span class="orbit-event${stop.place.id===state.selectedPlaceId?' selected':''}" data-orbit-minute="${minute}" aria-label="定位第 ${index+1} 站 ${placeName(stop.place.name)}，${esc(displayClock(stop.place.fixedStart||stop.begin))}"><span>${index+1}</span><small>${esc(displayClock(stop.place.fixedStart||stop.begin))} · ${placeName(stop.place.name)}</small></span>`;
  }).join('');
  return `<section class="route-timeline orbit-card" aria-label="日程时间轨道" data-start-minute="${start}" data-end-minute="${end}" data-plan-date="${esc(plan.request.date)}"><div class="orbit-top"><span>行程时间轴</span><button type="button" data-edit-itinerary>编辑日程${uiIcon('forward')}</button></div><div class="orbit-stage" tabindex="0" role="slider" aria-label="浏览行程时间，左右拖动或使用方向键" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><svg class="orbit-svg" preserveAspectRatio="none" viewBox="0 0 1000 330" aria-hidden="true"><defs><linearGradient id="orbitGlow"><stop offset="0%" stop-color="#83ad9e" stop-opacity="0"/><stop offset="50%" stop-color="#d4e9d6" stop-opacity=".7"/><stop offset="100%" stop-color="#83ad9e" stop-opacity="0"/></linearGradient><linearGradient id="orbitBody"><stop offset="0%" stop-color="#88b4a5" stop-opacity="0"/><stop offset="16%" stop-color="#78a495" stop-opacity=".16"/><stop offset="38%" stop-color="#8db9a3" stop-opacity=".92"/><stop offset="50%" stop-color="#c2d6b9"/><stop offset="63%" stop-color="#9bbca8" stop-opacity=".92"/><stop offset="84%" stop-color="#78a495" stop-opacity=".16"/><stop offset="100%" stop-color="#88b4a5" stop-opacity="0"/></linearGradient><linearGradient id="orbitSheen"><stop offset="0%" stop-color="#fff" stop-opacity="0"/><stop offset="50%" stop-color="#fffaf0" stop-opacity=".9"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="orbitBlur" x="-50%" y="-150%" width="200%" height="400%"><feGaussianBlur stdDeviation="15"/></filter></defs><path class="orbit-back" d="M -70 231 C 210 23 790 23 1070 231"/><path class="orbit-shadow" d="M -90 259 C 190 43 810 43 1090 259"/><path class="orbit-body" d="M -90 259 C 190 43 810 43 1090 259"/><path class="orbit-sheen" d="M -90 253 C 190 37 810 37 1090 253"/><path class="orbit-fine"/><path class="orbit-outer"/><path class="orbit-position-path" d="M -90 259 C 190 43 810 43 1090 259"/></svg><div class="orbit-ticks" aria-hidden="true"></div><div class="orbit-events" aria-hidden="true">${markers}</div><span class="orbit-cursor" aria-hidden="true"></span><div class="orbit-copy"><span class="orbit-clock-label">此刻</span><time class="orbit-clock-time">--:--</time><p class="orbit-clock-status">读取时间中</p></div></div><div class="orbit-offscreen" aria-label="定位范围外的行程"></div>${tripDays(plan.request)>1?`<div class="orbit-days" aria-label="行程日期">${tripDates(plan.request).map(date=>`<button type="button" data-orbit-seek="${planMidnight(date)+planMinute(plan.request.startTime)-1}">${date.slice(5).replace('-','/')}</button>`).join('')}</div>`:''}<div class="orbit-controls"><span>左右拖动 · 精确到分钟</span><div><button type="button" data-orbit-now disabled>回到现在</button></div></div><section id="place-detail" class="place-detail orbit-context" aria-label="时间轴对应地点"></section><p class="orbit-edit-hint"></p></section>`;
}
function placeTimelineMarkers(){updateTimelineClock();}
function updateTimelineClock(){
  const timeline=$('plan-result').querySelector('.route-timeline');if(!timeline)return;
  const stage=timeline.querySelector('.orbit-stage'),width=stage.clientWidth;if(!width)return;
  const now=Math.floor(Date.now()/60000),center=orbitState.minute??now;
  const base=planMidnight(timeline.dataset.planDate);
  const min=Math.min(base,now-1440),max=Math.max(base+tripDays(state.plan.request)*1440-1,now+1440);
  const parts=timeParts(center);
  const svg=timeline.querySelector('.orbit-svg');svg.setAttribute('viewBox',`0 0 ${width} ${stage.clientHeight}`);
  for(const path of svg.querySelectorAll('path')){
    const offset=path.classList.contains('orbit-back')?-10:path.classList.contains('orbit-sheen')?-4:path.classList.contains('orbit-fine')?7:path.classList.contains('orbit-outer')?13:0;
    const points=Array.from({length:81},(_,i)=>{const x=-40+(width+80)*i/80;return `${i?'L':'M'} ${x.toFixed(2)} ${(arcY(x,width)+offset).toFixed(2)}`;});
    path.setAttribute('d',points.join(' '));
  }
  const ticks=[];
  const span=width/(2*PIXELS_PER_MINUTE);
  for(let minute=Math.ceil((center-span)/5)*5;minute<=center+span;minute+=5){
    const x=minuteX(minute,center,width),y=arcY(x,width),hour=minute%60===0;
    const opacity=Math.max(.1,1-Math.abs(x-width/2)/(width/2));
    ticks.push(`<span class="orbit-tick ${hour?'hour':minute%15===0?'quarter':''}" style="left:${x}px;top:${y-17}px;opacity:${opacity}">${hour?`<time>${timeParts(minute).time}</time>`:''}</span>`);
  }
  timeline.querySelector('.orbit-ticks').innerHTML=ticks.join('');
  for(const marker of timeline.querySelectorAll('[data-orbit-minute]')){
    const x=minuteX(base+Number(marker.dataset.orbitMinute),center,width);
    marker.hidden=x<16||x>width-16;
    marker.style.left=`${x}px`;marker.style.top=`${arcY(x,width)}px`;
  }
  const scheduled=state.plan.stops.flatMap((stop,index)=>{
    const minute=timelineStopMinute(stop);
    return minute===null?[]:[{minute:base+minute,index,name:placeName(stop.place.name)}];
  });
  const edges=offscreenStops(scheduled,center,width);
  const edgeHtml=['before','after'].map(side=>{
    const group=edges[side];if(!group.length)return '<span></span>';
    const stop=side==='before'?group[group.length-1]:group[0],label=timeParts(stop.minute);
    const date=label.date===parts.date?'':`${label.date.slice(5).replace('-','/')} `;
    return `<button type="button" data-orbit-seek="${stop.minute}" class="${side}">${side==='before'?uiIcon('back'):''}${date}${label.time} · ${esc(stop.name)}${group.length>1?` 等 ${group.length} 站`:''}${side==='after'?uiIcon('forward'):''}</button>`;
  }).join('');
  const navigation=timeline.querySelector('.orbit-offscreen');
  if(navigation.innerHTML!==edgeHtml)navigation.innerHTML=edgeHtml;
  timeline.querySelector('.orbit-clock-label').textContent=orbitState.minute===null?'此刻':'浏览时间';
  timeline.querySelector('.orbit-clock-time').textContent=parts.time;
  const planDate=timeline.dataset.planDate;
  timeline.querySelector('.orbit-clock-status').textContent=`${parts.date.slice(5).replace('-','月')}日${(parts.date<planDate||parts.date>(state.plan.request.endDate||planDate))?` · 行程在 ${planDate.slice(5).replace('-','月')}日`:''}`;
  stage.setAttribute('aria-valuemin',String(min));stage.setAttribute('aria-valuemax',String(max));
  stage.setAttribute('aria-valuenow',String(center));stage.setAttribute('aria-valuetext',`${parts.date} ${parts.time}${orbitState.minute===null?'，当前时间':'，浏览时间'}`);
  timeline.querySelector('[data-orbit-now]').disabled=orbitState.minute===null;
  syncOrbitContext();
}
function orbitContextTarget(){
 const base=planMidnight(state.plan.request.date),center=orbitState.minute??Math.floor(Date.now()/60000);
 const ranges=state.plan.stops.flatMap((stop,index)=>{const start=timelineStopMinute(stop);return start===null?[]:[{index,start:base+start,end:base+start+Number(stop.duration)}];});
 const match=activeStopAt(ranges,center);
 const override=state.plan.stops.findIndex(stop=>stop.place.id===orbitState.previewPlaceId);
 return {index:override>=0?override:match?.index??-1,center,phase:override>=0?'visit':timelinePhase(ranges,center)};
}
function dayOverviewHtml(phase){
 return `<div class="day-overview"><h3>${phase==='before'?(tripDays(state.plan.request)>1?'全程行程':'全天行程'):'行程已结束'}</h3><div class="day-stops">${state.plan.stops.map((stop,index)=>{
 const minute=timelineStopMinute(stop),time=minute===null?'时间待定':`${displayClock(clockMinute(minute))}—${displayClock(clockMinute(minute+Number(stop.duration)))}`;
 return `<button type="button" data-route-focus="${index}"><time>${esc(time)}</time><strong>${placeName(stop.place.name)}</strong><small>${stop.place.category==='lodging'?'住宿 · '+Math.max(1,dayOffset(stop.place.checkIn,stop.place.checkOut))+' 晚':'停留 '+esc(stop.duration)+' 分钟'}</small></button>`;
 }).join('')}</div></div>`;
}
function clockMinute(value){return `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;}
function paintOrbitContext(panel,target){
 const stop=state.plan.stops[target.index];
 const wasOpen=panel.dataset.placeId===stop?.place.id&&panel.querySelector('.stop-journal')?.open;
 panel.dataset.phase=target.phase;
 panel.dataset.placeId=stop?.place.id||'';panel.dataset.minute=String(target.center);
 panel.innerHTML=stop?stopDetailHtml(stop,target.index,state.plan):target.phase==='gap'?'<div class="orbit-gap"><strong>这段时间没有安排</strong><p>继续转动时间轴查看下一站。</p></div>':dayOverviewHtml(target.phase);
 bindFilmPanel(panel);
 if(wasOpen&&panel.querySelector('.stop-journal'))panel.querySelector('.stop-journal').open=true;
 state.selectedPlaceId=stop?.place.id||null;
 panel.closest('.orbit-card').querySelectorAll('[data-route-focus]').forEach(button=>button.classList.toggle('selected',Number(button.dataset.routeFocus)===target.index));
}
async function syncOrbitContext(){
 const panel=$('place-detail');if(!panel||state.view!=='route'||contextSwitchBusy||entryBusy)return;
 const target=orbitContextTarget(),id=state.plan.stops[target.index]?.place.id||'';
 if(panel.dataset.placeId===id&&panel.dataset.phase===target.phase){panel.dataset.minute=String(target.center);return;}
 if(!panel.querySelector('.stop-journal')){paintOrbitContext(panel,target);return;}
 contextSwitchBusy=true;
 const controls=[...panel.querySelectorAll('input,textarea,button')].map(el=>[el,el.disabled]);controls.forEach(([el])=>el.disabled=true);
 const saved=await saveVisibleEntry();
 controls.forEach(([el,disabled])=>el.disabled=disabled);contextSwitchBusy=false;
 if(!panel.isConnected||state.view!=='route')return;
 if(saved)paintOrbitContext(panel,orbitContextTarget());
 else {orbitState.minute=Number(panel.dataset.minute);orbitState.previewPlaceId=panel.dataset.placeId;updateTimelineClock();}
}

function setOrbitMinute(minute){
  orbitState.previewPlaceId=null;
  const base=planMidnight(state.plan.request.date),now=Math.floor(Date.now()/60000);
  orbitState.minute=Math.max(Math.min(base,now-1440),Math.min(Math.max(base+1439,now+1440),Math.round(minute)));
  updateTimelineClock();
}
$('plan-result').addEventListener('pointerdown',event=>{
  const stage=event.target.closest('.orbit-stage');if(!stage||!event.isPrimary||event.button!==0)return;
  orbitState.drag={id:event.pointerId,x:event.clientX,minute:orbitState.minute??Math.floor(Date.now()/60000)};
  stage.setPointerCapture(event.pointerId);stage.classList.add('dragging');
});
$('plan-result').addEventListener('pointermove',event=>{
  const drag=orbitState.drag;if(!drag||event.pointerId!==drag.id)return;
  if(Math.abs(event.clientX-drag.x)<1)return;
  setOrbitMinute(minuteAfterDrag(drag.minute,event.clientX-drag.x));
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])$('plan-result').addEventListener(type,event=>{
  if(orbitState.drag?.id!==event.pointerId)return;
  orbitState.drag=null;event.target.closest('.orbit-stage')?.classList.remove('dragging');
});
$('plan-result').addEventListener('keydown',event=>{
  if(!event.target.matches('.orbit-stage'))return;
  const step=event.shiftKey?15:1;
  if(['ArrowLeft','ArrowRight','Home','Escape'].includes(event.key)){
    event.preventDefault();
    if(event.key==='Home'||event.key==='Escape'){orbitState.minute=null;updateTimelineClock();}
    else setOrbitMinute((orbitState.minute??Math.floor(Date.now()/60000))+(event.key==='ArrowLeft'?-step:step));
  }
});
window.addEventListener('resize',updateTimelineClock);
setInterval(()=>{if(orbitState.minute===null&&!orbitState.drag)updateTimelineClock();},1000);

/* 打卡记录本来是一条：评分 / 文字 / 照片 / 金额都存在同一处。
   入口只剩三个：打卡留文（文字 + 照片）、花费（金额），以及 A 面那张看全貌的「打卡」卡。
   memo 做成朋友圈式的一页：上面写字，下面铺照片，最后一格是拍摄入口。
   照片选了就传、传完即生效；文字仍要按保存。没渲染的字段保存时沿用已有值（见 saveEntryText）。 */
import {confirmJourneyEnd,journeyEntries,journeyTotals,journeyMinutes,journeyLabels} from './journey-mode.js';

function stopJournalHtml(placeId,scope='all',dayTotal=0){
 const entry=state.entries[placeId]||{note:'',media:[]};
 const film=(state.plan?.stops||[]).find(s=>s.place.id===placeId)?.place?.film;
 /* 影视取景地只改「默认文案」这一处：输入框里那句灰字换成片名。
    已经写过的字一个字都不动 —— 那才是她自己的话。 */
 const notePlaceholder=film?`《${film.title}》里这一幕，站在这儿看到了什么？`:'这一站怎么样？随手写两句…';
 const media=entry.media||[];
 const ACCEPT='image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime';
 const mediaItems=media.map(item=>`<div class="journal-media-item">${item.kind==='image'?`<img src="/api/media/${esc(item.id)}" alt="这一站上传的照片" loading="lazy">`:`<video src="/api/media/${esc(item.id)}" controls preload="metadata" playsinline aria-label="${esc(item.name)}"></video>`}<div class="journal-media-caption"><span title="${esc(item.name)}">${esc(item.name)}</span><button type="button" data-delete-media="${esc(item.id)}" aria-label="删除 ${esc(item.name)}">删除</button></div></div>`).join('');
 const gridHtml=media.length?`<div class="journal-media-grid">${mediaItems}</div>`:'';
 // 这一站还没记钱时，把当天已记的合计摊出来当参照；已经记过就不再提示，免得和刚填的数字打架。
 const costHint=scope==='cost'&&entry.actualCost==null&&dayTotal>0?`当天已记 ¥${dayTotal.toFixed(2)} · 不含交通`:'选填 · 不含交通';
 const costHtml=`<div class="checkin-cost${scope==='cost'?' is-solo':''}"><label class="actual-cost-label" for="actual-cost">${scope==='cost'?'这一站花了多少':'实际花费 · 本站'}</label><div class="actual-cost-field"><span>¥</span><input id="actual-cost" data-entry-cost type="number" min="0" max="1000000" step="0.01" inputmode="decimal" placeholder="填写金额" value="${entry.actualCost==null?'':esc(entry.actualCost)}"></div><p class="journal-hint">${costHint}</p><details class="journal-refund" ${entry.refund?'open':''}><summary>登记退款</summary><label for="actual-refund">已退金额</label><input id="actual-refund" data-entry-refund type="number" inputmode="decimal" min="0" step="0.01" placeholder="¥ 0.00" value="${entry.refund==null?'':esc(entry.refund)}"></details></div>`;
 const uploadHtml=`<div class="journal-actions"><label class="journal-upload">${uiIcon('gallery')}添加照片或视频<input data-entry-files type="file" accept="${ACCEPT}" multiple></label><span class="journal-file-hint">最多 9 个 · 照片 8 MB / 视频 50 MB · 横着的会铺到旅途里这一站的上方</span></div>`;
 const noteHtml=`<div class="checkin-memory"><label class="record-note-label" for="record-note">图文留念</label><textarea id="record-note" data-entry-note rows="3" maxlength="2000" placeholder="${esc(notePlaceholder)}">${esc(entry.note||'')}</textarea>${uploadHtml}${gridHtml}</div>`;
 /* 打卡留文：像发一条朋友圈——先写字，照片铺成九宫格，最后一格是拍摄入口。
    格子是方的，删图在角上；照片传完就生效，所以这里没有「上传」按钮，只有一格相机。 */
 const cameraIcon=uiIcon('camera');
// 第二枚：相册（一张带山的照片），和相机分开，一眼能认出这是两件不同的事
const galleryIcon=uiIcon('gallery');
// 点开是原图：拍完想确认拍到了什么，比在 1:1 的小格里看靠谱。
// 格子认自己的 id：按住一张挪到另一张身上，松手就换位置。
// img 自带原生拖拽，不关掉会在桌面上拖出一个半透明的幽灵图，跟这套手势打架。
const memoCell=item=>`<figure class="memo-cell" data-media="${esc(item.id)}">${item.kind==='image'?`<button type="button" class="memo-open" data-memo-view="${esc(item.id)}" draggable="false" aria-label="放大查看：${esc(item.name)}"><img src="/api/media/${esc(item.id)}" alt="${esc(item.name)}" loading="lazy" draggable="false"></button>`:`<video src="/api/media/${esc(item.id)}" controls preload="metadata" playsinline draggable="false" aria-label="${esc(item.name)}"></video>`}<button type="button" class="memo-del" data-delete-media="${esc(item.id)}" aria-label="删除 ${esc(item.name)}">${uiIcon('close')}</button></figure>`;
// 最后一个空位仍保留两种来源，相机不可用时也走同一个文件控件。
const memoSlots=9-media.length;
const memoAdds=memoSlots<=0?'':`<div class="memo-sources${memoSlots===1?' is-last':''}">
  <button type="button" class="memo-cell memo-add" data-memo-camera aria-label="拍摄：打开摄像头"><span class="memo-add-ico">${cameraIcon}</span><span class="memo-add-label">拍摄</span></button>
  <label class="memo-cell memo-add" data-memo-add="pick"><span class="memo-add-ico">${galleryIcon}</span><span class="memo-add-label">${memoSlots===1?'相册':'上传图片'}</span><input data-entry-files type="file" aria-label="从相册选" accept="${ACCEPT}" ${memoSlots>1?'multiple':''}></label>
</div>`;
const memoSortHint=media.length>1?' · 按住一张可挪位置':'';
const memoHtml=`<div class="memo-compose"><textarea class="memo-text" id="record-note" data-entry-note rows="2" maxlength="2000" aria-label="打卡留文：这一站写点什么" placeholder="${esc(notePlaceholder)}">${esc(entry.note||'')}</textarea><div class="memo-grid${media.length?'':' is-empty'}">${media.map(memoCell).join('')}${memoAdds}</div><p class="memo-hint">${media.length?`${media.length} / 9 张 · 照片自动保存`:'照片自动保存 · 最多 9 个'}${memoSortHint}</p></div>`;
 /* 页面上不再有评分：一个词、一个数字都替代不了那段正文，而星级是评测站的语汇。
    旧数据里的 rating 仍留在库里，只是不再显示、不再收集（见 saveEntryText 的兜底）。 */
 const body=scope==='cost'?`<div class="checkin-facts is-solo">${costHtml}</div>`
  :scope==='memo'?`${memoHtml}`
  :`<div class="checkin-facts is-single">${costHtml}</div>${noteHtml}`;
 const saveLabel=scope==='cost'?'保存花费':scope==='memo'?'保存':'保存打卡';
 const footer=`<div class="checkin-footer"><span>仅保存在本机</span><button type="button" data-save-entry class="journal-save">${saveLabel}</button></div><p class="journal-status" role="status"></p>`;
 // 完整版保留折叠头（A 面藏在站内）；打卡留文 / 花费由弹层标题说明自己是什么，不再叠一层 summary。
 return scope==='all'
  ?`<details class="stop-journal" data-entry-place="${esc(placeId)}"><summary class="journal-toggle"><span class="checkin-heading"><strong>打卡这里</strong><small>留住这一站的感受</small></span><span class="journal-toggle-label"></span>${uiIcon('forward','ui-disclosure')}</summary><div class="journal-body">${body}${footer}</div></details>`
  :`<div class="stop-journal is-focus" data-entry-place="${esc(placeId)}" data-entry-scope="${scope}"><div class="journal-body">${body}${footer}</div></div>`;
}

function hoursHtml(place,date){return `<p class="place-hours">${esc(hoursForDate(place,date).text)}</p>`;}
function stopDetailHtml(stop,index,plan,compact,scope='all'){
 const dayTotal=journeyTotals(journeyEntries(plan,state.run,state.entries).filter(r=>r.date===(stop.date||plan.request?.date))).spent;
 const journal=stopJournalHtml(stop.place.id,scope,dayTotal);
 /* 随记 / 花费是单功能弹层：只留要写的那一项，不带站名、营业时间这些"顺便看看"的信息。 */
 if(scope!=='all')return journal;
 if(stop.place.category==='lodging')return `<div class="detail-summary"><p>第 ${index+1} 项 · 住宿</p><h2>${placeName(stop.place.name)}</h2><div class="detail-facts"><div><span>入住</span><strong>${esc(stop.place.checkIn)}<br>${esc(stop.place.checkInTime||'18:00')}</strong></div><div><span>退房</span><strong>${esc(stop.place.checkOut)}<br>${esc(stop.place.checkOutTime||'09:00')}</strong></div></div><p class="detail-address">${esc(stop.place.address||'地址待补充')}</p><p>${esc(stop.place.note||'')}</p></div>${runControlsHtml(stop)}${journal}`;
 /* compact（打卡弹窗）：站名 / 第 N 站 / 计划时间 / 预计停留 / 地址 B 面卡片上都有，这里不再重复，
    只保留 B 面没有的：营业时间与营业时间冲突提示；route 结果页仍用完整版。 */
 const total=plan.stops.filter(s=>s.place.category!=='lodging').length;
 const planClock=esc(displayClock(stop.place.fixedStart||stop.begin));
 const facts=compact?'':`<p>第 ${index+1} 站 / ${total} 站</p><h2>${placeName(stop.place.name)}</h2><div class="detail-facts"><div><span>计划时间</span><strong>${planClock}${stop.place.fixedStart?'<br>已指定':''}</strong></div><div><span>预计停留</span><strong>${esc(stop.duration)} 分钟</strong></div></div><p class="detail-address">${esc(stop.place.address||'地址待补充')}</p>${stop.place.source==='manual'?'<p>手动地点 · 位置未经地图核对</p>':''}`;
 const conflicts=(plan.issues||[]).filter(issue=>issue.includes(stop.place.name)&&issue.includes('营业时间冲突')).map(issue=>`<p class="hours-conflict" role="status">${esc(issue)}</p>`).join('');
 return `<div class="detail-summary">${facts}${hoursHtml(stop.place,stop.date||plan.request.date)}${conflicts}${filmPanel(stop.place)}</div>${runControlsHtml(stop)}${journal}`;
}

function render(plan,scroll=true){
  state.plan=plan;builder.planId=plan.id;if(plan.id)localStorage.setItem('date-agent-last-plan',plan.id);
  if(plan.request){
    syncTripReminder(plan);
    regionVersion++;originVersion++;
    state.origin=plan.request.origin||state.origin;
    dateCalendar.set(plan.request);builder.companions=plan.request.companions||[];builder.timeReady=true;
    for(const [id,key] of [['date','date'],['start-time','startTime'],['end-time','endTime'],['max-distance','maxDistanceKm'],['city','city']]){
      if(plan.request[key]!=null)$(id).value=plan.request[key];
    }
    restoreRegion(plan.request);
    $('max-distance').value=plan.request.maxDistanceKm||10;
    clearNearby();
  }
  const box=$('plan-result');$('result-area').hidden=false;
  document.body.classList.add('has-plan');
  $('criteria-details').open=document.body.classList.contains('editing')||!plan.id;
  $('criteria-summary').textContent=`${plan.request?.city||'广州'}${tripDays(plan.request||{})>1?' · '+tripDays(plan.request)+' 天':''}`;
  const labels={'estimated-feasible':'可执行估算','needs-verification':'有信息待核实','infeasible':'当前条件下不可行'};
  const cityName=plan.request?.city||'广州';
  const city=esc(cityName);
  const rawDate=plan.request?.date||'';
  const routeDate=rawDate?new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Shanghai'}).format(new Date(rawDate+'T12:00:00+08:00')).replace('星期',' · 星期'):'';
  const statusLabel=plan.mode==='sample'?(plan.status==='estimated-feasible'?'演示路线 · 不可用于出行':`演示路线 · ${labels[plan.status]||plan.status}`):(labels[plan.status]||plan.status);
  const hero=`<div class="route-hero"><div class="hero-top"><h1>出行路线</h1><span>${esc(routeDate)}${tripDays(plan.request)>1?' — '+esc(plan.request.endDate):''}</span></div><div class="hero-time">${city}${tripDays(plan.request)>1?' · '+tripDays(plan.request)+' 天':''}</div><div class="hero-bottom"><span>${plan.stops.length} 站</span>${plan.request?.maxDistanceKm?`<span>推荐范围 ${esc(plan.request.maxDistanceKm)} 公里</span>`:''}</div><div class="hero-status ${plan.mode==='sample'||plan.status!=='estimated-feasible'?'warn':''}">${esc(statusLabel)}</div>${plan.draftTrimmed?`<p class="draft-note">按时间和条件保留了 ${plan.stops.length} 站；可在编辑日程中添加或调整。</p>`:''}</div>`;
  const sortedIssues=[...(plan.issues||[])].sort((a,b)=>Number(/超过|晚于|无法|冲突/.test(b))-Number(/超过|晚于|无法|冲突/.test(a)));
  const issues=sortedIssues.length?`<details class="issues"><summary>${uiIcon('forward','ui-disclosure')}${sortedIssues.length} 项待处理</summary><ul>${sortedIssues.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details>`:'';
  const selectedIndex=Math.max(0,(plan.stops||[]).findIndex(stop=>stop.place.id===state.selectedPlaceId));
  const selectedStop=plan.stops?.[selectedIndex];
  state.selectedPlaceId=selectedStop?.place.id||null;
  if(state.routeEditingPlaceId&&!plan.stops.some(stop=>stop.place.id===state.routeEditingPlaceId))state.routeEditingPlaceId=null;
  const stops=(plan.stops||[]).map((stop,i)=>`${tripDays(plan.request)>1&&(i===0||stop.date!==plan.stops[i-1].date)?`<h2 class="itinerary-day">第 ${dayOffset(plan.request.date,stop.date||plan.request.date)+1} 天 <span>${esc(stop.date||plan.request.date)}</span></h2>`:''}${stop.place.category==='lodging'?lodgingStopHtml(stop,i):stopNavHtml(stop,i,i===selectedIndex)}`).join('');
  const ret=plan.returnLeg?`<div class="return-leg"><span>返回出发地</span><strong>${plan.returnLeg.timeUncertain?'时间待补':esc(displayClock(plan.returnLeg.arrive))}</strong>${legEditorHtml(plan.returnLeg,plan.stops.length,'返程')}</div>`:'';
  if(box.contains($('builder-modules')))$('builder-home-slot').append($('builder-modules'));
  box.innerHTML=`${hero}${plan.request.notes?`<details class="route-trip-note"><summary>${uiIcon('forward','ui-disclosure')}出行备注</summary><p>${esc(plan.request.notes)}</p></details>`:''}${runBannerHtml()}<div class="editor-heading"><div class="editor-title-row"><h1>安排行程</h1><span class="editor-save-state">${plan.request.isDraft?'草稿 · 尚未确认':'修改会自动保存'}</span></div><div id="builder-edit-slot"></div><p>按通勤和停留时长自动推算；指定时间可恢复自动</p><button type="button" data-auto-schedule>全部恢复自动排时</button><small>清除指定开始时间，保留地点、顺序和停留时长；可撤销</small></div>${issues}<div class="stop-toolbar"><span>${selectedStop?placeName(selectedStop.place.name):'暂无站点'}</span></div><div class="route-overview"><nav class="route-list" aria-label="路线站点"><div class="route-stop-strip">${stops}</div><button id="add-stop" type="button" class="add-stop" ${plan.stops.filter(s=>s.place.category!=='lodging').length>=6?'disabled':''}>${uiIcon('add')}添加到最后</button>${ret}</nav></div>${tripExtrasHtml(plan)}
  <div class="result-actions"><button id="undo-button" type="button" class="secondary" ${!plan.version||plan.version<=1?'hidden':''}>撤销上一次修改</button><button id="finish-editing" type="button" class="secondary">${plan.request.isDraft?'确认行程':'保存调整'}</button><button id="start-date" type="button" class="secondary" ${plan.status==='infeasible'||!plan.stops.length?'hidden':''}>${plan.status==='infeasible'||!plan.stops.length?'调整路线':'进入旅途'+uiIcon('forward')}</button><span id="edit-message" role="status"></span></div>
  <dialog id="replace-panel" class="replace-panel place-dialog" aria-labelledby="place-panel-title"><button type="button" data-close-place class="dialog-close" aria-label="关闭地点选择">${uiIcon('close')}</button><h3 id="place-panel-title">查找地点</h3><p id="place-panel-help"></p>
    <div class="place-search-fields"><label for="place-category">地图搜索类别</label><select id="place-category"><option value="coffee">咖啡 / 甜品</option><option value="exhibition">展览</option><option value="dinner">餐饮</option><option value="walk">公园 / 散步</option></select></div>
    <label for="replace-query">在地图中查找</label><div class="search-row"><input id="replace-query" placeholder="输入地点名称"><button id="replace-search" class="secondary" type="button">查找</button></div><div id="replace-results" class="search-results"></div>
    <details id="manual-place-details" class="manual-place-details"><summary>${uiIcon('forward','ui-disclosure')}地图里找不到？手动填写</summary><div class="manual-fields">
      <div><label for="manual-name">地点名称 *</label><input id="manual-name" maxlength="80" placeholder="如：朋友家的露台"></div>
      <div><label for="manual-category">地点类型</label><select id="manual-category"><option value="activity">活动 / 其他</option><option value="coffee">咖啡 / 甜品</option><option value="exhibition">展览</option><option value="dinner">餐饮</option><option value="walk">公园 / 散步</option></select></div>
      <div><label for="manual-address">地址或位置说明</label><input id="manual-address" maxlength="180" placeholder="建议填写详细地址，方便出行"></div>
      <div><label id="manual-before-label" for="manual-before">从上一站到这里 · 分钟</label><input id="manual-before" type="number" min="1" max="240" step="1" inputmode="numeric" placeholder="可留空"></div>
      <div id="manual-after-wrap"><label id="manual-after-label" for="manual-after">从这里到下一站 · 分钟</label><input id="manual-after" type="number" min="1" max="240" step="1" inputmode="numeric" placeholder="可留空"></div>
    </div><p class="manual-note">位置和通勤由你提供，地图不会核对。通勤留空时，路线会标为待补，暂不能开始。</p><button id="save-manual-place" type="button">使用这个地点</button><p id="manual-message" role="status"></p></details>
  </dialog>
  `;
  const hasManualPlace=plan.stops.some(stop=>stop.place.source==='manual');
  $('result-subtitle').textContent=plan.mode==='sample'?'演示路线 · 地图候选与地图通勤为虚构':hasManualPlace?'含手动地点 · 位置与相邻通勤未经地图核对':'地点与交通来自地图服务';
  $('edit-criteria').hidden=false;
  showView(state.view,{scroll:false});
  placeTimelineMarkers();
  syncRunEditing();
  if(scroll)window.scrollTo({top:0,behavior:'instant'});
}

const stopDialog=document.createElement('dialog');
stopDialog.id='stop-detail-dialog';stopDialog.className='wb-dialog wb-stop-dialog';
stopDialog.setAttribute('aria-label','地点详情与打卡');
stopDialog.innerHTML='<header><strong id="stop-dialog-title">地点详情与打卡</strong><button type="button" data-close-record aria-label="保存并关闭">保存并关闭</button></header><div id="place-detail" class="place-detail"></div>';
document.body.append(stopDialog);
/* 弹层标题跟着入口走：随记进来就只叫随记，花费进来就只叫花费，不再共用「地点详情与打卡」这个筐。 */
function paintStopChrome(stop,scope){
 const head=$('stop-dialog-title');
 const name=String(stop?.place?.name||'').replace(/^示例·/,'');
 const label=scope==='cost'?'花费':scope==='memo'?'打卡留文':'';
 if(head)head.textContent=label?`${label} · ${name}`:'地点详情与打卡';
 stopDialog.setAttribute('aria-label',scope==='cost'?'记下这一站的花费':scope==='memo'?'写下这一站的见闻与照片':'地点详情与打卡');
}
/* 打卡留文的正文是「朋友圈正文」，写长了该自己长高，而不是在小框里滚 */
function growMemo(el){
 if(!el)return;
 el.style.height='auto';
 el.style.height=Math.max(62,el.scrollHeight)+'px';
}
function paintStopRecord(placeId,scope='all'){
 const index=state.plan.stops.findIndex(s=>s.place.id===placeId);
 // 已付后跳过的地点不再列在日程里，但账目仍可在回顾中补录退款。
 const prior=index<0&&scope==='cost'&&state.entries[placeId]&&journeyEntries(state.plan,state.run,state.entries).find(r=>r.id===placeId);
 if(index<0&&!prior)return false;
 const stop=prior?{place:{id:placeId,name:prior.name},date:prior.date}:state.plan.stops[index];
 const panel=stopDialog.querySelector('#place-detail');panel.dataset.placeId=placeId;panel.dataset.scope=scope;panel.innerHTML=stopDetailHtml(stop,index,state.plan,true,scope);
 bindFilmPanel(panel);
 const journal=panel.querySelector('.stop-journal');if(journal?.tagName==='DETAILS')journal.open=true;
 growMemo(panel.querySelector('.memo-text'));
 paintStopChrome(stop,scope);
 // 调过一次「多待 / 提前」就把它留在展开状态：连续微调时不用反复点开。
 if(runShiftOpen){const shift=panel.querySelector('.run-shift');if(shift)shift.open=true;}
 return true;
}
let runShiftOpen=false;
async function openStopRecord(placeId,intent){
 if(entryBusy||contextSwitchBusy)return;
 if(stopDialog.open&&!await saveVisibleEntry())return;
 const scope=intent==='cost'?'cost':intent==='memo'?'memo':'all';
 if(!paintStopRecord(placeId,scope))return;
 if(!stopDialog.open)stopDialog.showModal();
 // 弹层里只剩要写的那一项，不用再滚到位置。打卡留文不自动聚焦、也不掀选文件：
 // 有人是来写字的，有人是来拍照的，替她决定反而会弹出键盘挡住照片格。
 if(intent==='cost')setTimeout(()=>stopDialog.querySelector('[data-entry-cost]')?.focus({preventScroll:true}),60);
}
async function closeStopRecord(){
 if(entryBusy||pendingDateAction||!await saveVisibleEntry())return;
 if(memoViewer.open)memoViewer.close();
 if(typeof memoCamera!=='undefined'&&memoCamera.open)memoCamera.close();
 runShiftOpen=false;stopDialog.close();stopDialog.querySelector('#place-detail').innerHTML='';workbench.refreshRecords();
 if(state.view==='date'&&state.run?.status==='ended')renderRun(state.run,state.plan);
}
stopDialog.addEventListener('cancel',e=>{e.preventDefault();closeStopRecord();});
stopDialog.addEventListener('click',e=>{
 if(e.target.closest('[data-close-record]'))closeStopRecord();
 /* 相机那一层是压在弹层上的第二层 dialog，关弹层时要一起收掉，否则相机还亮着。 */
 if(e.target.closest('[data-memo-camera]'))openMemoCamera(e.target.closest('.stop-journal'));
});
/* 点一张图原地放大，不另开标签页：新窗口会把「这是第几张、后面还有什么」全丢掉，
   手机上还得在两个窗口之间来回切。这一层只做三件事 —— 铺满屏、左右翻、关掉。 */
const memoViewer=document.createElement('dialog');
memoViewer.className='memo-viewer';
memoViewer.setAttribute('aria-label','查看照片');
memoViewer.innerHTML=`<button type="button" class="mv-nav mv-prev" data-mv-step="-1" aria-label="上一张">${uiIcon('back')}</button><figure class="mv-stage"><img alt="" draggable="false"><div class="mv-error" data-mv-error role="status" hidden><span>照片暂时无法加载</span><button type="button" data-mv-retry>重新加载</button></div></figure><button type="button" class="mv-nav mv-next" data-mv-step="1" aria-label="下一张">${uiIcon('forward')}</button><p class="mv-count" aria-live="polite"></p><button type="button" class="mv-close" data-mv-close aria-label="关闭">${uiIcon('close')}</button>`;
document.body.append(memoViewer);
let memoViewIds=[],memoViewAt=0,memoViewScope=null,memoViewAnimation=null,memoViewGeneration=0;
let memoViewSuppressClick=false,memoViewSuppressTimer=null,memoViewSwipe=null;
const memoViewMotionPreference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
memoViewMotionPreference?.addEventListener?.('change',event=>{
 if(event.matches&&memoViewAnimation){memoViewAnimation.cancel();memoViewAnimation=null;}
});
function drawMemoView(direction=0,retry=false){
 const id=memoViewIds[memoViewAt];if(!id)return;
 const img=memoViewer.querySelector('img');
 const error=memoViewer.querySelector('[data-mv-error]');
 if(document.activeElement?.matches?.('[data-mv-retry]')){
  memoViewer.querySelector(memoViewIds.length>1?'[data-mv-step="1"]':'[data-mv-close]')?.focus?.({preventScroll:true});
 }
 img.hidden=false;if(error)error.hidden=true;
 if(memoViewAnimation){memoViewAnimation.cancel();memoViewAnimation=null;}
 const generation=++memoViewGeneration;
 // Animate only the newly loaded image; an earlier load or a closed viewer
 // must never move a later selection. Existing media selection stays intact.
 img.onload=()=>{
  if(generation!==memoViewGeneration||!memoViewer.open)return;
  img.hidden=false;if(error)error.hidden=true;
  if(!direction||memoViewMotionPreference?.matches||typeof img.animate!=='function')return;
  memoViewAnimation=img.animate([
   {opacity:.88,transform:`translateX(${direction>0?12:-12}px)`},
   {opacity:1,transform:'translateX(0)'}
  ],{duration:180,easing:'cubic-bezier(.2,.75,.25,1)'});
 };
 img.onerror=()=>{
  if(generation!==memoViewGeneration||!memoViewer.open)return;
  img.hidden=true;if(error)error.hidden=false;
 };
 if(retry)img.removeAttribute?.('src');
 img.src='/api/media/'+encodeURIComponent(id);
 const label=memoViewScope?.querySelector('[data-memo-view="'+CSS.escape(id)+'"]')?.getAttribute('aria-label')||'';
 img.alt=label.replace(/^放大查看：/,'');
 const count=memoViewer.querySelector('.mv-count');
 count.textContent=memoViewIds.length>1?`${memoViewAt+1} / ${memoViewIds.length}`:'';
 memoViewer.classList.toggle('is-single',memoViewIds.length<2);
}
/* scope = 这次翻的是哪一叠照片。站里那九宫格是「这一站的」，印记里是「这一趟的」——
   两个弹层都能开灯箱，取图范围必须是当前打开的那一层，否则在印记里翻会翻到别处的图。 */
function openMemoView(id,scope){
 memoViewScope=scope||document.querySelector('dialog[open]')||stopDialog;
 memoViewIds=[...memoViewScope.querySelectorAll('[data-memo-view]')].map(node=>node.dataset.memoView);
 const at=memoViewIds.indexOf(id);
 if(at<0)return;
 memoViewAt=at;drawMemoView();
 if(!memoViewer.open)memoViewer.showModal();
}
function stepMemoView(delta){
 if(memoViewIds.length<2)return;
 memoViewAt=(memoViewAt+delta+memoViewIds.length)%memoViewIds.length;drawMemoView(delta);
}
memoViewer.addEventListener('close',()=>{
 memoViewGeneration++;if(memoViewAnimation){memoViewAnimation.cancel();memoViewAnimation=null;}
 memoViewSwipe=null;memoViewSuppressClick=false;clearTimeout(memoViewSuppressTimer);
});
/* 委托挂在 document 上：站里的九宫格和出行者印记弹层都要能点开同一盏灯箱，
   各自绑一次只会漏掉后加的那一层。作用域在 openMemoView 里按 closest('dialog') 取。 */
document.addEventListener('click',event=>{
 const open=event.target.closest('[data-memo-view]');
 if(!open)return;
 /* 刚拖过一格的手，松手时浏览器还会补一个 click；那个不是要看图。 */
 if(memoClickLift)return;
 openMemoView(open.dataset.memoView,open.closest('dialog,.recap-media')||stopDialog);
});
memoViewer.addEventListener('click',event=>{
 if(event.target.closest('[data-mv-retry]')){event.stopPropagation();drawMemoView(0,true);return;}
 const step=event.target.closest('[data-mv-step]');
 if(step){event.stopPropagation();stepMemoView(Number(step.dataset.mvStep));return;}
 if(memoViewSuppressClick&&(event.target===memoViewer||event.target.closest('.mv-stage'))){memoViewSuppressClick=false;return;}
 if(event.target.closest('[data-mv-close]')||event.target===memoViewer||event.target.closest('.mv-stage'))memoViewer.close();
});
memoViewer.addEventListener('keydown',event=>{
 if(event.key==='ArrowLeft'){event.preventDefault();stepMemoView(-1);}
 else if(event.key==='ArrowRight'){event.preventDefault();stepMemoView(1);}
});
/* 拇指横着划一下也能翻：竖着划走不拦，免得把「想往下滚」当成翻页。 */
memoViewer.addEventListener('pointerdown',event=>{
 if(memoViewSwipe)return;
 memoViewSuppressClick=false;clearTimeout(memoViewSuppressTimer);
 if(event.target.closest('[data-mv-step],[data-mv-close],[data-mv-retry]'))return;
 memoViewSwipe={id:event.pointerId,x:event.clientX,y:event.clientY};
});
memoViewer.addEventListener('pointerup',event=>{
 if(!memoViewSwipe||memoViewSwipe.id!==event.pointerId)return;
 const dx=event.clientX-memoViewSwipe.x,dy=event.clientY-memoViewSwipe.y;memoViewSwipe=null;
 if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.2){
  stepMemoView(dx<0?1:-1);
  // The click generated by the release belongs to the swipe, not to the
  // tap-to-close gesture on the photo. A fresh pointerdown remains usable.
  memoViewSuppressClick=true;clearTimeout(memoViewSuppressTimer);
  memoViewSuppressTimer=setTimeout(()=>{memoViewSuppressClick=false;},400);
 }
});
memoViewer.addEventListener('pointercancel',event=>{if(memoViewSwipe?.id===event.pointerId)memoViewSwipe=null;});
/* 拍摄：自己起摄像头。文件输入框上的 capture 属性靠不住 —— 桌面浏览器直接忽略它，
   照样弹文件选择器，点「拍摄」的人发现自己还在挑相册里的图；iOS 还要求 accept 正好是 image/*。
   这一层只走三步：取景 → 按快门 → 套模板存下来。
   屏上的补光只照明，不进照片；模板只排版，不补光 —— 两件事分开长，谁也别替谁。
   拍到的那一帧走 canvas 合成（memo-card.js），和相册选的走同一条上传路（uploadMemoFiles）。 */
const icoGlowRing=uiIcon('glowRing');
const icoGlowWash=uiIcon('glowWash');
const icoGlowBar=uiIcon('glowBar');
const icoSun=uiIcon('sun');
const icoFlip=uiIcon('flip');
const icoRotate=uiIcon('rotate');
const icoMirror=uiIcon('mirror');

const memoCamera=document.createElement('dialog');
memoCamera.className='memo-camera';
memoCamera.dataset.glow='ring';
memoCamera.setAttribute('aria-label','拍摄');
memoCamera.innerHTML=`<header class="mc-top">
 <button type="button" class="mc-round" data-mc-close aria-label="关闭">${uiIcon('close')}</button>
 <button type="button" class="mc-round" data-mc-flip aria-label="翻转摄像头">${icoFlip}</button>
</header>
<div class="mc-stage" data-mc-stage>
 <div class="mc-frame" data-mc-frame><video playsinline autoplay muted></video>
  <!-- 光就打在画面这一层：环形 / 柔光 / 条形都长在取景框里，一眼能分出是哪种。
       抓帧的 canvas 只拷 video 那一层，所以光留在屏幕上，不进照片。 -->
  <div class="mc-glow" data-mc-glow aria-hidden="true"><i data-g="ring"></i><i data-g="wash"></i><i data-g="bar"></i></div>
  <!-- 九宫格：帮着把主体放在交点上。不吃点击 —— 取景不该被几根线挡住。 -->
  <div class="mc-grid" data-mc-grid aria-hidden="true"><i></i><i></i><i></i><i></i></div>
 </div>
 <!-- 灯：取景框外面一整圈闭合的矩形灯管，把画面整个包起来 —— 四条边连成一条，不是一颗颗方块。
      管身是白的，颜色只落在管身往外散的那圈晕上；粗细由面板里「边框」那条滑块给。 -->
 <div class="mc-leds" data-mc-leds aria-hidden="true"></div>
 <!-- 换上的模板就是这张取景框的样子：框外压暗，卡里那块才是会留下的画面。
      文字和印章按卡的比例摆，和存出来的那张位置一致。 -->
 <div class="mc-cardprev" data-mc-cardprev hidden aria-hidden="true">
  <div class="mc-card" data-mc-card>
   <div class="mc-card-win" data-mc-card-win></div>
   <span class="mc-card-place" data-mc-card-place></span>
   <span class="mc-card-when" data-mc-card-when></span>
   <span class="mc-card-seal" data-mc-card-seal></span>
  </div>
 </div>
 <!-- 画幅：拍之前先选，取景框立刻就变这个形状 —— 屏上框住的，就是出片的那一块。 -->
 <div class="mc-ratios" data-mc-ratios role="group" aria-label="画幅"></div>
</div>
<!-- 补光面板：一张调色台。左边照 Photoshop 拾色器那样摆（方块调饱和与明暗，右边一条色相），
     右边一排调色块、亮度、边框粗细、三种发光方式。底下一排场景是一键配好的快捷。
     边框那一行只在环形光下出现：只有它是「一条边框在发光」。 -->
<div class="mc-panel" data-mc-panel>
 <div class="mc-palette">
  <div class="mc-power">
   <span class="mc-power-name">补光</span>
   <button type="button" class="mc-switch" data-mc-power role="switch" aria-checked="false" aria-label="补光开关"><i></i></button>
  </div>
  <div class="mc-hsv">
   <div class="mc-sv" data-mc-sv tabindex="0" role="slider" aria-label="补光的饱和度与明暗" aria-valuetext="暖白">
    <span class="mc-sv-dot" data-mc-sv-dot></span>
   </div>
   <div class="mc-hue" data-mc-hue tabindex="0" role="slider" aria-label="补光的色相" aria-valuetext="色相 36 度">
    <span class="mc-hue-dot" data-mc-hue-dot></span>
   </div>
  </div>
  <div class="mc-pal-right">
   <div class="mc-swatches" data-mc-swatches role="group" aria-label="调色块"></div>
   <div class="mc-lum" data-mc-lum-track role="slider" tabindex="0" aria-label="补光强度">
    <span class="mc-lum-base"></span>
    <span class="mc-lum-fill" data-mc-bright-fill></span>
    <span class="mc-lum-knob" data-mc-lum-knob></span>
   </div>
   <div class="mc-modes" data-mc-modes role="group" aria-label="发光方式">
    <button type="button" data-mc-mode="ring" aria-label="边框发光">${icoGlowRing}<em>环形</em></button>
    <button type="button" data-mc-mode="wash" aria-label="全屏柔光">${icoGlowWash}<em>柔光</em></button>
    <button type="button" data-mc-mode="bar" aria-label="顶部条形光">${icoGlowBar}<em>条形</em></button>
   </div>
   <div class="mc-bw" data-mc-bw-track role="slider" tabindex="0" aria-label="边框粗细">
    <span class="mc-bw-base"></span>
    <span class="mc-bw-fill" data-mc-bw-fill></span>
    <span class="mc-bw-knob" data-mc-bw-knob></span>
   </div>
  </div>
 </div>
 <div class="mc-presets" data-mc-presets role="group" aria-label="场景"></div>
</div>
<div class="mc-fail" data-mc-fail hidden><p data-mc-msg>打不开摄像头</p><div class="mc-fail-acts"><button type="button" data-mc-retry>再试一次</button><button type="button" data-mc-album>从相册选</button></div></div>
<div class="mc-strip" data-mc-strip hidden>
 <div class="mc-strip-track" data-mc-strip-track role="group" aria-label="模板"></div>
 <div class="mc-strip-paper" data-mc-strip-paper role="group" aria-label="纸边"></div>
</div>
<div class="mc-tools">
 <button type="button" class="mc-side" data-mc-light aria-label="补光" aria-expanded="false"><span class="mc-sun">${icoSun}<i data-mc-dot></i></span></button>
 <button type="button" class="mc-shutter" data-mc-shutter aria-label="拍这一张"></button>
 <button type="button" class="mc-side" data-mc-tpl aria-label="纸边" aria-expanded="false"><span class="mc-tpl-shape" data-mc-tpl-thumb data-shape="polaroid"><i></i></span></button>
</div>
<!-- 拍完这一层：上面是套好模板的成品，下面是可横滑的模板，最后一步只是「保存」。 -->
<section class="mc-shot" data-mc-shot hidden aria-label="套用模板">
 <div class="mc-shot-stage"><canvas data-mc-canvas width="1080" height="1350"></canvas></div>
 <div class="mc-shot-strip" data-mc-shot-strip role="group" aria-label="换一个模板"></div>
 <div class="mc-shot-paper" data-mc-shot-paper role="group" aria-label="换一种纸边"></div>
 <footer class="mc-shot-foot">
  <button type="button" class="mc-shot-retake" data-mc-retake>重拍</button>
  <button type="button" class="mc-shot-tune" data-mc-edit aria-expanded="false">微调</button>
  <button type="button" class="mc-shot-save" data-mc-save>保存</button>
 </footer>
 <!-- 微调：从底下升上来一块面板，上面那张卡还看得见 —— 拖滑块的时候眼睛不离开成品。
     改完点「完成」就退回模板那一层，参数留着（换模板不丢，重拍才清）。 -->
 <section class="mc-edit" data-mc-edit-panel hidden aria-label="微调">
  <header class="mc-edit-top">
   <button type="button" class="mc-edit-ico" data-mc-rotate aria-label="旋转">${icoRotate}</button>
   <button type="button" class="mc-edit-ico" data-mc-flipx aria-label="水平翻转">${icoMirror}</button>
   <button type="button" class="mc-edit-undo" data-mc-edit-undo>撤销</button>
   <button type="button" class="mc-edit-done" data-mc-edit-done>完成</button>
  </header>
  <div class="mc-edit-row" data-mc-crop-row role="group" aria-label="比例"></div>
  <label class="mc-edit-slide"><span>亮度</span><input type="range" min="-50" max="50" step="1" value="0" data-mc-tone="bright"></label>
  <label class="mc-edit-slide"><span>对比度</span><input type="range" min="-50" max="50" step="1" value="0" data-mc-tone="contrast"></label>
  <label class="mc-edit-slide"><span>饱和度</span><input type="range" min="-50" max="50" step="1" value="0" data-mc-tone="saturate"></label>
  <div class="mc-edit-row mc-edit-filters" data-mc-filter-row role="group" aria-label="滤镜"></div>
 </section>
</section>`;
document.body.append(memoCamera);


/* 屏幕补光：一盏打在画面上的灯。三条选色路都落在同一个色值上 ——
   色盘自由取（角度是色相、往圆心推是变淡）、一排调色块点选、四枚场景一键配好。
   光只活在屏幕上，不进照片：它是「照明」的替代品，画进图里就成了照片自带的一圈白边。 */
/* 场景用色相/饱和度写，不用十六进制 —— 色盘上的位置要能反算回来，
   点完场景那个小圆点才知道自己该停在哪。 */
const LIGHT_PRESETS=[
 {key:'selfie',name:'自拍柔肤',h:12,s:46,power:70,mode:'wash'},
 {key:'food',name:'美食暖调',h:32,s:72,power:82,mode:'ring'},
 {key:'exhibit',name:'展品冷白',h:212,s:40,power:90,mode:'ring'},
 {key:'couple',name:'情侣氛围',h:336,s:44,power:56,mode:'bar'}
];
/* 调色块：前三枚是色温（烛光→暖黄→米白），中间白光，后面五枚是正经颜色。
   不再全压在淡档上 —— 那一排本身就该是色卡，淡到只剩白就没法挑了。 */
const LIGHT_SWATCHES=[
 {key:'candle',name:'烛光',h:26,s:78},
 {key:'warm',name:'暖黄',h:44,s:74},
 {key:'cream',name:'米黄',h:40,s:40},
 {key:'white',name:'白光',h:0,s:0},
 {key:'cool',name:'冷白',h:206,s:46},
 {key:'sky',name:'天青',h:200,s:76},
 {key:'blush',name:'樱粉',h:338,s:66},
 {key:'mist',name:'薄雾',h:268,s:52}
];
const clamp01=v=>Math.max(0,Math.min(1,Number(v)||0));
/* 一盏灯只有一个色值模型：HSV。旧的 HSL 那套换算随圆盘一起删了 —— 留着两套，迟早有一处拿错。 */
/* 灯的色值走 HSV，和 Photoshop 拾色器那套一样：色相 / 饱和 / 明暗。
   旧的「正色往白里兑」只能变浅，取不到暗色 —— 方块往下一拉就能取到深红、深蓝，
   这才是真的全色域。饱和 0 是白，明暗 0 是黑。 */
function hsvToHex(h,s,v=1){
 const hh=((Number(h)||0)%360+360)%360,S=clamp01(s),V=clamp01(v);
 const c=V*S,x=c*(1-Math.abs(hh/60%2-1)),m=V-c;
 const seg=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(hh/60)%6];
 const to=n=>Math.round(clamp01(n+m)*255).toString(16).padStart(2,'0');
 return `#${to(seg[0])}${to(seg[1])}${to(seg[2])}`;
}
const lightColorOf=(h,s,v=1)=>hsvToHex(h,s,v);
/* 明暗轴的下限抬到 0.3：屏幕补光太暗就等于关灯，拖到底一片漆黑只会让人以为坏了。
   30% 明度已经能取到深红、深蓝那种氛围色，也还看得出有光。 */
const LIGHT_V_FLOOR=0.3;
const lightHexOf=()=>lightColorOf(lightHue,lightSat,LIGHT_V_FLOOR+(1-LIGHT_V_FLOOR)*clamp01(lightVal));/* 默认是一盏暖白灯，不是纯白 —— 纯白打在白墙上什么也看不出，人点进来会以为没生效。
   暖色在中间调上能看出偏色，屏幕提亮才像「开了一盏灯」。
   `lightBorder` 是那圈发光的粗细（0–100），只有环形光用：光要更远，加边框，不加亮。
   默认落在 20：推子行程现在能到 72px，落低一点才看得出「还能往上拉」；
   一上来就顶在中间，后半段又变成死区了。 */
let lightHue=36,lightSat=0.46,lightVal=1,lightBorder=20,lightPower=78,lightOn=false,lightMode='ring',lightPreset='';
/* 粗细滑块动过没有：没动过时默认粗细按 21px 反算（每台机器一进来一样粗），
   动过之后就按他拖到的百分比存 —— 百分比是「占这块空地的多少」，不是绝对像素。 */
let bwTouched=false;
/* 框到屏幕边还剩多少空地（px），paintGlow 现量现用；值没变就不重写变量。
   横向和纵向分开记：横向左右各十来像素（框宽已经吃满屏），纵向上下各上百像素。
   一个数管两头的话，滑块后半段整段是死的 —— 拉到底灯带一像素都不动。 */
let ledRoom=-1,ledRoomY=-1,ledWidth=8;
/* 模板两件事要分开记：`memoTemplate` 是这一台设备上最后用的那一套（连着拍几张不用每次重选），
   `memoTplPicked` 表示这一轮拍摄里人自己换过 —— 换过就不再拿推荐覆盖他。 */
let memoTemplate='',memoVariant='',memoTplPicked=false;
/* 画幅跟着上一张走：连着拍同一趟，没必要每张都重选。 */
let memoRatio=DEFAULT_RATIO;
const hexRgb=hex=>{const n=parseInt(hex.slice(1),16);return [n>>16&255,n>>8&255,n&255];};
const rgbaOf=(hex,a)=>{const [r,g,b]=hexRgb(hex);return `rgba(${r},${g},${b},${a.toFixed(3)})`;};
/* 往白里混一点：灯管那圈要高光，纯色打出去只是一块有颜色的边。 */
const mixWhite=(hex,t)=>{
 const [r,g,b]=hexRgb(hex),k=clamp01(t);
 const m=v=>Math.round(v+(255-v)*k).toString(16).padStart(2,'0');
 return `#${m(r)}${m(g)}${m(b)}`;
};
/* 拾色器上两个光标：方块里那枚落在（饱和, 明暗）那一点上，色相条上那枚横杠对着当前色相。
   位置按控件的实际尺寸算，控件改宽改高不用再改常量。 */
function paintPicker(){
 const sv=memoCamera.querySelector('[data-mc-sv]');
 const hue=memoCamera.querySelector('[data-mc-hue]');
 const dot=memoCamera.querySelector('[data-mc-sv-dot]');
 const bar=memoCamera.querySelector('[data-mc-hue-dot]');
 const hex=lightHexOf();
 if(dot&&sv){
  const r=sv.getBoundingClientRect();
  dot.style.setProperty('--dx',`${(clamp01(lightSat)*(r.width||126)).toFixed(2)}px`);
  dot.style.setProperty('--dy',`${((1-clamp01(lightVal))*(r.height||126)).toFixed(2)}px`);
  dot.style.setProperty('--dot',hex);
 }
 if(bar)bar.style.setProperty('--hy',`${(clamp01(lightHue/360)*100).toFixed(2)}%`);
 /* 方块那一半的底色跟着色相走：横轴从白到这个色相的正色，竖轴从透明压到黑。 */
 sv?.style.setProperty('--h',String(Math.round(lightHue)));
 const svText=`饱和度 ${Math.round(lightSat*100)}，明暗 ${Math.round(lightVal*100)}`;
 sv?.setAttribute('aria-valuetext',svText);
 hue?.setAttribute('aria-valuetext',`色相 ${Math.round(lightHue)} 度`);
}
function paintGlow(){
 /* 亮度滑块走一条上凸的曲线：同一根推子，往上推的每一格都比原来更亮一档。
    默认 72 现在大约相当于原来的 88，拉满就是实打实的一圈亮灯 ——
    原来 70 以上肉眼几乎看不出差别，等于后半条推子是白给的。 */
 const raw=Math.max(0,Math.min(1,lightPower/100));
 const p=Math.pow(raw,0.62);
 const a=lightOn?p:0;
 const hex=lightHexOf();
 memoCamera.style.setProperty('--mc-p',a.toFixed(3));
 /* 这条灯带多粗，就是面板里那条滑块。它**只管灯**，不碰取景框的宽高 ——
    以前这条滑块一动，画面跟着缩一圈，划灯变成了缩放，那是这笔账算错了地方。
    横向、纵向各量各的空地：横向量到屏幕边（--led-room），纵向量到顶栏和快门
    （--led-room-y）。灯往外长到贴边，到边就停。
    量出来没变就别写回去 —— 拖着滑块时这里一秒跑几十次，白写一次就白让浏览器重排一次。 */
 const stage=memoCamera.querySelector('[data-mc-stage]');
 if(stage){
  const r=stage.getBoundingClientRect();
  const room=Math.max(0,Math.round(Math.min(r.left,innerWidth-r.right)));
  if(room!==ledRoom){ledRoom=room;memoCamera.style.setProperty('--led-room',`${room}px`);}
  const top=memoCamera.querySelector('.mc-top');
  const tools=memoCamera.querySelector('.mc-tools');
  if(top&&tools){
   /* 纵向上能长多厚，看两处谁更窄：
      往上不能顶到顶栏那两颗圆按钮；
      往下得给「8px 缝 + 28px 画幅排 + 8px 缝」留出来。剩下的才是灯的地盘。
      横向早就没余量了（屏幕宽减 20，左右各 10），能长的只有纵向这一头。
      量的是**没摊开补光台时**的框：摊开时框会整体上抬一段，那是位置不是尺寸，
      拿抬起来的位置去量，矮屏上这块空地被量成零，灯带整条消失（实测 667 上就是 0px）。
      没摊开时的位置＝屏高一半，再上移 --mc-shift，再让掉半张框高；--mc-shift 从 CSS 读，
      JS 不自己抄一份（max()/calc() 算式 getComputedStyle 算不出数，读出来只有一串字）。 */
   const cs=getComputedStyle(memoCamera);
   const shift=parseFloat(cs.getPropertyValue('--mc-shift'))||0;
   const tt=top.getBoundingClientRect().bottom;
   const ftop=innerHeight/2-shift-r.height/2;
   const fbot=ftop+r.height;
   const up=ftop-tt-8;
   const down=tools.getBoundingClientRect().top-fbot-44;
   const roomY=Math.max(0,Math.round(Math.min(up,down)));
   if(roomY!==ledRoomY){ledRoomY=roomY;memoCamera.style.setProperty('--led-room-y',`${roomY}px`);}
   /* 滑块 0→100 正好走完这块纵向空地：推到底就是「贴着顶栏和画幅排」的那条边。
      上一版行程写死 72，大屏上没到头就先顶住、小屏上过半是空的 —— 两头都不对。
      现在分子就是这个空地，一格都不白给，也没有「越过某点之后什么也不变」的后半段。
      下限仍是 8px：再细就成了一道描边，不是灯。 */
   /* 默认那一档按「像素」定，不按百分比：同一根推子，空地大的屏上 12% 是 21px、
      矮屏上 12% 只有 10px —— 一进来粗细就不一样。没动过滑块时把百分比反算成 21px，
      每台机器默认都是同一条灯；人一动过（bwTouched），这个位置就归他了。 */
   if(!bwTouched)lightBorder=Math.round(clamp01((21-8)/Math.max(1,roomY-8))*100);
   const ledW=8+clamp01(lightBorder/100)*Math.max(0,roomY-8);
   ledWidth=ledW;
   memoCamera.style.setProperty('--led-w',`${ledW.toFixed(1)}px`);
   /* 摊开补光台时框上抬多少，得看灯带占掉多少：抬完还得给灯留出上方那一截，
      否则矮屏上框顶顶到屏幕边，灯带整条溢出到屏幕外，看着像被裁掉了。
      想让位（402-半屏高，矮屏上才需要）和「让完灯还在屏内」两个取小的。
      这里按**空地**算，不按当前粗细算：按当前粗细算的话，拖着滑块时框会跟着上下挪
      （50% 抬 40、100% 抬 28），画面跟着手指跑，比让位本身更晃眼。 */
   const ledVY=roomY;
   const wantLift=Math.max(0,402-innerHeight/2);
   const maxLift=Math.max(0,ftop-tt-8-ledVY);
   const lift=Math.round(Math.min(wantLift,maxLift));
   memoCamera.style.setProperty('--tune-lift',`${lift}px`);
  }
 }
 /* 灯管本体就是灯本身：管身直接用灯色（只提亮一点点），不是「白管子 + 外面一圈彩色光」。
     兑白就变成了「米白画框上叠了一层光」—— 看着是两样东西摞在一起，而不是一根灯管在亮。
     亮度给足：管身是这一圈里最实的一块，暗下去就成了描边框。
     切到柔光或条形，这圈管子就是关着的 —— 不然画面上整片在发光、框外还亮着一圈灯，说不通。 */
 const la=lightMode==='ring'?a:0;
 memoCamera.style.setProperty('--led-core',la>0.02?rgbaOf(mixWhite(hex,0.30),0.9+0.1*la):'transparent');
 memoCamera.style.setProperty('--led-halo',rgbaOf(hex,Math.min(1,1.2*la)));
 memoCamera.style.setProperty('--led-halo-soft',rgbaOf(hex,0.72*la));
 /* 框内这一层只做「框沿反光」，所以只需要两档：贴边一道实一点的亮线，
     再往外 40px 淡下去。**不给画面铺底色** —— 中心一个像素都不改色。
     用户两轮都提到「漫射」：灯带只贴在边上，光不该把整个容器填满。
     但强度一分都不减 —— 削光不是解决办法，把光关在边上才是；
     fill3 给足，靠 CSS 那四层内阴影压出「贴边很亮、往里很快收掉」。 */
 memoCamera.style.setProperty('--led-fill3',rgbaOf(hex,0.85*a));
 memoCamera.style.setProperty('--led-fill4',rgbaOf(hex,1.00*a));
 /* 画面里那团亮心也走灯色，只兑一点白：兑多了就是「黄光叠在画面顶上」，
     跟灯不是一个色，看着脏。 */
 memoCamera.style.setProperty('--mc-c1',rgbaOf(mixWhite(hex,0.18),0.95*a));
 memoCamera.style.setProperty('--mc-c2',rgbaOf(hex,0.80*a));
 memoCamera.style.setProperty('--mc-c3',rgbaOf(hex,0.56*a));
 memoCamera.style.setProperty('--mc-hue',hex);
 /* 亮度条要看得见「现在多强、是什么色」—— 同一色相压深一档当已填充那段，
     和浅米色的空轨拉开；直接拿那个被兑白的灯色去填，几乎和空轨一个色。 */
 memoCamera.style.setProperty('--mc-deep',hsvToHex(lightHue,Math.max(lightSat,0.35),0.66));
 memoCamera.classList.toggle('is-lit',a>0.02);
 memoCamera.dataset.glow=lightMode;
 const dot=memoCamera.querySelector('[data-mc-dot]');
 if(dot)dot.style.setProperty('--dot',hex);
 const fill=memoCamera.querySelector('[data-mc-bright-fill]');
 if(fill)fill.style.width=`${Math.round(raw*100)}%`;
 const knob=memoCamera.querySelector('[data-mc-lum-knob]');
 if(knob)knob.style.left=`${Math.round(raw*100)}%`;
 /* 边框粗细那条：只在环形光下露出来 —— 另外两种光没有「边框」这回事。 */
 const bench=memoCamera.querySelector('[data-mc-bw-track]');
 if(bench){
  bench.hidden=lightMode!=='ring';
  const bwFill=memoCamera.querySelector('[data-mc-bw-fill]');
  const bwKnob=memoCamera.querySelector('[data-mc-bw-knob]');
  if(bwFill)bwFill.style.width=`${Math.round(lightBorder)}%`;
  if(bwKnob)bwKnob.style.left=`${Math.round(lightBorder)}%`;
  bench.setAttribute('aria-valuetext',`发光框 ${Math.round(ledWidth)} 像素`);
 }
 memoCamera.querySelector('[data-mc-light]')?.classList.toggle('is-on',lightOn);
 memoCamera.querySelector('[data-mc-power]')?.setAttribute('aria-checked',String(lightOn));
 memoCamera.querySelectorAll('[data-mc-mode]').forEach(btn=>{
  btn.classList.toggle('is-on',btn.dataset.mcMode===lightMode);
 });
 memoCamera.querySelectorAll('[data-mc-preset]').forEach(btn=>{
  btn.classList.toggle('is-on',btn.dataset.mcPreset===lightPreset);
 });
 memoCamera.querySelectorAll('[data-mc-swatch]').forEach(btn=>{
  btn.classList.toggle('is-on',btn.dataset.mcSwatch===lightPreset);
 });
 paintPicker();
}
function buildPresets(){
 const box=memoCamera.querySelector('[data-mc-presets]');
 if(box&&!box.children.length)
  box.innerHTML=LIGHT_PRESETS.map(p=>`<button type="button" class="mc-preset" data-mc-preset="${p.key}" style="--sw:${lightColorOf(p.h,p.s/100)}"><i></i>${p.name}</button>`).join('');
 const row=memoCamera.querySelector('[data-mc-swatches]');
 if(row&&!row.children.length)
  row.innerHTML=LIGHT_SWATCHES.map(p=>`<button type="button" class="mc-swatch" data-mc-swatch="${p.key}" style="--sw:${lightColorOf(p.h,p.s/100)}" aria-label="${p.name}"></button>`).join('');
}
/* 模板挑选条：先建一遍，切模板时只改选中态，不重排 DOM —— 重排会让横滑的位置跳回去。
   只剩一套的时候整排收起来：一排只有一枚按钮，按下去什么也不会变。 */
function buildTplStrip(){
 const track=memoCamera.querySelector('[data-mc-strip-track]');
 if(!track||track.children.length)return;
 track.innerHTML=MEMO_TEMPLATES.length<2?'':MEMO_TEMPLATES.map(t=>`<button type="button" class="mc-tpl" data-mc-tpl-pick="${t.key}" aria-label="${t.name}" aria-pressed="false"><span class="mc-tpl-shape" data-shape="${t.key}"><i></i></span></button>`).join('');
}
/* 纸边只有拍立得有第三种（白边 / 米黄 / 毛边），点一枚就换一种；不写字，只给纸色。 */
function paintPaperRow(){
 const row=memoCamera.querySelector('[data-mc-strip-paper]');
 if(!row)return;
 const list=memoTemplateOf(memoTemplate).variants;
 row.innerHTML=list.length<2?'':list.map(v=>`<button type="button" class="mc-paper" data-mc-variant="${v.key}" style="--paper:${v.paper}" aria-label="${v.name}" aria-pressed="${v.key===memoVariant}"></button>`).join('');
}
function paintTplChrome(){
 memoCamera.dataset.tpl=memoTemplate;
 const thumb=memoCamera.querySelector('[data-mc-tpl-thumb]');
 if(thumb)thumb.dataset.shape=memoTemplate||DEFAULT_TEMPLATE;
 memoCamera.querySelectorAll('[data-mc-tpl-pick]').forEach(btn=>{
  const on=btn.dataset.mcTplPick===memoTemplate;
  btn.classList.toggle('is-on',on);
  btn.setAttribute('aria-pressed',String(on));
 });
 memoCamera.querySelectorAll('[data-mc-variant]').forEach(btn=>{
  btn.setAttribute('aria-pressed',String(btn.dataset.mcVariant===memoVariant));
 });
}
/* 换模板时纸边要不要跟着换：这一套里没有同名的纸边才退回第一种。
   从拍立得（米黄）换到日签再换回来，米黄还留着 —— 不该因为换过一趟模板就忘了选的是哪张纸。 */
function keepVariant(template,current){
 const list=memoTemplateOf(template).variants;
 return (list.some(v=>v.key===current)?current:list[0].key);
}
/* 取景框上的模板预览：卡的比例、照片窗的位置、字和印章都从同一份骨架来（memo-card.js），
   所以屏上看到的和存出来的是同一张。照片窗是挖空的 —— 底下就是实时画面。 */
function paintCardPrev(data){
 const box=memoCamera.querySelector('[data-mc-cardprev]');
 const card=memoCamera.querySelector('[data-mc-card]');
 if(!box||!card)return;
 const layout=memoLayout(memoTemplate,memoRatio);
 const pct=(v,total)=>`${(v/total*100).toFixed(2)}%`;
 /* 卡的每一块都按骨架里的绝对坐标换算成百分比 —— 屏上的位置和图上的位置是同一条算式，
     在 CSS 里另写一套百分比迟早会和 canvas 那套拉开。 */
 /* 纸色要设在卡外面那一层：卡和框的比例差那么一点点，卡外那一条缝也得是纸，不能透出画面。 */
 box.style.setProperty('--card-paper',memoVariantOf(memoTemplate,memoVariant).paper);
 card.style.setProperty('--card-paper',memoVariantOf(memoTemplate,memoVariant).paper);
 card.style.setProperty('--ar',(layout.w/layout.h).toFixed(4));
 card.style.setProperty('--pw-l',pct(layout.photo.x,layout.w));
 card.style.setProperty('--pw-t',pct(layout.photo.y,layout.h));
 card.style.setProperty('--pw-w',pct(layout.photo.w,layout.w));
 card.style.setProperty('--pw-h',pct(layout.photo.h,layout.h));
 card.style.setProperty('--main-t',pct(layout.place.y-layout.place.size,layout.h));
 card.style.setProperty('--when-t',pct(layout.when.y-layout.when.size,layout.h));
 /* 字号也按卡的实际像素宽换算：卡在屏上只有两百多像素，图上的 46px 得当 10px 用。 */
 const cardW=card.getBoundingClientRect().width||220;
 card.style.setProperty('--main-fs',(layout.place.size/layout.w*cardW).toFixed(2)+'px');
 card.style.setProperty('--when-fs',(layout.when.size/layout.w*cardW).toFixed(2)+'px');
 card.style.setProperty('--seal-w',pct(layout.stamp.r*2,layout.w));
 card.style.setProperty('--seal-r',pct(layout.w-(layout.stamp.cx+layout.stamp.r),layout.w));
 card.style.setProperty('--seal-t',pct(layout.stamp.cy-layout.stamp.r,layout.h));
 /* 印章里的字和 canvas 里那枚同大：0.62 倍半径，再按卡的实际像素宽换算。 */
 card.style.setProperty('--seal-fs',(layout.stamp.r*0.62/layout.w*cardW).toFixed(2)+'px');
 const name=card.querySelector('[data-mc-card-place]'),when=card.querySelector('[data-mc-card-when]'),seal=card.querySelector('[data-mc-card-seal]');
 if(name)name.textContent=data?.place||'';
 if(when)when.textContent=data?.when||'';
 if(seal)seal.textContent=data?.city||'';
 box.hidden=false;
}
/* 取景框上的预览靠这一处刷新：换纸边、换画幅、摊开模板条都走它，字跟着一起换。 */
function refreshCardPrev(){
 if(!memoCamScope)return;
 const facts=memoShotFacts();
 paintCardPrev({place:facts.place,when:whenTextFor(facts),city:facts.city});
}
function setTplStrip(open){
 const strip=memoCamera.querySelector('[data-mc-strip]');
 const btn=memoCamera.querySelector('[data-mc-tpl]');
 if(!strip)return;
 buildTplStrip();paintPaperRow();
 strip.hidden=!open;
 btn?.setAttribute('aria-expanded',String(open));
 memoCamera.classList.toggle('is-picking',open);
 if(open)setLightPanel(false);
}
/* 场景和色块是常显的，不能等到摊开面板才建出来 —— 建出来才有那一排药丸和那八枚色块。 */
buildPresets();
/* 画幅那一排也是常显的：拍之前就得看得见自己在拍多大一块。 */
function buildRatios(){
 const row=memoCamera.querySelector('[data-mc-ratios]');
 if(!row||row.children.length)return;
 row.innerHTML=MEMO_RATIOS.map(r=>`<button type="button" class="mc-ratio" data-mc-ratio="${r.key}" aria-pressed="false">${r.name}</button>`).join('');
}
/* 取景框的长宽比由这一处统一写进 CSS 变量：框子变形、抓帧裁切、卡上的照片窗，
   三处读的是同一个数，不会出现「框里看着是 3:4，存出来是方的」。 */
function paintRatioChrome(){
 memoCamera.style.setProperty('--frame-ar',ratioOf(memoRatio).toFixed(4));
 memoCamera.querySelectorAll('[data-mc-ratio]').forEach(btn=>{
  btn.setAttribute('aria-pressed',String(btn.dataset.mcRatio===memoRatio));
 });
}
buildRatios();paintRatioChrome();
/* 换画幅那一下取景框是带过渡长起来的，过渡途中量出来的空地还是旧值 ——
   等它站定了再量一遍，9:16 的竖框才不会按方框的余量往外长。 */
memoCamera.querySelector('[data-mc-stage]')?.addEventListener('transitionend',event=>{
 if(event.propertyName==='width')paintGlow();
});
function setLightPanel(open){
 const panel=memoCamera.querySelector('[data-mc-panel]');
 const btn=memoCamera.querySelector('[data-mc-light]');
 if(!panel)return;
 memoCamera.classList.toggle('is-tuning',open);
 btn?.setAttribute('aria-expanded',String(open));
 /* 补光和模板是两件事，摊开一件就收起另一件 —— 两套控件叠在一起谁也读不清。 */
 if(open)setTplStrip(false);
 /* 摊开面板就是「我要补光」：不用再点一下才亮，不然像开了一半。 */
 if(open){
  if(lightPower>0)lightOn=true;
  buildPresets();paintGlow();
 }
}
let memoStream=null,memoCamScope=null,memoCamBusy=false,memoFacing='environment';
function stopMemoStream(){
 if(memoStream){memoStream.getTracks().forEach(track=>track.stop());memoStream=null;}
 const video=memoCamera.querySelector('video');if(video)video.srcObject=null;
}
function showMemoCamFail(text){
 memoCamera.classList.add('is-failed');
 const box=memoCamera.querySelector('[data-mc-fail]');box.hidden=false;
 const count=state.entries[memoCamScope?.dataset.entryPlace]?.media?.length||0;
 box.querySelector('[data-mc-msg]').textContent=text+(count?`，还有 ${Math.max(0,9-count)} 个空位`:'');
}
async function startMemoStream(){
 stopMemoStream();
 memoCamera.classList.remove('is-failed');
 memoCamera.querySelector('[data-mc-fail]').hidden=true;
 if(!navigator.mediaDevices?.getUserMedia){showMemoCamFail('这台设备不支持直接调摄像头');return false;}
 const video=memoCamera.querySelector('video');
 try{
  /* 默认后置：拍的是眼前这一站，不是自拍。桌面没有后置就退成唯一那枚镜头。 */
  memoStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:memoFacing},width:{ideal:1920},height:{ideal:1920}},audio:false});
  video.srcObject=memoStream;
  await video.play().catch(()=>{});
  const actual=memoStream.getVideoTracks()[0]?.getSettings?.().facingMode;
  memoCamera.classList.toggle('is-front',(actual||memoFacing)==='user');
  return true;
 }catch(error){
  const denied=error?.name==='NotAllowedError'||error?.name==='SecurityError';
  const none=error?.name==='NotFoundError'||error?.name==='OverconstrainedError';
  showMemoCamFail(denied?'没有拿到摄像头权限，允许之后再试':none?'这台设备上没有摄像头':'摄像头打不开');
  return false;
 }
}
async function flipMemoCamera(){
 const prev=memoFacing;
 memoFacing=prev==='environment'?'user':'environment';
 const ok=await startMemoStream();
 /* 换不过去（设备只有一个镜头）就把原来那枚接回来，别让人停在一片黑屏上。 */
 if(!ok){memoFacing=prev;await startMemoStream();}
}
async function openMemoCamera(journal,options){
 if(!journal?.dataset.entryPlace)return;
 memoCamScope=journal;
 memoCamera.classList.remove('is-busy','is-shot');
 memoCamera.querySelector('[data-mc-shot]').hidden=true;
 memoCamera.querySelector('[data-mc-cardprev]').hidden=true;
 if(!memoCamera.open)memoCamera.showModal();
 /* 一进来就是「灯开着」—— 上一趟选的光和颜色留着，连着拍几张不该每张都重挑。
    但调色台先收着：主界面要的是那圈光，不是一整套调节控件。 */
 lightOn=true;
 memoTplPicked=false;
 memoTemplate=options?.template&&MEMO_TEMPLATES.some(t=>t.key===options.template)?options.template:DEFAULT_TEMPLATE;
 memoVariant=keepVariant(memoTemplate,memoVariant);
 paintGlow();setLightPanel(false);setTplStrip(false);paintTplChrome();
 await startMemoStream();
}
/* 影视取景地的「拍一张」：落到这一站本来那条打卡留文上，只是模板先替她挑成胶片。
   没有新的打卡类型、没有第二份存储 —— 照片还是这一站的照片。 */
document.addEventListener('date-agent:film-photo',async event=>{
 const placeId=String(event.detail?.placeId||'');
 if(!placeId||!state.plan?.stops?.some(s=>s.place.id===placeId))return;
 if(entryBusy||contextSwitchBusy)return;
 await openStopRecord(placeId,'memo');
 const journal=stopDialog.querySelector('.stop-journal');
 if(journal)await openMemoCamera(journal,{template:'film'});
});
/* 图上要印的东西全在这里取，一个字段都不用用户填。
   公里只算这一站那天走过的 —— 整趟的公里数印在单张卡上不像话。 */
function memoShotFacts(){
 const placeId=memoCamScope?.dataset.entryPlace||'';
 const plan=state.plan||{};
 const stop=(plan.stops||[]).find(s=>s.place.id===placeId);
 const at=new Date();
 const date=`${at.getMonth()+1} 月 ${at.getDate()} 日`;
 const dayNo=stop?.date?dayOffset(plan.request?.date||stop.date,stop.date)+1:1;
 const tripLength=tripDays(plan.request||{});
 let km=0;
 try{
  const card=buildFactCard(plan,state.entries||{});
  km=card.daily.find(day=>day.date===(stop?.date||plan.request?.date))?.km||0;
 }catch{km=0;}
 return {
  city:cityName(stop?.place?.city||plan.request?.city||''),
  place:String(stop?.place?.name||'').replace(/^示例·/,''),
  date, dayNo, tripLength, km
 };
}
/* 卡上那一行小字：日期、第几天、那天走了多少公里。没有的就不占位。 */
function whenTextFor(facts){
 return [facts.date,facts.tripLength>1?`第 ${facts.dayNo} 天`:'',facts.km?`${facts.km} 公里`:''].filter(Boolean).join(' · ');
}
let shotImage=null,shotFacts=null,memoShotBusy=false;
/* 微调只属于这一张：重拍就清空，换模板不清 —— 亮度和比例不是模板的一部分。 */
let memoEdit={...EDIT_DEFAULT};
/* 面板打开那一刻的样子：点「撤销」就退回这里，改错的那些一并不算。 */
let editSnapshot={...EDIT_DEFAULT};
let shotRaf=0;
function loadShotImage(blob){
 return new Promise(resolve=>{
  const url=URL.createObjectURL(blob);
  const img=new Image();
  img.onload=()=>{URL.revokeObjectURL(url);resolve(img);};
  img.onerror=()=>{URL.revokeObjectURL(url);resolve(null);};
  img.src=url;
 });
}
/* 拍完先给原片：不替人套相框。底下那排是「不加框 / 各套相框」，
   点哪一套才印哪一套 —— 一按快门就跳进一张拍立得，等于替他做了决定。 */
async function openShot(blob){
 shotImage=await loadShotImage(blob);
 shotFacts=memoShotFacts();
 memoTemplate='';
 memoTplPicked=false;
 memoCamera.classList.add('is-shot');
 memoCamera.querySelector('[data-mc-shot]').hidden=false;
 setLightPanel(false);setTplStrip(false);
 /* 新的一张从原片开始：上一张调过的亮度和比例不该跟过来。 */
 memoEdit={...EDIT_DEFAULT};
 setEditPanel(false);
 paintShotStrip();
 await paintShot();
}
function paintShotStrip(){
 const box=memoCamera.querySelector('[data-mc-shot-strip]');
 if(!box)return;
 /* 这里不是「换模板」而是「要不要框」：原片在前，各套相框跟在后面。
     只有一套相框也照样列出来 —— 收掉这一排，人就没有「不加框」这个选项了。 */
 const frames=[{key:'',name:'不加框',shape:'none'},...MEMO_TEMPLATES.map(t=>({key:t.key,name:t.name,shape:t.key}))];
 box.innerHTML=frames.map(t=>`<button type="button" class="mc-tpl" data-mc-shot-tpl="${t.key}" aria-label="${t.name}" aria-pressed="${t.key===memoTemplate}"><span class="mc-tpl-shape" data-shape="${t.shape}"><i></i></span><em>${t.name}</em></button>`).join('');
 const paper=memoCamera.querySelector('[data-mc-shot-paper]');
 if(paper){
  /* 纸边只属于「套着框」的时候：没框就没有纸可挑。 */
  const list=memoTemplate?memoTemplateOf(memoTemplate).variants:[];
  paper.innerHTML=list.length<2?'':list.map(v=>`<button type="button" class="mc-paper" data-mc-shot-variant="${v.key}" style="--paper:${v.paper}" aria-label="${v.name}" aria-pressed="${v.key===memoVariant}"></button>`).join('');
 }
}
/* 成品画在 canvas 上，屏上按容器等比缩放 —— 存下来的就是屏上这张。 */
async function paintShot(){
 const canvas=memoCamera.querySelector('[data-mc-canvas]');
 if(!canvas||!shotFacts)return;
 const data={city:shotFacts.city,place:shotFacts.place,when:whenTextFor(shotFacts)};
 await paintMemoCard(canvas,{template:memoTemplate,variant:memoVariant,ratio:memoRatio,image:shotImage,data,edit:memoEdit});
 memoCamera.dataset.tpl=memoTemplate||'none';
 paintTplChrome();
}
/* 拖滑块时每一帧都要重画，但一帧里连着来好几个 input —— 合一帧，别排成队。 */
function repaintShot(){
 if(shotRaf)return;
 shotRaf=requestAnimationFrame(()=>{shotRaf=0;paintShot();});
}
/* 比例、滤镜两排名目都是固定的，建一次就够；切选中态只改 aria-pressed。 */
function buildEditRows(){
 const crop=memoCamera.querySelector('[data-mc-crop-row]');
 if(crop&&!crop.children.length)crop.innerHTML=MEMO_CROPS.map(c=>`<button type="button" class="mc-chip" data-mc-crop="${c.key}" aria-pressed="false">${c.name}</button>`).join('');
 const filter=memoCamera.querySelector('[data-mc-filter-row]');
 if(filter&&!filter.children.length)filter.innerHTML=MEMO_FILTERS.map(f=>`<button type="button" class="mc-chip" data-mc-filter="${f.key}" aria-pressed="false">${f.name}</button>`).join('');
}
function paintEditChrome(){
 memoCamera.querySelectorAll('[data-mc-crop]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mcCrop===memoEdit.crop)));
 memoCamera.querySelectorAll('[data-mc-filter]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mcFilter===memoEdit.filter)));
 memoCamera.querySelectorAll('[data-mc-tone]').forEach(input=>{input.value=String(memoEdit[input.dataset.mcTone]||0);});
 /* 转了几圈、翻没翻，面板收起来之后也得看得出来 —— 两枚键留个亮着的状态。 */
 const rot=memoCamera.querySelector('[data-mc-rotate]');
 if(rot){rot.classList.toggle('is-on',memoEdit.rotate!==0);rot.dataset.rotate=String(memoEdit.rotate);}
 memoCamera.querySelector('[data-mc-flipx]')?.classList.toggle('is-on',!!memoEdit.flip);
}
function setEditPanel(open){
 const panel=memoCamera.querySelector('[data-mc-edit-panel]');
 const shot=memoCamera.querySelector('[data-mc-shot]');
 if(!panel)return;
 /* 摊开的时候先拍一张「进来时什么样」—— 面板里改坏了，撤销就是退回这一刻。
     只在打开那一下记，改的过程中不更新，否则撤销只能退一步。 */
 if(open){editSnapshot={...memoEdit};buildEditRows();paintEditChrome();}
 panel.hidden=!open;
 shot?.classList.toggle('is-editing',open);
 memoCamera.querySelector('[data-mc-edit]')?.setAttribute('aria-expanded',String(open));
}
async function takeMemoShot(){
 const video=memoCamera.querySelector('video');
 if(memoCamBusy||memoShotBusy||!video.videoWidth)return;
 memoCamBusy=true;memoCamera.classList.add('is-busy');
 /* 只抓框里那一块：画幅不是原始比例时，框外的画面不该跟着进照片。
     先在原帧上取居中的一段，再等比缩到长边 2000 —— 4K 帧原样存会顶到 8 MB 上限，
     而这枚图最后也是铺在手机屏上。 */
 const vw=video.videoWidth,vh=video.videoHeight,r=ratioOf(memoRatio);
 let sw=vw,sh=vh,sx=0,sy=0;
 if(vw/vh>r){sw=vh*r;sx=(vw-sw)/2;}
 else if(vw/vh<r){sh=vw/r;sy=(vh-sh)/2;}
 const scale=Math.min(1,2000/Math.max(sw,sh));
 const canvas=document.createElement('canvas');
 canvas.width=Math.round(sw*scale);
 canvas.height=Math.round(sh*scale);
 const ctx=canvas.getContext('2d');
 /* 前摄的取景是镜面的，存下来也照样翻一道 —— 所见即所得，人脸不会变成「另一侧」。
    切到后摄自然就不翻。 */
 if(memoCamera.classList.contains('is-front')){
  ctx.translate(canvas.width,0);ctx.scale(-1,1);
 }
 ctx.drawImage(video,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
 memoCamBusy=false;memoCamera.classList.remove('is-busy');
 if(!blob)return;
 await openShot(blob);
}
/* 保存：把成品再压成 JPEG 传回这一站。相机不用一直亮着 —— 存完就关。 */
async function saveMemoShot(){
 if(memoShotBusy||!shotFacts)return;
 const canvas=memoCamera.querySelector('[data-mc-canvas]');
 if(!canvas)return;
 memoShotBusy=true;memoCamera.classList.add('is-busy');
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.92));
 memoShotBusy=false;memoCamera.classList.remove('is-busy');
 if(!blob)return;
 const scope=memoCamScope;
 const file=new File([blob],memoCardName(shotFacts),{type:'image/jpeg'});
 shotImage=null;shotFacts=null;
 memoCamera.close();
 await uploadMemoFiles([file],scope,null);
}
function closeMemoShot(){
 setEditPanel(false);
 memoCamera.classList.remove('is-shot');
 memoCamera.querySelector('[data-mc-shot]').hidden=true;
 /* 退回取景：「不加框」只是确认页里的一个选项，不该跟到下一张的取景预览上。 */
 memoTemplate=DEFAULT_TEMPLATE;
 memoVariant=keepVariant(memoTemplate,memoVariant);
 paintTplChrome();
 shotImage=null;shotFacts=null;
}
memoCamera.addEventListener('close',()=>{
 stopMemoStream();setLightPanel(false);setTplStrip(false);closeMemoShot();
 memoCamScope=null;
});
memoCamera.addEventListener('click',event=>{
 if(event.target.closest('[data-mc-shutter]')){takeMemoShot();return;}
 if(event.target.closest('[data-mc-retry]')){startMemoStream();return;}
 if(event.target.closest('[data-mc-flip]')){flipMemoCamera();return;}
 if(event.target.closest('[data-mc-save]')){saveMemoShot();return;}
 if(event.target.closest('[data-mc-retake]')){closeMemoShot();return;}
 if(event.target.closest('[data-mc-edit]')){setEditPanel(true);return;}
 if(event.target.closest('[data-mc-edit-done]')){setEditPanel(false);return;}
 /* 撤销：退回打开面板那一刻，然后收起来 —— 点错了的人要的是「当我没改过」，
     而不是一层层往回退还得自己再点一次完成。 */
 if(event.target.closest('[data-mc-edit-undo]')){
  memoEdit={...editSnapshot};paintEditChrome();setEditPanel(false);repaintShot();
  return;
 }
 const ratioBtn=event.target.closest('[data-mc-ratio]');
 if(ratioBtn){
  memoRatio=ratioBtn.dataset.mcRatio;paintRatioChrome();
  if(!memoCamera.querySelector('[data-mc-cardprev]').hidden)refreshCardPrev();
  return;
 }
 const cropBtn=event.target.closest('[data-mc-crop]');
 if(cropBtn){
  memoEdit.crop=cropBtn.dataset.mcCrop;paintEditChrome();repaintShot();
  return;
 }
 const filterBtn=event.target.closest('[data-mc-filter]');
 if(filterBtn){
  memoEdit.filter=filterBtn.dataset.mcFilter;paintEditChrome();repaintShot();
  return;
 }
 if(event.target.closest('[data-mc-rotate]')){
  memoEdit.rotate=(memoEdit.rotate+90)%360;paintEditChrome();repaintShot();
  return;
 }
 if(event.target.closest('[data-mc-flipx]')){
  memoEdit.flip=!memoEdit.flip;paintEditChrome();repaintShot();
  return;
 }
 const shotTpl=event.target.closest('[data-mc-shot-tpl]');
 if(shotTpl){
  memoTemplate=shotTpl.dataset.mcShotTpl;memoTplPicked=true;
  memoVariant=keepVariant(memoTemplate,memoVariant);
  paintShotStrip();paintShot();
  return;
 }
 if(event.target.closest('[data-mc-tpl]')){
  /* 右下角那枚：摊开模板条，取景框上立刻换成那一套的样子。 */
  const open=memoCamera.querySelector('[data-mc-strip]').hidden;
  setTplStrip(open);
  if(open)refreshCardPrev();
  else memoCamera.querySelector('[data-mc-cardprev]').hidden=true;
  return;
 }
 const pickTpl=event.target.closest('[data-mc-tpl-pick]');
 if(pickTpl){
  memoTemplate=pickTpl.dataset.mcTplPick;memoTplPicked=true;
  memoVariant=keepVariant(memoTemplate,memoVariant);
  paintPaperRow();paintTplChrome();refreshCardPrev();
  return;
 }
 const shotPaper=event.target.closest('[data-mc-shot-variant]');
 if(shotPaper){
  memoVariant=shotPaper.dataset.mcShotVariant;
  paintShotStrip();paintShot();
  return;
 }
 const paper=event.target.closest('[data-mc-variant]');
 if(paper){
  memoVariant=paper.dataset.mcVariant;paintTplChrome();refreshCardPrev();
  return;
 }
 if(event.target.closest('[data-mc-album]')){
  /* 打不开摄像头时给一条退路：改用相册，别让人卡在这一层。 */
  const scope=memoCamScope;memoCamera.close();
  scope?.querySelector('[data-entry-files]')?.click();
  return;
 }
 if(event.target.closest('[data-mc-power]')){
  /* 调色台顶上那枚开关：补光的电源，就一件事 —— 开 / 关。灯关掉时台子一起收，
     免得留着一整块什么也不影响的控件在屏上。 */
  lightOn=!lightOn;paintGlow();
  if(!lightOn)setLightPanel(false);
  return;
 }
 if(event.target.closest('[data-mc-light]')){
  /* 左下角那枚太阳是同一个开关的另一处入口，顺序是「先亮起来、再把调色台摊开」：
     灭 → 亮+摊开；亮着但台子收着 → 摊开；台子正摊开 → 关灯收台。 */
  if(!lightOn){lightOn=true;paintGlow();setLightPanel(true);}
  else if(!memoCamera.classList.contains('is-tuning')){setLightPanel(true);}
  else{lightOn=false;paintGlow();setLightPanel(false);}
  return;
 }
const preset=event.target.closest('[data-mc-preset]');
if(preset){
 const p=LIGHT_PRESETS.find(x=>x.key===preset.dataset.mcPreset);
 if(p){lightHue=p.h;lightSat=p.s/100;lightVal=1;lightPower=p.power;lightMode=p.mode;lightPreset=p.key;lightOn=true;paintGlow();}
 return;
}
const swatch=event.target.closest('[data-mc-swatch]');
if(swatch){
 const p=LIGHT_SWATCHES.find(x=>x.key===swatch.dataset.mcSwatch);
 if(p){lightHue=p.h;lightSat=p.s/100;lightVal=1;lightPreset=p.key;lightOn=true;paintGlow();}
 return;
}
const mode=event.target.closest('[data-mc-mode]');
if(mode){
 lightMode=mode.dataset.mcMode;lightOn=true;paintGlow();
 return;
}
 /* 面板摊开时点画面：先把面板收起来，别这一下顺手把相机也关了。
    但刚从环上取完色、或刚拖完亮度，松手也会跟一个 click —— 那一脚不算「点画面」。 */
 if(memoCamera.classList.contains('is-tuning')){
  if(Date.now()-pickedAt>320)setLightPanel(false);
  return;
 }
 if(memoCamera.classList.contains('is-picking')){
  setTplStrip(false);
  memoCamera.querySelector('[data-mc-cardprev]').hidden=true;
  return;
 }
 if(event.target.closest('[data-mc-close]')||event.target===memoCamera)memoCamera.close();
});
/* 三根滑块不按一次画一次：input 一秒能来几十个，交给 repaintShot 合一帧。 */
memoCamera.addEventListener('input',event=>{
 const tone=event.target.closest?.('[data-mc-tone]');
 if(!tone)return;
 memoEdit[tone.dataset.mcTone]=Number(tone.value)||0;
 repaintShot();
});
/* 拾色器和两条滑块都要能按住拖着选，不是点一下才换一次。
   拾色器照 Photoshop 那张：方块横着是饱和、竖着是明暗（往下越暗），右边那条是色相。 */
let svDrag=false,hueDrag=false,brightDrag=false,bwDrag=false,pickedAt=0;
function pickSV(event){
 const sv=memoCamera.querySelector('[data-mc-sv]');
 if(!sv)return false;
 const rect=sv.getBoundingClientRect();
 if(!rect.width||!rect.height)return false;
 lightSat=clamp01((event.clientX-rect.left)/rect.width);
 lightVal=1-clamp01((event.clientY-rect.top)/rect.height);
 lightPreset='';lightOn=true;pickedAt=Date.now();
 paintGlow();
 return true;
}
function pickHue(event){
 const bar=memoCamera.querySelector('[data-mc-hue]');
 if(!bar)return;
 const rect=bar.getBoundingClientRect();
 if(!rect.height)return;
 lightHue=clamp01((event.clientY-rect.top)/rect.height)*359.9;
 lightPreset='';lightOn=true;pickedAt=Date.now();
 paintGlow();
}
function pickBrightness(event){
 const track=memoCamera.querySelector('[data-mc-lum-track]');
 if(!track)return;
 const rect=track.getBoundingClientRect();
 const t=clamp01((event.clientX-rect.left)/rect.width);
 lightPower=Math.round(t*100);
 if(lightPower>0)lightOn=true;
 lightPreset='';pickedAt=Date.now();
 paintGlow();
}
/* 边框粗细：拖到最右就是「框外还剩多少空地」，也就是灯带能长到的边；
   拖到最左是 8px，一道描边的粗细。这条只改灯，画面一像素都不动。 */
function pickBorder(event){
 const track=memoCamera.querySelector('[data-mc-bw-track]');
 if(!track)return;
 const rect=track.getBoundingClientRect();
 bwTouched=true;
 lightBorder=Math.round(clamp01((event.clientX-rect.left)/rect.width)*100);
 if(lightPower>0)lightOn=true;
 lightPreset='';pickedAt=Date.now();
 paintGlow();
}
memoCamera.addEventListener('pointerdown',event=>{
 if(event.button>0)return;
 if(event.target.closest('[data-mc-lum-track]')){brightDrag=true;pickBrightness(event);return;}
 if(event.target.closest('[data-mc-bw-track]')){bwDrag=true;pickBorder(event);return;}
 if(event.target.closest('[data-mc-sv]')){svDrag=true;pickSV(event);return;}
 if(event.target.closest('[data-mc-hue]')){hueDrag=true;pickHue(event);return;}
});
memoCamera.addEventListener('pointermove',event=>{
 if(svDrag)pickSV(event);
 else if(hueDrag)pickHue(event);
 else if(brightDrag)pickBrightness(event);
 else if(bwDrag)pickBorder(event);
});
const endDrag=()=>{svDrag=false;hueDrag=false;brightDrag=false;bwDrag=false;};
memoCamera.addEventListener('pointerup',endDrag);
memoCamera.addEventListener('pointercancel',endDrag);

/* 九宫格里按住一张，挪到另一张身上，松手就换位置。
   顺序写回这一站：旅途卡面优先取排序最前且可读取的照片，横竖均可。
   只挪 DOM 节点、不整块重绘 —— 重绘会把还没保存的文字冲掉。 */
let memoDrag=null,memoPressTimer=0,memoClickLift=false,memoClickTimer=0;
const memoGridOf=node=>node?.closest?.('.memo-grid')||null;
stopDialog.addEventListener('pointerdown',event=>{
 if(entryBusy||event.button>0||!event.isPrimary)return;
 const cell=event.target.closest?.('.memo-cell[data-media]');
 if(!cell||event.target.closest('[data-delete-media]'))return;
 const grid=memoGridOf(cell);
 if(!grid||grid.querySelectorAll('[data-media]').length<2)return;
 /* 手指没有「悬停」可以告诉人这块能拖，所以先按住 260 毫秒才算要拖；
    在那之前的滑动照旧滚弹层。鼠标按住就是拖，不必等。 */
 const hold=event.pointerType!=='mouse';
 clearTimeout(memoPressTimer);
 memoDrag={cell,grid,id:cell.dataset.media,pointer:event.pointerId,x:event.clientX,y:event.clientY,moved:false,armed:!hold,target:null};
 if(hold)memoPressTimer=setTimeout(()=>{if(memoDrag){memoDrag.armed=true;memoDrag.cell.classList.add('is-pressed');}},260);
});
/* 起手在格子上，跟手和松手挂在窗口上：指针一旦划出这个格子（更别说划出弹层），
   事件就不会再回到格子里。抓 pointer capture 也能收，但那会让后面的指针事件
   全部改派给这一个格子，反而漏掉移动。 */
window.addEventListener('pointermove',event=>{
 if(!memoDrag||memoDrag.pointer!==event.pointerId)return;
 const dist=Math.hypot(event.clientX-memoDrag.x,event.clientY-memoDrag.y);
 if(!memoDrag.armed){
  /* 没按住就划开了：这是想滚页面，不是想拖 */
  if(dist>8){memoDrag=null;clearTimeout(memoPressTimer);}
  return;
 }
 if(!memoDrag.moved){
  if(dist<7)return;
  memoDrag.moved=true;memoDrag.cell.classList.add('is-dragging');
 }
 /* 认手指底下的格子，不认最近的：格子是方的，按中心点算会在缝里来回跳。
    拖到「拍照」那一格，就当放到最后。 */
 const under=document.elementFromPoint(event.clientX,event.clientY),overCell=under?.closest?.('.memo-cell[data-media]');
 let hit=overCell&&memoGridOf(overCell)===memoDrag.grid?overCell:null;
 if(!hit&&under?.closest?.('.memo-add')&&memoGridOf(under.closest('.memo-add'))===memoDrag.grid)hit=[...memoDrag.grid.querySelectorAll('[data-media]')].at(-1)||null;
 memoDrag.grid.querySelectorAll('.is-drop-target').forEach(node=>node.classList.remove('is-drop-target'));
 if(hit&&hit!==memoDrag.cell){hit.classList.add('is-drop-target');memoDrag.target=hit.dataset.media;}
 else memoDrag.target=null;
});
async function dropMemoCell(event,cancelled){
 if(!memoDrag||(event&&memoDrag.pointer!==event.pointerId))return;
 const {grid,id,target,moved}=memoDrag;
 memoDrag=null;clearTimeout(memoPressTimer);
 grid.querySelectorAll('.is-dragging,.is-drop-target,.is-pressed').forEach(node=>node.classList.remove('is-dragging','is-drop-target','is-pressed'));
 if(!moved)return;
 /* 拖完浏览器还会补一个 click，不拦住就会把原图当新标签页打开 */
 memoClickLift=true;clearTimeout(memoClickTimer);memoClickTimer=setTimeout(()=>{memoClickLift=false;},400);
 if(cancelled||!target||target===id)return;
 const ids=[...grid.querySelectorAll('[data-media]')].map(node=>node.dataset.media);
 const from=ids.indexOf(id),to=ids.indexOf(target);
 if(from<0||to<0)return;
 ids.splice(from,1);ids.splice(to,0,id);
 ids.forEach(key=>{const node=grid.querySelector('[data-media="'+key+'"]');if(node)grid.append(node);});
 /* 两枚入口格（拍摄 / 上传图片）永远排在照片后面：只 append 第一枚的话，
    第二枚会插到刚挪过去的那张照片前面去。 */
 grid.querySelectorAll('.memo-sources').forEach(node=>grid.append(node));
 const journal=grid.closest('.stop-journal'),status=journal?.querySelector('.journal-status');
 if(status)status.textContent='正在保存顺序…';
 try{
  const data=await api('/api/plans/'+state.plan.id+'/entries/'+encodeURIComponent(journal.dataset.entryPlace)+'/media-order',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({ids})});
  state.entries=data.entries;
  if(status)status.textContent='顺序已保存';
 }catch(error){refreshEntryView(error.message);}
}
window.addEventListener('pointerup',event=>dropMemoCell(event,false));
window.addEventListener('pointercancel',event=>dropMemoCell(event,true));
/* 按住之后页面就不跟着手滚了；没按住的那一下仍旧交给浏览器滚。 */
stopDialog.addEventListener('touchmove',event=>{if(memoDrag?.armed)event.preventDefault();},{passive:false});
stopDialog.addEventListener('click',event=>{if(!memoClickLift)return;memoClickLift=false;clearTimeout(memoClickTimer);event.preventDefault();event.stopPropagation();},true);
function listenPlan(type,handler){
 document.addEventListener(type,event=>{if(event.target.closest('#plan-result,#stop-detail-dialog,#wb-run-controls'))handler(event);});
}
/* 显式开跑。默认走 A 面：开跑后跳到路线页并定位当前站；
   inPlace=true 是给 B 面（旅途中）用的：只更新状态、让工作台重绘，人留在原地。
   现在界面上没有入口了 —— 开场由「逛完了」自带，这里只留给调用方（工作台的 onStart）。 */
async function startTrip(opts={}){
 if(entryBusy||!await saveVisibleEntry())return {ok:false,error:'正在保存，请稍候'};
 try{
  const data=await api('/api/plans/'+state.plan.id+'/start',{method:'POST'});
  state.run=data.run;state.plan={id:state.plan.id,...data.plan};
  document.body.classList.add('has-run');syncRunEditing();
  if(opts.inPlace){render(state.plan,false);return {ok:true,data};}
  renderRun(data.run,data.plan);await focusCurrentRun();return {ok:true,data};
 }catch(error){workbench.notify(error.message,true);return {ok:false,error:error.message};}
}
let entryBusy=false;
/* 随记与花费写的是同一条记录，但每个弹层只渲染其中一块。
   没渲染的字段沿用当前值——否则从「花费」保存会用空字符串把随记抹掉。 */
async function saveEntryText(journal){
  if(!journal||!state.plan?.id)return;
  const placeId=journal.dataset.entryPlace,current=state.entries[placeId]||{};
  const noteEl=journal.querySelector('[data-entry-note]'),costEl=journal.querySelector('[data-entry-cost]'),ratingEl=journal.querySelector('[data-entry-rating]');
  const note=noteEl?noteEl.value:(current.note||'');
  const rawCost=costEl?costEl.value:(current.actualCost==null?'':String(current.actualCost));
  const actualCost=rawCost===''?null:Number(rawCost);
  const refundEl=journal.querySelector('[data-entry-refund]');
  const refund=refundEl?(refundEl.value===''?null:Number(refundEl.value)):(current.refund??null);
  if(costEl?.validity?.badInput)throw new Error('请填写有效金额');
  if(refundEl?.validity?.badInput||refund!=null&&(!Number.isFinite(refund)||refund<0||actualCost==null||refund>actualCost||Math.abs(refund-Math.round(refund*100)/100)>1e-9))throw new Error('退款不能超过已付金额，最多两位小数');
  const rawRating=ratingEl?ratingEl.value:(current.rating==null?'':String(current.rating)),rating=rawRating===''?null:Number(rawRating);
  if(actualCost!==null&&(!Number.isFinite(actualCost)||actualCost<0||actualCost>1_000_000||Math.abs(actualCost-Math.round(actualCost*100)/100)>1e-9))throw new Error('实际费用需为非负金额，最多两位小数');
  if(note===(current.note||'')&&actualCost===(current.actualCost??null)&&refund===(current.refund??null)&&rating===(current.rating??null))return;
  const status=journal.querySelector('.journal-status');status.textContent='正在保存…';
  const data=await api('/api/plans/'+state.plan.id+'/entries/'+encodeURIComponent(placeId),{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({note,actualCost,refund,rating})});
  state.entries=data.entries;status.textContent='记录已保存';
}
async function saveVisibleEntry(){
  const journal=stopDialog.open?stopDialog.querySelector('#place-detail .stop-journal'):null;
  try{await saveEntryText(journal);return true;}
  catch(error){if(journal){if(journal.tagName==='DETAILS')journal.open=true;journal.querySelector('.journal-status').textContent=error.message;}return false;}
}
function savedMessage(scope){return scope==='cost'?'花费已记下':scope==='memo'?'已记下':'打卡已保存';}
function refreshEntryView(message){
  if(stopDialog.open){
    const panel=stopDialog.querySelector('#place-detail'),scope=panel.dataset.scope||'all';
    paintStopRecord(panel.dataset.placeId,scope);
    const status=stopDialog.querySelector('.journal-status');if(status)status.textContent=message;
    return;
  }
  const panel=$('place-detail');
  if(panel&&state.view==='route')paintOrbitContext(panel,orbitContextTarget());
  else render(state.plan,false);
  if(state.run?.status==='ended')renderRun(state.run,state.plan);
  showView(state.view,{scroll:false});
  const status=$('place-detail')?.querySelector('.journal-status');if(status)status.textContent=message;
}
async function uploadEntryFiles(input){
  await uploadMemoFiles([...input.files],input.closest('.stop-journal'),input);
}
/* 传文件这件事只有一个入口：相册选的、摄像头拍的都是 File，都走这里。
   input 只在「相册选的」那条路上有（要清 value、要禁用），拍完直接传时传 null。 */
async function uploadMemoFiles(files,journal,input){
  if(entryBusy||!state.plan?.id)return;
  const placeId=journal?.dataset.entryPlace;
  if(!files.length||!placeId)return;
  const status=journal.querySelector('.journal-status');
  const slots=Math.max(0,9-(state.entries[placeId]?.media?.length||0));
  if(files.length>slots){status.textContent=`还能添加 ${slots} 个文件，请重新选择，已保存的内容不变`;if(input)input.value='';return;}
  entryBusy=true;if(input)input.disabled=true;
  let saved=0,errorMessage='',upright=0;
  try{
    await saveEntryText(journal);
    for(const file of files){
      const image=file.type.startsWith('image/'),limit=image?8_000_000:50_000_000;
      if(!['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'].includes(file.type))throw new Error('仅支持 JPG、PNG、WebP、MP4、WebM 和 MOV');
      if(file.size>limit)throw new Error(image?'照片不能超过 8 MB':'视频不能超过 50 MB');
      status.textContent=`正在保存 ${saved+1} / ${files.length}…`;
      const data=await api('/api/plans/'+state.plan.id+'/entries/'+encodeURIComponent(placeId)+'/media',{method:'POST',headers:{'content-type':file.type,'x-file-name':encodeURIComponent(file.name)},body:file});
      state.entries=data.entries;saved++;
      if(image&&await isUpright(file))upright++;
    }
  }catch(error){errorMessage=error.message;}
  finally{entryBusy=false;if(input){input.disabled=false;input.value='';}
    /* 旅途中这一站上方那张是横条，竖图铺上去只剩中间一条，所以竖图只用在这里的记录里。
       不说明的话，传完看不到变化，或者看到一条碎片，都会以为坏了。 */
    const shape=upright?' · 竖图保留在随记中':'';
    refreshEntryView(errorMessage?`${errorMessage}，还能添加 ${slots-saved} 个文件`:`${saved} 个文件已保存${shape}`);}
}
/* 竖图判定给上面的提示用：只要宽高比，不解码整张。 */
async function isUpright(file){
  if(!window.createImageBitmap)return false;
  try{const bitmap=await createImageBitmap(file);const tall=bitmap.height>bitmap.width*1.02;bitmap.close();return tall;}catch{return false;}
}

let directTimeBusy=false;
async function saveDirectTime(payload,row,changedInput){
  if(directTimeBusy)return;
  directTimeBusy=true;
  const controls=[...$('plan-result').querySelectorAll('[data-auto-schedule], [data-stop-duration], [data-stop-day], [data-direct-time], [data-direct-end], [data-direct-clear-time], [data-leg-transport], [data-leg-minutes], [data-leg-save]')].map(control=>[control,control.disabled]);
  controls.forEach(([control])=>control.disabled=true);
  const message=row?.querySelector('.route-direct-message');
  if(message)message.textContent='正在更新…';
  const saved=await applyEdit(payload);
  if(!saved){
    if(changedInput)changedInput.value=changedInput.tagName==='SELECT'?changedInput.querySelector('option[selected]')?.value||'':changedInput.defaultValue;
    if(message)message.textContent=$('edit-message').textContent;
  }
  controls.forEach(([control,disabled])=>control.disabled=disabled);
  directTimeBusy=false;
}
listenPlan('change',event=>{
  if(event.target.matches('[data-stop-day]'))saveDirectTime({type:'setDay',index:Number(event.target.dataset.stopDay),value:event.target.value},event.target.closest('.route-item'),event.target);
  if(event.target.matches('[data-stop-duration]'))saveDirectTime({type:'duration',index:Number(event.target.dataset.stopDuration),value:event.target.value},event.target.closest('.route-item'),event.target);
  if(event.target.matches('[data-entry-files]'))uploadEntryFiles(event.target);
  if(event.target.matches('[data-direct-time]'))saveDirectTime({type:'setTime',index:Number(event.target.dataset.directTime),value:event.target.value},event.target.closest('.route-item'),event.target);
  if(event.target.matches('[data-direct-end]'))saveDirectTime({type:'setEnd',index:Number(event.target.dataset.directEnd),value:event.target.value},event.target.closest('.route-item'),event.target);
  if(event.target.matches('[data-leg-transport]'))saveDirectTime({type:'setTransport',index:Number(event.target.dataset.legTransport),value:event.target.value},event.target.closest('.route-leg-row'),event.target);
});
// 打卡留文 / 花费都在弹层里，弹层不在 #plan-result 内 —— 用 listenPlan 才能同时覆盖站内卡与弹层
listenPlan('input',event=>{
  const journal=event.target.closest('.stop-journal');if(!journal)return;
  const status=journal.querySelector('.journal-status');if(!status)return;
  if(event.target.matches('.memo-text'))growMemo(event.target);
  if(event.target.matches('[data-entry-note]'))status.textContent='文字尚未保存';
  if(event.target.matches('[data-entry-cost]'))status.textContent='金额尚未保存';
});

async function applyEdit(payload){
  const current=state.plan;if(!current?.id)return;
  const message=$('edit-message');message.textContent='正在重排…';
  try{
    const next=await api('/api/plans/'+current.id+'/edit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...payload,version:current.version||1})});
    if(['add','replace'].includes(payload.type))state.selectedPlaceId=next.stops[payload.index]?.place.id||null;
    if(['add','replace'].includes(payload.type)&&state.placeReturnView==='edit')state.routeEditingPlaceId=next.stops[payload.index]?.place.id||null;
    state.placeAction=null;
    render(next,false);$('edit-message').textContent=next.status==='infeasible'?'已更新；请查看上方冲突并继续调整':'路线已更新';
    if(payload.type==='remove')showView('edit');
    else if(['add','replace'].includes(payload.type))showView(state.placeReturnView);
    return true;
  }catch(error){message.textContent=error.message;return false;}
}
/* 旅途中点时间卡改「到店 / 离开」。arrive 改的是到店偏移（正数晚到、负数早到），
   leave 改的是这一站待多久（正数多待、负数早走）。
   出行中走现场操作 adjust（任意站都能改，游标不动），还没出发就走计划编辑。 */
export async function adjustStop(index,field,minutes){
  const current=state.plan;if(!current?.id)throw new Error('请先打开一条行程');
  const stop=current.stops[index];if(!stop)throw new Error('这一站已经不在行程里了');
  if(!Number.isInteger(minutes)||minutes===0)throw new Error('请填写调整分钟数');
  if(!['arrive','leave'].includes(field))throw new Error('请选择要调整的是到店还是离开');
  let value;
  if(field==='leave'){
    const base=Number(stop.duration)||60;value=base+minutes;
    if(value<30)throw new Error(`这一站最少要留 30 分钟，最多只能提前 ${base-30} 分钟`);
    if(value>180)throw new Error(`这一站最长留 180 分钟，最多还能多待 ${180-base} 分钟`);
  }else{
    value=Math.round(Number(stop.place?.delay)||0)+minutes;
    if(value<-240||value>240)throw new Error('到店时间最多前后偏移 240 分钟');
  }
  if(state.run&&state.run.status!=='ended')return performRunAction('adjust',{index,field,minutes});
  // 出行结束后时间已经定格（后端也不许再改计划），这里说清楚，别让它假装调过。
  if(state.run)throw new Error('这次出行已结束 · 时间已定格，只能补记内容');
  const ok=await applyEdit(field==='leave'?{type:'duration',index,value}:{type:'delay',index,value});
  if(!ok)throw new Error($('edit-message')?.textContent||'调整失败，请刷新后再试');
  return {plan:state.plan};
}

/* 多待 / 提前：改这一站的停留分钟数，后面的站点由后端重排。
   出行中走现场操作（只动当前站），还没出发时走计划编辑 —— 那时这一整条路线都还能改。 */
export async function shiftStop(index,minutes){
  const current=state.plan;if(!current?.id)throw new Error('请先打开一条行程');
  const stop=current.stops[index];if(!stop)throw new Error('这一站已经不在行程里了');
  if(!Number.isInteger(minutes)||minutes===0)throw new Error('请填写调整分钟数：正数多待、负数提前');
  const base=Number(stop.duration)||60,value=base+minutes;
  if(value<30)throw new Error(`这一站最少要留 30 分钟，最多只能提前 ${base-30} 分钟`);
  if(value>180)throw new Error(`这一站最长留 180 分钟，最多还能多待 ${180-base} 分钟`);
  if(state.run&&state.run.status!=='ended')return performRunAction('shift',{minutes});
  const ok=await applyEdit({type:'duration',index,value});
  return ok?{plan:state.plan}:null;
}

function openPlacePanel(type,index){
  state.placeReturnView='edit';
  state.placeAction={type,index};
  const current=state.plan.stops[index],previous=state.plan.stops[index-1];
  const before=type==='add'?(previous?.place||state.plan.request.origin):(index?previous.place:state.plan.request.origin);
  const inserted=type==='replace'?current.place:null;
  const after=type==='add'?(current?.place||state.plan.request.returnHome&&state.plan.request.origin):(state.plan.stops[index+1]?.place||state.plan.request.returnHome&&state.plan.request.origin);
  $('place-panel-title').textContent=type==='add'?'添加一站':current.place.source==='manual'?'编辑地点与通勤':'更换这一站的地点';
  $('place-panel-help').textContent=(type==='add'?`新地点会插在${previous?'「'+previous.place.name.replace(/^示例·/,'')+'」之后':'路线开头'}，原有站点保留；交通和后续时间会重新计算。`:`只更改第 ${index+1} 站「${current.place.name.replace(/^示例·/,'')}」，其他地点保留；交通和后续时间会重新计算。`)+(state.mode==='sample'?' 地图搜索只有示例地点，也可手动填写地点。':'');
  const searchCategory=(type==='replace'?current:previous)?.place.category;
  $('place-category').value=['coffee','exhibition','dinner','walk'].includes(searchCategory)?searchCategory:'coffee';
  $('manual-category').value=inserted?.source==='manual'?inserted.category:'activity';
  $('replace-query').value='';$('replace-results').textContent='';
  $('manual-place-details').open=inserted?.source==='manual';
  $('manual-name').value=inserted?.source==='manual'?inserted.name:'';
  $('manual-address').value=inserted?.source==='manual'&&inserted.address!=='地址待补充'?inserted.address:'';
  $('manual-before-label').textContent=`从「${before.name.replace(/^示例·/,'')}」到这里 · 分钟`;
  $('manual-after-wrap').hidden=!after;
  if(after)$('manual-after-label').textContent=`从这里到「${after.name.replace(/^示例·/,'')}」 · 分钟`;
  $('manual-before').value=inserted?.source==='manual'?state.plan.request.manualLegs?.[`${before.id}|${inserted.id}`]||'':'';
  $('manual-after').value=inserted?.source==='manual'&&after?state.plan.request.manualLegs?.[`${inserted.id}|${after.id}`]||'':'';
  $('manual-message').textContent='';
  if(state.view!=='edit')showView('edit');
  $('replace-panel').showModal();
  $('replace-query').focus();
}

listenPlan('click',async event=>{
  const button=event.target.closest('button');if(!button||!state.plan)return;
  if(button.hasAttribute('data-close-place')){$('replace-panel').close();return;}
  if(button.hasAttribute('data-current-run')){await focusCurrentRun();return;}
  if(button.hasAttribute('data-auto-schedule')){await saveDirectTime({type:'autoSchedule',index:0},button.closest('.editor-heading'));return;}
  if(button.hasAttribute('data-orbit-seek')){setOrbitMinute(Number(button.dataset.orbitSeek));return;}
  if(button.hasAttribute('data-orbit-now')){orbitState.previewPlaceId=null;orbitState.minute=null;updateTimelineClock();return;}
  if(button.hasAttribute('data-edit-lodging')){openLodging(Number(button.dataset.editLodging));return;}
  if(button.hasAttribute('data-add-lodging')){openLodging();return;}
  if(button.hasAttribute('data-save-trip-note')){await applyEdit({type:'note',index:0,value:$('trip-notes').value});return;}
  if(button.hasAttribute('data-edit-conditions')){await toggleCriteria();return;}
  if(button.hasAttribute('data-edit-itinerary')){if(entryBusy||contextSwitchBusy||state.view==='route'&&!await saveVisibleEntry())return;if(state.view==='route')render(state.plan,false);showView('edit');return;}
  if(button.id==='finish-editing'){if(directTimeBusy||builder.busy)return;button.disabled=true;if(state.plan.request.isDraft&&!await applyEdit({type:'confirm',index:0})){button.disabled=false;return;}orbitState.minute=planMidnight(state.plan.request.date)+planMinute(state.plan.request.startTime)-1;showView('route');return;}
  if(button.dataset.routeEdit!==undefined){
    const stop=state.plan.stops[Number(button.dataset.routeEdit)];if(!stop)return;
    state.routeEditingPlaceId=state.routeEditingPlaceId===stop.place.id?null:stop.place.id;
    render(state.plan,false);return;
  }
  if(button.dataset.directClearTime!==undefined){
    await saveDirectTime({type:'setTime',index:Number(button.dataset.directClearTime),value:''},button.closest('.route-item'));return;
  }
  if(button.dataset.legSave!==undefined){
    const row=button.closest('.route-leg-row'),input=row?.querySelector('[data-leg-minutes]');
    if(input)await saveDirectTime({type:'setLegMinutes',index:Number(button.dataset.legSave),value:input.value},row,input);
    return;
  }
  if(button.dataset.routeFocus!==undefined||button.dataset.recordStop!==undefined||button.dataset.detailStop!==undefined){
    if(entryBusy||!await saveVisibleEntry())return;
    const index=Number(button.dataset.routeFocus??button.dataset.recordStop??button.dataset.detailStop);
    const stop=state.plan.stops[index];if(!stop)return;
    await openStopRecord(stop.place.id);
    return;
  }
  if(button.dataset.saveEntry!==undefined){
    if(entryBusy||contextSwitchBusy)return;
    entryBusy=true;
    const journal=button.closest('.stop-journal');
    try{await saveEntryText(journal);refreshEntryView(savedMessage(journal?.dataset.entryScope||'all'));}
    catch(error){button.closest('.stop-journal').querySelector('.journal-status').textContent=error.message;}
    finally{entryBusy=false;}
    return;
  }
  if(button.dataset.deleteMedia!==undefined){
    if(entryBusy||!await saveVisibleEntry())return;
    entryBusy=true;
    try{const data=await api('/api/plans/'+state.plan.id+'/media/'+button.dataset.deleteMedia,{method:'DELETE'});state.entries=data.entries;refreshEntryView('文件已删除');}
    catch(error){button.closest('.stop-journal').querySelector('.journal-status').textContent=error.message;}
    finally{entryBusy=false;}
    return;
  }
  /* 编排台这一枚不再替人开场，只是把人送进「旅途」：
     开场是「逛完了」那一下，全站只有那一处写这次出行的记录。 */
  if(button.id==='start-date'){
    if(state.plan.status==='infeasible'||!state.plan.stops.length){showView('edit');return;}
    if(entryBusy||!await saveVisibleEntry())return;
    try{
      const session=await api('/api/plans/'+state.plan.id+'/run');
      state.run=session.run||null;
      document.body.classList.toggle('has-run',Boolean(state.run));
      workbench.openJourney();
    }catch(error){$('edit-message').textContent=error.message;}
    return;
  }
  if(button.id==='undo-button'){
    const current=state.plan;
    try{
      const next=await api('/api/plans/'+current.id+'/undo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:current.version||1})});
      render(next,false);$('edit-message').textContent='已撤销';showView('edit');
    }catch(error){$('edit-message').textContent=error.message;}
    return;
  }
  if(button.id==='add-stop'){
    if(entryBusy||!await saveVisibleEntry())return;
    openPlacePanel('add',state.plan.stops.length);return;
  }
  if(button.dataset.addAt!==undefined){
    if(entryBusy||!await saveVisibleEntry())return;
    openPlacePanel('add',Number(button.dataset.addAt));return;
  }
  if(button.dataset.edit){
    if(entryBusy||!await saveVisibleEntry())return;
    applyEdit({type:button.dataset.edit,index:Number(button.dataset.index),value:button.dataset.value===undefined?null:Number(button.dataset.value)});
    return;
  }
  if(button.dataset.replace!==undefined){
    if(entryBusy||!await saveVisibleEntry())return;
    openPlacePanel('replace',Number(button.dataset.replace));return;
  }
  if(button.id==='replace-search'){
    const q=$('replace-query').value.trim(),category=$('place-category').value,action=state.placeAction;
    const box=$('replace-results');box.textContent='正在查找…';
    if(!q||!action){box.textContent='请先输入地点名称';return;}
    try{
      const data=await api('/api/search?q='+encodeURIComponent(q)+'&city='+encodeURIComponent($('city').value.trim())+'&category='+encodeURIComponent(category));
      box.textContent='';
      for(const place of data.items){
        const choice=document.createElement('button');choice.className='search-option';choice.type='button';
        choice.textContent=place.name.replace(/^示例·/,'')+' · '+placeWhere(place);
        choice.addEventListener('click',()=>applyEdit({type:action.type,index:action.index,value:{...place,category}}));box.append(choice);
      }
      if(!data.items.length)box.textContent=state.mode==='sample'?'没有匹配的示例地点；真实地点需要接入地图服务。':'没有找到地点，请换个名称或类型';
    }catch(error){box.textContent=error.message;}
    return;
  }
  if(button.id==='save-manual-place'){
    const action=state.placeAction;if(!action)return;
    const name=$('manual-name').value.trim(),message=$('manual-message');
    if(!name){message.textContent='请填写地点名称';$('manual-name').focus();return;}
    const existing=action.type==='replace'?state.plan.stops[action.index]?.place:null;
    const value={source:'manual',id:existing?.source==='manual'?existing.id:undefined,category:$('manual-category').value,name,address:$('manual-address').value.trim(),costPerPerson:existing?.source==='manual'?existing.costPerPerson:null,hours:existing?.source==='manual'?existing.hours:null};
    const saved=await applyEdit({type:action.type,index:action.index,value,travelBefore:$('manual-before').value,travelAfter:$('manual-after-wrap').hidden?null:$('manual-after').value});
    if(!saved)message.textContent=$('edit-message').textContent;
  }
});

const timeLabel=iso=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit'}).format(new Date(iso));
let pendingDateAction=false;
function syncRunEditing(){
  if(!state.run)return;
  const hint=$('plan-result').querySelector('.orbit-edit-hint');
  if(hint)hint.textContent=state.run.status==='ended'?'本次约会已结束，点击上方“查看回顾”查看到访记录。':'行程进行中，可在当前站标记到达、完成或调整停留。';
  $('plan-result').querySelectorAll('[data-auto-schedule],[data-stop-duration],[data-direct-time],[data-direct-end],[data-leg-transport],[data-leg-minutes],[data-leg-save]').forEach(control=>control.disabled=true);
}
/* 出行期间在锁屏上挂一条常驻通知（只有手机版有这个能力，见 public/native-boot.js）。
   只放「下一站 + 时刻」：锁屏那一行本来就只有两行位置，多写一句就把时刻挤掉了。
   同一 id 重复调用是就地更新，所以每换一站都会跟着变，不会堆出一串。 */
function syncTripNotice(run,plan){
  const notice=globalThis.__tripNotice;if(!notice)return;
  if(!run||run.status!=='active'){void notice.hide();return;}
  const stop=plan?.stops?.[run.cursor]||null;
  const name=String(stop?.place?.name||'').replace(/^示例·/,'');
  const at=stop?.begin?displayClock(stop.begin):'';
  const future=stop?.date>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const title=run.arrived?(stop?.place.category==='journey'?'在路上':stop?.place.category==='lodging'?'已入住':'正在停留'):future?'待出发':'下一站';
  void notice.show({planId:plan?.id||state.plan?.id,title:name?`${title} ${name}`:'在路上',body:run.arrived?'点开记录这一站':`${future?stop.date+' ':''}${at?at+' · ':''}点开看行程`});
}

/* 出发前两小时提醒一次「看看要带的东西够不够」。
   排的是绝对时间，手机不用开着 app，到点由系统弹（只有手机版有，见 native-boot.js）。
   只在「行程已确认、还没开始」时排：草稿、已经出发、或者那个点已经过去，就把排着的撤掉。
   同一趟行程改了日子或出发时间会重排；签名没变就不重复打扰系统。 */
let reminderSig='';
function syncTripReminder(plan){
  const notice=globalThis.__tripNotice;if(!notice?.remind||!plan?.request)return;
  const started=state.run&&state.run.status!=='ended';
  const day=plan.workspace?.days?.[0]||null;
  const date=day?.date||plan.request.date;
  const startTime=day?.startTime||plan.request.startTime;
  const at=plan.request.isDraft||started?null:tripReminderAt(date,startTime);
  const sig=`${plan.id}|${date||''}|${startTime||''}|${at?at.getTime():'none'}`;
  if(sig===reminderSig)return;
  reminderSig=sig;
  if(!at){void notice.cancelRemind?.();return;}
  void notice.remind({
    planId:plan.id,at,
    title:'旅行快开始了',
    body:'出发前再看一眼要带的东西，还差什么现在补上',
  });
}

function renderRun(run,plan){
  state.run=run;state.plan={id:state.plan?.id,...plan};$('date-area').hidden=false;
  syncTripNotice(run,plan);
  document.body.classList.add('has-run');
  $('date-area').classList.toggle('date-active',run.status!=='ended');
  $('criteria-details').open=false;
  $('result-area').classList.add('plan-locked');
  syncRunEditing();
  const box=$('date-content');
  if(run.status==='ended'){
    render(state.plan,false);
    const rows=journeyEntries(plan,run,state.entries),totals=journeyTotals(rows);
    const visited=rows.filter(row=>row.visited),other=rows.filter(row=>!row.visited&&row.recorded);
    const multi=plan.request?.endDate&&plan.request.endDate!==plan.request.date;
    $('date-title').textContent=multi?'这趟行程的回顾':'这一天的回顾';
    $('date-subtitle').textContent='';
    const money=n=>'¥'+Number(n).toFixed(2);
    const stamped=event=>{
      if(!Number.isFinite(Date.parse(event?.at)))return '';
      const day=new Date(Date.parse(event.at)+8*3600000).toISOString().slice(0,10);
      return (multi||day!==plan.request?.date?day+' ':'')+timeLabel(event.at);
    };
    const actual=visited.map(row=>{
      const a=row.arrive,c=row.complete,place=a?.place||c?.place,labels=journeyLabels(place);
      const minutes=journeyMinutes(Date.parse(a?.at),Date.parse(c?.at));
      const detail=[stamped(a)&&`${stamped(a)} ${labels.start}`,stamped(c)&&`${stamped(c)} ${a?labels.end:'完成'}`,minutes!=null&&`${place?.category==='journey'?'在途':'实停'} ${minutes||'不足 1'} 分钟`]
        .filter(Boolean).map(s=>`<span>${esc(s)}</span>`).join(' · ');
      return `<li><strong>${esc(row.name)}</strong><div>${detail}</div></li>`;
    }).join('');
    const records=(run.records||[]).map(r=>`<article class="memory"><small>${esc(stamped(r))} · ${placeName(r.placeName)}</small>${r.photoId?`<img src="/api/photos/${esc(r.photoId)}" alt="用户在此地点记录的照片">`:''}<p>${esc(r.note)}</p></article>`).join('');
    const recordHtml=row=>{
      const entry=row.entry;
      const media=(entry.media||[]).map((item,i)=>item.kind==='image'?`<button type="button" data-memo-view="${esc(item.id)}" aria-label="放大查看：${esc(row.name)}第 ${i+1} 张"><img src="/api/media/${esc(item.id)}" alt="" loading="lazy"></button>`:`<video src="/api/media/${esc(item.id)}" controls preload="metadata" playsinline aria-label="${esc(item.name)}"></video>`).join('');
      const amount=entry.actualCost==null?'':`<button type="button" class="recap-cost" data-recap-cost="${esc(row.id)}" aria-label="编辑${esc(row.name)}的花费和退款">已付 ${money(entry.actualCost)}${entry.refund?` · 已退 ${money(entry.refund)}`:''} ${uiIcon('compose')}</button>`;
      return `<article class="memory"><strong>${esc(row.name)}</strong>${multi?`<small>${esc(row.date)}</small>`:''}${amount}${entry.note?`<p>${esc(entry.note)}</p>`:''}${media?`<div class="recap-media">${media}</div>`:''}</article>`;
    };
    const notes=visited.filter(r=>r.recorded).map(recordHtml).join('')+records;
    const balance=rows.some(r=>r.entry.actualCost!=null)?`<p class="recap-total">实际花费 <strong>${money(totals.spent)}</strong>${totals.refund?`<small>已扣退款 ${money(totals.refund)}</small>`:''}</p>`:'';
    box.innerHTML=`<div class="date-card journey-recap">${plan.mode==='sample'?'<p class="demo-banner">示例演练 · 非真实到访记录</p>':''}${balance}<h3>实际到访 · ${visited.length} 站</h3><ul class="actual-list">${actual||'<li>没有到达或完成的地点</li>'}</ul>${notes?`<h3>留下的记录</h3>${notes}`:''}${other.length?`<h3>其他已保存的记录 · 未到访</h3>${other.map(recordHtml).join('')}`:''}${!notes&&!other.length?'<p>这次还没有文字或照片记录。</p>':''}<button id="new-date" class="secondary" type="button">新建出行</button></div>`;
    if(plan.mode!=='sample'&&visited.length)mountTravelReview(box,api);
    return;
  }
  render(state.plan,false);
  showView('route');
}
// 旅途中视图的现场操作：只推进 run，不切换页面视图（renderRun 会跳到 route 视图，在旅途中里不合适）。
// 第一下（还没有 run 的时候）同样走这里：那一下本身就是开场，服务端会在同一个请求里补上记录。
async function performRunAction(type,extra={}){
  if(state.run?.status==='ended')throw new Error('这次出行已结束');
  if(pendingDateAction||entryBusy||contextSwitchBusy)throw new Error('正在处理上一步，请稍候');
  pendingDateAction=true;
  const hadRun=Boolean(state.run);
  const cursor=state.run?state.run.cursor:0;
  const id=state.plan.id;
  const expectedArrivalAt=state.run?.arrived?state.run.events.findLast(e=>e.type==='arrive'&&e.place?.id===state.plan.stops[cursor]?.place.id)?.at:undefined;
  try{
    const data=await api('/api/plans/'+state.plan.id+'/action',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type,...extra,expectedArrivalAt,expectedCursor:cursor,expectedPlaceId:state.plan.stops[cursor]?.place.id,expectedVersion:state.plan.version||1})});
    if(id!==state.plan?.id)throw new Error('行程已切换，请回到原行程核对记录');
    state.run=data.run;state.plan={id:state.plan.id,...data.plan};
    render(state.plan,false);
    syncTripNotice(state.run,state.plan);
    /* 首页「在路上」是从 /api/plans 读的，和这里的 state.run 是两份数据。
       刚开场的那一下、结束的那一下，都得让它重拉一次，否则那一条会谎报。 */
    if(!hadRun||data.run.status==='ended'){primeHomeTrips();}
    if(data.run.status==='ended'){$('place-detail').innerHTML='';if(stopDialog.open)stopDialog.close();}
    return data;
  } finally{pendingDateAction=false;}
}
function runBannerHtml(){
 if(!state.run)return '';
 if(state.run.status==='ended')return '<div class="run-banner"><div><strong>这次出行已结束</strong><span>行程和记录仍可在下方查看</span></div><button type="button" data-view-recap>查看回顾</button><button type="button" data-new-date>新建出行</button></div>';
 const stop=state.plan.stops[state.run.cursor];
 return `<div class="run-banner"><div><strong>出行进行中</strong><span>${stop?`当前第 ${state.run.cursor+1} 站 · ${placeName(stop.place.name)}`:'所有站点已处理'}</span></div>${stop?'<button type="button" data-current-run>定位当前站</button>':''}<button type="button" id="end-date">结束出行</button><p id="date-message" role="status"></p></div>`;
}
function shiftChips(duration){
 const base=Number(duration)||60;
 return [[15,'＋15 分'],[30,'＋30 分'],[-15,'−15 分'],[-30,'−30 分']].map(([m,label])=>{
  const next=base+m,ok=next>=30&&next<=180;
  return `<button type="button" data-run="shift" data-minutes="${m}"${ok?'':' disabled'} title="${ok?'':'这一站只能排 30～180 分钟'}">${label}</button>`;
 }).join('');
}
let shiftUid=0;
function shiftControlsHtml(stop){
 // 弹窗与 route 结果页会同时挂着这块，id 必须唯一，否则 label 指向串位。
 const uid='shift-minutes-'+(++shiftUid);
 return `<details class="run-shift"><summary>${uiIcon('forward','ui-disclosure')}多待一会 / 提前离开</summary><div class="run-shift-body"><p class="run-shift-state">这一站现在排 ${esc(stop.duration)} 分钟 · 后面的站点会跟着重排</p><div class="date-buttons">${shiftChips(stop.duration)}</div><div class="run-shift-custom"><label for="${uid}">自定义分钟数</label><div class="run-shift-field"><input id="${uid}" data-run-minutes type="number" min="-120" max="240" step="5" value="15" inputmode="numeric"><button type="button" data-run="shift" data-minutes-input>调整</button></div><small>正数多待、负数提前，范围 -120～240。</small></div></div></details>`;
}
function runControlsHtml(stop){
 // 出行中：只给当前站（我到了 / 完成 / 跳过 + 调整）；出发前：任何一站都能调，改的是计划。
 const running=state.run&&state.run.status!=='ended';
 if(running&&state.plan.stops[state.run.cursor]?.place.id!==stop.place.id)return '';
 if(running){
  if(stop.date>new Date(Date.now()+8*3600000).toISOString().slice(0,10))return '<p class="run-shift-hint">待出发 · 可以提前记账和留文</p>';
  const last=state.run.cursor===state.plan.stops.length-1;
  const locked=stop.place.ticketLocked===true,stay=stop.place.category==='lodging',labels=journeyLabels(stop.place);
  const controls=state.run.arrived
   ?`<button data-run="${last?'finish':'complete'}">${labels.leave}，${last?'结束行程':'去下一站'}</button>`
   :`<button data-run="arrive">已${labels.start}</button>${last?'<button data-run="end">结束行程</button>':locked?'':'<button data-run="skip">不去了</button>'}`;
  return `<div class="inline-run"><p>当前执行站点${state.plan.mode==='sample'?' · 演示操作':''}</p><div class="date-buttons">${controls}</div>${locked||stay?'':shiftControlsHtml(stop)}</div>`;
 }
 if(state.run)return '';
 return `<div class="inline-run"><p class="run-shift-hint">还没出发 · 调完后面的站点会跟着重排</p>${shiftControlsHtml(stop)}</div>`;
}
async function focusCurrentRun(){
 if(entryBusy||contextSwitchBusy||!await saveVisibleEntry())return;
 showView('edit');const stop=state.plan.stops[state.run?.cursor];if(!stop)return;
 workbench.focusPlace(stop.place.id);await openStopRecord(stop.place.id);
}

/* 还没出发时的「多待 / 提前」：不走现场操作接口，改的是计划本身（/edit duration）。 */
async function plannedShift(button){
 const panel=$('place-detail');const placeId=panel?.dataset.placeId;if(!placeId)return;
 const index=state.plan.stops.findIndex(s=>s.place.id===placeId);if(index<0)return;
 const hint=text=>{const h=panel.querySelector('.run-shift-state'),m=$('date-message');if(h)h.textContent=text;if(m)m.textContent=text;};
 const minutes=button.hasAttribute('data-minutes-input')?Number(panel.querySelector('[data-run-minutes]')?.value):Number(button.dataset.minutes);
 if(!Number.isInteger(minutes)||minutes===0){hint('请填写调整分钟数（正数多待、负数提前）');return;}
 if(pendingDateAction||entryBusy||contextSwitchBusy||!await saveVisibleEntry())return;
 pendingDateAction=true;button.disabled=true;runShiftOpen=true;
 try{
  await shiftStop(index,minutes);
  // 面板内容整个重建（停留时间会变），所以先记住折叠状态再照原样打开。
  const open=panel.querySelector('.run-shift')?.open;
  if(state.view==='route')paintOrbitContext(panel,orbitContextTarget());else paintStopRecord(placeId);
  const shift=panel.querySelector('.run-shift');if(shift&&open)shift.open=true;
  hint(`已调整 ${minutes>0?'+':''}${minutes} 分钟 · 后面的站点已跟着重排`);
 }catch(error){hint(error.message);}
 finally{pendingDateAction=false;if(button.isConnected)button.disabled=false;}
}
let inlineVisitGuard=0;
async function handleRunAction(event){
  const button=event.target.closest('button');if(!button||!state.plan?.id)return;
  if(button.dataset.recapCost)return openStopRecord(button.dataset.recapCost,'cost');
  if(button.id==='print-recap'){window.print();return;}
  if(button.id==='new-date'||button.hasAttribute('data-new-date')){await toggleCriteria();return;}
  if(button.hasAttribute('data-view-recap')){
    if(entryBusy||contextSwitchBusy||!await saveVisibleEntry())return;
    if(state.run?.status==='ended'){await closeStopRecord();renderRun(state.run,state.plan);showView('date');}
    return;
  }
  if(button.id==='open-entry'){
    const stop=state.plan.stops[state.run?.cursor];if(!stop)return;
    state.selectedPlaceId=stop.place.id;render(state.plan,false);
    showView('route');const minute=timelineStopMinute(stop);if(minute===null){orbitState.previewPlaceId=stop.place.id;syncOrbitContext();}else setOrbitMinute(planMidnight(state.plan.request.date)+minute);return;
  }
  if(!button.dataset.run&&button.id!=='end-date')return;
  // 没有出行在跑时，调整停留走计划编辑，不能落到现场操作接口上。
  if(button.dataset.run==='shift'&&!(state.run&&state.run.status!=='ended'))return plannedShift(button);
  if(pendingDateAction||entryBusy||contextSwitchBusy||!await saveVisibleEntry())return;
  const current=state.plan.stops[state.run?.cursor];
  if(button.dataset.run&&$('place-detail')?.dataset.placeId!==current?.place.id)return;
  if(Date.now()<inlineVisitGuard)return;
  let type=button.dataset.run||'end';
  if(type==='end'){
    const original=state.run;
    type=await confirmJourneyEnd(state.plan,state.run);
    if(!type||state.run!==original)return;
  }
  if(type==='skip'&&!window.confirm('跳过这一站？已记的花费和照片会保留。'))return;
  pendingDateAction=true;
  button.disabled=true;
  const id=state.plan.id,message=$('date-message');
  if(message)message.textContent='正在保存…';
  try{
    let data,extra={};
    if(type==='shift'){
      const field=button.closest('.inline-run')?.querySelector('[data-run-minutes]');
      const minutes=button.hasAttribute('data-minutes-input')?Number(field?.value):Number(button.dataset.minutes);
      if(!Number.isInteger(minutes)||minutes===0){
        const tip='请填写调整分钟数（正数多待、负数提前）';
        if(message)message.textContent=tip;
        const hint=$('place-detail')?.querySelector('.run-shift-state');if(hint)hint.textContent=tip;
        if(button.isConnected)button.disabled=false;
        return;
      }
      extra={minutes};runShiftOpen=true;
    }
    if(type!=='end')data=await api('/api/plans/'+id+'/action',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type,...extra,expectedCursor:state.run.cursor,expectedPlaceId:state.plan.stops[state.run.cursor]?.place.id,expectedVersion:state.plan.version||1})});
    else data=await api('/api/plans/'+id+'/action',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'end',expectedCursor:state.run.cursor,expectedPlaceId:state.plan.stops[state.run.cursor]?.place.id,expectedVersion:state.plan.version||1})});
    if(id!==state.plan?.id)return;
    if(type==='arrive'||type==='complete'||type==='skip')inlineVisitGuard=Date.now()+420;
    state.run=data.run;
    render(data.plan?{id,...data.plan}:state.plan,false);renderRun(data.run,data.plan);if(data.run.status==='ended'){stopDialog.close();$('place-detail').innerHTML='';showView('date');}else if(state.plan.stops[state.run.cursor])await focusCurrentRun();else{stopDialog.close();$('place-detail').innerHTML='';showView('edit');}
  }catch(error){if(message)message.textContent=error.message;if(stopDialog.open)$('place-detail').querySelector('.journal-status').textContent=error.message;}
  finally{pendingDateAction=false;if(button.isConnected)button.disabled=false;}
}
$('date-content').addEventListener('click',handleRunAction);
listenPlan('click',handleRunAction);

let draftRequest=null,chosenPlaces=[],pickBusy=false;
/* 地图这一页只定一件事：这一趟从哪一处迈出门（见 picker.js 的 setOrigin）。
   挑中一处就收起弹层、回到「地点」那一步 —— 不在这里攒一路的地点。 */
const picker=createPicker($('pick-explorer'),{api,hoursHtml,
 onRadius:value=>{if(draftRequest)draftRequest.maxDistanceKm=value;updatePickAction();},
 onOrigin:place=>{
  const region=currentRegion(),code=region.district.adcode;
  /* 服务端只认「活动区域」这一区里的出发点：跨区先拦在这儿，别等建行程时才报错。 */
  if(place.adcode&&code&&place.adcode!==code){
   return `这一处在${place.district||'别的区县'}，不在你选的${region.district.name}。要改地区，先点右上「关闭」，在「地点」里重选省、市、区，再回来挑。`;
  }
  state.origin={...place,regionCode:code};
  if(draftRequest)draftRequest.origin=state.origin;
  closeBuilderPanel();
  paintInlineStep('places');
  /* 出发地已经写进上面那一行，状态行只说下一步，不再把店名念一遍。 */
  if(!builder.busy)$('builder-status').textContent='';
 }});
function updatePickAction(){
 const place=originPlace();
 $('confirm-picks').hidden=!place;
 $('confirm-picks').disabled=pickBusy;
 $('pick-message').textContent=place
  ?`现在从「${place.name.replace(/^示例·/,'')}」出发。点地图上另一处，就改成从那儿出发。`
  :'现在按区县中心估出发时间。点地图上的一处，就改成从那儿出发。';
}
function renderPicks(fixtures){if(!draftRequest)return;
 $('pick-context').textContent=[draftRequest.city,draftRequest.date].filter(Boolean).join(' · ');
 picker.open(draftRequest,fixtures);updatePickAction();
}
/* 不挑了：撤回区县中心那一版出发地（地图上用「关闭」也能退，只是不改答案）。 */
$('confirm-picks').addEventListener('click',async()=>{
 if(pickBusy)return;pickBusy=true;updatePickAction();
 try{
  clearOrigin();await ensureRegionOrigin();
  if(draftRequest)draftRequest.origin=state.origin;
  closeBuilderPanel();paintInlineStep('places');
  $('builder-status').textContent='';
 }catch(e){$('pick-message').textContent=e.message;}
 finally{pickBusy=false;updatePickAction();}
});
form.addEventListener('submit',event=>{event.preventDefault();openBuilderPanel('places');});
const assistant=createAssistant({api,onApply:next=>{if(state.plan?.id!==next.id){state.entries={};state.selectedPlaceId=null;state.routeEditingPlaceId=null;}state.run=null;render(next,false);showView('edit');}});
document.addEventListener('click',e=>{
 if(e.target.closest('[data-interests]')){void openInterests();return;}
 if(e.target.closest('[data-personal-memory]')){assistant.memory();return;}
 if(e.target.closest('[data-ai-settings]'))assistant.settings();
});
/* 存完口味，个人页那一行右上角的字数要跟着变 —— 不重画整页，只改那个字。 */
document.addEventListener('interests-changed',e=>{
 const meta=document.getElementById('personal-int-meta');
 if(meta)meta.textContent=metaText(e.detail||{});
});
const workbench=createWorkbench($('workbench-area'),{api,/* 走完的那趟：助手仍然打得开，但只读 —— 排程已定格，服务端也不接受改动。 */
onScanTickets:(...args)=>scanTickets(api,...args),onDiary:openDiary,onAssistant:(plan,date,suggestion)=>assistant.open(plan,{date,suggestion,readOnly:state.run?.status==='ended'}),onPlan:next=>render(next,false),onRecord:openStopRecord,onStart:startTrip,onAct:performRunAction,onAdjust:adjustStop,getRun:()=>state.run,runHtml:runBannerHtml,getEntries:()=>state.entries,
 // 从首页「叁 在路上」直接进来的一趟：退出时回首页，别把人丢在编排台上
 onJourneyExit:target=>{
  // 「回到编辑视图」是 B 面对用户说的话，按了就一定去编排台
  const from=journeyFromView;
  if(target==='edit'&&from&&state.plan?.hasPendingEdit&&state.plan.runTouched===false){
   journeyFromView=null;
   openPlanEditor(state.plan.id).catch(error=>{toast(error.message||'未能打开草稿，请从原票继续编辑','fail');showView('trips');loadTrips();});
   return true;
  }
  if(target==='edit'||!from){journeyFromView=null;return false;}
  journeyFromView=null;
  if(from==='trips'){showView('trips');loadTrips();return true;}
  // 刚在旅途里按过「逛完了」，这一趟才算走起来；不重拉，首页那一行还写着「还没开始」
  primeHomeTrips();showView('home');return true;
 },
 onConfirm:next=>{render(next,false);showView('edit');workbench.notify('行程已确认 · 去「旅途」就能一站一站走');},onConditions:()=>openBuilderPanel('time')});
// Direct links may mount components declared later in this module.
const appReady=Promise.resolve().then(init);

// A single shared panel keeps time, locations and people attached to the itinerary.
// 「地点」一张卡里含两件事：必填的省市区，和选填的具体地点 —— 没定区域时进不去，定了区域就可以跳过具体地点。
function regionReady(){const req=state.view==='edit'?state.plan?.request:draftRequest;return Boolean(currentRegion().district.adcode||req?.region?.district?.adcode);}
/* 「时间」算不算选好，不能只看 timeReady 这个开关。它只记录「保存过一次」，
   之后在日历里点「清空」再关掉弹窗，开关还停在真，日历里却一天都没有了 ——
/* 「时间」算不算选好，不能只看 timeReady 这个开关。它只记录「保存过一次」，
   之后在日历里点「清空」再关掉弹窗，开关还停在真，日历里却一天都没有了 ——
   标记写「已选」、点「进入行程编排」却被拦，两处说的不是一件事。
   所以已选标记和放行判断都以日历里真有日子为准，timeReady 只负责「还没保存过时别抢话」。 */
/* 日子有没有：日历里真有日期才算选了。时间格一打开是空的（见 createDateCalendar 的 empty），
   今天不会替人答这一步；清空之后这里立刻变假。 */
function timePicked(){return dateCalendar.state().dates.length>0;}
/* ---------- 「安排一次出发」：三块直接摊开 ----------
   时间、地点、同行人原来各是一行，点开才有一层弹层。可这一页要的就是把这三样填完，
   先点开再填等于同一件事按两次。这里把编辑器搬进页面，抬头就是原来那一行
   （点它还能收起）；填完点最下面那枚一次提交。 */
function parkInline(node,host){
  if(!node||!host||node.parentNode===host)return;
  inlineParked.push({node,parent:node.parentNode,next:node.nextSibling});
  host.append(node);
}
function unparkInline(){
  for(const {node,parent,next} of inlineParked.splice(0)){
    if(!parent){node.remove();continue;}
    if(next?.parentNode===parent)parent.insertBefore(node,next);else parent.append(node);
  }
}
/* 同行人那块：列表 + 「＋ 创建联系人」。弹层里的「同行人」步骤借同一份 ——
   搬过去、搬回来，勾了谁、哪一组摊开着都不会因为换地方而丢。
   id 只有一份，paintPeopleList / collectPeople 才不用分两套。 */
function ensurePeopleHost(){
  let host=$('builder-people-host');
  if(host)return host;
  host=document.createElement('div');
  host.id='builder-people-host';
  host.className='people-host';
  host.innerHTML='<div id="builder-people-list">正在读取…</div>'
    +'<div class="builder-contact"><button type="button" id="builder-contact-open" class="text-link">' + uiIcon('add') + '创建联系人</button>'
    +'<form id="builder-contact-form" hidden><div class="builder-contact-row">'
    +'<label>姓名<input id="builder-contact-name" maxlength="60" autocomplete="off" placeholder="比如 小王"></label>'
    +'<label>关系<select id="builder-contact-type">'
    +CONTACT_TYPES.map(t=>`<option value="${t.key}"${t.key==='friend'?' selected':''}>${esc(t.label)}</option>`).join('')
    +'</select></label></div>'
    +'<p id="builder-contact-hint" class="field-hint"></p>'
    +'<p id="builder-contact-error" class="builder-contact-error" role="status"></p>'
    +'<div class="builder-contact-actions"><button type="button" id="builder-contact-cancel" class="secondary">收起</button>'
    +'<button type="submit" class="primary">加入这一趟</button></div></form></div>';
  return host;
}
let peopleLoadVersion=0;
async function loadPeople(){
  const box=$('builder-people-list');
  const version=++peopleLoadVersion;
  if(box)box.textContent='正在读取同行人…';
  try{
    const {items}=await api('/api/relationships');
    if(version!==peopleLoadVersion)return;
    builder.peopleItems=items;paintPeopleList();paintContactHint();
  }catch(e){if(box&&version===peopleLoadVersion)box.textContent=e.message;}
}
/* 创建页上这三步是「一页一步」：只有当前这页摊开，点下面那枚往右翻过去、
   点「← 上一步」往回翻。翻页只换看哪一块，填过的东西都还在 ——
   三页共用编排页那份 DOM（日历 / 省市区 / 同行人），不是另做一套。 */
const INLINE_STEPS=['time','places','people'];
const INLINE_NEXT={time:'下一步 · 地点',places:'下一步 · 同行人',people:'进入行程编排'};
const INLINE_HEADINGS={time:'哪天出发？',places:'从哪里出发？',people:'和谁同行？'};
function inlineDone(step){
  if(step==='time')return timePicked();
  if(step==='places')return regionReady()||Boolean(builder.cityOnly);
  return Boolean(builder.peopleTouched||builder.companions.length);
}
/* 步骤条上「走到哪、走过哪」和底栏那两枚 —— 除了翻页，别的地方也会改答案（挑日子、选省市区、勾人），
   所以这层单独拎出来，updateBuilder 每次都补一遍。 */
function paintInlineMarks(){
  const inline=$('builder-inline');
  if(!inline||!builder.inlineStep)return;
  inline.querySelectorAll('#builder-inline-steps button').forEach(b=>{
    const step=b.dataset.step;
    b.dataset.current=String(step===builder.inlineStep);
    if(step===builder.inlineStep)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
    b.dataset.done=String(step!==builder.inlineStep&&inlineDone(step));
  });
  $('builder-back-step').hidden=builder.inlineStep==='time';
  const next=$('builder-next');
  if(next){
   const adding=builder.inlineStep==='people'&&contactSave;
   next.disabled=builder.busy||Boolean(adding);
   next.textContent=adding?'正在加入'+shortName(adding.name):builder.busy?'正在准备…':INLINE_NEXT[builder.inlineStep];
  }
}
function paintInlineStep(kind){
  if(!INLINE_STEPS.includes(kind))kind='time';
  const inline=$('builder-inline');if(!inline)return;
  const prev=builder.inlineStep;
  builder.inlineStep=kind;
  const heading=$('builder-step-heading');
  heading.textContent=INLINE_HEADINGS[kind];
  inline.style.setProperty('--step-index',String(INLINE_STEPS.indexOf(kind)));
  inline.querySelectorAll('.builder-fold').forEach(fold=>{
    const here=fold.dataset.fold===kind;
    /* 往前翻从右边进来、往回翻从左边进来：手往哪边点，纸就往哪边走。 */
    if(here&&prev&&prev!==kind)fold.dataset.enter=INLINE_STEPS.indexOf(kind)>INLINE_STEPS.indexOf(prev)?'right':'left';
    else delete fold.dataset.enter;
    fold.dataset.current=String(here);
  });
  paintInlineMarks();
  delete $('builder-status').dataset.calendar;$('builder-status').textContent='';
  if(prev&&prev!==kind){heading.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
}
function sizeBuilderPage(){
 if(state.view!=='plan')return;
 const page=$('plan-page-heading');if(!page||page.hidden)return;
 const top=Math.max(0,page.getBoundingClientRect().top+window.scrollY);
 page.style.setProperty('--builder-offset',Math.round(top)+'px');
}
window.addEventListener('resize',sizeBuilderPage,{passive:true});
function mountPlanInline(){
 requestAnimationFrame(sizeBuilderPage);
  const time=document.querySelector('.create-time'),places=document.querySelector('.create-location');
  const folds={time:$('builder-inline-time'),places:$('builder-inline-places'),people:$('builder-inline-people')};
  if(!time||!places||!folds.time)return;
  parkInline(time,folds.time);parkInline(places,folds.places);parkInline(ensurePeopleHost(),folds.people);
  /* 原来那三行抬头（图标 + 名字 + 摘要 + 已选）不再当入口：上面步骤条就是这三样的名字。
     留在 DOM 里只为让 updateBuilder 继续写摘要，样式里藏起来。 */
  for(const kind of INLINE_STEPS){
    const head=document.querySelector(`[data-builder="${kind}"]`);
    const fold=folds[kind]?.closest('.builder-fold');
    if(head&&fold&&head.parentNode!==fold)fold.prepend(head);
  }
  /* 地点那一块底下留一枚可选的去处：真要挑具体地方，再进地图。
     挑完直接进编排页 —— 那正是挑完想去的地方。 */
  let foot=$('builder-pick-places')?.closest('.builder-fold-foot');
  if(!foot){
    foot=document.createElement('p');
    foot.className='builder-fold-foot';
    foot.innerHTML='<span id="builder-origin-state"></span><button type="button" id="builder-pick-places" class="text-link">挑出发地点（可选）</button>';
  }
  /* 每次摊开都压到这一块的末尾：从编排页回来时省市区是后搬进来的，
     不重排的话这枚按钮会跑到下拉前面。 */
  folds.places.append(foot);
  $('builder-inline').hidden=false;
  loadPeople();
  /* 一进来就停在还差的那一步：日子没定是「时间」，地区没选是「地点」。 */
  paintInlineStep(!timePicked()?'time':!regionReady()&&!builder.cityOnly?'places':'people');
}
/* 从「地点」块进地图挑出发地：这一层只回答「从哪一处迈出门」，
   省市区上面已经填了 —— 不知道在哪一片就开不出地图，先把话说在状态行上。 */
async function openPlanPicker(){
  if(builder.busy)return;
  if(!regionReady()){
    paintInlineStep('places');
    $('builder-status').textContent='先把省、市、区选上，地图才知道往哪一片找。';
    return;
  }
  builder.returnView='plan';builder.wizard=false;builder.autoStart=false;
  builder.panel='places';builder.nodes=[];
  $('builder-steps').hidden=true;$('builder-back').hidden=true;
  $('builder-dialog').dataset.panel='places';
  $('builder-dialog-title').textContent='从哪儿出发';
  $('builder-dialog-error').textContent='';$('builder-dialog-footer').hidden=true;
  $('builder-dialog-body').innerHTML='';
  $('builder-dialog').showModal();
  try{await showBuilderMap();}catch(e){$('builder-dialog-error').textContent=e.message;}
}
function unmountPlanInline(){
  const modules=$('builder-modules');
  for(const kind of ['time','places','people']){
    const head=document.querySelector(`[data-builder="${kind}"]`);
    if(head&&head.parentNode!==modules)modules.append(head);
  }
  unparkInline();
  const inline=$('builder-inline');if(inline)inline.hidden=true;
  builder.inlineStep=null;
}
/* 缺哪一样：底栏那枚翻不过去时，把话说在状态行上，并翻回还差的那一步。 */
function planInlineMissing(){
  if(!timePicked())return {step:'time',text:'请先选择出发日期。'};
  if(!regionReady()&&!builder.cityOnly)return {step:'places',text:'请选择省、市、区。'};
  try{builderDates();}catch(e){return {step:'time',text:e.message};}
  return null;
}
/* 「下一步」：先把这一块收下，再翻到下一块；翻到最后一块才建行程。 */
async function inlineAdvance(){
  if(builder.busy)return;
  const step=builder.inlineStep||'time';
  if(step==='time'){
    if(!dateCalendar.state().dates.length){$('builder-status').textContent='请先选择出发日期。';return;}
    try{builderDates();builder.timeReady=true;}catch(e){$('builder-status').textContent=e.message;return;}
    paintInlineStep('places');return;
  }
  if(step==='places'){
    /* 从灵感页带着一批同城卡进来（builder.cityOnly 有值），出发地按那几处的几何中心算，
       本来就不需要省市区；这时候还拦着要人填一遍，等于让同一个问题答两次。 */
    if(!regionReady()&&!builder.cityOnly){$('builder-status').textContent='把省、市、区选上，地图才知道往哪一片找。';return;}
    builder.placesDone=true;paintInlineStep('people');return;
  }
  const miss=planInlineMissing();
  if(miss){paintInlineStep(miss.step);$('builder-status').textContent=miss.text;return;}
  if(!canFinishPeople())return;
  const version=builderVersion;
  builder.busy=true;$('builder-next').disabled=true;$('builder-status').textContent='正在准备行程草稿…';
  let failure='';
  try{collectPeople();await createItinerary();}
  catch(e){failure=e.message;}
  finally{if(version===builderVersion){builder.busy=false;updateBuilder();}}
  if(failure&&version===builderVersion&&state.view==='plan')$('builder-status').textContent=failure;
}
function updateBuilder(){
 const slot=state.view==='edit'?$('builder-edit-slot'):$('builder-home-slot');
 if(slot)slot.append($('builder-modules'));
 $('builder-modules').hidden=!['plan','edit'].includes(state.view);
 const req=state.view==='edit'?state.plan?.request:draftRequest;
 const selected=state.view==='edit'?(state.plan?selectedPlanPlaces(state.plan):[]):chosenPlaces;
 const region=currentRegion(),hasRegion=regionReady(),covered=hasRegion||Boolean(builder.cityOnly);
 const regionText=[region.province.name||req?.region?.province?.name,region.city.name||req?.region?.city?.name,region.district.name||req?.region?.district?.name].filter(Boolean).join(' · ');
 const timeOk=timePicked();
 /* 挑的正好是今天时，摘要里写一句「今天」，和挑的下周某天区分开。 */
/* 摘要里写 11/18 这种短日子，不写 2026-11-18 —— 现在它摊在首页最显眼处，
   和旁边那几页的写法一致（见「出行者印记」「未来出行」）。 */
const todayText=(()=>{
 const short=day=>String(day||'').slice(5).replace('-','/');
 const start=$('date').value,end=$('trip-end-date').value;
 if(!start)return '';
 return short(start)+(end&&end!==start?' — '+short(end):'')+(start===beijingToday()?'（今天）':'');
})();
 $('builder-time-summary').textContent=timeOk?`${dateCalendar.state().mode==='flexible'?'灵活出行 · '+dateCalendar.state().dates.length+' 天 · '+dateCalendar.state().dates.map(d=>d.slice(5).replace('-','/')).join('、'):todayText}`:'选择出行日期';
 /* 从灵感带过来的地点要先说一句：没选区县之前地图打不开，人看不到那几处，
   只看到「先选时间」就会以为白点了那一下。 */
$('builder-place-summary').textContent=covered?[regionText||builder.cityOnly,originPlace()?`从${originPlace().name.replace(/^示例·/,'')}出发`:builder.cityOnly?'按这几处的中心出发':'按区县中心出发',selected?.length?selected.length+' 个地点':''].filter(Boolean).join(' · '):selected?.length?`已带来 ${selected.length} 处 · 选好省、市、区就能看见`:'选好省、市、区，具体去哪些地方可以先空着';
 /* 地点块底下那行：现在到底从哪儿出发，一行说清；没挑过就说按区县中心估。 */
const originState=$('builder-origin-state'),pickLink=$('builder-pick-places');
if(originState)originState.textContent=originPlace()
  ?`出发地：${originPlace().name.replace(/^示例·/,'')}`
  :hasRegion?`出发地：${region.district.name||'区县'}中心（估）`
  :builder.cityOnly?`出发地：${builder.cityOnly}这几处的中心（估）`
  :'';
if(pickLink)pickLink.textContent=originPlace()?'换一个出发地点':'挑出发地点（可选）';
 /* 同行人：一个人去是默认答案，但这枚默认值不写在脸上 —— 人没点过这一行，
    摘要就空着，右侧也只是「＋」；点了、勾了人，才按真实选择说话。 */
 $('builder-people-summary').textContent=builder.companions.length?builder.companions.map(p=>p.name).join('、'):(state.view==='edit'||builder.peopleTouched)?'独自出行':'';
 /* 右侧那枚小字只说「这一趟你定过了」。时间和同行人都不预填了，
    人没碰过的就保持「＋」，别让默认值冒领一个「已选」。 */
 document.querySelectorAll('[data-builder]').forEach(b=>{
  const kind=b.dataset.builder;
  const ready=kind==='time'?(state.view==='edit'||timeOk):kind==='places'?covered:(state.view==='edit'||builder.companions.length>0||builder.peopleTouched);
  b.dataset.complete=String(ready);
  /* 摊在页面上时这枚说的是「填了没」（＋ 会让人以为还得点开），
     编排页里那三行仍是入口，保持「已选 / ＋」。 */
  b.querySelector('.builder-module-state').innerHTML=ready?'已选':(b.closest('#builder-inline')?'待填':uiIcon('add'));
 });
 if(!builder.busy&&!$('builder-status').dataset.calendar)$('builder-status').textContent='';
 paintInlineMarks();
}
function holdInPanel(node){builder.nodes.push({node,parent:node.parentNode,next:node.nextSibling});$('builder-dialog-body').append(node);}
/* 把搬进弹窗的编辑器送回各自原来的位置（不关弹窗的版本给向导换步用）。 */
function releasePanelNodes(){for(const {node,parent,next} of builder.nodes){if(next?.parentNode===parent)parent.insertBefore(node,next);else parent.append(node);}builder.nodes=[];}
function closeBuilderPanel(){
 $('builder-dialog').close();document.querySelector('.create-location').hidden=false;releasePanelNodes();
 /* 那枚「从哪个市、哪个区出门」是这一步临时改的写头，回到创建页要还回去。 */
 const legend=document.querySelector('.create-location legend');
 if(legend)legend.textContent='活动区域';
 $('pick-area').hidden=true;builder.panel=null;builder.autoStart=false;builder.wizard=false;delete document.body.dataset.builderStart;$('builder-dialog-body').innerHTML='';updateBuilder();
 $('builder-steps').hidden=true;$('builder-back').hidden=true;
}
function builderDates(){
 const selection=dateCalendar.get(),days=dayOffset(selection.date,selection.endDate);
 const start=planMinute($('start-time').value),end=planMinute($('end-time').value);
 if(start===null||end===null||days*1440+end-start<120||(days===0&&end-start>900))throw Error('单日出行需为 2～15 小时，请调整起止时间');
 return {...selection,startTime:$('start-time').value,endTime:$('end-time').value};
}
async function collectBuilderRequest(){
 /* 从灵感「去定这几天」过来、这一批有城没有省市区：不再问出发地。
     这几处就在那座城里，出发参考点由服务端按这批地方的坐标取（见 server.js 的 originSelection==='city'）。
     让他为了 4 个已经挑好的地方再点三个下拉，是把「刷到什么」这件事降级成一张登记表。 */
 if(builder.cityOnly){
  return {...draftRequest,...builderDates(),originSelection:'city',city:builder.cityOnly,origin:null,region:null,startFromOrigin:false,budget:null,returnHome:false,maxDistanceKm:Number($('max-distance').value)||10,transport:draftRequest?.transport||'transit',companions:builder.companions.map(({id,name,kind})=>({id,name,kind}))};
 }
 await ensureRegionOrigin();
 return {...draftRequest,...builderDates(),originSelection:state.origin.approximate?'region':'place',origin:state.origin,budget:null,returnHome:false,maxDistanceKm:Number($('max-distance').value)||10,region:currentRegion(),transport:draftRequest?.transport||'transit',city:$('city').value,companions:builder.companions.map(({id,name,kind})=>({id,name,kind}))};
}
async function openBuilderPanel(kind){
 if(builder.busy||directTimeBusy||entryBusy)return;
 /* 「安排一次出发」页走连续向导：弹窗不关，一步保存完直接翻到下一步（见 showWizardStep）。
    编辑行程那侧仍是老样子：开一次、存一次、关一次。 */
 if(state.view!=='edit'){
   /* 从灵感定完日子过来的（autoStart）只问「从哪儿出发」这一件：
      日子和几处地方都已经在他手上，再把「时间 / 地点 / 同行人」三枚摆出来，
      等于让他把刚做完的两件事再做一遍。 */
   builder.returnView='plan';builder.wizard=true;$('builder-steps').hidden=Boolean(builder.autoStart);$('builder-back').hidden=true;
   await showWizardStep(kind);
   $('builder-dialog').showModal();
   return;
 }
 builder.wizard=false;$('builder-steps').hidden=true;$('builder-back').hidden=true;
 if(state.view==='edit'){
   draftRequest=structuredClone(state.plan.request);chosenPlaces=selectedPlanPlaces(state.plan);builder.companions=state.plan.request.companions||[];
 }
 builder.returnView=state.view;builder.panel=kind;builder.nodes=[];
 $('builder-dialog').dataset.panel=kind==='places'?'region':kind;$('builder-dialog-title').textContent={time:'什么时候出发',places:'在哪里玩',people:'和谁一起出发'}[kind];$('builder-dialog-error').textContent='';$('builder-save').textContent={time:'保存时间',places:'保存地区',people:'保存同行人'}[kind];$('builder-dialog-footer').hidden=false;$('builder-skip').hidden=kind!=='places';
 /* 从素材库定完日子过来、只差地区：这一步的下一步就是建行程，
   按钮写成那件事的名字，跳过也收起来 ——「直接进入编排」在这里会撞上「还没选地区」。 */
 if(kind==='places'&&builder.autoStart){
   $('builder-dialog-title').textContent='从哪儿出发';
   $('builder-save').textContent='下一步';
   $('builder-skip').hidden=true;
   /* 页面上那行提示还写着「点『地点』…」：面板已经自己开着了，这句得跟着改。 */
   updateBuilder();
 }$('builder-dialog-body').innerHTML='';
 if(kind==='time')holdInPanel(document.querySelector('.create-time'));
 if(kind==='places')holdInPanel(document.querySelector('.create-location'));
 if(kind==='people'){
  $('builder-dialog-body').innerHTML='<p class="field-hint">这一趟的同行人：从关系档案里选，临时加的人也在下面。</p>';
  holdInPanel(ensurePeopleHost());
 }
 $('builder-dialog').showModal();
 if(kind==='people')await loadPeople();
}
/* 「安排一次出发」的连续向导：弹窗开着直接换步，不关不再开。
   换步前先把手头编辑器送回原位，再搬新的一步进来 —— 搬运机制和弹窗共用。 */
async function showWizardStep(kind){
 /* 离开时间步时把日历里已选的日子落定（和「保存」同一套校验），校验不过就留在原地。 */
 if(builder.panel==='time'&&kind!=='time'&&dateCalendar.state().dates.length){
   try{builderDates();builder.timeReady=true;}catch(e){$('builder-dialog-error').textContent=e.message;return;}
 }
 const locationPanel=document.querySelector('.create-location');
 locationPanel.hidden=false;$('pick-area').hidden=true;$('builder-dialog-footer').hidden=false;
 releasePanelNodes();builder.panel=kind;
 $('builder-dialog').dataset.panel=kind==='places'?'region':kind;
 $('builder-dialog-title').textContent={time:'什么时候出发',places:'在哪里玩',people:'和谁一起出发'}[kind];
 $('builder-dialog-error').textContent='';$('builder-save').disabled=false;
 $('builder-save').textContent={time:timeStepLabel(),places:'保存地区',people:uiName('arrange')}[kind];
 $('builder-skip').hidden=kind!=='places'||builder.autoStart;
 /* 只问「从哪儿出发」时没有上一步可退 —— 前面的日子和地点是他在灵感页定的。 */
 $('builder-back').hidden=kind==='time'||Boolean(builder.autoStart);
 /* 从素材库定完日子过来、只差地区：这一步的下一步就是建行程。 */
 if(kind==='places'&&builder.autoStart){
   $('builder-dialog-title').textContent='从哪儿出发';
   $('builder-save').textContent=uiName('arrange');
   /* 这一块原本写着「活动区域」，那是「去哪里玩」的说法；
      这趟他玩哪儿已经定了，问的是从哪一片出门。 */
   const legend=locationPanel.querySelector('legend');
   if(legend)legend.textContent='出发的市和区';
   updateBuilder();
 }
 /* 走过这一步就算答过：再回到前面补日期/地区时，不会又被人领着走一遍。 */
 if(kind==='places')builder.placesDone=true;
 document.querySelectorAll('#builder-steps button').forEach(b=>{
   const step=b.dataset.step,done=step==='time'?timePicked():step==='places'?(builder.placesDone&&(regionReady()||Boolean(builder.cityOnly))):(builder.peopleTouched||builder.companions.length>0);
   b.dataset.current=String(step===kind);b.dataset.done=String(done&&step!==kind);
 });
 $('builder-dialog-body').innerHTML='';
 /* 只问地区这一句时，先把他已经带过来的东西说清：
    不然这一问看着像从头再来一遍（11-17 用户：「都选好计划了怎么还要选地点」）。 */
 if(kind==='places'&&builder.autoStart&&chosenPlaces.length){
  const days=dateCalendar.state().dates||[];
  const when=days.length?days.map(d=>d.slice(5).replace('-','/')).join('、'):'';
  const lead=document.createElement('p');
  lead.className='field-hint';
  lead.textContent=`${when?when+' · ':''}这 ${chosenPlaces.length} 处已经带上，只差从哪儿出门。`;
  $('builder-dialog-body').append(lead);
 }
 if(kind==='time')holdInPanel(document.querySelector('.create-time'));
 if(kind==='places')holdInPanel(locationPanel);
 if(kind==='people'){
  $('builder-dialog-body').replaceChildren();
  holdInPanel(ensurePeopleHost());
  await loadPeople();
 }
}
/* 档案里的人 + 这一趟临时加的人，同一张列表。临时的人排在最前面：
   刚加完就在眼前，不用往下找。它在档案里没有编号，所以带一枚「移出」。
   档案里的人按类型收成可折叠的几组（朋友 / 伴侣 / 家人 / 同事·同学 / 群体 / 其他），
   组标题那一行只有类型名和人数 —— 档案多了也不会把底栏顶出去。
   勾选状态不放在 DOM 里当唯一真相：折叠起来的组里那些勾，重画时靠 builder.companions 认领。 */
function peopleGroupKey(person){
 if(person.kind==='group')return 'group';
 const hit=CONTACT_TYPES.find(type=>!type.temp&&type.key!=='group'&&type.icon===person.icon);
 return hit?hit.key:'other';
}
function paintPeopleList(openGroup=null){
 const box=$('builder-people-list');if(!box)return;
 const items=builder.peopleItems||[];
 const snapshots=unlistedCompanions(items,builder.companions);
 const row=person=>{
  const temp=String(person.id).startsWith('temp:');
  const hint=temp?'临时 · 只这一趟':person.snapshot?'行程中记录的同行人':`${person.kind==='group'?'群体':'个人'} · ${person.relation||'关系档案'}`;
  return `<label class="companion-option${temp?' is-temp':''}"><input type="checkbox" data-companion="${esc(person.id)}" data-name="${esc(person.name)}" data-kind="${esc(person.kind)}"${temp?' data-temp="true"':''} ${builder.companions.some(c=>c.id===person.id)?'checked':''}><span><strong>${esc(person.name)}</strong><small>${esc(hint)}</small></span>${temp?`<button type="button" class="builder-contact-drop" data-drop-companion="${esc(person.id)}" aria-label="把 ${esc(person.name)} 移出这一趟">移出</button>`:''}</label>`;
 };
 /* 「独自出行」永远在第一位，谁都没勾时它就是勾着的 ——
    一个人出门也是要选的事，不能靠「什么都没选」暗示。 */
 const solo=`<label class="companion-option is-solo"><input type="checkbox" id="builder-solo" ${builder.companions.length?'':'checked'}><span><strong>独自出行</strong></span></label>`;
 const groups=CONTACT_TYPES.filter(type=>!type.temp).map(type=>({type,people:items.filter(person=>peopleGroupKey(person)===type.key)})).filter(group=>group.people.length);
 /* 用户把哪几组摊开了就照旧摊着；第一次进来时只摊开「里面有人被勾上」的组。
    一组都不摊会让人以为档案是空的，所以退一步先把第一组摊开。 */
 const shown=[...box.querySelectorAll('.people-group')];
 const open=shown.length?new Set(shown.filter(group=>group.open).map(group=>group.dataset.group)):new Set(groups.filter(group=>group.people.some(person=>builder.companions.some(c=>c.id===person.id))).map(group=>group.type.key));
 if(openGroup)open.add(openGroup);
 if(!open.size&&groups.length)open.add(groups[0].type.key);
 const groupHtml=group=>{const picked=group.people.filter(person=>builder.companions.some(c=>c.id===person.id)).length;return `<details class="people-group" data-group="${group.type.key}"${open.has(group.type.key)?' open':''}><summary><span class="people-group-name">${esc(group.type.label)}</span><span class="people-group-count${picked?' is-picked':''}">${picked?`已选 ${picked} / ${group.people.length}`:group.people.length}</span>${uiIcon('forward','ui-disclosure')}</summary><div class="people-group-body">${group.people.map(row).join('')}</div></details>`;};
 const parts=[solo,...snapshots.map(row)];
 if(groups.length)parts.push(groups.map(groupHtml).join(''));
 else if(!snapshots.length)parts.push(`<p class="builder-empty">${Boolean($('builder-contact-open'))?'还没有保存的同行人。':'这趟还没有同行人。'}</p>`);
 box.innerHTML=parts.join('');
}
/* 这一步选了什么：勾了人或留着「独自出行」都算有答案。 */
function peoplePicked(){
 const list=$('builder-people-list');
 if(list)return Boolean(list.querySelector('[data-companion]:checked')||list.querySelector('#builder-solo')?.checked);
 return builder.companions.length>0;
}
/* 还差哪一步。done 传「正在保存的那一步」，它自己不算缺。
   只有时间和地点是必答的：同行人不预填，人没点过就当一个人，不占一步；
   想加人，从步骤条或首页那一行随时能进去。全部答过返回 null —— 直接建行程。 */
function nextWizardStep(done=null){
 if(done!=='time'&&!timePicked())return 'time';
 if(done!=='places'&&(!builder.placesDone||!regionReady()))return 'places';
 return null;
}
/* 时间那一步的主按钮写的是「下一步去哪」，不是固定「去选地点」：
   地点已经定过、只差建行程时，还写去选地点就是骗人。 */
function timeStepLabel(){
 return nextWizardStep('time')==='places'?'下一步，选地点':uiName('arrange');
}
/* 把勾选状态收进 builder.companions。列表一重画就读它，
   所以勾完人再去「创建联系人」，先前勾的那几位不能丢。 */
function collectPeople(){
 const list=$('builder-people-list');
 if(!list?.querySelector('#builder-solo'))return builder.companions;
 builder.companions=[...list.querySelectorAll('[data-companion]:checked')].map(box=>({id:box.dataset.companion,name:box.dataset.name,kind:box.dataset.kind}));
 return builder.companions;
}
function paintContactHint(){
 const hint=$('builder-contact-hint'),type=$('builder-contact-type')?.value;
 if(hint)hint.textContent=isTempContact(type)?'只跟着这一趟：不写进关系档案，行程结束后不会再出现。':'同时会在 个人 → 关系档案 里留一份，以后建行程都能勾到。';
}
function shortName(name){const chars=Array.from(name||'');return chars.length>8?chars.slice(0,7).join('')+'…':name;}
function syncContactSaving(){
 const busy=Boolean(contactSave),form=$('builder-contact-form');
 form?.querySelectorAll('input,select,button').forEach(el=>el.disabled=busy);
 if(form)form.setAttribute('aria-busy',String(busy));
 const list=$('builder-people-list');if(list)list.inert=busy;
 if(builder.panel==='people')$('builder-save').disabled=busy||builder.busy;
 paintInlineMarks();
}
function canFinishPeople(){
 if(contactSave)return false;
 if(!$('builder-contact-form')?.hidden&&$('builder-contact-name')?.value.trim()){
   $('builder-contact-error').textContent='这个名字还没加入，请选择加入或放弃。';
   $('builder-contact-cancel').textContent='放弃';
   $('builder-contact-form').scrollIntoView({block:'nearest'});
   return false;
 }
 return true;
}
function resetContactForm(){
 const form=$('builder-contact-form');if(!form)return;
 contactRetry=null;$('builder-contact-cancel').textContent='收起';
 form.hidden=true;$('builder-contact-name').value='';$('builder-contact-error').textContent='';
 $('builder-contact-open').hidden=false;
 $('builder-contact-type').value='friend';paintContactHint();
}
async function addBuilderContact(){
 if(contactSave||builder.busy)return;
 const name=$('builder-contact-name')?.value.trim()||'',type=$('builder-contact-type')?.value;
 const error=$('builder-contact-error');if(error)error.textContent='';
 try{
  /* 同名的不许再加一遍：档案里躺着一个「小王」、这趟又冒出一个，列表上两行一样的人，
     勾哪个都像勾了同一个。 */
  collectPeople();
  builder.peopleTouched=true;
  const taken=new Set([...(builder.peopleItems||[]).map(p=>p.name),...builder.companions.map(c=>c.name)]);
  if(name&&taken.has(name))throw new Error(`已经有「${name}」了，直接勾上那一行就行`);
  if(isTempContact(type)){
   const person=tempCompanion(name);
   builder.companions.push(person);
   paintPeopleList();paintWizardMarks();resetContactForm();
   return;
  }
  const body=contactProfile({name,type});
  const data=JSON.stringify(body);
  if(contactRetry?.data!==data)contactRetry={data,id:crypto.randomUUID()};
  const operation={name,version:builderVersion,id:contactRetry.id};
  contactSave=operation;syncContactSaving();
  try{
   const saved=await api('/api/relationships',{method:'POST',headers:{'content-type':'application/json','x-rwx-create-id':operation.id},body:data});
   if(contactSave!==operation||operation.version!==builderVersion)return;
   builder.peopleItems=[saved,...(builder.peopleItems||[]).filter(p=>p.id!==saved.id)];
   if(!builder.companions.some(c=>c.id===saved.id))builder.companions.push({id:saved.id,name:saved.name,kind:saved.kind});
   paintPeopleList(peopleGroupKey(saved));paintWizardMarks();resetContactForm();updateBuilder();
  }catch(e){
   if(contactSave===operation&&error)error.textContent=e.message+'，请重试。';
  }finally{if(contactSave===operation){contactSave=null;syncContactSaving();}}
 }catch(e){if(error)error.textContent=e.message;}
}
document.addEventListener('input',e=>{
 if(e.target.id!=='builder-contact-name')return;
 $('builder-contact-cancel').textContent=e.target.value.trim()?'放弃':'收起';
 $('builder-contact-error').textContent='';
});
/* 步骤条上「走过的步」：加完人、选完日子都要重算一次，否则同行人那格还是灰的。 */
function paintWizardMarks(){
 const kind=builder.panel;
 document.querySelectorAll('#builder-steps button').forEach(b=>{
   const step=b.dataset.step,done=step==='time'?timePicked():step==='places'?(builder.placesDone&&(regionReady()||Boolean(builder.cityOnly))):(builder.peopleTouched||builder.companions.length>0);
   b.dataset.current=String(step===kind);b.dataset.done=String(done&&step!==kind);
 });
}
document.addEventListener('click',event=>{
 if(!event.target.closest('#builder-people-host'))return;
 if(event.target.closest('#builder-contact-open')){
   const form=$('builder-contact-form');form.hidden=false;$('builder-contact-open').hidden=true;paintContactHint();
   $('builder-contact-name')?.focus();
   /* 窄屏上表单比列表高，开出来要能看见底下那枚「加入这一趟」——
      不滚的话，按钮正好落在可视区外面。 */
   form.scrollIntoView({block:'nearest'});
   return;
 }
 if(event.target.closest('#builder-contact-cancel')){resetContactForm();return;}
 const drop=event.target.closest('[data-drop-companion]');
 if(drop){event.preventDefault();collectPeople();builder.peopleTouched=true;builder.companions=builder.companions.filter(c=>c.id!==drop.dataset.dropCompanion);paintPeopleList();paintWizardMarks();}
});
document.addEventListener('submit',event=>{
 if(event.target.id!=='builder-contact-form')return;
 event.preventDefault();event.stopPropagation();addBuilderContact();
});
document.addEventListener('change',event=>{
 if(!event.target.closest('#builder-people-host'))return;
 if(event.target.id==='builder-contact-type'){paintContactHint();return;}
 const list=$('builder-people-list');
 if(!list||!event.target.closest('#builder-people-list'))return;
 const solo=list.querySelector('#builder-solo');
 if(!solo)return;
 /* 人真在这一步动过手才留痕：只是进来看看又关掉，摘要仍旧一个字都不说。 */
 builder.peopleTouched=true;
 /* 「独自出行」和具体的人是同一件事的两个答案，只能有一个。
     勾了人就把独自放开；一个都没勾，就回到独自 —— 不留「谁也没选」这种含糊状态。 */
 if(event.target.id==='builder-solo'){
   if(solo.checked)list.querySelectorAll('[data-companion]').forEach(box=>{box.checked=false;});
   else solo.checked=true; /* 一个人都不选就没有答案了：点一下勾回来 */
 }else solo.checked=![...list.querySelectorAll('[data-companion]')].some(box=>box.checked);
 /* 组标题上的人数：勾了人就是「已选 1 / 2」，收起这组也看得出里面有谁被选。 */
 for(const group of list.querySelectorAll('.people-group')){
   const all=group.querySelectorAll('[data-companion]').length,picked=group.querySelectorAll('[data-companion]:checked').length;
   const badge=group.querySelector('.people-group-count');
   if(badge){badge.textContent=picked?`已选 ${picked} / ${all}`:String(all);badge.classList.toggle('is-picked',picked>0);}
 }
 collectPeople();paintWizardMarks();updateBuilder();
});
async function showBuilderMap(){
 if(!regionReady())throw Error('请先选择省、市、区');
 /* 没挑过就是区县参考中心；挑过的那一处 keep 着（见 ensureRegionOrigin）。 */
 await ensureRegionOrigin();
 const region=currentRegion();
 draftRequest={...(draftRequest||{}),city:region.city.name,region,origin:state.origin,date:$('date').value||'',maxDistanceKm:Number($('max-distance').value)||10};
 const locationPanel=document.querySelector('.create-location');locationPanel.hidden=true;
 if(!builder.nodes.some(x=>x.node===$('pick-area')))holdInPanel($('pick-area'));
 $('pick-area').hidden=false;$('builder-dialog-footer').hidden=true;$('builder-dialog').dataset.panel='places';
 /* 标题里带上这一区：这一页的搜索与出发点都锁在选好的区县里，得让人看得见锁在哪。
    改地区不在这儿做 —— 那是「地点」那一步的事，关掉这张地图就回去了。 */
 $('builder-dialog-title').textContent=region.district.name?'从哪儿出发 · '+region.district.name:'从哪儿出发';
 renderPicks();
}
async function saveBuilderPanel(){
 if(builder.busy||builder.panel==='people'&&!canFinishPeople())return;builder.busy=true;$('builder-dialog-error').textContent='';$('builder-save').disabled=true;
 try{
  if(builder.panel==='places'&&!document.querySelector('.create-location').hidden){
   /* 从素材库定完日子过来、只差地区：定好这一处就建行程。
      同行人那一步不再顺手领一遍 —— 人没点过就是一个人，不拿默认值占一步。
      要加人，进去之后点那一行随时能加。 */
   if(!regionReady())throw Error('请先选择省、市、区');
   if(builder.autoStart){await createItinerary();return;}
   /* 地区这一步存完就去下一步；地图（挑出发地）是「地点」块里那枚按钮的事，
      不再从「保存」一路带进地图。 */
   if(builder.wizard){
    const next=nextWizardStep('places');
    if(!next){await createItinerary();return;}
    await showWizardStep(next);return;
   }
  }
  if(builder.panel==='time'){
   builderDates();builder.timeReady=true;
   if(builder.wizard){
    /* 只去还差的那一步；三步都答过了就这里直接建，不再把人领着重走一遍。 */
    const next=nextWizardStep('time');
    if(!next){await createItinerary();return;}
    await showWizardStep(next);return;
   }
  }
  if(builder.panel==='people'){if(!$('builder-people-list')?.querySelector('#builder-solo'))throw Error('同行人尚未读取，请重试');collectPeople();}
  if(builder.returnView==='edit'){
   const request=builder.panel==='places'?await collectBuilderRequest():{...state.plan.request,...builderDates(),companions:builder.companions.map(({id,name,kind})=>({id,name,kind}))};let selected=chosenPlaces.map(p=>({...p}));
   state.plan.stops.forEach((s,i)=>{if(s.place.category==='lodging')selected.splice(Math.min(i,selected.length),0,s.place);});
   const next=await api('/api/plans/'+state.plan.id+'/edit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'configure',version:state.plan.version,value:{...request,selectedPlaces:selected}})});
   closeBuilderPanel();render(next,false);
  }else if(builder.wizard){
   /* 向导里最后一步的「进入行程编排」：同行人已收下，缺什么就翻回哪一步去补 ——
      但只补真正缺的；前面已经答过的步不再领着重走一遍。 */
   if(builder.panel==='people'){
    const next=nextWizardStep('people');
    if(next){
     await showWizardStep(next);
     $('builder-dialog-error').textContent={time:'先选好出行日期',places:'先选好省、市、区'}[next]||'';
     return;
    }
    await createItinerary();return;
   }
   /* 地图上点「完成地点选择」/「先不选，下一步」走到这里：收下这一轮的选择，
      只翻到还差的那一步；日期和同行人都答过了就直接建。 */
   if(state.origin)draftRequest=await collectBuilderRequest();
   const next=nextWizardStep('places');
   if(!next){await createItinerary();return;}
   await showWizardStep(next);
   /* 从地点直接翻回时间那一步时，得说一句为什么 —— 不然像被莫名送回去了。 */
   if(next==='time')$('builder-dialog-error').textContent='先选好出行日期';
  }else{
   if(state.origin)draftRequest=await collectBuilderRequest();
   closeBuilderPanel();
  }
 }catch(e){$('builder-dialog-error').textContent=e.message;}finally{builder.busy=false;$('builder-save').disabled=false;updateBuilder();}
}
$('builder-inline').addEventListener('click',event=>{
 if(!event.target.closest('#builder-pick-places'))return;
 openPlanPicker();
});
document.querySelectorAll('[data-builder]').forEach(b=>b.addEventListener('click',()=>openBuilderPanel(b.dataset.builder)));
$('builder-save').addEventListener('click',saveBuilderPanel);
/* 向导的步骤条与「上一步」：点哪步翻哪步；地图开着时「上一步」先回省市区那一格。 */
document.querySelectorAll('#builder-steps button').forEach(b=>b.addEventListener('click',()=>{if(!builder.busy&&b.dataset.step!==builder.panel)showWizardStep(b.dataset.step);}));
$('builder-back').addEventListener('click',()=>{
 if(builder.busy)return;
 if(builder.panel==='places'&&document.querySelector('.create-location').hidden){
  const locationPanel=document.querySelector('.create-location');locationPanel.hidden=false;$('pick-area').hidden=true;$('builder-dialog-footer').hidden=false;$('builder-dialog').dataset.panel='region';$('builder-dialog-title').textContent='在哪里玩';
  return;
 }
 if(builder.panel==='places')showWizardStep('time');else if(builder.panel==='people')showWizardStep('places');
});
$('builder-close').addEventListener('click',()=>{if(builder.busy)return;document.querySelector('.create-location').hidden=false;closeBuilderPanel();if(state.view==='edit')render(state.plan,false);});
$('builder-dialog').addEventListener('cancel',e=>{e.preventDefault();$('builder-close').click();});
// 从「地点」面板跳过具体地点、或从计划页点「进入行程编排」，都走这里：校验区域与时间 → 建草稿 → 直接进编排页。
async function createItinerary(){
 const openVersion=planOpenVersion,version=builderVersion;
 const current=()=>version===builderVersion&&openVersion===planOpenVersion;
 let request;
 try{request=await collectBuilderRequest();}catch(error){if(current())throw error;return;}
 if(!current())return;
 draftRequest=request;
 const resume=builder.planId&&builder.planId===state.plan?.id,selected=[...chosenPlaces];
 /* 只能建「今天及以后」的行程。日历已经把过去的日子禁掉了，这里再拦一道：
    页面在 23:59 选好、00:01 才点确定时，日历画格子时还是"昨天可选"。 */
 const now=beijingToday(),startDay=String(draftRequest.date||'');
 if(!resume&&startDay&&startDay<now)throw Error(`出发日 ${startDay.slice(5).replace('-','/')} 已经过去了，请从今天（${now.slice(5).replace('-','/')}）起安排`);
 if(resume)state.plan.stops.forEach((s,i)=>{if(s.place.category==='lodging')selected.splice(Math.min(i,selected.length),0,s.place);});
 // 一律带 selectionMethod:'explicit'：地点为空就建一张空行程 —— 绝不替用户挑地点。
 //（以前不带这个字段时，服务端会按类别去附近各挑一个塞进去，用户没选却凭空多出一个咖啡店。）
 /* 从素材库「挑一天」定完日子过来的：这几天一起报上去，让服务端把这几处直接排进当天，
    而不是先堆进「待安排」。他只差出发地，没打算在这儿再摆一遍顺序。 */
 const seedDays=!resume&&inspirationDayPending?tripDates(draftRequest):[];
 const fresh={...draftRequest,selectionMethod:'explicit',selectedPlaces:selected,isDraft:true,workspaceMode:true,...(seedDays.length?{seedDays}:{}),
  ...(seedDays.length&&inspirationDayPending.outingBrief?.length&&inspirationDayPending.date===seedDays[0]&&
    selected.length&&selected.every(item=>inspirationDayPending.cards.some(card=>card.id&&card.id===item.id))?{outingBrief:inspirationDayPending.outingBrief}:{})};
 const body=JSON.stringify(resume?{type:'configure',version:state.plan.version,value:{...draftRequest,selectedPlaces:selected}}:fresh);
 if(!resume&&createRetry?.body!==body)createRetry={body,id:crypto.randomUUID()};
 let next;
 try{
   next=await api(resume?'/api/plans/'+builder.planId+'/edit':'/api/plan',{method:'POST',headers:{'content-type':'application/json',...(!resume?{'x-rwx-create-id':createRetry.id}:{})},body});
 }catch(error){if(current())throw error;return;}
 if(!current()){
   if(!resume&&next.id){try{sessionStorage.setItem('rwx.unopenedPlan',next.id);}catch{}}
   if(state.view==='trips'&&!showDeletedPlans)loadTrips();
   return;
 }
 createRetry=null;
 state.run=null;state.entries={};state.selectedPlaceId=null;document.body.classList.remove('has-run','editing');$('result-area').classList.remove('plan-locked');
 if($('builder-dialog').open)closeBuilderPanel();
 render(next,false);showView('edit');
  /* 这一趟是从素材库那天点过来的：把这几天留在「挑一天」上，
    人一回去就能接着划卡，不用再把同样的日期挑第二遍。
    存整串日子而不是出发日 —— 回来要按这几天分，只给一天就全堆进第一天了。 */
 if(inspirationDayPending&&next?.id&&next?.request?.date){
  const dates=tripDates(next.request);
  try{sessionStorage.setItem('date-agent-insp-day',JSON.stringify({dates:dates.length?dates:[next.request.date]}));}catch{}
  const keys=confirmedInspirationCards(inspirationDayPending,next);
  if(keys.length)window.dispatchEvent(new CustomEvent('inspiration-new-plan-created',{detail:{keys}}));
 }
 inspirationDayPending=null;
}
$('builder-next').addEventListener('click',()=>inlineAdvance());
$('builder-back-step').addEventListener('click',()=>{
 if(builder.busy)return;
 if(builder.inlineStep==='people')paintInlineStep('places');
 else if(builder.inlineStep==='places')paintInlineStep('time');
});
/* 步骤条：点哪一步翻哪一步，前后都行 —— 答案都还在，翻回去改不会丢。 */
document.querySelectorAll('#builder-inline-steps button').forEach(b=>b.addEventListener('click',()=>{
 if(!builder.busy&&b.dataset.step!==builder.inlineStep)paintInlineStep(b.dataset.step);
}));
$('builder-skip').addEventListener('click',async()=>{
 if(builder.busy)return;builder.busy=true;$('builder-skip').disabled=true;$('builder-dialog-error').textContent='';
 /* 不选地点也不是直接建行程：跳到还差的那一步；三步都答过了才建。 */
 try{const next=nextWizardStep('places');if(next)await showWizardStep(next);else await createItinerary();}catch(e){$('builder-dialog-error').textContent=e.message;}finally{builder.busy=false;$('builder-skip').disabled=false;}
});
$('date').addEventListener('change',()=>{if($('trip-end-date').value<$('date').value)$('trip-end-date').value=$('date').value;});
function tripExtrasHtml(plan){return `<section class="trip-extras"><div class="trip-extra-heading"><div><h2>住宿与其他安排</h2><p>需要过夜时，把住宿加入行程顺序。</p></div><button type="button" data-add-lodging>${uiIcon('add')}添加住宿</button></div><label for="trip-notes">出行备注 <span>选填</span></label><textarea id="trip-notes" maxlength="2000" placeholder="预约要求、集合说明、行李或其他需求">${esc(plan.request.notes||'')}</textarea><button type="button" data-save-trip-note class="text-link">保存备注</button></section>`;}
function lodgingStopHtml(stop,index){return `<article class="route-item lodging-item"><div class="lodging-title"><span>${String(index+1).padStart(2,'0')} · 住宿</span><h2>${placeName(stop.place.name)}</h2><button type="button" data-edit-lodging="${index}">编辑住宿</button><button type="button" data-edit="remove" data-index="${index}">移除</button></div><p>${esc(stop.place.checkIn)} ${esc(stop.place.checkInTime||'18:00')} 入住<br>${esc(stop.place.checkOut)} ${esc(stop.place.checkOutTime||'09:00')} 退房</p>${stop.place.address?`<p>${esc(stop.place.address)}</p>`:''}${legEditorHtml(stop.travel,index,index?'从上一站':'从出发地')}<p>${esc(stop.place.note||'')}</p><div class="inline-order-actions"><button type="button" data-edit="move" data-index="${index}" data-value="${index-1}" ${index===0?'disabled':''}>上移</button><button type="button" data-edit="move" data-index="${index}" data-value="${index+1}" ${index===state.plan.stops.length-1?'disabled':''}>下移</button></div></article>`;}
function openLodging(index=null){
 builder.lodgingIndex=index;
 const f=$('lodging-form'),req=state.plan.request;f.reset();
 f.elements.checkIn.value=req.date;f.elements.checkOut.value=tripDate(req.date,1);
 f.elements.index.innerHTML=state.plan.stops.map((s,i)=>`<option value="${i}">在 ${placeName(s.place.name)} 之前</option>`).join('')+`<option value="${state.plan.stops.length}" selected>放在最后</option>`;
 if(index!==null){const p=state.plan.stops[index].place;for(const key of ['name','address','checkIn','checkOut','checkInTime','checkOutTime','note'])f.elements[key].value=p[key]||'';f.elements.index.value=String(index);f.elements.index.disabled=true;const minutes=state.plan.stops[index].travel;f.elements.travelBefore.value=minutes.source==='user'?minutes.minutes:'';}else f.elements.index.disabled=false;
 $('lodging-heading').textContent=index===null?'添加住宿':'编辑住宿';
 f.elements.index.closest('label').hidden=index!==null;f.querySelector('[type=submit]').textContent=index===null?'加入住宿':'保存住宿';
 $('lodging-error').textContent=tripDays(req)===1?'当前是单日行程，请先在顶部“时间”中延长结束日期。':'';$('lodging-dialog').showModal();
}
$('lodging-close').addEventListener('click',()=>$('lodging-dialog').close());
$('lodging-form').addEventListener('submit',async e=>{
 e.preventDefault();if(builder.busy)return;builder.busy=true;const b=e.target.querySelector('[type=submit]');b.disabled=true;
 try{const value=Object.fromEntries(new FormData(e.target));const next=await api('/api/plans/'+state.plan.id+'/edit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:builder.lodgingIndex===null?'addLodging':'editLodging',index:builder.lodgingIndex??Number(value.index),value,travelBefore:value.travelBefore,version:state.plan.version})});$('lodging-dialog').close();render(next,false);}
 catch(error){$('lodging-error').textContent=error.message;}finally{builder.busy=false;b.disabled=false;}
});

function selectedPlanPlaces(plan){return plan.workspace?[...plan.workspace.pool,...plan.workspace.days.flatMap(d=>d.items)].filter(p=>!['lodging','journey'].includes(p.category)):plan.stops.filter(s=>!['lodging','journey'].includes(s.place.category)).map(s=>({...s.place,duration:s.duration}));}

