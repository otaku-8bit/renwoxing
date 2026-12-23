// Keep the card's numeric rain field private to the UI. Mark every value the model sees.
export function forecastEvidence(card){
 return {...card,days:(card.days||[]).map(({rain,...day})=>({
  ...day,maxPrecipitationProbability:rain==null?null:rain+'%'
 })),notice:'城市级逐日最高降水概率，未提供降水量或降雨时长。仅使用预报内日期，不外推。'};
}

function dayOfQuestion(card,question,activeDate){
 const relative=question.match(/今天|明天|后天/g);
 if(relative)return relative.length===1&&!question.includes('大后天')?card.days[['今天','明天','后天'].indexOf(relative[0])]:null;
 const explicit=question.match(/\d{4}-\d{2}-\d{2}/g);
 if(explicit)return explicit.length===1?card.days.find(d=>d.date===explicit[0]):null;
 if(/\d+[月日号/]|周[一二三四五六日天末]|星期/.test(question))return null;
 const date=activeDate||(card.tripDates?.length===1?card.tripDates[0]:null);
 return card.days.find(d=>d.date===date);
}

const sentences=text=>text.split(/(?<=[。！？；\n])/);
export function groundForecast(text,cards,question,activeDate){
 if(!cards?.length)return text;
 const card=cards.length===1?cards[0]:null;
 const day=card&&dayOfQuestion(card,question,activeDate);
 const facts=day?.rain!=null?card.city+' '+day.date+' 最高降水概率 '+day.rain+'%（Open-Meteo）。':'';
 let corrected=false;
 const clean=sentences(text).filter(sentence=>{
  const line=sentence.replace(/[\s*_]/g,'');
  const badAmount=/\d(?:mm|毫米)|(?:降[水雨]量|雨量)(?:约|预计|大约|为|是|达|[:：])*\d/i.test(line)&&!/镜头|焦距|相机/.test(line);
  const mismatch=day&&/(?:降水|下雨|降雨|雨的?概率)/.test(line)&&
   [...line.matchAll(/(\d+(?:\.\d+)?)[%％]/g)].some(m=>Number(m[1])!==day.rain);
  if(!badAmount&&!mismatch)return true;
  corrected=true;
  return false;
 }).join('').trim();
 if(!corrected)return text;
 return [facts||'本次查询没有提供降水量。',clean].filter(Boolean).join('\n');
}

// Only the current successful tool result can announce a new draft or a completed preview.
export function groundAction(text,{draft,preview,previewOnly}){
 if(!draft&&!preview&&!previewOnly)return text;
 const aboutAction=/采用(?!步行|公交|地铁|自驾|打车|骑行|驾车)|另存|新(?:的|一张)?(?:计划|行程)|保留原(?:来的?|有)?(?:安排|计划|行程)|已生成草稿|本轮已完成工具处理/;
 const writeClaim=/(?:已经?|帮你|替你)(?:把.{0,20})?(?:保存|写入|生效|修改了|更新了|改好|调整好)/;
 const previewNotice=/^(?:这|目前|本轮|本次|以上|只是|仅为|当前|本次为).{0,8}试算.{0,12}(?:未|没|不)[^\d]{0,18}$/;
 if(preview)text=text.replace(/(?:只做一次|只做|仅做|仅为|只作)?试算[（(](?:未保存|未改行程|未修改|没有改动)(?:、未改行程|，未修改行程)?[）)]/g,'试算').replace(/[（(](?:只|仅)(?:是|做了?|为)?试算[，,、 ](?:没|未|不)[^()（）\d。]{1,15}[）)]/g,'');
 const body=sentences(text).filter(line=>{
  const plain=line.replace(/[\s*_]/g,'');
  if(preview&&/^(?:我|本轮|本次|以上|目前|这次|你的|原|现有|已经|仅|只|暂|还|并|没有|未|这份)/.test(plain)&&/(?:未|没|不)(?:有)?(?:修改|改动|改写|写入|保存|更改|变更)(?:了)?(?:原有|当前|你的|原来|任何|原|现有|这份|实际|的)*(?:行程|计划|改动|草稿|安排)[。！]?$/.test(plain)&&!/[0-9]|分钟|如果|需要|假如|可以|请|偏好|备选|记忆/.test(plain)&&plain.length<36)return false;
  if(aboutAction.test(plain)||preview&&previewNotice.test(plain))return false;
  if(preview&&/^(?:现有|原有|你的|当前|原来).{0,18}(?:行程|站点).{0,15}(?:原样|保留).{0,10}(?:没|未)(?:有)?保存任何改动[。！]?$/.test(plain))return false;
  return !writeClaim.test(plain)||/偏好|备选|记忆|临时要求/.test(plain);
 }).join('').trim();
 if(draft)return ['以下是草稿，还没生效。',body,'「采用到当前行程」会更新这份行程。「另存为新计划」会保留原行程，另外新建一份。'].filter(Boolean).join('\n\n');
 const notice=preview?'这次只做了试算，行程和已有草稿都没改。':'';
 return [body,notice].filter(Boolean).join('\n\n')||'这次没有修改行程。';
}

// Use the scheduler's actual leave time. A closing time mentioned by the model is only a hypothesis.
function minute(time){
 const m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time);
 return m?Number(m[1])*60+Number(m[2]):null;
}
export function groundHours(text,schedule){
 const stops=schedule?.stops||[];
 const unknown=stops.filter(s=>schedule.issues?.includes((s.name||s.place?.name)+' 营业时间待核实'));
 if(!unknown.length)return text;
 const single=stops.length===1;
 const amended=sentences(text).map(sentence=>{
  const stop=single?unknown[0]:unknown.find(s=>sentence.includes(s.name||s.place?.name));
  if(!stop)return sentence;
  const cautious=sentence.replace(/(?:正常(?:开放|营业|开馆)|(?:开放|营业|开馆)(?:无误|没问题|没问题的|肯定没问题)|(?:肯定|确定|一定)(?:开放|开馆|营业))/g,
    (claim,i,whole)=>/(?:是否|能否|不确定|不一定|可能|通常|若|如果|确认|核实)$/.test(whole.slice(0,i))?claim:'是否开放仍需核实');
  if(stop.timeUncertain||!single)return cautious;
  const leave=minute(stop.leave),begin=minute(stop.begin);
  if(leave==null||begin==null||leave<begin)return cautious;
  return cautious.replace(/(?:风险主要在|担心|注意|但|不过)?\s*(\d{1,2}[:：]\d{2})\s*(?:清馆|闭馆|关门)(?:可能|将|会不会|会|或许|容易|有可能会?)*\s*(?:截断|打断|挤压|影响|压缩)[^，。！？；\n]*/g,
   (claim,time)=>{
    const close=minute(time.replace('：',':'));
    return close>leave?'按 '+stop.leave+' 离开算，若 '+time+' 闭馆，尚有 '+(close-leave)+' 分钟余量':claim;
   });
 }).join('');
 if(/(?:营业|开放|入馆|闭馆|开馆|开门).{0,18}(?:核实|核对|确认|查证|查不到)|(?:核实|核对|确认|查证).{0,18}(?:营业|开放|入馆|闭馆|开馆|开门)/.test(amended))return amended;
 return amended+'\n\n'+(unknown.length===1?(unknown[0].name||unknown[0].place.name)+'的':'部分地点的')+'营业时间待核实，出发前请看当天公告。';
}

// 只隐藏高德内部的地点编码，保留车次、航班号、日期和用户可读的站名。
export function publicAnswer(text){
 return String(text||'')
  .replace(/[（(【[]\s*(?:(?:高德|地点|POI)?\s*(?:ID|编号|编码)\s*[:：]?\s*)?B[A-Z0-9]{9}\s*[）)】\]]/gi,'')
  .replace(/(?:placeId|POI\s*ID|高德ID|地点ID)\s*[:：=]?\s*B[A-Z0-9]{9}\b/gi,'')
  .replace(/(?<![A-Za-z0-9])B[A-Z0-9]{9}(?![A-Za-z0-9])/g,'')
  .replace(/[ \t]+([，。、；])/g,'$1')
  .replace(/\n{3,}/g,'\n\n').trim();
}

// 单日已有点位做删减且只剩一站时，直接用排程回执回答时长与余量。
// 多方案比较、跨天、真实查询缺项或同时要求其他建议时，仍保留模型的完整解释。
export function singleStopChange({question,plan,preview,draft,forecasts=[]}){
 if(!/取消|去掉|删掉|移除|不去/.test(question)||!/试算|放得下|草稿|能不能排|时间够/.test(question))return '';
 if(/比较|对比|为什么|花多少|带什么|推荐|查一下|几号线|订票|多套|两个方案|讲讲|解释|提醒我|怎么走|车次|门票|交通|预算|地址|停车|电梯|午餐|晚餐/.test(question))return '';
 const original=plan?.stops||[];
 const days=plan?.workspace?.days;
 if(days?.length!==1||original.length!==2||plan.request?.returnHome||original.some(s=>s.place.ticketLocked||s.place.category==='lodging'))return '';
 const after=draft||preview?.after;
 if(after?.stops?.length!==1||draft?.workspace?.days?.length>1||after.returnAt||after.returnLeg)return '';
 const stop=after.stops[0],id=stop.place?.id||stop.id;
 const old=original.find(s=>s.place.id===id);
 if(!old||stop.date!==days[0].date||stop.timeUncertain)return '';
 const removed=original.find(s=>s.place.id!==id);
 if(!removed||!stop.begin||!stop.leave)return '';
 const start=minute(stop.begin),finish=minute(stop.leave);
 const deadline=draft?.workspace?.days?.[0]?.endTime||days[0].endTime||plan.request.endTime;
 const end=minute(deadline);
 const duration=finish-start;
 if([start,finish,end].includes(null)||duration<=0||end<finish||after.issues?.some(x=>!/营业时间待核实|费用.*(待核实|未知)|价格.*待核实/.test(x)))return '';
 const lines=[];
 if(/雨|天气|气温/.test(question)){
  if(forecasts.length!==1||!/雨/.test(question)||/气温|穿什么|温度/.test(question))return '';
  const card=forecasts[0],day=dayOfQuestion(card,question,stop.date);
  if(day?.rain==null||day.date!==stop.date)return '';
  const date=Date.parse(card.fetchedAt);
  const queried=Number.isFinite(date)?'，'+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date)+' 查询':'';
  lines.push(card.city+' '+day.date+' 最高降水概率 '+day.rain+'%（Open-Meteo'+queried+'）。出门前再看一次预报。');
 }
 const margin=end-finish;
 const previous=minute(old.leave)-minute(old.begin);
 const elapsed=previous>0&&duration>previous?'，比原来多 '+(duration-previous)+' 分钟':'';
 lines.push((draft?stop.date+' ':'时间放得下。')+'去掉'+removed.place.name+'后，'+stop.begin+'–'+stop.leave+' 留给'+old.place.name+'，共 '+duration+' 分钟'+elapsed+'。');
 const travel=stop.travel?.source==='unknown'?null:stop.travel?.minutes??stop.travelMinutes;
 const transport=stop.travel?.transport||stop.transport;
 const trip=transport==='walking'&&travel>0?'去程步行约 '+travel+' 分钟。':'';
 lines.push(trip+'到 '+deadline+' 还有 '+margin+' 分钟'+(margin<10?'，时间较紧。':'，未计返程。'));
 const unknown=after.issues?.some(x=>/营业时间待核实/.test(x));
 const costs=after.issues?.some(x=>/费用|价格/.test(x))||after.knownCost===0;
 if(unknown||costs)lines.push([unknown?'当天开放时间':'',costs?'实际费用':''].filter(Boolean).join('和')+'还要核实。');
 return lines.join('\n');
}
