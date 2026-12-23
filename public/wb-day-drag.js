const dayButton='button[data-day]';
const clip=(v,min,max)=>Math.max(min,Math.min(v,max));
const caption=day=>Number(day.date.slice(5,7))+'月'+Number(day.date.slice(8))+'日';
const count=day=>day.items?.length?day.items.length+' 站':'暂无安排';
const hasTicket=day=>day.items?.some(item=>item.ticketLocked===true);

// 日期位置始终固定，只预览其中的安排。保存、确认和撤销由工作台统一处理。
export function bindDayDrag(sheet,{getDays,canDrag,onMove,onRemove,isLocked=hasTicket}){
 const bar=sheet.querySelector('.wb-tabs');
 let gesture=null,suppressClick=false;

 function finish(commit=false){
  const g=gesture;
  if(!g)return;
  gesture=null;
  clearTimeout(g.timer);
  cancelAnimationFrame(g.frame);
  g.events.abort();
  if(g.button.hasPointerCapture(g.id))g.button.releasePointerCapture(g.id);
  suppressClick=!commit||g.sliding||!!g.layer;
  if(!g.layer)return;
  g.layer.remove();
  g.previews?.forEach(el=>el.remove());
  sheet.classList.remove('wb-day-dragging');
  if(!commit||!g.moved||!g.button.isConnected||!canDrag()||g.blocked)return;
  const days=getDays();
  if(days.length!==g.days.length||days.some((day,i)=>day.date!==g.days[i].date))return;
  const date=days[g.from].date;
  if(g.remove)onRemove(date);
  else if(g.to!=null&&g.to!==g.from)onMove(date,days[g.to].date);
 }
 const cancel=()=>finish(false);

 function preview(g,to,remove){
  if(g.to===to&&g.remove===remove)return;
  const {from,days}=g,order=days.slice();
  g.to=to;g.remove=remove;
  const locked=to==null?null:days.slice(Math.min(from,to),Math.max(from,to)+1).find(isLocked);
  g.blocked=!!locked;
  const moving=!locked&&to!=null&&to!==from;
  if(moving)order.splice(to,0,...order.splice(from,1));
  g.layer.classList.toggle('over-bin',remove);
  g.bin.querySelector('span').textContent=remove?'松手移除 '+caption(days[from]):'拖到这里移除这一天';
  g.hint.classList.toggle('blocked',!!locked);
  g.hint.textContent=remove?'移除后可以撤销':locked?caption(locked)+' 有固定安排，无法跨过':
   moving?'松手移至 '+caption(days[to])+'，其余安排依次'+(to>from?'前移':'后移'):
   to==null?'在此松手取消':'左右拖动调整日程，向'+(g.above?'上':'下')+'拖动移除';
  g.previews.forEach((el,i)=>{
   const original=days[i],content=order[i],fixed=isLocked(original);
   el.classList.toggle('into',moving&&i===to);
   el.classList.toggle('locked',!!fixed);
   const label=fixed?'已锁定':original===content?count(original):'原 '+Number(content.date.slice(8))+' 日安排';
   if(el.lastChild.textContent===label)return;
   const text=document.createElement('span');
   text.textContent=label;
   text.style.setProperty('--shift',to>from?'12px':'-12px');
   el.lastChild.replaceWith(text);
  });
 }

 function update(g){
  if(!g.button.isConnected||!canDrag())return cancel();
  if(!g.ghost)return;
  const {x,y,ghost}=g,rect=bar.getBoundingClientRect(),bin=g.bin.getBoundingClientRect();
  const left=clip(x-g.left-ghost.offsetWidth/2,6,g.layer.clientWidth-ghost.offsetWidth-6);
  const top=clip(y-66,6,g.layer.clientHeight-ghost.offsetHeight-6);
  ghost.style.transform='translate3d('+left+'px,'+top+'px,0)';
  const remove=x>=bin.left&&x<=bin.right&&y>=bin.top&&y<=bin.bottom;
  const inside=!remove&&x>=rect.left&&x<=rect.right&&y>=Math.max(0,rect.top-42)&&y<=Math.min(innerHeight,rect.bottom+46);
  let to=null;
  if(inside){
   // 取可见按钮中最近的一项，兼容跨月日期宽度不同、首尾半遮挡。
   let distance=Infinity;
   g.tabs.forEach((el,i)=>{
    const r=el.getBoundingClientRect();
    if(r.right<=rect.left||r.left>=rect.right)return;
    const gap=Math.max(0,r.left-x,x-r.right);
    if(gap<distance){distance=gap;to=i;}
   });
  }
  g.edge=inside&&g.moved?(x<rect.left+24?-1:x>rect.right-24?1:0):0;
  if(g.edge&&!g.frame)g.frame=requestAnimationFrame(()=>{
   g.frame=0;
   if(gesture!==g||!g.edge)return;
   const old=bar.scrollLeft;
   bar.scrollLeft+=g.edge*4;
   if(bar.scrollLeft!==old)update(g);
  });
  preview(g,to,remove);
 }

 function lift(g){
  if(!g.button.isConnected||!canDrag())return;
  const tabs=[...bar.querySelectorAll(dayButton)],days=getDays().slice(),from=tabs.indexOf(g.button);
  if(from<0||days.length!==tabs.length||days.some((day,i)=>day.date!==tabs[i].dataset.day))return;
  const bounds=sheet.getBoundingClientRect(),strip=bar.getBoundingClientRect();
  const layer=document.createElement('div'),hint=document.createElement('div');
  layer.className='wb-day-layer';
  layer.style.left=bounds.left+'px';
  layer.style.width=bounds.width+'px';
  hint.className='wb-day-hint';
  hint.setAttribute('role','status');
  // 收起面板时，日期条下方留不出安全的删除区，改放在日期条上方。
  const above=innerHeight-strip.bottom<150;
  layer.classList.toggle('above',above);
  hint.style.top=(above?Math.max(8,strip.top-116):strip.bottom)+'px';
  layer.append(hint);
  document.body.append(layer);
  Object.assign(g,{tabs,days,from,layer,hint,above,left:bounds.left});
  const day=days[from];
  if(days.length===1||isLocked(day)){
   hint.classList.add('blocked');
   hint.textContent=days.length===1?'至少保留一天，可以点日期范围新增日期':'当天有固定安排，先解除锁定才能调整';
   g.blocked=true;
   return;
  }
  layer.insertAdjacentHTML('beforeend',`<div class="wb-day-bin" aria-hidden="true"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M9 6V4q0-1 1-1h4q1 0 1 1v2M6 6l1 13q0 2 2 2h6q2 0 2-2l1-13M10 10v7m4-7v7"/></svg><span></span></div>
   <div class="wb-day-lift" aria-hidden="true"><div><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4"/></svg><span></span></div></div>`);
  g.bin=layer.querySelector('.wb-day-bin');
  g.ghost=layer.querySelector('.wb-day-lift');
  g.ghost.querySelector('span').textContent=caption(day)+' · '+count(day);
  sheet.classList.add('wb-day-dragging');
  g.previews=tabs.map((button,i)=>{
   const el=document.createElement('span'),date=new Date(days[i].date+'T00:00:00Z');
   el.className='wb-day-preview'+(i===from?' from':'');
   el.setAttribute('aria-hidden','true');
   el.innerHTML='<b></b><span></span>';
   el.firstChild.textContent=date.getUTCDate()+' 周'+'日一二三四五六'[date.getUTCDay()];
   button.append(el);
   return el;
  });
  update(g);
 }

 function track(e){
  const g=gesture;
  if(!g||e.pointerId!==g.id)return;
  g.x=e.clientX;g.y=e.clientY;
  if(Math.hypot(g.x-g.sx,g.y-g.sy)>8)g.moved=true;
  if(g.layer)update(g);
  else if(g.moved){
   clearTimeout(g.timer);
   g.sliding=true;
   bar.scrollLeft=g.scroll+g.sx-g.x;
  }
  if(e.type==='pointerup')finish(true);
 }
 bar.addEventListener('pointerdown',e=>{
  if(e.isPrimary)suppressClick=false;
  const button=e.target.closest(dayButton);
  if(!button||button.disabled||!e.isPrimary||e.button!==0||gesture)return;
  const events=new AbortController(),options={signal:events.signal};
  const g=gesture={button,events,id:e.pointerId,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,scroll:bar.scrollLeft};
  button.setPointerCapture(g.id);
  if(canDrag())g.timer=setTimeout(()=>lift(g),370);
  for(const type of ['pointermove','pointerup'])button.addEventListener(type,track,options);
  for(const type of ['lostpointercapture','pointercancel'])button.addEventListener(type,cancel,options);
  for(const type of ['blur','resize','pagehide'])window.addEventListener(type,cancel,options);
  document.addEventListener('visibilitychange',cancel,options);
  window.addEventListener('pointerdown',cancel,{...options,capture:true});
  window.addEventListener('keydown',event=>{
   if(event.key==='Escape'){event.preventDefault();cancel();}
  },options);
 });
 bar.addEventListener('contextmenu',e=>{if(gesture||e.target.closest(dayButton))e.preventDefault();});
 bar.addEventListener('click',e=>{
  if(suppressClick&&e.detail){
   e.preventDefault();
   e.stopImmediatePropagation();
  }
 },true);
 return cancel;
}
