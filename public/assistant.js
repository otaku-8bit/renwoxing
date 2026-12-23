import {uiIcon,uiName,sendShortcut} from './navigation.js';
import {renderWeatherCard} from './weather-card.js';
import {marked} from '/vendor/marked.js';
import DOMPurify from '/vendor/purify.js';
import {tripDates} from './trip.js';
import {lockLevel} from '/anchors.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=body=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const safeURL=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
const markdown=text=>DOMPurify.sanitize(marked.parse(String(text??''),{breaks:true,gfm:true}),{ALLOWED_TAGS:['p','br','strong','em','del','h1','h2','h3','h4','ul','ol','li','blockquote','pre','code','a','table','thead','tbody','tr','th','td','hr'],ALLOWED_ATTR:['href','title'],ALLOW_DATA_ATTR:false}).replace(/<a /g,'<a target="_blank" rel="noopener noreferrer" ');
const routeMark=uiIcon('trips');
/* 来源行印的是这篇文章自己的发布时间（北京时间），不是我们查到它的时刻。
   同一轮查到的十六篇帖子不可能是同一分钟发出的，印成一行一模一样的时间只会误导。
   拿不到发布时间就不印 —— 宁可空着，也不能拿查询时间冒充发布时间。 */
const sourceTime=value=>{
 if(!value)return '';
 const d=new Date(value);if(Number.isNaN(d.getTime()))return '';
 const p=Object.fromEntries(new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(d).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute;
};
const closeMark=uiIcon('close');
const pinMark=uiIcon('place');
const calendarMark=uiIcon('time');
/* 草稿里「挂在上一站旁边」的打卡点：缩进一格、写一句它挂在谁旁边。
   顺序在生成草稿时就钉住了（lib/agent/tools.js 的 tuckUnder），这里只是把它显出来 ——
   不然连着两处挨得很近，看着像同一条街被排了两次。 */
const besideTag=(place,list)=>{
 const at=Array.isArray(list)?list.findIndex(x=>x?.id===place?.nearPlaceId):-1;
 if(at<0)return {cls:'',text:''};
 const host=String(list[at].name??'').replace(/^示例·/,'');
 const meters=Math.round(Number(place.nearMeters));
 return {cls:' class="is-beside"',text:`<i class="ai-beside">挂在第 ${at+1} 站「${esc(host)}」旁${Number.isFinite(meters)?` · 约 ${meters} 米`:''}</i>`};
};
const assistantMark=uiIcon('assistant');
const peopleMark=uiIcon('people');
const composeMark=uiIcon('compose');
export function createAssistant({api,onApply}){
 const dialog=document.createElement('dialog');dialog.className='ai-dialog';dialog.setAttribute('aria-labelledby','ai-title');document.body.append(dialog);
 let plan=null,session=null,config=null,pollTimer=null,viewToken=0,referenceBusy=false,referenceView=null,profileCatalog=[],readOnly=false;
 /* 「只取其中一天」的临时状态：面板开没开、选了哪天、单独存的时候落到哪一天。
     不放进 session —— 它只是界面上的选择，刷新一次就该回到默认。 */
 let scopeOpen=false,scopeDate=null,scopeTarget='';
 const dayLabel=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));return m?`${Number(m[2])}月${Number(m[3])}日`:String(value||'');};
 const $=s=>dialog.querySelector(s);
 let activeDate='',openedDate='',settingsReturn=false;
 const cachedDraft=new Map();
 const draftKey=()=>session&&plan?'rwx.ai.text.v1.'+plan.id+'.'+session.id:null;
 function draftFor(key=draftKey()){
  if(!key)return null;
  if(cachedDraft.has(key))return cachedDraft.get(key);
  try{return JSON.parse(sessionStorage.getItem(key))||null;}catch{return null;}
 }
 function storeDraft(key,value){
  if(!key)return;
  if(!value?.text)cachedDraft.delete(key);else cachedDraft.set(key,value);
  try{if(!value?.text)sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify(value));}catch{}
 }
 function saveText(requestId){
  const field=$('#ai-message');if(!field||!session)return;
  storeDraft(draftKey(),{text:field.value,openedDate,activeDate,requestId});
 }
 function fitText(field){
  field.style.height='auto';
  field.style.height=Math.min(132,field.scrollHeight+field.offsetHeight-field.clientHeight)+'px';
 }
 function restoreText(){
  const draft=draftFor(),field=$('#ai-message');
  if(!draft||typeof draft.text!=='string'||!field)return;
  if(draft.requestId&&session.lastCompletedRequest===draft.requestId){storeDraft(draftKey(),null);return;}
  field.value=draft.text;
  if(draft.openedDate===openedDate&&(!draft.activeDate||tripDates(plan.request).includes(draft.activeDate)))activeDate=draft.activeDate||'';
  fitText(field);
 }
 function rangeText(dates){
  const first=dates[0],last=dates.at(-1);
  if(dates.length<2)return dayLabel(first);
  if(plan.request.dateMode==='flexible')return dates.length>2?'跳选 '+dates.length+' 天':dates.map(dayLabel).join('、');
  return first.slice(0,7)===last.slice(0,7)?dayLabel(first).replace('日','')+'–'+Number(last.slice(-2))+'日':dayLabel(first)+'–'+dayLabel(last);
 }
 function showScope(){
  const el=$('[data-ai-date]');if(!el)return;
  el.value=activeDate;
  const label=el.previousElementSibling;
  label.textContent=activeDate?'正在看 '+dayLabel(activeDate):'整趟行程';
  el.setAttribute('aria-label','提问范围，'+label.textContent);
 }
 function contextRange(){
  const dates=tripDates(plan.request);
  const caption=esc(rangeText(dates));
  if(dates.length<2)return `<span>${calendarMark}${caption}</span>`;
  const choices=dates.map(d=>`<option value="${esc(d)}">${esc(dayLabel(d))}</option>`).join('');
  return `<label class="ai-date-scope"><span>${caption}</span><strong></strong><select data-ai-date><option value="">整趟行程</option>${choices}</select>${uiIcon('down')}</label>`;
 }
 function modelNotice(){
  if(config.ready)return '';
  const provider=config.providers?.find(p=>p.id===config.provider);
  const missing=[!config.configured.apiKey&&'模型密钥',!config.baseURL&&!provider?.baseURL&&'接口地址',!config.model&&!provider?.models?.length&&'模型名称'].filter(Boolean);
  return `<div class="ai-missing"><span>${missing.length?'请填写'+missing.join('、'):'尚未连接模型'}</span><button type="button" data-ai-configure>去设置${uiIcon('forward')}</button></div>`;
 }
 function returnToQuestion(){
  settingsReturn=false;return open(plan,{readOnly,date:openedDate,refocus:true});
 }

 function shell(title,body,chatMode=false,actions=''){dialog.classList.toggle('is-chat',chatMode);dialog.classList.toggle('is-settings',title===uiName('settings'));dialog.innerHTML=`<header class="ai-header"><div class="ai-heading">${chatMode?`<span class="ai-brand-mark">${assistantMark}</span>`:''}<h2 id="ai-title">${title}</h2></div>${actions}<button type="button" data-ai-close data-ui-dismiss aria-label="关闭${title}">${closeMark}</button></header>${body}<p class="ai-status" role="status"></p>`;if(!dialog.open)dialog.showModal();watchViewport(chatMode);}
 /* 浏览器键盘可能只改变可见高度。页面已经跟着缩短时，底部偏移自然为零。 */
 let viewport;
 function fitViewport(){
  if(!viewport||!dialog.open)return;
  const z=viewport.scale||1;
  const height=z>1.01?window.innerHeight:viewport.height;
  const bottom=z>1.01?0:Math.max(0,window.innerHeight-height-viewport.offsetTop);
  dialog.style.setProperty('--chat-visible',Math.floor(height)+'px');
  dialog.style.setProperty('--chat-bottom',Math.ceil(bottom)+'px');
  dialog.classList.toggle('is-compact',height<520);
  dialog.classList.toggle('ai-short',height<380);
  dialog.style.setProperty('--ai-greeting-display',height<348?'none':'flex');
 }
 function watchViewport(active){
  if(viewport){
   viewport.removeEventListener('resize',fitViewport);
   viewport.removeEventListener('scroll',fitViewport);
   window.removeEventListener('resize',fitViewport);
   viewport=null;
   dialog.style.removeProperty('--chat-visible');
   dialog.style.removeProperty('--chat-bottom');
   dialog.style.removeProperty('--ai-greeting-display');
   dialog.classList.remove('is-compact','ai-short');
  }
  if(!active||typeof window==='undefined'||!window.visualViewport)return;
  viewport=window.visualViewport;
  viewport.addEventListener('resize',fitViewport);
  viewport.addEventListener('scroll',fitViewport);
  window.addEventListener('resize',fitViewport);
  fitViewport();
 }
 const status=(message,error=false)=>{const el=$('.ai-status');if(el){el.textContent=message;el.classList.toggle('error',error);}};
/* 第三个参数是「这东西去哪儿弄」的一行说明。第一次用的人卡在这一步：
   光有输入框，不知道该去哪个平台、选哪种 Key，写错了只看到一句「连接失败」。 */
 function secret(name,label,hint=''){return `<label>${label}<input type="password" name="${name}" autocomplete="new-password" placeholder="${config.configured[name]?'已配置，留空保留':'填写密钥'}"></label>${hint?`<p>${hint}</p>`:''}${config.configured[name]?`<label class="ai-check"><input type="checkbox" name="clearSecrets" value="${name}">清除已保存的${label}</label>`:''}`;}
/* 「填了到底能不能用」写在设置页里 —— 上一次坏就坏在这：界面一句不吭，
   只能去别处试才知道没成。这里问的是真实调用的那个接口，不是「有没有存过值」。 */
 function checkMapState(){
  const el=$('[data-map-state]');if(!el)return;
  el.classList.remove('is-bad');
  api('/api/map-check').then(result=>{
   const node=$('[data-map-state]');if(node!==el)return;
   const empty=/还没有填/.test(String(result.reason||''));
   node.textContent=result.ok?'地图已连上。':empty?'还没有填 Key，填上就能用。':`地图用不了：${result.reason}`;
   node.classList.toggle('is-bad',!result.ok&&!empty);
  }).catch(()=>{const node=$('[data-map-state]');if(node===el)node.textContent='读不到地图状态，稍后再看。';});
 }
 /* 模型服务这一块是可以整块换掉的：换一家，地址、模型名、Key 的提示都要跟着换。
   不换就别扭 —— 拿着上一家的地址配这一家的 Key，报出来只有「模型不存在」。 */
 function providerBlock(id){
  const meta=config.providers.find(p=>p.id===id)||config.providers[0];
  const active=meta.id===config.provider;
  const hasKey=Boolean(config.configuredKeys?.[meta.id]||(active&&config.configured.apiKey));
  const tabs=config.providers.map(p=>`<button type="button" class="ai-provider" data-ai-provider="${p.id}" title="${esc(p.name)}" aria-label="${esc(p.name)}" aria-pressed="${p.id===meta.id}">${esc(p.name.split(' · ')[0])}</button>`).join('');
  const models=meta.models.map(m=>`<option value="${esc(m)}"></option>`).join('');
  /* 自定义那一家没有默认地址：把现在在用的地址留着当起点，比清空好改。 */
  const baseURL=(active&&config.baseURL)||meta.baseURL||(meta.id==='custom'?config.baseURL:'');
  const model=(active&&config.model)||meta.models[0]||(meta.id==='custom'?config.model:'');
  return `<div class="ai-providers" role="group" aria-label="模型服务商">${tabs}</div><p class="ai-provider-hint">${esc(meta.hint)}${meta.href?` <a href="${meta.href}" target="_blank" rel="noopener noreferrer">去拿 ${esc(meta.hrefLabel)} ${uiIcon('external')}</a>`:''}</p><input type="hidden" name="provider" value="${meta.id}"><details class="ai-advanced" ${meta.id==='custom'||!baseURL||!model?'open':''}><summary>${meta.id==='custom'||!baseURL||!model?'接口地址与模型名称':'高级选项 · '+esc(model)}</summary><label>接口地址<input type="url" name="baseURL" placeholder="服务商提供的接口根地址，通常以 /v1 结尾" value="${esc(baseURL)}"></label><label>模型名称<input name="model" list="ai-model-options" placeholder="填写服务商提供的模型 ID" value="${esc(model)}"><datalist id="ai-model-options">${models}</datalist></label></details><label>模型 API Key<input type="password" name="apiKey" autocomplete="new-password" placeholder="${hasKey?'这一家已保存，留空保留':'填写这一家的 Key'}"></label>${hasKey?'<label class="ai-check"><input type="checkbox" name="clearSecrets" value="apiKey">清除这一家已保存的模型 API Key</label>':''}`;
 }
function memoryControls(){
  return `<details data-memory-settings><summary>${uiIcon('forward','ui-disclosure')}助手记忆</summary>
        <p>暂停后，后续推荐会跳过这条偏好。移除不会删除聊天记录。</p>
        <div data-memory-list aria-live="polite"></div>
        <div data-travel-reference></div>
      </details>`;
 }
 function bindMemory(){
  const panel=$('[data-memory-settings]');
  const list=panel?.querySelector('[data-memory-list]');
  mountReference(panel,api);
  if(!list)return panel;
  let current,working=false;
  const focus=selector=>{
   const target=list.querySelector(selector);
   target?.focus({preventScroll:true});
   target?.scrollIntoView({block:'nearest'});
  };
  function draw(){
   const {notes,paused=[],blocked=[]}=current;
   list.innerHTML=`<div class="pref-head"><strong>个人偏好</strong><button type="button" data-pref-add>${uiIcon('add')}记一条</button></div>`+
    (notes.map((note,i)=>{
     const off=paused.includes(note),unknown=blocked.includes(note);
     const label=unknown?'归属待核对，暂不参考':off?'已暂停':'';
     return `<div class="pref-row" data-index="${i}">
      <button type="button" class="pref-edit" data-pref-edit="${i}" aria-label="编辑偏好 ${esc(note)}">
       <span>${esc(note)}${label?`<small>${label}</small>`:''}</span>${uiIcon('edit')}
      </button>
      ${unknown?'':`<button type="button" class="pref-switch" role="switch" aria-checked="${!off}" aria-label="推荐时参考 ${esc(note)}" data-pref-toggle="${i}"></button>`}
     </div>`;
    }).join('')||'<p>可以记下喜欢的口味、出行习惯或需要避开的事。</p>')+
    '<div data-pref-status role="status"></div>';
  }
  function edit(index){
   const adding=index<0,note=adding?'':current.notes[index];
   const checked=adding||!current.paused?.includes(note);
   list.innerHTML=`<div class="pref-editor" data-index="${index}">
    <label for="pref-text">${adding?'记一条偏好':'编辑偏好'}</label>
    <textarea id="pref-text" rows="3" maxlength="300" placeholder="例如，我喜欢安静的餐厅">${esc(note)}</textarea>
    <label class="pref-enable"><input type="checkbox" data-pref-enabled ${checked?'checked':''}>推荐时参考这条</label>
    <div data-pref-status role="status"></div>
    <div class="pref-actions">
     ${adding?'':`<button type="button" data-forget="${index}">移除</button>`}
     <button type="button" data-pref-cancel>取消</button>
     <button type="button" data-pref-save>保存偏好</button>
    </div></div>`;
   list.querySelector('textarea').focus({preventScroll:true});
   list.querySelector('.pref-editor').scrollIntoView({block:'nearest'});
  }
  async function update(change,where){
   if(working)return;
   working=true;
   if(!change)list.innerHTML='<p data-pref-status role="status">正在读取…</p>';
   const msg=list.querySelector('[data-pref-status]');
   const options=change?json({...change,revision:current.revision}):undefined;
   if(change?.action==='remove')options.method='DELETE';
   list.setAttribute('aria-busy','true');
   for(const b of list.querySelectorAll('button,textarea,input'))b.disabled=true;
   try{
    current=await api('/api/agent/memory',options);
    if(!panel.open||!panel.isConnected)return;
    draw();
    if(where)focus(where);
   }catch(error){
    msg.textContent=error.message;
    if(!change||/重新读取|变化|刷新/.test(error.message)){
     const retry=document.createElement('button');
     retry.type='button';retry.dataset.prefRetry='';retry.textContent='重新读取';
     msg.append(retry);
    }
    msg.scrollIntoView({block:'nearest'});
   }finally{
    working=false;list.removeAttribute('aria-busy');
    for(const b of list.querySelectorAll('button,textarea,input'))b.disabled=false;
   }
  }
  panel.addEventListener('toggle',()=>{if(panel.open)update();else list.replaceChildren();});
  list.addEventListener('click',event=>{
   const b=event.target.closest('button');
   if(!b||working)return;
   if(b.hasAttribute('data-pref-retry'))return update();
   if(b.hasAttribute('data-pref-add'))return edit(-1);
   const i=Number(b.closest('[data-index]')?.dataset.index);
   const note=current.notes[i];
   if(b.hasAttribute('data-pref-edit'))return edit(i);
   const previous=i<0?'[data-pref-add]':'[data-pref-edit="'+i+'"]';
   if(b.hasAttribute('data-pref-cancel')){draw();focus(previous);return;}
   if(b.hasAttribute('data-pref-toggle')){
    return update({action:'toggle',note,enabled:!!current.paused?.includes(note)},'[data-pref-toggle="'+i+'"]');
   }
   if(b.hasAttribute('data-forget')){
    if(!b.dataset.confirm){b.dataset.confirm='true';b.textContent='确认移除';return;}
    return update({action:'remove',note},'[data-pref-add]');
   }
   if(b.hasAttribute('data-pref-save')){
    return update({action:i<0?'add':'edit',note,value:list.querySelector('textarea').value,
      enabled:list.querySelector('[data-pref-enabled]').checked},i<0?'[data-pref-edit="'+current.notes.length+'"]':previous);
   }
  });
  return panel;
 }
 function memory(){
  clearTimeout(pollTimer);++viewToken;
  settingsReturn=false;plan=null;session=null;
  shell('助手记住了什么',`<div class="ai-settings personal-memory"><div class="ai-settings-scroll">${memoryControls()}</div></div>`);
  dialog.classList.add('is-settings');
  const panel=bindMemory();
  panel.open=true;
 }
 function paintSettings(){
  shell(uiName('settings'),`<form class="ai-settings">
    <div class="ai-settings-scroll">
      <fieldset><legend>模型服务</legend><div data-provider-block>${providerBlock(config.provider)}</div></fieldset>
      ${memoryControls()}
      <details><summary>${uiIcon('forward','ui-disclosure')}高德地图</summary><fieldset>
        <p>在<a href="https://console.amap.com/dev/key/app" target="_blank" rel="noopener noreferrer">高德开放平台 ${uiIcon('external')}</a>创建「Web 服务」类型的 Key，用于地点和路线。助手天气预报由 Open-Meteo 提供。</p>
        ${secret('amapWebKey','高德 Key')}<p class="ai-map-state" data-map-state>正在检查地图…</p>
      </fieldset></details>
      <details><summary>${uiIcon('forward','ui-disclosure')}小红书与抖音 · TikHub</summary><fieldset>
        ${secret('tikhubKey','TikHub API Token')}<p><a href="https://user.tikhub.io/" target="_blank" rel="noopener noreferrer">获取 TikHub 令牌 ${uiIcon('external')}</a>，保存后可测试账号连接。</p>
        <button type="button" data-ai-social-test>测试 TikHub 连接</button>
        <p>开启「查社交攻略」才搜索。每条消息最多 2 次搜索、3 次详情；本机每天共 20 次请求，包含测试和失败请求。</p>
      </fieldset></details>
      <details><summary>${uiIcon('forward','ui-disclosure')}外部资料搜索 · 选填</summary><fieldset>${secret('searchKey','Tavily API Key','用于查场馆公告与预约信息。<a href="https://app.tavily.com/home" target="_blank" rel="noopener noreferrer">获取 Tavily Key '+uiIcon('external')+'</a>')}</fieldset></details>
      <p class="ai-key-note">密钥仅存本机。留空会保留已保存的密钥。</p>
    </div>
    <div class="ai-actions"><button class="ai-primary" type="submit">保存配置</button><button type="button" data-ai-test>测试模型连接</button>${plan?'<button type="button" data-ai-chat>返回对话</button>':''}</div>
  </form>`);
  bindMemory();
  const map=$('[data-map-state]')?.closest('details');
  map?.addEventListener('toggle',()=>{if(map.open)checkMapState();});
  if(settingsReturn&& !config.configured.apiKey)$('input[name=apiKey]')?.focus({preventScroll:true});
 }
 async function settings(){
  clearTimeout(pollTimer);const token=++viewToken;
  if($('#ai-message')&&!session?.busy)saveText();
  shell(uiName('settings'),'<p class="ai-loading" role="status">正在读取配置…</p>');
  try{
   const result=await api('/api/agent/settings');if(token!==viewToken||!dialog.open)return;
   config=result;paintSettings();
  }catch(error){
   if(token!==viewToken||!dialog.open)return;
   shell(uiName('settings'),'<button type="button" class="ai-load-retry" data-ai-retry-settings>重新读取配置</button>');
   status(error.message,true);
  }
 }
 function drawReferences(){
  const holder=$('.ai-reference-tags');if(!holder)return;
  const disabled=session.busy||referenceBusy?'disabled':'';
  holder.innerHTML=`<div class="ai-reference-items"><button type="button" class="ai-reference-base" data-ai-reference="plan" ${disabled}>${routeMark}本次行程</button>${(session.referenceProfiles||[]).map(p=>`<span class="ai-reference-chip"><button type="button" data-ai-reference="${esc(p.id)}" ${disabled}>${peopleMark}<span>${esc(p.name)}</span></button><button type="button" data-ai-remove-reference="${esc(p.id)}" aria-label="取消引用 ${esc(p.name)}" ${disabled}>${closeMark}</button></span>`).join('')}</div><button type="button" class="ai-reference-add" data-ai-add-reference ${disabled}>${uiIcon('add')}引用档案</button>`;
  const panel=$('.ai-reference-panel');if(!panel)return;panel.hidden=!referenceView;
  if(!referenceView)return;
  let content='';
  if(referenceView==='plan')content='<h3>本次行程</h3><p>日期、地点、每日安排与同行人名单是本次规划的基础信息。档案喜好只按标签单独引用；照片、视频和详细关系描述不会发送。</p>';
  else if(referenceView==='catalog')content=`<h3>引用关系档案</h3><p>仅参考基础偏好，不改变同行人名单。</p><div class="ai-reference-list">${profileCatalog.length?profileCatalog.map(p=>`<div><span><strong>${esc(p.name)}</strong><small>${esc([p.kind==='group'?'群体':'个人',p.relation].filter(Boolean).join(' · '))}</small></span><button type="button" ${disabled} ${session.profileIds.includes(p.id)?`data-ai-remove-reference="${esc(p.id)}"`:`data-ai-select-reference="${esc(p.id)}"`}>${session.profileIds.includes(p.id)?'取消引用':'引用'}</button></div>`).join(''):'<p>还没有关系档案，可以在「个人 → 关系档案」创建。</p>'}</div>`;
  else {const p=session.referenceProfiles.find(p=>p.id===referenceView);if(!p){referenceView=null;panel.hidden=true;return;}content=`<h3>${esc(p.name)}</h3><p>${esc([p.kind==='group'?'群体':'个人',p.relation].filter(Boolean).join(' · '))}</p><dl><dt>喜好</dt><dd>${esc(p.likes||'未填写')}</dd><dt>避开</dt><dd>${esc(p.avoid||'未填写')}</dd></dl><p>仅引用以上基础信息，不读取详细描述、历史经历或附件。</p>`;}
  panel.innerHTML=`<div class="ai-reference-panel-head"><span>引用范围</span><button type="button" data-ai-close-reference aria-label="关闭引用详情">${closeMark}</button></div>${content}<small>取消后不再继续读取；已进入对话的信息仍可能保留，可用「新对话」重新开始。</small>`;
 }
 async function changeReferences(ids){
  if(session.busy||referenceBusy)return;referenceBusy=true;drawReferences();$('[data-ai-send]').disabled=true;$('[data-ai-new]').disabled=true;
  const id=session.id,token=viewToken;
  try{const next=await api('/api/agent/sessions/'+id+'/references',{...json({profileIds:ids}),method:'PUT'});if(token!==viewToken||session?.id!==id)return;session=next;status('引用已更新，仅用于后续消息。');}
  catch(e){if(token===viewToken)status(e.message,true);}
  finally{if(token===viewToken){referenceBusy=false;drawReferences();drawResults();}}
 }
 /* 助手自己动手改了东西（比如替某一站备下一处）：服务端在会话上记一笔 planStale，
    这里把最新计划拉回来交给界面重画。不这样做的话，它会说「已经备好了」，
    而右手的卡片上还是「备选 0 处」—— 两处说法对不上比不做事更糟。 */
 let refreshRequest=null;
 async function syncStale(){
  if(!session?.planStale||!plan?.id||refreshRequest?.token===viewToken)return;
  const request={token:viewToken,id:plan.id};
  refreshRequest=request;
  try{
   const fresh=await api('/api/plans/'+request.id);
   if(viewToken!==request.token||plan?.id!==request.id)return;
   session.planStale=false;plan=fresh;onApply(fresh);
  }catch{}finally{if(refreshRequest===request)refreshRequest=null;}
 }
 /* 快捷问题仍然只填入编辑区，待用户确认后再发送。 */
 function welcome(){
  const shortcuts=readOnly?[
   ["cycle","回顾这趟行程","帮我回顾这趟行程：走过哪些站、各停了多久。"],
   ["cost","算算总花费","这趟一共花了多少？按站点列一下。"],
   ["sun","看看出行天气","目的地最近几天天气怎么样？"]
  ]:[
   ["map","安排待选地点","把待安排地点分到每天，保留已锁定事项。"],
   ["sun","看看出行天气","出行那几天的天气适合户外活动吗？"],
   ["clipboard","检查行程安排","帮我检查当前行程是否顺路，有没有时间冲突。"]
  ];
  const title=readOnly?'回顾这趟旅行':'这趟出行，怎么安排？';
  return `<div class="ai-welcome"><h3>${title}</h3><div class="ai-suggestions">${shortcuts.map(([icon,label,question])=>`<button type="button" data-ai-suggest="${esc(question)}">${uiIcon(icon)}<span>${label}</span></button>`).join('')}</div></div>`;
 }
 function drawResults(){syncStale();
  if(!session||!$('.ai-results'))return;
  /* 空态（还没说过话、也没有草稿）不撑满一屏：高度交给内容，见 .ai-dialog.is-idle。 */
  dialog.classList.toggle('is-idle',!session.history.length&&!session.proposal);
  const p=session.proposal,scroll=$('.ai-scroll'),atBottom=scroll&&scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<80;
  if(!p||!p.days?.some(d=>d.date===scopeDate))scopeDate=null;
  if(!p||p.applied)scopeOpen=false;
  /* 草稿只有一天时，「只取其中一天」和「采用到当前行程」拿到的是同一个结果——
     那个面板里也只有一枚日期按钮可点。所以干脆不显示这枚按钮，也不留展开状态。 */
  const multiDay=(p?.days?.length||0)>1;
  if(!multiDay)scopeOpen=false;
  /* 按钮和面板一起单独拼，别塞进下面那一行巨长的模板里——塞进去以后没人读得懂。 */
  const pickBtn=!p||!multiDay?'':`<button type="button" data-ai-pick ${session.busy?'disabled':''}>${scopeOpen?'收起':'只取其中一天'}</button>`;
  const scopeHtml=!p||p.applied||readOnly||!scopeOpen?'':`<div class="ai-scope"><p>取哪一天的安排？</p><div class="ai-scope-days">${p.days.map(d=>`<button type="button" class="${scopeDate===d.date?'is-on':''}" data-ai-scope-day="${esc(d.date)}">${esc(dayLabel(d.date))}</button>`).join('')}</div>${scopeDate?`<div class="ai-scope-actions"><button type="button" class="ai-primary" data-ai-apply-day ${session.busy?'disabled':''}>写进当前行程</button><small>只影响选中的这一天，其它天不动。</small></div><div class="ai-scope-alt"><button type="button" data-ai-standalone ${session.busy?'disabled':''}>存成一张新行程</button><label class="ai-scope-target" for="ai-scope-date">日期<input id="ai-scope-date" type="date" data-ai-scope-target value="${esc(scopeTarget||scopeDate)}"></label></div>`:'<small>选一天，可以把那天写进当前行程，也可以单独存成一张行程。</small>'}</div>`;
  const weatherScroll=[...dialog.querySelectorAll('.weather-days')].map(el=>el.scrollLeft);
  /* 回复末尾那排「下一句」已经撤掉（用户 11-20：不要在草稿下面再摆一排建议）。
     服务端还在算，只是不显示 —— 它不花模型调用，留着以后想恢复时不用重接。 */
  $('.ai-results').innerHTML=`${!session.history.length?welcome():''}${session.context.length?`<details class="ai-context"><summary>${uiIcon('forward','ui-disclosure')}本次要求 · ${session.context.length}</summary><ul>${session.context.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>`:''}${session.events.length?`<p class="ai-progress" role="status">${esc(session.events.at(-1).name)} · ${session.events.at(-1).state==='running'?'进行中':session.events.at(-1).state==='failed'?'未完成':'已完成'}</p>`:''}${session.history.map(m=>`<article class="ai-message ${m.role==='user'?'is-user':''} ${m.error?'is-error':''}"><strong>${m.role==='user'?'你':`<span class="ai-reply-mark">${assistantMark}</span>${uiName('assistant')}`}${m.role==='assistant'&&m.model?`<small>${m.deepThinking?'深度思考':'快速回复'}</small>`:''}</strong><div class="ai-message-body">${m.role==='user'?'<p>'+esc(m.text)+'</p>':markdown(m.text)}</div>${(m.weather||[]).map(card=>renderWeatherCard(card)).join('')}</article>`).join('')}${session.busy&&session.weather?.length?`<div class="ai-pending-weather" aria-label="本轮天气查询结果">${session.weather.map(card=>renderWeatherCard(card)).join('')}</div>`:''}${p?`<section class="ai-proposal"><h3>行程草稿${p.applied?p.appliedScope==='day'?` · 已采用（只改了 ${esc(dayLabel(p.appliedDate))}）`:p.appliedScope==='copy'?' · 已另存':' · 已采用':''}</h3>${p.mode==='sample'?'<p class="ai-warning">包含演示地点或估算，请配置真实地图后核实。</p>':''}${p.days.map(d=>`<div class="ai-draft-day"><h4>${esc(dayLabel(d.date))}</h4><ol>${d.items.map((x,xi)=>{const b=xi?besideTag(x,d.items):{cls:'',text:''};const eat=x.category==='coffee'||x.category==='dinner';const cls=[b.cls?'is-beside':'',eat?'is-eat':''].filter(Boolean).join(' ');return `<li${cls?` class="${cls}"`:''}>${esc(x.name.replace(/^示例·/,''))}${eat?'<i class="ai-eat">吃</i>':''}${b.text} <small>停留 ${x.duration} 分钟${x.fixedStart?' · '+esc(x.fixedStart):''}</small></li>`;}).join('')||'<li>暂未安排</li>'}</ol>${d.note?`<p>${esc(d.note)}</p>`:''}</div>`).join('')}${p.pending.length?`<p>${p.pending.length} 项保留在待安排</p>`:''}${p.issues?.length?`<details><summary>${uiIcon('forward','ui-disclosure')}查看排程提醒 · ${p.issues.length}</summary><ul>${p.issues.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details>`:''}${p.applied?`<p class="ai-adopted">${p.appliedScope==='day'?`只把 ${esc(dayLabel(p.appliedDate))} 写进了当前行程。`:p.appliedScope==='copy'?'已另存为新计划，原行程未改动。':'已采用到当前行程，之后可在「安排行程」里继续修改。'}</p>`:readOnly?'<small>这趟行程已经结束，草稿不能采用；要改安排请另建一张行程。</small>':`<div class="ai-actions"><button type="button" class="ai-primary" data-ai-apply ${session.busy?'disabled':''}>采用到当前行程</button>${pickBtn}<button type="button" data-ai-copy ${session.busy?'disabled':''}>另存为新计划</button></div>${scopeHtml}<small>采用后就是已确认的行程；之后可在「安排行程」里继续修改或撤销。</small>`}</section>`:''}${session.sources.length?`<details class="ai-sources"><summary>${uiIcon('forward','ui-disclosure')}调研来源 · ${session.sources.length}</summary><ul>${session.sources.filter(x=>safeURL(x.url)).map(x=>{const t=sourceTime(x.publishedAt);return `<li><a href="${esc(safeURL(x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.title||x.url)}</a>`+(t?'<small title="原文发布时间">'+esc(t)+'</small>':'')+'</li>';}).join('')}</ul></details>`:''}`;
  dialog.querySelectorAll('.weather-days').forEach((el,i)=>el.scrollLeft=weatherScroll[i]||0);
  if($('[data-ai-date]'))$('[data-ai-date]').disabled=!!session.busy;
  syncSend();$('[data-ai-stop]').hidden=!session.busy;$('[data-ai-new]').disabled=session.busy||referenceBusy;$('#ai-message').readOnly=session.busy;if($('[data-ai-deep]'))$('[data-ai-deep]').disabled=session.busy;if($('[data-ai-social]'))$('[data-ai-social]').disabled=session.busy||!config.configured.tikhubKey;updateMode();drawReferences();
  /* 只有真的在对话时才自动贴底。空态在小屏上会被 88dvh 裁掉几十像素，
     这时候再贴底，就把「这趟出行，怎么安排？」和「行程锁定」一起顶出视野了。 */
  if(atBottom&&session.history.length)scroll.scrollTop=scroll.scrollHeight;
 }
 async function poll(){
  clearTimeout(pollTimer);
  if(!dialog.open||!session||!$('.ai-results'))return;
  const token=viewToken,id=session.id;
  try{
   const next=await api('/api/agent/sessions/'+id);
   if(token!==viewToken||session?.id!==id)return;
   session=next;
   const draft=draftFor();
   if(draft?.requestId&&session.lastCompletedRequest===draft.requestId){storeDraft(draftKey(),null);$('#ai-message').value='';$('#ai-message').style.height='';status('');}
   drawResults();if(session.busy)pollTimer=setTimeout(poll,1200);
  }catch(error){
   if(token!==viewToken||session?.id!==id)return;
   status(error.message,true);
   const retry=document.createElement('button');retry.type='button';retry.dataset.aiPollRetry='';retry.textContent='重新读取回复';
   $('.ai-status').append(' ',retry);
  }
 }
 function updateMode(){const deep=$('[data-ai-deep]')?.checked;const el=$('[data-ai-mode]');if(!el)return;el.textContent=deep?'Pro':config.deepThinkingAvailable?'Flash':'默认';el.title=deep?'Pro · 深度思考，可能需要更长时间':config.deepThinkingAvailable?'Flash · 快速回复':'默认模型 · '+config.model;el.classList.toggle('is-pro',Boolean(deep));}
 function chat(){
  ++viewToken;referenceView=null;
  /* 只读时把「行程锁定」收起来：排程已经定格，勾选它没有任何作用，
     留着只会让人以为还能改。 */
  dialog.classList.toggle('is-readonly',readOnly);
  const places=plan.workspace?.days.flatMap(d=>d.items)||plan.stops.map(s=>({...s.place,duration:s.duration}));
  /* 查社交攻略跟「深度思考」并排放在输入框底下，不再单独占一整行；
     按次计费的说明放到下方小字，勾选时才出现，标题里也保留一份。 */
  const socialToggle=`<label class="ai-social-toggle" title="${config.configured.tikhubKey?'查小红书 / 抖音的公开攻略：按次计费，只影响本条消息':'请先在个人设置中填写 TikHub Token'}"><input type="checkbox" data-ai-social aria-describedby="ai-social-cost" ${config.configured.tikhubKey?'':'disabled'}>${uiIcon('social')}<span>查社交攻略</span></label>`;
  const expanded=dialog.classList.contains?.('is-immersive') || false;
  const actions=`<div class="ai-toolbar">
   <button type="button" data-ai-new aria-label="${uiName('newChat')}" title="${uiName('newChat')}">${composeMark}</button>
   <button type="button" data-ai-expand aria-label="展开对话" aria-pressed="${expanded}" title="${expanded?'恢复小窗':'展开对话'}">${uiIcon('fit')}${uiIcon('minus')}</button>
  </div>`;
  const context=`<div class="ai-context-line"><span class="ai-trip-meta"><span class="ai-city" title="${esc(plan.request.city)}">${pinMark}<span>${esc(plan.request.city)}</span></span>${contextRange()}</span><details class="ai-options"><summary><span class="ai-summary-label">${uiIcon('lock')}行程锁定${uiIcon('down','ai-fold')}</span></summary><p class="ai-intro">会读取当前行程和本次对话。图文附件不会发送，草稿由你确认采用。</p>${places.length?places.map(p=>`<label class="ai-check"><input type="checkbox" data-ai-lock value="${esc(p.id)}" ${p.ticketLocked||lockLevel(p)==='all'?'checked disabled':session.lockedIds?.includes(p.id)?'checked':''}>${p.ticketLocked?'票据锁定 · ':lockLevel(p)==='all'?'编排已锁定 · ':'锁定 '}${esc(p.name.replace(/^示例·/,''))}${p.ticketLocked?'（仅可在交通详情手动解锁）':lockLevel(p)==='all'?'':' 的日期、顺序与时间'}</label>`).join(''):'<p class="ai-intro">已选地点还在待安排，可以让我分配到每天。</p>'}</details></div>`;
  shell('出行助手',`<div class="ai-scroll">${context}${readOnly?'<p class="ai-readonly">这趟行程已经结束 · 助手只读，排程不再改动</p>':''}<section class="ai-reference-panel" aria-label="引用详情" hidden></section>${modelNotice()}<div class="ai-results"></div></div><form class="ai-compose"><label class="ai-input-label" for="ai-message">和助手聊聊行程</label><div class="ai-input-box"><div class="ai-reference-tags" role="group" aria-label="本次参考"></div><textarea id="ai-message" maxlength="4000" rows="1" placeholder="${readOnly?'问问这趟行程…':'输入出行问题…'}"></textarea><div class="ai-compose-actions">${config.deepThinkingAvailable?'<label class="ai-deep-toggle"><input type="checkbox" data-ai-deep>' + uiIcon('thinking') + '<span>深度思考</span><span class="ai-switch-track" aria-hidden="true"></span></label>':'<span></span>'}${socialToggle}<div class="ai-send-actions"><span class="ai-model-tag" data-ai-mode></span><button type="button" data-ai-stop hidden>停止</button><button type="submit" class="ai-primary ai-send" data-ai-send aria-label="${uiName('sendMessage')}" title="${uiName('sendHint')}">${uiIcon('send')}</button></div></div></div><p class="ai-social-cost" id="ai-social-cost">查社交按次计费，仅本条消息</p></form>`,true,actions);
  // 摘要吸顶时展开，回到锁定清单的第一行。
  $('.ai-options')?.addEventListener?.('toggle',e=>{if(e.currentTarget.open) $('.ai-scroll').scrollTop=0;});
  restoreText();showScope();drawResults();if(session.busy)poll();
 }
 /* readOnly：这趟已经走完。助手还能聊天、查天气、算花费，但不能再改排程 ——
    按钮那一层放开了，服务端仍会拒绝「采用」，所以这里先说清楚，别让人白点。 */
 async function open(p,{fresh=false,readOnly:ro=false,date='',refocus=false,suggestion=''}={}){
  const oldKey=draftKey();
  plan=p;session=null;readOnly=ro;referenceBusy=false;referenceView=null;settingsReturn=false;
  scopeOpen=false;scopeDate=null;scopeTarget='';
  const dates=tripDates(p.request);openedDate=dates.includes(date)?date:'';activeDate=openedDate;
  const token=++viewToken;clearTimeout(pollTimer);shell('出行助手','<p>正在读取当前计划…</p>');
  try{
   const [cfg,s]=await Promise.all([api('/api/agent/settings'),api('/api/agent/sessions',json({planId:p.id,fresh}))]);
   if(token!==viewToken||!dialog.open)return;
   if(fresh)storeDraft(oldKey,null);
   config=cfg;session=s;chat();
   if(suggestion&&!readOnly&&!session.busy){
    const field=$('#ai-message');
    if(field&&!field.value){field.value=suggestion;field.dispatchEvent(new Event('input',{bubbles:true}));}
    else if(field)status('已保留之前没发出的内容');
   }
   if(refocus)$('#ai-message')?.focus({preventScroll:true});
  }catch(e){
   if(token===viewToken&&dialog.open){shell('出行助手','<button type="button" data-ai-retry-open>重新打开对话</button>');status(e.message,true);}
  }
 }
 dialog.addEventListener('cancel',e=>{if(settingsReturn){e.preventDefault();returnToQuestion();}});
 dialog.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-ai-expand')){
   const scroll=$('.ai-scroll'),end=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<12;
   const expanded=dialog.classList.toggle('is-immersive');
   b.setAttribute('aria-pressed',String(expanded));
   b.title=expanded?'恢复小窗':'展开对话';
   if(end&&session?.history?.length)scroll.scrollTop=scroll.scrollHeight;
   return;
  }
  if(b.hasAttribute('data-ai-poll-retry')){b.disabled=true;status('');return poll();}
  if(b.hasAttribute('data-ai-retry-settings'))return settings();
  if(b.hasAttribute('data-ai-retry-open'))return open(plan,{readOnly,date:openedDate});
  if(b.hasAttribute('data-ai-configure')){settingsReturn=true;return settings();}
  if(b.hasAttribute('data-ai-close')&&settingsReturn)return returnToQuestion();
  if(b.hasAttribute('data-ai-close')){dialog.close();return;}
  if(b.hasAttribute('data-ai-close-reference')){referenceView=null;drawReferences();$('[data-ai-add-reference]').focus();return;}
  if(b.hasAttribute('data-ai-reference')){referenceView=b.dataset.aiReference;drawReferences();$('.ai-scroll').scrollTop=0;return;}
  if(b.hasAttribute('data-ai-add-reference')){const token=viewToken;b.disabled=true;try{const r=await api('/api/agent/profiles');if(token!==viewToken)return;profileCatalog=r.items;referenceView='catalog';drawReferences();$('.ai-scroll').scrollTop=0;}catch(e){if(token===viewToken)status('档案读取失败，请重新点击引用档案。',true);}finally{if(token===viewToken)b.disabled=false;}return;}
  if(b.hasAttribute('data-ai-remove-reference'))return changeReferences(session.profileIds.filter(id=>id!==b.dataset.aiRemoveReference));
  if(b.hasAttribute('data-ai-select-reference'))return changeReferences([...session.profileIds,b.dataset.aiSelectReference]);
  if(b.hasAttribute('data-ai-suggest')){$('#ai-message').value=b.dataset.aiSuggest;$('#ai-message').dispatchEvent(new Event('input',{bubbles:true}));$('#ai-message').focus();return;}
  /* 建议行跟欢迎页那三枚不同：那三枚填进输入框让人改，这一行点了就发。
     先整行禁用 —— 发失败了也不恢复，那条用户消息已经进历史了。 */
  if(b.hasAttribute('data-ai-follow')){b.closest('.ai-followups')?.querySelectorAll('button').forEach(x=>x.disabled=true);await send(b.dataset.aiFollow);return;}
  if(b.hasAttribute('data-ai-chat'))return returnToQuestion();
  if(b.hasAttribute('data-ai-new'))return open(plan,{fresh:true,readOnly,date:openedDate});
  if(b.hasAttribute('data-ai-stop')){const token=viewToken;try{await api('/api/agent/sessions/'+session.id+'/stop',json({}));if(token===viewToken)status('正在停止本轮…');}catch(e){if(token===viewToken)status(e.message,true);}return;}
  if(b.hasAttribute('data-ai-social-test')){const token=viewToken;if($('.ai-settings input[name=tikhubKey]')?.value.trim()){status('请先点击保存配置，再测试 TikHub 连接。',true);return;}b.disabled=true;status('正在验证 TikHub 账号，不搜索帖子…');try{const r=await api('/api/agent/social-test',json({}));if(token===viewToken)status(r.message);}catch(e){if(token===viewToken)status(e.message,true);}finally{b.disabled=false;}return;}
  /* 换服务商：整块换掉（地址、模型候选、Key 的提示）。这一块里可能已经敲了半截
     Key —— 切换本来就是要改成另一家的，留着才是错。 */
  if(b.hasAttribute('data-ai-provider')){
   const slot=b.closest('.ai-settings')?.querySelector('[data-provider-block]');
   if(!slot||!config.providers?.length||b.getAttribute('aria-pressed')==='true')return;
   slot.innerHTML=providerBlock(b.dataset.aiProvider);
   slot.querySelector('[data-ai-provider][aria-pressed=true]')?.focus();
   return;
  }
  if(b.hasAttribute('data-ai-test')){const token=viewToken;b.disabled=true;status('正在测试模型连接与工具调用…');try{const r=await api('/api/agent/test',json({}));if(token===viewToken)status(r.message);}catch(e){if(token===viewToken)status(e.message,true);}finally{b.disabled=false;}return;}
  if(b.hasAttribute('data-ai-pick')){scopeOpen=!scopeOpen;if(scopeOpen)scopeDate=scopeDate||session.proposal?.days?.[0]?.date||null;if(!scopeOpen)scopeTarget='';drawResults();return;}
  if(b.hasAttribute('data-ai-scope-day')){scopeDate=b.dataset.aiScopeDay;scopeTarget='';drawResults();return;}
  if(b.hasAttribute('data-ai-apply')||b.hasAttribute('data-ai-copy')||b.hasAttribute('data-ai-apply-day')||b.hasAttribute('data-ai-standalone')){
   /* 三种范围共用一个出口：整份 / 只取某一天写进当前行程 / 把某一天存成一张新行程。 */
   const token=viewToken,id=session.id,body={proposalId:session.proposal.id};
   if(b.hasAttribute('data-ai-copy'))body.asNew=true;
   else if(b.hasAttribute('data-ai-apply-day')){body.scope='day';body.date=scopeDate;}
   else if(b.hasAttribute('data-ai-standalone')){body.scope='standalone';body.date=scopeDate;body.targetDate=scopeTarget||scopeDate;}
   b.disabled=true;
   try{const r=await api('/api/agent/sessions/'+id+'/apply',json(body));if(token!==viewToken||session?.id!==id)return;session=r.session;plan=r.plan;scopeOpen=false;onApply(r.plan);dialog.close();}
   catch(e){if(token===viewToken){status(e.message,true);b.disabled=false;}}
   return;
  }
 });
 /* 发一条消息。建议行点下去走的是同一条路，只是没有输入框里的字 ——
    文案必须原样发出去，不能加隐藏前后缀（服务端靠逐字相等认这次点击）。 */
 function syncSend(){
  const button=$('[data-ai-send]'), field=$('#ai-message');
  if(button)button.disabled=!session||session.busy||referenceBusy||!config?.ready||!field?.value.trim();
 }
 async function send(text){
  if(!session||session.busy||referenceBusy||!config?.ready||!text?.trim())return;
  const key=draftKey(),field=$('#ai-message'),submitted=field?.value.trim()===text.trim();
  const token=viewToken,id=session.id,input={text,activeDate:activeDate||null,socialResearch:$('[data-ai-social]')?.checked===true,deepThinking:$('[data-ai-deep]')?.checked===true,requestId:crypto.randomUUID(),lockedIds:[...dialog.querySelectorAll('[data-ai-lock]:checked')].map(x=>x.value)};
  if(submitted)saveText(input.requestId);
  session.busy=true;session.weather=[];session.history.push({role:'user',text});drawResults();status('正在分析，请稍候…');pollTimer=setTimeout(poll,1200);
  try{
   const next=await api('/api/agent/sessions/'+id+'/message',json(input));
   const failed=Boolean(next.history.at(-1)?.error);
   const sameDraft=submitted&&draftFor(key)?.requestId===input.requestId;
   if(!failed&&sameDraft)storeDraft(key,null);
   if(token!==viewToken||session?.id!==id){
    if(!failed&&sameDraft&&session?.id===id&&$('#ai-message')?.value===field.value){$('#ai-message').value='';syncSend();}
    return;
   }
   session=next;
   if(!failed){
    if(sameDraft){field.value='';field.style.height='';}
    if($('[data-ai-deep]'))$('[data-ai-deep]').checked=false;
    if($('[data-ai-social]'))$('[data-ai-social]').checked=false;
   }
   drawResults();status(failed?'本轮未完成，输入已保留。':'',failed);
  }catch(e){
   if(token===viewToken&&session?.id===id){
    session.busy=false;session.history.pop();drawResults();status(e.message+'，输入已保留。',true);
   }
  }finally{if(token===viewToken&&session?.id===id&&!session.busy)clearTimeout(pollTimer);}
 }
 dialog.addEventListener('submit',async e=>{e.preventDefault();
  if(e.target.matches('.ai-settings')){
   const token=viewToken,form=e.target;
   const editor=form.querySelector('.pref-editor');
   if(editor){
    editor.querySelector('[data-pref-status]').textContent='请先保存或取消这条偏好，再保存配置。';
    editor.scrollIntoView({block:'nearest'});return;
   }
   const values=Object.fromEntries(new FormData(form));
   values.clearSecrets=[...form.querySelectorAll('[name=clearSecrets]:checked')].map(el=>el.value);
   const scroll=form.querySelector('.ai-settings-scroll'),button=form.querySelector('[type=submit]');
   const opened=[...scroll.querySelectorAll('details')].map(detail=>detail.open),y=scroll.scrollTop;
   scroll.inert=true;button.disabled=true;status('正在保存…');
   try{
    const saved=await api('/api/agent/settings',{...json(values),method:'PUT'});
    if(token!==viewToken||!dialog.open||!form.isConnected)return;
    config=saved;if(settingsReturn&&config.ready){await returnToQuestion();return;}paintSettings();
    const next=$('.ai-settings-scroll');next.querySelectorAll('details').forEach((el,i)=>el.open=opened[i]);
    next.scrollTop=y;$('.ai-settings [type=submit]').focus({preventScroll:true});status('配置已保存。');
   }catch(error){if(token===viewToken&&dialog.open&&form.isConnected)status(error.message,true);}
   finally{scroll.inert=false;button.disabled=false;}
   return;
  }
  if(!e.target.matches('.ai-compose'))return;
  const text=$('#ai-message').value.trim();if(!text){$('#ai-message').focus();return;}
  await send(text);
 });
 dialog.addEventListener('change',e=>{if(e.target.matches('[data-ai-date]')){activeDate=e.target.value;showScope();saveText();}if(e.target.matches('[data-ai-deep]'))updateMode();if(e.target.matches('[data-ai-scope-target]'))scopeTarget=e.target.value;});
 // Android 有时把输入框边缘的触点转给相邻按钮，或把空白处转给输入框。
 // 只纠正跨过输入框边界的轻点，滑动、多指手势和正常的光标定位交给系统。
 let adjustedTap=null;
 dialog.addEventListener('touchstart',event=>{
  adjustedTap=null;
  if(event.touches.length!==1)return;
  const box=event.target.closest('.ai-input-box');
  if(!box)return;
  const field=box.querySelector('#ai-message');
  const {clientX:x,clientY:y,identifier}=event.touches[0];
  const hit=box.ownerDocument.elementFromPoint(x,y);
  if(!field||!hit||(event.target===field)===(hit===field))return;
  adjustedTap={field,inside:hit===field,x,y,identifier};
 },{passive:true});
 dialog.addEventListener('touchcancel',()=>{adjustedTap=null;},{passive:true});
 dialog.addEventListener('touchend',event=>{
  const tap=adjustedTap;
  adjustedTap=null;
  if(!tap||!event.cancelable||event.touches.length||event.changedTouches.length!==1)return;
  const end=event.changedTouches[0];
  if(end.identifier!==tap.identifier)return;
  event.preventDefault();
  if(!tap.inside||Math.hypot(end.clientX-tap.x,end.clientY-tap.y)>10)return;
  if(tap.field.isConnected&&!tap.field.readOnly)tap.field.focus({preventScroll:true});
 },{passive:false});
 dialog.addEventListener('input',e=>{if(e.target.id==='ai-message'){syncSend();fitText(e.target);saveText();}});
 dialog.addEventListener('keydown',e=>{if(e.target.id==='ai-message'&&sendShortcut(e)){e.preventDefault();const send=$('[data-ai-send]');if(send&&!send.disabled)e.target.form.requestSubmit(send);}});
 dialog.addEventListener('close',()=>{if(!dialog.open){dialog.classList.toggle('is-immersive',false);watchViewport(false);++viewToken;clearTimeout(pollTimer);}});
 return {open,memory,settings:()=>{settingsReturn=false;plan=null;session=null;return settings();}};
}

// 独立于服务密钥表单。回顾与设置使用同一份本机授权，点选经验不会开启联网。
function mountReference(panel,api,review=false){
 const slot=panel?.querySelector('[data-travel-reference]');
 if(!slot)return;
 let busy=false,current;
 const refresh=async(change,focus)=>{
  if(busy)return;
  busy=true;
  slot.setAttribute('aria-busy','true');
  slot.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
   current=await api('/api/agent/travel-reference',change?json({...change,revision:current.revision}):undefined);
   const {lesson,options,enabled,labels,unavailable}=current;
   const chosen=options.find(option=>option.key===lesson);
   const toggle=`<button type="button" data-reference-toggle role="switch" aria-checked="${enabled}"><span>出行参考</span><span>${enabled?'已开启':'已关闭'}</span></button>`;
   const notice='<p>开启后，首页在线推荐可参考最近 90 天多次收藏或独自到访的同类地点。仅向模型提供类别和选中的经验，不读取日记。</p>';
   const overview=enabled?`<p>${unavailable?'暂时读不到地点类别':labels.length?'近期类别 · '+esc(labels.join('、')):'同一类别满两处后才会参考'}</p>`:'';
   const experience=review?`<p>挑一条留给下次，随时可以取消。</p><div class="travel-lessons">${options.map(x=>`<button type="button" data-reference-lesson="${esc(x.key)}" aria-pressed="${x.key===lesson}">${esc(x.label)}</button>`).join('')}</div>`:
    chosen?`<div class="ai-memory-line"><span>下次 · ${esc(chosen.label)}</span><button type="button" data-reference-lesson="${esc(lesson)}">移除</button></div>`:'';
   const clear=!review&&(enabled||chosen||current.revision)?'<button type="button" data-reference-clear>清除出行参考并关闭</button>':'';
   const feedback=change?.action==='clear'?'已清除。重新开启后仅参考新记录。':change?.action==='lesson'?(chosen?'已选好'+(enabled?'':'，仅存本机'):'已取消'):'';
   slot.innerHTML=(review?experience+notice+toggle:toggle+notice+experience)+overview+clear+`<small role="status">${feedback}</small>`;
   if(focus)slot.querySelector(focus)?.focus({preventScroll:true});
  }catch(error){
   slot.innerHTML=`<p role="alert">${esc(error.message)}</p><button type="button" data-reference-retry>重新读取</button>`;
  }finally{busy=false;slot.removeAttribute('aria-busy');}
 };
 panel.addEventListener('toggle',()=>{if(panel.open)refresh();else slot.replaceChildren();});
 slot.addEventListener('click',event=>{
  const b=event.target.closest('button');if(!b||busy)return;
  if(b.hasAttribute('data-reference-retry'))return refresh();
  if(b.hasAttribute('data-reference-toggle'))return refresh({action:'toggle',enabled:!current.enabled},'[data-reference-toggle]');
  if(b.dataset.referenceLesson){
   const key=b.dataset.referenceLesson;
   return refresh({action:'lesson',lesson:current.lesson===key?'':key},review?'[data-reference-lesson="'+key+'"]':'[data-reference-toggle]');
  }
  if(b.hasAttribute('data-reference-clear')){
   if(!b.dataset.confirm){b.dataset.confirm='1';b.textContent='确认清除？原收藏和足迹会保留';return;}
   return refresh({action:'clear'},'[data-reference-toggle]');
  }
 });
}
export function mountTravelReview(box,api){
 const target=box.querySelector('#new-date');
 if(!target||box.querySelector('.travel-review'))return;
 const panel=document.createElement('details');
 panel.className='travel-review';
 panel.innerHTML='<summary>下次想怎么走？</summary><div data-travel-reference></div>';
 mountReference(panel,api,true);
 target.before(panel);
}
