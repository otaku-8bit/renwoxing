import {uiIcon,uiName} from './navigation.js';
import {daySchedule,displayTime} from './overview-model.js';
import {loadSDK} from './picker.js';
import {distanceKm} from './pick-model.js';
import {wgsToGcj} from './coord.js';
import {filmMark,filmPanel,bindFilmPanel,focusFilmShot} from './film.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>{const s=new Date(Date.now()+8*3600000);return {date:s.toISOString().slice(0,10),minute:s.getUTCHours()*60+s.getUTCMinutes()};};
const hm=m=>m>=2880?`第 ${Math.floor(m/1440)+1} 天 ${displayTime(m%1440)}`:displayTime(m);
/* 停留时长说人话：70 → 「1 小时 10 分」。分钟数直接印出来反而要心算。 */
const dur=m=>{const n=Math.max(0,Math.round(Number(m)||0));if(n<60)return `${n} 分钟`;const h=Math.floor(n/60),r=n%60;return r?`${h} 小时 ${r} 分`:`${h} 小时`;};
/* 早到而馆还没开门：到店时刻提前了，开始时刻还钉在开门那一刻。
   「停留」只算进门之后，门口等的那段单独说一句，不然中间那格和到店—离开的跨度对不上。 */
const waitNote=s=>{const wait=Math.round((s.planStart??0)-(s.planArrive??s.planStart??0));return wait>=3?`等 ${wait<60?`${wait} 分`:`${Math.floor(wait/60)} 小时${wait%60?` ${wait%60} 分`:''}`} · `:'';};
const localDate=iso=>new Date(new Date(iso).getTime()+8*3600000).toISOString().slice(0,10);
const localMin=iso=>{const s=new Date(new Date(iso).getTime()+8*3600000);return s.getUTCHours()*60+s.getUTCMinutes();};
const CATNAME={culture:'展馆',walk:'散步',food:'吃饭',coffee:'咖啡',shop:'逛街',view:'风景'};
const CATOF={museum:'culture',exhibition:'culture',culture:'culture',park:'walk',walk:'walk',restaurant:'food',dinner:'food',food:'food',cafe:'coffee',coffee:'coffee',shop:'shop',lodging:'lodging',journey:'view'};
const catOf=p=>CATOF[p?.category]||'view';
const shortName=n=>String(n||'').replace(/^示例·/,'').replace(/[（(][^）)]*[）)]/g,'').trim();
/* 去下一站怎么走：这一段属于两站之间，不属于这一站。
   最早它挂在时间卡中间（到店和离开两列之间），读起来像"到下一站的时间"，
   所以挪到卡片最后一行：这一站的图、时间、按钮、记录都说完，再说下一站。 */
const MODE={walking:'步行',bicycling:'骑车',driving:'驾车',transit:'公交',taxi:'打车'};
const LEG_MODES=['walking','transit','driving','taxi'];
/* 公交那几步的原文带着线路首末站（「地铁2号线(广州南站--嘉禾望岗)」）——
   站在街上要知道的是"几号线、哪站上、哪站下"，括号里那截是给调度看的。 */
const stepText=t=>String(t||'')
  .replace(/[（(][^）)]*[）)]/g,'')
  .replace(/[（()）]/g,'')
  .trim();
const hasCoords=s=>{
 const loc=s?.place?.location;
 return Array.isArray(loc)&&loc.length===2&&loc.every((v,i)=>v!=null&&v!==''&&Number.isFinite(Number(v))&&Math.abs(Number(v))<=(i?90:180));
};
const knownLeg=(t,from,to)=>Number.isFinite(t?.minutes)&&t.minutes>0&&t.source!=='unknown'&&(t.source==='user'||hasCoords(from)&&hasCoords(to));
const legText=(s,nxt)=>{
 if(!knownLeg(nxt?.travel,s,nxt))return '暂时无法估时';
 const t=nxt.travel;
 return `${MODE[t.transport]||'通行'} ${t.source==='sample'?'约 ':''}${t.minutes} 分钟`;
};
// 只对正在停留的当前站给一句建议。根据实际时钟和下一段路推算，不改日程或打卡。
function paceHint(s,next,run,minute){
 if(!s||!next||run?.status!=='active'||run.cursor!==s.gi||!run.arrived||!s.arrived||
    s.tbd||next.tbd||next.arrived||next.skipped||['journey','lodging'].includes(s.place.category)||
    ![s.planEnd,next.planStart,minute].every(Number.isFinite))return '';
 const p=next.place,t=next.travel;
 const fixed=p.ticketLocked||p.ticketId||p.fixedStart||['time','all'].includes(p.lock)||p.category==='journey';
 const late=minute-s.planEnd;
 const known=knownLeg(t,s,next)&&['user','amap'].includes(t.source);
 const remaining=next.planStart-minute;
 if(fixed){
  if(remaining<=0)return '已到下一站的计划时间，先核对安排再出发。';
  if(!known)return late>=10?'下一站有固定安排，路上要多久还没核实。':'';
  if(remaining-t.minutes>10)return '';
  return '距下一站计划开始还有 '+dur(remaining)+'，路上约需 '+dur(t.minutes)+'，建议现在核对路线。';
 }
 // 等候开门等空档可以吸收延误。只有确实挤占下一站时，才考虑压缩自由活动。
 if(late<10||!known||t.minutes-remaining<10||p.mustGo||p.lock&&p.lock!=='none')return '';
 if(!['walk','coffee','shop'].includes(p.category))return '';
 const idea=p.category==='walk'?'下一段散步可以走短些':'如果没约人，下一站可以少停一会儿';
 return '比计划离开时间晚了 '+dur(late)+'。'+idea+'。';
}
const legSource=t=>{
 if(t.source==='amap'){
  const stamp=Number.isFinite(Date.parse(t.fetchedAt))?' · '+localDate(t.fetchedAt).slice(5).replace('-',' 月 ')+' 日 '+hm(localMin(t.fetchedAt))+' 查询':'';
  return '高德地图'+stamp;
 }
 return t.source==='user'?'手填时长':t.source==='sample'?'未连接高德 · 按直线距离估算':'参考估时，仅供行程安排';
};
/* 这一段的路线图：一条手绘虚线，两端各一个点 —— 起点实心墨，终点空心赭
   （还没走到那里，所以是空心的）。中间不写交通方式：上面那排已经选中了，
   线只回答"从哪儿到哪儿"。 */
const SKETCH=`<svg class="jm-leg-sketch" data-jm-leg-sketch viewBox="0 0 360 62" preserveAspectRatio="none" aria-hidden="true">
   <path vector-effect="non-scaling-stroke" d="M14 44 C 62 28 112 30 178 37 S 302 22 346 28" fill="none"
     stroke="#B4553A" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="2 6" opacity=".8"/>
   <circle cx="14" cy="44" r="3.8" fill="#1F1D1A"/>
   <circle cx="346" cy="28" r="5" fill="#FAF8F4" stroke="#B4553A" stroke-width="1.6"/>
   <circle cx="346" cy="28" r="1.3" fill="#B4553A"/>
 </svg>`;

/* 线性插画：细线小景，替代照片（笺注：手绘只做批注，这里只做一层淡彩底） */
function art(c){
 const wash={culture:'#E8E3D8',walk:'#DFE6DC',food:'#EDE2D6',coffee:'#E4E0D6',lodging:'#E8E1D3',shop:'#E6E2DA',view:'#DEE5E6'}[c]||'#E6E2DA';
 const g={
  culture:'M102 178v-56l80-36 80 36v56zM92 178h180M136 178v-40h16v40M176 178v-40h16v40M216 178v-40h16v40M0 178h364',
  walk:'M0 178h364M124 178v-44M104 136q-18-30 4-41 19-14 34 3 22-10 28 12 8 24-14 26M244 178v-34M228 148q-13-19 2-27 14-10 26 4 16-6 18 14 4 13-12 15M182 178v-13l-6 13M182 165l6 13',
  food:'M0 178h364M98 94h168a84 84 0 0 1-168 0zM148 86q6-9 0-16M188 82q6-9 0-16M228 86q6-9 0-16M252 74l-24 28M256 82l-24 28',
  coffee:'M0 178h364M134 104h96v36a30 30 0 0 1-30 30h-36a30 30 0 0 1-30-30zM232 116q22 6 16 24M110 170q72 14 144 0M162 92q6-10 0-18M200 88q6-10 0-18',
  lodging:'M0 178h364M111 178v-62l71-47 71 47v62M94 126l88-59 88 59M166 178v-42h32v42M128 133h20v19h-20zM216 133h20v19h-20zM174 105h16v13h-16zM222 91V74h16v28',
  shop:'M96 178V104h32v74zM140 178V92h32v86zM184 178V110h32v68zM228 178V100h32v78zM0 178h364M104 118h16v16h-16zM148 106h16v16h-16zM192 124h16v16h-16zM236 114h16v16h-16z',
  view:'M0 178h364M60 178l70-88 46 52 34-30 74 66M96 178l52-64 38 42 28-24 56 46'
 }[c]||'M0 178h364';
 return `<div class="jm-art" style="background:${wash}"><svg viewBox="0 0 364 214" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
   <circle cx="296" cy="52" r="19" fill="#FFFDF7" opacity=".55"/>
   <path d="${g}" fill="none" stroke="#1F1D1A" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" opacity=".62"/></svg></div>`;
}
const squig=`<svg class="sq" viewBox="0 0 150 8" width="1" height="8" preserveAspectRatio="none" style="margin-top:7px" aria-hidden="true">
  <path vector-effect="non-scaling-stroke" d="M2 5 Q 24 2 46 5 T 92 4.5 T 148 5" fill="none" stroke="#1F1D1A" stroke-width="1.5" stroke-linecap="round" opacity=".5"/></svg>`;

// The exposed left edge of a circular wheel. Every mark, pointer and gesture
// uses this same angle and radius, so its position always represents its time.
const CLK={cx:342,cy:110,r:100,spread:70};
const rad=a=>a*Math.PI/180;
function pt(a,k=1){return [CLK.cx-Math.cos(rad(a))*CLK.r*k,CLK.cy+Math.sin(rad(a))*CLK.r*k];}
function arcD(){const [x0,y0]=pt(-CLK.spread),[x1,y1]=pt(CLK.spread);return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${CLK.r} ${CLK.r} 0 0 0 ${x1.toFixed(1)} ${y1.toFixed(1)}`;}
function movePointer(svg,a){const [x,y]=pt(a);svg.querySelector('[data-jm-ptr]').setAttribute('transform',`translate(${x.toFixed(2)} ${y.toFixed(2)})`);}
const DIAL_ICON={lodging:'M1 12V3m0 6h12v3M3 7V5h3v2zm5 0V5h3q2 0 2 2v2',culture:'M1 5 7 1l6 4M2 6h10M3 6v6m4-6v6m4-6v6M1 13h12',walk:'M7 13V6M3 7C0 3 4 0 7 3c3-3 7 0 4 4-1 1-2 1-4 1S4 8 3 7',food:'M3 1v5m-2-5v3c0 2 4 2 4 0V1M3 6v7M10 1v12M10 1c4 1 4 5 0 6',coffee:'M2 4h8v5a4 4 0 0 1-8 0zM10 5h1a2 2 0 0 1 0 4h-1M1 13h11M5 1v2',shop:'M2 5h10l-1 8H3zM5 5V4a2 2 0 0 1 4 0v1',view:'M1 11 5 6l2 2 2-3 4 6M1 13h12M10 2h.1'};


/* 进度只靠在场事件。付款和留文按原来的站点归日，站点移出日程后也能找回。 */
export function journeyEntries(plan,run,entries={}){
 const rows=new Map();
 const ensure=(place,date)=>{
  if(!place?.id)return;
  if(!rows.has(place.id))rows.set(place.id,{id:place.id,name:shortName(place.name)||'其他记录',date,entry:entries[place.id]||{},arrive:null,complete:null});
  const row=rows.get(place.id);
  if(!row.date&&date)row.date=date;
  return row;
 };
 for(const stop of plan?.stops||[])ensure(stop.place,stop.date);
 for(const ev of run?.events||[]){
  if(!ev.place?.id)continue;
  const row=ensure(ev.place,ev.date||ev.visit?.date);
  if(!row.date&&Number.isFinite(Date.parse(ev.at)))row.date=localDate(ev.at);
  if(ev.type==='arrive'||ev.type==='complete')row[ev.type]=ev;
  if(ev.type==='skip')row.skipped=true;
 }
 for(const id of Object.keys(entries))ensure({id});
 for(const row of rows.values()){
  row.date||=plan?.request?.date;
  row.visited=!row.skipped&&Boolean(row.arrive||row.complete);
  row.photos=(row.entry.media||[]).filter(m=>m.kind==='image').length;
  row.recorded=Boolean(row.entry.note?.trim()||row.entry.media?.length||row.entry.actualCost!=null);
 }
 return [...rows.values()];
}
// 卡片和回顾都精确到分，取两个已显示钟点的差。使用时间戳，跨午夜也能正常相减。
export function journeyMinutes(startMs,endMs){
 if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<startMs)return null;
 return Math.floor(endMs/60000)-Math.floor(startMs/60000);
}
export function journeyTotals(rows){
 const paid=rows.reduce((sum,{entry})=>sum+Math.round((entry.actualCost||0)*100),0);
 const refund=rows.reduce((sum,{entry})=>sum+Math.round((entry.refund||0)*100),0);
 return {paid:paid/100,refund:refund/100,spent:(paid-refund)/100,photos:rows.reduce((n,r)=>n+r.photos,0)};
}

export function journeyLabels(place){
 if(place?.category==='lodging')return {start:'入住',end:'退房',leave:'退房'};
 if(place?.category==='journey')return {start:'出发',end:'抵达',leave:'已抵达'};
 return {start:'到达',end:'离开',leave:'逛完'};
}

/* 旅途和编排共用同一个结束选择。结束本身不写入到访或离开。 */
export function confirmJourneyEnd(plan,run){
 const stop=plan?.stops?.[run?.cursor??0];
 const arrived=Boolean(stop&&run?.arrived);
 const name=shortName(stop?.place?.name),labels=journeyLabels(stop?.place);
 const future=stop?.date>now().date;
 const detail=!stop?'已保存的记录可以继续补充。'
   :arrived?`「${name}」已有${labels.start}记录。要同时记下${labels.end}时间吗？`
   :`${future?stop.date.slice(5).replace('-',' 月 ')+' 日的':''}「${name}」尚未${labels.start}，不会记为到访。`;
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');
  dialog.className='jm-confirm-end';
  dialog.setAttribute('aria-labelledby','jm-confirm-title');
  dialog.setAttribute('aria-describedby','jm-confirm-copy');
  dialog.innerHTML=`<h2 id="jm-confirm-title">结束这趟行程？</h2><p id="jm-confirm-copy">${esc(detail)}</p>
   <form method="dialog">
    ${arrived&&!future?`<button type="submit" value="finish" class="primary">记下${labels.end}并结束</button>`:''}
    <button type="submit" value="end" class="${arrived?'':'primary'}">${arrived?'只结束，不记'+labels.end:'结束行程'}</button>
    <button type="submit" value="cancel" autofocus>取消</button>
   </form>`;
  dialog.addEventListener('close',()=>{const choice=dialog.returnValue;dialog.remove();resolve(['finish','end'].includes(choice)?choice:null);},{once:true});
  dialog.addEventListener('click',e=>{if(e.target===dialog&&e.target.getBoundingClientRect){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
  document.body.appendChild(dialog);dialog.showModal();
 });
}

export function createJourneyMode({api,onDiary=null,onAct=async()=>null,onAdjust=async()=>null,onStart=async()=>null,onConfirm=async()=>null,onRecord=()=>{},onExit=()=>{},onSwapTo=async()=>null,getRun=()=>null}){
 let root=null,plan=null,ws=null,date=null,focus=null,stops=[],curIdx=0,busy=false,tick=null,toastTimer=null,stamp=0;
 /* adjust：正在调哪一头 —— 'arrive'（到店）或 'leave'（离开）。null=弹层收起。
    到店改的是"早到/晚到几分钟"，离开改的是"多待/早走几分钟"，两边都不动游标。 */
 let adjust=null;
 /* pin：手动拨到的时刻（分钟）。null=跟着真实时间走；有值=盘就停在那一刻，
    不再随 now 前移，要按钟表旁的「回到现在」才归位。pinBefore 记按下前的值，取消时还原。 */
 let pin=null,pinBefore=null;
 // 时间盘拨动进行中：拖动时暂停 tick 重绘，指针跟手走；scrubFrom 记录起点站，取消时回退。
 let dialDrag=false,scrubFrom=null,scrubFocusBefore=null,scrubDir=0,dialPress=null;
 let cardDragActive=false,refreshAfterCard=()=>{},discardCardGesture=()=>{};
 // Motion never commits journey actions. It only animates the browsing cursor.
 let dialFrame=null,dialMotion=0,dialFinishOnInterrupt=null;
 function cancelDialMotion(settle=false){
  const finish=settle?dialFinishOnInterrupt:null;
  dialFinishOnInterrupt=null;dialMotion++;
  if(dialFrame!=null&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(dialFrame);
  dialFrame=null;root?.classList.remove('jm-motion');
  // Discrete jumps have already selected their target card; on interruption
  // finish their cursor state before the next interaction sees that card.
  if(finish&&root)finish();
 }
 const dialMotionPreference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
 dialMotionPreference?.addEventListener?.('change',event=>{
  if(event.matches&&dialFrame!=null)cancelDialMotion(true);
 });
 // 这一站记下的文字与花费：B 面只管"写"，读完回来要能立刻看到自己记了什么。
 let entries={},entryToken=0;
 /* leg：地点与地点之间那一段路开着时的那份状态 —— {index,transport,data,loading,error}。
    null = 收起。它只读 plan 里的路况，不写任何东西。 */
 let leg=null,legRequest=0;
 let activeSheet=null,sheetReturn=null;
 const costOf=id=>journeyTotals([{entry:entries[id]||{},photos:0}]).spent;
 const dayEntries=()=>journeyEntries(plan,getRun(),entries).filter(r=>r.date===date);
 async function loadEntries(){if(!plan)return;const id=plan.id,token=++entryToken;try{const data=await api(`/api/plans/${id}/entries`);if(id!==plan.id||token!==entryToken)return;entries=data?.entries||{};}catch{entries=entries||{};}if(root)paint(0);}

 const dayIndex=()=>Math.max(0,ws.days.findIndex(d=>d.date===date));
 const today=()=>now().date;
 /* 镜头时间：过去的日子看结果，未来的日子看计划；手动拨过就以拨到的时刻为准。
    这里统一出口，卡面的状态、盘下的读数、盘上指针全部跟它走，才不会各说各话。 */
 function cmin(){
  if(pin!=null)return pin;
  const current=now();
  if(date<current.date)return 1440;
  if(date>current.date)return 0;
  return current.minute;
 }
 function build(){
  const run=getRun();
  const events=run?.events||[];
  const records=run?.records||[];
  /* 时间待定的站也要画出来：这一页是「今天要去哪儿」，不是时刻表。
     以前把算不出时刻的站直接滤掉 —— 一段公交查不到方案，后面三站就凭空消失，
     看着像行程被弄丢了。现在给它们一个占位时刻（接着上一站的离开），
     只用来排序和摆位置；卡面上写「待定」，不编一个假的几点。 */
  const dayStart=(()=>{const text=String(ws.days.find(d=>d.date===date)?.startTime||plan.request?.startTime||'');const [h,m]=text.split(':').map(Number);return Number.isInteger(h)&&Number.isInteger(m)?h*60+m:540;})();
  let cursorAt=dayStart;
  const list=daySchedule({...plan,workspace:ws},date).map(s=>{
    if(Number.isFinite(s.start)){
      const end=Number.isFinite(s.end)?s.end:s.start+(Number(s.duration)||60);
      cursorAt=Math.max(cursorAt,end);
      return s;
    }
    const span=Number(s.duration)||60;
    const start=cursorAt;cursorAt+=span;
    return {...s,start,arrive:start,end:start+span,tbd:true};
  });
  const cm=cmin();
  /* 改停留要拿全局序号去调后端，daySchedule 只给当天的（且是副本，indexOf 不可用），
     所以按同一地点在总行程里出现的次序逐个认领，重复地点不会串位。 */
  const taken=new Set();
  const giOf=s=>{const k=plan.stops.findIndex(x=>x.place.id===s.place.id&&!taken.has(x));if(k>=0)taken.add(plan.stops[k]);return k;};
  stops=list.map((s,i)=>{
   const id=s.place.id,own=events.filter(e=>e.place?.id===id);
   const doneEvent=own.findLast(e=>e.type==='complete');
   const arrival=own.findLast(e=>e.type==='arrive');
   const skipped=own.some(e=>e.type==='skip'),arrived=Boolean(arrival);
   const actualTime=ev=>Number.isFinite(Date.parse(ev?.at))?localMin(ev.at):null;
   const actualStay=journeyMinutes(Date.parse(arrival?.at),Date.parse(doneEvent?.at));
   // 照片数以「随记记录」里的媒体为准（拍照入口传的就是这批）；老数据里的 run.records 照片仍然兜底。
   const photos=(entries[id]?.media||[]).length||records.filter(r=>r.placeId===id&&r.photoId).length;
   const thumbs=(entries[id]?.media||[]).filter(m=>m.kind==='image').map(m=>m.id).slice(-3);
   const st=doneEvent?'done':skipped?'skipped':s.tbd?'tbd':cm>=s.start&&cm<s.end?'now':cm>=s.end?'miss':'future';
   return {...s,i,gi:giOf(s),cat:catOf(s.place),st,skipped,arrived,photos,thumbs,
    actualAt:actualTime(doneEvent),arrivedAt:actualTime(arrival),
    actualDay:actualTime(doneEvent)!=null?localDate(doneEvent.at):'',arrivalDay:actualTime(arrival)!=null?localDate(arrival.at):'',arrivalMs:Date.parse(arrival?.at),actualStay,
    planStart:s.start,planEnd:s.end,planArrive:Number.isFinite(s.arrive)&&!['journey','lodging'].includes(s.place.category)?s.arrive:s.start};
  });
 }
 // 落在两站之间的空档时，停在「刚结束的那一站」——和拨盘 stopAtTime 同一套归属，
 // 否则 18:30（上一站刚走、下一站 19:00 还没开）会自动跳到 19:00，看着像时间错乱。
 function nowIdx(){
  if(!stops.length)return 0;
  // 出行中：默认位置就是「行程真正走到的那一站」，不加时间猜测。
  // 否则一个日期已经过去的行程刚开局，按时刻算会直接落到当天最后一站，
  // 而卡上的按钮又因为「不是当前站」不能点 —— 看着像刚开始就坏了。
  const run=getRun();
  /* 还没走起来的这一趟，一律从第一站开始 —— 同样不许按时刻猜。
     19 点打开一趟 14 点出发的行程，按时刻算会落在第三站，而那时按「逛完了」
     说的是"我逛完第三站了"，前两站却还空着。 */
  if(!run)return 0;
  if(run.status==='active'){
    const cur=plan.stops[run.cursor];
    if(cur){
      const k=stops.findIndex(s=>s.place.id===cur.place.id&&s.st!=='done');
      if(k>=0)return k;
    }
  }
  const ti=ws.days.findIndex(d=>d.date===today()),i=dayIndex();
  if(ti>=0&&i<ti)return 0;
  if(ti>=0&&i>ti){const d=stops.map((s,k)=>s.st==='done'?k:-1).filter(k=>k>=0);return d.length?d[d.length-1]:0;}
  let k=stops.findIndex(s=>s.st==='now');
  if(k<0)for(let j=stops.length-1;j>=0;j--){if(['done','skipped','miss'].includes(stops[j].st)){k=j;break;}}
  if(k<0)k=stops.findIndex(s=>s.st==='future');
  return k<0?stops.length-1:k;
 }
 const idx=()=>focus===null?nowIdx():Math.max(0,Math.min(stops.length,focus));
 /* 表盘的时间范围 = 当天行程本身。刻意不跟着"现在"伸缩：一伸缩，「现在」在弧上的相对
    位置就被稀释成常数，指针看着永远停在同一个角度 —— 那就不是钟了。
    现在超出行程范围时，指针贴住那一端，同时给出真实时刻和计划边界。 */
 function clockRange(){
  if(!stops.length)return [540,600];
  // 盘的范围要含「到店」那一刻：早到在门口等时，人已经到了，别让起点晚于卡上的到店时间。
  const t0=Math.min(...stops.flatMap(s=>[s.planStart,s.planArrive].filter(Number.isFinite))),t1=Math.max(...stops.map(s=>s.planEnd));
  return [t0,Math.max(t0+30,t1)];
 }
 // Clock artwork rotates beneath a fixed centre index. Station geometry and
 // hit testing use precisely the same relative-time projection.
 const relativeAngle=(t,at)=>{const [lo,hi]=clockRange();return (t-at)*(2*CLK.spread)/(hi-lo);};
 const currentDialTime=()=>{const [lo,hi]=clockRange();return pin==null?liveDialTime():Math.max(lo,Math.min(hi,pin));};
 /* 拨动：屏幕点 → 盘上角度（±spread，0° 朝上）→ 时刻 → 命中站（拖过末站结束=收尾页） */
 function dialPoint(e){
  const svg=root.querySelector('[data-jm-dial]'),ctm=svg?.getScreenCTM();
  return ctm?new DOMPoint(e.clientX,e.clientY).matrixTransform(ctm.inverse()):null;
 }
 function dialAngle(e){
  const p=dialPoint(e);if(!p)return null;
  return Math.max(-CLK.spread,Math.min(CLK.spread,Math.atan2(p.y-CLK.cy,CLK.cx-p.x)*180/Math.PI));
 }
 // Label placement and hit testing share the same list so hidden labels do not
 // create invisible selection areas. Nearest visible mark wins, independent of
 // SVG paint order when circles overlap.
 const compactDial=()=>Boolean(root?.querySelector('[data-jm-dial]')?.clientHeight&&root.querySelector('[data-jm-dial]').clientHeight<190);
 function dialLabels(selected,at){
  const labels=[];
  [...stops].sort((a,b)=>(a.i===selected?-1:b.i===selected?1:a.i-b.i)).forEach(s=>{
   const a=relativeAngle(s.planStart,at);if(Math.abs(a)<=CLK.spread&&labels.every(x=>Math.abs(x.a-a)>=25))labels.push({a,i:s.i,timeVisible:s.tbd||s.i!==selected||s.planStart!==at});
  });
  return labels;
 }
 function closestDialStop(e){
  const p=dialPoint(e);if(!p)return null;
  const at=currentDialTime(),labels=dialLabels(Math.min(idx(),stops.length-1),at);let best=null,bestDistance=Infinity;
  stops.forEach(s=>{
   const a=relativeAngle(s.planStart,at);if(Math.abs(a)>CLK.spread)return;
   const [x,y]=pt(a);
   const candidates=[[x,y,14]];
   const label=labels.find(l=>l.i===s.i);
   if(label)candidates.push([x+18,y-7,12]);
   if(label?.timeVisible&&!compactDial())candidates.push([x+24,y+9,16]);
   candidates.forEach(([cx,cy,r])=>{const d=Math.hypot(p.x-cx,p.y-cy);if(d<=r&&d<bestDistance){bestDistance=d;best=s.i;}});
  });
  return best;
 }
 const angleMinutes=a=>{const [lo,hi]=clockRange();return a*(hi-lo)/(2*CLK.spread);};
 function stopAtTime(t){
  if(stops.length&&t>=stops[stops.length-1].planEnd)return stops.length;
  let k=0;stops.forEach(s=>{if(t>=s.planStart)k=s.i;});return k;
 }
 function showDialTime(t,holdFocus=false){
  if(!root||!stops.length)return;
  const [lo,hi]=clockRange(),next=Math.round(Math.max(lo,Math.min(hi,t)));
  // The rendered time has minute precision: frames that round to the same
  // minute cannot change wheel geometry, selection, or its visible label.
  if(pin===next)return;
  pin=next;
  if(holdFocus){paintClock(true);return;}
  const k=stopAtTime(pin);if(k!==curIdx){focus=k;paint(0);}else paintClock(true);
 }
 function animateDial(to,finish,duration=280,options={}){
  cancelDialMotion();if(!root||!stops.length){finish?.();return;}
  if(reduceMotion()||typeof requestAnimationFrame!=='function'){finish?finish():showDialTime(to);return;}
  const [lo,hi]=clockRange(),from=options.from??(pin==null?liveDialTime():Math.max(lo,Math.min(hi,pin))),target=Math.max(lo,Math.min(hi,to));
  if(Math.abs(target-from)<.5){finish?finish():showDialTime(target);return;}
  if(options.holdFocus)showDialTime(from,true);
  dialFinishOnInterrupt=options.holdFocus?finish:null;
  const token=dialMotion;let start=null;root.classList.add('jm-motion');
  const step=ts=>{
   if(token!==dialMotion||!root)return;
   if(start===null)start=ts;
   const t=Math.min(1,Math.max(0,(ts-start)/duration)),ease=1-Math.pow(1-t,3);
   showDialTime(from+(target-from)*ease,options.holdFocus);
   if(t<1)dialFrame=requestAnimationFrame(step);
   else{dialFrame=null;dialFinishOnInterrupt=null;root.classList.remove('jm-motion');if(finish)finish();else showDialTime(target);}
  };
  dialFrame=requestAnimationFrame(step);
 }
 function liveDialTime(){
  const [lo,hi]=clockRange();
  return Math.max(lo,Math.min(hi,date===today()?now().minute:(date<today()?hi:lo)));
 }
 function animatedJump(i,dir=0){
  const to=Math.max(0,Math.min(stops.length,i)),s=stops[to];
  const live=nowIdx(),target=to===live?liveDialTime():(s?s.planStart:stops[stops.length-1]?.planEnd);
  if(!Number.isFinite(target)){jumpTo(to,dir);return;}
  const from=currentDialTime();
  // Choose the destination once. The wheel travels underneath it without
  // replacing the card for every intermediate station.
  jumpTo(to,dir,live);
  animateDial(target,()=>jumpTo(to,0,live),280,{from,holdFocus:true});
 }
 function dialTrack(minute){
  /* 手一按下去就"钉住"这一刻：拖的过程中读数、卡面状态都按它算，
     松手也不再弹回现在。取整到分钟，跟盘下显示的数是同一个值。 */
  const next=Math.round(minute);
  if(pin===next)return;
  pin=next;
  const k=stopAtTime(pin);
  /* 滑杆切变体：擦洗中命中的站一变，主区立刻换成那一站（时钟不在 main 里，不会动到正在拖的指针）。
     scrubDir 让新卡从拨动的方向侧滑入，配合 .jm-scrub 的入场动画。 */
  if(k!==curIdx){scrubDir=k>curIdx?1:-1;focus=k;paint(0);}
  paintClock(true);
 }
 /* 拨过的盘右上角会浮出「回到现在」：显隐只跟 pin 有关，拖动中也要及时更新。 */
 function syncReset(){
  const b=root?.querySelector('[data-jm-clk-reset]');
  if(b)b.hidden=pin==null;
 }

 /* 还没开场时，人就站在第一站 —— 那里也该按得动「已到达」。
    按下它本身就是开场，不必先按一次「开始出行」。 */
 function currentPlaceId(){
  const run=getRun();
  if(!run)return plan.stops[0]?.place.id||null;
  return run.status==='active'?plan.stops[run.cursor]?.place.id:null;
 }
 function canAct(s){return Boolean(s)&&date<=today()&&s.place.id===currentPlaceId();}

 /* 点站点圆点、点左右站名 = 「去看那一站」。既然看的不再是此刻，指针就得跟着指到那一站，
   否则盘下写着 14:20、卡面却是 16:11 的站 —— 又回到"钟和卡对不上"。
   落在"我现在真在的那一站"时不必钉住，交还给真实时间自己走。 */
function jumpTo(i,dir=0,liveOverride=null){
  if(swapPanel)closeSwap();
  closeAdjust();
  // 翻到别的站，那一段路的弹层说的就不是眼前这段了，跟手收起。
  closeLeg();
  const to=Math.max(0,Math.min(stops.length,i));
  const live=liveOverride??nowIdx();
  focus=to;
  if(to===live){pin=null;pinBefore=null;}
  else{
    const s=stops[to],at=s?s.planStart:stops[stops.length-1]?.planEnd;
    if(Number.isFinite(at)){pin=Math.round(at);pinBefore=pin;}
  }
  paint(dir);
}
/* 这一站备着别的，就在名字那一行右边给一枚下拉。
   站在门口发现关门时，想要的不是"打开面板看看有什么"，而是"换成哪个"。
   选中即换：进行中走现场那套（旧站记成没去成），还没出发就按编排替换。 */
function backupPick(s){
 const shelf=plan?.backups?.[s.place?.id]||[];
 if(!shelf.length||['lodging','journey'].includes(s.place.category)||date>today()||getRun()?.status==='ended'||getRun()&&(!canAct(s)||s.arrived))return '';
 const options=[`<option value="0">换成备选</option>`,...shelf.map((entry,slot)=>`<option value="${slot+1}">备 ${slot+1} · ${esc(shortName(entry.place?.name))}</option>`)].join('');
 return `<select class="jm-swap-pick" data-jm-swap-pick="${s.gi}" aria-label="把这一站换成备下的另一处">${options}</select>`;
}
async function swapTo(index,place){
 if(busy||!place)return;
 busy=true;
 const name=shortName(place.name);
 try{
  const running=getRun()?.status==='active';
  if(running)await onAct('swap',{index,place});
  else await onSwapTo(index,place);
  pin=null;pinBefore=null;
  toast(running?`已换到「${name}」，原来那处记成没去成`:`已换成「${name}」，原来那处进了这一站的备选`,'ok');
  paint(0);
 }catch(e){toast(e.message||'没换成功','fail');paint(0);}
 finally{busy=false;}
}
function statusText(s){
 if(!s)return '';
 if(s.st==='done')return s.place.category==='lodging'?'已退房':s.place.category==='journey'?'已抵达':'已逛完';
 if(s.st==='skipped')return '已跳过';
 if(date>today())return '待出发';
 const run=getRun();
 if(!run)return '还没出发';
 if(s.arrived){
  const ride=s.place.category==='journey';
  if(run.status!=='active'||!canAct(s)||!Number.isFinite(s.arrivalMs))return '已'+journeyLabels(s.place).start;
  const stayed=journeyMinutes(s.arrivalMs,Date.now());
  return stayed>0?`${ride?'在路上':'已停留'} ${dur(stayed)}`:'刚刚'+journeyLabels(s.place).start;
 }
 if(run.status==='ended')return '未到访';
 if(s.tbd)return '时间待定';
 if(s.st==='miss')return '过了时间，还没打卡';
 const wait=(s.planArrive??s.planStart)-cmin();
 if(date===today()&&wait>0)return `距到店还有 ${dur(wait)}`;
 return canAct(s)?'等待到达':'';
}
function opsHtml(s){
 const run=getRun(),last=s.gi===plan.stops.length-1;
 if(run?.status==='ended')return '<p class="jm-tip">行程已结束</p>';
 if(date>today())return '<p class="jm-tip">预览日程 · 可以提前记账和留文</p>';
 if(!run&&plan.status==='infeasible')return '<p class="jm-tip">路线还有冲突 · 回编辑视图调整好才能开始</p>';
 if(canAct(s)){
  const arrived=Boolean(run?.arrived&&s.arrived);
  const labels=journeyLabels(s.place),fixed=['lodging','journey'].includes(s.place.category);
  const next=last?'结束行程':s.i===stops.length-1?(fixed?'完成本站':'记下离开'):'去下一站';
  const primary=arrived
   ?`<button type="button" class="jm-btn pri" ${last?'data-jm-finish':'data-jm-done'}>${labels.leave}，${next}</button>`
   :`<button type="button" class="jm-btn pri" data-jm-arrive>已${labels.start}</button>`;
  return `<div class="jm-ops">${primary}
    ${arrived||fixed?'':'<button type="button" class="jm-btn quiet" data-jm-swap>换一处</button>'}
    ${!arrived?(last?'<button type="button" class="jm-btn quiet" data-jm-end>结束行程</button>'
                      :s.place.ticketLocked?'':'<button type="button" class="jm-btn quiet" data-jm-skip>不去了</button>'):''}
   </div>`;
 }
 const cur=plan.stops[run?.cursor||0];
 if(!cur)return '<div class="jm-ops"><button type="button" class="jm-btn end" data-jm-end>结束行程</button></div>';
 if(s.st==='done'&&stops[s.i+1]?.place.id===cur.place.id)return '';
 if(cur.date>today())return '<p class="jm-tip">今天走完啦</p>';
 const when=cur.date&&cur.date!==date?`${Number(cur.date.slice(5,7))}月${Number(cur.date.slice(8,10))}日`:'';
 const link=run?'回到第 '+(run.cursor+1)+' 站':'前往第一站';
 return `<div class="jm-ops"><button type="button" class="jm-btn quiet" data-jm-current>${link} · ${esc(shortName(cur.place.name))}${when?`（${when}）`:''}</button></div>`;
}
/* 当天最后一站：这一句替掉「去下一站」那一行。
   多天的行程里要说明"后面还有"——只写「今天最后一站」会让人以为整趟都走完了。 */
function tailText(){
 const nextDate=ws.days.find(d=>d.date>date&&d.items.length)?.date;
 if(!nextDate)return '';
 const count=plan.stops.filter(s=>s.date===nextDate).length;
 return count?`${Number(nextDate.slice(5,7))} 月 ${Number(nextDate.slice(8,10))} 日还有 ${count} 站`:'';
}
function stopTime(s,field){
 const arriving=field==='arrive',at=arriving?s.arrivedAt:s.actualAt;
 const planned=arriving?s.planArrive:s.planEnd;
 const fixed=at!=null||s.place.category==='lodging'||s.place.ticketLocked||date>today()||getRun()?.status==='ended'||s.st==='done'||s.st==='skipped';
 const labels=journeyLabels(s.place);
 const actualDay=arriving?s.arrivalDay:s.actualDay;
 const targetDay=at!=null?actualDay:!s.tbd&&planned>=1440?new Date(Date.parse(date)+Math.floor(planned/1440)*86400000).toISOString().slice(0,10):date;
 const prefix=targetDay&&targetDay!==date?targetDay.slice(5).replace('-','/')+' ':'';
 const value=at!=null?hm(at):s.tbd?'待定':hm(planned%1440);
 const label=prefix+(at!=null?'实际':'计划')+(arriving?labels.start:labels.end);
 const control=fixed?`<span class="v jm-time-v">${value}</span>`:
   `<button type="button" class="v jm-time-v${s.tbd?' is-tbd':''}" data-jm-adjust="${field}" aria-label="调整${arriving?'到店':'离开'}时间">${value}</button>`;
 return `<div class="col${arriving?'':' end'}"><div class="k">${label}</div>${control}</div>`;
}
function stayText(s){
 if(s.actualStay!=null)return (s.place.category==='journey'?'在途 ':'实停 ')+(s.actualStay===0?'不足 1 分钟':dur(s.actualStay));
 if(s.st==='done'||s.tbd)return '停留待定';
 if(s.place.category==='lodging'){
  const nights=(Date.parse(s.place.checkOut)-Date.parse(s.place.checkIn))/86400000;
  if(nights>0)return '住 '+nights+' 晚';
 }
 return waitNote(s)+'计划 '+dur(s.planEnd-s.planStart);
}
function pageHtml(s){
  const nxt=stops[s.i+1],tail=nxt?'':tailText();
  const hint=date===today()&&canAct(s)?paceHint(s,nxt,getRun(),cmin()):'';
  // 记录类（拍照/随记/花费）任何时候都能写——未出发可以先做功课，结束后可以补记；
  // 只有推进游标的「逛完了 / 不去了」仍要求行程进行中且是当前站。
  const entry=entries[s.place.id]||{},cost=costOf(s.place.id),photos=(entry.media||[]).length;
  const sw=`--sw:${scrubDir>0?16:scrubDir<0?-16:0}px`;
  return `<div class="jm-info">
   <div class="jm-stop-head">
   <div class="jm-deck${scrubDir?' jm-swap':''}" style="${sw}">
   ${nxt?`<div class="jm-ghost">${art(nxt.cat)}</div>`:''}
   <div class="jm-card" data-jm-card>
     <div class="jm-shot" data-jm-shot>${art(s.cat)}<div class="jm-tape"></div></div>
     ${s.photos?`<div class="jm-photos">${s.thumbs.length?s.thumbs.map(id=>`<i style="background-image:url(/api/media/${esc(id)})"></i>`).join(''):Array.from({length:Math.min(s.photos,6)},()=>'<i></i>').join('')}</div>`:''}
   </div>
   </div>
   <div class="jm-stop-title"><h1 class="jm-name"><span>${esc(s.place.name.replace(/^示例·/,''))}${filmMark(s.place)}${squig}</span></h1>
   <div class="jm-meta">${statusText(s).replace(/(\d+ 分钟)/,'<em>$1</em>')}${backupPick(s)}</div>
   </div></div>
   <div class="jm-time">
     ${stopTime(s,'arrive')}
     <div class="mid"><span>${stayText(s)}</span></div>
     ${stopTime(s,'leave')}
   </div>
   ${opsHtml(s)}
   ${hint?`<p class="jm-tip" data-jm-pace>${esc(hint)}</p>`:''}
   ${missedHtml(s)}
   ${filmPanel(s.place,{photo:true})}
   <div class="jm-jot">
     <button type="button" class="jm-jot-btn" data-jm-memo aria-label="打卡留文：写字，也拍几张">${uiIcon('compose')}打卡留文${photos?` · ${photos}`:entry.note?' · 已记':''}</button>
     <button type="button" class="jm-jot-btn" data-jm-cost aria-label="记这一站的花费">${uiIcon('cost')}花费${entry.actualCost!=null?` · ¥${cost.toFixed(2)}`:''}</button>
   </div>
   ${nxt
     ?`<button type="button" class="jm-next" data-jm-leg="${nxt.gi}" aria-label="看怎么去${esc(shortName(nxt.place.name))}">
         <span class="k">去下一站</span><span class="n">${esc(shortName(nxt.place.name))}</span><span class="t">${legText(s,nxt)}<i>${uiIcon('forward')}</i></span>
       </button>`
     :tail?`<p class="jm-next is-last">${tail}</p>`:''}
   </div>`;
 }
 function endHtml(){
  const done=stops.filter(s=>s.st==='done').length,rows=dayEntries(),totals=journeyTotals(rows);
  const visits=rows.filter(r=>r.visited).length;
  const photos=totals.photos+(getRun()?.records||[]).filter(r=>r.photoId&&rows.some(row=>row.id===r.placeId)).length;
  const other=rows.filter(r=>!r.visited&&r.recorded).length;
  const complete=done>0&&done===stops.length;
  const big=complete?(date===today()?'今天走完啦':'这一天走完啦'):getRun()?.status==='ended'?'行程已结束':'当日小结';
  return `<div class="jm-end${scrubDir?' jm-swap':''}" style="--sw:${scrubDir>0?16:scrubDir<0?-16:0}px">
   <div class="big">${big}</div>
   <div class="stat"><div><b>${visits}</b>到访</div><div><b>${photos}</b>照片</div><div><b>¥${totals.spent.toFixed(2)}</b>花费</div></div>
   ${complete&&getRun()?.status==='active'&&tailText()?`<p class="jm-other-count">${tailText()}</p>`:''}
   ${other?`<p class="jm-other-count">含 ${other} 处未到访地点的记录</p>`:''}
   ${onDiary?`<div class="next"><button type="button" data-jm-diary>查看日记<span>${uiIcon('compose')}</span></button></div>`:''}
   ${getRun()?.status==='active'&&date<=today()?`<div class="next"><button type="button" data-jm-end>${tailText()?'提前结束整趟行程':'结束行程'}</button></div>`:''}
   <div class="next"><button type="button" data-jm-exit>回到编辑视图<span>${uiIcon('forward')}</span></button></div>
  </div>`;
 }
 function chrome(){
  const d=ws.days[dayIndex()],isToday=d?.date===today();
  const done=stops.filter(s=>s.st==='done').length,total=stops.length;
  root.querySelector('[data-jm-d1]').textContent=`${Number(date.slice(5,7))}月${Number(date.slice(8,10))}日`;
  root.querySelector('[data-jm-d2]').textContent=`第 ${dayIndex()+1} 天`+(isToday?' · 今天':'');
  root.querySelector('[data-jm-prog]').textContent=`${done}/${total}`;
  root.querySelector('.jm-rail i').style.width=(total?done/total*100:0)+'%';
 }
 function paintClock(force=false){
  if(!root)return;
  const svg=root.querySelector('[data-jm-dial]');if(!svg)return;
  syncReset();
  if(dialDrag&&!force)return;
  if(!stops.length){svg.querySelector('[data-jm-static]').innerHTML='';root.querySelector('[data-jm-clk-l]').textContent='';root.querySelector('[data-jm-clk-r]').textContent='';root.querySelector('[data-jm-clk-time]').textContent='';return;}
  const [t0,t1]=clockRange(),d=arcD(),i=Math.min(idx(),stops.length-1);
  svg.querySelector('.jm-arc-bg').setAttribute('d',d);
  const done=svg.querySelector('.jm-arc-done');done.setAttribute('d',d);
  /* 指针读的是"现在"，不是"当前这一站"。cmin() 已经把这三种情形分好：
     今天=此刻实时走；过去的日子=当天收尾；还没出发的日子=首站时刻；手动拨过=钉住的那一刻。
     真时刻落在行程外时贴住那一端 —— 指针只会指到弧上真有的时间，
     超出范围时同时保留实际时间和对应的计划边界。 */
  const realNow=pin!=null?pin:(date===today()?cmin():(date<today()?t1:t0));
  const at=Math.max(t0,Math.min(t1,realNow));
  // The dial represents browsing time, not completion progress.
  done.style.visibility='hidden';
  // Draw actual time ticks as a rotating disc, under the fixed index.
  let g='';
  const step=Math.max(5,Math.ceil((t1-t0)/28/5)*5);
  for(let minute=Math.ceil(t0/step)*step;minute<=t1;minute+=step){
   const a=relativeAngle(minute,at);if(Math.abs(a)>CLK.spread)continue;
   const [x1,y1]=pt(a,1.025),[x2,y2]=pt(a,minute%(step*4)===0?1.075:1.05);
   g+=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#8da39b" stroke-width=".8"/>`;
  }
  // Show a category symbol and a time when labels have room. All nodes remain
  // tappable even when labels would overlap.
  const labels=dialLabels(i,at);
  stops.forEach(s=>{
   const a=relativeAngle(s.planStart,at);if(Math.abs(a)>CLK.spread)return;
   const [nx,ny]=pt(a),selected=s.i===i;
   const label=labels.find(l=>l.i===s.i);
   // Completion and browsing are independent: a check marks a completed stop,
   // while a fine outer ring marks the selected stop, even when both apply.
   const completed=s.st==='done',x=nx.toFixed(1),y=ny.toFixed(1);
   g+=`<g data-jm-status="${completed?'done':'other'}" data-jm-selected="${selected}"><title>${esc(shortName(s.place.name))} · ${s.tbd?'待定':hm(s.planStart)}</title>`;
   if(selected)g+=`<circle cx="${x}" cy="${y}" r="7.5" fill="none" stroke="#315d4e" stroke-width="1"/>`;
   g+=`<circle cx="${x}" cy="${y}" r="${completed?4.5:3.5}" fill="${completed?'#315d4e':'#fbfcf9'}" stroke="#315d4e" stroke-width="1.25"/>`;
   if(completed)g+=`<path d="M${(nx-2.1).toFixed(1)} ${ny.toFixed(1)} l1.4 1.5 2.8-3.1" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>`;
   if(label){
    const icon=DIAL_ICON[s.cat]||DIAL_ICON.view;
    g+=`<g transform="translate(${(nx+11).toFixed(1)} ${(ny-14).toFixed(1)})" fill="none" stroke="#315d4e" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"><path d="${icon}"/></g>`;
    if(label.timeVisible&&!compactDial())g+=`<text x="${(nx+11).toFixed(1)}" y="${(ny+13).toFixed(1)}" fill="#446557" font-size="13" pointer-events="none">${s.tbd?'待定':hm(s.planStart)}</text>`;
   }
   g+=`<circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="14" fill="transparent" data-jm-node="${s.i}" style="cursor:pointer"/></g>`;
  });
  svg.querySelector('[data-jm-static]').innerHTML=g;
  movePointer(svg,0);
  svg.setAttribute('aria-valuemin',String(t0));svg.setAttribute('aria-valuemax',String(t1));
  const active=idx()<stops.length?stops[idx()]:null;
  const accessibleStatus=active?(active.st==='done'?'已完成':active.st==='skipped'?'已跳过':active.st==='tbd'?'时间待定':'未完成'):'收尾';
  svg.setAttribute('aria-valuenow',String(Math.round(at)));
  const live=pin==null&&date===today()&&getRun()?.status==='active';
  const readout=live?realNow:at;
  svg.setAttribute('aria-valuetext',active?`${hm(readout)}，浏览 ${active.place.name.replace(/^示例·/,'')}，${accessibleStatus}`:`${hm(readout)}，收尾`);
  const browseIndex=idx();
  for(const [side,stop,action] of [['l',stops[browseIndex-1],'prevStop'],['r',stops[browseIndex+1],'nextStop']]){
   const button=root.querySelector('[data-jm-clk-'+side+']');
   const caption=stop?shortName(stop.place.name):side==='r'&&browseIndex<stops.length?'收尾':'';
   // 拖动表盘要逐帧更新读数。只有跨站时才替换按钮内容，站名仍通过纯文本写入。
   if(button.textContent!==caption){
    button.textContent=caption;
    if(caption)button.insertAdjacentHTML?.(side==='l'?'afterbegin':'beforeend',uiIcon(action));
   }
   button.classList.toggle('is-stop',Boolean(stop));
   button.setAttribute('aria-label',stop?uiName(action)+'，'+caption:caption||uiName(action));
  }
  root.querySelector('[data-jm-clk-time]').textContent=hm(readout);
  // 表盘范围固定。旅途进行中优先显示当前时刻，预览时优先显示计划边界。
  const gapEl=root.querySelector('[data-jm-clk-gap]');
  if(gapEl){
   const out=pin==null&&date===today()&&realNow!==at;
   const preview=pin!=null&&active?.arrivedAt!=null&&active.arrivedAt!==readout;
   gapEl.hidden=!out&&!preview;
   gapEl.textContent=preview?'计划时间':!out?'':live?`计划${readout<t0?'从':'至'} ${hm(at)}`:`现在 ${hm(realNow)}`;
  }
 }
 function emptyHtml(){
  // 当天唯一一站被跳过后，费用、照片和文字仍属于这一天。
  if(dayEntries().some(row=>row.recorded))return endHtml();
  // 这一天一个站点都没有：不能说"走完啦"，那读起来像已经逛完了。
  return `<div class="jm-end">
   <div class="big">这天没有安排</div>
   <div class="next"><button type="button" data-jm-exit>回编辑视图加一站<span>${uiIcon('forward')}</span></button></div>
  </div>`;
 }
 function paint(dir){
  if(!root)return;
  build();syncArrivalWatch();const i=idx(),s=i>=stops.length?null:stops[i];curIdx=i;
  const main=root.querySelector('.jm-main');
  // 空日不摆钟：没有站点就没有弧，只剩一根指在盘外的指针，看着像坏了。
  root.classList.toggle('jm-empty',!stops.length);
  main.innerHTML=stops.length?(s?pageHtml(s):endHtml()):emptyHtml();
  chrome();paintClock();if(s)queuePhoto(s);
  const info=main.querySelector('.jm-info');
  if(dir&&info&&!reduceMotion()){
   // One brief directional arrival per deliberate next/previous action.
   // The content stays visible and another selection replaces it immediately.
   info.style.setProperty('--jm-enter-x',dir>0?'10px':'-10px');
   info.classList.add('jm-station-enter');
  }
 }
 const reduceMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 /* 卡面使用符合比例的横图；记录仍保留原图。
    尺寸要等图片解码才知道，翻站或切天时用 stamp 作废在途那次。 */
 const CARD_RATIO=[1.02,2.4],cardSizes=new Map(),cardPending=new Map();
 function measureImage(url){
  if(cardSizes.has(url))return Promise.resolve(cardSizes.get(url));
  if(cardPending.has(url))return cardPending.get(url);
  const pending=new Promise(resolve=>{
   const img=new Image();
   img.onload=()=>resolve([img.naturalWidth,img.naturalHeight]);
   // A transient failure must not permanently suppress this cover. The next
   // visit may retry while successful dimensions remain cached.
   img.onerror=()=>resolve(null);
   img.src=url;
  }).then(size=>{cardPending.delete(url);if(size)cardSizes.set(url,size);return size;});
  cardPending.set(url,pending);return pending;
 }
 const fitsCard=size=>!!size&&size[0]>0&&size[1]>0&&size[0]/size[1]>=CARD_RATIO[0]&&size[0]/size[1]<=CARD_RATIO[1];
 async function queuePhoto(s){
  /* 卡面只用自己拍的照片；没有照片时保留类别占位，不虚构地点照片。 */
  const area=root.querySelector('[data-jm-shot]');if(!area)return;
  /* shots 已经是人在打卡留文里排好的顺序：第一张符合比例的横图就是这一站的卡面，
     所以这里顺着走，不再倒过来取最新的那张。老记录里的照片排在后面兜底。 */
  const shots=(entries[s.place.id]?.media||[]).filter(m=>m.kind==='image').map(m=>'/api/media/'+encodeURIComponent(m.id));
  const records=getRun()?.records||[],legacy=records.filter(r=>r.placeId===s.place.id&&r.photoId).map(r=>'/api/photos/'+encodeURIComponent(r.photoId));
  const urls=[...shots,...legacy];
  if(!urls.length)return;
  const my=++stamp;
  for(const url of urls){
   const size=await measureImage(url);
   if(my!==stamp)return;
   if(!fitsCard(size))continue;
   if(!area.isConnected)return;
   area.innerHTML=`<img src="${esc(url)}" alt="${esc(shortName(s.place.name))}" referrerpolicy="no-referrer"><div class="jm-tape"></div>`;
   return;
  }
 }
 function toast(msg){const t=root?.querySelector('.jm-toast');if(!t)return;t.textContent=msg;t.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('on'),1600);}
 function setSheetFocus(selector,open,returnTo){
  const panel=root?.querySelector(selector);
  if(!panel||(!open&&activeSheet!==panel))return;
  for(const part of root.querySelectorAll('.jm-top,.jm-main,.jm-clock'))part.inert=open;
  panel.inert=!open;
  if(open){
   root.querySelector('.jm-toast')?.classList.remove('on');
   activeSheet=panel;sheetReturn=returnTo;
   panel.focus?.({preventScroll:true});
  }else{
   activeSheet=null;
   const trigger=sheetReturn&&root.querySelector(sheetReturn);
   sheetReturn=null;trigger?.focus?.({preventScroll:true});
  }
 }
 function keepTabInside(e){
  const scope=activeSheet||root;
  const controls=Array.from(scope.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]')).filter(el=>!el.closest('[inert]')&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
  if(!controls.length){e.preventDefault();return;}
  const current=document.activeElement;
  if(e.shiftKey&&(current===controls[0]||!controls.includes(current))){e.preventDefault();controls.at(-1).focus();}
  else if(!e.shiftKey&&current===controls.at(-1)){e.preventDefault();controls[0].focus();}
 }
 function sheet(on){
  root.querySelector('.jm-sheet').classList.toggle('on',on);
  root.querySelector('.jm-mask').classList.toggle('on',on);
  const trigger=root.querySelector('[data-jm-days-btn]');
  trigger.classList.toggle('open',on);trigger.setAttribute('aria-expanded',String(on));
  setSheetFocus('.jm-sheet',on,'[data-jm-days-btn]');
 }
 /* 到店 / 离开是可调的：点数字弹出这一层。
    文案只说人话 —— 「早到 / 晚到」「多待 / 早走」，不出现"偏移量"这类词。 */
 function paintAdjust(){
  const panel=root.querySelector('[data-jm-adj]');if(!panel)return;
  const s=stops[curIdx];
  const field=adjust,arrive=field==='arrive';
  const at=s?(arrive?s.planArrive:s.planEnd):null;
  const title=panel.querySelector('[data-jm-adj-title]'),sub=panel.querySelector('[data-jm-adj-sub]');
  if(!s||!Number.isFinite(at)){title.textContent=arrive?'到店':'离开';sub.textContent='这一站的时间还不确定，先补上通勤时间再调';}
  else{
   title.textContent=`${arrive?'到店':'离开'} ${hm(at)}`;
   const done=s.st==='done';
   sub.textContent=arrive
    ?'早到还是晚到？后面几站会跟着一起挪。'
    :done?'这站已经逛完 · 这里改的是计划时间，不动打卡记录。'
    :'早走还是多待一会？后面几站会跟着挪。';
  }
  const chips=arrive
   ?[[-30,'早到 30 分'],[-15,'早到 15 分'],[15,'晚到 15 分'],[30,'晚到 30 分']]
   :[[-30,'早走 30 分'],[-15,'早走 15 分'],[15,'多待 15 分'],[30,'多待 30 分']];
  panel.querySelector('[data-jm-adj-chips]').innerHTML=chips.map(([m,label])=>`<button type="button" data-jm-adj-min="${m}">${label}</button>`).join('');
  panel.querySelector('[data-jm-adj-early]').textContent=arrive?'提前到':'提前走';
  panel.querySelector('[data-jm-adj-late]').textContent=arrive?'晚点到':'多待会';
 }
 function openAdjust(field){
  if(!stops.length||curIdx>=stops.length)return;
  adjust=field;paintAdjust();
  root.querySelector('[data-jm-adj]').classList.add('on');
  root.querySelector('[data-jm-adj-mask]').classList.add('on');
  setSheetFocus('[data-jm-adj]',true,'[data-jm-adjust="'+field+'"]');
 }
 function closeAdjust(){
  adjust=null;
  root.querySelector('[data-jm-adj]')?.classList.remove('on');
  root.querySelector('[data-jm-adj-mask]')?.classList.remove('on');
  setSheetFocus('[data-jm-adj]',false);
 }
/* ── 地点与地点之间那一段路 ──
   卡面最后一行「去下一站 · 白云山　步行 4 分钟」点开就是这里：先给排程里定好的走法，
   也可以当场换成别的走法看。这一块只查路、不改排程 —— 换一种走法是问路，
   不是重排今天；到店时间仍是排程里那个，差多少如实写在数字下面。
   上面那张图是真的地图（高德）；地图拉不下来时才退回一条手绘虚线，并说明原因。 */
/* 去高德地图里走这一段。
   网页能画线、能列步骤，但画不出「前方 200 米右转」这种一路跟着你走的东西 ——
   那要实时定位、偏航重算和语音，只有导航器里有。所以这一行不是把地图做得更像导航，
   而是把这一段交出去：把这站坐标交给高德，剩下的由它在自己的导航里做完。
   mode 用高德的四个词：walk / bus / car；骑车它没有这个词（URI 会落成驾车），
   骑行那一段改走网页版路线页，手机上那一页照样会引导打开高德。 */
const LEG_NAV_MODE={walking:'walk',transit:'bus',driving:'car',taxi:'car'};
const legNavHref=(to,transport)=>{
 const pos=to?.place?.location;
 if(!Array.isArray(pos)||pos.length<2)return '';
 const [lng,lat]=pos.map(Number);
 if(!Number.isFinite(lng)||!Number.isFinite(lat))return '';
 const name=encodeURIComponent(shortName(to.place.name)||'终点');
 // 起点不给：站在街上按下它，要的是「从我现在这儿怎么走」，
 // 不是「从上一家店怎么走」。高德默认用当前定位起算。
 if(transport==='bicycling')return `https://ditu.amap.com/dir?type=ride&to[lnglat]=${lng},${lat}&to[name]=${name}`;
 const mode=LEG_NAV_MODE[transport]||'walk';
 return `https://uri.amap.com/navigation?to=${lng},${lat},${name}&mode=${mode}&policy=1&src=renwoxing&coordinate=gaode&callnative=1`;
};
function legParts(){
 if(!leg)return null;
 const from=plan.stops[leg.index-1],to=plan.stops[leg.index];
 if(!from||!to)return null;
 const t=leg.data||{};
 const missing=!hasCoords(from)||!hasCoords(to);
 const known=knownLeg(t,from,to);
 const planned=to.travel?.source!=='unknown'&&to.travel?.minutes>0?to.travel.minutes:null;
 const diff=known&&planned!==null?t.minutes-planned:0;
 const steps=(t.details?.steps||[]).filter(x=>x&&x.text);
 /* 公交这一段短到没有方案时，高德会如实回一条步行路线（switchedFrom）。
    不解释就成了"点了公交却写着步行"，人只会以为坏了。默认这一段本来就是
    从公交降级来的，同样要讲明白，否则看着像预设的交通方式没生效。 */
 const autoWalk=leg.transport==='walking'&&t.switchedFrom==='transit';
 const why=leg.transport==='transit'&&t.switchedFrom==='transit'?'这段路太近，公交没有方案 · 按步行算'
  :autoWalk?'这一趟预设走公交，这段太近 · 直接走过去':'';
 return {from,to,t,known,missing,diff,steps,why};
}
function paintLeg(){
 if(!leg||!root)return;
 const p=legParts();if(!p)return;
 const q=s=>root.querySelector(s);
 const sub=q('[data-jm-leg-sub]');
 if(sub)sub.textContent=`${shortName(p.from.place.name)} → ${shortName(p.to.place.name)}`;
 for(const button of root.querySelectorAll('[data-jm-leg-mode]')){
  const selected=button.dataset.jmLegMode===leg.transport;
  button.setAttribute('aria-pressed',String(selected));button.classList.toggle('on',selected);
 }
 /* 交给高德的那一行：没坐标就不给（按不动的按钮比没有更糟）。 */
 const nav=q('[data-jm-leg-nav]');
 if(nav){
  const href=p.missing||!p.known||leg.loading||leg.error||p.t.source==='sample'?'':legNavHref(p.to,p.t.transport||leg.transport);
  nav.hidden=!href;
  if(href){
   nav.href=href;
   nav.setAttribute('aria-label',`在高德地图里导航到${shortName(p.to.place.name)}，会从你当前位置开始`);
  }
 }
 const body=q('[data-jm-leg-body]');if(!body)return;
 // 切换方式时，耗时和步骤只展示当前方式的结果。
 body.classList.toggle('is-loading',Boolean(leg.loading));
 body.setAttribute('aria-busy',String(leg.loading));
 const editHint=p.missing&&!getRun()?
  '<button type="button" data-jm-exit class="jm-fix-leg">回行程补位置或手填时长</button>':'';
 body.innerHTML=leg.loading?'<p class="jm-leg-wait" role="status">正在查这条路线…</p>'
  :p.missing&&!p.known?`<p class="jm-leg-wait" role="status">地点缺少坐标，暂时无法估时。</p>${editHint}`
  :leg.error||!p.known?`<p class="jm-leg-wait" role="status">${esc(leg.error||'没有查到路线，暂时无法估时。')}</p><button type="button" data-jm-leg-retry>重试路线</button>`
  :`<div class="jm-leg-nums"><b>${dur(p.t.minutes)}</b>
      ${Number.isFinite(p.t.distanceKm)&&p.t.distanceKm>0?`<span>${p.t.distanceKm<1?Math.round(p.t.distanceKm*1000)+' 米':p.t.distanceKm.toFixed(1)+' 公里'}</span>`:''}
      ${p.t.fare?`<span>¥${p.t.fare}</span>`:''}
      ${p.diff?`<em>${p.diff>0?'比计划晚 '+p.diff+' 分钟':'比计划早 '+(-p.diff)+' 分钟'}</em>`:''}</div>
    ${p.why?`<p class="jm-leg-why">${p.why}</p>`:''}
    ${p.steps.length?`<ol class="jm-leg-steps">${p.steps.map(x=>`<li>${esc(stepText(x.text))}</li>`).join('')}</ol>`
      :p.t.details?.summary?`<p class="jm-leg-wait">${esc(p.t.details.summary)}</p>`:''}
    <p class="jm-leg-wait">${esc(legSource(p.t))}</p>`;
 queueLegMap();
}
/* 弹层里那张地图：只在第一次打开时建一次，换走法只换线上的覆盖物 ——
   每次重建会让整块地图闪一下，读起来像页面坏了。 */
let legMapView=null,legMapFrame=0,legMapConfig=null,legMapToken=0;
async function mapConfigOnce(){
 if(legMapConfig)return legMapConfig;
 try{legMapConfig=await api('/api/map-config');}catch{return {enabled:false};}
 return legMapConfig;
}
function queueLegMap(){
 if(legMapFrame)return;
 const run=()=>{legMapFrame=0;paintLegMap();};
 legMapFrame=(typeof requestAnimationFrame==='function'?requestAnimationFrame(run):setTimeout(run,0))||1;
}
function destroyLegMap(){
 if(legMapView?.map){try{legMapView.map.destroy();}catch{}}
 legMapView=null;
}
function mountLegMap(A,box){
 if(legMapView?.map&&legMapView.box===box){
  try{legMapView.map.clearMap();}catch{}
  legMapView.overlays=[];return legMapView.map;
 }
 destroyLegMap();
 /* 地图样式用高德自带的素色版：默认那张绿树蓝水的地图摆在纸面中间会跳出来，
     素色版只剩路网和地名，跟这张卡片是一套颜色。 */
 const map=new A.Map(box,{zoom:14,viewMode:'2D',mapStyle:'amap://styles/whitesmoke',features:['bg','point','road','building'],showLabel:true,resizeEnable:true});
 legMapView={map,box,overlays:[]};
 return map;
}
async function paintLegMap(){
 const p=legParts();if(!p||!root)return;
 const box=root.querySelector('[data-jm-leg-live]'),sketch=root.querySelector('[data-jm-leg-sketch]'),tag=root.querySelector('[data-jm-leg-tag]');
 if(!box||!sketch)return;
 const token=++legMapToken;
 const start=p.from.place.location,end=p.to.place.location;
 const fallback=why=>{
  if(token!==legMapToken||!root||!leg)return;
  box.parentElement?.classList.add('is-schematic');box.hidden=true;sketch.hidden=false;if(tag){tag.hidden=false;tag.textContent=why;}destroyLegMap();
 };
 if(leg.loading||leg.error){box.hidden=true;sketch.hidden=false;if(tag){tag.hidden=false;tag.textContent='起终点示意';}return;}
 if(p.missing)return fallback('起终点示意');
 const config=await mapConfigOnce();
 if(token!==legMapToken||!root||!leg)return;
 if(!config.enabled)return fallback('地图未连接 · 图为示意');
 let A;
 try{A=await loadSDK(config);}catch{return fallback('地图没能加载 · 图为示意');}
 if(token!==legMapToken||!root||!leg)return;
 box.parentElement?.classList.remove('is-schematic');box.hidden=false;sketch.hidden=true;
 try{
  const map=mountLegMap(A,box);
  const pin=(cls,pos,half)=>new A.Marker({position:pos,zIndex:110,anchor:'center',content:`<i class="jm-leg-pin ${cls}"></i>`,offset:new A.Pixel(-half,-half)});
  /* 起点实心墨、终点空心赭 —— 跟别处那条手绘虚线两端同一套读法：
     走到过的是实心的，还没到的是空心的。 */
  const overlays=[pin('a',start,5),pin('b',end,8)];
  const paths=(p.t.geometry||[]).filter(line=>Array.isArray(line)&&line.length>1);
  if(paths.length)paths.forEach(path=>overlays.push(new A.Polyline({path,zIndex:60,strokeColor:'#B4553A',strokeWeight:5,strokeOpacity:.9,lineJoin:'round',lineCap:'round',showDir:true,borderWeight:0})));
  else overlays.push(new A.Polyline({path:[start,end],zIndex:60,strokeColor:'#B4553A',strokeWeight:4,strokeStyle:'dashed',strokeOpacity:.85}));
  map.add(overlays);
  legMapView.overlays=overlays;
  if(typeof map.resize==='function')map.resize();
  map.setFitView(overlays,false,[34,24,34,24],17);
  if(tag)tag.hidden=true;
 }catch{fallback('地图没能画出来 · 图为示意');}
}
function legOpen(index){
 const to=plan.stops[index];if(!to)return;
 const t=to.travel||{};
 leg={index,transport:t.transport||plan.request?.transport||'walking',data:t,loading:false,error:''};
 root.querySelector('[data-jm-leg-panel]')?.classList.add('on');
 root.querySelector('[data-jm-leg-mask]')?.classList.add('on');
 setSheetFocus('[data-jm-leg-panel]',true,'[data-jm-leg="'+index+'"]');
 paintLeg();
 // 老行程没存过路线明细：进来顺手补查一次，省掉「再点一下才看到怎么走」。
 if(t.source==='amap'&&!t.details)legFetch();
}
async function legFetch(){
 if(!leg)return;
 if(legParts()?.missing){leg.data={};leg.loading=false;leg.error='';legRequest++;paintLeg();return;}
 const request=++legRequest,want=leg.transport,index=leg.index;
 leg.loading=true;leg.error='';paintLeg();
 try{
  const data=await api('/api/plans/'+plan.id+'/leg/'+index+'?view=confirmed&transport='+encodeURIComponent(want));
  if(request!==legRequest||!leg)return;
  leg.data=data;leg.loading=false;
 }catch(error){
  if(request!==legRequest||!leg)return;
  leg.loading=false;leg.error=error.message||'这一段暂时查不到路线';
 }
 paintLeg();
}
function legPick(mode){
 if(!leg||leg.transport===mode)return;
 const planned=plan.stops[leg.index]?.travel;
 // 换回排程里那一种：本来就存着，不用再问一次路。
 if(planned&&mode===planned.transport){++legRequest;leg.transport=mode;leg.data=planned;leg.loading=false;leg.error='';paintLeg();return;}
 leg.transport=mode;return legFetch();
}
function closeLeg(){
 leg=null;legMapToken++;legRequest++;
 destroyLegMap();
 root?.querySelector('[data-jm-leg-panel]')?.classList.remove('on');
 root?.querySelector('[data-jm-leg-mask]')?.classList.remove('on');
 setSheetFocus('[data-jm-leg-panel]',false);
}

 /* 提交：正数=往后挪，负数=往前挪。调完把新时间念一遍 —— 若原地没动（早到已经到头），
    不能说"已调整"，得说清为什么没动。 */
 async function submitAdjust(minutes){
  const s=stops[curIdx];if(!s||adjust===null)return;
  const field=adjust,index=s.gi;
  if(!Number.isInteger(minutes)||minutes===0)return toast('请填写分钟数，不能是 0','warn');
  if(index<0)return toast('这一站已经不在行程里了','warn');
  if(busy)return;
  busy=true;
  const panel=root.querySelector('[data-jm-adj]');
  panel.querySelectorAll('button').forEach(b=>b.disabled=true);
  const before=field==='arrive'?s.planArrive:s.planEnd;
  /* 报的是"实际挪了多少"，不是"用户填了多少"：早到 40 分钟但前面已经到顶时，
     真实只挪了 15 分钟，说 40 就是骗人。 */
  const said=moved=>field==='arrive'
   ?(moved>0?`晚到 ${moved} 分钟`:`早到 ${-moved} 分钟`)
   :(moved>0?`多待 ${moved} 分钟`:`早走 ${-moved} 分钟`);
  try{
   await onAdjust(index,field,minutes);
   closeAdjust();paint(0);
   const after=stops[curIdx],now=after?(field==='arrive'?after.planArrive:after.planEnd):null,moved=(now??before)-before;
   // 到店提前了，但馆还没开门：开始时刻没跟着走，得说清楚，不然像只生效了一半。
   const waits=after&&field==='arrive'&&after.planStart===s.planStart;
   if(!moved)toast(field==='arrive'
    ?(index===stops[0]?.gi?'这一天从这一站开始，已经是最早了':'再往前就不是这张行程了 · 要更早得先把上一站提前')
    :'时间没有变化','warn');
   else if(waits)toast(`${said(moved)} · 开始时间不变，先到门口等`,'warn');
   else if(Math.abs(moved)<Math.abs(minutes))toast(`${said(moved)} · 只能挪这么多了，后面的站点已重排`);
   else toast(`${said(moved)} · 后面的站点已重排`);
  }catch(e){toast(e.message||'调整失败','fail');}
  finally{busy=false;panel.querySelectorAll('button').forEach(b=>b.disabled=false);}
 }
/* 「换一处」：现场只认编排时备下的那几处 —— 站在门口等一次附近搜索比没有备选更难受。
   一处都没备时才给「附近找一处」，那也要人主动按，且明说会花一次地图查询。 */
let swapPanel=null;
function sheetOn(selector,on){root.querySelector(selector).classList.toggle('on',on);}
function closeSwap(){swapPanel=null;sheetOn('[data-jm-swap-panel]',false);sheetOn('.jm-swap-mask',false);setSheetFocus('[data-jm-swap-panel]',false);}
function missedHtml(s){
 const run=getRun();
 if(!run)return '';
 /* 那一站原本属于哪一天就看哪一天：夜里翻到明天把人换掉时，这一行该落在明天那张卡上，
    而不是「什么时候改的」那天。老记录没有 date，退回按 at 算。 */
 const list=(run.events||[]).filter(event=>event.type==='missed'&&(event.date||localDate(event.at))===date);
 if(!list.length)return '';
 /* 换掉的那一处不删，打灰留在这天的记录里：这一趟原本要去哪儿，事后还说得清。 */
 return `<p class="jm-missed">没去成：${list.map(event=>esc(shortName(event.place?.name))).join('、')}</p>`;
}
async function openSwap(){
 const s=stops[curIdx];
 if(!s)return;
 const run=getRun();
 if(run&&run.status!=='active')return;
 const stored=(plan.backups?.[s.place.id]||[]);
 swapPanel={index:s.gi,placeId:s.place.id,name:shortName(s.place.name),items:stored.map(entry=>({place:entry.place,stored:true})),loading:false,searched:false,message:''};
 paintSwap();
 sheetOn('[data-jm-swap-panel]',true);sheetOn('.jm-swap-mask',true);setSheetFocus('[data-jm-swap-panel]',true,'[data-jm-swap]');
}
function paintSwap(){
 const panel=root.querySelector('[data-jm-swap-panel]');
 if(!panel||!swapPanel)return;
 panel.querySelector('[data-jm-swap-title]').textContent=`换一处 · ${swapPanel.name}`;
 panel.querySelector('[data-jm-swap-sub]').textContent=swapPanel.items.length
  ?(getRun()?.status==='active'?'换过去之后，原来那处记成「没去成」，后面按现在时刻重排。':'换好后会更新行程，原地点留作备选。')
  :'可以在附近找一处，或回编辑页添加备选。';
 const list=panel.querySelector('[data-jm-swap-list]');
 if(!swapPanel.items.length){
  list.innerHTML=`<p class="jm-swap-empty">${esc(swapPanel.message||'没有备下的地方。')}</p>`;
 }else{
  list.innerHTML=swapPanel.items.map((item,pick)=>{
   const place=item.place||{},cost=item.cost||{},blocked=Boolean(cost.blocked),lines=cost.lines||[];
   return `<div class="jm-swap-row${blocked?' is-warn':''}"><div><strong>${esc(shortName(place.name))}</strong><small>${esc([place.district||place.city,place.walkMinutes?'步行约 '+place.walkMinutes+' 分钟':''].filter(Boolean).join(' · '))}</small>${lines.length?`<ul>${lines.map(line=>`<li>${esc(line)}</li>`).join('')}</ul>`:''}</div><button type="button" data-jm-swap-pick="${pick}">${blocked?'仍然换过去':'换成这里'}</button></div>`;
  }).join('');
 }
 panel.querySelector('[data-jm-swap-search]').hidden=swapPanel.items.length>0||swapPanel.loading;
 panel.querySelector('[data-jm-swap-search]').textContent=swapPanel.loading?'正在找…':swapPanel.searched?'再找一次':'附近找一处';
}
async function findSwapPlaces(){
 const panel=swapPanel;
 if(!panel||panel.loading)return;
 panel.loading=true;paintSwap();
 try{
  const data=await api('/api/plans/'+plan.id+'/backups?index='+panel.index);
  if(swapPanel!==panel)return;
  panel.items=(data.items||[]).map(item=>({place:item,cost:item.cost||{}}));
  panel.searched=true;
  panel.message=panel.items.length?'':'附近三公里内没有别的'+(data.family||'同类')+'。';
 }catch(error){if(swapPanel===panel)panel.message=error.message;}
 finally{if(swapPanel===panel){panel.loading=false;paintSwap();}}
}
async function pickSwap(pick){
 const item=swapPanel?.items?.[pick],s=stops[curIdx];
 if(!item||!s)return;
 const place=item.place||{},index=swapPanel.index;
 closeSwap();
 await swapTo(index,place);
}
 function activeStopDate(){
  const run=getRun();
  if(run?.status!=='active')return null;
  const stop=plan.stops[run.cursor];
  if(!stop)return null;
  return ws.days.find(day=>day.date===stop.date)?.date||
   ws.days.find(day=>day.items?.some(place=>place.id===stop.place.id))?.date||
   ws.days.find(day=>day.date===plan.request.date)?.date||null;
 }
 function openDays(){
  const box=root.querySelector('[data-jm-daylist]'),t=today();
  root.querySelector('[data-jm-sheet-sub]').textContent=`${ws.days[0].date.slice(5)} – ${ws.days.at(-1).date.slice(5)} · 共 ${ws.days.length} 天`;
  const run=getRun(),cursor=run?.status==='active'&&plan.stops[run.cursor];
  const activeDate=activeStopDate();
  box.innerHTML=ws.days.map((d,i)=>{
   const list=daySchedule({...plan,workspace:ws},d.date);
   const done=list.filter(s=>(run?.events||[]).some(e=>e.type==='complete'&&e.place?.id===s.place.id)).length;
   let cc=`${list.length} 站 未开始`;
   if(run?.status==='ended')cc=`${done}/${list.length} 已结束`;
   else if(d.date>t)cc=`${list.length} 站 待出发`;
   else if(d.date===activeDate||(run?.status==='active'&&!cursor&&d.date===t))cc=`${done}/${list.length} 进行中`;
   else if(done&&done===list.length)cc=`${done}/${list.length} 已完成`;
   else if(d.date<t)cc=`${done}/${list.length} 已过`;
   return `<button type="button" data-jm-day="${d.date}" ${d.date===date?'class="on"':''}><span class="no">第 ${i+1} 天</span>
     <span class="dd">${Number(d.date.slice(5,7))}月${Number(d.date.slice(8,10))}日</span><span class="cc">${cc}</span></button>`;
  }).join('');
  sheet(true);
 }
 // 同一触点会原位换成「逛完」或下一站的「已到达」。请求再快也不接收紧跟的第二下。
 let guardUntil=0;
 async function act(type,s,extra={},confirmedEnd=false){
  if(busy||Date.now()<guardUntil)return;
  if(type!=='end'&&!(type==='finish'&&confirmedEnd)&&(!canAct(s)||s!==stops[curIdx]))return;
  if((type==='complete'||type==='finish')&&!getRun()?.arrived)return;
  busy=true;
  root.querySelectorAll('.jm-ops button').forEach(b=>b.disabled=true);
  try{
   await onAct(type,extra);
   guardUntil=Date.now()+420;
   pin=null;pinBefore=null;focus=null;
   const next=plan.stops[getRun()?.cursor];
   if(type==='finish'||type==='end'||type==='complete'&&next?.date>date)focus=stops.length;
   toast(type==='finish'||type==='end'?'行程已结束'
     :type==='arrive'?'已记下'+journeyLabels(s?.place).start+'时间'
     :type==='complete'?(next?.date>date?'今天的行程已完成':next?'已离开 · 下一站 '+shortName(next.place.name):'站点都走完了')
     :type==='skip'?'已跳过这一站':'已更新');
   paint(0);
  }catch(e){toast(e.message||'保存失败，请重试');paint(0);}
  finally{busy=false;}
 }
 async function requestEnd(){
  if(busy||Date.now()<guardUntil)return;
  const previous=plan.id,run=getRun();
  const choice=await confirmJourneyEnd(plan,run);
  if(!choice||!root||previous!==plan.id||run!==getRun())return;
  return act(choice,null,{},true);
 }
 function bind(){
 bindFilmPanel(root);
 root.onchange=e=>{
  const pick=e.target.closest?.('[data-jm-swap-pick]');
  if(!pick)return;
  cancelDialMotion(true);
  const index=Number(pick.dataset.jmSwapPick),slot=Number(pick.value);
  pick.value='0';
  if(!slot)return;
  const shelf=plan?.backups?.[plan.stops?.[index]?.place?.id]||[];
  const place=shelf[slot-1]?.place;
  if(place)swapTo(index,place);
 };

  root.onclick=e=>{
   const b=e.target.closest('button');
   if(b)cancelDialMotion(true);
   // 弹层的遮罩是 div，不是按钮，得在「不是按钮就返回」之前接住它。
   if(e.target.hasAttribute?.('data-jm-swap-mask'))return closeSwap();
   if(e.target.hasAttribute?.('data-jm-adj-mask'))return closeAdjust();
   if(e.target.hasAttribute?.('data-jm-leg-mask'))return closeLeg();
   if(!b||busy)return;
   if(b.hasAttribute('data-jm-diary')&&onDiary&&!busy){
    const id=plan.id,day=date;
    close('diary');
    return onDiary(id,day);
   }
   if(b.dataset.jmAdjust)return openAdjust(b.dataset.jmAdjust);
   if(b.dataset.jmLeg)return legOpen(Number(b.dataset.jmLeg));
   if(b.dataset.jmLegMode)return legPick(b.dataset.jmLegMode);
   if(b.hasAttribute('data-jm-leg-retry')&&leg){
    root.querySelector('[data-jm-leg-mode="'+leg.transport+'"]')?.focus?.({preventScroll:true});
    return legFetch();
   }
   if(b.hasAttribute('data-jm-leg-close'))return closeLeg();
   if(b.dataset.jmAdjMin)return submitAdjust(Number(b.dataset.jmAdjMin));
   if(b.dataset.jmAdjGo){
    const n=Math.round(Number(root.querySelector('[data-jm-adj-input]')?.value));
    if(!Number.isFinite(n)||n<1||n>240)return toast('请填 1～240 分钟','warn');
    return submitAdjust(Number(b.dataset.jmAdjGo)*n);
   }
   if(b.hasAttribute('data-jm-adj-close'))return closeAdjust();
   if(b.hasAttribute('data-jm-current')){
    const cur=plan.stops[getRun()?.cursor||0];
    if(!cur)return;
    if(cur.date&&cur.date!==date){
     if(swapPanel)closeSwap();
     closeAdjust();closeLeg();date=cur.date;focus=null;pin=null;pinBefore=null;paint(0);
    }
    const target=stops.findIndex(s=>s.gi===(getRun()?.cursor||0));
    if(target>=0)animatedJump(target,target>curIdx?1:-1);
    return;
   }
   if(b.hasAttribute('data-jm-days-btn'))return openDays();
   if(b.dataset.jmDay){const d=b.dataset.jmDay;sheet(false);closeAdjust();closeLeg();if(d===date)return;if(swapPanel)closeSwap();date=d;focus=null;pin=null;pinBefore=null;paint(0);toast('已切到 '+d.slice(5));return;}
   /* 两个出口不是一回事：
      「‹ 旅途」是退出去（哪进来的回哪去）；
      「回到编辑视图」是一个承诺 —— 按它就一定去编排台，哪怕从首页直接进来的。 */
   if(b.hasAttribute('data-jm-exit'))return close('edit');
   if(b.hasAttribute('data-jm-back'))return close('back');
   if(b.hasAttribute('data-jm-mask'))return sheet(false);
   if(b.hasAttribute('data-jm-arrive'))return act('arrive',stops[curIdx]);
   if(b.hasAttribute('data-jm-done'))return act('complete',stops[curIdx]);
   if(b.hasAttribute('data-jm-finish'))return act('finish',stops[curIdx]);
   if(b.hasAttribute('data-jm-end'))return requestEnd();
   if(b.hasAttribute('data-jm-skip')){if(window.confirm(`「${stops[curIdx]?.place.name.replace(/^示例·/,'')||''}」不去了？会移除这一站，花费和照片仍留在回顾中。`))act('skip',stops[curIdx]);return;}
   if(b.hasAttribute('data-jm-swap'))return openSwap();
   if(b.hasAttribute('data-jm-swap-close'))return closeSwap();
   if(b.hasAttribute('data-jm-swap-search'))return findSwapPlaces();
   if(b.dataset.jmSwapPick!==undefined)return pickSwap(Number(b.dataset.jmSwapPick));
   if(b.hasAttribute('data-jm-memo'))return onRecord(stops[curIdx].place.id,'memo');
   // 现场随手记：文字与花费跟拍照并列，都走同一个地点详情弹窗（modal 在 top layer，会浮在 B 面之上）。
   if(b.hasAttribute('data-jm-cost'))return onRecord(stops[curIdx].place.id,'cost');
   // 复位：盘交还给真实时间，卡片也回到"此刻该在的那一站"。
   if(b.hasAttribute('data-jm-clk-reset')){
    const from=currentDialTime(),target=liveDialTime(),live=nowIdx();
    jumpTo(live,0,live);
    animateDial(target,()=>{pin=null;pinBefore=null;focus=null;paint(0);},280,{from,holdFocus:true});return;
   }
   if(b.hasAttribute('data-jm-clk-l')){animatedJump(curIdx-1,-1);return;}
   if(b.hasAttribute('data-jm-clk-r')){animatedJump(curIdx+1,1);return;}
  };
  // 时间盘拨动：短按选最近站点；超出阈值后按时间拖动，松手停在指针所指时刻。
  // 擦洗态：其余区块冻结退后、卡片临时强调（.jm-scrub），松手完全恢复。
  const dial=root.querySelector('[data-jm-dial]');
  const scrubEnd=restore=>{dialDrag=false;root.classList.remove('jm-scrub');
   if(restore&&scrubFrom!=null){focus=scrubFocusBefore;paint(0);}scrubFrom=null;scrubFocusBefore=null;};
  if(dial){
   // 拖动时关掉过渡，保证跟手；短按等待松手后才选择最近站点。
   dial.addEventListener('pointerdown',e=>{
    if(!stops.length||dialDrag)return;
    cancelDialMotion(true);
    const a=dialAngle(e),t=Number.isFinite(e.timeStamp)?e.timeStamp:Date.now();
    if(a==null)return;
    const initial=currentDialTime();
    dialPress={x:e.clientX,y:e.clientY,pointerId:e.pointerId,node:closestDialStop(e),moved:false,lastTime:t,lastMinute:initial,startMinute:initial,startAngle:a,velocity:0};
    dialDrag=true;scrubFrom=curIdx;scrubFocusBefore=focus;pinBefore=pin;scrubDir=0;
    try{dial.setPointerCapture(e.pointerId);}catch{}
    e.preventDefault();
   });
   dial.addEventListener('pointermove',e=>{
    if(!dialDrag||e.pointerId!==dialPress?.pointerId)return;
    if(!dialPress.moved&&Math.hypot(e.clientX-dialPress.x,e.clientY-dialPress.y)<6)return;
    dialPress.moved=true;
    const a=dialAngle(e),t=Number.isFinite(e.timeStamp)?e.timeStamp:Date.now();
    if(a==null)return;
    const [lo,hi]=clockRange(),minute=Math.max(lo,Math.min(hi,dialPress.startMinute+angleMinutes(dialPress.startAngle-a)));
    const dt=Math.max(1,t-dialPress.lastTime),v=(minute-dialPress.lastMinute)/dt;
    dialPress.velocity=.65*dialPress.velocity+.35*Math.max(-.3,Math.min(.3,v));dialPress.lastMinute=minute;dialPress.lastTime=t;
    if(!root.classList.contains('jm-scrub'))root.classList.add('jm-scrub');
    dialTrack(minute);
   });
   dial.addEventListener('pointerup',e=>{
    if(!dialDrag||e.pointerId!==dialPress?.pointerId)return;
    const pressed=dialPress;dialPress=null;dialDrag=false;scrubFrom=null;scrubFocusBefore=null;
    root.classList.remove('jm-scrub');
    const moved=pressed.moved||Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)>=6;
    if(!moved&&pressed.node!=null){animatedJump(pressed.node);return;}
    // A tap on empty wheel space is not a seek. Only a deliberate drag
    // changes time; this also avoids accidental jumps near small nodes.
    if(!moved)return;
    const a=dialAngle(e);
    if(a==null){pin=pinBefore;paint(0);return;}
    const [lo,hi]=clockRange();
    pin=Math.round(Math.max(lo,Math.min(hi,pressed.startMinute+angleMinutes(moved?pressed.startAngle-a:a))));
    const k=stopAtTime(pin),dir=k>curIdx?1:k<curIdx?-1:0;
    scrubDir=0;focus=k;paint(dir);
    const t=Number.isFinite(e.timeStamp)?e.timeStamp:Date.now();
    if(moved&&!reduceMotion()&&t-pressed.lastTime<80&&Math.abs(pressed.velocity)>.015){
     const [lo,hi]=clockRange(),target=Math.max(lo,Math.min(hi,pin+pressed.velocity*150));
     animateDial(target,null,260);
    }
   });
   const cancelDial=e=>{
    if(root?.querySelector('[data-jm-dial]')!==dial||!dialDrag||e.pointerId!==dialPress?.pointerId)return;
    pin=pinBefore;dialPress=null;scrubDir=0;scrubEnd(true);
   };
   dial.addEventListener('pointercancel',cancelDial);
   dial.addEventListener('lostpointercapture',cancelDial);
   dial.addEventListener('keydown',e=>{
    if((e.key==='PageUp'||e.key==='PageDown')&&stops.length){
     cancelDialMotion(true);e.preventDefault();
     animatedJump(curIdx+(e.key==='PageUp'?-1:1),e.key==='PageUp'?-1:1);return;
    }
    if(!['ArrowLeft','ArrowDown','ArrowRight','ArrowUp','Home','End'].includes(e.key)||!stops.length)return;
    cancelDialMotion(true);
    const [t0,t1]=clockRange(),base=Math.max(t0,Math.min(t1,pin??cmin()));
    const delta=(e.key==='ArrowLeft'||e.key==='ArrowDown')?-1:1;
    pin=e.key==='Home'?t0:e.key==='End'?t1:Math.max(t0,Math.min(t1,base+delta*(e.shiftKey?15:1)));
    focus=stopAtTime(pin);e.preventDefault();paint(0);
   });
  }
  function back(){
   if(busy)return;
   if(swapPanel)closeSwap();
   else if(leg)closeLeg();
   else if(adjust!==null)closeAdjust();
   else if(root.querySelector('.jm-sheet').classList.contains('on'))sheet(false);
   else close('back');
  }
  root.addEventListener('app:journey-back',back);
  root.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault?.();back();}else if(e.key==='Tab')keepTabInside(e);};
  // 卡片横向拖拽翻页：过阈值翻过去，不够弹回
  let dOn=false,dx=0,dx0=0,dy0=0,card=null,cardPointer=null;
  discardCardGesture=()=>{if(card){card.style.transition='';card.style.transform='';}dOn=false;card=null;cardPointer=null;cardDragActive=false;};
  root.addEventListener('pointerdown',e=>{
   if(dOn||busy)return;let target=e.target.closest('[data-jm-card]');if(!target)return;
   if(dialFrame!=null){
    // A discrete jump can repaint the card while settling. Continue with
    // the current card, not the detached node where the press began.
    cancelDialMotion(true);target=root.querySelector('[data-jm-card]');if(!target)return;
   }
   card=target;cardPointer=e.pointerId;dOn=true;cardDragActive=true;dx=0;dx0=e.clientX;dy0=e.clientY;card.style.transition='none';
  });
  root.addEventListener('pointermove',e=>{if(!dOn||!card||e.pointerId!==cardPointer)return;const ddx=e.clientX-dx0,ddy=e.clientY-dy0;
   if(Math.abs(ddx)<7&&Math.abs(ddy)<7)return;
   if(!dx&&Math.abs(ddy)>Math.abs(ddx)){dOn=false;cardDragActive=false;card.style.transition='';card.style.transform='';card=null;cardPointer=null;refreshAfterCard();return;}
   dx=ddx;const k=Math.abs(ddx)>130?(130+(Math.abs(ddx)-130)*.32)*Math.sign(ddx):ddx;
   card.style.transform=`translateX(${k*.58}px) rotateY(${-k*.085}deg) scale(${1-Math.min(Math.abs(k)/1500,.045)})`;});
  const end=e=>{if(!dOn||!card||e.pointerId!==cardPointer)return;dOn=false;card.style.transition='';card.style.transform='';
   const dir=dx<0?1:-1,t=Math.max(0,Math.min(stops.length,curIdx+dir));
   card=null;cardPointer=null;cardDragActive=false;
   if(Math.abs(dx)>52&&t!==curIdx)animatedJump(t,dir);
   else refreshAfterCard();};
  root.addEventListener('pointerup',end);
  const cancelCard=e=>{if(!dOn||!card||e.pointerId!==cardPointer)return;dOn=false;card.style.transition='';card.style.transform='';card=null;cardPointer=null;cardDragActive=false;refreshAfterCard();};
  root.addEventListener('pointercancel',cancelCard);
  root.addEventListener('lostpointercapture',e=>{if(e.target===card)cancelCard(e);});
 }
 /* 到了取景地跟前那一声：只认「已经在行程里、而且带 film」的站。
    没被排进这一天的取景地，地图上开着图层也不会响 —— 彩蛋不能变成路边的广告。
     50 米：高德坐标本身有十几米误差，再放宽会在地铁站里误报。
     同一个点只响一次：进出范围来回走，不该一路被念。 */
 let geoWatch=null,lastFilmToast='';
 function stopArrivalWatch(){if(geoWatch!==null&&navigator.geolocation)try{navigator.geolocation.clearWatch(geoWatch);}catch{}geoWatch=null;}
 function startArrivalWatch(){
  if(geoWatch!==null||!navigator.geolocation)return;
  try{geoWatch=navigator.geolocation.watchPosition(onFix,()=>{}, {enableHighAccuracy:true,maximumAge:15000,timeout:25000});}catch{geoWatch=null;}
 }
 function syncArrivalWatch(){
  if(root&&date===today()&&getRun()?.status==='active'&&stops.some(s=>s.place?.film&&Array.isArray(s.place.location)))startArrivalWatch();
  else stopArrivalWatch();
 }
 function onFix(pos){
  if(!root||getRun()?.status!=='active')return;
  const lat=Number(pos?.coords?.latitude),lng=Number(pos?.coords?.longitude);
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return;
  /* 手机报的是 WGS84，库里每个点位都是高德坐标（GCJ-02），国内差四五百米。
     不转这一步，走到取景地正上方也只有「还差 480 米」，这个提示永远不响。 */
  const here=wgsToGcj([lng,lat])||[lng,lat];
  let best=null,bestKm=Infinity;
  for(const s of stops){
   const place=s.place;
   if(!place?.film||!Array.isArray(place.location))continue;
   const km=distanceKm(here,place.location);
   if(km<bestKm){bestKm=km;best=place;}
  }
  if(!best||bestKm*1000>50)return;
  if(lastFilmToast===best.film.id)return;
  lastFilmToast=best.film.id;
  showFilmToast(best);
 }
 function showFilmToast(place){
  const film=place.film;
  let el=document.querySelector('.film-toast');
  if(!el){el=document.createElement('button');el.type='button';el.className='film-toast';el.setAttribute('role','status');document.body.appendChild(el);
   el.addEventListener('click',()=>{
    el.classList.remove('is-on');
    /* 点它就去机位那一段：旅途页的卡面里就挂着这一格，滚过去再闪一下。 */
    focusFilmShot(root);
   });}
  el.innerHTML=`<span aria-hidden="true">${uiIcon('film')}</span>前方即将到达《${esc(film.title)}》取景地`;
  el.classList.add('is-on');
  clearTimeout(showFilmToast.timer);
  showFilmToast.timer=setTimeout(()=>{el.classList.remove('is-on');el.blur?.();},1500);
 }
 // An unfinished gesture must not survive closing or reopening the view.
 // Clear the state before releasing capture: the resulting lostpointercapture
 // event must not restore an old selection into a newly opened itinerary.
 function discardDialGesture(){
  cancelDialMotion();
  const captured=dialPress;
  dialDrag=false;dialPress=null;scrubFrom=null;scrubFocusBefore=null;scrubDir=0;
  root?.classList.remove('jm-scrub');
  if(captured)try{root?.querySelector('[data-jm-dial]')?.releasePointerCapture(captured.pointerId);}catch{}
 }
 // target：'edit' = 去编排台；'back' = 从哪儿来回哪儿去
 function close(target='back'){
  if(busy)return;
  swapPanel=null;
  closeLeg();
  discardDialGesture();
  discardCardGesture();
  clearInterval(tick);tick=null;
  stopArrivalWatch();lastFilmToast='';
  const toastEl=document.querySelector('.film-toast');if(toastEl)toastEl.remove();
  activeSheet=null;sheetReturn=null;
  if(root){root.remove();root=null;}
  if(target!=='diary')onExit(target,date);
 }
 const shell=()=>`<div class="jm-inner">
  <header class="jm-top">
   <button type="button" class="jm-back" data-jm-back aria-label="退出旅途"><i>${uiIcon('back')}</i>旅途</button>
   <button type="button" class="jm-date" data-jm-days-btn aria-haspopup="dialog" aria-expanded="false" aria-label="切换到哪一天"><span class="d" data-jm-d1></span><span class="n" data-jm-d2></span><i class="caret"></i></button>
   <div class="jm-railwrap"><div class="jm-rail"><i></i></div><b data-jm-prog>0/0</b></div>
  </header>
  <div class="jm-main"></div>
  <div class="jm-clock">
   <svg data-jm-dial viewBox="0 0 364 220" preserveAspectRatio="xMidYMid meet" tabindex="0" role="slider" aria-label="浏览行程时间，可拖动或用方向键调整分钟，Page Up 和 Page Down 切换站点">
     <circle cx="342" cy="110" r="118" fill="#f9fbf8" stroke="#d9e3dd" stroke-width="1"/>
     <circle cx="342" cy="110" r="114" fill="none" stroke="#e8eee9" stroke-width="1"/>
     <path class="jm-arc-bg" fill="none" stroke="#cbd9d1" stroke-width="1.2" stroke-linecap="round"/>
     <path class="jm-arc-done" fill="none" stroke="#729685" stroke-width="1.8" stroke-linecap="round"/>
     <g data-jm-static></g>
     <g data-jm-ptr pointer-events="none"><circle r="4" fill="#fbfcf9" stroke="#315d4e" stroke-width="1.3"/><circle r="1.5" fill="#315d4e"/></g>
   </svg>
   <button type="button" class="side l" data-jm-clk-l aria-label="上一站"></button>
   <button type="button" class="side r" data-jm-clk-r aria-label="下一站"></button>
   <span class="nowtime"><span data-jm-clk-time></span><i data-jm-clk-gap hidden></i></span>
   <button type="button" class="jm-reset" data-jm-clk-reset hidden aria-label="回到现在的时刻">回到现在</button>
  </div>
  <div class="jm-mask" data-jm-mask></div>
  <div class="jm-sheet" role="dialog" aria-modal="true" aria-label="选择旅途日期" tabindex="-1" inert><div class="jm-grab"></div><h4>切换到哪一天</h4><div class="sub" data-jm-sheet-sub></div><div class="jm-days" data-jm-daylist></div><div class="jm-exitrow"><button type="button" data-jm-exit>回到编辑视图<span>${uiIcon('forward')}</span></button></div></div>
  <div class="jm-swap-mask" data-jm-swap-mask></div>
  <div class="jm-swap" data-jm-swap-panel role="dialog" tabindex="-1" inert aria-modal="true" aria-label="这一站换一处">
   <div class="jm-grab"></div>
   <h4 data-jm-swap-title>换一处</h4>
   <p class="sub" data-jm-swap-sub></p>
   <div class="jm-swap-list" data-jm-swap-list></div>
   <div class="jm-swap-foot">
    <button type="button" data-jm-swap-search hidden>附近找一处</button>
    <button type="button" data-jm-swap-close>先不换</button>
   </div>
  </div>
  <div class="jm-adjust-mask" data-jm-adj-mask></div>
  <div class="jm-adjust" data-jm-adj role="dialog" tabindex="-1" inert aria-modal="true" aria-label="调整这一站的时间">
   <div class="jm-grab"></div>
   <h4 data-jm-adj-title></h4>
   <p class="sub" data-jm-adj-sub></p>
   <div class="jm-adjust-chips" data-jm-adj-chips></div>
   <div class="jm-adjust-custom">
    <input id="jm-adj-input" data-jm-adj-input type="number" inputmode="numeric" min="1" max="240" step="5" value="15" aria-label="调整分钟数">
    <span>分钟</span>
    <button type="button" data-jm-adj-go="-1" data-jm-adj-early>提前</button>
    <button type="button" data-jm-adj-go="1" data-jm-adj-late>往后</button>
   </div>
   <div class="jm-adjust-foot"><button type="button" data-jm-adj-close>先不改</button></div>
  </div>
  <div class="jm-leg-mask" data-jm-leg-mask></div>
  <div class="jm-leg" data-jm-leg-panel role="dialog" tabindex="-1" inert aria-modal="true" aria-label="去下一站怎么走">
   <div class="jm-grab"></div>
   <h4>去下一站</h4>
   <p class="sub" data-jm-leg-sub></p>
   <div class="jm-leg-canvas is-schematic">
    <div class="jm-leg-live" data-jm-leg-live hidden></div>
    ${SKETCH}
    <span class="jm-leg-tag" data-jm-leg-tag hidden></span>
   </div>
   <div class="jm-leg-modes" data-jm-leg-modes>${LEG_MODES.map(mode=>`<button type="button" data-jm-leg-mode="${mode}">${MODE[mode]}</button>`).join('')}</div>
   <div class="jm-leg-body" data-jm-leg-body></div>
   <p class="jm-leg-note">换一种走法只是看路 · 排程里的到店时间不变</p>
   <div class="jm-leg-foot">
    <button type="button" data-jm-leg-close>知道了</button>
    <a class="jm-leg-nav" data-jm-leg-nav hidden target="_blank" rel="noopener">用高德地图导航<i>${uiIcon('external')}</i></a>
   </div>
  </div>
  <p class="jm-toast" role="status"></p>
 </div>`;

 return {
  open(p,w,startDate){
   discardDialGesture();
   discardCardGesture();
   if(root){closeSwap();closeLeg();closeAdjust();sheet(false);}
   if(plan?.id!==p.id)guardUntil=0;
   plan=p;ws=w;
   date=ws.days.find(day=>day.date===startDate)?.date||activeStopDate()||
    ws.days.find(day=>day.date===today())?.date||ws.days[0].date;
   focus=null;busy=false;
   pin=null;pinBefore=null;adjust=null;
   if(!root){root=document.createElement('div');root.className='jm';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','旅途中');root.innerHTML=shell();document.body.appendChild(root);bind();root.querySelector('[data-jm-back]')?.focus?.({preventScroll:true});}
   entries={};paint(0);loadEntries();
   /* 钟要走着：每 10 秒拨一次指针（只动 SVG 里那几笔，不重建卡片），跨分钟时整页刷一次文案。
      指针带 .3s 过渡，所以看到的是"轻微滑一下"，不是生硬跳格。 */
   clearInterval(tick);let lastMin=Math.floor(cmin());
   refreshAfterCard=()=>{
    if(!root||dialDrag||dialFrame!=null)return;
    const m=Math.floor(cmin());if(m===lastMin)return;
    lastMin=m;if(pin===null){paint(0);return;}paintClock();
   };
   tick=setInterval(()=>{
    if(!root||dialDrag||dialFrame!=null||cardDragActive)return;
    const m=Math.floor(cmin());
    if(m!==lastMin){lastMin=m;if(pin===null){paint(0);return;}}
    paintClock();
   },10000);
  },
  set(p,w){
   if(!root)return;
   // A discrete jump has already selected its destination. Finish that
   // browsing state before replacing its schedule, then resolve it in the
   // new data; an inertia scrub continues to cancel at its current time.
   const wasJump=Boolean(dialFinishOnInterrupt),oldDate=date,oldPlanId=plan?.id;
   cancelDialMotion(wasJump);
   const previous=wasJump&&focus!==null?stops[curIdx]:null;
   const previousEnd=wasJump&&focus!==null&&curIdx>=stops.length;
   const occurrence=previous?stops.slice(0,curIdx).filter(s=>s.place.id===previous.place.id).length:0;
   if(swapPanel&&(oldPlanId!==p.id||p.stops[swapPanel.index]?.place.id!==swapPanel.placeId))closeSwap();
   plan=p;ws=w;if(!ws.days.some(d=>d.date===date))date=ws.days[0].date;
   if(wasJump){
    if(oldDate!==date||oldPlanId!==p.id){focus=null;pin=null;pinBefore=null;}
    else if(pin==null){focus=null;pinBefore=null;}
    else{
     build();
     if(!stops.length){focus=null;pin=null;pinBefore=null;}
     else if(previousEnd){focus=stops.length;pin=stops[stops.length-1].planEnd;pinBefore=pin;}
     else{
      const matches=previous?stops.filter(s=>s.place.id===previous.place.id):[];
      const next=matches[occurrence];
      if(next){focus=next.i;pin=Math.round(next.planStart);}
      else{const [lo,hi]=clockRange();pin=Math.round(Math.max(lo,Math.min(hi,pin)));focus=stopAtTime(pin);}
      pinBefore=pin;
     }
    }
   }
   paint(0);
  },
  close,
  isOpen:()=>Boolean(root),
  refresh:loadEntries
 };
}
