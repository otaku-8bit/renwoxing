import {parseTicket,sortTickets,ticketWarnings} from '/ticket-reader.js';
import {tripDates} from '/trip.js';
import {uiIcon} from '/navigation.js';

const modes={rail:'火车 / 高铁',flight:'飞机',bus:'长途汽车',boat:'轮船',other:'其他交通'};
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const essential={journeyMode:'交通方式',name:'班次',departure:'出发地',destination:'目的地',ticketDate:'出发日',ticketArrivalDate:'抵达日',fixedStart:'出发时间',ticketEnd:'抵达时间'};
const missing=r=>Object.keys(essential).filter(k=>!r[k]?.trim());
const blank=()=>({...parseTicket(''),key:crypto.randomUUID()});
async function readImage(file,api){
 const bitmap=await createImageBitmap(file);
 const canvas=document.createElement('canvas');
 try{
  const scale=Math.min(1,2200/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  if(typeof globalThis.__readTransitTicket==='function')return await globalThis.__readTransitTicket(canvas.toDataURL('image/jpeg',.92).split(',')[1]);
  if('TextDetector' in globalThis){
   try{const lines=await new globalThis.TextDetector().detect(canvas);if(lines.length)return lines.map(l=>l.rawValue).join('\n')}catch{}
  }
  if(!['127.0.0.1','localhost','[::1]'].includes(location.hostname))throw new Error('请在本机识别，或手动补全');
  const body=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92));
  if(!body)throw new Error('照片无法读取');
  return (await api('/api/ticket-ocr',{method:'POST',headers:{'content-type':'image/jpeg'},body})).text;
 }finally{bitmap.close();canvas.width=canvas.height=1;}
}
export function scanTickets(api,plan,date,adopt){
 const dialog=document.createElement('dialog');
 dialog.className='tickets-sheet';
 dialog.setAttribute('aria-labelledby','ticket-caption');
 dialog.innerHTML=`<header><h2 id="ticket-caption">录入车票</h2><button type="button" data-exit aria-label="返回交通">${uiIcon('close')}</button></header>
 <form novalidate>
 <section class="tickets-scroll"><div class="tickets-sources">
 <button type="button" data-camera>${uiIcon('camera')} 拍一张</button>
 <button type="button" data-select>${uiIcon('gallery')} 从相册多选</button>
 </div>
 <input type="file" accept="image/*" capture="environment" aria-label="拍摄票面" hidden>
 <input type="file" accept="image/*" multiple aria-label="相册中的票面" hidden>
 <p class="tickets-help">每张照片放一张票。仅在本机识别，核对后加入日程。</p>
 <div class="tickets-list"></div>
 <button type="button" data-manual>＋ 手动补一张</button>
 <div class="tickets-alerts" role="status"></div></section>
 <footer><p role="alert" hidden></p>
 <label class="tickets-confirm" hidden><input type="checkbox" name="verified">已核对班次和起止时间，按票面锁定</label>
 <button type="submit" class="primary" hidden>加入日程</button></footer>
 </form>`;
 const $=s=>dialog.querySelector(s),dates=tripDates(plan.request),form=$('form'),list=$('.tickets-list'),alert=$('[role=alert]'),verify=$('[name=verified]'),submit=$('[type=submit]');
 let rows=[],replacement=null,loading=false,committing=false,epoch=0;
 const status=text=>{alert.hidden=!text;alert.textContent=text||'';};
 const setBusy=flag=>{
  loading=flag;
  for(const b of dialog.querySelectorAll('button:not([data-exit]),input,select'))b.disabled=flag;
  submit.disabled=flag;
 };
 const field=(r,key,type='text')=>`<label>${essential[key]}<input type="${type}" name="${key}" value="${esc(r[key])}" required ${type==='text'?'maxlength="80"':''}></label>`;
 function title(r,i){
  const m=missing(r),where=[r.departure,r.destination].filter(Boolean).join(' → ');
  return `<b>${esc(r.name||('第 '+(i+1)+' 张'))}</b><span>${esc(where||modes[r.journeyMode]||'核对票面')}</span><small>${m.length?'待补 '+m.length+' 项':esc(r.ticketDate.slice(5)+' '+r.fixedStart+' – '+(r.ticketArrivalDate===r.ticketDate?'':r.ticketArrivalDate.slice(5)+' ')+r.ticketEnd)}</small>`;
 }
 function render(openKey=null){
  list.innerHTML=rows.map((r,i)=>`<details data-ticket="${r.key}" ${openKey===r.key||(!openKey&&rows.length===1)?'open':''}><summary>${title(r,i)}</summary>
   <div class="ticket-fields">
   <label>交通方式<select name="journeyMode" required><option value="">请选择</option>${Object.entries(modes).map(([v,t])=>`<option value="${v}" ${r.journeyMode===v?'selected':''}>${t}</option>`).join('')}</select></label>
   ${field(r,'name')}${field(r,'departure')}${field(r,'destination')}
   ${field(r,'ticketDate','date')}${field(r,'ticketArrivalDate','date')}
   ${field(r,'fixedStart','time')}${field(r,'ticketEnd','time')}
   <label>票价（选填）<input name="ticketPrice" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(r.ticketPrice)}" placeholder="¥"></label>
   <label class="ticket-keep"><input type="checkbox" name="keepPrice" ${r.keepPrice?'checked':''}>保留票价</label></div>
   <div class="ticket-ops"><button type="button" data-retake>重拍</button><button type="button" data-repick>换照片</button><button type="button" data-drop>移除</button></div>
   </details>`).join('');
  const hint=$('.tickets-help');
  hint.hidden=rows.length>0;
  verify.checked=false;
  verify.closest('label').hidden=submit.hidden=!rows.length;
  submit.textContent='按时间加入 '+rows.length+' 张票';
  $('[data-manual]').hidden=rows.length>=12;
  warnings();
 }
 function warnings(){
  const previous=(plan.workspace?.days||[]).flatMap(d=>d.items.filter(t=>t.ticketLocked));
  const alerts=ticketWarnings([...previous,...rows.filter(r=>!missing(r).length)],{include:(a,b)=>rows.includes(a)||rows.includes(b)});
  $('.tickets-alerts').innerHTML=alerts.map(x=>'<p class="'+x.level+'">'+esc(x.message)+'</p>').join('');
  return alerts;
 }
 function choose(camera,key=null){
  replacement=key;
  if(key){
   const i=rows.findIndex(r=>r.key===key);
   if(i>=0){rows[i]={...blank(),key};render(key);status('已清除原票信息，请重新选择或手填。');}
  }
  const el=$(camera?'[capture]':'[multiple]');
  el.value='';el.click();
 }
 async function load(files){
  if(!files.length||loading)return;
  const seq=++epoch,key=replacement;replacement=null;
  const room=key?1:12-rows.length;
  if(files.length>room){status(key?'请只选一张替换原票。':'这次还能加入 '+room+' 张。');return;}
  setBusy(true);let failed=0;
  try{
   for(const [i,file] of files.entries()){
    status('正在识别第 '+(i+1)+' / '+files.length+' 张…');
    let r=blank();
    try{
     const text=await readImage(file,api);
     if(!text?.trim())throw new Error('无法辨认');
     r={...r,...parseTicket(text,dates)};
    }catch{failed++;}
    if(!dialog.open||seq!==epoch)return;
    if(key){const index=rows.findIndex(t=>t.key===key);if(index!==-1)rows.splice(index,1,r);}
    else rows.push(r);
   }
   rows=sortTickets(rows);
   const incomplete=rows.find(t=>missing(t).length);
   render(incomplete?.key);
   if(incomplete)list.querySelector('[data-ticket="'+incomplete.key+'"]').scrollIntoView({block:'nearest'});
   else $('.tickets-scroll').scrollTop=0;
   status(failed?'有 '+failed+' 张没认清，可直接补全、重拍或换照片。':incomplete?'票面信息不全，请补全标记的项目或重新拍摄。':'');
  }finally{if(seq===epoch)setBusy(false);}
 }
 for(const input of dialog.querySelectorAll('input[type=file]')){
  input.addEventListener('change',()=>{const files=[...input.files];input.value='';void load(files);});
 }
 form.addEventListener('input',e=>{
  const el=e.target;
  if(el===verify){status('');return;}
  const section=el.closest('details[data-ticket]');if(!section)return;
  const r=rows.find(r=>r.key===section.dataset.ticket);if(!r||!el.name)return;
  r[el.name]=el.type==='checkbox'?el.checked:el.value;
  section.querySelector('summary').innerHTML=title(r,rows.indexOf(r));
  el.removeAttribute('aria-invalid');verify.checked=false;warnings();status('');
 });
 dialog.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||committing)return;
  if(b.hasAttribute('data-exit')){dialog.close();return;}
  if(loading)return;
  const key=b.closest('details')?.dataset.ticket;
  if(b.hasAttribute('data-camera'))choose(true);
  else if(b.hasAttribute('data-select'))choose(false);
  else if(b.hasAttribute('data-retake'))choose(true,key);
  else if(b.hasAttribute('data-repick'))choose(false,key);
  else if(b.hasAttribute('data-drop')){rows=rows.filter(r=>r.key!==key);render();status('');}
  else if(b.hasAttribute('data-manual')){
   const r={...blank(),ticketDate:date,ticketArrivalDate:date};rows.push(r);render(r.key);status('');list.lastElementChild.scrollIntoView({block:'nearest'});
  }
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(loading||committing||!rows.length)return;
  for(const r of rows){
   const fields=missing(r);
   if(!dates.includes(r.ticketDate))fields.push('ticketDate');
   if(!dates.includes(r.ticketArrivalDate))fields.push('ticketArrivalDate');
   if(fields.length){
    const box=list.querySelector('[data-ticket="'+r.key+'"]');box.open=true;
    for(const k of fields)box.querySelector('[name="'+k+'"]').setAttribute('aria-invalid','true');
    box.querySelector('[name="'+fields[0]+'"]').focus();
    status(missing(r).length?'请补全'+missing(r).map(k=>essential[k]).join('、')+'。':'日期超出已选行程，请核对票面和出行日。');return;
   }
  }
  const conflict=warnings().find(a=>a.level==='error');if(conflict){status(conflict.message);return;}
  if(!verify.checked){verify.focus();status('核对后勾选确认，车票时间将被锁定。');return;}
  const tickets=sortTickets(rows).map(({key,keepPrice,ticketPrice,...item})=>({...item,...(keepPrice&&ticketPrice!==''?{ticketPrice}:{})}));
  status('正在加入日程…');committing=true;setBusy(true);
  try{
   const next=await api('/api/plans/'+plan.id+'/tickets',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:plan.version,tickets})});
   dialog.close();adopt(next,next.ticketDate);
  }catch(err){status(err.message);}
  finally{committing=false;setBusy(false);}
 });
 dialog.addEventListener('cancel',event=>{if(committing)event.preventDefault();});
 dialog.addEventListener('close',()=>{epoch++;rows=[];dialog.remove();},{once:true});
 document.body.append(dialog);dialog.showModal();
}

