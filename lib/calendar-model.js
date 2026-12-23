import {dayOffset,tripDate,tripDates} from './trip.js';
export function calendarState(request){return {mode:request.dateMode==='flexible'?'flexible':'range',dates:tripDates(request),anchor:null};}
/* floor = 北京时间的「今天」。传了就不许选更早的日子（只能安排今天及以后）；
   不传则不加限制 —— 老计划里已经过去的日期还要能读出来、能原样保存。 */
export function chooseDate(state,date,{floor}={}){
 if(!Number.isFinite(dayOffset(date,date)))throw Error('请选择有效日期');
 if(floor&&date<floor)throw Error('已经过去的日子不能选，请从今天起安排');
 if(state.mode==='flexible'){
  const dates=state.dates.includes(date)?state.dates.filter(d=>d!==date):[...state.dates,date].sort();
  if(dates.length>7)throw Error('最多选择 7 个出行日，请先取消一个日期');
  return {...state,dates,anchor:null};
 }
 if(!state.anchor)return {...state,dates:[date],anchor:date};
 const [start,end]=[state.anchor,date].sort(),span=dayOffset(start,end)+1;
 if(span>7)throw Error('连续出行最多 7 天；不连续的日期可开启灵活出行');
 return {...state,dates:Array.from({length:span},(_,i)=>tripDate(start,i)),anchor:null};
}
export function changeDateMode(state,flexible){
 if(flexible)return {...state,mode:'flexible',anchor:null};
 const span=state.dates.length?dayOffset(state.dates[0],state.dates.at(-1))+1:0;
 if(span>7)throw Error('起止日期相隔超过 7 天，请先调整所选日期再关闭灵活出行');
 return {mode:'range',dates:Array.from({length:span},(_,i)=>tripDate(state.dates[0],i)),anchor:null};
}
export function calendarRequest(state){
 if(!state.dates.length)throw Error('请至少选择一个出行日');
 return {date:state.dates[0],endDate:state.dates.at(-1),dateMode:state.mode,selectedDates:state.mode==='flexible'?[...state.dates]:[]};
}
