const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function weatherKind(code){
 if(code===0)return ['晴','sun'];if(code===1||code===2)return ['晴间多云','cloud-sun'];if(code===3)return ['阴','cloud'];if(code===45||code===48)return ['雾','fog'];
 if([51,53,55,56,57].includes(code))return ['毛毛雨','rain'];if([61,63,65,66,67,80,81,82].includes(code))return ['雨','rain'];if([71,73,75,77,85,86].includes(code))return ['雪','snow'];if([95,96,99].includes(code))return ['雷雨','storm'];return ['暂无数据','unknown'];
}
const sun='<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>';
const cloud='<path d="M6 17a4 4 0 1 1 .7-7.9A5.5 5.5 0 0 1 17.5 11a3 3 0 1 1 .5 6H6Z"/>';
function icon(kind){const shape=kind==='sun'?sun:kind==='unknown'?'<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>':kind==='fog'?'<path d="M4 8h16M2 12h18M5 16h17"/>':cloud+(kind==='rain'?'<path d="m8 20-1 2m6-2-1 2m6-2-1 2"/>':kind==='snow'?'<path d="M8 20v2m-1-1h2m7-1v2m-1-1h2"/>':kind==='storm'?'<path d="m13 17-3 4h4l-2 3"/>':kind==='cloud-sun'?'<path d="M17 3v2m4 2-1 1M11 4l1 1"/>':'');return `<svg class="weather-icon is-${kind}" viewBox="0 0 24 26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;}
const temperature=n=>typeof n==='number'&&Number.isFinite(n)?Math.round(n)+'°':'—';
export function renderWeatherCard(card,{now=Date.now()}={}){
 if(!card)return '';
 const head=`<div class="weather-heading"><h4>${esc(card.city)}<span>七日天气</span></h4><span class="weather-region">${esc(card.region||'城市预报')}</span></div>`;
 const credit='<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>';
 if(card.status!=='ready')return `<section class="weather-card is-unavailable" aria-label="${esc(card.city)}天气暂不可用">${head}<p>${esc(card.message||'暂无天气数据，请稍后再问一次。')}</p><footer>天气来源 ${credit}</footer></section>`;
 const days=card.days||[],dates=card.tripDates||[],outside=dates.some(d=>!days.some(x=>x.date===d)),old=now-Date.parse(card.fetchedAt)>30*60000;
 const fetched=Number.isFinite(Date.parse(card.fetchedAt))?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(card.fetchedAt)):'时间未知';
 return `<section class="weather-card" aria-label="${esc(card.city)}七日天气">${head}<p class="weather-legend">最低 / 最高温度 · °C</p><div class="weather-days" role="region" aria-label="七日预报，可横向滚动" tabindex="0">${days.map(d=>{const [label,kind]=weatherKind(d.code),trip=dates.includes(d.date),weekday=new Intl.DateTimeFormat('zh-CN',{weekday:'short',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'));return `<div class="weather-day ${trip?'is-trip':''}"><span class="weather-date">${esc(d.date.slice(5).replace('-','/'))}</span><span class="weather-weekday">${weekday}</span>${icon(kind)}<span class="weather-label">${label}</span><b class="weather-temperature">${temperature(d.low)}<span> / </span>${temperature(d.high)}</b><span class="weather-rain" aria-label="最高降水概率 ${d.rain==null?'暂无数据':esc(d.rain)+'%'}">降水概率 ${d.rain==null?'—':Math.round(d.rain)+'%'}</span><span class="weather-trip">${trip?'出行日':''}</span></div>`;}).join('')}</div><footer><span>${credit} · ${esc(fetched)} 获取</span><span>城市级预报 · 北京时间</span></footer>${old?'<p class="weather-note">这是此前查询的预报，可再次询问获取最新天气。</p>':''}${outside?'<p class="weather-note">部分出行日期不在这七天内，暂不提供对应天气。</p>':''}</section>`;
}
