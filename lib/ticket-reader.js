/* 票面解析只接受可辨认的交通字段。身份证号、姓名、座位和订单号不入表。 */
const pad=n=>String(n).padStart(2,'0');
const iso=(year,month,day)=>year+'-'+pad(month)+'-'+pad(day);
const asTime=v=>{const m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v);return m?pad(m[1])+':'+m[2]:'';};
const dayAfter=s=>s&&Number.isFinite(Date.parse(s))?new Date(Date.parse(s)+86400000).toISOString().slice(0,10):'';
const nameOf=part=>String(part||'').replace(/^(?:出发站?|到达站?|目的地|始发站|终到站|终点|起点|到站|到达地|乘车站|始发地)[:：\s]*/,'').trim();
const matchName='([\\u3400-\\u9fff]{2,14}(?:[Tt]\\d)?)';
const endpoint=new RegExp('^'+matchName+'$');
const segment=new RegExp(matchName+'\\s*(?:→|—+|─+|->|－|-|至|开往)\\s*'+matchName);
const stationName=s=>endpoint.test(s)&&!/(?:车次|时间|实名|退改|座|乘车人|订单|检票|候车|身份证|开车|发票|票价|元$|车票|日期|改签|旅客|便民|学生|铁路|班次|火车票|登机牌|机票|航班|出发|到达|经停|电子客票|列车|行程单|注意|服务|入口|当日|次日)/.test(s);
export function parseTicket(text,selectedDates=[]){
 const s=String(text||'').normalize('NFKC').replace(/[﹕：]/g,':').replace(/(\d)\s*:\s*(?=\d{2})/g,'$1:').replace(/[\t ]+/g,' ').slice(0,16000);
 const train=/(?<![A-Z0-9])([GDCZTKYLJS])\s?(\d{1,4})(?![A-Z0-9])/i.exec(s);
 const air=/(?<![A-Z0-9])([A-Z]{2}|[0-9][A-Z]|[A-Z][0-9])\s?(\d{3,4})(?![A-Z0-9])/i.exec(s);
 const mode=/航班|登机|航空|飞往|机场|boarding pass/i.test(s)?'flight':/汽车票|大巴|客运班车|长途客车|汽车站/.test(s)?'bus':/船票|轮渡|码头|游轮/.test(s)?'boat':train||/列车|铁路|高铁|动车|火车票|12306/.test(s)?'rail':air?'flight':'';
 const code=mode==='flight'?air:mode==='rail'?train:null;
 const name=code?(code[1]+code[2]).toUpperCase():(/(?:车次|班次|航班号|航次)\s*:?\s*([A-Z0-9]{2,10})\b/i.exec(s)?.[1]||'');
 const dates=[];
 for(const m of s.matchAll(/(?:(20\d\d)\s*[年/.\-]\s*)?(\d{1,2})\s*[月/.\-]\s*(\d{1,2})(?:\s*[日号])?(?!\d)/g)){
  const tail='-'+pad(m[2])+'-'+pad(m[3]);
  const match=selectedDates.filter(day=>day.endsWith(tail));
  const d=m[1]?iso(m[1],m[2],m[3]):match.length===1?match[0]:'';
  const near=s.slice(Math.max(0,m.index-7),m.index);
  if(d&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&!/(?:下单|购票|订单|出票|支付|打印|开票)/.test(near))dates.push(d);
 }
 const timed=[];
 for(const m of s.matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?![:\d])/g)){
  const desc=s.slice(Math.max(0,m.index-13),m.index);
  if(!/((?:停止|开始)?检票|购票|下单|支付|出票|打印|订单|登机时间|开票)[^\n]{0,9}$/.test(desc))timed.push({value:asTime(m[0]),desc});
 }
 let start=timed.find(t=>/(?:发车|出发|起飞|开车)(时间)?[\s:]*$/.test(t.desc))?.value||'';
 let end=timed.find(t=>/(?:到达|抵达|落地)(时间)?[\s:]*$/.test(t.desc))?.value||'';
 if(!start&&!end&&timed.length<=2){start=timed[0]?.value||'';end=timed[1]?.value||'';}
 if(timed.length===2){start||=timed[0].value;end||=timed[1].value;}
 const date=dates[0]||'';
 // 只有明确次日标记才换天。同一时刻或倒序留给本人选择，不能猜晚上跨日。
 const arrivalDate=dates[1]||(/(?:次日|翌日|第二天|\+\s*1(?:天|日)?(?!\d))/.test(s)?dayAfter(date):(end&&start&&end>start?date:''));
 const route=segment.exec(s);
 const from=new RegExp('(?:出发站|出发地|始发站|起点|乘车站|出发机场)\\s*:?\\s*'+matchName).exec(s);
 const to=new RegExp('(?:到达站|到达地|终到站|终点|目的地|到达机场)\\s*:?\\s*'+matchName).exec(s);
 const parts=s.split(/[\s,;:|→]+/g).map(nameOf).filter(stationName);
 const stations=parts.filter(w=>/(站|机场|码头)(T\d)?$/.test(w));
 const pair=stations.length===2?stations:parts.length===2?parts:[];
 const departure=nameOf(from?.[1]||route?.[1]||pair[0]);
 const destination=nameOf(to?.[1]||route?.[2]||pair[1]);
 const price=/(?:[¥￥]\s*|票价\s*[:：]?\s*|CNY\s*|RMB\s*)(\d{1,6}(?:\.\d{1,2})?)(?![.\d])/i.exec(s)?.[1]||'';
 return {journeyMode:mode,name,departure:stationName(departure)?departure:'',destination:stationName(destination)?destination:'',
  ticketDate:date,ticketArrivalDate:arrivalDate,fixedStart:start,ticketEnd:end,ticketPrice:price};
}
const ms=(day,time)=>Date.parse(day+'T'+time+':00Z');
export function sortTickets(items){
 return items.slice().sort((a,b)=>(ms(a.ticketDate,a.fixedStart)||Infinity)-(ms(b.ticketDate,b.fixedStart)||Infinity));
}
export function ticketWarnings(rows,{include}={}){
 const result=[],items=sortTickets(rows);
 const station=x=>String(x||'').replace(/\s+/g,'').replace(/站$/,'');
 for(let i=1;i<items.length;i++){
  const a=items[i-1],b=items[i],gap=(ms(b.ticketDate,b.fixedStart)-ms(a.ticketArrivalDate,a.ticketEnd))/60000;
  if(!Number.isFinite(gap)||(include&&!include(a,b)))continue;
  const text=(a.name||'上一程')+' → '+(b.name||'下一程');
  if(gap<0){result.push({level:'error',message:text+' 时间重叠，请核对票面。'});continue;}
  if(gap>360||!a.destination||!b.departure)continue;
  const same=station(a.destination)===station(b.departure);
  result.push({level:'change',message:text+' · '+(same?'同站换乘':'可能需要换站')+'，间隔 '+gap+' 分钟。'+(same?'请核对检票时间。':'请核对两站间交通。')});
 }
 return result;
}

