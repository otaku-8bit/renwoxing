import {uiIcon} from './navigation.js';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {CONTACT_TYPES} from '/contact-types.js';
/* 形象就是关系。六个固定类型和「创建联系人」那个下拉共用一份
   （lib/contact-types.js），选了哪个形象，kind / relation 一起定下来 ——
   编辑档案里不再有第二个「关系」输入框：同一件事填两遍，迟早填岔。
   「群体」也是这六个里的一个，所以「一个人 / 一群人」那对单选一并去掉，
   两条轴切同一件事，就会选岔（选了「一个人」又点「群体」形象）。 */
const TYPES=CONTACT_TYPES.filter(type=>!type.temp);
const typeOf=icon=>TYPES.find(type=>type.icon===icon)||TYPES[TYPES.length-1];
/* 卡片和详情上那行小字，一律取固定类型的名字，不读档案里那行自由文本：
   旧档案可能写着「好友」「大学室友」，那跟形象对不上 ——
   卡片说「好友」、编辑里选中的却是「朋友」，人会以为自己点错了。
   具体的相处背景写在「关于这段关系」里。 */
const relationText=p=>typeOf(p?.icon).label;
/* 「关于这段关系」原来分成两个框：长的那段（description），
   和一行 60 字的「相处补充」（familiarity）。两个框问的是同一件事，
   现在只留长的那一个，旧档案里那 60 字接在后面显示，不会被藏掉。 */
const noteOf=p=>{
 const long=String(p?.description||'').trim(),short=String(p?.familiarity||'').trim();
 if(!short||long.includes(short))return long;
 return [long,short].filter(Boolean).join('\n\n');
};
const shapes={partner:'<path d="M32 18c-9-10-20 5 0 16 20-11 9-26 0-16Z"/>',friend:'<circle cx="23" cy="24" r="7"/><circle cx="43" cy="26" r="6"/><path d="M10 49c0-18 26-18 26 0m0-12c10-4 19 2 19 12"/>',family:'<path d="m10 30 22-18 22 18M17 29v23h30V29M27 52V38h10v14"/>',colleague:'<rect x="12" y="26" width="40" height="26" rx="6"/><path d="M24 26v-8h16v8M12 36c12 7 28 7 40 0m-20-1v8"/>',group:'<circle cx="32" cy="21" r="7"/><circle cx="13" cy="29" r="5"/><circle cx="51" cy="29" r="5"/><path d="M19 51v-5c0-16 26-16 26 0v5M5 49c0-9 4-13 11-12m32 0c7-1 11 3 11 12"/>',person:'<circle cx="32" cy="23" r="9"/><path d="M15 52v-4c0-21 34-21 34 0v4"/>'};
const art=icon=>`<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[icon]||shapes.person}</svg>`;
const avatar=p=>`<span class="rel-avatar rel-${p.icon||'person'}">${p.avatar?`<img src="${escape(p.avatar)}" alt="">`:art(p.icon)}</span>`;
let draftCreationId=null,items=[],current=null,draft=null,busy=false,uploadVersion=0,uploading=false,loadVersion=0,pendingId=null,editInitial=null;
const box=()=>document.getElementById('relationships-area');
// Opened from the personal page: jump straight to one archive once it is loaded.
const createProfile=Symbol('new');
export function requestRelationship(id){pendingId=id||null;}
export function requestNewRelationship(){pendingId=createProfile;}
export {art,avatar};
async function request(url,options){const r=await fetch(url,options),b=await r.json();if(!r.ok)throw Error(b.error||'保存失败');return b;}
export async function openRelationships(){
 if(busy||draft)return;const version=++loadVersion;
 box().innerHTML='<p class="rel-muted" role="status">正在读取关系档案…</p>';
 try{const data=await request('/api/relationships');if(version!==loadVersion)return;
 const requested=pendingId;pendingId=null;
 if(box().hidden)return;
 items=data.items;list();
 if(requested===createProfile){edit();focusControl('h1');return;}
 const target=requested&&items.find(p=>p.id===requested);
 if(target){detail(target);focusControl('h1');}
 }catch(e){if(version!==loadVersion)return;pendingId=null;box().innerHTML=`<p role="alert">${escape(e.message)}</p><button data-rel="reload">重试</button>`;}
}
function list(){uploadVersion++;uploading=false;current=null;draft=null;editInitial=null;box().innerHTML=`<div class="rel-heading"><div><h1>关系档案</h1></div>${items.length?'<button class="primary" data-rel="create">' + uiIcon('add') + '新建档案</button>':''}</div>${items.length?`<div class="rel-grid">${items.map(p=>`<button class="rel-card" data-rel="open" data-id="${escape(p.id)}">${avatar(p)}<span class="rel-card-copy"><small>${escape(relationText(p))}</small><strong>${escape(p.name)}</strong><small class="rel-card-trips" data-rel-trips="${p.id}" hidden></small><span>${escape(noteOf(p)||p.likes||'')}</span></span><span aria-hidden="true">${uiIcon('forward')}</span></button>`).join('')}</div>`:`<div class="rel-empty">${avatar({icon:'friend'})}<h2>还没有同行人</h2><button class="primary" data-rel="create">新建档案</button></div>`}`;document.dispatchEvent(new CustomEvent('rel:list'));}
function detail(p){uploadVersion++;uploading=false;current=p;draft=null;const note=noteOf(p);box().innerHTML=`<article class="rel-detail"><div class="rel-detail-head"><button type="button" class="rel-photo-shortcut" data-rel="photo" aria-label="${p.avatar?'更换照片':'上传照片'}">${avatar(p)}<span aria-hidden="true">${uiIcon('camera')}</span></button><div><p class="rel-eyebrow">${escape(relationText(p))}</p><h1 tabindex="-1">${escape(p.name)}</h1></div><button data-rel="edit">编辑</button></div>${p.kind==='group'&&p.count?`<p class="rel-muted">约 ${escape(String(p.count))} 人</p>`:''}<div id="rel-digest" class="rel-digest" aria-live="polite"></div>${p.likes||p.avoid?`<div class="rel-facts">${[['喜欢',p.likes],['避开',p.avoid]].filter(([,value])=>value).map(([label,value])=>`<div><small>${label}</small><p>${escape(value)}</p></div>`).join('')}</div>`:''}${note?`<details class="rel-description"><summary>${uiIcon('forward','ui-disclosure')}${p.kind==='group'?'关于这群人':'关于我们'}</summary><p>${escape(note)}</p></details>`:''}</article><section class="rel-footprints" aria-label="一起去过的地方"><div class="rel-footprints-head"><div><h2>一起去过的地方</h2></div><button type="button" data-past-with="${escape(p.id)}" data-name="${escape(p.name)}">同行行程${uiIcon('forward')}</button></div><div id="rel-footprint-content" aria-live="polite">正在整理共同足迹…</div></section><div class="rel-danger"><button type="button" class="text-link" data-rel="delete">删除这份档案</button><p class="form-message" id="rel-message" role="status"></p></div>`;loadFootprints(p);document.dispatchEvent(new CustomEvent('rel:detail',{detail:{id:p.id}}));}
/* 「群体」是六个形象里的一个：大概人数 / 相处补充跟着形象走，
   不再靠一对额外的单选。 */
function applyKind(){
 const group=draft?.kind==='group';
 const groupField=box().querySelector('[data-group-field]'),count=box().querySelector('[name=count]');
 if(groupField)groupField.hidden=!group;
 if(count)count.disabled=!group;
}
function edit(p={kind:'person',icon:'friend'}){
 /* 进来就先归一：档案里的 icon / kind / relation 以形象为准，
    旧档案那行自由文本（「好友」）在这一步换成固定类型的名字，
    保存时也就跟着统一了 —— 不点形象直接存，也不会留下两套说法。 */
 const picked=typeOf(p.icon);
 draftCreationId=!p.id&&globalThis.crypto?.randomUUID?.();
 // Compare against the exact values shown after normalising legacy notes.
 editInitial=JSON.stringify({name:String(p.name??''),likes:String(p.likes??''),avoid:String(p.avoid??''),description:noteOf(p),count:picked.kind==='group'?String(p.count??''):'',icon:picked.icon,avatar:String(p.avatar??'')});
 draft={...p,icon:picked.icon,kind:picked.kind,relation:picked.relation,description:noteOf(p),familiarity:"",memories:structuredClone(p.memories||[])};uploadVersion++;uploading=false;box().innerHTML=`
 <form id="rel-form" class="rel-form" aria-labelledby="relationship-editor-title">
  <h1 class="rel-editor-title" tabindex="-1" id="relationship-editor-title">${p.id?'编辑档案':'认识一下'}</h1>
  <div class="rel-avatar-editor">
   <div id="rel-avatar-preview">${avatar(p)}</div>
   <div class="rel-photo-tools">
    <label class="rel-upload">上传照片<input type="file" id="rel-upload" accept="image/png,image/jpeg,image/webp" aria-describedby="rel-photo-tip"></label>
    <button type="button" class="text-link" data-rel="reset-avatar" ${p.avatar?'':'hidden'}>恢复默认</button>
    <p id="rel-photo-tip" class="rel-muted rel-small">居中裁成方形 · 最大 8 MB</p>
   </div>
  </div>
  <label class="rel-name">名称<input name="name" maxlength="60" required value="${escape(p.name)}" placeholder="昵称或群体名称" autocomplete="off"></label>
  <div class="rel-icon-options" role="group" aria-label="关系">
   ${TYPES.map(type=>`<button type="button" data-rel="icon" data-icon="${type.icon}" aria-pressed="${picked.icon===type.icon}">${art(type.icon)}<span>${type.label}</span></button>`).join('')}
  </div>
  <label data-group-field ${picked.kind==='person'?'hidden':''}>大概人数<input name="count" type="number" inputmode="numeric" min="1" max="1000" ${picked.kind==='person'?'disabled':''} placeholder="选填" value="${escape(p.count)}"></label>
  <details class="rel-note"><summary class="rel-note-head"><span class="rel-note-title">补充更多信息</span><span>选填</span>${uiIcon('forward','ui-disclosure')}</summary><label class="rel-note-row"><span>喜欢</span><textarea name="likes" rows="1" maxlength="500" placeholder="慢慢逛、喜欢咖啡馆…">${escape(p.likes)}</textarea></label><label class="rel-note-row"><span>避开</span><textarea name="avoid" rows="1" maxlength="500" placeholder="太辣、不能走太久…">${escape(p.avoid)}</textarea></label><label class="rel-note-story"><span>关于这段关系</span><textarea name="description" maxlength="3000" rows="3" placeholder="想记住的事，都可以写在这里…">${escape(draft.description)}</textarea></label></details><p id="rel-message" role="status"></p><div class="rel-actions"><button type="button" data-rel="cancel">取消</button><button class="primary" type="submit">保存档案</button></div></form>`;
 box().querySelectorAll('.rel-note-row textarea').forEach(fitRelText);
}
function fitRelText(el){el.style.height='auto';el.style.height=Math.max(28,el.scrollHeight)+'px';}
function hasUnsavedRelationship(){
 if(!draft||editInitial===null)return false;
 if(uploading)return true;
 const form=box().querySelector('#rel-form');if(!form)return false;
 const data=new FormData(form),read=name=>String(data.get(name)??'');
 return JSON.stringify({name:read('name'),likes:read('likes'),avoid:read('avoid'),description:read('description'),count:read('count'),icon:draft.icon,avatar:String(draft.avatar??'')})!==editInitial;
}
export function leaveRelationshipEditor(){
 if(!draft)return true;
 if(busy)return false;
 if(hasUnsavedRelationship()&&!window.confirm('有未保存的修改，确定放弃吗？'))return false;
 uploadVersion++;uploading=false;draft=null;editInitial=null;
 return true;
}
const focusControl=selector=>{
 const el=box().querySelector?.(selector);if(!el)return;
 if(selector==='h1'){window.scrollTo?.({top:0,behavior:'instant'});el.focus?.({preventScroll:true});}
 else el.focus?.();
};
function refreshRelationshipAvatar(){
 document.getElementById('rel-avatar-preview').innerHTML=avatar(draft);
 const reset=box().querySelector?.('[data-rel="reset-avatar"]');
 if(reset)reset.hidden=!draft.avatar;
}
function cancelRelationshipEdit(){
 if(!leaveRelationshipEditor())return;
 if(current){detail(current);focusControl('[data-rel="edit"]');}
 else{list();focusControl('[data-rel="create"]');}
}
document.addEventListener('input',e=>{if(e.target.matches?.('#rel-form .rel-note-row textarea'))fitRelText(e.target);});
// Closed details have no layout; resize again once the section becomes visible.
document.addEventListener('toggle',e=>{if(e.target.matches?.('#rel-form .rel-note')&&e.target.open)e.target.querySelectorAll('.rel-note-row textarea').forEach(fitRelText);},true);
document.addEventListener('click',e=>{const b=e.target.closest('[data-rel]');if(!b||busy)return;const action=b.dataset.rel;if(action==='reload')openRelationships();if(action==='list'){
 const id=current?.id;list();Array.from(box().querySelectorAll('[data-rel="open"]')).find(card=>card.dataset.id===id)?.focus();
 }if(action==='photo'&&current){
   edit(current);
   document.getElementById('rel-upload').click();
   return;
 }if(action==='create'){edit();focusControl('h1');}if(action==='open'){detail(items.find(p=>p.id===b.dataset.id));focusControl('h1');}if(action==='edit'){edit(current);focusControl('h1');}if(action==='cancel')cancelRelationshipEdit();if(action==='delete'&&current)removeRelationship(current);if(['icon','reset-avatar'].includes(action)&&draft){if(action==='reset-avatar'){uploadVersion++;uploading=false;box().querySelector('[type=submit]').disabled=false;draft.avatar='';const message=document.getElementById('rel-message');if(message)message.textContent='';}else{const picked=typeOf(b.dataset.icon);draft.icon=picked.icon;draft.kind=picked.kind;draft.relation=picked.relation;applyKind();}refreshRelationshipAvatar();box().querySelectorAll('[data-icon]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.icon===(draft.icon||'person'))));}});
document.addEventListener('change',async e=>{if(e.target.id!=='rel-upload')return;const file=e.target.files[0];if(!file)return;const version=++uploadVersion;const message=document.getElementById('rel-message');const submit=box().querySelector('[type=submit]');uploading=true;submit.disabled=true;message.textContent='正在处理图片…';try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8000000)throw Error('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片');const bitmap=await createImageBitmap(file).catch(()=>{throw Error('这张图片读不出来，请换一张');});if(version!==uploadVersion||!draft){bitmap.close();return;}const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const side=Math.min(bitmap.width,bitmap.height);canvas.getContext('2d').drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);bitmap.close();draft.avatar=canvas.toDataURL('image/webp',0.85);refreshRelationshipAvatar();message.textContent='图片已准备好，保存档案后生效';}catch(error){if(version===uploadVersion)message.textContent=error.message||'图片无法使用，请换一张';}finally{if(version===uploadVersion){uploading=false;submit.disabled=false;}e.target.value='';}});
document.addEventListener('submit',async e=>{if(e.target.id!=='rel-form')return;e.preventDefault();if(busy||uploading)return;const data={...draft,...Object.fromEntries(new FormData(e.target))};busy=true;const button=e.target.querySelector('[type=submit]');button.disabled=true;try{const saved=await request('/api/relationships'+(data.id?'/'+data.id:''),{method:data.id?'PUT':'POST',headers:{'content-type':'application/json',...(draftCreationId?{'x-rwx-create-id':draftCreationId}:{})},body:JSON.stringify(data)});items=items.filter(p=>p.id!==saved.id);items.unshift(saved);detail(saved);focusControl('h1');}catch(error){document.getElementById('rel-message').textContent=error.message;}finally{busy=false;button.disabled=false;}});

/* 删档案。先问一句：这条删了不能恢复，而人点它的地方就在档案正下方。
   行程那边记的是同行人快照（名字存了一份），所以「一起去过的地方」
   不会因为删档案而消失，写清楚，免得人以为行程跟着没了。 */
async function removeRelationship(p){
 if(busy)return;
 if(!window.confirm(`删除「${p.name}」？\n档案里记下的都一起删掉，不能恢复。\n已经记下的同行行程和一起去过的地方不受影响。`))return;
 busy=true;
 try{await request('/api/relationships/'+encodeURIComponent(p.id),{method:'DELETE'});items=items.filter(x=>x.id!==p.id);current=null;list();}
 catch(error){const m=document.getElementById('rel-message');if(m)m.textContent=error.message;}
 finally{busy=false;}
}

const pin=uiIcon('place');
async function loadFootprints(p){
 const target=document.getElementById('rel-footprint-content');
 try{const result=await request('/api/relationships/'+p.id+'/footprints');if(current?.id!==p.id||draft||!target.isConnected)return;
 target.innerHTML=`${result.places.length?`<p class="rel-footprint-summary">${result.places.length} 个地点 · ${result.checkinCount} 次行程到访</p>`:''}${result.places.length?`<div class="rel-place-grid">${result.places.map(place=>`<article class="rel-place"><div class="rel-place-heading">${pin}<div><h3>${escape(place.name)}</h3><p>${escape(place.city||'未填写城市')} · ${place.count} 条共同记录</p></div></div><details><summary>${uiIcon('forward','ui-disclosure')}${place.lastDate?escape(place.lastDate)+' 最近记录':'日期未填写'} · 查看经历</summary>${place.visits.map(v=>`<div class="rel-visit"><div class="rel-visit-meta"><span>${v.source==='manual'?'手动补录':v.sample?'演示行程到访':'行程到访'}${v.source==='manual'?(v.reference==='amap'?' · 已选地图地点':' · 文字记录'):''}</span><span>${escape(v.date||'日期未填写')}</span></div>${v.note?`<p class="rel-visit-note">${escape(v.note)}</p>`:''}${v.media.length?`<div class="rel-visit-media">${v.media.slice(0,4).map(m=>m.kind==='image'?`<a href="/api/media/${escape(m.id)}" target="_blank" rel="noopener" aria-label="查看留念照片"><img src="/api/media/${escape(m.id)}" alt="共同出行留念" loading="lazy"></a>`:`<a href="/api/media/${escape(m.id)}" target="_blank" rel="noopener">查看视频</a>`).join('')}</div>`:''}${v.planId?`<button type="button" class="text-link" data-open-plan="${escape(v.planId)}">查看这次行程${uiIcon('forward')}</button>`:''}${v.legacy?'<small class="rel-muted">同行信息来自原行程名单</small>':''}</div>`).join('')}</details></article>`).join('')}</div>`:'<div class="rel-footprint-empty"><p>还没有一起留下的足迹</p></div>'}`;
 }catch{if(current?.id===p.id&&!draft&&target.isConnected)target.innerHTML='<p>共同足迹暂时未能读取。</p><button data-memory-retry>重新读取</button>';}
}
/* 足迹读取失败时那枚「重新读取」还在（loadFootprints 的 catch 里生成）。 */
document.addEventListener('click',e=>{if(!e.target.closest('[data-memory-retry]')||!current)return;loadFootprints(current);});
