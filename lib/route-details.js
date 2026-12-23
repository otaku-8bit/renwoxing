import {selectTransit,transitInfo,walkDistance} from './route-preference.js';
const text=v=>typeof v==='string'?v.trim().slice(0,200):'';
const list=v=>Array.isArray(v)?v:[];
const meters=v=>{const n=Number(v);return v!=null&&v!==''&&Number.isFinite(n)&&n>0?n:null;};
const distance=v=>v>=1000?(v/1000).toFixed(1)+' 公里':Math.round(v)+' 米';
export function routeDetails(path,mode,preference){
 if(mode==='taxi')return null;
 const steps=[];
 if(mode==='transit'){
  for(const segment of list(path.segments)){
   if(!segment)continue;
   const walk=walkDistance(segment.walking);
   if(walk)steps.push({kind:'walking',text:'步行约 '+distance(walk)});
   // buslines within one segment are alternatives, not successive transfers.
   const line=list(segment.bus?.buslines)[0]||segment.railway;
   if(line&&typeof line==='object'){
    const name=text(line.name)||text(line.trip),from=text(line.departure_stop?.name),to=text(line.arrival_stop?.name);
    if(name||from||to)steps.push({kind:'transit',line:name,from,to,text:`${from?from+'上车':'上车站待核实'} → ${name||'线路待核实'} → ${to?to+'下车':'下车站待核实'}`});
   }
   if(meters(segment.taxi?.distance))steps.push({kind:'other',text:'本方案含打车接驳'});
  }
  const rides=steps.filter(s=>s.kind==='transit');
  return {version:1,...transitInfo(path,preference),summary:rides.length?rides.map((s,i)=>(i?'换乘 ':'')+s.text).join('；'):steps.length?steps.map(s=>s.text).join('；')+'，未提供公交线路':'高德未提供换乘明细',steps,complete:rides.length>0&&rides.every(s=>s.line&&s.from&&s.to)};
 }
 const roadSteps=list(path.steps),roads=[];
 for(const s of roadSteps){const road=text(s.road_name)||text(s.road);if(road&&roads.at(-1)!==road)roads.push(road);const instruction=text(s.instruction);if(instruction)steps.push({kind:mode,text:instruction});}
 const label={walking:'步行',bicycling:'骑行',driving:'驾车'}[mode]||'通行';
 return {version:1,summary:roads.length?`沿 ${roads.slice(0,3).join(' → ')}${roads.length>3?' 等道路':''}${label}`:steps[0]?.text||'高德未提供道路明细',steps:steps.slice(0,60),complete:Boolean(steps.length)};
}
export function fastestTransit(paths){return selectTransit(paths,'fastest');}
