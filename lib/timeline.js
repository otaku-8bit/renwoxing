// The scale is measured in CSS pixels, independent of device pixel density.
export const PIXELS_PER_MINUTE=2;
export const minuteAfterDrag=(start,deltaX)=>Math.round(start-deltaX/PIXELS_PER_MINUTE);
export const minuteX=(minute,center,width)=>width/2+(minute-center)*PIXELS_PER_MINUTE;
// Upper limb of a wide ellipse viewed at a low angle; center stays under the cursor.
export const arcY=(x,width)=>148-70*Math.sqrt(Math.max(0,1-((x-width/2)/(.78*width))**2))-.018*(x-width/2);
export const planMidnight=date=>Date.parse(`${date}T00:00:00+08:00`)/60000;
export function timeParts(minute){
  const date=new Date(minute*60000+8*3600000);
  return {date:date.toISOString().slice(0,10),time:`${String(date.getUTCHours()).padStart(2,'0')}:${String(date.getUTCMinutes()).padStart(2,'0')}`};
}

// Offscreen events remain discoverable without changing the minute-to-pixel scale.
export function offscreenStops(stops,center,width){
 const ordered=[...stops].sort((a,b)=>a.minute-b.minute);
 return {
  before:ordered.filter(stop=>minuteX(stop.minute,center,width)<16),
  after:ordered.filter(stop=>minuteX(stop.minute,center,width)>width-16),
 };
}

// Intervals include their start but exclude their end; gaps have no active place.
export function activeStopAt(stops,minute){
 return stops.filter(s=>Number.isFinite(s.start)&&Number.isFinite(s.end)&&minute>=s.start&&minute<s.end).sort((a,b)=>b.start-a.start)[0]||null;
}

export function timelinePhase(ranges,minute){
 if(activeStopAt(ranges,minute))return 'visit';
 if(!ranges.length||minute<Math.min(...ranges.map(s=>s.start)))return 'before';
 if(minute>=Math.max(...ranges.map(s=>s.end)))return 'after';
 return 'gap';
}
