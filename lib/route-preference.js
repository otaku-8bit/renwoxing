// 只在同次高德 v5 返回的候选中比较，不另查路线。旧计划默认用策略 8。
const preferences={
  fastest:{strategy:8,label:'时间较短方案'},
  lessWalking:{strategy:3,label:'少步行优先',metric:'walkingMeters',missing:'步行距离未知'},
  fewerTransfers:{strategy:2,label:'少换乘优先',metric:'transfers',missing:'换乘次数未知'}
};
export function transitPreference(value){
  return typeof value==='string'&&Object.hasOwn(preferences,value)?value:'fastest';
}
export function transitStrategy(value){
  return preferences[transitPreference(value)].strategy;
}

const list=value=>Array.isArray(value)?value:[];
function amount(value){
  if(typeof value!=='number'&&!(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value.trim())))return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=0?n:null;
}
export const transitSeconds=path=>amount(path?.cost?.duration??path?.duration);
export const transitFee=path=>amount(path?.cost?.transit_fee);
export function walkDistance(walk){
  const measured=amount(walk?.distance);
  if(measured!==null)return measured;
  const steps=list(walk?.steps).map(step=>amount(step?.distance));
  return steps.length&&steps.every(n=>n!==null)?steps.reduce((sum,n)=>sum+n,0):null;
}
function walkingMeters(path){
  const total=amount(path.walking_distance);
  if(total!==null)return total;
  let sum=null;
  for(const segment of list(path.segments)){
    if(!segment)return null;
    const walk=segment.walking;
    if(!walk||!Object.keys(walk).length)continue;
    const n=walkDistance(walk);
    if(n===null)return null;
    sum=(sum??0)+n;
  }
  return sum;
}
const present=v=>typeof v==='string'&&Boolean(v.trim());
function transfers(path){
  let rides=0;
  for(const segment of list(path.segments)){
    // 同一段的多条 buslines 是备选。缺明细、混合打车时不把未知换乘当成直达。
    if(!segment||amount(segment.taxi?.distance)>0)return null;
    const lines=list(segment.bus?.buslines),railway=segment.railway;
    const line=lines[0]||railway;
    if(line&&[line.name,line.trip,line.id,line.departure_stop?.name,line.arrival_stop?.name].some(present))rides++;
    else if(lines.length||(railway&&Object.keys(railway).length)||!segment.walking)return null;
  }
  return rides?rides-1:null;
}
const metrics={walkingMeters,transfers};
export function transitInfo(path,preference){
  const requested=transitPreference(preference);
  const {label,metric,missing}=preferences[requested];
  const values={walkingMeters:walkingMeters(path),transfers:transfers(path)};
  let strategy=label;
  if(metric&&values[metric]===null)strategy=missing+'，按耗时选择';
  else if(requested==='lessWalking')strategy+=' · 约 '+Math.round(values.walkingMeters)+' 米';
  else if(requested==='fewerTransfers')strategy+=' · '+values.transfers+' 次';
  return {...values,strategy,transitPreference:requested};
}

export function selectTransit(paths,preference){
  const {metric}=preferences[transitPreference(preference)];
  let best,score=Infinity,seconds=Infinity;
  for(const path of list(paths)){
    const duration=transitSeconds(path);
    if(!duration)continue;
    const value=metric?(metrics[metric](path)??Infinity):duration;
    if(value<score||(value===score&&duration<seconds)){
      best=path;score=value;seconds=duration;
    }
  }
  // 保留首条无耗时方案供上游明确报错，避免误判为“无公交，自动改步行”。
  return best||list(paths)[0];
}
