export function dayOffset(start,date){
 const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 return valid(start)&&valid(date)?Math.round((Date.parse(date)-Date.parse(start))/86400000):NaN;
}
export function tripDate(start,offset=0){return new Date(Date.parse(start+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);}
export function tripDays(req){return dayOffset(req.date,req.endDate||req.date)+1;}
export function localClock(value){const [h,m]=String(value||'').split(':').map(Number);return Number.isFinite(h)&&Number.isFinite(m)?`${String(h%24).padStart(2,'0')}:${String(m).padStart(2,'0')}`:'';}

// tripDays is the calendar span used by absolute schedule minutes; tripDates is the actual selection.
export function tripDates(req){
 if(req.dateMode==='flexible')return Array.isArray(req.selectedDates)?[...req.selectedDates]:[];
 const span=tripDays(req);return Number.isInteger(span)&&span>0&&span<=7?Array.from({length:span},(_,i)=>tripDate(req.date,i)):[];
}
export function validateTripDates(req){
 if(req.dateMode!=null&&!['range','flexible'].includes(req.dateMode))throw Error('请选择有效的日期模式');
 if(req.dateMode!=='flexible'&&(!Number.isInteger(tripDays(req))||tripDays(req)<1||tripDays(req)>7))throw Error('时间范围需为 1～7 天');
 const selected=tripDates(req);
 if(!selected.length||selected.length>7||selected.some((d,i)=>!Number.isFinite(dayOffset(d,d))||i>0&&d<=selected[i-1])||selected[0]!==req.date||selected.at(-1)!==(req.endDate||req.date))throw Error('请选择 1～7 个有效出行日，日期需按顺序且不能重复');
 return selected;
}
export function stayWithinTrip(req,checkIn,checkOut){
 const selected=tripDates(req),n=dayOffset(checkIn,checkOut);
 return Number.isInteger(n)&&n>=0&&n<7&&Array.from({length:n+1},(_,i)=>tripDate(checkIn,i)).every(d=>selected.includes(d));
}
