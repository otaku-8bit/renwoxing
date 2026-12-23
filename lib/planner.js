import {transitPreference} from './route-preference.js';
import {createWorkspace,editWorkspace} from './workspace.js';
import {dayOffset,tripDate,tripDays,localClock,tripDates,validateTripDates,stayWithinTrip} from './trip.js';
import {parseHours,hoursForDate} from './hours.js';
export {parseHours} from './hours.js';
import {MEAL_WINDOWS,mealWindow} from './day-budget.js';
import {haversine} from './places.js';
import {randomUUID} from '#runtime';
import {assertTicketLocks,lockedTicket,ticketConflict} from './ticket-guards.js';

const durations={coffee:70,exhibition:80,dinner:90,walk:50,activity:60};
const transportModes=new Set(['walking','bicycling','transit','driving','taxi']);
const categoryTerms={coffee:['咖啡','甜品'],exhibition:['展览','看展','展馆','美术馆'],dinner:['晚餐','正餐','餐厅'],walk:['散步','公园','步道']};
export function minutes(s) {
  if(!/^\d{2}:\d{2}$/.test(String(s))) return NaN;
  const [h,m]=s.split(':').map(Number);
  return h<24&&m<60?h*60+m:NaN;
}
export function clock(n) {return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;}

// 住宿的两个时刻在各自的自然日。工作台保存和排程共用同一套日期边界。
export function lodgingWindow(req,place){
  const inDay=dayOffset(req.date,place.checkIn),outDay=dayOffset(req.date,place.checkOut);
  const checkIn=inDay*1440+minutes(place.checkInTime??'18:00');
  const checkOut=outDay*1440+minutes(place.checkOutTime??'09:00');
  if(!Number.isFinite(checkIn)||!Number.isFinite(checkOut))throw Error('住宿时间无效，请检查入住和退房日期、时刻');
  if(checkOut<=checkIn)throw Error('住宿时间有误，退房需晚于入住');
  if(inDay<0||outDay>=tripDays(req))throw Error('住宿时间超出行程，请先添加相应日期或修改入住、退房日期');
  if(!stayWithinTrip(req,place.checkIn,place.checkOut))throw Error('住宿时间需覆盖连续选中的出行日期，请补选中间日期');
  return {checkIn,checkOut,inDay,outDay};
}

function manualMinutes(req,from,to){
  const value=Number(req.manualLegs?.[`${from.id}|${to.id}`]);
  return Number.isInteger(value)&&value>=1&&value<=1440?value:null;
}

async function travelBetween(req,from,to,provider,time,transport=req.transport){
  const minutes=manualMinutes(req,from,to);
  if(minutes!==null)return {minutes,distanceKm:null,source:'user',fare:null,transport};
  if(from.source==='manual'||to.source==='manual')return {minutes:0,distanceKm:null,source:'unknown',fare:null,transport};
  try{
    const preference=req.dailyTransitPreferences?.[req.date]??req.transitPreference;
    const result=transport==='transit'&&preference!=null
      ?await provider.route(from,to,transport,req.date,time,transitPreference(preference))
      :await provider.route(from,to,transport,req.date,time);
    /* 路线可以自己改交通方式：公交模式下两点只隔百米时，高德没有公交方案，
       改为查询真实步行路线。这时图标、「怎么走」明细都得跟这条实际路线一致，
       所以以路线自己报的 transport 为准，而不是硬写整趟行程的偏好。 */
    return {...result,transport:result.transport||transport};
  }catch(error){if(!req.workspaceMode)throw error;return {minutes:0,distanceKm:null,source:'unknown',fare:null,transport,error:error.message};}
}

function journeyDetails(raw){
  const detail={journeyMode:raw.journeyMode||'rail',departure:String(raw.departure||'').slice(0,180),destination:String(raw.destination||'').slice(0,180)};
  if(!raw.ticketId)return detail;
  // 只保留核过的班次字段。票价仅展示，不计作消费。
  const result={...detail,ticketId:String(raw.ticketId).slice(0,128),ticketLocked:raw.ticketLocked===true,
    ticketDate:raw.ticketDate,ticketArrivalDate:raw.ticketArrivalDate,ticketEnd:raw.ticketEnd};
  if(Number.isFinite(raw.ticketPrice)&&raw.ticketPrice>=0)result.ticketPrice=raw.ticketPrice;
  return result;
}

export function editedPlace(raw,preservedId=null){
  if(!raw||!['coffee','exhibition','dinner','walk','activity','lodging','journey'].includes(raw.category))throw new Error('请选择有效的地点类型');
  if(raw.mealPeriod!=null&&(raw.category!=='dinner'||!Object.hasOwn(MEAL_WINDOWS,raw.mealPeriod)))throw new Error('餐次仅适用于用餐地点，请选择早餐、午餐、晚餐或不限餐次');
  if(raw.source==='manual'){
    const name=String(raw.name||'').trim(),address=String(raw.address||'').trim(),hours=String(raw.hours||'').trim();
    if(!name||name.length>80||address.length>180)throw new Error('请填写 80 字以内的地点名称');
    if(hours&&!parseHours(hours))throw new Error('营业时间请写成 09:00-18:00');
    const rawCost=raw.costPerPerson;
    const costPerPerson=rawCost===''||rawCost===null||rawCost===undefined?null:Number(rawCost);
    if(costPerPerson!==null&&(!Number.isFinite(costPerPerson)||costPerPerson<0||costPerPerson>10000))throw new Error('预计人均费用需为 0～10000 元');
    return {id:preservedId&&raw.id===preservedId?preservedId:`manual-${randomUUID()}`,name,address:address||'地址待补充',category:raw.category,...(raw.mealPeriod?{mealPeriod:raw.mealPeriod}:{}),categoryConfirmed:true,duration:raw.duration,fixedStart:raw.fixedStart,dayOffset:raw.dayOffset,note:String(raw.note||'').slice(0,2000),...(raw.mustGo?{mustGo:true}:{}),...(raw.lock?{lock:String(raw.lock).slice(0,8)}:{}),...(raw.category==='journey'?journeyDetails(raw):{}),...(raw.category==='lodging'?{checkIn:raw.checkIn,checkOut:raw.checkOut,checkInTime:raw.checkInTime,checkOutTime:raw.checkOutTime}:{}),location:null,hours:hours||null,costPerPerson,source:'manual'};
  }
  if(!String(raw.id||'')||!Array.isArray(raw.location)||raw.location.length!==2||raw.location.some(x=>!Number.isFinite(Number(x))))throw new Error('请选择有效的地图地点');
  return {...raw};
}

export function validateRequest(req) {
  if(!Number.isFinite(dayOffset(req.date,req.date)))throw new Error('请选择有效的约会日期');
  const selectedDates=validateTripDates(req);
  const start=minutes(req.startTime),days=tripDays(req),end=minutes(req.endTime)+(days-1)*1440;
  if(!req.origin?.location||req.origin.location.length!==2||req.origin.location.some(x=>!Number.isFinite(Number(x)))) throw new Error('请选择具体出发地点');
  if(req.companions!=null&&(!Array.isArray(req.companions)||req.companions.length>30||req.companions.some(p=>!p||typeof p.id!=='string'||typeof p.name!=='string'||p.name.length>80||!['person','group'].includes(p.kind))))throw new Error('请选择有效的同行人档案');
  const date=new Date(`${req.date}T00:00:00+08:00`);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(req.date||'')||!Number.isFinite(date.getTime())||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)!==req.date) throw new Error('请选择有效的约会日期');
  if(!Number.isInteger(days)||days<1||selectedDates.length>7||!Number.isFinite(start)||!Number.isFinite(end)||end-start<120||(days===1&&end-start>900)) throw new Error('时间范围需为 1～7 天，单日为 2～15 小时');
  if(req.budget!=null&&(!Number.isFinite(Number(req.budget))||Number(req.budget)<0)) throw new Error('请填写两人总预算');
  if(req.maxDistanceKm!=null&&(!Number.isFinite(Number(req.maxDistanceKm))||Number(req.maxDistanceKm)<1||Number(req.maxDistanceKm)>50))throw new Error('最远出行距离需为 1～50 公里');
  if(!['walking','bicycling','transit','driving','taxi'].includes(req.transport)) throw new Error('请选择交通方式');
  return {start,end};
}

export async function schedule(req,places,provider) {
  const {start}=validateRequest(req),selectedDates=tripDates(req);
  function readableClock(n){
    if(n<1440)return clock(n);
    const date=tripDate(req.date,Math.floor(n/1440)),index=selectedDates.indexOf(date);
    return `${index===-1?date:'第 '+(index+1)+' 天'} ${localClock(clock(n))}`;
  }
  let current=req.origin, t=start, spent=0, unknownCost=false;
  // 「是否用具体出发点」：显式开关优先；从没设置过时按"出发点是不是兜底出来的区域参考点"决定 ——
  // 那个点只代表区县政府驻地，不代表用户真从那里出发，默认就不拿它算路，免得给出假精确的通勤时间。
  const startFromOrigin=req.startFromOrigin!=null?req.startFromOrigin===true:!req.origin?.approximate;
  req.startFromOrigin=startFromOrigin;
  const stops=[],issues=startFromOrigin&&req.origin.approximate?['出发与返回通勤按区县参考中心估算，并非实际起点']:[];let unknownTravel=false,hasUnknownTravel=false,overDeadlineReported=false;
  // 每一天都要守住「最晚结束」，不只整个行程的最后一天；按天去重，免得同一处报两遍。
  const deadlineReported=new Set(),multiDay=tripDays(req)>1;
  const rangeWarnings=[];
  const chosen=places.slice(0,req.workspaceMode?60:12);
  let previousDay=-1;
  // 住宿、跨午夜车次结束的当天，第一站不能早于退房或抵达。
  const releases=new Map();
  const release=(day,at,kind,name)=>{
    if(at>(releases.get(day)?.at||0))releases.set(day,{at,kind,name});
  };
  if(!chosen.length) return {plannerVersion:3,status:'infeasible',issues:['没有可用的候选地点'],stops:[],mode:provider.mode,request:req,knownCost:0,budget:req.budget==null?null:Number(req.budget)};
  for(const place of chosen) {
    if(req.maxDistanceKm!=null&&place.location&&haversine(req.origin.location,place.location)>Number(req.maxDistanceKm))rangeWarnings.push(`${place.name} 距出发点约 ${haversine(req.origin.location,place.location).toFixed(1)} 公里，超出 ${req.maxDistanceKm} 公里推荐范围；已按你的选择保留`);
    const edgeMode=req.edgeTransports?.[`${current.id}|${place.id}`];
    const transport=transportModes.has(edgeMode)?edgeMode:transportModes.has(req.legTransports?.[place.id])?req.legTransports[place.id]:req.transport;
    const offset=Number(place.dayOffset||0);
    if(!Number.isInteger(offset)||offset<0||offset>=tripDays(req)||!selectedDates.includes(tripDate(req.date,offset)))throw new Error('地点日期不在出行时间范围内');
    // 每一天从「当天出发」开始，不继承前一天的残留时刻 —— 前一天排到深夜也不该拖累第二天。
    // dayReset = 这是这一天里的第一站：它前面没有别的停靠点，「早到」的下界只该是当天零点，
    // 不该被计划出发时间卡住 ——「我提前到了」本来就意味着提前从住处出门了。
    let dayReset=false;
    if(req.workspaceMode&&offset!==previousDay){
      // 跨夜时，退房当天从退房与当天出发两者中较晚的时刻接着走。
      const startAt=offset*1440+minutes(req.dailyStartTimes?.[tripDate(req.date,offset)]||req.startTime);
      t=Math.max(startAt,releases.get(offset)?.at||0);
      unknownTravel=false;previousDay=offset;dayReset=true;
    }else if(offset&&!req.workspaceMode){t=Math.max(t,offset*1440+minutes(req.startTime));dayReset=offset!==previousDay;previousDay=offset;}
    if(!stops.length)dayReset=true;
    const departureDate=tripDate(req.date,Math.floor(t/1440));
    // 第一段（从出发点出发）在关闭「用具体出发点」时完全不查路：这一段不存在，
    // 当天直接从第一个地点开始，也不加"到达缓冲"。
    const fromOrigin=current===req.origin;
    const travel=place.category==='journey'?{minutes:0,distanceKm:null,source:'user',fare:null,transport}:fromOrigin&&!startFromOrigin?{minutes:0,distanceKm:null,source:'none',fare:null,transport}:await travelBetween({...req,date:departureDate},current,place,provider,localClock(clock(t)),transport);
    if(travel.source==='unknown'){issues.push(`${current.name} 到 ${place.name} 的通勤时间待填写`);unknownTravel=true;hasUnknownTravel=true;}
    const buffer=place.category==='journey'||travel.source==='none'?0:10;
    let arrival=t+travel.minutes+buffer;
    let begin=arrival;
    /* guard = 这一站「开始」的硬墙：开门时间、约好的时间、入住时刻、晚餐窗口。
       早到时人可以先到（arrival 提前，在门口等），但开始不能早过这道墙。 */
    let guard=-Infinity;
    const meal=mealWindow(place);
    if(meal?.earliest!=null&&!place.fixedStart){
      const mealFloor=Math.floor(begin/1440)*1440+meal.earliest;
      begin=Math.max(begin,mealFloor);guard=Math.max(guard,mealFloor);
    }
    const fixedDeparture=place.category==='journey'&&Boolean(place.fixedStart);
    let conflict='';
    if(place.fixedStart) {
      const fixed=minutes(place.fixedStart)+offset*1440;
      if(!Number.isFinite(fixed)) throw new Error('计划开始时间格式无效');
      if(begin>fixed){
        const checkout=releases.get(offset);
        const prior=dayReset?(checkout?.at===t?`${checkout.name} ${localClock(clock(t))} ${checkout.kind}`:`当天 ${localClock(clock(t))} 才出发`):`上站 ${Math.floor(t/1440)===offset?localClock(clock(t)):readableClock(t)} 结束`;
        conflict=fixedDeparture?`${prior}，比${place.journeyMode==='flight'?'起飞':place.journeyMode==='rail'?'发车':'出发'}晚 ${begin-fixed} 分钟`:`最早 ${readableClock(begin)} 到达，至少晚 ${begin-fixed} 分钟`;
        issues.push(`${place.name} 无法在指定的 ${place.fixedStart} 开始：${conflict}`);
      }
      // 固定班次不会等人。保留原定时刻和预计能赶到的时刻，冲突单独提示。
      begin=fixedDeparture?fixed:Math.max(begin,fixed);guard=Math.max(guard,fixed);
    }
    let duration=Number(place.duration)||durations[place.category]||60;
    const visitDay=Math.floor(begin/1440),visitDate=tripDate(req.date,visitDay);
    let windows=place.category==='journey'?[[0,Infinity]]:hoursForDate(place,visitDate).windows?.map(([a,b])=>[a+visitDay*1440,b+visitDay*1440])??null;
    if(place.category==='lodging'){
      const {inDay,outDay,checkIn,checkOut}=lodgingWindow(req,place);
      if(begin>=checkOut){
        conflict='无法在退房前到达，请调整住宿时间或顺序';
        issues.push(`${place.name} ${conflict}`);
      }
      if(outDay>inDay){
        release(outDay,checkOut,'退房',place.name);
        const limit=minutes(req.dailyEndTimes?.[place.checkOut]||req.endTime);
        if(checkOut>outDay*1440+limit){
          conflict=`退房超过 ${place.checkOut} ${clock(limit)} 截止时间`;
          issues.push(`${place.name} ${conflict}`);
        }
      }
      begin=Math.max(begin,checkIn);duration=Math.max(1,checkOut-begin);windows=[[0,Infinity]];guard=Math.max(guard,checkIn);
    }
    if(!place.fixedStart&&windows&&!unknownTravel){
      const candidates=windows.map(([open,close])=>({open,start:Math.max(begin,open)+duration<=close?Math.max(begin,open):Infinity}));
      const best=candidates.reduce((a,b)=>b.start<a.start?b:a,{start:Infinity});
      if(Number.isFinite(best.start)){begin=best.start;guard=Math.max(guard,best.open);}
    }
    /* 到店偏移 delay：旅途中说「我会晚到 / 早到十几分钟」，本站与之后一起挪。
       到店时刻跟着走 —— 迟到 20 分钟是"20 分钟后才到"，不是"早到了在门口等 20 分钟"。
       往前挪不能越过「上一站离开 + 路上时间」：那是物理下界，再往前就不是这张行程了。
       但一天里的第一站没有「上一站」，只有住处/出发点 —— 它的下界是当天零点 + 路上时间，
       计划出发时间不是墙：说「提前到了」就意味着比计划早出门。
       固定开始时间（fixedStart）之上的偏移仍算数：用户当场改的，比当初钉的那个点更可信。 */
    const late=fixedDeparture?0:Math.round(Number(place.delay)||0);
    if(late){
      const preBegin=begin,preArrival=arrival,floor=(dayReset?offset*1440:t)+travel.minutes;
      arrival=Math.max(floor,preArrival+late);
      /* 早到只是「人先到」：开始时刻仍被开门/约定时间挡住时，就留在原地等，不硬把行程提前。
         晚到则整站往后挪，guard 拦不住迟到的现实。 */
      begin=Math.max(floor,preBegin+late,late<0?guard:-Infinity);
      /* 被物理下界顶住的时候，把没生效的那部分从数据里去掉：不然连按几下「早到」会存下一串
         永远不起作用的负偏移，之后按「晚到」得先把它补回来，看着像按钮坏了。
         注意算的是到店时刻的位移 —— 在门口等的时候，开始时刻没动但人确实早到了。 */
      const effective=arrival-preArrival;
      if(effective!==late){if(effective)place.delay=effective;else delete place.delay;}
    }
    if(place.category!=='lodging'&&place.dayOffset!=null&&Math.floor(begin/1440)!==offset)issues.push(`${place.name} 与所选日期冲突，请调整地点顺序或日期`);
    const leave=begin+duration;
    if((!unknownTravel||place.fixedStart)&&windows&&!windows.some(([open,close])=>begin>=open&&leave<=close)) {
      issues.push(`${place.name} 与营业时间冲突：安排 ${readableClock(begin)}—${readableClock(leave)}，营业 ${place.hours}`);
    } else if(!windows) issues.push(`${place.name} 营业时间待核实`);
    if(meal?.latest!=null&&begin%1440>meal.latest){
      if(!place.mealPeriod)issues.push('晚餐开始时间晚于默认窗口');
      else if(!place.fixedStart)issues.push(`${place.name} 安排在 ${readableClock(begin)}，已过常用${meal.label}时段`);
    }
    // 跨天出行同样受「最晚结束」约束：按这一站所在的自然日算当日截止，而不是只看行程末日。
    const arrivalDay=Math.floor(leave/1440);
    const overnightRide=fixedDeparture&&arrivalDay>offset;
    if(overnightRide){
      const from=tripDate(req.date,offset),to=tripDate(req.date,arrivalDay);
      const limit=minutes(req.dailyEndTimes?.[to]||req.endTime);
      if(!stayWithinTrip(req,from,to)){
        const reason=`跨日抵达 ${to}，与所选日期冲突，请补选连续的出行日期`;
        conflict||=reason;issues.push(`${place.name} ${reason}`);
      }else if(leave>arrivalDay*1440+limit){
        const reason=`抵达超过 ${to} ${clock(limit)} 截止时间`;
        conflict||=reason;issues.push(`${place.name} ${reason}`);
      }
      for(let day=offset+1;day<=arrivalDay;day++)release(day,leave,'抵达',place.name);
    }
    const overnight=place.category==='lodging'&&place.checkIn!==place.checkOut;
    const stayDay=overnight?dayOffset(req.date,place.checkIn):Math.floor(begin/1440),dayEnd=minutes(req.dailyEndTimes?.[tripDate(req.date,stayDay)]||req.endTime),dayLabel=multiDay?`${tripDate(req.date,stayDay)} ${clock(dayEnd)}`:clock(dayEnd);
    if(((overnight||overnightRide)?begin:leave)>stayDay*1440+dayEnd&&!deadlineReported.has(stayDay)){
      deadlineReported.add(stayDay);overDeadlineReported=true;
      const text=`最早 ${readableClock(overnight||overnightRide?begin:leave)} ${overnight?'入住':overnightRide?'出发':'结束'}，超过 ${dayLabel} 截止时间`;
      conflict||=text;issues.push(`${place.name} ${text}`);
    }
    if(travel.fare===null) unknownCost=true; else spent+=travel.fare*(transport==='transit'?2:1);
    if(place.costPerPerson===null||place.costPerPerson===undefined) unknownCost=true;
    else spent+=place.costPerPerson*2;
    stops.push({place,date:tripDate(req.date,Math.floor(begin/1440)),arrival:clock(arrival),begin:clock(begin),leave:clock(leave),travel,buffer,duration,wait:unknownTravel||begin<arrival?null:begin-arrival,timeUncertain:unknownTravel&&!fixedDeparture,...(conflict?{conflict}:{})});
    current=place;t=leave;
  }
  let returnLeg=null;
  if(req.returnHome&&startFromOrigin) {
    const returnMode=req.edgeTransports?.[`${current.id}|${req.origin.id}`];
    const returnTransport=transportModes.has(returnMode)?returnMode:transportModes.has(req.legTransports?.return)?req.legTransports.return:req.transport;
    returnLeg=await travelBetween({...req,date:tripDate(req.date,Math.floor(t/1440))},current,req.origin,provider,localClock(clock(t)),returnTransport);
    if(returnLeg.source==='unknown'){issues.push(`${current.name} 返回出发地的通勤时间待填写`);unknownTravel=true;hasUnknownTravel=true;}
    returnLeg.timeUncertain=unknownTravel;
    returnLeg.arrive=clock(t+returnLeg.minutes+10);
    // 返程也要在「当天最晚结束」前回到出发地，按返程所在那一天的结束时间算。
    const backDay=Math.floor(t/1440),backEnd=backDay*1440+minutes(req.dailyEndTimes?.[tripDate(req.date,backDay)]||req.endTime);
    if(t+returnLeg.minutes+10>backEnd&&!overDeadlineReported) issues.push('返程最早也会晚于截止时间');
    if(returnLeg.fare===null) unknownCost=true; else spent+=returnLeg.fare*(returnTransport==='transit'?2:1);
  }
  if(req.budget!=null&&spent>Number(req.budget)) issues.push(`已知费用约 ${Math.ceil(spent)} 元，超过预算`);
  // 新的一天从头估时，但上一个出行日缺失的通勤仍要补齐才能确认整趟。
  const hard=issues.some(x=>x.includes('冲突')||x.includes('超过')||x.includes('晚于')||x.includes('无法'));
  // Distance is a discovery preference, not a feasibility constraint on user choices.
  issues.push(...rangeWarnings);
  const status=hard||hasUnknownTravel?'infeasible':issues.length||(unknownCost&&req.budget!=null)?'needs-verification':'estimated-feasible';
  if(unknownCost&&req.budget!=null) issues.push('部分费用未知，预算尚未核实');
  return {plannerVersion:3,status,stops,returnLeg,issues,knownCost:Math.ceil(spent),budget:req.budget==null?null:Number(req.budget),mode:provider.mode,request:req};
}

export async function createPlan(req,provider) {
  validateRequest(req);
  if(req.selectionMethod==='explicit'){
    // 允许「一个地点都不选」（空数组）：建一张空行程，绝不替用户挑地点。
    if(!Array.isArray(req.selectedPlaces)||req.selectedPlaces.length>6)throw new Error('最多选择 6 个地点');
    const seen=new Set();
    const places=req.selectedPlaces.map(raw=>{
      if(seen.has(raw.id)||raw.id===req.origin.id)throw new Error('地点重复或与出发地点相同');seen.add(raw.id);
      const place=editedPlace(raw,raw.id);
      const duration=Number(raw.duration||durations[place.category]||60);
      if(!Number.isInteger(duration)||duration<30||duration>180)throw new Error('停留时间需为 30～180 分钟');
      return {...place,duration};
    });
    return req.workspaceMode?createWorkspace(req,places,provider):schedule(req,places,provider);
  }
  const forbidden=String(req.avoid||'');
  const available=Object.keys(categoryTerms).filter(c=>!categoryTerms[c].some(term=>forbidden.includes(term)));
  const categories=(minutes(req.endTime)-minutes(req.startTime)<330?available.filter(c=>c!=='exhibition'):available);
  const all=[];
  for(const category of categories) {
    const results=req.maxDistanceKm!=null&&provider.nearby?await provider.nearby(req.origin,req.maxDistanceKm,category,10):await provider.search(null,category,req.city||'广州',5);
    const likes=String(req.preferences||''),dislikes=String(req.avoid||'');
    const score=p=>{
      const tagScore=(p.tags||[]).reduce((sum,tag)=>sum+(likes.includes(tag)?3:0)-(dislikes.includes(tag)?5:0),0);
      const nameScore=likes.includes(p.name)?3:0;
      return tagScore+nameScore-haversine(p.location,req.origin.location)/3;
    };
    const selected=results.filter(p=>(req.maxDistanceKm==null||haversine(req.origin.location,p.location)<=Number(req.maxDistanceKm))&&p.id!==req.origin.id&&!all.some(chosen=>chosen.id===p.id)&&!(p.tags||[]).some(tag=>dislikes.includes(tag))&&!dislikes.includes(p.name.replace(/^示例·/,''))).sort((a,b)=>score(b)-score(a))[0];
    if(selected) {
      // Amap's opentime_today is only evidence for today's date.
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      all.push(provider.mode==='amap'&&req.date!==today?{...selected,hours:null}:selected);
    }
  }
  if(!all.length) return {...await schedule(req,[],provider),issues:['没有找到符合条件的地点；请调整类别或避开项，也可以手动添加']};
  // Initial suggestions may not fit a short time window or budget. Keep user edits separate:
  // only the first generated draft is shortened, never a route the user has assembled.
  const routeCache=new Map();
  const cachedProvider={...provider,route:(...args)=>{
    const [from,to,transport,date,time,preference]=args;
    const key=legCacheKey(from,to,transport,date,time,preference??provider.transitPreference);
    if(!routeCache.has(key))routeCache.set(key,provider.route(...args));
    return routeCache.get(key);
  }};
  const selected=[...all];
  let result=await schedule(req,selected,cachedProvider);
  while(result.status==='infeasible'&&selected.length>1){
    const hard=result.issues.find(issue=>/冲突|超过|晚于|无法/.test(issue)&&selected.some(place=>issue.includes(place.name)));
    let remove=hard?selected.findIndex(place=>hard.includes(place.name)):-1;
    if(remove<0&&result.issues.some(issue=>issue.includes('晚餐开始时间晚于')))remove=selected.findIndex(place=>mealWindow(place)===MEAL_WINDOWS.dinner);
    if(remove<0&&result.issues.some(issue=>issue.includes('超过预算')))remove=selected.reduce((max,place,i)=>Number(place.costPerPerson||0)>Number(selected[max].costPerPerson||0)?i:max,0);
    if(remove<0)remove=selected.length-1;
    selected.splice(remove,1);
    result=await schedule(req,selected,cachedProvider);
  }
  return selected.length===all.length?result:{...result,draftTrimmed:all.length-selected.length};
}

// 旧版手写备选采用时重建了 ID。换下站的完整快照带 dayOffset，手动添加的普通备选不会带。
function legacyManualPoolId(plan, place, scheduled) {
  if (place.source !== 'manual' || place.dayOffset != null || !place.id?.startsWith('manual-')) return null;
  if (!place.address?.trim() || place.address === '地址待补充') return null;
  const [previous, ...backups] = plan.backups?.[place.id] || [];
  if (!Number.isInteger(previous?.place?.dayOffset) || previous.place.id === place.id) return null;
  const matches = item => item?.source === 'manual' && item.name === place.name && item.address === place.address
    && item.category === place.category && (item.hours ?? null) === (place.hours ?? null)
    && (item.costPerPerson ?? null) === (place.costPerPerson ?? null);
  const pool = plan.workspace.pool.filter(matches);
  const candidates = backups.filter(item => matches(item.place));
  if (pool.length !== 1 || candidates.length !== 1 || pool[0].id !== candidates[0].place.id) return null;
  const id = pool[0].id;
  if (scheduled.has(id) || !id?.startsWith('manual-') || plan.stops.filter(stop => matches(stop.place)).length !== 1) return null;
  return id;
}

/* 旧版换站可能同时留下待安排副本，还可能把第二天的站按第一天排。
   按已有日程归属恢复。站序和路段没变，重算时沿用已存通勤估算，打开旧行程无需联网。 */
export async function recoverBackupPlacement(plan){
  const ws=plan?.workspace;
  if(!ws?.days||!Array.isArray(ws.pool)||!plan.stops?.length)return plan;
  const offsets=new Map(ws.days.flatMap(day=>day.items.map(place=>[place.id,dayOffset(plan.request.date,day.date)])));
  const scheduled=new Set(plan.stops.map(stop=>stop.place.id));
  const duplicates=new Set(ws.pool.filter(place=>scheduled.has(place.id)&&offsets.has(place.id)).map(place=>place.id));
  let backups=plan.backups;
  const shifted=new Map();
  for(const {place} of plan.stops){
    const offset=offsets.get(place.id);
    if(Number.isInteger(offset)&&ws.pool.length&&plan.backups?.[place.id]?.length>1){
      const oldId=legacyManualPoolId(plan,place,scheduled);
      if(oldId){
        duplicates.add(oldId);
        if(backups===plan.backups)backups={...plan.backups};
        backups[place.id]=backups[place.id].filter(item=>item.place.id!==oldId);
      }
    }
    if(Number.isInteger(offset)&&offset!==Number(place.dayOffset||0)
        &&(place.dayOffset==null||duplicates.has(place.id))){
      shifted.set(place.id,offset);
    }
  }
  const pool=ws.pool.filter(place=>!duplicates.has(place.id));
  const repaired=backups===plan.backups?plan:{...plan,backups};
  // 旧排程会把错过的班次推迟、把次日退房算在前一天。只重算命中旧症状的记录。
  const staleTime=plan.stops.some(({place,begin,leave,conflict})=>{
    if(conflict||!begin||!leave)return false;
    if(place.category==='journey'&&place.fixedStart&&localClock(begin)!==place.fixedStart)return true;
    if(!['lodging','journey'].includes(place.category))return false;
    const overnight=Math.floor(parseInt(leave,10)/24)>Math.floor(parseInt(begin,10)/24);
    return overnight&&plan.issues?.some(issue=>issue.startsWith(place.name+' 最早 ')&&issue.includes('结束，超过'));
  });
  if(!shifted.size&&!staleTime)return pool.length===ws.pool.length?plan:{...repaired,workspace:{...ws,pool}};
  const assign=place=>shifted.has(place.id)?{...place,dayOffset:shifted.get(place.id)}:{...place};
  const workspace={...ws,pool,days:ws.days.map(day=>({...day,items:day.items.map(assign)}))};
  const travel=new Map(plan.stops.map(stop=>[stop.place.id,stop.travel]));
  travel.set(plan.request.origin.id,plan.returnLeg);
  const provider={mode:plan.mode,route:(_from,to)=>travel.get(to.id)};
  const result=await schedule({...plan.request},plan.stops.map(stop=>assign(stop.place)),provider);
  return {...repaired,...result,workspace};
}

export async function editPlan(old,edit,provider) {
  if(!old?.request||!Array.isArray(old.stops)) throw new Error('原路线无效');
  if(['workspace','workspaceInit'].includes(edit.type)||old.workspace&&['confirm','configure'].includes(edit.type))return editWorkspace(old,edit,provider);
  return assertTicketLocks(old,await editRoute(old,edit,provider),edit);
}

function legCacheKey(from,to,transport,date,time,preference){
  return JSON.stringify([from.id,to.id,transport,date,time,transport==='transit'?transitPreference(preference):null]);
}

async function editRoute(old,edit,provider){
  const items=old.stops.map(x=>({...x.place}));
  const request={...old.request,manualLegs:{...old.request.manualLegs},legTransports:{...old.request.legTransports}};
  if(edit.type==='confirm'){
    if(!items.length)throw Error('请至少安排一个地点再确认行程');
    if(old.status==='infeasible')throw Error('请先解决排程冲突再确认');
    return {...old,request:{...request,isDraft:false},version:(old.version||1)+1};
  }
  if(edit.type==='configure'){
    const updated={...request,...edit.value};validateRequest(updated);
    const source=edit.value.selectedPlaces||items;
    if(!Array.isArray(source)||source.length<1||source.length>12||new Set(source.map(p=>p.id)).size!==source.length)throw new Error('请选择不重复的有效地点');
    const places=source.map(p=>editedPlace(p,p.id));
    return {...await schedule(updated,places,provider),version:(old.version||1)+1};
  }
  const bulkReplace=edit.type==='replaceMany';
  const index=bulkReplace?-1:Number(edit.index);
  const returnEdit=index===items.length&&request.returnHome&&['setTransport','setLegMinutes'].includes(edit.type);
  if(!bulkReplace&&(!Number.isInteger(index)||index<0||index>items.length||(!['add','addLodging','note'].includes(edit.type)&&index>=items.length&&!returnEdit))) throw new Error('请选择有效的路线项目');
  const target=items[index];
  if(lockedTicket(target)&&['setDay','remove','duration','delay','setEnd','move','lock','lockLevel','setTime','mustGo','replace'].includes(edit.type))throw ticketConflict(target);
  let inserted=null;
  /* 换下来的那几处（含原地点）要落到这一站的备选里，随时能换回去。 */
  const replaced=[];
  if(edit.type==='setDay'){
    const value=Number(edit.value);if(!Number.isInteger(value)||value<0||value>=tripDays(request)||!tripDates(request).includes(tripDate(request.date,value)))throw new Error('请选择出行日期内的地点日期');
    target.dayOffset=value;
  } else if(edit.type==='note'){
    request.notes=String(edit.value||'').slice(0,2000);
  } else if(edit.type==='editLodging'){
    if(target.category!=='lodging')throw new Error('请选择住宿项目');
    items[index]={...editedPlace({...edit.value,id:target.id,source:'manual',category:'lodging'},target.id),dayOffset:dayOffset(request.date,edit.value.checkIn)};
    inserted=items[index];
  } else if(edit.type==='addLodging'){
    if(items.length>=12)throw new Error('地点和住宿合计最多 12 项');
    const place=editedPlace({...edit.value,source:'manual',category:'lodging'});
    place.dayOffset=dayOffset(request.date,place.checkIn);items.splice(index,0,place);inserted=place;
  } else if(edit.type==='autoSchedule'){
    for(const item of items)if(item.category!=='journey')delete item.fixedStart;
  } else if(edit.type==='add') {
    if(items.filter(p=>p.category!=='lodging').length>=6||items.length>=12) throw new Error('一条路线最多安排 6 个游玩地点、共 12 项');
    const place=editedPlace(edit.value);
    if(items.some(item=>item.id===place.id)||old.request.origin.id===place.id) throw new Error('这个地点已经在路线里');
    items.splice(index,0,place);inserted=place;
  } else if(edit.type==='remove') {
    delete request.legTransports[target.id];
    items.splice(index,1);
  }
  else if(edit.type==='duration') {
    const value=Number(edit.value);
    if(!Number.isInteger(value)||value<30||value>180) throw new Error('停留时间需在 30～180 分钟');
    /* 四档约束只限制编排（AI 重排、换一处）；用户在这里手动改，想怎么改都可以。 */
    target.duration=value;
  } else if(edit.type==='delay') {
    // 到店偏移：正数晚到、负数早到，单位分钟。0 等于不偏，直接把字段去掉。
    const value=Number(edit.value);
    if(!Number.isInteger(value)||value<-240||value>240) throw new Error('到店时间的调整需在 -240～240 分钟');
    if(value===0)delete target.delay;else target.delay=value;
  } else if(edit.type==='setEnd') {
    const end=minutes(String(edit.value||''));
    if(!Number.isFinite(end)) throw new Error('请填写有效的结束时间');
    const start=target.fixedStart?minutes(target.fixedStart):(old.stops[index].timeUncertain?NaN:minutes(localClock(old.stops[index].begin)));
    if(!Number.isFinite(start)) throw new Error('请先填写这一站的开始时间');
    const duration=end-start;
    if(duration<30||duration>180) throw new Error('结束时间需比开始时间晚 30～180 分钟');
    target.duration=duration;
  } else if(edit.type==='setTransport') {
    const value=String(edit.value||'');
    if(!transportModes.has(value)) throw new Error('请选择有效的通勤方式');
    const from=returnEdit?items.at(-1):(index?items[index-1]:request.origin);
    const to=returnEdit?request.origin:target;
    if(!from)throw new Error('请先添加站点');
    request.legTransports[returnEdit?'return':target.id]=value;
    delete request.manualLegs[`${from.id}|${to.id}`];
  } else if(edit.type==='setLegMinutes') {
    const value=edit.value===''||edit.value===null||edit.value===undefined?null:Number(edit.value);
    if(value!==null&&(!Number.isInteger(value)||value<1||value>240)) throw new Error('通勤时间需为 1～240 分钟');
    const from=returnEdit?items.at(-1):(index?items[index-1]:request.origin);
    const to=returnEdit?request.origin:target;
    if(!from)throw new Error('请先添加站点');
    if(value===null)delete request.manualLegs[`${from.id}|${to.id}`];
    else request.manualLegs[`${from.id}|${to.id}`]=value;
  } else if(edit.type==='move') {
    const to=Number(edit.value);
    if(!Number.isInteger(to)||to<0||to>=items.length) throw new Error('排序位置无效');
    const locked=items.slice(Math.min(index,to),Math.max(index,to)+1).find(lockedTicket);
    if(locked)throw ticketConflict(locked,'不能拖动这张车票');
    items.splice(index,1);items.splice(to,0,target);
  } else if(edit.type==='lock') {
    target.fixedStart=target.fixedStart?null:localClock(old.stops[index].begin);
  } else if(edit.type==='lockLevel') {
    /* 四档状态一起改：普通 / 必去 / 守时 / 锁定。
       「守时点位」不让人去填一个新时间，而是把**现在排出来的这个开始时刻**钉住 ——
       它本来就是这一站实际的到达时间，钉它的意思就是「开始时间不能被排得更晚」。 */
    const level=['none','must','time','all'].includes(edit.value)?edit.value:'none';
    delete target.mustGo;delete target.fixedStart;
    if(level!=='none'){
      target.mustGo=true;
      if(level!=='must'){
        const current=old.stops[index],begin=current?.timeUncertain?null:current?.begin;
        if(!current?.place?.fixedStart&&!begin)throw new Error('这一站还没排出具体时间，先把「固定开始时间」填上');
        target.fixedStart=current?.place?.fixedStart||localClock(begin);
      }
    }
    target.lock=level;
  } else if(edit.type==='setTime') {
    const value=String(edit.value||'');
    if(value&&!Number.isFinite(minutes(value)))throw new Error('请填写有效的开始时间');
    target.fixedStart=value||null;
    const previousTime=new Map(old.stops.map(stop=>[stop.place.id,stop.timeUncertain?Infinity:Number(stop.begin.split(':')[0])*60+Number(stop.begin.split(':')[1])]));
    items.sort((a,b)=>{
      const aTime=a.fixedStart?minutes(a.fixedStart)+(a.dayOffset||0)*1440:previousTime.get(a.id)??Infinity;
      const bTime=b.fixedStart?minutes(b.fixedStart)+(b.dayOffset||0)*1440:previousTime.get(b.id)??Infinity;
      return aTime-bTime;
    });
  } else if(edit.type==='mustGo') {
    // 「一定要去」只改标记，不换算时间；它让这一站变成锚点，后面不再推着它走。
    if(edit.value===false||edit.value===0)delete target.mustGo;else target.mustGo=true;
  } else if(edit.type==='replace'||edit.type==='replaceMany') {
    /* 换一处 / 一次换几处：地点换了，这一站在行程里的身份没换 ——
       停留、钉住的时刻、备注、四档状态都得跟过去，否则换完等于把功课扔了。
       一次提交多组是为了不让第二组被版本号挡掉（每次编辑 version 都会 +1）。 */
    const list=edit.type==='replace'
      ?[{index,place:edit.value,duration:edit.duration}]
      :(Array.isArray(edit.value)?edit.value:[]);
    if(!list.length)throw new Error('请选择要换的地点');
    const seenIndexes=new Set();
    for(const row of list){
      const at=Number(row?.index);
      if(!Number.isInteger(at)||at<0||at>=items.length)throw new Error('请选择有效的路线项目');
      if(seenIndexes.has(at))throw new Error('同一站不能一次换两个地点');
      seenIndexes.add(at);
      const before=items[at],stop=old.stops[at];
      if(lockedTicket(before))throw ticketConflict(before);
      if(!before||!stop)throw new Error('请选择有效的路线项目');
      // 待安排里已有的手动地点也有稳定 ID，采用后用同一个 ID 移出池子。
      const pending=old.workspace?.pool?.find(item=>item.id===row.place?.id);
      const saved=old.backups?.[before.id]?.find(item=>item.place.id===row.place?.id);
      const place=editedPlace(row.place,pending?.id||saved?.place.id||(before.source==='manual'?before.id:null));
      const assignedDay=old.workspace?.days.find(day=>day.items.some(item=>item.id===before.id));
      place.dayOffset=assignedDay?dayOffset(request.date,assignedDay.date):before.dayOffset;
      if(items.some((item,i)=>i!==at&&item.id===place.id)||old.request.origin.id===place.id) throw new Error('这个地点已经在路线里');
      place.duration=Number.isInteger(row.duration)?row.duration:(Number.isInteger(edit.duration)&&list.length===1?edit.duration:stop.duration);
      place.fixedStart=before.fixedStart;
      if(place.category==='dinner'&&before.category==='dinner'&&!place.mealPeriod&&before.mealPeriod)place.mealPeriod=before.mealPeriod;
      place.delay=before.delay;
      if(before.note)place.note=before.note;
      if(before.mustGo)place.mustGo=true;
      if(before.lock)place.lock=before.lock;
      if(request.legTransports[before.id])request.legTransports[place.id]=request.legTransports[before.id];
      if(place.id!==before.id)delete request.legTransports[before.id];
      /* 换下来的那一处留在这一站的备选里，随时能换回去：这是「一键回退」的数据基础。 */
      replaced.push({from:before.id,to:place.id,snapshot:{...before,duration:stop.duration}});
      items[at]=place;inserted=place;
    }
  } else throw new Error('不支持这项修改');
  const cache=new Map();
  let from=old.request.origin,departure=old.request.startTime;
  for(const stop of old.stops) {
    const mode=stop.travel.transport||old.request.transport;
    const preference=stop.travel.details?.transitPreference??old.request.dailyTransitPreferences?.[old.request.date]??old.request.transitPreference;
    const at=legCacheKey(from,stop.place,mode,old.request.date,departure,preference);
    if(['amap','sample'].includes(stop.travel.source))cache.set(at,stop.travel);
    from=stop.place;departure=stop.leave;
  }
  const wrapped={...provider,route:(...args)=>{
    if(tripDays(request)>1)return provider.route(...args);
    const [a,b,mode,date,time,preference]=args;
    return cache.get(legCacheKey(a,b,mode,date,time,preference??provider.transitPreference))||provider.route(...args);
  }};
  if(!bulkReplace&&inserted?.source==='manual'){
    const before=index===0?request.origin:items[index-1],after=items[index+1]||(request.returnHome?request.origin:null);
    for(const [from,to,raw] of [[before,inserted,edit.travelBefore],[inserted,after,edit.travelAfter]]){
      if(!to||(edit.type==='editLodging'&&raw===undefined))continue;
      if(raw===''||raw===null||raw===undefined){
        if(inserted.id===target?.id)delete request.manualLegs[`${from.id}|${to.id}`];
        continue;
      }
      const minutes=Number(raw);
      if(!Number.isInteger(minutes)||minutes<1||minutes>240)throw new Error('手填通勤时间需为 1～240 分钟');
      request.manualLegs[`${from.id}|${to.id}`]=minutes;
    }
  }
  const next=await schedule(request,items,wrapped);
  const workspace=old.workspace?structuredClone(old.workspace):null;
  if(workspace){
    const updated=new Map(next.stops.map(s=>[s.place.id,s.place]));
    /* 换一处会换掉 place.id：这里要按「旧 id → 新 id」跟过去，
       只按 ids 过滤的话，被换过的那一站会从当天列表里消失（人以为站点丢了）。 */
    const swapped=new Map(replaced.map(row=>[row.from,row.to]));
    const adopted=new Set(swapped.values());
    workspace.pool=workspace.pool.filter(place=>!adopted.has(place.id));
    const alive=new Set(updated.keys());
    for(const day of workspace.days)day.items=day.items
      .map(place=>{const id=swapped.get(place.id)||place.id;return updated.get(id)||place;})
      .filter(place=>alive.has(place.id));
    /* 把一天里的第一站提前，本质上就是那天早出门了：把提前量折算进「当天出发」，
       别让编辑页还写着 09:00 而第一站 08:30 —— 两处对不上，看着像谁算错了。
       只折算真的把开始时刻提前了的情况：被开门时间挡住、在门口等的，出发时间没变。 */
    if(edit.type==='delay'){
      const moved=next.stops.find(s=>s.place.id===items[index]?.id);
      const day=moved&&workspace.days.find(d=>d.date===moved.date);
      if(day&&next.stops.find(s=>s.date===moved.date)===moved){
        const depart=minutes(moved.begin)-(Number(moved.travel?.minutes)||0)-(Number(moved.buffer)||0);
        if(depart<minutes(day.startTime)){
          day.startTime=clock(Math.max(0,depart));
          // 重排时读的是 request.dailyStartTimes（schedule 会把它带在结果里），两处都得跟着走，
          // 不然下一次改任何东西又会按旧的 09:00 排回去。
          if(next.request?.dailyStartTimes)next.request.dailyStartTimes[day.date]=day.startTime;
          delete moved.place.delay;
        }
      }
    }
  }
  const backups=carryBackups(old.backups,replaced,items);
  return {...next,...(workspace?{workspace}:{}),...(backups?{backups}:{}),version:(old.version||1)+1};
}

/* 备选挂在「这一站」身上，不是挂在地点身上：地点换走了，这一站还在原来的位置。
   所以换一处时要把旧的那一处并进新站点的备选，用户才能一键换回去；
   已经不在行程里的站，它那份备选跟着清掉，免得越积越多。 */
export function carryBackups(previous,replaced,items){
 const box=previous&&typeof previous==='object'?structuredClone(previous):{};
 for(const {from,to,snapshot} of replaced||[]){
  const kept=(box[from]||[]).filter(item=>item?.place?.id!==snapshot.id&&item?.place?.id!==to);
  box[to]=[{place:snapshot,at:new Date().toISOString()},...kept].slice(0,4);
  if(from!==to)delete box[from];
 }
 const alive=new Set((items||[]).map(p=>p?.id).filter(Boolean));
 for(const key of Object.keys(box))if(!alive.has(key))delete box[key];
 return Object.keys(box).length?box:null;
}
