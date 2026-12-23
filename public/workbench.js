import {bindDayDrag} from './wb-day-drag.js';
import {mark,week,idea,summary,duration,distance,peek} from './wb-editor.js';
import {openPlanInvite} from './plan-invite.js';
import {uiIcon,uiName,uiAction} from './navigation.js';
import {createPacking} from './packing.js';
import {unlistedCompanions} from './contact-types.js';
import {tripDate,tripDays,localClock,dayOffset,tripDates} from './trip.js';
import {createJourneyMap} from './journey-map.js';
import {createJourneyMode} from './journey-mode.js';
import {lockLevel,lockLabel,LOCK_LEVELS} from './anchors.js';
import {filmMark,filmShotLine,besideLine} from './film.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={walking:'步行',bicycling:'骑行',driving:'驾车',transit:'公交',taxi:'打车'};
const icon=uiIcon;
// 高德返回的 address 只有街道地址，不含省市；把省/市/区补在前面，便于跨省同名地点辨识。
const placeWhere=p=>{const parts=[p.province,p.city,p.district].filter(Boolean),detail=String(p.address||'').trim();return [...parts.filter((part,i)=>part!==parts[i-1]&&!detail.includes(part)),detail].filter(Boolean).join(' · ')||'地址待核实';};
function initialWorkspace(plan){return plan.workspace||{pool:[],days:tripDates(plan.request).map(date=>({date,note:'',companions:null,startTime:plan.request.startTime,endTime:plan.request.endTime,items:plan.stops.filter(s=>(s.place.dayOffset??dayOffset(plan.request.date,s.date||plan.request.date))===dayOffset(plan.request.date,date)).map(s=>({...s.place,duration:s.duration}))}))};}
function dateCaption(from,to){
 const start=String(from).split('-').map(Number),end=String(to).split('-').map(Number);
 const year=start[0]!==end[0]||start[0]!==new Date().getFullYear();
 const first=(year?start[0]+'年':'')+start[1]+'月'+start[2]+'日';
 if(from===to)return first;
 return first+' – '+(start[0]!==end[0]?end[0]+'年':'')+(start[0]!==end[0]||start[1]!==end[1]?end[1]+'月':'')+end[2]+'日';
}
export function createWorkbench(host,{api,onPlan,onConfirm,onConditions,onAssistant,onRecord,onStart,onDiary,onScanTickets,onJourneyExit=null,onAct=async()=>null,onAdjust=async()=>null,getRun:readRun=()=>null,runHtml=()=>'',getEntries=()=>({})}){
 let plan,ws,selected=null,busy=false,searchVersion=0,results=[],peopleVersion=0,dialogType='',editId=null,drag=null,panelGesture=null,pendingOrigin=null,originSearchVersion=0,originResults=[];
 // 「查看排程提醒」是内容区最后一块，展开状态得记在外面：面板一重画，新节点默认是收起的。
 let issuesOpen=false;
 // 仅开启预览不会冻结排程。服务端按 runTouched 判断，旧版响应沿用已有的执行记录。
 const getRun=()=>plan?.runTouched===false?null:readRun()||(plan?.runTouched?{status:'active'}:null);
 const timeDrafts=new Map();
 let openingDate;
 const rememberedDay=id=>{try{return sessionStorage.getItem('workbench-day:'+id);}catch{return null;}};
 function rememberDay(){try{if(plan?.id&&selected)sessionStorage.setItem('workbench-day:'+plan.id,selected);}catch{/* 日期仍在当前视图 */}}
 /* 「当天备注」与当天照片已经搬进准备清单（每天那一节最前面的一条）——
    这里不再有第二份。清单里改完备注会带一个新版本的计划回来，见 adoptPlan()。 */
 host.innerHTML=`
  <div class="wb-map" aria-label="行程地图"></div>
  <header class="wb-heading">
   <div class="wb-heading-copy"><h1><button type="button" data-trip-heading aria-haspopup="dialog"><span></span>${icon('down')}</button></h1><p class="wb-subtitle"></p></div>
   <div class="wb-heading-actions"><button type="button" data-ai-assistant aria-label="行程助手" title="行程助手">${icon('assistant')}</button><button type="button" data-plan-invite aria-label="分享行程" aria-haspopup="dialog" title="分享行程">${icon('share')}</button></div>
  </header>
  <section class="wb-sheet" aria-label="底部行程编辑面板">
   <header class="wb-sheet-header">
    <button type="button" class="wb-handle" aria-label="收起行程，上下拖动调整面板高度" aria-expanded="true">
     <span class="wb-handle-grip" aria-hidden="true"></span><span class="wb-handle-label">收起行程</span>
    </button>
    <div class="wb-sheet-title">
     <button type="button" class="wb-date-edit" data-dates aria-haspopup="dialog">
      <strong></strong>${uiIcon('down', 'wb-date-pencil')}
     </button>
     <span class="wb-sheet-tools"><button type="button" class="wb-pack-open" data-packing aria-label="打开准备清单"><span class="wb-pack-text">${uiName('pack')}</span></button></span>
    </div>
    <div class="wb-tabrow">
     <nav class="wb-tabs" role="tablist" aria-label="行程日期"></nav>
    </div>
   </header>
   <div class="wb-peek"></div>
   <div id="wb-day-panel" class="wb-content" role="tabpanel"></div>
   <footer class="wb-footer"><button type="button" data-undo aria-label="撤销上一次修改">${mark('undo')}</button><div class="wb-addbar" role="group" aria-label="添加安排至这一天" hidden></div><span class="wb-status" role="status"></span><button type="button" data-confirm class="primary">确认行程</button></footer>
  </section>
  <dialog class="wb-dialog" aria-labelledby="wb-dialog-title"><header><h2 id="wb-dialog-title"></h2><button type="button" data-close aria-label="关闭添加面板" data-ui-dismiss>${uiIcon('close')}</button></header><div class="wb-dialog-body"></div><p class="wb-dialog-error" role="alert"></p></dialog>`;
 const $=s=>host.querySelector(s),sheet=$('.wb-sheet'),content=$('.wb-content'),dialog=$('.wb-dialog');
 dialog.addEventListener('cancel',()=>{searchVersion++;});
 dialog.addEventListener('close',()=>{if(!dialog.open){insertion=null;paintTime();}});
 const map=createJourneyMap($('.wb-map'),{api,onSelect:id=>openItem(id),onPreview:previewPin,onAdd:p=>addToPool(p),canAdd:()=>!getRun(),onFit:()=>{if(window.matchMedia('(max-width:640px)').matches)snapPanel(.25);},getPanelRect:()=>sheet.getBoundingClientRect(),getMinPanelHeight:()=>panelBounds().min,panelEl:sheet});
 // 旅途中：从「旅途」切进去的现场视图，只读预览（未出发）或可打卡（出行中）。
 async function applyJourneyChange(action,...args){
  const id=plan.id;
  const result=await action(...args);
  if(plan?.id===id){
   if(result?.plan)setPlan({...result.plan,id:result.id||result.plan.id||id});
   else journey.set(plan,ws);
  }
  return result;
 }
 const journey=createJourneyMode({api,getRun:readRun,onDiary,onRecord:(id,intent)=>onRecord(id,intent),
  onAct:(type,extra={})=>applyJourneyChange(onAct,type,extra),
  // 到店 / 离开的微调：同样只动时间、不动游标，重排后把新计划交回工作台（journey.set 会跟着刷新）。
  onAdjust:(index,field,minutes)=>applyJourneyChange(onAdjust,index,field,minutes),
  // 「开始出行」在界面上已经没有了：开场是旅途里那一下「逛完了」，服务端自己补记录。
  // 这两个接口留着给外部调用（比如将来要显式开跑），不再被任何按钮触发。
  /* 旅途页名字旁那枚「换成备选」下拉：还没出发时换站走编排路径（旧站进备选、
     整条重排），进行中由 onAct 走现场那套（旧站记成没去成）。 */
  onSwapTo:async(index,place)=>{
   const next=await api('/api/plans/'+plan.id+'/swap',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({index,place,apply:true,version:plan.version})});
   setPlan(next);
   return true;
  },
  onStart:opts=>onStart?.(opts),
  onConfirm:async opts=>{if(!await save('confirm'))return {ok:false,error:'确认行程失败，请检查冲突'};return onStart?.(opts);},
  // onJourneyExit 返回 true = 退出这件事已经有人接手（比如从首页直接进来的，
  // 该退回首页），就不必再重绘一遍编排台。target:'edit' 表示用户明确按了
  // 「回到编辑视图」，那个承诺必须兑现，不能被"回首页"截走。
  onExit:(target,date)=>{
   if(ws?.days.some(d=>d.date===date)){selected=date;rememberDay();content.scrollTop=0;}
   if(onJourneyExit?.(target,date))return;
   if(plan){render();host.querySelector('.wb-date-edit')?.focus?.({preventScroll:true});}
  }});
 const packing=createPacking({api,onCount:paintPackEntry,onPlanChange:adoptPlan});
 // 清单入口 = 一枚进度环 + 数字。它得能独立说明「还差几件、齐了没有」：
 // 勾选完关掉弹窗之后，面板上唯一看得见的就是这里，只写一行灰字等于没有反馈。
 let packSig='';
 function paintPackEntry({packed=0,total=0,loaded=false,ready=false}={}){
  const button=$('.wb-pack-open');if(!button)return;
  const done=loaded&&total>0&&packed>=total;
  const ratio=total?Math.max(0,Math.min(packed/total,1)):0;
  const C=2*Math.PI*6;
  const ring=done
   ?`<svg class="wb-pack-ring is-done" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.9 8.15 7 10.2l4.1-4.35" fill="none" stroke="var(--ui-on-accent)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
   :`<svg class="wb-pack-ring" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-opacity=".26" stroke-width="1.5"/><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" transform="rotate(-90 8 8)" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C*(1-ratio)).toFixed(2)}" opacity="${loaded&&ratio>0?1:0}"/></svg>`;
  const left=total-packed;
  const label=done?'已装好':!loaded||!total?uiName('pack'):`还差 ${left} 件`;
  // 窄屏放不下「还差 N 件」+ 日期范围：同一份数据给两种写法，由 CSS 决定显示哪个。
  const text=done||!loaded||total===0?esc(label):`<span class="wb-pack-long">${esc(label)}</span><span class="wb-pack-short">${packed}/${total}</span>`;
  const sig=ring+label;
  if(sig===packSig)return;
  packSig=sig;
  button.classList.toggle('is-ready',done);
  button.innerHTML=(total?ring:icon("bag"))+`<span class="wb-pack-text">${text}</span>`;
  button.setAttribute('aria-label',done?`准备清单：${total} 件都已装好，点开可修改`:loaded?`打开准备清单，已装好 ${packed} / ${total} 件`:'打开准备清单');
 }
 const day=()=>ws.days.find(d=>d.date===selected);
 const all=()=>[...ws.pool,...ws.days.flatMap(d=>d.items)];
 const dateOptions=value=>ws.days.map((d,i)=>`<option value="${d.date}" ${value===d.date?'selected':''}>第 ${i+1} 天 · ${d.date.slice(5)}</option>`).join('');
 let feedbackTimer;
 function status(text,error=false){
  const node=$('.wb-status');node.textContent=text;node.classList.toggle('error',error);
  node.classList.toggle('show-feedback',error||!['修改会自动保存','安排已锁定','待安排的地点会保留','正在保存…','已保存'].includes(text));
  clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>node.classList.remove('show-feedback'),error?5600:2800);
 }
// 「在地图上查看」：把地图移到这个地点并打开详情卡。手机上行程面板会盖住地图，所以先收起面板。
function focusOnMap(id){if(!map)return;if(window.matchMedia('(max-width:640px)').matches&&!sheet.classList.contains('is-collapsed'))snapPanel(.25);map.focus(id);}
// 地图详情卡里的「加入待安排」：提交时不带日期，服务端就会把它放进待安排（pool）。
async function addToPool(p){if(busy||getRun()||!p?.id)return;const name=String(p.name||'').replace(/^示例·/,'');const ok=await save('add',{date:null,value:{...p,duration:Number(p.duration)||60}});if(ok)status('已加入待安排：'+name);}
/* 进旅途之前先把清单摊开，让他一件件勾一遍 —— 这是他自己要的「强化记忆」，
   不是拦路：清单是空的、读不回来，照进；勾哪些算数，点「进旅途」时才一起写回去。
   已经在路上（run 在走）就不该每次点回来都弹一遍。 */
async function enterJourney(){
  if(!checkTimes())return;
  const go=()=>journey.open(plan,ws,selected||ws.days[0]?.date);
  if(getRun())return go();
  const s=await packing.summary();
  if(!s.loaded||s.total===0)return go();
  packing.open(plan,ws,{gate:{onGo:go},hint:'出发前，再对一遍随身物品。'});
}
 function showSaveError(error){
  status(error.message,true);
  if(dialog.open){
   const message=$('.wb-dialog-error');
   message.textContent=error.message;
   message.scrollIntoView({block:'nearest'});
  }
 }
 function lockedTicketOn(date){
  return all().find(p=>p.ticketLocked===true&&(p.ticketDate===date||p.ticketArrivalDate===date));
 }
 function explainTicket(ticket){
  const message=`${ticket.name} 已锁定，请先到交通详情解锁`;
  status(message,true);if(dialog.open)$('.wb-dialog-error').textContent=message;
  return false;
 }
 async function save(action,data={},close=false){
  if(busy)return false;
  const locked=action==='reorder'?day()?.items.find((p,i)=>p.ticketLocked===true&&p.id!==data.ids?.[i]):
   ['item','remove','assign','unassign'].includes(action)&&all().find(p=>p.id===data.id&&p.ticketLocked===true);
  if(locked)return explainTicket(locked);
  const owner=plan.id;
  busy=true;host.setAttribute('aria-busy','true');status('正在保存…');$('.wb-dialog-error').textContent='';
  try{const next=await api('/api/plans/'+plan.id+'/edit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'workspace',action,...data,focusDate:data.date||selected,version:plan.version})});
   if(plan?.id!==owner||next.version<plan.version)return false;
   if(close)dialog.close();
   const index=ws.days.findIndex(d=>d.date===selected);
   const target=action==='reorderDay'?data.targetDate:(action==='add'||action==='item'||action==='day'&&close)&&data.date;
   plan=next;ws=initialWorkspace(next);
   if(target&&ws.days.some(d=>d.date===target))selected=target;
   else if(!day())selected=ws.days[Math.max(0,Math.min(index,ws.days.length-1))]?.date||null;
   if(action==='removeDay'){timeDrafts.delete(data.date);hints.delete(plan.id+'|'+data.date);}
   onPlan(next);render();
   const label=action==='add'&&target?'已加入 '+shortDay(target):
    action==='item'&&target?'已保存到 '+shortDay(target):
    action==='day'&&data.value?.startTime?'时段已保存':'已保存';
   status(label);
   if(action==='assign'||target||action==='removeDay')content.scrollTop=0;
   return true;}
  catch(e){if(plan?.id===owner)showSaveError(e);return false;}finally{busy=false;host.removeAttribute('aria-busy');}
 }
 // 删除某一天：空的直接删；当天还有安排时先确认一次（安排会移回待安排，不会丢）。
 async function removeDay(date){
  if(getRun()||busy)return;
  const d=ws.days.find(x=>x.date===date);if(!d)return;
  const locked=lockedTicketOn(date);
  if(locked)return explainTicket(locked);
  if(ws.days.length<2||!checkTimes())return;
  const index=ws.days.indexOf(d)+1,kept=d.items.length;
  if(!kept&&d.note?.trim()&&!window.confirm('这天有备注，仍然删除这一天？'))return;
  if(kept&&!window.confirm(`删除第 ${index} 天（${date.slice(5)}）？当天的 ${kept} 项安排会移回「待安排」。${d.note?.trim()?'当天备注会一并移除。':''}`))return;
  if(await save('removeDay',{date},true))status(`已删除第 ${index} 天 · ${date.slice(5)}${kept?'，原安排已移回待安排':''}`);
 }
 /* 「一定要去」和「换一处」改的是排程本身（不是某一天的安排），所以走 /edit 而不是 workspace。
   重排完把整张行程刷一遍：时间、冲突、地图上的点都跟着变。 */
async function planEdit(payload,{close=false}={}){
 if(busy)return false;
 const owner=plan.id;
 busy=true;host.setAttribute('aria-busy','true');status('正在重排…');$('.wb-dialog-error').textContent='';
 try{
  const next=await api('/api/plans/'+plan.id+'/edit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...payload,focusDate:selected,version:plan.version})});
  if(plan?.id!==owner||next.version<plan.version)return false;
  if(close)dialog.close();
  plan=next;ws=initialWorkspace(next);onPlan(next);render();status('已更新');return true;
 }catch(e){if(plan?.id===owner)showSaveError(e);return false;}finally{busy=false;host.removeAttribute('aria-busy');}
}
/* ── 备选：这一站还能换成什么 ─────────────────────────────────────────
   卡片上的「⋯」直接到这里，不必先进编辑弹窗。
   代价在列表里就写着，按下去之前看得见 —— 塞不进去的默认拦住；
   要换得再按一次「仍然换过去」，不许拿静默压缩别的站的停留当代价。
   搜索只在点了「找类似地点」时才发生：一次附近搜索就是一次配额，
   打开编排页就替每站搜一遍，一个月能吃掉一大截。 */
let bk=null;
const storedOf=placeId=>plan.backups?.[placeId]||[];
/* 别的模块（准备清单）拿这张计划自己发过一次 /edit —— 服务端版本号已经往前走了一格。
   新计划必须回到这里，否则下一次保存还带着旧版本号，服务端按 409 顶回来。 */
function adoptPlan(next){if(!next)return;const sameDay=selected;plan=next;ws=initialWorkspace(next);if(!ws.days.some(d=>d.date===sameDay))selected=ws.days[0]?.date||null;onPlan(next);render();}
function closeBackups(){document.querySelector('.wb-bk-wrap')?.remove();bk=null;}
function backupSubtitle(item,any){
  const distance=item.walkMinutes?'步行约 '+item.walkMinutes+' 分钟':'';
  /* 放开类型之后光写「上城区 · 步行 7 分」会让人不知道这是个什么 —— 把类目挪到最前面。 */
  const kind=any?String(item.typeLabel||'').split(' · ').filter(Boolean).at(-1):'';
  return [kind,item.district||item.city,distance,item.hoursText].filter(Boolean).join(' · ');
}
function openBackups(id){
  const index=plan.stops.findIndex(stop=>stop.place.id===id),stop=plan.stops[index];
  if(index<0||!stop)return;
  if(getRun())return status('这一趟已经在走了：换一处请在「旅途」里做',true);
  closeBackups();
  bk={index,id,name:String(stop.place.name).replace(/^示例·/,''),items:[],stored:[...storedOf(id)],family:'',any:false,loading:false,searched:false,message:'',busy:false,combo:null};
  const wrap=document.createElement('div');
  wrap.className='wb-bk-wrap';
  wrap.innerHTML=`<button type="button" class="wb-bk-mask" data-bk-close aria-label="关闭备选"></button><section class="wb-bk" role="dialog" aria-modal="true" aria-labelledby="wb-bk-title"><header><div><h2 id="wb-bk-title">备选 · ${esc(bk.name)}</h2><p>进不去就换过去；换过之后还能在这里换回来</p></div><button type="button" data-bk-close aria-label="关闭备选" data-ui-dismiss>${uiIcon('close')}</button></header><div class="wb-bk-body" data-bk-body></div></section>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click',onBackupClick);
  wrap.addEventListener('keydown',event=>{if(event.key==='Escape')closeBackups();});
  paintBackups();
  loadCombo();
  wrap.querySelector('.wb-bk')?.focus?.();
}
function paintBackups(){
  const wrap=document.querySelector('.wb-bk-wrap');if(!wrap||!bk)return;
  const stored=bk.stored.map((entry,pick)=>`<div class="wb-bk-row"><div class="wb-bk-what"><strong><span class="wb-bk-no">备 ${pick+1}</span>${esc(String(entry.place?.name||'').replace(/^示例·/,''))}</strong><small>${esc(backupSubtitle(entry.place||{}))||'备在这一站上'}</small></div><div class="wb-bk-acts"><button type="button" class="primary" data-bk-swap="0" data-bk-pick="${pick}" ${bk.busy?'disabled':''}>换到这里</button><button type="button" class="quiet" data-bk-drop="${pick}" ${bk.busy?'disabled':''}>移除</button></div></div>`).join('');
  const found=bk.items.map((item,pick)=>{
    const cost=item.cost||{},lines=cost.lines||[],blocked=Boolean(cost.blocked);
    return `<div class="wb-bk-row${blocked?' is-warn':''}"><div class="wb-bk-what"><strong>${esc(String(item.name||'').replace(/^示例·/,''))}</strong><small>${esc(backupSubtitle(item,bk.any))}</small><ul class="wb-bk-cost">${lines.map(line=>`<li>${esc(line)}</li>`).join('')}</ul></div><div class="wb-bk-acts"><button type="button" data-bk-save="${pick}" ${bk.busy?'disabled':''}>备着</button><button type="button" class="${blocked?'warn':'primary'}" data-bk-swap="1" data-bk-pick="${pick}" ${bk.busy?'disabled':''}>${blocked?'仍然换过去':'换到这里'}</button></div></div>`;
  }).join('');
  const body=wrap.querySelector('[data-bk-body]');if(!body)return;
  /* 同类找完了还是一条都不想要时，给一条弱出口：放开类型再搜一次。
     这不是并列的第二种搜法，是「同类里没有」之后才该看到的那一句话。 */
  const anyFoot=bk.searched&&!bk.loading
    ?(bk.any
      ?'<button type="button" class="wb-bk-any" data-bk-same>只看同类</button>'
      :'<button type="button" class="wb-bk-any" data-bk-any>同类里都不合适，看看其他类型 '+uiIcon('forward')+'</button>')
    :'';
  body.innerHTML=`<section class="wb-bk-sec"><h3>备着的 <small>${bk.stored.length} / 4</small></h3>${stored?'<div class="wb-bk-list">'+stored+'</div>':'<p class="wb-bk-empty">还没备下别的。进不去的时候，这里就还是空着。</p>'}</section>${comboSection()}<section class="wb-bk-sec"><div class="wb-bk-head"><h3>${bk.any?'附近的其它地方':'附近同类'}</h3><button type="button" data-bk-find ${bk.busy||bk.loading?'disabled':''}>${bk.searched?'重新找':'找类似地点'}</button></div>${bk.loading?'<p class="wb-bk-empty">正在找附近的地方，并把换过去的代价算出来…</p>':bk.message?'<p class="wb-bk-empty">'+esc(bk.message)+'</p>':found?'<div class="wb-bk-list">'+found+'</div>':'<p class="wb-bk-empty">点了才会搜：附近三公里内同一类的地方，换之前先算代价。</p>'}${anyFoot}</section>`;
}
/* ── 几站一起换 ────────────────────────────────────────────────────
   一天里常夹着两三个「随便」的站，两边是必须几点到的站。挨着换掉它们
   很容易把后面那站的时刻顶掉，所以先算窗口再挑组合 —— 但这一步全在
   本地用坐标估，不花地图配额，打开浮层就把这一段算好摆出来。
   这里**不认「第几站」**：能不能换看那一站自己的档位，第 1 站是普通
   点位时它一样能换，第 4 站是守时点位时它一样是边界。
   真正的时间以按下「一起换」之后的代价为准；这里的数字刻意估高。 */
function comboSection(){
  const run=bk?.combo;
  if(!run)return '';
  const win=run.window||{};
  const rows=(run.options||[]).map((option,pick)=>`<div class="wb-bk-row"><div class="wb-bk-what"><strong>${option.picks.map(item=>esc(String(item.name||'').replace(/^示例·/,''))).join(' → ')}</strong><small>路上约 ${option.minutes} 分钟 · 余 ${option.slack} 分钟 · 直线 ${option.km} 公里</small></div><div class="wb-bk-acts"><button type="button" class="primary" data-bk-combo="${pick}" ${bk.busy?'disabled':''}>一起换</button></div></div>`).join('');
  /* 组合一组都排不出来时，别摆一个带时间窗口的标题 —— 那一节此刻没有可选项，
     标题会让人以为下面该有东西。只留一句说清缺什么。 */
  if(!rows)return `<p class="wb-bk-empty">${esc(run.reason||'这几处放进这一段都不够时间')}</p>`;
  const edge=win.from?`<small>${esc(win.from)}—${esc(win.to)} · ${win.minutes} 分钟</small>`:'';
  return `<section class="wb-bk-sec"><h3>${esc(run.station)}一起换 ${edge}</h3><div class="wb-bk-list">${rows}</div></section>`;
}
async function loadCombo(){
  if(!bk)return;
  const token=bk;
  try{
    const data=await api('/api/plans/'+plan.id+'/backup-combo',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
    if(bk!==token)return;
    const run=(data.runs||[]).find(item=>item.indexes.length>1&&item.indexes.includes(bk.index))||null;
    /* 这一段里一处都没备的，就别摆这一节：上面「备着的」已经说了空着，
       再说一遍「第 2 站还没有备下的地方」只是把空白抄成一句话。 */
    const hasAny=Boolean(run)&&run.indexes.some(index=>storedOf(plan.stops[index]?.place?.id).length);
    bk.combo=hasAny?run:null;
  }catch{ bk.combo=null; }
  paintBackups();
}
async function swapCombo(pick){
  const run=bk?.combo,option=run?.options?.[pick];
  if(!option||bk.busy)return;
  /* 组合里只有 id：真正的地点从那一站的备选里取，不让界面自己拼一份再传上去。 */
  const items=[];
  for(const item of option.picks){
    const entry=storedOf(plan.stops[item.index]?.place?.id).find(row=>row.place?.id===item.placeId);
    if(!entry?.place){status('那一站备着的地方刚变过，关掉重开一次再换',true);return;}
    items.push({index:item.index,place:entry.place,duration:Number(item.stayMinutes)||60});
  }
  bk.busy=true;paintBackups();
  try{
    const next=await api('/api/plans/'+plan.id+'/swap',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({items,apply:true,version:plan.version})});
    adoptPlan(next);closeBackups();
    status(`${run.station}已一起换过去`+(next.impact?.delayed?.length?'，后面跟着重排了':''),false);
  }catch(error){status(error.message,true);}
  finally{if(bk){bk.busy=false;paintBackups();}}
}
async function findBackups(any=false){
  if(!bk||bk.busy||bk.loading)return;
  bk.loading=true;bk.message='';paintBackups();
  try{
    const data=await api('/api/plans/'+plan.id+'/backups?index='+bk.index+(any?'&any=1':''));
    bk.items=data.items||[];bk.stored=data.stored||bk.stored;bk.family=data.family||'';bk.searched=true;bk.any=Boolean(any);
    if(!bk.items.length)bk.message=any
      ?'附近三公里内没搜到能换的地方。用卡片上的「更换地点」按名字自己搜一个。'
      :`附近三公里内没有别的${bk.family||'同类'}。还想看看别的类型，下面那颗按钮。`;
  }catch(error){bk.message=error.message;}
  finally{bk.loading=false;paintBackups();}
}
async function saveBackup(pick){
  const item=bk?.items?.[pick];if(!item||bk.busy)return;
  bk.busy=true;paintBackups();
  try{
    const next=await api('/api/plans/'+plan.id+'/backups',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({index:bk.index,place:item,version:plan.version})});
    adoptPlan(next);bk.stored=[...(next.backups?.[bk.id]||[])];
    status('已备下「'+String(item.name).replace(/^示例·/,'')+'」：进不去时在旅途里换过去');
  }catch(error){status(error.message,true);}
  finally{bk.busy=false;paintBackups();}
}
async function dropBackup(pick){
  const entry=bk?.stored?.[pick];if(!entry?.place?.id||bk.busy)return;
  bk.busy=true;paintBackups();
  try{
    const query='index='+bk.index+'&placeId='+encodeURIComponent(entry.place.id)+'&version='+plan.version;
    const next=await api('/api/plans/'+plan.id+'/backups?'+query,{method:'DELETE'});
    adoptPlan(next);bk.stored=[...(next.backups?.[bk.id]||[])];
    status('已从备选里去掉「'+String(entry.place.name||'').replace(/^示例·/,'')+'」');
  }catch(error){status(error.message,true);}
  finally{bk.busy=false;paintBackups();}
}
async function swapBackup(from,pick){
  const source=from==='1'?bk?.items?.[pick]:bk?.stored?.[pick]?.place;
  if(!source||bk.busy)return;
  bk.busy=true;paintBackups();
  try{
    const next=await api('/api/plans/'+plan.id+'/swap',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({index:bk.index,place:source,duration:Number(source.duration)||60,apply:true,version:plan.version})});
    adoptPlan(next);
    /* 换完这一站变成了新地点：浮层要重新认这一站，
       否则「已备」里那处旧地方会被当成别人的备选。 */
    const after=next.stops[bk.index];
    bk.id=after?.place?.id||bk.id;bk.name=String(after?.place?.name||'').replace(/^示例·/,'');
    bk.stored=[...(next.backups?.[bk.id]||[])];bk.items=[];bk.searched=false;bk.message='';
    paintBackups();
    status('已换到「'+String(source.name||'').replace(/^示例·/,'')+'」'+(next.impact?.delayed?.length?'，后面已跟着重排':''),false);
  }catch(error){status(error.message,true);}
  finally{bk.busy=false;paintBackups();}
}
function onBackupClick(event){
  const button=event.target.closest('button');if(!button)return;
  if(button.hasAttribute('data-bk-close'))return closeBackups();
  if(button.hasAttribute('data-bk-find'))return findBackups();
  if(button.hasAttribute('data-bk-any'))return findBackups(true);
  if(button.hasAttribute('data-bk-same'))return findBackups(false);
  if(button.dataset.bkSave!==undefined)return saveBackup(Number(button.dataset.bkSave));
  if(button.dataset.bkDrop!==undefined)return dropBackup(Number(button.dataset.bkDrop));
  if(button.dataset.bkSwap!==undefined)return swapBackup(button.dataset.bkSwap,Number(button.dataset.bkPick));
  if(button.dataset.bkCombo!==undefined)return swapCombo(Number(button.dataset.bkCombo));
}
/* 卡片上的「⋯」：两个动作，一个地方。原来它直接开编辑弹窗，
   想找备选还得先开弹窗再往下找 —— 备选是编排时最常做的一件事，不该藏在第二层。 */
/* 待安排里那一处还没定去哪一天。除了「加入今天」，它也可以是某一站的备选 ——
   门口关着、或者排满了，到那儿就换过去。站号跟卡片左边的数字一致（plan.stops 的下标 + 1）。 */
function poolBackupHost(placeId){
  for(const [hostId,list] of Object.entries(plan.backups||{})){
    if((list||[]).some(entry=>entry.place?.id===placeId)){
      const index=plan.stops.findIndex(stop=>stop.place.id===hostId);
      if(index>=0)return index;
    }
  }
  return -1;
}
async function savePoolBackup(place,index){
  const stop=plan.stops?.[index];if(!stop)return;
  status('正在备下「'+String(place.name).replace(/^示例·/,'')+'」…');
  try{
    const next=await api('/api/plans/'+plan.id+'/backups',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({index,place,version:plan.version})});
    adoptPlan(next);
    status('已把「'+String(place.name).replace(/^示例·/,'')+'」备到第 '+(index+1)+' 站「'+String(stop.place.name).replace(/^示例·/,'')+'」旁边：那一站去不成时能换过去');
  }catch(error){status(error.message,true);}
}
function openPoolMenu(placeId,button){
  document.querySelector('.wb-item-menu')?.remove();
  if(!button)return;
  const place=(plan.workspace?.pool||[]).find(item=>item.id===placeId);
  if(!place)return;
  /* 先只列这一天：待安排那块本来就是「今天还没排的」。这一天一站都没有时才摊开整趟。 */
  let targets=plan.stops.map((stop,index)=>({stop,index})).filter(row=>!selected||row.stop.date===selected);
  if(!targets.length)targets=plan.stops.map((stop,index)=>({stop,index}));
  const menu=document.createElement('div');
  menu.className='wb-item-menu';menu.setAttribute('role','menu');
  menu.innerHTML=targets.length
    ?targets.map(({stop,index})=>`<button type="button" role="menuitem" data-pool-host="${index}">备到第 ${index+1} 站 · ${esc(shortTitle(stop.place.name))}</button>`).join('')
    :'<button type="button" role="menuitem" disabled>这一天还没有站</button>';
  document.body.appendChild(menu);
  const rect=button.getBoundingClientRect();
  menu.style.top=Math.min(rect.bottom+6,window.innerHeight-menu.offsetHeight-10)+'px';
  menu.style.left=Math.max(10,Math.min(rect.right-menu.offsetWidth,window.innerWidth-menu.offsetWidth-10))+'px';
  const close=()=>{menu.remove();document.removeEventListener('mousedown',outside,true);document.removeEventListener('keydown',onKey,true);};
  const outside=event=>{if(!menu.contains(event.target)&&event.target!==button)close();};
  const onKey=event=>{if(event.key==='Escape')close();};
  document.addEventListener('mousedown',outside,true);document.addEventListener('keydown',onKey,true);
  menu.addEventListener('click',event=>{
    const hit=event.target.closest('[data-pool-host]');if(!hit)return;
    const index=Number(hit.dataset.poolHost);
    close();
    if(Number.isInteger(index))savePoolBackup(place,index);
  });
}
function shortTitle(name){const text=String(name||'').replace(/^示例·/,'');return text.length>12?text.slice(0,12)+'…':text;}
function openItemMenu(id,button){
  document.querySelector('.wb-item-menu')?.remove();
  if(!button||getRun())return;
  if(['lodging','journey'].includes(all().find(p=>p.id===id)?.category))return openItem(id);
  const menu=document.createElement('div');
  menu.className='wb-item-menu';menu.setAttribute('role','menu');
  menu.innerHTML='<button type="button" role="menuitem" data-menu-edit>编辑这一站</button><button type="button" role="menuitem" data-menu-backup>找类似地点</button>';
  document.body.appendChild(menu);
  const rect=button.getBoundingClientRect();
  menu.style.top=Math.min(rect.bottom+6,window.innerHeight-menu.offsetHeight-10)+'px';
  menu.style.left=Math.max(10,Math.min(rect.right-menu.offsetWidth,window.innerWidth-menu.offsetWidth-10))+'px';
  const close=()=>{menu.remove();document.removeEventListener('mousedown',outside,true);document.removeEventListener('keydown',onKey,true);};
  const outside=event=>{if(!menu.contains(event.target)&&event.target!==button)close();};
  const onKey=event=>{if(event.key==='Escape')close();};
  document.addEventListener('mousedown',outside,true);document.addEventListener('keydown',onKey,true);
  menu.addEventListener('click',event=>{
    const hit=event.target.closest('button');if(!hit)return;
    close();
    if(hit.hasAttribute('data-menu-edit'))return openItem(id);
    if(hit.hasAttribute('data-menu-backup'))return openBackups(id);
  });
}
function travelSummary(t){return t?.source==='amap'&&t.transport!=='taxi'?t.details?.summary||'路线明细待更新，点击查询':t?.source==='sample'?'演示估算 · 无真实线路':t?.source==='user'?'手动填写':t?.source==='none'?'这一段不计通勤':t?.source==='unknown'?'未查到可用估算 · 查看原因':'点击更换交通方式';}
 function travelDetail(t){if(t?.transport==='taxi'||t?.source!=='amap')return '';const d=t.details;return `<section class="wb-route-details" aria-label="通行路线详情"><h3>${t.transport==='transit'?'怎么乘车':'怎么走'}</h3>${d?`<p>${esc(d.strategy||'高德路线')} · 查询时估算</p>${d.steps?.length?`<ol>${d.steps.map(s=>`<li>${esc(s.text)}</li>`).join('')}</ol>`:`<p>${esc(d.summary)}</p>`}`:'<p>此路段尚未保存路线明细，点击下方「更新交通」查询。</p>'}</section>`;}
 // 「是否拿出发点算第一段通勤」：显式开关优先；没有开关的老行程以存量数据为准（免得出现
 // "开关显示关、时间却还是按出发点算的"这种自相矛盾）；两者都没有时才按出发点性质判断 ——
 // 兜底出来的区域参考点只代表区县政府驻地，不代表用户真从那里出发，默认不参与算路。
 function usesOrigin(){const r=plan.request,first=plan.stops?.[0]?.travel;if(r.startFromOrigin!=null)return r.startFromOrigin===true;if(first)return first.source!=='none';return !r.origin?.approximate;}
 // 出发地的四级读法：省 · 市 · 区县 · 第四级（具体地点，或"区县参考点"）。直辖市那层「XX城区」不重复显示。
 // 第四级说它自己是什么：按区县兜出来的写「区县参考点（近似）」；
 // 从素材库那一批地方兜出来的参考点自带名字（「杭州一带的参考出发点」），直接用它 ——
 // 一律写成「区县参考点」等于把出发地说成另一个地方。
 function originLabel(){
  const r=plan.request,o=r.origin||{},region=r.region||{};
  const parts=[region.province?.name,region.city?.name,region.district?.name].filter((name,i,all)=>name&&name!==all[i-1]&&!/城区$|郊县$/.test(name));
  const raw=String(o.name||'').replace(/^示例·/,'');
  const detail=o.approximate?(/区域参考点$/.test(raw)?'区县参考点（近似）':raw||'参考出发点'):raw;
  return [...parts,detail].filter(Boolean).join(' · ')||'还没设出发点';
 }
 // 第一段通勤旁边的小开关。关掉时这一段整个消失，当天直接从第一个地点开始；小字是可点的，用来换出发地。
 function originToggle(){const on=usesOrigin();return `<div class="wb-origin-toggle"><button type="button" class="wb-switch" role="switch" aria-checked="${on}" data-origin-toggle aria-label="是否从出发地出发"></button><button type="button" class="wb-origin-pick" data-origin-edit aria-label="更换出发地，当前为${esc(originLabel())}"><span><strong>出发地</strong><small>${esc(originLabel())}</small></span><span class="wb-origin-go" aria-hidden="true">编辑${uiIcon('forward')}</span></button></div>`;}
 // ── 更换出发地：四级（省 → 市 → 区县 → 选填的具体地点）────────────────────────
 const origSel=level=>host.querySelector(`#orig-form [data-orig-scope="${level}"]`);
 const origName=level=>origSel(level)?.selectedOptions[0]?.dataset.name||'';
 const origRegion=()=>({province:{adcode:origSel('province')?.value||'',name:origName('province')},city:{adcode:origSel('city')?.value||'',name:origName('city')},district:{adcode:origSel('district')?.value||'',name:origName('district')}});
 function origFill(level,items,label){const sel=origSel(level);if(!sel)return;sel.innerHTML=`<option value="">${esc(label)}</option>`+items.map(item=>`<option value="${esc(item.adcode)}" data-name="${esc(item.name)}">${esc(item.name)}</option>`).join('');}
 // 名称匹配留个宽松回退：直辖市存的是「上海城区」，而选项里显示的是「上海市」。
 function origPick(level,name){const sel=origSel(level);if(!sel||!name)return false;const key=value=>String(value||'').replace(/(城区|郊县|地区|市辖区)$/,'').replace(/[市省]$/,'');const options=[...sel.options].filter(option=>option.value);const hit=options.find(option=>option.dataset.name===name)||options.find(option=>key(option.dataset.name)===key(name));if(!hit)return false;sel.value=hit.value;return true;}
 function paintOriginHint(){
  const box=$('#orig-hint');if(!box)return;
  const district=origName('district'),city=origName('city');
  if(!district){box.textContent=city?'还差区县：选到区县才能定出发点。':'先选省、市、区县。';return;}
  /* 这一格填着字的时候，说的必须是「现在从这处出发」—— 空着时说的才是区县参考点。
     原来不分有没有字，一律说「留空就用…」，跟眼前那个店名对不上。 */
  const typed=$('#orig-query')?.value.trim()||'',current=pendingOrigin?String(pendingOrigin.name).replace(/^示例·/,''):'';
  if(pendingOrigin&&typed===current&&typed)box.textContent=`出发地是「${current}」；清空这一格并保存，就退回「${district}区域参考点」。`;
  else if(pendingOrigin&&!typed)box.textContent=`「${current}」还留在上一次的选择里；这一格空着保存，就退回「${district}区域参考点」（区县政府驻地）。`;
  else if(typed)box.textContent=`「${typed}」还没在结果里选中：点下面的「查找」挑一处；或者清空这一格，改用「${district}区域参考点」（区县政府驻地）。`;
  else box.textContent=`现在用「${district}区域参考点」（区县政府驻地）当出发地；想更准就在下面选中一个具体地点。`;
 }
 async function origLoadDistricts(wantDistrict){
  const city=origSel('city');if(!city)return;const code=city.value;
  if(!code){origFill('district',[],'选择区县');paintOriginHint();return;}
  try{const items=await scopeChildren(code);if(!origSel('city')||origSel('city').value!==code)return;origFill('district',items,'选择区县');if(wantDistrict)origPick('district',wantDistrict);paintOriginHint();}
  catch(error){const box=$('#orig-hint');if(box)box.textContent=error.message;}
 }
 async function origLoadCities(wantCity,wantDistrict){
  const province=origSel('province');if(!province)return;const code=province.value;
  if(!code){origFill('city',[],'选择城市');origFill('district',[],'选择区县');paintOriginHint();return;}
  try{
   const items=await scopeChildren(code);
   if(!origSel('province')||origSel('province').value!==code)return;
   if(items.length&&items.every(item=>item.level==='district')){
    const name=origName('province');origFill('city',[{adcode:code,name}],'选择城市');origSel('city').value=code;
   }else{
    // 直辖市的下级被地图服务写成「上海城区」：显示成省名，免得在并不存在的市名上做选择。
    const provinceName=origName('province');
    const cities=items.map(item=>/城区$|郊县$/.test(item.name)&&provinceName?{...item,name:provinceName}:item);
    origFill('city',cities,'选择城市');
    if(!origPick('city',wantCity)){const sel=origSel('city');if(cities.length===1&&sel.options[1])sel.value=sel.options[1].value;}
   }
   await origLoadDistricts(wantDistrict);
  }catch(error){const box=$('#orig-hint');if(box)box.textContent=error.message;}
 }
 async function openOriginPicker(){
  const r=plan.request,region=r.region||{},o=r.origin||{};
  /* 现在这一处就是具体地点时，先把它接住：下面那格搜索框预填着它的名字，
     要是保存时 pendingOrigin 还是空的，按一下「保存出发地」就把人挑的地方换成了区县政府驻地。 */
  pendingOrigin=!o.approximate&&o.id&&Array.isArray(o.location)?o:null;
  originSearchVersion++;dialogType='origin';
  showDialog('更换出发地',`<form id="orig-form"><div class="wb-orig-grid"><label>省<select data-orig-scope="province" aria-label="省份"><option value="">载入中…</option></select></label><label>市<select data-orig-scope="city" aria-label="城市"><option value="">载入中…</option></select></label><label>区县<select data-orig-scope="district" aria-label="区县"><option value="">载入中…</option></select></label></div><p class="wb-help" id="orig-hint">正在读取当前出发地…</p><div class="wb-orig-search"><input id="orig-query" value="${esc(o.approximate?'':String(o.name||'').replace(/^示例·/,''))}" placeholder="小区、店铺或地标（选填）" autocomplete="off" aria-label="搜索具体出发点"><button type="button" data-orig-search>查找</button></div><div class="wb-orig-results" role="status">当前出发地：${esc(originLabel())}</div><button class="primary">保存出发地</button></form>`);
  try{
   const items=await scopeChildren('100000');
   if(!origSel('province'))return;
   origFill('province',items,'选择省份');
   if(origPick('province',region.province?.name))await origLoadCities(region.city?.name||r.city,region.district?.name);
   else paintOriginHint();
  }catch(error){const box=$('#orig-hint');if(box)box.textContent='区域列表加载失败：'+error.message;}
 }
 async function originSearch(){
  const input=$('#orig-query');if(!input)return;
  const query=input.value.trim();
  if(!query){$('.wb-orig-results').textContent='输入名称后点「查找」；留空保存则用区县参考点当出发地。';return;}
  const region=origRegion();if(!region.district.adcode){$('.wb-orig-results').textContent='先选到区县，才能在这个区县里找具体地点。';return;}
  const token=++originSearchVersion;pendingOrigin=null;
  $('.wb-orig-results').textContent='正在搜索…';
  try{
   const data=await api('/api/search?q='+encodeURIComponent(query)+'&city='+encodeURIComponent(region.city.name||plan.request.city||'')+'&district='+encodeURIComponent(region.district.adcode));
   if(token!==originSearchVersion||!dialog.open||!$('.wb-orig-results'))return;
   const items=data.items||[];originResults=items;
   $('.wb-orig-results').innerHTML=items.length?items.map(p=>`<button type="button" class="wb-orig-result" data-orig-result="${esc(p.id)}"><strong>${esc(p.name.replace(/^示例·/,''))}</strong><small>${esc(placeWhere(p))}</small></button>`).join(''):'<p>这个区县里没找到，换个关键词，或直接留空用区县参考点。</p>';
  }catch(error){$('.wb-orig-results').textContent=error.message;}
 }
 /* 这一行只放「怎么去 + 多久」，换乘详情默认收在下面。
   原来 details 一直摊开，两行字把一天的安排撑得很长；要看路线再点右边那枚。 */
function legRow(p,t,label,insert=false){
  const known=t&&t.source!=='unknown'&&Number.isFinite(t.minutes);
  const detail=travelSummary(t);
  const head=`${label?esc(label)+' · ':''}${esc(names[t?.transport||plan.request.transport])}${Number.isFinite(t?.distanceKm)?' '+distance(t.distanceKm):''} · ${known?'约 '+t.minutes+' 分钟':'时间待补'}`;
  return `<div class="wb-leg"><span class="wb-leg-line"></span><button type="button" class="wb-leg-main" data-leg="${esc(p.id)}">${mark(t?.transport||plan.request.transport)}<span>${head}</span></button>${insert?`<button type="button" class="w-leg-add" data-insert="${esc(p.id)}" aria-label="在${esc(p.name)}之前插入地点">${icon('add')}</button>`:''}${detail?`<button type="button" class="wb-leg-more" title="换乘详情" data-leg-more="${esc(p.id)}" aria-expanded="false" aria-label="展开换乘详情"><i>换乘详情</i><span class="wb-leg-caret" aria-hidden="true"></span></button><p class="wb-leg-detail" data-leg-detail="${esc(p.id)}" hidden>${esc(detail)}</p>`:''}</div>`;
}
 function leg(p,i){
  if(p.category==='journey')return '';
  const stop=plan.stops.find(s=>s.place.id===p.id),t=stop?.travel;
  if(plan.stops[0]?.place.id===p.id){if(!usesOrigin()||t?.source==='none')return originToggle();return originToggle()+legRow(p,t,'');}
  return legRow(p,t,i===0?'从上一日结束位置':'',i>0);
 }
 /* 整站只有两种颜色，颜色越少越看得见：
    「吃」是类别（咖啡 + 餐饮，两者对一天里「什么时候能坐下吃口东西」是同一件事），
    「打过卡」是状态。两个维度各用一种手段，叠在同一站上也不会互相盖掉。 */
 const eats=p=>p.category==='coffee'||p.category==='dinner';
 /* 口径跟 app.js 的「已记录」完全一致：写了字、传了照片、记了钱，任一条就算。
    只打星不算 —— 打分是评价，不是「人已经到过这儿」。 */
 function recorded(p){const e=getEntries()[p.id];return Boolean(e&&(String(e.note||'').trim()||e.media?.length||e.actualCost!=null));}
 /* 打卡记录在另一张表里，plan 的版本号不会因为它变 —— 所以这里绝不整段重画（重画会把滚动位置、
   正在展开的「查看排程提醒」、正在编辑的输入框全丢掉），只把受影响那几行的颜色和按钮就地换掉。 */
 function paintRecords(){
  for(const el of content.querySelectorAll('[data-item]')){
   const done=recorded({id:el.dataset.item});
   el.classList.toggle('is-recorded',done);
   const btn=el.querySelector('.wb-record');
   if(!btn)continue;
   btn.classList.toggle('is-done',done);
   btn.textContent=done?'已打卡':'打卡';
   const name=(el.querySelector('.wb-item-title strong')?.textContent||'').trim();
   btn.setAttribute('aria-label',`${done?'查看':'打卡'} ${name} 的记录`);
  }
 }
 function rideTime(p,date){
  const [h,m]=String(p.fixedStart||'').split(':').map(Number);
  if(!Number.isFinite(h+m))return '出发时间待补';
  const duration=Number(p.duration);
  if(!Number.isInteger(duration)||duration<1||duration>2879)return '请填写 1～2879 分钟的交通时长';
  const at=h*60+m+duration,extra=Math.floor(at/1440);
  const end=String(Math.floor(at/60)%24).padStart(2,'0')+':'+String(at%60).padStart(2,'0');
  const dep=p.journeyMode==='flight'?'起飞':p.journeyMode==='rail'?'发车':'出发';
  const dayLabel=date&&extra?shortDay(tripDate(date,extra))+' ':extra===1?'次日 ':extra?'第 '+(extra+1)+' 天 ':'';
  return `${p.fixedStart} ${dep} · ${dayLabel}${end} 抵达`;
 }
 function paintRideTime(){
  const form=$('#wb-item-form'),preview=$('[data-ride-time]');
  if(dialogType!=='journey'||!form||!preview)return;
  const {fixedStart,duration,journeyMode}=form.elements;
  preview.textContent=rideTime({fixedStart:fixedStart.value,duration:duration.value,journeyMode:journeyMode.value},targetDate());
 }
 function conflictAction(stop,p,i){
  if(!stop?.conflict)return '';
  const previous=i>0?day().items[i-1]:null;
  const delayed=stop.conflict.startsWith('上站');
  const canChange=previous&&previous.ticketLocked!==true&&delayed;
  const self=p.ticketLocked!==true;
  const fix=canChange?previous.id:self?p.id:'';
  const label=canChange?'调整上一站':self?'调整时间':'查看提醒';
  return `<div class="wb-conflict"><span>${esc(stop.conflict)}</span>${getRun()?'':`<button type="button" data-fix-conflict="${esc(fix)}">${label}</button>`}</div>`;
 }
 function row(p,i,list){
  const stop=plan.stops.find(s=>s.place.id===p.id);
  const done=recorded(p);
  const time=p.category==='lodging'?`${p.checkIn?.slice(5)} ${p.checkInTime||'18:00'} 入住 · ${p.checkOut?.slice(5)} ${p.checkOutTime||'09:00'} 退房`:p.category==='journey'?rideTime(p):stop?.timeUncertain?'':stop?localClock(stop.begin)+'—'+localClock(stop.leave):'尚未排时';
  /* 这一段的时刻可以直接改：点它就地起一条时间轴，不用绕进「编辑安排」再找那个选填框。
     住宿那一行写的是入住/退房日期，跨城交通的时刻在交通自己的表单里，两者都不走这里。 */
  /* 时间旁边那一点：这一站在排程提醒里被点过名（冲突、赶不上、超时）。
     冲突原来只藏在「查看排程提醒」里，卡片上看着一切正常 —— 那等于没提醒。 */
  const warned=(plan.issues||[]).find(issue=>issue.includes(String(p.name).replace(/^示例·/,''))&&/冲突|无法|超过|晚于|赶不上/.test(issue));
  const flag=warned&&!stop?.conflict?`<i class="wb-when-warn" title="${esc(warned)}" aria-label="${esc(warned)}">!</i>`:'';
  const when=stop&&!stop.timeUncertain&&p.category!=='lodging'&&p.category!=='journey'
   ?`<button type="button" class="wb-item-when is-edit" data-time-item="${esc(p.id)}" aria-haspopup="dialog" aria-label="改「${esc(p.name.replace(/^示例·/,''))}」的开始时间，现在是 ${esc(localClock(stop.begin))}"><b>${esc(localClock(stop.begin))}</b><small>${esc(localClock(stop.leave))}</small>${flag}</button>`
   :`<span class="wb-item-when">${esc(time)}${flag}</span>`;
  /* 状态下拉只给游玩地点：住宿和跨城交通是天然锚点，没有「普通」这一档。 */
  const value=lockLevel(stop?.place||p);
  const selectable=p.category!=='lodging'&&p.category!=='journey';
  /* 下拉文案要把规则带上：只写「必去点位」时，人分不清它保的是地点还是时间。 */
  const options=LOCK_LEVELS.map(item=>`<option value="${item.key}" ${item.key===value?'selected':''}>${item.key===value?item.label:item.short||item.label}</option>`).join('');
  const lock=selectable?`<select class="wb-lock"${value==='none'?'':' data-on="true"'} data-lock="${esc(p.id)}" aria-label="「${esc(p.name.replace(/^示例·/,''))}」的状态">${options}</select>`:p.ticketLocked===true?`<button type="button" class="wb-lock-note" data-ticket-detail="${esc(p.id)}">车票已锁定 · 查看票面</button>`:`<span class="wb-lock-note">${p.category==='lodging'?'可修改入住日期':'固定班次 · 可改期'}</span>`;
  /* 有备选就在卡片下面留一行：一眼看得见「这站有后路」，
     不必回忆自己备过什么；点它直接开那份备选。 */
  const shelf=storedOf(p.id);
  const shelfNames=shelf.slice(0,2).map((entry,slot)=>`备 ${slot+1} ${String(entry.place?.name||'').replace(/^示例·/,'')}`).join('、');
  const shelfBar=shelf.length?`<button type="button" class="wb-item-shelf" data-item-shelf="${esc(p.id)}"><span>${esc(shelfNames)}${shelf.length>2?' 等':''}</span><span>查看${uiIcon('forward')}</span></button>`:'';
  /* 「在某某附近」查出来的打卡点：位置排在那一站紧后面，这里再说明它挂在谁旁边。
     缩进一格，一眼看出这是一处机位，不是另一段路。 */
  const beside=besideLine(p,list);
  const sortLabel=p.ticketLocked===true?'车票已锁定，请在交通详情解锁':`拖动${p.name}调序${ws.days.length>1?'，拖到上方的日期上可换到那一天':''}，上下方向键可调序`;
  const timed=stop&&!stop.timeUncertain&&selectable;
  const stay=selectable?`<button class="w-stay" data-edit-item="${esc(p.id)}">停留 ${duration(stop?.duration||p.duration)} ${icon('down')}</button>`:'';
  return `${leg(p,i)}<article class="wb-item${beside?' is-beside':''}${eats(p)?' is-eat':''}${done?' is-recorded':''}" data-item="${esc(p.id)}" data-kind="${esc(p.category)}">${timed?when:`<span class="w-ordinal">${i+1}</span>`}<button type="button" class="wb-sort" data-sort="${esc(p.id)}" ${p.ticketLocked===true?'disabled title="车票已锁定"':''} aria-label="${esc(sortLabel)}">${mark(p.ticketLocked===true?'lock':'grip')}</button><button type="button" class="wb-map-jump" data-map-focus="${esc(p.id)}" aria-label="在地图上查看${esc(p.name)}">${icon(p.category)}</button><div class="wb-item-body"><button type="button" class="wb-item-main" data-edit-item="${esc(p.id)}"><span class="wb-item-title"><strong>${esc(p.name.replace(/^示例·/,''))}</strong>${eats(p)?'<i class="wb-item-eat">吃</i>':''}${filmMark(p)}</span></button>${beside}<div class="wb-item-meta">${timed?'':when}${stay}${lock}</div>${filmShotLine(p)}</div><button type="button" class="wb-record${done?' is-done':''}" data-record-item="${esc(p.id)}" aria-label="${done?'查看':'打卡'} ${esc(p.name.replace(/^示例·/,''))} 的记录">${done?'已打卡':'打卡'}</button><button type="button" class="wb-item-more" data-item-menu="${esc(p.id)}" aria-haspopup="${selectable?'menu':'dialog'}" aria-expanded="false" aria-label="「${esc(p.name.replace(/^示例·/,''))}」${selectable?'的更多操作：编辑这一站、找类似地点':p.ticketLocked===true?'查看票面':'编辑安排'}">${mark("dots")}</button>${conflictAction(stop,p,i)}</article>${shelfBar}`;
 }
 /* 点卡片上那段时刻 → 就地起一条时间轴：时一列、分一列，各滚各的，中间那两道细线之间
   就是「定在这一刻」。定下之后这一站有了自己的开始时间，挡位自然变成「守时点位」
   （见 lib/anchors.js 的 lockLevel：有 fixedStart 就是守时），后面的站按新时刻重排 ——
   这是用户亲手钉的点，比自动排出来的可信，所以不再问「要不要顺延」。
   服务端已有 setTime：它顺手按新的开始时间把这一天的站重新排一遍，
   前台不需要再算一次代价（重排后 conflicts 会照常出现在行程提示里）。 */
 function openTimePicker(id,opener){
  if(busy||getRun())return;
  const index=plan.stops.findIndex(stop=>stop.place.id===id),stop=plan.stops[index];
  if(index<0||!stop||stop.timeUncertain)return;
  /* 挂在 body 上、按视口定位：手机上面板自己就比视口多出十几像素（#workbench-area 的高度
     从顶栏下面算，底边落在视口外），贴面板底的话「排到这一刻」会被切掉一半。 */
  document.querySelector('.wb-timepick header [data-wt-cancel]')?.click();
  const name=String(stop.place.name).replace(/^示例·/,'');
  const current=localClock(stop.begin);
  const [currentHour,currentMinute]=current.split(':').map(Number);
  const hours=Array.from({length:24},(_,i)=>String(i).padStart(2,'0'));
  /* 分钟按 5 分钟一档；现在这一站若是 09:43 这种不在档上的时刻，把它自己塞进来，
     否则一打开「滚到 09:45」，看着像把原来的时间改了。 */
  const minutes=[...new Set([...Array.from({length:12},(_,i)=>String(i*5).padStart(2,'0')),String(currentMinute).padStart(2,'0')])].sort();
  const wrap=document.createElement('div');
  wrap.className='wb-timepick-wrap';
  wrap.innerHTML=`<button type="button" class="wb-timepick-mask" data-wt-cancel aria-label="收起时间轴"></button><section class="wb-timepick" role="dialog" aria-label="改「${esc(name)}」的开始时间"><header><div><strong>${esc(name)}</strong><small>滚到哪一刻，就从哪一刻开始</small></div><button type="button" data-wt-cancel aria-label="关闭时间选择" data-ui-dismiss>${uiIcon('close')}</button></header><div class="wt-wheels"><i class="wt-band" aria-hidden="true"></i><div class="wt-col" data-wt="hour" tabindex="0" role="listbox" aria-label="小时">${hours.map(hour=>`<button type="button" class="wt-cell" role="option" data-wt-value="${hour}">${hour}</button>`).join('')}</div><span class="wt-colon" aria-hidden="true">:</span><div class="wt-col" data-wt="minute" tabindex="0" role="listbox" aria-label="分钟">${minutes.map(minute=>`<button type="button" class="wt-cell" role="option" data-wt-value="${minute}">${minute}</button>`).join('')}</div></div><p class="wt-hint">${stop.place.fixedStart?`这一站现在是「${esc(lockLabel(stop.place))}」，改这里等于换掉钉住的时刻。`:'定下之后这一站变成「守时点位」：开始时间不再被往后挪，后面的站跟着顺延。'}</p><footer>${stop.place.fixedStart?'<button type="button" class="wt-auto" data-wt-auto>恢复自动安排</button>':''}<span class="wt-preview" role="status"></span><button type="button" class="primary" data-wt-save>排到这一刻</button></footer></section>`;
  document.body.appendChild(wrap);
  const columns=[...wrap.querySelectorAll('.wt-col')];
  /* 步长取格子自己的高度，不写死 40 —— 手机那一档行高是 35，写死的话滚三格就差半行，
     停下来的位置与中间那两条细线对不上。 */
  const ITEM=()=>columns[0].firstElementChild?.offsetHeight||40;
  const readIndex=col=>Math.max(0,Math.min(Math.round(col.scrollTop/ITEM()),col.children.length-1));
  const reduceTimeMotion=()=>Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const scrollToIndex=(col,index,behavior='auto')=>{col.scrollTo({top:index*ITEM(),behavior:reduceTimeMotion()?'auto':behavior});};
  const preview=wrap.querySelector('.wt-preview');
  const paint=()=>{
   const value=`${columns[0].children[readIndex(columns[0])].dataset.wtValue}:${columns[1].children[readIndex(columns[1])].dataset.wtValue}`;
   for(const col of columns)col.querySelectorAll('.wt-cell').forEach((cell,i)=>cell.classList.toggle('is-on',i===readIndex(col)));
   preview.textContent=value===current?`现在就是 ${current}`:`${current} → ${value}`;
   const save=wrap.querySelector('[data-wt-save]');
   save.disabled=value===current||busy;
   return value;
  };
  /* 先把两列的上下留白补到「正好能滚一行到中间」，再定位到当前时刻。
     留白得按像素写：百分比 padding 在垂直方向按宽度算，量出来是错的。 */
  const seat=()=>{
   const pad=Math.max(0,(columns[0].clientHeight-ITEM())/2);
   for(const col of columns)col.style.paddingBlock=`${pad}px`;
   scrollToIndex(columns[0],hours.indexOf(String(currentHour).padStart(2,'0')));
   scrollToIndex(columns[1],minutes.indexOf(String(currentMinute).padStart(2,'0')));
   paint();
  };
  seat();
  let frame=0;
  for(const col of columns){
   col.addEventListener('scroll',()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;paint();});},{passive:true});
   col.addEventListener('keydown',event=>{
    if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
    event.preventDefault();
    scrollToIndex(col,Math.max(0,Math.min(readIndex(col)+(event.key==='ArrowDown'?1:-1),col.children.length-1)),'smooth');
   });
  }
  /* 转屏、拉起输入法、面板被拖高，列高都会变：留白和位置跟着重算一次。 */
  const resize=new ResizeObserver(()=>{if(frame)cancelAnimationFrame(frame);frame=0;seat();});
  resize.observe(columns[0]);
  const close=()=>{
   resize.disconnect();if(frame)cancelAnimationFrame(frame);wrap.remove();
   const target=opener?.isConnected?opener:host.querySelector('[data-time-item="'+CSS.escape(id)+'"]');
   target?.focus({preventScroll:true});
  };
  columns[0].focus({preventScroll:true});
  wrap.addEventListener('keydown',event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(!busy)close();}
  });
  const commit=async(value,message)=>{
   const ok=await planEdit({type:'setTime',index,value});
   close();
   if(!ok)return;
   if(!value)return status(message);
   /* 排程有物理下界（上一站离开 + 路上时间、当天出发时刻、开门时间）：挑的时刻太早，
     它不会硬把人提前，只会记一条「无法在指定的时刻开始」。这时候别说「已更新」——
     卡片上还是原来那个时间，用户会以为按钮没生效。 */
   const after=plan.stops.find(stop=>stop.place.id===id);
   const landed=after&&!after.timeUncertain?localClock(after.begin):'';
   if(landed&&landed!==value)return status(`这一站没能排到 ${value}：最早 ${landed} 到得了，行程下面写着原因`,true);
   status(message);
  };
  wrap.addEventListener('click',async event=>{
   /* 这一层是贴在面板上的浮层，点它里面的东西别再冒到面板的点击分发里去。 */
   event.stopPropagation();
   const button=event.target.closest('button');
   if(!button)return;
   if(button.hasAttribute('data-wt-cancel')){if(!busy)close();return;}
   if(button.hasAttribute('data-wt-save')){
    const value=paint();
    if(value===current||busy)return;
    button.disabled=true;
    return commit(value,`「${name}」从 ${value} 开始${index<plan.stops.length-1?'，后面的站跟着顺延':''}`);
   }
   if(button.hasAttribute('data-wt-auto')){button.disabled=true;return commit('','已恢复自动安排');}
   const col=button.parentElement;
   if(col?.dataset.wt){scrollToIndex(col,[...col.children].indexOf(button),'smooth');if(reduceTimeMotion())paint();else setTimeout(paint,220);}
  });
 }
 function showIssues(){
  const box=$('.wb-issues');
  if(!box)return;
  if(sheet.classList.contains('is-collapsed'))snapPanel(.8);
  box.open=true;
  box.scrollIntoView({block:'start'});box.querySelector('summary')?.focus({preventScroll:true});
 }
 let focusId='',insertion=null;
 const hints=new Map();
 const hintKey=()=>plan.id+'|'+selected;
 const before=date=>insertion?.date===date&&insertion.plan===plan.id?{beforeId:insertion.id}:{};
 const cancelDayDrag=bindDayDrag(sheet,{getDays:()=>ws.days,canDrag:()=>!busy&&!getRun()&&!drag&&!dialog.open,
  onMove:moveDay,onRemove:removeDay,isLocked:d=>!!lockedTicketOn(d.date)});
 new MutationObserver(()=>{if(host.hidden)cancelDayDrag();}).observe(host,{attributes:true,attributeFilter:['hidden']});
 const tool=$('[data-map-tools-toggle]');
 $('.wb-map').insertAdjacentHTML('beforeend',`<div class="w-map-fast"><button data-zoom="1" aria-label="放大地图">${icon('add')}</button><button data-zoom="-1" aria-label="缩小地图">${icon('minus')}</button><button data-expand aria-label="查看时间轴"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 6h.5M4 12h.5M4 18h.5M9 6h11M9 12h11M9 18h11"/></svg></button></div>`);
 tool.querySelector('svg').outerHTML=mark('dots');
 $('.wb-map-tools-panel').insertAdjacentHTML('afterbegin',`<button type="button" data-cycle-journey aria-label="打开旅途视图"><span class="wb-map-action-icon">${icon('cycle')}</span><span class="wb-map-action-label">旅途</span></button>`);
 $('.wb-map').insertAdjacentHTML('beforeend',`<button type="button" data-overview aria-label="查看地图全程">${icon('fit')}</button>`);
 // 面板停稳后按地图真实可见空间重新放置离线标记。
 function refreshViewport(){
  const area=host.getBoundingClientRect(),frame=sheet.getBoundingClientRect();
  if(!area.height)return;
  host.style.setProperty('--sheet-top',(frame.top-area.top)+'px');
  map.reflow();
 }
 const viewportObserver=new ResizeObserver(refreshViewport);
 viewportObserver.observe(sheet);
 sheet.addEventListener('transitionend',e=>{if(e.target===sheet)refreshViewport();});
 function renderPeek(){
  const d=day();if(!d)return;
  const index=Math.max(0,d.items.findIndex(p=>p.id===focusId));
  focusId=d.items[index]?.id||'';
  $('.wb-peek').innerHTML=peek(d,index,plan.stops,names,esc,localClock);
  if(getRun()&&$('.wpeek-leg'))$('.wpeek-leg').disabled=true;
 }
 function previewPin(id){
  const d=ws.days.find(x=>x.items.some(p=>p.id===id));if(!d)return;
  focusId=id;
  if(d.date!==selected){selected=d.date;render();}else renderPeek();
  if(window.matchMedia('(max-width:640px)').matches)snapPanel(.25);
  revealStation();
 }
 function revealStation(){
  for(const row of content.querySelectorAll('[data-item]')){
   const match=row.dataset.item===focusId;row.classList.toggle('is-map-choice',match);
   if(match&&panelRatio===.8)content.scrollTop+=row.getBoundingClientRect().top-content.getBoundingClientRect().top-50;
  }
 }
 function timeline(d){
  return `<button type="button" class="w-timeline" data-stats><b>时间轴 ${icon('forward')}</b><span>${summary(d.items,plan.stops)}</span></button>`;
 }
 function suggestion(d){
  if(getRun())return '<p class="wb-day-empty">这一天没有安排</p>';
  const index=hints.get(hintKey())??0;
  if(index<0)return `<button class="w-first" data-add-type="place">${icon('add')} 添加第一站</button>`;
  const tip=idea(d,ws.pool,index,plan.request);
  return `<section class="w-idea"><span class="w-postcard" aria-hidden="true"></span><b>${icon('assistant')} 行程助手</b><h2>${esc(tip.title)}</h2><p>${esc(tip.body)}</p><div><button data-use-idea>帮我安排 ${icon('forward')}</button><button data-swap-idea>${icon('refresh')} 换个想法</button><button data-hide-idea>自己安排</button></div></section>`;
 }
 function simple(title,body){
  dialogType='options';showDialog(title,body);dialog.classList.add('wb-simple');
 }
 async function moveDay(date,targetDate){
  if(getRun()||!checkTimes()||busy||date===targetDate)return;
  if(await save('reorderDay',{date,targetDate},true)){
   selected=targetDate;content.scrollTop=0;render();
   status('已调整到 '+shortDay(targetDate)+'，可撤销');
  }
 }
 function dates(){
  const editable=!getRun();
  const list=ws.days.map((d,i)=>{
   const move=(offset,dir)=>`<button aria-label="${shortDay(d.date)}${offset<0?'前移':'后移'}" data-move="${d.date}" data-target="${ws.days[i+offset]?.date||''}" ${ws.days[i+offset]?'':'disabled'}>${icon(dir)}</button>`;
   return `<div class="w-date-line"><button data-pick-date="${d.date}">${shortDay(d.date)} ${week(d.date)}<small>${d.items.length} 站</small></button>${editable&&ws.days.length>1?move(-1,'back')+move(1,'forward')+`<button data-remove-day="${d.date}" aria-label="移除${shortDay(d.date)}">移除</button>`:''}</div>`;
  }).join('');
  simple('行程日期',`${editable&&ws.days.length>1?'<p>长按日期左右排序，拖到底部移除。</p>':''}${list}<div class="w-manage">${editable?`<button data-settings>${icon('settings')} 出行设置</button>${ws.days.length<7?`<button data-add-day>${icon('add')} 添加日期</button>`:''}`:''}<button data-cycle-journey>${icon('cycle')} 旅途</button></div>`);
 }
 function companions(d){return (d.companions??plan.request.companions??[]).map(p=>p.name).join('、')||'同行人';}
 function daySummary(d){
  const time=timeDrafts.get(d.date)?.value||d,mode=plan.request.transport;
  return `<button type="button" class="wb-day-summary" data-day-options aria-label="当天设置，${esc(time.startTime)} 到 ${esc(time.endTime)}，${names[mode]}，${esc(companions(d))}"><span>${mark('clock')} ${esc(time.startTime)} – ${esc(time.endTime)}</span><span>${mark(mode)} ${names[mode]}</span><span>${icon('people')} <i>${esc(companions(d))}</i> ${icon('down')}</span></button>`;
 }
 function openDay(){
  const d=day(),time=timeDrafts.get(d.date)?.value||d;
  const field=(key,label,value)=>`<label class="w-pref wb-day-clock">${label}时间<span>${esc(value)}</span><input type="time" data-day-${key} value="${esc(value)}" aria-label="当天${label}时间" aria-describedby="w-clock-alert">${mark('clock')}</label>`;
  simple('当天设置',field('start','出发',time.startTime)+field('end','结束',time.endTime)+`<div id="w-clock-alert" class="wb-clock-error" role="alert" hidden></div>
   <label class="w-pref">交通偏好 <small>整趟默认</small><select id="wb-preferred-mode" aria-label="交通偏好，整趟默认">${Object.entries(names).map(([key,name])=>`<option value="${key}" ${plan.request.transport===key?'selected':''}>${name}</option>`).join('')}</select>${icon('down')}</label>
   <button class="w-pref" data-people>同行人<span>${esc(companions(d)==='同行人'?'选择':companions(d))}</span>${icon('down')}</button>
   <button class="w-done" data-day-done>完成</button>`);
  paintTime();
 }
 function editorAction(b){
  if(b.hasAttribute('data-trip-heading')){
   const input=plan.request.title||plan.title||'';
   const paths=[...document.querySelectorAll('#page-path [data-path-index]')];
   simple('行程选项',`${getRun()?'':`<form id="w-title"><input name="heading" aria-label="行程名称" maxlength="32" placeholder="${esc($('.wb-heading h1 span').textContent)}" value="${esc(input)}" required><button>改名</button></form>
    <button class="w-pref" data-settings>出行设置 ${icon('forward')}</button>`}
    <button class="w-pref" data-dates>管理日期 ${icon('forward')}</button>
    <button class="w-pref" data-cycle-journey>旅途预览 ${icon('forward')}</button>
    <div class="w-manage">${paths.map(el=>`<button data-ancestor="${Number(el.dataset.pathIndex)}">${icon('back')} ${esc(el.textContent)}</button>`).join('')}</div>`);
  }else if(b.hasAttribute('data-ancestor')){
   dialog.close();document.querySelector('#page-path [data-path-index="'+Number(b.dataset.ancestor)+'"]')?.click();
  }else if(b.hasAttribute('data-stats')){
   const d=day();
   simple('当天时间轴',`<p>${shortDay(selected)} · ${summary(d.items,plan.stops)}</p>`+d.items.map((p,i)=>{
    const stop=plan.stops.find(x=>x.place.id===p.id);
    const time=stop&&!stop.timeUncertain?localClock(stop.begin)+' – '+localClock(stop.leave):'时间待补';
    return `<button class="w-pref" data-jump="${esc(p.id)}">${i+1}. ${esc(p.name.replace(/^示例·/,''))}<span>${esc(time)}</span>${icon('forward')}</button>`;
   }).join('')+'<button class="w-done" data-overview>查看地图</button>');
  }else if(b.dataset.jump){dialog.close();focusId=b.dataset.jump;revealStation();renderPeek();}
  else if(b.hasAttribute('data-overview')){
   if(dialog.open)dialog.close();
   map.closeDetail();snapPanel(.25);map.fit();
  }else if(b.hasAttribute('data-expand')){
   map.closeDetail();snapPanel(.8);requestAnimationFrame(revealStation);
  }else if(b.dataset.step){
   const list=day().items,p=list[list.findIndex(x=>x.id===focusId)+Number(b.dataset.step)];
   if(p){focusId=p.id;renderPeek();map.focus(p.id,{preview:true});revealStation();}
  }else if(b.hasAttribute('data-dates'))dates();
  else if(b.dataset.pickDate){dialog.close();map.closeDetail();selectDay(b.dataset.pickDate);}
  else if(b.dataset.move)moveDay(b.dataset.move,b.dataset.target);
  else if(getRun())return false;
  else if(b.hasAttribute('data-day-options'))openDay();
  else if(b.hasAttribute('data-day-done')){if(!timeDrafts.get(selected)?.error)dialog.close();}
  else if(b.dataset.insert){insertion={id:b.dataset.insert,date:selected,plan:plan.id};formFor('place',selected);}
  else if(b.hasAttribute('data-use-idea'))onAssistant?.(plan,selected,idea(day(),ws.pool,hints.get(hintKey())||0,plan.request).prompt);
  else if(b.hasAttribute('data-swap-idea')||b.hasAttribute('data-hide-idea')){
   hints.set(hintKey(),b.hasAttribute('data-hide-idea')?-1:(hints.get(hintKey())||0)+1);
   $('.wb-items').innerHTML=suggestion(day());
  }else return false;
  return true;
 }

 function paintTime(){
  const draft=timeDrafts.get(selected),box=dialog.open&&dialog.classList.contains('wb-simple')&&$('.wb-clock-error')||$('#wb-time-error');
  if(!box)return;
  box.hidden=!draft?.error;
  box.innerHTML=draft?.error?`<span>${esc(draft.error)}</span>${draft.retry?'<button type="button" data-time-retry>重试</button>':''}<button type="button" data-time-reset>还原</button>`:'';
  for(const input of host.querySelectorAll('.wb-day-clock input')){
   input.setAttribute('aria-invalid',draft?.error?'true':'false');
   input.previousElementSibling.textContent=input.value||'--:--';
  }
 }
 // 一天只有一对待保存时刻。输入顺序任意，未配对或被拒的两个值都保留。
 function changeTime(){
  if(getRun())return;
  const date=selected;
  const value={startTime:$('[data-day-start]').value,endTime:$('[data-day-end]').value};
  const error=!value.startTime||!value.endTime?'请补全两个时间':value.endTime<=value.startTime?'结束需晚于出发，请调整时间':'';
  const draft={value,error};
  // Map 以最后一次填写的顺序排队，避免慢网时第二天抢先落库。
  timeDrafts.delete(date);timeDrafts.set(date,draft);paintTime();
  status(error?'时段未保存':'正在保存时段…',!!error);
  if(!error)queueTime(date,draft);
 }
 function queueTime(date,draft){
  setTimeout(async()=>{
   if(timeDrafts.get(date)!==draft||getRun())return;
   if(busy||[...timeDrafts.values()].find(pair=>!pair.error)!==draft)return queueTime(date,draft);
   const ok=await save('day',{date,value:draft.value});
   if(timeDrafts.get(date)===draft){
    if(ok)timeDrafts.delete(date);
    else {draft.error=$('.wb-status').textContent||'时段未保存';draft.retry=true;}
    if(date===selected)paintTime();
   }
   const current=timeDrafts.get(selected);
   if(current)status(current.error?'时段未保存':'正在保存时段…',!!current.error);
   else if(timeDrafts.size){
    const [pending,other]=timeDrafts.entries().next().value;
    status(shortDay(pending)+(other.error?'时段未保存':'正在保存时段…'),!!other.error);
   }
  },180);
 }
 function checkTimes(){
  if(!timeDrafts.size)return true;
  const date=timeDrafts.keys().next().value;
  if(selected!==date)selectDay(date);
  content.scrollTop=0;status('请先保存或还原时段',true);if(dialog.open)$('.wb-dialog-error').textContent='请先保存或还原时段';
  return false;
 }
 function render(){
  if(!plan)return;rememberDay();const scroll=content.scrollTop;$('.wb-subtitle').textContent=(getRun()?(getRun().status==='ended'?'行程已结束':'出行中'):plan.hasPendingEdit?'修改待确认':plan.request.isDraft?'编辑草稿':'调整行程');{
   const from=plan.request.date,to=plan.request.endDate||from,days=ws.days.length;
   /* 同一天出发和结束，写一个日期就够；一天行程也不用再报一次「1 天」 —— 下面那排标签就是这一天。 */
   const range=dateCaption(from,to)+(plan.request.dateMode==='flexible'?' · 灵活':'');
   const first=from.slice(5).replace('-','/'),last=to.slice(from.slice(0,7)===to.slice(0,7)?8:5).replace('-','/');
   const short=from===to?first:plan.request.dateMode==='flexible'?(days===2?first+'、'+last:first+' 起 · '+days+' 天'):first+'–'+last;
   $('.wb-sheet-title strong').innerHTML=`<span class="wb-range">${esc(range)}</span><span class="wb-compact-range" aria-hidden="true">${esc(short)}</span>`;
   $('.wb-date-edit').title=range;
   $('.wb-date-edit').classList.toggle('is-long',range.length>15);
   $('.wb-date-edit').setAttribute('aria-label',`修改日期，${from} 至 ${to}，共 ${days} 天`);
  }
  cancelDayDrag();
  $('.wb-tabs').innerHTML=ws.days.map((d,i)=>{
   const label=`第 ${i+1} 天，${d.date}，${week(d.date)}`;
   return `<span class="wb-day-tab" role="presentation"><button type="button" role="tab" id="wb-tab-${esc(d.date)}" aria-controls="wb-day-panel" aria-label="${label}" aria-selected="${d.date===selected}" tabindex="${d.date===selected?0:-1}" data-day="${esc(d.date)}"><b>${Number(d.date.slice(8))}</b> <small>${week(d.date)}</small></button></span>`;
  }).join('');
  const d=day();
  if(d){content.setAttribute('aria-labelledby','wb-tab-'+d.date);revealDay();}
  const arranged=d?.items.length||0,pending=ws.pool.length;
  $('.wb-heading h1 span').textContent=plan.request.title||plan.title||(plan.request.city?plan.request.city.replace(/市$/,'')+'之旅':'安排行程');
  $('.wb-subtitle').hidden=!plan.hasPendingEdit&&!getRun();
  sheet.classList.toggle('wb-blank',!arranged&&!pending&&!getRun());
  sheet.classList.toggle('wb-readonly',!!getRun());
  renderPeek();
  if(!busy&&timeDrafts.get(selected)?.error)status('时段未保存',true);
  else if(!busy)status(getRun()?'安排已锁定':pending?'待安排的地点会保留':'修改会自动保存');
  $('[data-plan-invite]').hidden=getRun()?.status==='ended';
  packing.sync(plan,ws);
  if(!d){content.innerHTML='<button data-dates>添加日期</button>';return;}
  content.innerHTML=`${daySummary(d)}<div id="wb-time-error" role="alert" hidden></div><div class="wb-items" aria-label="当天已安排事项">${d.items.length?timeline(d)+d.items.map(row).join(''):suggestion(d)}</div><section class="wb-pending" aria-label="待安排" ${ws.pool.length?'':'hidden'}><div><h2>待安排 <small>${ws.pool.length}</small></h2></div>${ws.pool.map(p=>{const host=poolBackupHost(p.id);return `<article><span>${icon(p.category)}<strong>${esc(p.name.replace(/^示例·/,''))}</strong>${host>=0?`<small class="wb-pool-host">备选 · 挂在第 ${host+1} 站</small>`:''}</span><span class="wb-pool-acts"><button type="button" class="wb-pool-more" data-pool-menu="${esc(p.id)}" aria-label="把${esc(p.name)}安排成某一站的备选" aria-haspopup="menu">⋯</button><button type="button" data-assign="${esc(p.id)}" aria-label="将${esc(p.name)}加入当天">${uiIcon('add')}</button></span></article>`;}).join('')}</section>${plan.returnLeg&&plan.stops.at(-1)?.place.id===d.items.at(-1)?.id?legRow({id:'$return'},plan.returnLeg,'返回出发位置'):''}${plan.issues?.length?`<details class="wb-issues"${issuesOpen?' open':''}><summary>${uiIcon('forward','ui-disclosure')}查看排程提醒 · ${plan.issues.length}</summary><ul>${plan.issues.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details>`:''}`;
  paintTime();
  if(getRun())content.insertAdjacentHTML('afterbegin','<section id="wb-run-controls">'+runHtml()+'</section>');
  // 三个入口现在恒在：没有「旅途」那一屏了，标签行永远停在某一天。
  const addbar=$('.wb-addbar');addbar.hidden=false;addbar.innerHTML=addBarButtons();
  /* 出行开始后锁定的是「排程」：排序、加减地点、每天出发/结束时间。
     当天备注与当天照片属于记录，随时能写 —— 它们不在这一屏了，搬进了准备清单的「当天备注」那一行。 */
  if(getRun())host.querySelectorAll('[data-day-options],[data-insert],[data-sort],[data-edit-item],[data-leg],[data-add-type],[data-add-day],[data-origin-toggle],[data-origin-edit],[data-assign],[data-people],[data-day-start],[data-day-end],[data-undo],[data-settings],[data-lock],[data-time-item],[data-item-menu],[data-pool-menu],[data-item-shelf],[data-fix-conflict]').forEach(el=>el.disabled=true);else host.querySelectorAll('[data-settings]').forEach(el=>el.disabled=false);
  /* 「行程助手」不在这张锁定名单里。它只是打开一段对话，本身不改排程；
     以前跟着排程一起被禁掉，行程结束之后按钮就在那儿、谁也点不动，也不报错。
     能不能改计划由服务端判断：出行中被拒，结束后只读复盘。 */
  host.querySelectorAll('[data-ai-assistant]').forEach(el=>el.disabled=false);
  // 这枚按钮只说两件事：草稿还没定下来就「确认行程」，定下来了就「进入旅途」。
  // 「开始出行」不再是它 —— 开场是旅途里那一下「逛完了」。
  const confirm=$('.wb-footer [data-confirm]');confirm.hidden=Boolean(getRun());confirm.textContent=plan.status==='infeasible'&&plan.stops.length?'查看冲突':plan.request.isDraft?'确认行程':'进入旅途';confirm.disabled=!plan.stops.length;$('.wb-footer [data-undo]').disabled=Boolean(getRun())||plan.version<=1;map.set({...plan,workspace:ws},d.date);content.scrollTop=scroll;
 }
 function showDialog(title,html){dialog.classList.remove('wb-simple');$('.wb-dialog header h2').textContent=title;$('.wb-dialog-body').innerHTML=html;$('.wb-dialog-error').textContent='';if(!dialog.open)dialog.showModal();dialog.scrollTop=0;}
// 加一天的目标日期 = 当前行程结束日期的次日（与「＋ 新增日期」表单的默认值同一算法）。
function nextDayDate(){return tripDate(plan.request.endDate||plan.request.date,1);}
// 加一天 → 勾选日历：点「＋」弹出一轮月历，勾哪几天就加哪几天（可跳着选，行程自动转灵活出行）。
function openAddDayPicker(button){
  const previousCancel=document.querySelector('.wb-daypick .wd-cancel');if(previousCancel){previousCancel.click();return;}
  if(!button)return;
  const have=new Set(ws.days.map(d=>d.date)),remain=7-ws.days.length;
  const picked=new Set();let view=nextDayDate().slice(0,7);
  const pop=document.createElement('div');
  pop.className='wb-daypick';pop.setAttribute('role','dialog');pop.setAttribute('aria-label','勾选要新增的日期');pop.tabIndex=-1;
  const paint=()=>{
   const [y,m]=view.split('-').map(Number);
   const startDow=new Date(Date.UTC(y,m-1,1)).getUTCDay(),dim=new Date(Date.UTC(y,m,0)).getUTCDate();
   const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
   let cells='';
   for(let i=0;i<startDow;i++)cells+='<i></i>';
   for(let d=1;d<=dim;d++){
    const date=`${view}-${String(d).padStart(2,'0')}`;
    const gone=have.has(date),full=!gone&&!picked.has(date)&&picked.size>=remain;
    cells+=`<button type="button" class="wd-d${gone?' gone':''}${picked.has(date)?' on':''}${full?' full':''}" data-date="${date}" ${gone||full?'disabled':''} aria-pressed="${picked.has(date)}" aria-label="${date}${gone?'（已在行程里）':''}">${d}${date===today?'<i class="dot"></i>':''}</button>`;
   }
   pop.innerHTML=`<header><button type="button" class="wd-nav" data-nav="-1" aria-label="${uiName('prevMonth')}">${uiIcon('prevMonth')}</button><b>${y} 年 ${m} 月</b><button type="button" class="wd-nav" data-nav="1" aria-label="${uiName('nextMonth')}">${uiIcon('nextMonth')}</button></header>
    <div class="wd-week">${'日一二三四五六'.split('').map(w=>`<span>${w}</span>`).join('')}</div>
    <div class="wd-grid">${cells}</div>
    <footer><small>${remain<=0?'行程已排满 7 天':remain-picked.size>0?`还能勾 ${remain-picked.size} 天 · 跳着选会自动转灵活出行`:'勾满了，点「添加」生效'}</small><span><button type="button" class="wd-cancel">取消</button><button type="button" class="wd-add"${picked.size?'':' disabled'}>添加${picked.size?` ${picked.size} 天`:''}</button></span></footer>`;
  };
  paint();
  pop.style.position='fixed';
  const r=button.getBoundingClientRect();
  pop.style.top=Math.max(8,Math.min(r.bottom+8,window.innerHeight-356))+'px';
  pop.style.right=Math.max(8,window.innerWidth-r.right)+'px';
  document.body.appendChild(pop);pop.focus();
  const close=(restore=true)=>{
   pop.remove();document.removeEventListener('mousedown',outside,true);document.removeEventListener('keydown',onEsc,true);
   if(restore)(button.isConnected?button:host.querySelector('[data-add-day]'))?.focus({preventScroll:true});
  };
  const onEsc=e=>{if(e.key==='Escape'){e.preventDefault();if(!busy)close();}};
  const outside=e=>{if(!busy&&!pop.contains(e.target)&&e.target!==button&&!button.contains(e.target))close(false);};
  document.addEventListener('mousedown',outside,true);
  document.addEventListener('keydown',onEsc,true);
  pop.addEventListener('click',async e=>{
   const nav=e.target.closest('.wd-nav');
   if(nav){const [y,m]=view.split('-').map(Number),next=new Date(Date.UTC(y,m-1+Number(nav.dataset.nav),1));view=next.toISOString().slice(0,7);paint();return;}
   if(e.target.closest('.wd-cancel')){if(!busy)close();return;}
   const cell=e.target.closest('.wd-d');
   if(cell&&!cell.disabled){
    const date=cell.dataset.date;
    picked.has(date)?picked.delete(date):picked.add(date);
    paint();return;
   }
   const add=e.target.closest('.wd-add');
   if(add&&!add.disabled){
    const dates=[...picked].sort();if(!dates.length)return;
    add.disabled=true;
    // 失败时保留弹层让用户改选 —— save() 已把服务端原因（如住宿冲突）写进状态行。
    if(await save('addDays',{dates})){
     close();
     selected=dates.at(-1);render();content.scrollTop=0;
     status(`已添加 ${dates.length} 天 · ${dates.map(d=>d.slice(5)).join('、')}，可以直接往上加安排`);
    }else{add.disabled=false;paint();}
   }
  });
}
 /* 「＋ 新增日期」是整段行程的操作，不该藏在一个点位的弹窗里 ——
   要加天数走上面日期标签行那枚「＋」。这里只留「这一站属于哪天」。 */
function dateTarget(date,label='安排至'){return `<div class="wb-date-target"><label class="wb-target">${label} <select id="wb-target-day">${dateOptions(date)}</select></label></div>`;}
 // 添加安排：三个入口是行程面板里常驻的一条，钉在「撤销 / 保存」那行上方（不再是内容里跟着滚的按钮）。
// 面板本身是 flex 竖排（内容 flex:1 + 底部 flex:none），所以这个元素只要放在 footer 前面就会永远可见。
function addBarButtons(){return [['place','地点'],['lodging','住宿'],['journey','交通']].map(([type,label])=>`<button type="button" data-add-type="${type}">${icon(type)}<span>${label}</span></button>`).join('');}
 function targetDate(){return dialog.open&&$('#wb-target-day')?.value||selected;}
// 「在哪个范围找」的三级级联。上游（「地点」卡）已强制填到区县，这里默认沿用同一省市，用户可自行改。
const scopeCache=new Map();
async function scopeChildren(code){if(!scopeCache.has(code))scopeCache.set(code,(await api('/api/districts?code='+encodeURIComponent(code))).items);return scopeCache.get(code);}
function scopeSelect(level){return $('#wb-search [data-scope="'+level+'"]');}
function scopeName(level){return scopeSelect(level)?.selectedOptions[0]?.dataset.name||'';}
function scopeText(){return ['province','city','district'].map(scopeName).filter(Boolean).join(' · ');}
function fillScope(level,items,label){const sel=scopeSelect(level);if(!sel)return;sel.innerHTML=`<option value="">${esc(label)}</option>`+items.map(item=>`<option value="${esc(item.adcode)}" data-name="${esc(item.name)}">${esc(item.name)}</option>`).join('');}
function selectScopeByName(level,name){const sel=scopeSelect(level);if(!sel||!name)return false;const hit=[...sel.options].find(option=>option.dataset.name===name);if(!hit)return false;sel.value=hit.value;return true;}
function paintScopeHint(){
 const box=$('#wb-scope-hint');if(!box)return;
 const district=scopeName('district'),city=scopeName('city');
 box.textContent=district?`已锁到 ${district}：结果只来自这个区县，搜不到就放宽到「全部」或换范围。`:city?`按 ${city} 查找：该市没有匹配时，地图服务可能带出其他城市的结果。`:'还没选范围，先选省、市再搜索。';
}
async function loadScopeDistricts(){
 const city=scopeSelect('city');if(!city)return;
 const code=city.value;
 if(!code){fillScope('district',[],'全部区县');paintScopeHint();return;}
 try{const items=await scopeChildren(code);if(scopeSelect('city')!==city||city.value!==code)return;fillScope('district',items,'全部区县');paintScopeHint();}
 catch(error){if(scopeSelect('city')===city&&city.value===code)$('.wb-search-results').textContent=error.message;}
}
async function loadScopeCities(wantCity){
 const province=scopeSelect('province');if(!province)return;
 const code=province.value;
 if(!code){fillScope('city',[],'选择城市');fillScope('district',[],'全部区县');paintScopeHint();return;}
 try{
  const items=await scopeChildren(code);
  if(scopeSelect('province')!==province||province.value!==code)return;
  // 少数写法下高德把下级直接给成区县，这时把「市」补成省自身，区县照常可选。
  if(items.length&&items.every(item=>item.level==='district')){
   const name=province.selectedOptions[0]?.dataset.name||'';
   fillScope('city',[{adcode:code,name}],'选择城市');scopeSelect('city').value=code;
  }else{
   // 直辖市的下级被地图服务命名为「上海城区 / 重庆郊县」：把「XX城区」显示成省名（上海市），
   // 免得用户在一个并不存在的市名上做选择，也让后面的城市比较与 region 传参都用真实名字。
   const provinceName=province.selectedOptions[0]?.dataset.name||'';
   const cities=items.map(item=>/城区$/.test(item.name)&&provinceName?{...item,name:provinceName}:item);
   fillScope('city',cities,'选择城市');
   // 只有一个可选项（北京/上海/天津）就直接选中，省掉一次无意义的选择。
   if(!selectScopeByName('city',wantCity)){
    const sel=scopeSelect('city');
    if(cities.length===1&&sel.options[1])sel.value=sel.options[1].value;
   }
  }
  await loadScopeDistricts();
 }catch(error){if(scopeSelect('province')===province&&province.value===code)$('.wb-search-results').textContent=error.message;}
}
async function initScopeControls(date){
 const owner=scopeSelect('province');
 // 默认沿用「这一天已经在用的城市」，其次才是行程的活动区域 —— 多天跨省时前者更准。
 const want=(()=>{
  const day=ws.days.find(d=>d.date===date);
  const last=[...(day?.items||[])].reverse().find(item=>item.city);
  if(last)return {province:last.province,city:last.city,district:last.district};
  const region=plan.request.region;
  return {province:region?.province?.name,city:region?.city?.name||plan.request.city,district:region?.district?.name};
 })();
 try{
  const items=await scopeChildren('100000');
  if(scopeSelect('province')!==owner)return;
  fillScope('province',items,'选择省份');
  if(selectScopeByName('province',want.province))await loadScopeCities(want.city);
  else paintScopeHint();
 }catch(error){if(scopeSelect('province')===owner&&owner)$('.wb-search-results').textContent='区域列表加载失败：'+error.message;}
}
 function shortDay(date){return Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日';}
 function ticketDetail(p){
  const price=Number.isFinite(p.ticketPrice)?`<p>票价 ¥${p.ticketPrice.toFixed(2)} · 未自动记账</p>`:'';
  showDialog('车票已锁定',`<div class="wb-ticket"><h3>${esc(p.name)}</h3>
   <p>${esc(p.departure||'出发')} → ${esc(p.destination||'抵达')}</p>
   <p>${esc(p.ticketDate)} ${esc(p.fixedStart)} 出发<br>${esc(p.ticketArrivalDate)} ${esc(p.ticketEnd)} 抵达</p>
   ${price}${p.note?`<p>${esc(p.note)}</p>`:''}
   ${getRun()?'<p class="wb-help">出行记录已保存，车票保持锁定。</p>':`<p class="wb-help">锁定时保留票面时间和地点。解锁后可手动改期或移除。</p>
   <button type="button" data-unlock-ticket="${esc(p.id)}">解锁车票</button>`}</div>`);
 }
 function syncTarget(field){
  const target=$('#wb-target-day'),form=$('#wb-item-form');
  if(!dialog.open||!target)return;
  if(dialogType==='lodging'&&form){
   const start=form.elements.checkIn,end=form.elements.checkOut;
   const previous=form.dataset.checkIn||start.defaultValue;
   const date=field===start?start.value:target.value;
   if(!ws.days.some(d=>d.date===date)){
    $('.wb-dialog-error').textContent='请选择出行范围内的入住日期';
    return;
   }
   const nights=dayOffset(previous,end.value);
   if(date!==previous&&Number.isInteger(nights)&&nights>=0)end.value=tripDate(date,nights);
   form.dataset.checkIn=date;
   start.value=date;target.value=date;$('.wb-dialog-error').textContent='';
  }
  if(dialogType==='journey')paintRideTime();
  if(form)form.querySelector('.wb-save').textContent=(editId?'保存到 ':'加入 ')+shortDay(target.value);
  dialog.querySelectorAll('[data-add-caption]').forEach(el=>el.textContent='加入 '+shortDay(target.value));
 }
 async function formFor(type,date=selected,item=null){
  if(getRun())return;
  dialogType=type;editId=item?.id||null;
  if(item?.ticketLocked===true)return ticketDetail(item);
  /* 已经排进某一天的游玩地点不再问「安排至」：日子就是卡片所在的那天，
     真要换天走「移回待安排」再放到别的天。其余表单（住宿 / 交通 / 新增地点）照旧。 */
  const target=type==='place'&&item?.id?'':dateTarget(date,type==='people'?'日期':'安排至');
  if(type==='place'&&!item){
   showDialog('添加地点',`${target}<form id="wb-search"><div class="wb-scope"><span class="wb-scope-label">在哪个范围找</span><div class="wb-scope-selects"><select name="province" data-scope="province" aria-label="省份"><option value="">载入中…</option></select><select name="city" data-scope="city" aria-label="城市"><option value="">载入中…</option></select><select name="district" data-scope="district" aria-label="区县"><option value="">载入中…</option></select></div><p class="wb-scope-hint" id="wb-scope-hint">正在读取行程的活动区域…</p></div><input aria-label="搜索地点名称" name="query" placeholder="搜索店铺、景点或地址" required><button>搜索</button></form><div class="wb-search-results" role="status">输入名称查找真实地图候选；跨省请改上面的省市。</div><button type="button" data-manual>手动填写地点</button>`);
   await initScopeControls(date);
   return;
  }
  if(type==='people'){
   const token=++peopleVersion;showDialog('当天同行人',target+'<p>正在读取关系档案…</p>');
   try{const data=await api('/api/relationships');if(!dialog.open||dialogType!=='people'||token!==peopleVersion)return;const chosen=ws.days.find(d=>d.date===date)?.companions??plan.request.companions??[];
    const snapshots=unlistedCompanions(data.items,[...chosen,...(plan.request.companions||[])]);
    const checked=new Set(chosen.map(person=>person.id));
    const rows=[...snapshots,...data.items].map(person=>{
     const hint=person.id.startsWith('temp:')?'临时 · 只这一趟':person.snapshot?'行程中记录的同行人':person.relation||'';
     return `<label>${icon('people')}<input type="checkbox" name="person" value="${esc(person.id)}" data-name="${esc(person.name)}" data-kind="${esc(person.kind)}" ${checked.has(person.id)?'checked':''}><span>${esc(person.name)}<small>${esc(hint)}</small></span></label>`;
    });
    showDialog('当天同行人',`${target}<form id="wb-people"><div class="wb-people-list">${rows.join('')||'<p>还没有关系档案，可先到「个人」创建。</p>'}</div><button type="button" data-inherit>沿用整段行程的同行人</button><button class="primary">保存当天同行人</button></form>`);
   }catch(e){$('.wb-dialog-error').textContent=e.message;}return;
  }
  const p=item||{};let fields='';
  const stopIndex=item?plan.stops.findIndex(stop=>stop.place.id===item.id):-1;
  const mustGo=Boolean(p.mustGo);
  const level=lockLevel(plan.stops[stopIndex]?.place||p);
  /* 四档约束只限制编排（AI 重排、换一处）：弹窗里这两栏是用户亲手改，永远可编辑。
     「找类似地点」属于编排（换地点），必去 / 锁定挡住，守时 / 普通放行。 */
  /* 「找类似地点」四档都开：要不要备一处是用户说了算，档位挡的是编排，不是人。 */
  if(type==='lodging')fields=`<label>住宿名称<input name="name" value="${esc(p.name)}" required maxlength="80" placeholder="酒店、民宿或朋友家"></label><label>地址<input name="address" value="${esc(p.address)}" maxlength="180" placeholder="详细地址，位置尚未核实"></label><div class="wb-field-grid"><label>入住日期<input name="checkIn" type="date" required value="${p.checkIn||date}"></label><label>入住时间<input name="checkInTime" type="time" required value="${p.checkInTime||'18:00'}"></label><label>退房日期<input name="checkOut" type="date" required value="${p.checkOut||tripDate(date,1)}"></label><label>退房时间<input name="checkOutTime" type="time" required value="${p.checkOutTime||'09:00'}"></label></div>`;
  else if(type==='journey')fields=`${!item&&onScanTickets?'<button type="button" class="wb-scan" data-scan-tickets>识别车票</button>':''}<label>交通名称 / 车次<input name="name" value="${esc(p.name)}" required maxlength="80" placeholder="例如：高铁 G123"></label><label>交通类型<select name="journeyMode">${[['rail','火车 / 高铁'],['flight','飞机'],['bus','长途汽车'],['boat','轮船'],['other','其他']].map(([v,n])=>`<option value="${v}" ${v===p.journeyMode?'selected':''}>${n}</option>`).join('')}</select></label><div class="wb-field-grid"><label>出发地点<input name="departure" value="${esc(p.departure)}" maxlength="180"></label><label>到达地点<input name="destination" value="${esc(p.destination)}" maxlength="180"></label><label>出发时间<input name="fixedStart" type="time" required value="${p.fixedStart||'12:00'}"></label><label>预计时长 · 分钟<input name="duration" type="number" required min="1" max="2879" value="${p.duration||60}"></label></div><p class="wb-help"><strong data-ride-time aria-live="polite">${esc(rideTime({fixedStart:p.fixedStart||'12:00',duration:p.duration||60,journeyMode:p.journeyMode||'rail'},date))}</strong><br>按填写的时长推算，请以票面为准。</p>`;
  /* 已有的一站：地址默认只读（90% 的人不动它），点「编辑」才换成输入框；
     时间是最常改的两项，所以并排放在地址下面；「一定要去 / 找类似地点」是这一站的属性，
     紧跟在时间后面，而不是压到保存按钮底下。 */
  /* 已经排进某一天的这一站：名字和地址是选点那一刻定下来的，卡片上就写着，
     不在这儿再改一遍 —— 这里只留真会调的几样：待多久、几点必须开始，
     要不要标成必去、要不要换一处。两枚图标按钮，不再占两行字。 */
  /* 已经排进某一天的这一站：名字和地址是选点那一刻定下来的，卡片上就写着，
     不在这儿再改一遍 —— 这里只留真会调的几样：待多久、几点必须开始，
     要不要设成锚点、要不要备一处。两件事各占一行，图标后面直接写清它干什么：
     只放两枚图标，人认不出哪个是「标记」哪个是「换」。 */
  else if(item?.id)fields=`<input type="hidden" name="__date" value="${esc(date)}"><div class="wb-time-row"><label>停留 · 分钟<input name="duration" type="number" required min="1" max="1440" value="${p.duration||60}"></label><label>固定开始时间 · 选填<input name="fixedStart" type="time" value="${esc(p.fixedStart||'')}"><small class="wb-hint">${level==='time'||level==='all'?`这一站是「${esc(lockLabel(p))}」：编排不会把开始时间排得更晚，想改就改这个值`:'设置后，编排不会把这一站排得更晚'}</small></label></div><div class="wb-opts"><button type="button" class="wb-opt${mustGo?' is-on':''}" data-item-flag="${esc(p.id)}" aria-pressed="${mustGo}">${icon('mustgo')}<span><strong>一定要去</strong><small>${level==='all'?'这一站是「锁定点位」：换不掉、开始时间不往后推 · 再点取消':level==='time'?'这一站是「守时点位」：开始时间不往后推，地点可以换 · 再点取消':mustGo?'这一站是「必去点位」：换不掉、删不掉，时间还能调 · 再点取消':'设成「必去点位」：这一站不会被删掉或换掉；时间也要钉住，去卡片上选「守时点位 / 锁定点位」'}</small></span><i>${mustGo?'已设置':uiIcon('forward')}</i></button><button type="button" class="wb-opt" data-item-backup="${esc(p.id)}">${icon('similar')}<span><strong>找类似地点</strong><small>当作备用：附近同类的地方，进不去就换过去（换之前先算代价）</small></span><i>${uiIcon('forward')}</i></button></div><div id="wb-item-backups" class="wb-backups"></div>`;
  else fields=`<label>地点名称<input name="name" value="${esc(p.name)}" required maxlength="80"></label><label>地址<input name="address" value="${esc(p.address)}" maxlength="180"></label><div class="wb-field-grid"><label>停留 · 分钟<input name="duration" type="number" required min="1" max="1440" value="${p.duration||60}"></label><label>固定开始时间 · 选填<input name="fixedStart" type="time" value="${p.fixedStart||''}"></label></div>`;
  /* 名字那一栏收掉了，标题就得把这一站是谁说出来，否则人不知道自己在改哪一站。 */
  showDialog(item?.id?(type==='place'?String(p.name||'编辑安排').replace(/^示例·/,''):'编辑安排'):'添加'+({lodging:'住宿',journey:'交通',place:'地点'}[type]),`${target}<form id="wb-item-form" class="wb-place-form">${fields}<label>备注<textarea name="note" rows="3" maxlength="2000">${esc(p.note)}</textarea></label><button class="primary wb-save">${item?.id?'保存修改':'加入 '+shortDay(date)}</button></form>${item?.id?`<div class="wb-item-actions"><button type="button" data-unassign="${esc(p.id)}">移回待安排</button><button type="button" data-remove="${esc(p.id)}" class="danger">移除事项</button></div>`:''}`);
 }
 function openItem(id){if(getRun()){if(plan.stops.some(s=>s.place.id===id))onRecord?.(id);return;}const p=all().find(p=>p.id===id);if(!p)return;const d=ws.days.find(d=>d.items.some(x=>x.id===id));formFor(['lodging','journey'].includes(p.category)?p.category:'place',d?.date||selected||ws.days[0].date,p);}
 function openLeg(id){const stop=id==='$return'?{place:{name:'出发位置'},travel:plan.returnLeg}:plan.stops.find(s=>s.place.id===id);editId=id;dialogType='leg';showDialog('到达 '+stop.place.name.replace(/^示例·/,''),`${travelDetail(stop.travel)}<form id="wb-leg-form"><label>交通方式<select name="mode">${Object.entries(names).map(([v,n])=>`<option value="${v}" ${v===(stop.travel.transport||plan.request.transport)?'selected':''}>${n}</option>`).join('')}</select></label><p class="wb-help">本路段单独设置，优先于整段行程的交通偏好。保存后重新查询路线、距离和预计时间。</p>${stop.travel.source==='unknown'?`<p class="wb-route-notice" role="status">${esc(stop.travel.error||'该地点缺少可查询的坐标，请选取地图地点或手动填写耗时。')}<br>尚未获得有效估算，后续到达时间暂不能确定。</p>`:''}<label>手动耗时 · 选填<input type="number" name="minutes" min="1" max="1440" placeholder="无法查询时，可填写分钟数" value="${stop.travel.source==='user'?stop.travel.minutes:''}"></label><button class="primary">更新交通</button></form>`);}
 host.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  // 切日不写数据。保存上一天时也应立即切换，避免把下一次输入记到原日期。
  if(b.dataset.day){map.closeDetail();return selectDay(b.dataset.day);}
  if(busy)return;
  if(editorAction(b))return;
  // 日期菜单与拖到底部共用一次确认和删除逻辑。
  const del=e.target.closest('[data-remove-day]');
  if(del)return removeDay(del.dataset.removeDay);

  const cycle=e.target.closest('[data-cycle-journey]');
  if(cycle){e.preventDefault();if(tool.getAttribute('aria-expanded')==='true')tool.click();dialog.close();await enterJourney();return;}
  if(b.hasAttribute('data-plan-invite'))return openPlanInvite(plan,ws,uiIcon('close'));
  if(b.hasAttribute('data-packing'))return packing.open(plan,ws);
  if(b.hasAttribute('data-origin-toggle')){
   if(getRun())return;
   const next=!usesOrigin();
   if(await save('startFromOrigin',{value:next}))status(next?'已改为从出发地出发：第一段与返程按出发点计算':'已改为不看出发点：当天直接从第 1 个地点开始，不含返程');
   return;
  }
  if(b.hasAttribute('data-origin-edit')){if(getRun())return;await openOriginPicker();return;}
  if(b.hasAttribute('data-orig-search')){await originSearch();return;}
  if(b.dataset.origResult){
   const p=originResults.find(x=>x.id===b.dataset.origResult);if(!p)return;
   pendingOrigin=p;
   $('.wb-orig-results').querySelectorAll('[data-orig-result]').forEach(node=>node.classList.toggle('is-active',node===b));
   $('#orig-query').value=String(p.name).replace(/^示例·/,'');
   return;
  }
  if(b.hasAttribute('data-add-day')){if(getRun())return;dialog.close();openAddDayPicker($('.wb-date-edit'));return;}
  if(b.hasAttribute('data-scan-tickets')&&onScanTickets&&!getRun()){
   const form=$('#wb-item-form'),id=plan.id;
   return onScanTickets(plan,targetDate(),(next,date)=>{
    if(next?.id!==id||plan.id!==id)return;
    const focus=date||next.ticketDate||targetDate();
    if(dialog.open&&form===$('#wb-item-form'))dialog.close();
    selected=focus;adoptPlan(next);content.scrollTop=0;status('车票已加入行程');
   });
  }
  if(b.dataset.ticketDetail){
   const ticket=all().find(p=>p.id===b.dataset.ticketDetail&&p.ticketLocked===true);
   if(ticket)ticketDetail(ticket);
   return;
  }
  if(b.dataset.unlockTicket&&!getRun()){
   if(window.confirm('解锁这张车票？当前时间和地点会保留，之后可以改期或移除。')){
    if(await save('unlockTicket',{id:b.dataset.unlockTicket},true))status('车票已解锁，班次时间未变');
   }
   return;
  }
  if(b.hasAttribute('data-fix-conflict'))return b.dataset.fixConflict?openItem(b.dataset.fixConflict):showIssues();
  if(b.dataset.addType){insertion=null;return formFor(b.dataset.addType,selected);}
  if(b.dataset.type)return formFor(b.dataset.type,selected);
  if(b.hasAttribute('data-manual'))return formFor('place',targetDate(),{name:'',source:'manual'});
  if(b.dataset.recordItem)return onRecord?.(b.dataset.recordItem,b.dataset.intent);
  if(b.dataset.mapFocus)return focusOnMap(b.dataset.mapFocus);
  if(b.dataset.timeItem)return openTimePicker(b.dataset.timeItem,b);
  if(b.dataset.itemMenu)return openItemMenu(b.dataset.itemMenu,b);
  if(b.dataset.itemShelf)return openBackups(b.dataset.itemShelf);
  if(b.dataset.editItem)return openItem(b.dataset.editItem);
  if(b.dataset.legMore){
    const panel=content.querySelector(`[data-leg-detail="${CSS.escape(b.dataset.legMore)}"]`);
    const open=b.getAttribute('aria-expanded')==='true';
    b.setAttribute('aria-expanded',open?'false':'true');
    b.querySelector('.wb-leg-caret').classList.toggle('is-open',!open);
    b.querySelector('i').textContent=open?'换乘详情':'收起';
    b.setAttribute('aria-label',open?'展开换乘详情':'收起换乘详情');
    if(panel)panel.hidden=open;
    return;
  }
  if(b.dataset.leg&&!getRun())return openLeg(b.dataset.leg);
  if(b.hasAttribute('data-people'))return formFor('people',selected);
  if(b.hasAttribute('data-close')){searchVersion++;dialog.close();return;}
  if(b.dataset.assign)return save('assign',{id:b.dataset.assign,date:selected});
  if(b.dataset.poolMenu)return openPoolMenu(b.dataset.poolMenu,b);
  if(b.dataset.itemFlag!==undefined){
   const id=b.dataset.itemFlag,index=plan.stops.findIndex(stop=>stop.place.id===id);
   if(index<0)return;
   /* 这一行在四档之间只有两个动作：开成「必去点位」，或整档放开成「普通点位」。
      更细的档位在卡片的那个下拉里选。 */
   const value=lockLevel(plan.stops[index].place)==='none'?'must':'none';
   /* 重排后整张行程会刷一遍，弹窗按同一站重开：日子取这一站自己的那天，
      别用「当前选中的那天」—— 那可能是另一天，一保存就把人挪走了。 */
   if(await planEdit({type:'lockLevel',index,value})){
    const stop=plan.stops.find(s=>s.place.id===id),day=ws.days.find(d=>d.items.some(x=>x.id===id));
    if(stop)formFor('place',day?.date||stop.date||targetDate(),stop.place);
   }
   return;
  }
  if(b.dataset.itemBackup!==undefined){const id=b.dataset.itemBackup;dialog.close();openBackups(id);return;}
  if(b.dataset.unassign)return save('unassign',{id:b.dataset.unassign},true);
  if(b.dataset.remove)return save('remove',{id:b.dataset.remove},true);
  if(b.hasAttribute('data-inherit'))return save('day',{date:targetDate(),value:{companions:null}},true);
  if(b.hasAttribute('data-ai-assistant'))return onAssistant?.(plan,selected);
  if(b.hasAttribute('data-settings')&&!getRun()){dialog.close();return onConditions();}
  if(b.hasAttribute('data-undo')){busy=true;try{const next=await api('/api/plans/'+plan.id+'/undo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:plan.version,focusDate:selected})});adoptPlan(next);status('已撤销');}catch(error){status(error.message,true);}finally{busy=false;}return;}
  if(b.hasAttribute('data-time-reset')){timeDrafts.delete(selected);if(dialog.open)openDay();render();status('已还原时段');return;}
  if(b.hasAttribute('data-time-retry')){if(!dialog.open)openDay();return changeTime();}
  if(b.hasAttribute('data-confirm')){
   if(!checkTimes())return;
   if(plan.status==='infeasible')return showIssues();
   if(!plan.request.isDraft){await enterJourney();return;}
   // 行程刚定下来：紧接着的下一个问题就是「要带什么」，所以直接把清单摊开，省一次点击。
   if(await save('confirm')){onConfirm(plan);packing.open(plan,ws,{hint:'行程定下来了。出发前要带的，现在加进来。'});}
   return;}
  if(b.dataset.result){const p=results.find(x=>x.id===b.dataset.result);if(p)await save('add',{date:targetDate(),...before(targetDate()),value:{...p,duration:60}},true);}
 });
 host.addEventListener('input',e=>{if(e.target.id==='orig-query'){paintOriginHint();return;}});
 host.addEventListener('change',async e=>{if(e.target.id==='wb-preferred-mode'){const input=e.target;if(busy||getRun()){input.value=plan.request.transport;return;}input.disabled=true;const ok=await save('transportPreference',{value:input.value});if(!ok){input.value=plan.request.transport;input.disabled=false;}else status('偏好已保存，已重新估算；单独设置的路段保持不变');input.disabled=false;return;}if(e.target.id==='wb-target-day'&&dialogType==='people'){formFor('people',e.target.value);return;}if(e.target.id==='wb-target-day'||e.target.name==='checkIn')return syncTarget(e.target);if(e.target.matches('[data-day-start],[data-day-end]'))return changeTime();if(e.target.dataset.scope){const level=e.target.dataset.scope,el=$('.wb-search-results');if(el)el.textContent='范围已改，请重新搜索。';if(level==='province')await loadScopeCities();else if(level==='city')await loadScopeDistricts();else paintScopeHint();return;}if(e.target.dataset.origScope){const level=e.target.dataset.origScope;pendingOrigin=null;/* 换了区县，上一处就不在这个范围里了，连名字一起清掉 */const q=$('#orig-query');if(q)q.value='';if(level==='province'){await origLoadCities();if($('.wb-orig-results'))$('.wb-orig-results').textContent='范围已改：选好区县后可以搜索具体出发点。';}else if(level==='city'){await origLoadDistricts();if($('.wb-orig-results'))$('.wb-orig-results').textContent='范围已改：选好区县后可以搜索具体出发点。';}else paintOriginHint();return;}});
 content.addEventListener('input',event=>{
  if(event.target.matches('[data-day-start],[data-day-end]'))event.target.previousElementSibling.textContent=event.target.value||'--:--';
 });
 dialog.addEventListener('input',event=>{
  if(['fixedStart','duration','journeyMode'].includes(event.target.name))paintRideTime();
 });
 dialog.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;const f=e.target,v=Object.fromEntries(new FormData(f));
  if(f.id==='orig-form'){
   const region=origRegion();
   if(!region.province.adcode||!region.city.adcode||!region.district.adcode)return $('.wb-dialog-error').textContent='请先选好出发地所在的省、市、区县';
   /* 格子里填着一个没在结果里选中过的名字时，别静默退回区县参考点 —— 那等于把人家打的字扔了。
      清空这一格是另一回事：那本来就是「改用区县参考点」的说法。 */
   const typed=$('#orig-query')?.value.trim()||'',current=pendingOrigin?String(pendingOrigin.name).replace(/^示例·/,''):'';
   if(typed&&typed!==current)return $('.wb-dialog-error').textContent=`点「查找」，在结果里选中「${typed}」；或者清空这一格，改用区县参考点。`;
   /* 空着保存 = 改用区县参考点，跟格子上那句提示一致。 */
   if(!typed)pendingOrigin=null;
   const value=pendingOrigin?{region,place:{id:pendingOrigin.id}}:{region};
   const name=pendingOrigin?String(pendingOrigin.name).replace(/^示例·/,''):region.district.name+'区域参考点';
   if(await save('origin',{value},true))status(pendingOrigin?`出发地已设为 ${name}，并开始按它计算第一段与返程`:`出发地已设为 ${name}（区县政府驻地）`);
   return;
  }
  if(f.id==='wb-search'){
   const token=++searchVersion,city=scopeName('city')||plan.request.city||'',district=scopeSelect('district')?.value||'';
   $('.wb-search-results').textContent='正在搜索…';
   try{
    const r=await api('/api/search?q='+encodeURIComponent(v.query)+'&city='+encodeURIComponent(city)+(district?'&district='+encodeURIComponent(district):''));
    if(token!==searchVersion||!dialog.open||!$('.wb-search-results'))return;
    results=r.items;
    const cities=[...new Set(results.map(p=>p.city).filter(Boolean))];
    const where=scopeText();
    // 直辖市的市名会写成「上海城区 / 重庆郊县」，比较前先归一化，避免把本市结果误报成越界。
    const cityKey=value=>String(value||'').replace(/(城区|郊县|地区|市辖区)$/,'').replace(/[市省]$/,'');
    const stray=cities.filter(name=>cityKey(name)!==cityKey(city));
    const notes=[];
    if(city&&city!==plan.request.city)notes.push(`<p class="wb-search-note">正在 ${esc(where)} 查找 · 加入后这一站不在${esc(plan.request.city||'本行程城市')}</p>`);
    // 只按城市查找时，地图服务在该市没有匹配就会带出别的城市 —— 必须说出来，否则用户以为结果都在自己选的城市里。
    if(city&&stray.length)notes.push(`<p class="wb-search-note">结果里有不在 ${esc(city)} 的地点：${esc(stray.slice(0,3).join('、'))}${stray.length>3?' 等':''} · 说明 ${esc(city)} 没有匹配到。要严格限定，请把区县选到具体区县，或把上面的城市改成目标城市。</p>`);
    else if(cities.length>1)notes.push(`<p class="wb-search-note">共 ${results.length} 个结果，分布在 ${cities.length} 个城市 · 每行已标出省市区，请认准位置</p>`);
    $('.wb-search-results').innerHTML=notes.join('')+(results.map(p=>`<button type="button" data-result="${esc(p.id)}" ${all().some(x=>x.id===p.id)?'disabled':''}>${icon('place')}<span><strong>${esc(p.name.replace(/^示例·/,''))}</strong><small>${esc(placeWhere(p))}</small></span><span>${all().some(x=>x.id===p.id)?'已在行程中':`<span data-add-caption>加入 ${shortDay(targetDate())}</span>`}</span></button>`).join('')||`<p>在 ${esc(where||'当前范围')} 没有找到「${esc(v.query)}」——把区县改成「全部」放宽范围，或把上面的省市改成目标城市；也可以手动填写。</p>`);
   }catch(error){if(token===searchVersion&&$('.wb-search-results'))$('.wb-search-results').textContent=error.message;}
   return;
  }
  if(f.id==='w-title')return save('renameTrip',{value:v.heading},true);
  if(f.id==='wb-people'){const companions=[...f.querySelectorAll('input:checked')].map(el=>({id:el.value,name:el.dataset.name,kind:el.dataset.kind}));return save('day',{date:targetDate(),value:{companions}},true);}
  if(f.id==='wb-leg-form')return save('transport',{date:selected,id:editId,value:v.mode,minutes:v.minutes},true);
  if(f.id==='wb-item-form'){
   const date=/^\d{4}-\d{2}-\d{2}$/.test(String(v.__date||''))?v.__date:targetDate();delete v.__date;if(v.duration)v.duration=Number(v.duration);
   if(dialogType==='lodging'&&v.checkIn!==date){$('.wb-dialog-error').textContent='入住日期应与安排至的日期一致。';return;}
   if(editId){await save('item',{id:editId,date,value:v},true);}
   else await save('add',{date,...before(date),value:{...v,source:'manual',category:dialogType==='place'?'activity':dialogType}},true);
  }
 });
 function revealDay(){
  const tab=$('.wb-tabs [aria-selected="true"]');
  if(!tab)return;
  const strip=tab.closest('.wb-tabs'),item=tab.parentElement.getBoundingClientRect(),edge=strip.getBoundingClientRect();
  if(item.left<edge.left)strip.scrollLeft+=item.left-edge.left;
  else if(item.right>edge.right)strip.scrollLeft+=item.right-edge.right;
 }
 let dayMotion;
 function selectDay(value){
  if(value===selected)return;
  const from=ws.days.findIndex(d=>d.date===selected),to=ws.days.findIndex(d=>d.date===value);
  if(to<0)return;
  selected=value;content.scrollTop=0;render();
  $('.wb-tabs [aria-selected="true"]').focus({preventScroll:true});
  dayMotion?.cancel();
  if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&content.animate){
   dayMotion=content.animate([{transform:`translateX(${to>from?6:-6}px)`,opacity:.88},{transform:'none',opacity:1}],{duration:150,easing:'cubic-bezier(.16,1,.3,1)'});
  }
 }
 $('.wb-tabs').addEventListener('keydown',e=>{
   if(!e.target.matches('[role="tab"]')||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   const list=ws.days.map(d=>d.date),i=list.indexOf(selected);
   selectDay(e.key==='Home'?list[0]:e.key==='End'?list.at(-1):list[(i+(e.key==='ArrowLeft'?-1:1)+list.length)%list.length]);
 });
 content.addEventListener('keydown',e=>{const handle=e.target.closest('[data-sort]');if(!handle||handle.disabled||getRun()||!['ArrowUp','ArrowDown'].includes(e.key)||busy)return;e.preventDefault();const ids=day().items.map(p=>p.id),i=ids.indexOf(handle.dataset.sort),to=i+(e.key==='ArrowUp'?-1:1);if(to<0||to>=ids.length)return;[ids[i],ids[to]]=[ids[to],ids[i]];save('reorder',{date:selected,ids}).then(()=>$('[data-sort="'+CSS.escape(handle.dataset.sort)+'"]')?.focus());});
/* 「查看排程提醒」长在内容区最后一行，展开之后那一截正好落在可视区外面 ——
   不滚过去，人只会看到自己点开的那个三角，然后什么也没有。
   toggle 不冒泡，所以用捕获接；重画之后新节点也照样收得到。 */
content.addEventListener('toggle',event=>{
 const box=event.target;
 if(!box?.matches?.('.wb-issues'))return;
 issuesOpen=box.open;
 /* 展开后让这一条的标题顶到内容区顶部，从第一条开始读；block:'nearest' 在矮屏上
    只会把底边对齐，最上面几条就藏在上面看不见了。 */
 if(box.open)box.scrollIntoView({block:'start',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
},true);
 content.addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-sort]');if(!handle||busy||getRun())return;if(handle.disabled||drag)return;drag={id:handle.dataset.sort,handle,pointer:e.pointerId,y:e.clientY,day:'',target:null};handle.setPointerCapture(e.pointerId);handle.closest('.wb-item').classList.add('is-dragging');if(ws.days.length>1)sheet.classList.add('is-sorting');});
 /* 拖着这一站经过上面的日期行 = 要搬到那一天去。这时不再挑当天的插入位置 ——
    两个落点同时亮着，人分不清松手会落在哪儿。 */
 content.addEventListener('pointermove',e=>{if(!drag||drag.pointer!==e.pointerId)return;
  const tabstrip=$('.wb-tabs');
  /* 天数多到标签要横向滚时，抓着站停在标签行左右两端，把标签行也滚一下 ——
     否则第 5 天以后的标签根本够不着（拖拽期间浏览器不会替容器滚）。 */
  const strip=tabstrip?.getBoundingClientRect();
  if(strip&&e.clientY>=strip.top-10&&e.clientY<=strip.bottom+10){if(e.clientX>strip.right-26)tabstrip.scrollLeft+=10;else if(e.clientX<strip.left+26)tabstrip.scrollLeft-=10;}
  const hit=ws.days.length>1?document.elementFromPoint(e.clientX,e.clientY):null;
  const tab=hit?.closest?.('.wb-day-tab')?.querySelector('[data-day]')||null;
  drag.day=tab&&tab.dataset.day!==selected?tab.dataset.day:'';
  $('.wb-tabs')?.querySelectorAll('[data-day]').forEach(button=>button.classList.toggle('is-drop-day',Boolean(drag.day)&&button.dataset.day===drag.day));
  if(tab){content.querySelectorAll('.is-drop-target').forEach(el=>el.classList.remove('is-drop-target'));drag.target=null;return;}
  const rows=[...content.querySelectorAll('[data-item]')];if(!rows.length)return;
  const nearest=rows.reduce((best,row)=>Math.abs(row.getBoundingClientRect().top+row.offsetHeight/2-e.clientY)<Math.abs(best.getBoundingClientRect().top+best.offsetHeight/2-e.clientY)?row:best,rows[0]);rows.forEach(row=>row.classList.toggle('is-drop-target',row===nearest&&row.dataset.item!==drag.id));drag.target=nearest?.dataset.item;if(e.clientY>content.getBoundingClientRect().bottom-45)content.scrollTop+=12;if(e.clientY<content.getBoundingClientRect().top+45)content.scrollTop-=12;});
 /* 卡片上的状态下拉：改的是排程本身（会不会被换、时间能不能被推），所以走 /edit。 */
content.addEventListener('change',async e=>{
 const select=e.target.closest?.('.wb-lock');
 if(!select)return;
 const index=plan.stops.findIndex(stop=>stop.place.id===select.dataset.lock);
 if(index<0){render();return;}
 const previous=lockLevel(plan.stops[index].place);
 if(getRun()||busy){select.value=previous;return;}
 const value=select.value,label=LOCK_LEVELS.find(level=>level.key===value)?.label||'普通点位';
 select.disabled=true;
 if(await planEdit({type:'lockLevel',index,value}))status('已设为「'+label+'」');
 else {select.value=previous;select.disabled=Boolean(getRun());select.focus({preventScroll:true});}
});
content.addEventListener('pointerup',async e=>{if(!drag||drag.pointer!==e.pointerId)return;const{id,target,day:into}=drag;drag=null;sheet.classList.remove('is-sorting');content.querySelectorAll('.is-dragging,.is-drop-target').forEach(el=>el.classList.remove('is-dragging','is-drop-target'));$('.wb-tabs')?.querySelectorAll('[data-day]').forEach(el=>el.classList.remove('is-drop-day'));
 /* 搬走后停在原地看：`assign` 已经重排了两天的时间，不需要再把视线带走 ——
    连搬三站到同一天时，跳过去反而每次都得点回来。 */
 if(into){const index=ws.days.findIndex(d=>d.date===into);if(await save('assign',{id,date:into}))status(`已移到第 ${index+1} 天 · ${into.slice(5)}`);return;}
 if(target&&target!==id){const ids=day().items.map(p=>p.id),from=ids.indexOf(id),to=ids.indexOf(target);ids.splice(from,1);ids.splice(to,0,id);await save('reorder',{date:selected,ids});}});
 /* 排序被打断（手指一按就滑、来电、系统手势）只需要把视觉清干净。
   这里以前无条件 render()：手机上想往下滚一下，浏览器发 pointercancel，
   整块面板就被重画 —— 展开着的「查看排程提醒」跟着回到了收起状态。 */
const clearSortGesture=()=>{drag=null;sheet.classList.remove('is-sorting');content.querySelectorAll('.is-dragging,.is-drop-target').forEach(el=>el.classList.remove('is-dragging','is-drop-target'));$('.wb-tabs')?.querySelectorAll('[data-day]').forEach(el=>el.classList.remove('is-drop-day'));};
content.addEventListener('pointercancel',e=>{if(drag&&drag.pointer===e.pointerId)clearSortGesture();});
content.addEventListener('lostpointercapture',e=>{if(drag&&e.target===drag.handle&&e.pointerId===drag.pointer)clearSortGesture();});
 // The sheet is bottom-anchored. Only the handle changes its height;
 // content scrolling and item sorting never move the sheet.
 let panelRatio=.8,suppressHandleClick=false;
 const handle=$('.wb-handle'),handleLabel=$('.wb-handle-label');
 function panelBounds(){const viewport=window.visualViewport?.height||window.innerHeight;return {min:viewport*.25,max:Math.min(viewport*.8,host.clientHeight)};}
 function panelHeight(height){const {min,max}=panelBounds();sheet.style.height=Math.min(max,Math.max(min,height))+'px';map?.credit?.();}
 function interruptPanelGesture(){
  if(!panelGesture)return;
  const gesture=panelGesture;panelGesture=null;suppressHandleClick=gesture.moved;
  try{handle.releasePointerCapture(gesture.pointer);}catch{}
 }
 function snapPanel(ratio,{velocity=0}={}){
  // A keyboard or map action can arrive during a drag.
  // End that drag before applying the explicit requested stop.
  interruptPanelGesture();
  const {min,max}=panelBounds(),current=sheet.getBoundingClientRect().height;
  const destination=ratio===.8?max:min,remaining=Math.abs(destination-current),span=Math.max(1,max-min);
  // Preserve the two existing stops and swipe threshold. Release speed only
  // affects settling time, never which stop or business state is selected.
  const distanceFactor=Math.min(1,remaining/span),speedFactor=Math.min(1,Math.abs(velocity)/1.2);
  sheet.style.setProperty('--wb-settle-duration',`${Math.round(Math.max(160,Math.min(320,190+distanceFactor*110-speedFactor*55)))}ms`);
  panelRatio=ratio;sheet.classList.remove('is-resizing');
  const expanded=ratio===.8;sheet.classList.toggle('is-collapsed',!expanded);
  const label=expanded?'收起行程':'展开行程';
  handleLabel.textContent=label;
  handle.setAttribute('aria-expanded',String(expanded));
  handle.setAttribute('aria-label',label+'，上下拖动调整面板高度');
  panelHeight((window.visualViewport?.height||window.innerHeight)*ratio);
 }
 handle.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary||panelGesture)return;
  const height=sheet.getBoundingClientRect().height,time=Number.isFinite(e.timeStamp)?e.timeStamp:performance.now();
  panelGesture={pointer:e.pointerId,y:e.clientY,height,moved:false,lastY:e.clientY,lastAt:time,velocity:0};
  // Freeze the rendered height before disabling the current transition: a
  // new drag must take over at the visible position, without jumping.
  suppressHandleClick=false;sheet.classList.add('is-resizing');sheet.style.height=height+'px';handle.setPointerCapture(e.pointerId);
 });
 handle.addEventListener('pointermove',e=>{
  if(!panelGesture||panelGesture.pointer!==e.pointerId)return;
  const g=panelGesture,dy=e.clientY-g.y,time=Number.isFinite(e.timeStamp)?e.timeStamp:performance.now();if(Math.abs(dy)>6)g.moved=true;
  const dt=Math.max(1,time-g.lastAt),instant=Math.max(-2,Math.min(2,(e.clientY-g.lastY)/dt));
  g.velocity=g.velocity*.65+instant*.35;g.lastY=e.clientY;g.lastAt=time;
  if(g.moved){sheet.classList.remove('is-collapsed');panelHeight(g.height-dy);}
 });
 function endPanelGesture(e,cancelled=false){
  if(!panelGesture||panelGesture.pointer!==e.pointerId)return;
  const g=panelGesture;panelGesture=null;suppressHandleClick=g.moved;
  if(cancelled||!g.moved){snapPanel(panelRatio);return;}
  const dy=e.clientY-g.y,{min,max}=panelBounds();
  // A deliberate swipe advances one stop; tiny motions settle to the nearest.
  const time=Number.isFinite(e.timeStamp)?e.timeStamp:performance.now();
  snapPanel(Math.abs(dy)>36?(dy<0?.8:.25):(sheet.getBoundingClientRect().height>(min+max)/2?.8:.25),{velocity:time-g.lastAt<80?g.velocity:0});
 }
 handle.addEventListener('pointerup',e=>endPanelGesture(e));
 handle.addEventListener('pointercancel',e=>endPanelGesture(e,true));
 handle.addEventListener('lostpointercapture',e=>endPanelGesture(e,true));
 handle.addEventListener('click',e=>{if(suppressHandleClick&&e.detail!==0){suppressHandleClick=false;return;}suppressHandleClick=false;snapPanel(panelRatio===.8?.25:.8);});
 handle.addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;e.preventDefault();snapPanel(['ArrowUp','Home'].includes(e.key)?.8:.25);});
 const resizePanel=()=>{
  // A viewport change invalidates the gesture's original coordinates. End
  // it before settling at the existing stop; ignore any late pointer events.
  snapPanel(panelRatio);map.resize();
 };
 window.addEventListener('resize',resizePanel);
 window.visualViewport?.addEventListener('resize',resizePanel);
 snapPanel(panelRatio);
 function setPlan(p,date){
  if(!panelGesture)snapPanel(panelRatio);
  const changed=plan?.id!==p.id;
  if(changed){
   if(dialog.open)dialog.close();
   searchVersion++;peopleVersion++;issuesOpen=false;
   timeDrafts.clear();
  }
  plan=p;ws=initialWorkspace(p);
  openingDate=ws.days.find(d=>d.date===date)?.date;
  const preferred=[openingDate,changed?rememberedDay(p.id):selected,p.focusDate].find(value=>ws.days.some(d=>d.date===value));
  if(changed||selected!==preferred)content.scrollTop=0;
  selected=preferred||ws.days[0]?.date||null;
  for(const key of timeDrafts.keys())if(getRun()||!ws.days.some(d=>key===d.date))timeDrafts.delete(key);
  if(journey.isOpen())journey.set(plan,ws);render();
 }
 // 记录保存完（地点详情弹窗关闭）之后，B 面的卡面与照片要立刻看到刚写的文字、花费与照片。
 return {refreshRecords:()=>{journey.refresh();paintRecords();},notify:status,
  /* 切到某个地点所在的那天，并把它滚进视野 —— 从素材库「挑一天」落完卡过来时，
     新加的那几处在当天末尾，不滚过去只看得到原来排在前面的几项，会以为没放进来。 */
  focusPlace(id){
   const d=ws.days.find(d=>d.items.some(p=>p.id===id));
   if(!d)return;
   if(panelRatio!==.8)snapPanel(.8);
   selected=d.date;render();
   const el=[...content.querySelectorAll('[data-item]')].find(row=>row.dataset.item===String(id));
   if(!el)return;
   content.scrollTop=Math.max(0,el.getBoundingClientRect().top-content.getBoundingClientRect().top+content.scrollTop-16);
   el.classList.add('is-landed');setTimeout(()=>el.classList.remove('is-landed'),2000);
  },
  setPlan,isBusy:()=>busy,
  /* 首页「叁 在路上」直接进 B 面：中间不再过一遍编排台。
     前提是已经 setPlan 过 —— 调用方先 render + showView('edit')，ws 才存在。 */
  openJourney(date=openingDate){if(plan&&ws)journey.open(plan,ws,date);openingDate=undefined;}};
}
