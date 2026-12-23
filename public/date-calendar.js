import {uiIcon,uiName} from './navigation.js';
import {tripDate} from './trip.js';
import {calendarState,chooseDate,changeDateMode,calendarRequest} from './calendar-model.js';
const arrow=direction=>uiIcon(direction<0?'prevMonth':'nextMonth');
/* today 可以是字符串，也可以是函数 —— 传函数时每次渲染都重新取"今天"，跨零点后旧日期自动变成不可选。 */
/* 每一轮的帮助文案要一个自己的 id：这一页现在同时有两处日历（建行程的时间格、
   灵感页的「挑一天」），写死同一个 id 会让第二处的 aria-describedby 指向第一处。 */
let instances=0;
/* empty：一打开就空着。建行程的时间格用它 —— 日期必须由人点一下才算数，
   不然默认落在今天，看着像已经选过，下一步就直接跳到地点去了。
   素材库的「挑一天」不用它：那里本来就是冲着某一天来的。 */
export function createDateCalendar(host,{today,onChange,onNotice,empty=false,single=false}){
 const helpId=`calendar-help-${++instances}`;
 const compactSingle=single;
 const getToday=typeof today==='function'?today:()=>String(today||'');
 let state=empty?{mode:'range',dates:[],anchor:null}:calendarState({date:getToday()}),month=getToday().slice(0,7),message='';
 function render(focus){
  const cur=getToday();
  const first=month+'-01',padding=(new Date(first+'T00:00:00Z').getUTCDay()+6)%7,year=Number(month.slice(0,4)),m=Number(month.slice(5));
  const size=new Date(Date.UTC(year,m,0)).getUTCDate(),cells=Math.ceil((padding+size)/7)*7;
  const atFloor=month<=cur.slice(0,7);
  const firstDate=state.dates[0],lastDate=state.dates.at(-1);
  const shortDate=date=>date.slice(5).replace('-','/');
  const summary=!firstDate?'':firstDate===lastDate?`已选 ${shortDate(firstDate)} · 1 天`:state.mode==='flexible'
   ?`已选 ${state.dates.length} 天 · ${state.dates.map(shortDate).join('、')}`
   :`${shortDate(firstDate)} 至 ${shortDate(lastDate)} · ${state.dates.length} 天`;
  const rule=state.mode==='flexible'?'点选要去的日期，可不连续，最多 7 天。':state.anchor?'再点结束日可选一段，最多 7 天。':'选起止日，开启后可跳选，最多 7 天。';
  host.innerHTML=`<div class="date-calendar-mode" ${compactSingle?'hidden':''}><label><input type="checkbox" data-flexible aria-label="灵活出行" aria-describedby="${helpId}" ${state.mode==='flexible'?'checked':''}><span>灵活出行</span></label><span class="date-calendar-actions"><button type="button" data-clear ${firstDate?'':'disabled'}>清空</button></span>${compactSingle?'':`<p id="${helpId}" class="date-calendar-rule">${rule}</p>`}</div>${compactSingle?`<p id="${helpId}" class="date-calendar-help">${single?'选择想去的日期。':rule}</p>`:''}<div class="date-calendar-nav"><button type="button" data-month="-1" aria-label="${uiName('prevMonth')}" ${atFloor?'disabled':''}>${arrow(-1)}</button><h3 aria-live="polite">${year} 年 ${m} 月</h3><button type="button" data-month="1" aria-label="${uiName('nextMonth')}">${arrow(1)}</button></div><div class="date-calendar-week" aria-hidden="true">${['一','二','三','四','五','六','日'].map(d=>`<span>${d}</span>`).join('')}</div><div class="date-calendar-grid" role="group" aria-label="出行日期日历" aria-describedby="${helpId}">${Array.from({length:cells},(_,i)=>{
   const date=tripDate(first,i-padding),inMonth=date.startsWith(month),selected=state.dates.includes(date),edge=state.mode==='flexible'||date===state.dates[0]||date===state.dates.at(-1),gone=date<cur;
   return `<button type="button" data-date="${date}" aria-label="${gone?date+'，已过去':date}" aria-pressed="${selected}" ${date===cur?'aria-current="date"':''} ${gone?'disabled':''} class="${inMonth?'':'other-month'} ${selected?'is-selected':''} ${selected&&edge?'is-edge':''} ${gone?'is-past':''}"><span>${Number(date.slice(8))}</span>${date===cur?'<i aria-hidden="true"></i>':''}</button>`;
  }).join('')}</div><p class="date-calendar-summary" role="status">${summary}</p><p class="date-calendar-error" role="alert">${message}</p>`;
  if(onNotice&&onNotice(message)===true)host.querySelector('.date-calendar-error').hidden=true;
  if(focus)host.querySelector(`[data-date="${focus}"]`)?.focus({preventScroll:true});
 }
 host.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;message='';
  
  if(b.dataset.month){const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+Number(b.dataset.month));const value=d.toISOString().slice(0,7);if(value.length!==7||value<getToday().slice(0,7))return;month=value;render();host.querySelector(`[data-month="${b.dataset.month}"]`).focus();return;}
  try{if(b.hasAttribute('data-clear'))state={...state,dates:[],anchor:null};else if(b.dataset.date)state=single?{mode:'range',dates:[b.dataset.date],anchor:null}:chooseDate(state,b.dataset.date,{floor:getToday()});else return;onChange(state);}catch(e){message=e.message;}
  render(b.dataset.date);
 });
 host.addEventListener('change',e=>{if(!e.target.matches('[data-flexible]'))return;message='';try{state=changeDateMode(state,e.target.checked);onChange(state);}catch(e){message=e.message;}render();host.querySelector('[data-flexible]').focus();});
 host.addEventListener('keydown',e=>{
  const date=e.target.dataset.date;if(!date)return;const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];if(step==null)return;e.preventDefault();
  const cur=getToday();const next=tripDate(date,step)<cur?cur:tripDate(date,step);month=next.slice(0,7);render(next);
 });
 render();
 return {get:()=>calendarRequest(state),state:()=>structuredClone(state),setMulti(enabled){
  if(!enabled&&state.dates.length>1){message='请先取消多余日期，再切回单日';render();return false;}
  single=!enabled;state={...state,mode:enabled?'flexible':'range',anchor:null};message='';render();onChange(state);return true;
 },set(request){state=calendarState(request);month=(state.dates[0]||getToday()).slice(0,7);message='';render();onChange(state);},
  clear(){state={mode:'range',dates:[],anchor:null};month=getToday().slice(0,7);message='';render();onChange(state);},
  // 跨零点后重画一次：昨天的格子要变成不可选，月份下界也要跟着走。
  // dropPast：选中的日子已经过去时把它丢掉（新建行程时要丢；编辑老计划时不能丢，那日期本来就是过去的）
  refresh({dropPast=false}={}){
   const cur=getToday();
   const kept=state.dates.filter(d=>d>=cur);
   if(dropPast&&kept.length!==state.dates.length){
     const dropped=state.dates.filter(d=>d<cur).map(d=>d.slice(5).replace('-','/')).join('、');
     state={...state,dates:kept,anchor:state.anchor&&state.anchor<cur?null:state.anchor};
     message=kept.length?`已经过了零点，${dropped} 不能再选，出发日改为 ${kept[0].slice(5).replace('-','/')}`:`已经过了零点，${dropped} 不能再选，请重新选日期`;
     onChange(state);
   }else message='';
   render();
  }};
}
