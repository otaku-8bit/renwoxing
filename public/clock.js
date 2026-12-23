/* 全站唯一的时间基准：北京时间的「今天」。
   不读机器时区 —— Intl 里锚死 Asia/Shanghai，用户把系统改成别的时区也一样。
   时间要"动态进行变化"：watchDay() 在跨零点时主动回调，页面开着过夜也能换天。 */
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
export const beijingToday=()=>dayFormat.format(new Date());
// 到下一个北京零点还有多少毫秒（北京无夏令时，+08:00 固定）
export function msUntilNextBeijingDay(){
  return Date.parse(beijingToday()+'T00:00:00+08:00')+86400000-Date.now();
}
/* 出发前提醒的那一分钟：第一天「当天出发」往前推两小时，跟今天一样锚死北京时间。
   已经过了就返回 null —— 调用方据此把排着的那条撤掉，别在出发后再弹一次。 */
export function tripReminderAt(date,startTime,{hours=2}={}){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||'')))return null;
  const time=/^\d{2}:\d{2}$/.test(String(startTime||''))?String(startTime):'09:00';
  const start=Date.parse(`${date}T${time}:00+08:00`);
  if(!Number.isFinite(start))return null;
  const when=start-hours*3600000;
  return when<=Date.now()?null:new Date(when);
}
/* 跨天时通知一次。定时器只管到下一个零点；系统睡眠会让定时器漂，
   所以回到页面时再补一次检查。 */
export function watchDay(onChange){
  let timer=null,last=beijingToday();
  const check=()=>{
    const now=beijingToday();
    if(now===last)return false;
    last=now;onChange(now);return true;
  };
  const arm=()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>{check();arm();},Math.max(1000,msUntilNextBeijingDay()+600));
  };
  arm();
  const wake=()=>{check();arm();};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
  window.addEventListener('focus',wake);
  return {stop(){clearTimeout(timer);},check};
}
