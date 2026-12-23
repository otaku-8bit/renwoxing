// 单独问一段公交时，用同一次地图返回给出可照着走的路线。不把排程、备选或多段路拼成一条。
const hhmm = minutes => [Math.floor(minutes/60)%24,minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
const minuteOfDay = time => Number(time.split(':')[0])*60 + Number(time.split(':')[1]);

function arrivalNote(text, departure, minutes) {
 if(!Number.isFinite(minutes)||minutes<=0)return '耗时待确认';
 const duration=Math.ceil(minutes);
 if(!departure)return '约 '+duration+' 分钟';
 const start=minuteOfDay(departure), arrival=start+duration;
 const estimate='约 '+duration+' 分钟，预计 '+(arrival>=1440?'次日 ':'')+hhmm(arrival)+' 到';
 // 只对明确的同日 24 小时截止时间算余量。不能将进站、安检或检票当成已完成。
 const limit=text.normalize('NFKC').match(/(?:^|[^\d])((?:[01]?\d|2[0-3]):[0-5]\d)\s*(?:之)?前(?:到|赶到|抵达)/)?.[1];
 if(!limit||minuteOfDay(limit)<=start||/跨天|次日|第二天|凌晨|下午[01]?\d:|晚上[01]?\d:/.test(text.normalize('NFKC')))return estimate;
 const spare=minuteOfDay(limit)-arrival;
 return estimate+(spare>0?'，离 '+limit+' 约有 '+spare+' 分钟余量':'，按这个估算赶不上 '+limit+' 前到，建议提早出发');
}

export function groundTransitAnswer({text='',answer='',routes=[]}) {
 if(routes.length!==1||routes[0].mode!=='transit'||
    !/公交|地铁|换乘|转车|怎么走|怎么去|怎么坐|几号线|坐哪/.test(text)||
    /推荐|对比|比较|挑一|安排|规划|预算|顺便|约会|天气|下雨|门票|预约|营业|吃饭|住宿|行程/.test(text))return answer;
 const {from,to,result,date,time}=routes[0];
 if(result.source!=='amap')return '目前只有示例路线，无法核实实际公交线路和到达时间。';
 const title=from.name+' → '+to.name+'，'+[date,time].filter(Boolean).join(' ')+' 出发，'+arrivalNote(text,time,result.minutes)+'。';
 const details=result.details||{};
 const switched=result.transport==='walking'||result.switchedFrom==='transit';
 const steps=Array.isArray(details.steps)?details.steps:[];
 const hasRide=steps.some(s=>s.kind==='transit');
 const line=switched?'高德没有返回公交方案，以上按步行估算。'+(details.summary||'')
   :hasRide?steps.map(s=>s.text).filter(Boolean).join('；') : details.summary||'公交线路和上下车站待确认';
 const stats=[];
 if(!switched){
  stats.push(Number.isFinite(details.transfers)?details.transfers===0?'无需换乘':'换乘 '+details.transfers+' 次':'换乘次数未知');
  stats.push(Number.isFinite(details.walkingMeters)?'总步行约 '+details.walkingMeters+' 米':'总步行距离未知');
  if(Number.isFinite(result.fare))stats.push('参考票价 '+result.fare+' 元');
 }
 const stamp=Date.parse(result.fetchedAt);
 const checked=Number.isFinite(stamp)?' · 查询于 '+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(stamp)+'（北京时间）':'';
 return [title,line,stats.join('，'),'高德地图估算'+checked+'。'+(switched?'':'未核实实时班次，建议留出进站和等车时间。')].filter(Boolean).join('\n');
}
