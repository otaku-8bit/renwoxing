export function parseHours(raw){
 if(!raw)return null;
 const text=String(raw).trim();
 if(/^(暂停营业|停止营业|休息|闭馆|歇业|不营业)$/.test(text))return [];
 // 高德对加油站、便利店常写「24小时营业」而不是「24小时」，带个后缀就整条解析失败，
 // 于是每一家全天营业的店都被报成「营业时间待核实」。
 if(/^(24小时|全天)(营业|开放)?$|^00:00-24:00$/.test(text))return [[0,1440]];
 // Do not interpret weekly or seasonal prose as date-specific hours.
 if(/周|星期|节假|工作日|冬|夏/.test(text))return null;
 const time=value=>{const [h,m]=value.split(':').map(Number);return h<=24&&m<60&&(h<24||m===0)?h*60+m:NaN;};
 const matches=[...text.matchAll(/(\d{1,2}:\d{2})\s*[-—–~至]\s*(\d{1,2}:\d{2})/g)];
 if(!matches.length)return null;
 const windows=[];
 for(const match of matches){let start=time(match[1]),end=time(match[2]);if(!Number.isFinite(start)||!Number.isFinite(end)||start===end)return null;if(end<start){end+=1440;windows.push([start-1440,end-1440]);}windows.push([start,end]);}
 return windows;
}
export function hoursForDate(place,date){
 if(place.source==='amap'){
  const validFetched=place.fetchedAt&&Number.isFinite(new Date(place.fetchedAt).getTime());
  const observed=place.hoursDate||(validFetched?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(place.fetchedAt)):'');
  if(observed!==date)return {text:'所选日期营业时间待确认',windows:null};
 }
 const windows=parseHours(place.hours);
 const prefix=place.source==='sample'?'示例营业时间':place.source==='manual'?'自行填写营业时间':'地图营业时间';
 return {text:windows===null?(place.hours?`${prefix}：${place.hours}（需人工核实）`:'营业时间待确认'):`${prefix}：${place.hours}`,windows};
}
