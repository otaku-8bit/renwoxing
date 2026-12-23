import {prepareSuggestions} from './plan-invite.js';
import {uiIcon,uiName} from './navigation.js';
// 准备清单：属于整条路线的东西，不属于某一天，也不属于标签行的任何一个日期。
// 入口在工作台面板标题行（日期范围 · N 天 那一行），整条路线的口径就写在那一行上。
// 两个「该出现的时候」：确认行程之后自己摊开；进旅途之前如果还差几件，先摊开再问一句。
import {toast} from './wishes.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TEMPLATES=['身份证','充电宝','雨伞','水杯','耳机','纸巾'];
const icon={
 bag:uiIcon('bag'),
 camera:uiIcon('gallery'),
};
export function createPacking({api,onCount=()=>{},onPlanChange=()=>{}}){
 let dialog,body,errorEl,plan=null,days=[],companions=[];
 let items=[],loaded=false,loading=false,pending=false,error='',editing=null,loadedFor=null,triedFor=null;
 // 进旅途前的那一次拦截：gate.onGo 是「照样进」，hint 是这次打开清单时替换说明文字的一句话。
 // checked 只在拦截那一次有效：这是一遍重新清点，勾的是这一次的手，不是库里上次的存档。
 let gate=null,hint='',inflight=null,checked=new Set();
 /* 每一天一条「当天备注」：跟别的物品一样摆在「第 N 天」那一节里，前面一枚勾。
     文字仍写在日程那一天上（workspace.days[].note，2000 字，出行中与结束后都能补），
     照片仍按天存（一天 8 个）。清单里这一行只做两件事：摊开写字拍照、勾一下「这一天看过了」。 */
 const MEMO_NAME='当天备注';
 const memoSessions=new Map();
 let memoSession;
 let scheduledDays=[];
 let dayRows=[],memoOpen=new Set(),memoBusy=new Set(),memoMedia=new Map(),memoUploadDate='';
 const memoOf=date=>items.find(item=>item.memo&&item.date===date)||null;
 const memoKey=date=>'memo:'+date;
 const memoNote=date=>Object.hasOwn(memoSession?.drafts||{},date)?memoSession.drafts[date]:(dayRows.find(d=>d.date===date)?.note||'');
 // 「这一天有没有东西要确认」：写过字、或者库里已经有这一行（勾过），才算进进度。
 const memoCounted=date=>Boolean(memoOf(date))||Boolean(String(memoNote(date)||'').trim());
 const memoOn=date=>{const item=memoOf(date);return gate?checked.has(item?item.id:memoKey(date)):Boolean(item?.packed);};
 /* 备注行也是一条 packing_items（带着 memo 标记）：它自己按天算，别再混进物品里去 ——
    否则「第 N 天」那一节会出现第二条同名行，进度分母也会多算一遍。 */
 const realItems=()=>items.filter(item=>!item.memo);
 function counts(){
  const list=realItems();
  const done=list.filter(item=>item.packed).length;
  const rows=days.filter(memoCounted);
  return {packed:done+rows.filter(date=>memoOf(date)?.packed).length,total:list.length+rows.length,
    reviewed:list.filter(item=>checked.has(item.id)).length+rows.filter(memoOn).length};
 }

 function ensure(){
  if(dialog)return dialog;
  dialog=document.createElement('dialog');
  dialog.className='wb-dialog wb-pack';
  dialog.setAttribute('aria-labelledby','wb-pack-title');
  dialog.innerHTML=`<header><h2 id="wb-pack-title">${uiName('pack')}</h2><button type="button" data-pack-close aria-label="关闭准备清单" data-ui-dismiss>${uiIcon('close')}</button></header><div class="wb-pack-body"></div><p class="wb-pack-error" role="alert"></p><footer class="wb-pack-foot" hidden></footer><input type="file" data-memo-files hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" multiple>`;
  body=dialog.querySelector('.wb-pack-body');errorEl=dialog.querySelector('.wb-pack-error');
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('click',event=>{
   const button=event.target.closest('button');if(!button)return;
   if(button.hasAttribute('data-pack-close'))return close();
   // 拦截条上的两枚：先回去收拾（就是关掉）/ 照样进（关掉并接着走）。
   if(button.hasAttribute('data-pack-later'))return close();
   // 进旅途：先把这一次勾的结果写回去，再走。写不进去也照走，别把人堵在门口。
   if(button.hasAttribute('data-pack-go')){const go=gate?.onGo;void finishChecklist();close();go?.();return;}
   if(button.dataset.packTemplate)return mutate('POST',null,{name:button.dataset.packTemplate,quantity:1,packed:false,date:null,note:'',carrier:''});
   if(button.dataset.packEdit){editing=items.find(item=>item.id===button.dataset.packEdit)||null;paint();const input=body.querySelector('.wb-pack-form input[name=name]');if(input){body.querySelector('.wb-pack-form-wrap').open=true;input.focus();input.setSelectionRange(input.value.length,input.value.length);}return;}
   if(button.dataset.packDelete)return removeItem(button.dataset.packDelete);
   if(button.dataset.packDel)return removeItem(button.dataset.packDel);
   if(button.dataset.qtyStep){const field=button.closest('.wb-pack-stepper')?.querySelector('input');if(field){field.value=String(Math.min(99,Math.max(1,(Number(field.value)||1)+Number(button.dataset.qtyStep))));}return;}
   if(button.hasAttribute('data-pack-cancel')){editing=null;paint();return;}
   if(button.hasAttribute('data-pack-reload'))return load(true);
   // 当天备注这一行：摊开 / 收起，写字、拍照。
   if(button.dataset.memoToggle)return toggleMemo(button.dataset.memoToggle);
   if(button.hasAttribute('data-memo-save'))return flushMemos(memoSession,true);
   if(button.dataset.memoDiscard&&!memoSession.dates.has(button.dataset.memoDiscard)){
    delete memoSession.drafts[button.dataset.memoDiscard];rememberDrafts(memoSession);paint();return;
   }
   if(button.dataset.memoUpload){memoUploadDate=button.dataset.memoUpload;dialog.querySelector('[data-memo-files]').click();return;}
   if(button.dataset.memoDel)return removeMemoMedia(button.dataset.memoDate,button.dataset.memoDel);
   if(button.dataset.memoRetry)return loadMemoMedia(button.dataset.memoRetry,true);
   if(button.dataset.memoPreview){const fig=button.closest('figure');if(fig)fig.classList.toggle('is-zoomed');return;}
  });
  dialog.addEventListener('change',event=>{
   if(event.target.matches('[data-memo-files]')){const files=[...event.target.files];event.target.value='';return uploadMemoMedia(memoUploadDate,files);}
   const memoDate=event.target.dataset&&event.target.dataset.memoPacked;
   if(memoDate)return setMemoPacked(memoDate,event.target.checked);
   const id=event.target.dataset&&event.target.dataset.packPacked;
   if(!id)return;
   const item=items.find(entry=>entry.id===id);
   if(!item)return;
   if(gate){if(event.target.checked)checked.add(id);else checked.delete(id);paint();return;}
   mutate('PUT',item,{...item,packed:event.target.checked});
  });
  dialog.addEventListener('input',event=>{
   const date=event.target.dataset?.memoText;
   if(!date||!memoSession)return;
   memoSession.drafts[date]=event.target.value;
   rememberDrafts(memoSession);
   scheduleMemos(memoSession);
  });
  dialog.addEventListener('submit',event=>{
   event.preventDefault();
   if(!event.target.matches('.wb-pack-form'))return;
   const value=Object.fromEntries(new FormData(event.target));
   const item=editing?items.find(entry=>entry.id===editing.id):null;
   mutate(item?'PUT':'POST',item,{...value,quantity:Number(value.quantity)||1,date:value.date||null,packed:item?Boolean(item.packed):false});
  });
  document.body.append(dialog);
  bindSwipe();
  return dialog;
 }

 function suggestions(){
  if(gate||editing||loading||error)return '';
  const options=prepareSuggestions(scheduledDays,items,plan?.outingBriefs);
  if(!options.length)return '';
  return `<div class="wb-pack-tips" aria-label="根据这趟行程建议准备">${options.map(({name,reason})=>`<div><button type="button" data-pack-template="${esc(name)}" ${pending?'disabled':''}>${uiIcon('add')}${esc(name)}</button><span>${esc(reason)}</span></div>`).join('')}</div>`;
 }
 function paint(){
  // 拦截那一次是一遍重新清点：勾的是这一次的手，不是库里上次的存档。
  const isOn=item=>gate?checked.has(item.id):item.packed;
  const {packed,total}=counts();
  onCount({packed,total,loaded,pending});
  if(!body)return;
  /* 备注是边写边存的，重画会把这枚 textarea 换掉：记住写到哪儿了，画完接回去。 */
  const focused=document.activeElement,focusMemo=focused?.dataset?.memoText||'',focusAt=focusMemo?[focused.selectionStart,focused.selectionEnd]:null;
  paintGate();
  const gone=items.some(item=>item.date&&!days.includes(item.date));
  // 整段重画之后，原来那行已经不在了 —— 别留一个指向旧节点的引用。
  swipeRow=null;
  /* 一行两层：上面那层跟着手指横着走，下面那层是删除。
     删除原来要「编辑 → 删除物品」两步，清点的时候太远了 —— 左滑一下就是它。 */
  const group=(title,list,date)=>!date&&!list.length?'':`<h3 class="wb-pack-group">${esc(title)}</h3>${date?memoRow(date):''}`+(list.length?`<ul class="wb-pack-list">${list.map(item=>`<li class="${isOn(item)?'is-packed':''}" data-pack-li="${esc(item.id)}"><div class="wb-pack-row"><label><input type="checkbox" data-pack-packed="${esc(item.id)}" ${isOn(item)?'checked':''} ${pending?'disabled':''}><span><strong>${esc(item.name)}${item.quantity>1?` × ${item.quantity}`:''}</strong><small>${[gate&&item.packed?'已装好':'',item.carrier?esc(item.carrier)+' 带':'',item.note?esc(item.note):''].filter(Boolean).join(' · ')||'&nbsp;'}</small></span></label><button type="button" data-pack-edit="${esc(item.id)}" ${pending?'disabled':''} aria-label="编辑物品 ${esc(item.name)}">编辑</button></div><button type="button" class="wb-pack-del" data-pack-del="${esc(item.id)}" ${pending?'disabled':''} tabindex="-1" aria-label="删除 ${esc(item.name)}">删除</button></li>`).join('')}</ul>`:'');
  body.innerHTML=`<div class="wb-pack-head">${hint?`<p>${esc(hint)}</p>`:''}<strong>${loaded?`${packed} / ${total}`:'—'}<small>已装好</small></strong></div>${removedMemos()}${memoSession?.error?`<p class="wb-pack-error-line" role="alert">${esc(memoSession.error)}</p><button type="button" data-memo-save>重新保存我的备注</button>`:''}${error?`<p class="wb-pack-error-line" role="alert">${esc(error)}</p><button type="button" data-pack-reload>重新读取清单</button>`:''}${!loaded?(loading?`<ul class="wb-pack-skel" aria-hidden="true"><li></li><li></li><li></li></ul><p class="sr-only" role="status">正在读取清单</p>`:'<p class="wb-pack-empty">还没有读到清单</p>'):`${suggestions()}<div class="wb-pack-templates" aria-label="常用携带物品">${TEMPLATES.map(name=>`<button type="button" data-pack-template="${name}" ${pending||items.some(item=>item.name===name&&item.date===null)?'disabled':''}>${uiIcon('add')}${name}</button>`).join('')}</div><details class="wb-pack-form-wrap" ${editing?'open':''}><summary>${editing?'编辑物品':uiIcon('add')+'自定义物品'}</summary><form class="wb-pack-form"><label>物品名称<input name="name" required maxlength="60" value="${esc(editing?.name||'')}" placeholder="例如：相机"></label><div class="wb-pack-pair"><label>数量<span class="wb-pack-stepper"><button type="button" data-qty-step="-1" aria-label="少一件">${uiIcon('minus')}</button><input name="quantity" type="number" min="1" max="99" value="${editing?.quantity||1}" required inputmode="numeric" aria-label="数量"><button type="button" data-qty-step="1" aria-label="多一件">${uiIcon('add')}</button></span></label><label>哪天用<select name="date"><option value="">整段行程</option>${days.map((date,index)=>`<option value="${date}" ${editing?.date===date?'selected':''}>第 ${index+1} 天 · ${date.slice(5)}</option>`).join('')}</select></label></div><label>谁来带<input name="carrier" list="wb-pack-carriers" maxlength="80" value="${esc(editing?.carrier||'')}" placeholder="自己或同行人"><datalist id="wb-pack-carriers">${companions.map(person=>`<option value="${esc(person.name)}">`).join('')}</datalist></label><label>备注<input name="note" maxlength="300" value="${esc(editing?.note||'')}" placeholder="放在哪个包、需要留意什么"></label><div class="wb-pack-form-actions"><button class="primary" ${pending?'disabled':''}>${pending?'保存中…':'保存物品'}</button>${editing?`<button type="button" data-pack-delete="${esc(editing.id)}" ${pending?'disabled':''}>删除物品</button><button type="button" data-pack-cancel>取消</button>`:''}</div></form></details>${group('整段行程',realItems().filter(item=>item.date===null))}${days.map((date,index)=>group(`第 ${index+1} 天 · ${date.slice(5)}`,realItems().filter(item=>item.date===date),date)).join('')}${!realItems().length&&!days.length?'<div class="wb-pack-none">' + icon.bag + '<p>还没有物品。<br>点上面的「身份证」「雨伞」，或在下面自己加一样。</p></div>':''}`}${gone?'<p class="wb-pack-footnote">有物品属于已移除的日期，恢复该日期后才会再显示。</p>':''}`;
  // 重画之后把光标接回那枚 textarea：一边写字一边有个进度在动，字不该跳走。
  if(focusMemo){const area=body.querySelector('[data-memo-text="'+focusMemo+'"]');if(area){area.focus({preventScroll:true});if(focusAt)area.setSelectionRange(...focusAt);}}
 }

 async function load(force=false){
  if(!plan?.id)return;
  // 拦截那一步要「等清单真的读回来再判」，所以同一个请求正在飞的时候，后来者接住它走，别再发一次。
  const id=plan.id;
  if(inflight?.id===id)return inflight.promise;
  if(!force&&loadedFor===id&&loaded)return;
  loading=true;error='';paint();
  const request={id};
  inflight=request;
  request.promise=(async()=>{
   try{
    const data=await api(`/api/plans/${id}/packing`);
    if(inflight!==request)return;
    items=data.items||[];loaded=true;loadedFor=id;
   }catch(caught){if(inflight===request){error=caught.message;loaded=loadedFor===id;}}
   finally{if(inflight===request){loading=false;inflight=null;paint();}}
  })();
  return request.promise;
 }

 async function mutate(method,item,value){
  if(pending||!plan)return;
  pending=true;error='';paint();
  const id=plan.id;
  try{
   const result=await api(`/api/plans/${id}/packing${item?'/'+item.id:''}`,{method,headers:{'content-type':'application/json'},body:JSON.stringify({...value,...(item?{version:item.version}:{})})});
   if(plan?.id!==id)return;
   items=result.items||[];loaded=true;loadedFor=id;editing=null;
  }catch(caught){if(plan?.id===id)error=caught.message;}
  finally{pending=false;if(plan?.id===id)paint();}
 }

/* ── 当天备注：每一天一条，摆在「第 N 天」那一节最前面 ─────────────
   勾 = 这一天看过了；摊开 = 写字 + 加这一天的照片。
   写字写回日程那一天（出行中、结束后都写得动），照片按天存，各 8 个上限。 */
const MEMO_PLACEHOLDER='集合、预约，或当天想记住的安排…';
function memoRow(date){
 const item=memoOf(date),on=memoOn(date),open=memoOpen.has(date);
 const note=String(memoNote(date)||'');
 const media=memoMedia.get(date),files=media?.items?.length||0;
 const line=note.trim().replace(/\s+/g,' ').slice(0,40);
 const meta=files?files+' 个附件':'';
 return `<div class="wb-pack-memo${on?' is-packed':''}" data-memo="${esc(date)}">
  <div class="wb-pack-row">
   <label><input type="checkbox" data-memo-packed="${esc(date)}" ${on?'checked':''} ${pending?'disabled':''}><span><strong>${MEMO_NAME}</strong><small>${gate&&item?.packed?line?'已看过 · ':'已看过':''}${esc(line)}${meta?`<em>${esc(meta)}</em>`:''}</small></span></label>
   <button type="button" class="wb-pack-memo-toggle" data-memo-toggle="${esc(date)}" aria-expanded="${open?'true':'false'}" aria-label="${esc(date)} ${open?'收起':'展开'}当天备注">${uiIcon('down')}</button>
  </div>
  ${open?memoBody(date,media):''}
 </div>`;
}
function memoBody(date,media){
 const busy=memoBusy.has(date),list=media?.items||[];
 return `<div class="wb-pack-memo-body">
  <label class="wb-pack-memo-field"><span class="sr-only">这一天的备注</span><textarea data-memo-text="${esc(date)}" maxlength="2000" rows="3" placeholder="${esc(MEMO_PLACEHOLDER)}">${esc(memoNote(date))}</textarea></label>
  <div class="wb-media-actions"><button type="button" data-memo-upload="${esc(date)}" ${busy?'disabled':''}>${icon.camera}${busy?'正在保存…':'添加照片或视频'}</button><span>${list.length} / 8</span></div>
  <p class="wb-media-help">仅保存在本机 · 照片每张 8 MB，视频每段 50 MB</p>
  ${list.length?`<div class="wb-media-grid">${list.map(entry=>`<figure>${entry.kind==='image'
    ?`<button type="button" data-memo-preview="${esc(entry.id)}" aria-label="放大照片 ${esc(entry.name)}"><img src="/api/media/${esc(entry.id)}" alt="${esc(entry.name)}" loading="lazy"></button>`
    :`<video src="/api/media/${esc(entry.id)}" controls preload="metadata" playsinline aria-label="${esc(entry.name)}"></video>`}<figcaption><span title="${esc(entry.name)}">${esc(entry.name)}</span><button type="button" data-memo-del="${esc(entry.id)}" data-memo-date="${esc(date)}" ${busy?'disabled':''}>删除</button></figcaption></figure>`).join('')}</div>`:''}
  <p class="wb-media-status" role="status">${esc(media?.loading?'正在读取附件…':media?.message||'')}</p>
  ${media&&!media.loaded&&!media.loading?`<button type="button" data-memo-retry="${esc(date)}">重新读取附件</button>`:''}
 </div>`;
}
function toggleMemo(date){
 if(memoOpen.has(date))memoOpen.delete(date);
 else{memoOpen.add(date);loadMemoMedia(date);}
 paint();
}
function setMemoPacked(date,on){
 const item=memoOf(date);
 // 拦截那一次先只记在手上：点「进旅途」时再一起写回去。
 if(gate){const key=item?item.id:memoKey(date);if(on)checked.add(key);else checked.delete(key);paint();return;}
 if(item)return mutate('PUT',item,{...item,packed:on});
 return mutate('POST',null,{name:MEMO_NAME,quantity:1,packed:on,date,note:'',carrier:'',memo:true});
}
// One workspace version covers every day. Submit the dirty days together, with
// only one request per plan in flight. A later edit stays dirty until acknowledged.
const draftKey=id=>'packing-day-notes:'+id;
function removedMemos(){
 if(!memoSession)return '';
 return Object.entries(memoSession.drafts).filter(([date])=>!memoSession.dates.has(date)).map(([date,note])=>
  `<div class="wb-pack-memo-body"><label class="wb-pack-memo-field"><span>${esc(date)} 已移除，备注草稿可复制</span><textarea readonly rows="2">${esc(note)}</textarea></label><button type="button" data-memo-discard="${esc(date)}">清除这条草稿</button></div>`).join('');
}
function pendingNotes(session){
 return Object.fromEntries(Object.entries(session.drafts).filter(([day])=>session.dates.has(day)));
}
function rememberDrafts(session){
 try{
  if(Object.keys(session.drafts).length)sessionStorage.setItem(draftKey(session.id),JSON.stringify({version:session.version,drafts:session.drafts,error:session.error}));
  else sessionStorage.removeItem(draftKey(session.id));
 }catch{/* In-memory drafts still work when browser storage is unavailable. */}
}
function sessionFor(next,rows){
 const dates=new Set(rows.map(day=>day.date));
 const existing=memoSessions.get(next.id);
 if(existing){existing.version=Math.max(existing.version,next.version);existing.dates=dates;return existing;}
 const session={id:next.id,version:next.version,drafts:{},dates,saving:false,timer:null,error:''};
 try{
  const cached=JSON.parse(sessionStorage.getItem(draftKey(next.id))||'null');
  for(const [date,note] of Object.entries(cached?.drafts||{})){
   if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&typeof note==='string'&&note!==rows.find(day=>day.date===date)?.note)session.drafts[date]=note;
  }
  if(Object.keys(pendingNotes(session)).length){
   session.error=cached.error||((cached.version!==next.version)?'行程已更新，你的备注草稿仍在。确认内容后可重新保存。':'');
  }
 }catch{/* No usable draft for this tab. */}
 rememberDrafts(session);
 memoSessions.set(next.id,session);
 return session;
}
function scheduleMemos(session){
 clearTimeout(session.timer);
 if(!session.error)session.timer=setTimeout(()=>flushMemos(session),900);
}
async function flushMemos(session,retry=false){
 if(!session)return;
 clearTimeout(session.timer);
 if(session.saving||session.error&&!retry)return;
 if(!Object.keys(session.drafts).length)return;
 session.saving=true;
 session.error='';
 try{
  const url='/api/plans/'+session.id;
  if(retry){
   const latest=await api(url);
   session.version=latest.version;
   if(latest.workspace?.days)session.dates=new Set(latest.workspace.days.map(day=>day.date));
   if(memoSession===session){plan=latest;onPlanChange(latest);}
  }
  const snapshot=pendingNotes(session);
  const date=Object.keys(snapshot)[0];
  if(!date){rememberDrafts(session);return;}
  const { [date]:note,...noteUpdates }=snapshot;
  const next=await api(url+'/edit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'workspace',action:'day',date,value:{note},noteUpdates,version:session.version})});
  for(const [day,text] of Object.entries(snapshot)){
   if(session.drafts[day]===text)delete session.drafts[day];
  }
  session.version=Math.max(session.version,next.version);
  rememberDrafts(session);
  if(memoSession===session&&plan.version<=next.version){
   plan=next;
   for(const row of dayRows)if(Object.hasOwn(snapshot,row.date))row.note=snapshot[row.date];
   onPlanChange(next);
  }
 }catch(caught){session.error='备注尚未保存：'+caught.message;rememberDrafts(session);}
 finally{
  session.saving=false;
  if(memoSession===session)paint();
  if(!session.error){
   if(Object.keys(pendingNotes(session)).length)void flushMemos(session);
   else if(memoSession!==session)memoSessions.delete(session.id);
  }
 }
}
const memoMediaState=date=>{if(!memoMedia.has(date))memoMedia.set(date,{items:[],loaded:false,loading:false,message:''});return memoMedia.get(date);};
async function loadMemoMedia(date,force=false){
 if(!plan)return;
 const state=memoMediaState(date);
 if(state.loading||state.loaded&&!force)return;
 state.loading=true;state.message='';paint();
 try{const data=await api('/api/plans/'+plan.id+'/days/'+date+'/media');state.items=data.media||[];state.loaded=true;}
 catch(caught){state.message=caught.message;}
 finally{state.loading=false;paint();}
}
async function uploadMemoMedia(date,files){
 if(!plan||!date||!files.length)return;
 const state=memoMediaState(date);
 if(!state.loaded)await loadMemoMedia(date);
 const allowed=['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'];
 const bad=files.find(file=>!allowed.includes(file.type)||!file.size||file.size>(file.type.startsWith('image/')?8_000_000:50_000_000));
 if(state.items.length+files.length>8||bad){
  state.message=bad?'请使用 JPG、PNG、WebP、MP4、WebM 或 MOV；照片不超过 8 MB，视频不超过 50 MB，文件不能为空。':'每天最多保存 8 个文件';
  paint();return;
 }
 memoBusy.add(date);let saved=0;
 try{
  for(const file of files){
   state.message=`正在上传 ${saved+1} / ${files.length}…`;paint();
   const data=await api('/api/plans/'+plan.id+'/days/'+date+'/media',{method:'POST',headers:{'content-type':file.type,'x-file-name':encodeURIComponent(file.name)},body:file});
   state.items=data.media||[];saved+=1;
  }
  state.message=`${saved} 个文件已保存`;
  // 拍过照的这一天也算「有东西要确认」：进度里把它算进来。
  if(!memoOf(date))await mutate('POST',null,{name:MEMO_NAME,quantity:1,packed:false,date,note:'',carrier:'',memo:true});
 }catch(caught){state.message=`已保存 ${saved} 个文件；${caught.message}`;}
 finally{memoBusy.delete(date);paint();}
}
async function removeMemoMedia(date,mediaId){
 if(!plan||!date)return;
 const state=memoMediaState(date);
 memoBusy.add(date);state.message='正在删除…';paint();
 try{const data=await api('/api/plans/'+plan.id+'/days/'+date+'/media/'+mediaId,{method:'DELETE'});state.items=data.media||[];state.message='附件已删除';}
 catch(caught){state.message=caught.message;}
 finally{memoBusy.delete(date);paint();}
}

 /* 清点时删一样东西，最常见的原因就是「已经装进包了」「这次不带」——
    这两种都可能是手滑。删掉之后给一句能点回来的话，比让人重新加一遍便宜得多。 */
 async function removeItem(id){
  const item=items.find(entry=>entry.id===id);
  if(!item)return;
  const keep={name:item.name,quantity:item.quantity,date:item.date,note:item.note,carrier:item.carrier};
  await mutate('DELETE',item);
  if(plan&&!items.some(entry=>entry.id===id))
   toast(`把「${keep.name}」去掉了 · 点一下放回来`,'ok',{onTap:()=>mutate('POST',null,{...keep,packed:false})});
 }

 /* 左滑露出一枚「删除」：一行两层，上面那层跟着手指走，下面那层等在那儿。
     只在横向动得比纵向明显时才接管，否则手机上的上下滚会被吃掉。 */
 const OPEN_X=-86;
 let swipeRow=null,drag=null,suppressUntil=0;
 function openSwipe(row){
  if(swipeRow&&swipeRow!==row){swipeRow.style.transform='';swipeRow.parentElement.classList.remove('is-open');}
  swipeRow=row;row.style.transform=`translateX(${OPEN_X}px)`;row.parentElement.classList.add('is-open');
 }
 function closeSwipe(){
  if(!swipeRow)return;
  swipeRow.style.transform='';swipeRow.parentElement.classList.remove('is-open');swipeRow=null;
 }
 function bindSwipe(){
  document.addEventListener('pointerdown',event=>{
   if(pending||event.button!==undefined&&event.button!==0)return;
   const row=event.target.closest?.('.wb-pack-row');
   if(!row)return;
   drag={row,x:event.clientX,y:event.clientY,base:row===swipeRow?OPEN_X:0,on:false,dx:0};
  },true);
  document.addEventListener('pointermove',event=>{
   if(!drag)return;
   const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
   if(!drag.on){
    // 先看是不是在上下滚：纵向先动起来就整条放弃，别抢滚动。
    if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){drag=null;return;}
    if(Math.abs(dx)<10||Math.abs(dx)<=Math.abs(dy))return;
    drag.on=true;drag.x=event.clientX;drag.row.classList.add('is-swiping');
   }
   drag.dx=Math.min(0,Math.max(OPEN_X,event.clientX-drag.x+drag.base));
   drag.row.style.transform=`translateX(${drag.dx}px)`;
  });
  const finish=()=>{
   if(!drag)return;
   const done=drag;drag=null;
   if(!done.on)return;
   done.row.classList.remove('is-swiping');
   suppressUntil=Date.now()+320;
   if(done.dx<=OPEN_X/2)openSwipe(done.row);else closeSwipe();
  };
  document.addEventListener('pointerup',finish);
  document.addEventListener('pointercancel',finish);
  // 滑完那一下浏览器还会补一个 click：不拦住就会顺手把勾选也改了。
  document.addEventListener('click',event=>{
   if(Date.now()<suppressUntil&&!event.target.closest?.('.wb-pack-del')){event.preventDefault();event.stopPropagation();return;}
   if(swipeRow&&!event.target.closest?.('.wb-pack-row'))closeSwipe();
  },true);
 }

/* 底栏那条只在「要拦一下」的时候出现：还差几件、照样进、或者先回去收拾。
   勾最后一件的时候它会自己变成「都装好了 · 进旅途」——不用退出再点一次底栏那枚按钮。 */
function paintGate(){
  const foot=dialog?.querySelector('.wb-pack-foot');if(!foot)return;
  if(!gate){if(!foot.hidden){foot.hidden=true;foot.innerHTML='';}return;}
  const {reviewed,total}=counts();
  const left=total-reviewed;
  const html=`<p role="status"><strong>本次已复核 ${reviewed} / ${total}</strong><small>只补记勾选项，跳过会保留原记录</small></p><div><button type="button" data-pack-later>回去收拾</button><button type="button" class="primary" data-pack-go>${left?'照样进旅途':'进旅途'}</button></div>`;
  if(foot.dataset.sig===html&&!foot.hidden)return;
  foot.dataset.sig=html;foot.hidden=false;foot.innerHTML=html;
}

/* 本次只补记勾选项。要改回未带，在日常清单中明确取消。
   中途「回去收拾」不写 —— 库里还是原来的样子，不会把昨天装好的全清掉。
   一件写不进去不影响其余的，也不挡进旅途。 */
async function finishChecklist(){
  const id=plan?.id;if(!id)return;
  const todo=realItems().filter(item=>!item.packed&&checked.has(item.id));
  /* 备注单独写入，同一条仅更新一次。 */
  const memoCheck=days.filter(memoCounted).map(date=>({date,item:memoOf(date),on:checked.has(memoOf(date)?.id||memoKey(date))}))
    .filter(({item,on})=>on&&!item?.packed);
  checked=new Set();
  for(const item of todo){
    if(plan?.id!==id)return;
    try{
      const result=await api(`/api/plans/${id}/packing/${item.id}`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({...item,packed:true,version:item.version})});
      if(plan?.id===id&&result?.items)items=result.items;
    }catch{/* 这一件没写进去，接着写下一件 */}
  }
  for(const {date,item,on} of memoCheck){
    if(plan?.id!==id)return;
    try{
      const result=item
        ?await api(`/api/plans/${id}/packing/${item.id}`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({...item,packed:on,version:item.version})})
        :await api(`/api/plans/${id}/packing`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:MEMO_NAME,quantity:1,packed:on,date,note:'',carrier:'',memo:true})});
      if(plan?.id===id&&result?.items)items=result.items;
    }catch{/* 同上：写不进去也不挡进旅途 */}
  }
  if(plan?.id===id)paint();
}

// 关掉就等于放弃这次清点：勾过的全丢，面板上那个「已装好几件」要退回库里的数，
// 否则「回去收拾」之后标题行会停在一个这一趟并不存在的进度上。
function close(){closeSwipe();if(dialog?.open)dialog.close();editing=null;gate=null;hint='';checked=new Set();void flushMemos(memoSession);paintGate();paint();}

// 换行程就整份重来，避免把上一趟的清单显示在这一趟上。
function bind(next,ws){
  if(!next)return false;
  if(loadedFor&&loadedFor!==next.id){items=[];loaded=false;loadedFor=null;checked=new Set();}
  const changed=plan?.id!==next.id;
  scheduledDays=next.runTouched?[]:(ws?.days||[]);
  plan=next;dayRows=(ws?.days||[]).map(day=>({date:day.date,note:day.note||''}));days=dayRows.map(day=>day.date);
  if(changed){
    const previous=memoSession;
    memoSession=sessionFor(next,dayRows);
    if(previous){
      if(Object.keys(previous.drafts).length)void flushMemos(previous);
      else memoSessions.delete(previous.id);
    }
    if(Object.keys(memoSession.drafts).length)scheduleMemos(memoSession);
    memoOpen=new Set();memoMedia=new Map();memoBusy=new Set();error='';
  }else if(next.version>=memoSession.version){memoSession.version=next.version;memoSession.dates=new Set(days);}
  companions=next.request?.companions||[];
  return changed;
}

function open(next,ws,opts={}){
  bind(next,ws);
  editing=null;gate=opts.gate||null;hint=opts.hint||'';
  // 进旅途这一次从「都没勾」开始 —— 就是要他一件件点一遍才记得住。
  if(gate)checked=new Set();
  ensure();
  if(!dialog.open)dialog.showModal();
  body.scrollTop=0;paint();
  paintGate();
  load();
}

 /* 只同步进度、不打开弹窗：面板标题行那个入口要随时显示「已装好几件」，
    关闭弹窗之后仍然看得见，否则勾完就没了下文。load() 自带缓存，重复调用不重复请求。 */
 function sync(next,ws){
  const changed=bind(next,ws);
  // 同一次行程只自动尝试一次：接口坏了不该被每次重绘（备注每 800ms 存一次）反复打。
  if(!changed&&(loaded||triedFor===plan?.id))return;
  triedFor=plan?.id||null;
  paint();load();
 }

 /* 进旅途前问一句「齐了没有」：没读过就等它读完；读不回来（接口坏了）当成齐了放行 ——
    提醒是提醒，不能变成路障。 */
 async function summary(){
  if(!plan)return {loaded:false,total:0,packed:0,left:0};
  if(!loaded||loadedFor!==plan.id)await load();
  const {packed,total}=counts();
  return {loaded,total,packed,left:total-packed};
 }

 return {open,sync,close,summary,refresh:()=>{if(dialog?.open)load(true);}};
}
