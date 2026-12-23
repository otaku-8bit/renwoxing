import {mountPrintWind} from './print-wind.js';
import {poiPhotoUrls,isAmapPhoto} from '/photo-url.js';
import {printDay,firstPlace,anniversary,diaryPhotos} from './home-postcard.js';
const byId=id=>document.getElementById(id);
const dialog=byId('cover-dialog');
const photo=document.querySelector('.journal-coast');
const original=photo.getAttribute('src');
const defaults=()=>({mode:'preset',id:'',album:[]});
let saved=preferences(), draft, travel=[], localUrls=new Map(), current='', active=false;
let timer, viewVersion=0, imageVersion=0, editorVersion=0, displayedBlob='', loading=false;
const print=byId('journal-postcard'),small=print.querySelector('.journal-cafe'),preset=small.getAttribute('src');
mountPrintWind(print,dialog);
const options=byId('print-options'),chooser=byId('diary-choose');
let readyForPrint=false,target='main',scene=null,paintRevision=0,paintUrl='',paintKey='',diaryLibrary=null;
function preferences(raw){
 return {...defaults(),...raw,print:{trip:true,return:false,breeze:true,recall:[],...raw?.print}};
}
const same=(a,b)=>a?.noteId===b?.noteId&&a?.id===b?.id;
async function readDiary(){
 const response=await fetch('/api/diary');
 if(!response.ok)throw Error();
 return diaryPhotos((await response.json()).items);
}
function collect(item){
 return item?.blob?[item]:[];
}
function commitPrint(url,key,source,owned=''){
 if(paintKey===key){if(owned)URL.revokeObjectURL(owned);return;}
 const changed=paintKey&&paintKey!==key;
 if(paintUrl)URL.revokeObjectURL(paintUrl);
 paintUrl=owned;paintKey=key;
 small.src=url;
 print.querySelector('.print-credit').hidden=source!=='amap';
 print.dataset.photoSource=source;
 if(changed&&active&&!document.hidden&&!dialog.open&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
  small.getAnimations?.().forEach(a=>a.cancel());
  small.animate?.([{opacity:.18,filter:'brightness(1.45) saturate(.18)',transform:'translateY(-5px) scale(.96)'},{opacity:1,filter:'none',transform:'none'}],{duration:690,easing:'cubic-bezier(.2,.68,.32,1)'});
 }
}
async function paintSmall(){
 const rev=++paintRevision;
 if(!active||!readyForPrint)return;
 const settings=saved.print;
 print.classList.toggle('breeze',settings.breeze);
 const valid=()=>active&&rev===paintRevision;
 const currentScene=scene;
 let photos;
 const library=async()=>photos??=(await readDiary());
 async function tryItem(item,source){
  if(!item||!valid())return false;
  const key=source+':'+item.id;
  if(key===paintKey)return true;
  let owned='';
  try{
   let url;
   if(item.blob)url=localUrl(item);
   else{
    const response=await fetch(source==='amap'?'/api/photo?url='+encodeURIComponent(item.id):item.id);
    if(!response.ok||!valid())return false;
    url=owned=URL.createObjectURL(await response.blob());
   }
   const check=new Image();check.src=url;await check.decode();
   if(!valid())return false;
   commitPrint(url,key,source,owned);owned='';return true;
  }catch{return false}
  finally{if(owned)URL.revokeObjectURL(owned);}
 }
 currentScene?.draw(null);
 const {card,ctx}=currentScene||{};
 const tripDay=card&&printDay(card,ctx);
 const canUseTrip=settings.trip&&(tripDay||card?.place);
 if(!['fixed','preset'].includes(print.dataset.photoSource)&&paintKey&&
    (paintKey!==currentScene?.shown||print.dataset.photoSource==='memory'||(print.dataset.photoSource==='visit'&&!settings.return)||(print.dataset.photoSource==='amap'&&!settings.trip))){
  commitPrint(preset,'preset','preset');
 }
 try{
  if(canUseTrip){
   let place=card.place;
   if(!place){
    const {plan}=await ctx.api('/api/plans/'+card.id+'/run');
    if(!valid())return;
    place=firstPlace(plan.stops||[],tripDay);
   }
   if(place?.id||place?.placeId){
    for(const id of poiPhotoUrls(place).filter(isAmapPhoto).slice(0,2)){
     if(await tryItem({id},'amap')){currentScene.shown=paintKey;return;}
    }
   }
  }
  if(card?.action==='diary'&&settings.return){
   const item=(await library()).find(p=>p.noteId==='trip-'+card.id+'-'+card.date&&p.date===ctx.today);
   if(await tryItem(item,'visit')){currentScene.shown=paintKey;return;}
  }
  if(card?.action==='ask'&&settings.recall.length&&!ctx.items.some(p=>p.status==='ended'&&(p.date===ctx.today||p.endDate===ctx.today||p.selectedDates?.includes(ctx.today)))){
   const memory=anniversary(await library(),settings.recall,ctx.today);
   if(await tryItem(memory,'memory')&&valid()){
    currentScene.shown=paintKey;
    currentScene.draw({action:'memory',noteId:memory.noteId,note:memory.date.slice(0,4)+' 年的今天',go:'回看日记'});
    return;
   }
  }
 }catch{/* 不借用其他地点的照片 */}
 if(!valid())return;
 const fixed=settings.fixed;
 try{
  if(fixed&&(!fixed.noteId||(await library()).some(p=>same(p,fixed)))&&await tryItem(fixed,'fixed'))return;
 }catch{}
 if(valid())commitPrint(preset,'preset','preset');
}
export function setPostcardScene(card,ctx,draw){
 const id=JSON.stringify([card.action,card.id,card.date,card.place?.id,card.note,ctx.today]);
 scene={card,ctx,draw,id,shown:id===scene?.id?scene.shown:null};
 void paintSmall();
}
function paintTargets(){
 const card=target==='card';
 options.hidden=!card;
 dialog.querySelector('.cover-modes').hidden=card;
 for(const b of dialog.querySelectorAll('[data-target]'))b.setAttribute('aria-pressed',String(b.dataset.target===target));
 for(const k of ['breeze','trip','return'])byId('print-'+k).checked=draft.print[k];
 const fixed=draft.print.fixed;
 const preview=options.querySelector('img');
 preview.onerror=()=>{preview.onerror=null;preview.src=preset};
 preview.src=fixed?.blob?localUrl(fixed):fixed?.id||preset;
 byId('print-reset').hidden=!fixed;
 byId('forget-recall').hidden=!card||!draft.print.recall.length;
 dialog.querySelectorAll('button:not([value="cancel"]),input').forEach(el=>el.disabled=loading);
}
function drawLibrary(){
 const card=target==='card',list=byId('diary-grid');
 list.replaceChildren();
 byId('diary-hint').textContent=diaryLibrary===null?'正在读取…':!diaryLibrary.length?'还没有可选的日记照片。':card?'点照片固定在拍立得。勾选日期，允许这张照片在「那年今天」出现。':'点照片固定为大照片。';
 for(const item of diaryLibrary||[]){
  const wrap=document.createElement('div'),b=document.createElement('button'),pic=new Image();
  b.type='button';pic.loading='lazy';pic.src=item.id;pic.alt=item.date;
  b.setAttribute('aria-pressed',String(card?same(draft.print.fixed,item):draft.mode==='fixed'&&same(draft.diary,item)));
  b.append(pic);wrap.append(b);
  b.onclick=()=>{
   if(loading||!draft)return;
   if(card)draft.print.fixed=item;
   else Object.assign(draft,{mode:'fixed',id:item.id,diary:item});
   render();drawLibrary();
  };
  if(card){
   const c=document.createElement('input'),label=document.createElement('label');
   c.type='checkbox';c.checked=draft.print.recall.some(a=>same(a,item));
   c.onchange=()=>{
    if(!draft)return;
    draft.print.recall=draft.print.recall.filter(a=>!same(a,item));
    if(c.checked)draft.print.recall.push({id:item.id,noteId:item.noteId});
    paintTargets();
   };
   c.setAttribute('aria-label',item.date+' 那年今天');
   label.append(c,item.date.replaceAll('-','.'));wrap.append(label);
  }
  list.append(wrap);
 }
}
chooser.ontoggle=async()=>{
 if(!chooser.open||!draft)return;
 const v=editorVersion;
 drawLibrary();
 try{
  const items=await readDiary();
  if(editorVersion!==v||!draft)return;
  diaryLibrary=items;drawLibrary();paintTargets();
 }catch{if(editorVersion===v)byId('diary-hint').textContent='读取失败，请收起后重试。'}
};
byId('forget-recall').onclick=()=>{draft.print.recall=[];drawLibrary();paintTargets();};
for(const k of ['breeze','trip','return'])byId('print-'+k).onchange=e=>draft.print[k]=e.target.checked;
byId('print-reset').onclick=()=>{delete draft.print.fixed;render();drawLibrary();pruneUrls();};
byId('print-import').onclick=()=>byId('print-files').click();
byId('print-files').onchange=async e=>{
 const file=e.target.files[0],v=editorVersion;e.target.value='';
 if(!file||!draft||loading)return;
 loading=true;render('正在准备照片…');
 try{
  const item=await albumPhoto(file);
  if(editorVersion!==v||!draft)return;
  draft.print.fixed=item;loading=false;render();drawLibrary();pruneUrls();
 }catch{if(editorVersion===v){loading=false;render('照片无法读取，请换一张。')}}
};

let database;
function openDatabase(){
  if(!database)database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('renwoxing-home-cover',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('preferences');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  }).catch(error=>{database=null;throw error;});
  return database;
}
async function preference(value){
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('preferences',value?'readwrite':'readonly');
    const store=tx.objectStore('preferences');
    const req=value?store.put(value,'main'):store.get('main');
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
    tx.onerror=()=>reject(tx.error);
  });
}
async function travelPhotos(){
  const response=await fetch('/api/home-photos');
  if(!response.ok)throw Error('旅行照片暂时读不到');
  return (await response.json()).photos.map(({url,name})=>({id:url,name}));
}
function choices(settings){return [...settings.album,...travel,...(settings.mode==='fixed'&&settings.diary?[settings.diary]:[])];}
function localUrl(item){
  if(!localUrls.has(item.id))localUrls.set(item.id,URL.createObjectURL(item.blob));
  return localUrls.get(item.id);
}
function pruneUrls(){
  const keep=new Set([...saved.album,...collect(saved.print.fixed),...(dialog.open&&draft?[...draft.album,...collect(draft.print.fixed)]:[])].map(item=>item.id));
  for(const [id,url] of localUrls)if(!keep.has(id)){URL.revokeObjectURL(url);localUrls.delete(id);}
}
function setImage(src,owned=''){
  if(photo.getAttribute('src')!==src)photo.src=src;
  if(displayedBlob&&displayedBlob!==owned)URL.revokeObjectURL(displayedBlob);
  displayedBlob=owned;
}
async function display(item){
  const version=++imageVersion;
  if(!item){current='';setImage(original);return;}
  let owned='';
  try{
    let url;
    if(item.blob)url=localUrl(item);
    else{
      if(item.noteId&&!(await readDiary()).some(p=>same(p,item)))throw Error();
      const response=await fetch(item.id);
      if(!response.ok)throw Error();
      if(version!==imageVersion)return;
      owned=URL.createObjectURL(await response.blob());url=owned;
    }
    const ready=new Image();ready.src=url;await ready.decode();
    if(version!==imageVersion){if(owned)URL.revokeObjectURL(owned);return;}
    current=item.id;setImage(url,owned);
  }catch{
    if(owned)URL.revokeObjectURL(owned);
    if(version===imageVersion){current=item.id;setImage(original);}
  }
}
function schedule(){
  clearTimeout(timer);
  if(!active||document.hidden||dialog.open||saved.mode!=='slides')return;
  const items=choices(saved);
  if(items.length<2)return;
  timer=setTimeout(async()=>{
    await display(items[(items.findIndex(item=>item.id===current)+1)%items.length]);
    schedule();
  },6000);
}
function apply(){
  readyForPrint=true;
  void paintSmall();
  const items=choices(saved);
  const id=saved.mode==='fixed'?saved.id:current;
  const selected=items.find(item=>item.id===id);
  display(saved.mode==='preset'?null:selected||(saved.mode==='slides'?items[0]:null));
  schedule();
}
async function homeCoverView(visible){
  active=visible;readyForPrint=false;
  const version=++viewVersion;
  clearTimeout(timer);
  if(!visible){imageVersion++;paintRevision++;scene=null;
    if(saved.diary)setImage(original);
    if(paintKey!=='preset'){commitPrint(preset,'preset','preset');paintKey='';}
    if(dialog.open)dialog.close();return;}
  try{
    const pref=await preference()||defaults();
    if(version!==viewVersion||dialog.open)return;
    saved=preferences(pref);
    if(saved.mode!=='preset'){
      try{const items=await travelPhotos();if(version!==viewVersion||dialog.open)return;travel=items;}catch{}
    }
    if(version===viewVersion&&!dialog.open)apply();
  }catch{if(version===viewVersion&&!dialog.open)display(null);}
}
document.addEventListener('visibilitychange',schedule);
const grid=byId('cover-grid'),status=byId('cover-status'),save=byId('cover-save');
let pageSize=24;
function render(message=''){
  paintTargets();
  const items=choices(draft);
  for(const button of dialog.querySelectorAll('[data-mode]'))button.setAttribute('aria-pressed',String(button.dataset.mode===draft.mode));
  byId('cover-options').hidden=target==='card'||draft.mode==='preset';
  byId('cover-import').textContent=draft.album.length?'更换相册选片':'选择相册照片';
  grid.replaceChildren();
  if(target==='main'&&draft.mode!=='preset'){
    for(const item of items.slice(0,pageSize)){
      const button=document.createElement('button');button.type='button';button.dataset.photo=item.id;
      button.setAttribute('aria-label','固定照片：'+item.name);
      button.setAttribute('aria-pressed',String(draft.mode==='fixed'&&draft.id===item.id));
      const img=new Image();img.alt='';img.loading='lazy';img.src=item.blob?localUrl(item):item.id;
      button.append(img);grid.append(button);
    }
    if(items.length>pageSize){
      const more=document.createElement('button');more.type='button';more.textContent='更多照片';
      more.onclick=()=>{pageSize+=24;render();};grid.append(more);
    }
  }
  status.textContent=message||(target==='card'?'没有对应照片时，显示你选的照片。':draft.mode==='preset'?'':!items.length?'还没有旅行照片，可以从相册选择。':draft.mode==='slides'?'每 6 秒换一张，点照片可定格。':'点选想留在首页的照片。');
  save.disabled=loading||(draft.mode==='fixed'&&!items.some(p=>p.id===draft.id))||(draft.mode==='slides'&&!items.length);
}
const coverEdit=byId('cover-edit');
function inPencil(e){
 const b=coverEdit.getBoundingClientRect();
 return Math.hypot(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)<=Math.min(b.width,b.height)/2;
}
let pencilStart=null;
coverEdit.addEventListener('pointerdown',e=>{pencilStart=inPencil(e);});
coverEdit.addEventListener('pointercancel',()=>{pencilStart=false;});
coverEdit.onclick=async e=>{
  const blocked=e.detail>0&&(pencilStart===false||!inPencil(e));pencilStart=null;
  if(blocked||dialog.open)return;
  const version=++editorVersion;
  ++viewVersion;++imageVersion;clearTimeout(timer);
  target="main";chooser.open=false;diaryLibrary=null;dialog.showModal();draft=preferences(saved);pageSize=24;loading=true;
  render('正在读取照片…');
  try{
    const [pref,library]=await Promise.all([preference(), travelPhotos().then(items=>({items})).catch(()=>({error:true}))]);
    if(version!==editorVersion)return;
    if(pref)saved=preferences(pref);
    if(saved.diary||saved.print.fixed?.noteId){
      const list=await readDiary().catch(()=>null);
      if(version!==editorVersion)return;
      if(list){
        if(saved.diary&&!list.some(p=>same(p,saved.diary))){delete saved.diary;saved.mode='preset';saved.id='';}
        if(saved.print.fixed?.noteId&&!list.some(p=>same(p,saved.print.fixed)))delete saved.print.fixed;
      }
    }
    if(library.items)travel=library.items;
    draft={...preferences(saved),id:saved.mode==='slides'?current:saved.id};
    loading=false;render(library.error?'旅行照片暂时读不到，重新打开可重试。':'');
  }catch{if(version===editorVersion){loading=true;render('无法读取此设备的封面设置，请关闭后重试。');}}
};
dialog.addEventListener('click',event=>{
  if(loading)return;
  const tab=event.target.closest('[data-target]');
  if(tab){
    if(tab.dataset.target!==target&&target==='main'&&save.disabled){draft={...saved,print:draft.print};}
    target=tab.dataset.target;render();if(chooser.open)drawLibrary();return;}
  const choice=event.target.closest('[data-mode],[data-photo]');
  if(!choice)return;
  if(choice.dataset.photo){draft.mode='fixed';draft.id=choice.dataset.photo;}
  else{
    draft.mode=choice.dataset.mode;
    if(draft.mode==='fixed'&&!choices(draft).some(item=>item.id===draft.id))draft.id=current||choices(draft)[0]?.id||'';
  }
  render();if(chooser.open)drawLibrary();
});
dialog.addEventListener('close',()=>{++editorVersion;draft=null;chooser.open=false;diaryLibrary=null;byId("diary-grid").replaceChildren();loading=false;grid.replaceChildren();pruneUrls();if(active)apply();});
save.onclick=async()=>{
  if(save.disabled)return;
  const version=editorVersion,next=preferences(draft);
  if(next.mode!=='fixed'||next.id!==next.diary?.id)delete next.diary;
  loading=true;render('正在保存…');
  try{
    await preference(next);saved=next;
    if(version===editorVersion)dialog.close();
    else if(active&&!dialog.open)apply();
  }catch{if(version===editorVersion){loading=false;render('未能保存，请重试。');}}
};
async function albumPhoto(file){
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.85));
    if(!blob)throw Error();
    return {id:'local-'+Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),name:file.name,blob};
  }finally{URL.revokeObjectURL(url);}
}
const files=byId('cover-files');
byId('cover-import').onclick=()=>{if(!loading)files.click();};
files.onchange=async()=>{
  const selected=Array.from(files.files),version=editorVersion;
  files.value='';
  if(!selected.length||!draft)return;
  loading=true;render('正在准备照片…');
  try{
    const album=[];
    for(const file of selected){if(version!==editorVersion)return;album.push(await albumPhoto(file));}
    if(version!==editorVersion)return;
    draft={print:draft.print,album,mode:album.length>1?'slides':'fixed',id:album[0].id};pageSize=24;
    loading=false;pruneUrls();render();
  }catch{if(version===editorVersion){loading=false;render('照片无法读取，请重新选择。');}}
};

const home=byId('home-heading');
function updateView(){
  const visible=document.body.dataset.view==='home'&&!home.hidden;
  if(visible!==active)homeCoverView(visible);
}
new MutationObserver(updateView).observe(document.body,{attributes:true,attributeFilter:['data-view']});
updateView();
