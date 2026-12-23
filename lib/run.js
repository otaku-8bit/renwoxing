export const canStartPlan=plan=>!plan.request?.isDraft&&plan.status!=='infeasible'&&Array.isArray(plan.stops)&&plan.stops.length>0;

/* 这一趟「是不是真的走起来了」—— 看现场有没有留下过动作，而不是看那条记录在不在。
   这个区别就是这次改动的全部意义：现在一进「旅途」就有一条记录（人已经站在街上了），
   但那时排程还该改得动。只有按下过「逛完了 / 不去了」、打过卡、留过记录，
   事情才真的发生过 —— 再改排程，写下的东西就会自相矛盾，这时才锁。 */
export function runTouched(run){
  if(!run)return false;
  // 收尾是一句明确的话：这趟就到这里。它写下的不只是记录，"已经结束"本身就定了性
  if(run.status==='ended')return true;
  return run.cursor>0||run.arrived===true
    ||(Array.isArray(run.events)&&run.events.length>0)
    ||(Array.isArray(run.records)&&run.records.length>0);
}

/* 现场换完一处，这一站的时间也要跟着人走。
   盘上的「14:09 到」是上午排的那张表；人此刻站在街头，这一站若已经排在过去了，
   不挪的话，接下来每一站都显示已经走过 —— 换了跟没换一样。
   把这一站按此刻重新站住，后面几站顺延（delay 走的是 planner 里那条既有的偏移）。
   守时 / 锁定的站不挪：那个点是答应过人家的，宁可让它显示「已经过了」也不许偷偷改。 */
const LIVE_SLACK=2; // 两分钟以内的偏差不算迟到

export function reanchorDelay(stop,{now,today,lock='none'}={}){
  if(!stop||!today||stop.date!==today)return 0;
  if(lock==='time'||lock==='all')return 0;
  const m=/^(\d+):(\d{2})$/.exec(stop.begin||'');
  if(!m||!Number.isFinite(now))return 0;
  const begin=Number(m[1])*60+Number(m[2]);
  const gap=Math.round(now-begin);
  return gap>LIVE_SLACK?gap:0;
}

export function assertCurrentStop(plan,run,input){
  if(run.status!=='active')throw new Error('约会已结束');
  const stop=plan.stops[run.cursor];
  if(!stop)throw new Error('没有待执行的地点');
  if(input.expectedCursor!==run.cursor||input.expectedPlaceId!==stop.place.id||input.expectedVersion!==(plan.version||1)){
    throw new Error('路线已更新，请刷新后再操作');
  }
  return stop;
}

export function availableRecordPlaces(plan,run){
  const places=[];
  const seen=new Set();
  for(const event of [...run.events].reverse()){
    if(!['arrive','complete'].includes(event.type)||!event.place?.id||seen.has(event.place.id))continue;
    seen.add(event.place.id);places.push(event.place);
  }
  const current=plan.stops[run.cursor]?.place;
  if(current?.id&&!seen.has(current.id))places.push(current);
  return places;
}

export function resolveRecordPlace(plan,run,placeId){
  const places=availableRecordPlaces(plan,run);
  const selected=placeId?places.find(place=>place.id===placeId):places[0];
  if(!selected)throw new Error('请选择记录对应的地点');
  return selected;
}
