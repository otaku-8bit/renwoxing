// 只从已落到日期上的普通地点取名。引用、备选、票面、住址、同行人和备注不进分享对象。
const shareable=new Set(['coffee','exhibition','dinner','walk','activity']);
export function invitationDays(plan,workspace){
 const stops=new Map((plan.stops||[]).map(stop=>[stop.place?.id,stop]));
 return (workspace.days||[]).filter(day=>/^\d{4}-\d\d-\d\d$/.test(day.date)).map(day=>({
  date:day.date,
  places:day.items.filter(p=>shareable.has(p.category)&&!p.ticketId&&!p.ticketLocked&&(!plan.request?.origin?.id||p.id!==plan.request.origin.id)).map(place=>{
   const stop=place.id?stops.get(place.id):null;
   const time=stop&&!stop.timeUncertain&&(!stop.date||stop.date===day.date)&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(stop.begin)?stop.begin:'';
   const prev=day.items[day.items.indexOf(place)-1],t=stop?.travel;
   const from=stop&&plan.stops[plan.stops.indexOf(stop)-1];
   // 只有日程与实际排程都直接相邻的普通站，才会携带公开路程。
   const mode={walking:'步行',driving:'驾车',taxi:'打车',transit:'公交',bicycling:'骑行'}[t?.transport];
   const safe=prev?.id&&shareable.has(prev.category)&&!prev.ticketLocked&&!prev.ticketId&&prev.id!==plan.request?.origin?.id&&
    String(prev.name||'').trim()&&prev.id===from?.place?.id&&stop?.date===day.date&&from?.date===day.date;
   const leg=safe&&mode&&['sample','amap','user'].includes(t.source)&&Number.isFinite(t.minutes)&&t.minutes>0
    ?[t.source==='sample'?'示例估算':'',mode,Number.isFinite(t.distanceKm)&&t.distanceKm>0?
     (t.distanceKm<1?Math.round(t.distanceKm*1000)+' m':Number(t.distanceKm.toFixed(2))+' km'):'','约 '+t.minutes+' 分钟'].filter(Boolean).join(' · '):'';
   return {...(leg?{leg}:{}),name:String(place.name||'').replace(/\s+/g,' ').trim(),time};
  }).filter(p=>p.name)
 })).filter(day=>day.places.length);
}

export function invitationLines(days,timed=false,{legs=false,title='一起去走走？',note='你最想去哪一站？我们可以一起改。'}={}){
 const lines=[];
 for(const day of days){
  const visible=day.places.filter(p=>!p.hidden);
  if(!visible.length)continue;
  lines.push(['date',day.date]);
  day.places.forEach((place,i)=>{
   if(place.hidden)return;
   if(legs&&place.leg&&i&&!day.places[i-1].hidden)lines.push(['leg',place.leg]);
   lines.push(['place',(timed&&place.time?place.time+'  ':'')+place.name]);
  });
 }
 return lines.length?[['title',title.trim()||'一起去走走？'],...lines,...(note.trim()?[['note',note.trim().replace(/\s+/g,' ')]]:[])]:[];
}

// 限定在这趟行程。只根据已安排的类型和地点名称提示，不推测用户长期喜好或场馆规则。
export function prepareSuggestions(days,items=[],briefs=[]){
 // 只认排入日历时用户选择带来的标签。最后一个对应地点移出当天后，标签即失效。
 const labels=new Set();
 for(const day of days){
  const brief=Array.isArray(briefs)&&briefs.find(b=>b?.date===day.date);
  if(!Array.isArray(brief?.ids)||!Array.isArray(brief.notes))continue;
  if(day.items?.some(p=>p.id&&brief.ids.includes(p.id)))for(const label of brief.notes)labels.add(label);
 }
 const places=days.flatMap(day=>day.items||[]);
 const has=category=>places.some(p=>p.category===category);
 const named=re=>places.some(p=>shareable.has(p.category)&&re.test(p.name));
 const result=[];
 function offer(name,reason,match){
  if(!items.some(item=>!item.memo&&match.test(String(item.name).replace(/\s/g,''))))result.push({name,reason});
 }
 if(has('lodging')||places.some(p=>p.ticketId||['rail','flight'].includes(p.journeyMode)))
  offer('出行证件','出发前核对预订时用的证件。',/证件|身份证|护照|通行证/);
 if(has('exhibition')||named(/博物馆|美术馆|科技馆|音乐会|剧院/))
  offer('入场凭证','先看是否要预约，订好后留张截图。',/预约|入场|门票|电子票/);
 const transit=p=>p.category==='journey'&&['rail','flight','bus','boat'].includes(p.journeyMode);
 if(days.some(d=>d.items?.filter(transit).length>=2))
  offer('换乘路线','同一天有几段交通，先核对到站和下一段出发地。',/换乘|中转|换站/);
 else if(places.some(transit))
  offer('出发站点','核对车站或航站楼，再留出进站和安检时间。',/出发站|出发车站|进站|航站楼/);
 if(labels.has('少走路')||labels.has('陪长辈'))
  offer('落客点位置','核对下车点到入口的距离，看看沿途哪里能歇脚。',/落客点|下车点|休息点|无障碍/);
 if(labels.has('亲子出行'))
  offer('儿童用品','按孩子的作息留段休息时间，带上平时用的物品。',/儿童用品|宝宝用品|母婴用品/);
 if(labels.has('初次约会')||labels.has('朋友聚会')||labels.has('想多聊天'))
  offer('集合点定位',labels.has('朋友聚会')?'把具体入口发给大家，晚到的人也好找。':'把碰头的入口发给对方，问问时间和位置方不方便。',/集合点|碰头|见面地点/);
 if(named(/登山|徒步|古道|山径/))
  offer('返程路线','看看天黑前从哪儿折返，提前存好离线地图。',/返程路线|下山路线|离线地图/);
 if(named(/海滩|沙滩|漂流|水上乐园|温泉/))
  offer('替换衣物','玩水后换身干衣服，回程更舒服。',/替换衣|备用衣|换洗|干衣/);
 if(has('walk')||named(/步道|徒步|登山|古道/))
  offer('好走的鞋','有一段要步行，穿双熟悉的鞋。',/鞋/);
 if(has('dinner')&&result.length<2)
  offer('订位信息','如果订了位，留好时间和订位名。',/订位|订座|餐厅预订/);
 return result.slice(0,2);
}

// 文本和图片共用同一份可见行。画布不依赖地图、照片或外部字体。
function draw(canvas,lines){
 const styles={
  leg:['13px sans-serif','#576b83',19,5],
  title:['bold 25px serif','#423948',35,18],
  date:['bold 14px sans-serif','#45677a',22,17],
  place:['17px sans-serif','#403b41',25,6],
  note:['15px sans-serif','#765464',23,24],
 };
 const ctx=canvas.getContext('2d');
 if(!ctx)return false;
 let y=12;
 const rows=[];
 for(const [type,text] of lines){
  const [font,color,height,margin]=styles[type];
  ctx.font=font;y+=margin;
  const x=['leg','place'].includes(type)?42:24;
  let line='',first=true;
  function put(){
   rows.push({line,font,color,x,y,bullet:type==='place'&&first});
   y+=height;line='';first=false;
  }
  for(const char of text){
   if(line&&ctx.measureText(line+char).width>(type==='title'?278:340)-x)put();
   line+=char;
  }
  put();
 }
 const h=y+24,scale=Math.min(3,8000/h);
 if(scale<1)return false;
 canvas.width=Math.ceil(364*scale);canvas.height=Math.ceil(h*scale);
 ctx.scale(scale,scale);ctx.fillStyle='#fff5ec';ctx.fillRect(0,0,366,h+2);
 ctx.fillStyle='#e6bd70';ctx.beginPath();ctx.arc(314,42,10,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#967a8c';ctx.lineWidth=1.8;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(284,57);ctx.quadraticCurveTo(295,51,306,57);ctx.quadraticCurveTo(318,63,337,54);ctx.stroke();
 ctx.textBaseline='top';
 for(const {line,font,color,x,y,bullet} of rows){
  if(bullet){ctx.fillStyle='#aa7952';ctx.beginPath();ctx.arc(28,y+9,3,0,Math.PI*2);ctx.fill();}
  ctx.font=font;ctx.fillStyle=color;ctx.fillText(line,x,y);
 }
 return true;
}

export function openPlanInvite(plan,workspace,closeIcon){
 const days=invitationDays(plan,workspace);
 const dialog=document.createElement('dialog');
 dialog.className='wb-invite';
 dialog.setAttribute('aria-label','分享行程');
 dialog.innerHTML='<header><h2>分享行程</h2><button type="button" aria-label="关闭分享" data-exit>'+closeIcon+'</button></header>'+
  '<section><p data-privacy>只分享下方预览。可隐藏想保密的地点。</p>'+
  '<div class="wb-invite-view"><canvas role="img"></canvas><pre hidden></pre></div>'+
  '<div data-options><label><input type="checkbox" data-times> 预计时间</label><label><input type="checkbox" data-legs checked> 路程</label><details><summary>选择地点</summary></details></div>'+
  '<details class="invite-edit"><summary>编辑标题和留言</summary><input maxlength="32" aria-label="邀请标题" value="一起去走走？"><textarea rows="2" maxlength="100" aria-label="邀请留言">你最想去哪一站？我们可以一起改。</textarea></details></section>'+
  '<p role="status"></p><footer><button type="button" data-copy>复制文字</button><button type="button" data-image>导出图片</button><button type="button" data-share>转发</button></footer>';
 const q=selector=>dialog.querySelector(selector);
 const canvas=q('canvas'),status=q('[role=status]'),times=q('[data-times]');
 const share=q('[data-share]'),copy=q('[data-copy]'),image=q('[data-image]');
 const native=Boolean(globalThis.Capacitor?.isNativePlatform?.());
 if(native)image.textContent='截屏预览';
 if(plan.hasPendingEdit||plan.request?.isDraft)q('[data-privacy]').textContent='预览来自当前草稿。可隐藏想保密的地点。';
 const canShare=typeof navigator.share==='function';
 share.hidden=!canShare;
 const places=days.flatMap(d=>d.places);
 const legs=q('[data-legs]'),title=q('.invite-edit input'),note=q('.invite-edit textarea');
 legs.parentElement.hidden=!places.some(p=>p.leg);
 q('.invite-edit').hidden=!places.length;
 times.parentElement.hidden=!places.some(p=>p.time);
 if(!places.length){
  q('[data-privacy]').textContent='先把想去的地点加入某一天，再来分享。住宿和交通不会发出去。';
  q('[data-options]').hidden=true;
 }
 for(const day of days){
  for(const place of day.places){
   const label=document.createElement('label'),check=document.createElement('input');
   check.type='checkbox';check.checked=true;
   check.addEventListener('change',()=>{place.hidden=!check.checked;paint();});
   label.append(check,day.date.slice(5)+' · '+place.name);
   q('details').append(label);
  }
 }
 let text='';
 function paint(){
  const lines=invitationLines(days,times.checked,{legs:legs.checked,title:title.value,note:note.value});
  text=lines.map(row=>row[1]).join('\n');
  status.textContent=!text&&places.length?'至少选一个地点。':'';
  q('footer').hidden=!text;
  q('.wb-invite-view').hidden=!text;
  if(!text){
   canvas.width=0;canvas.removeAttribute('aria-label');q('pre').textContent='';return;
  }
  let drawn=false;
  try{drawn=draw(canvas,lines);}catch{}
  image.hidden=canvas.hidden=!drawn;
  canvas.setAttribute('aria-label',text);
  q('pre').hidden=drawn;q('pre').textContent=text;
 }
 times.onchange=legs.onchange=title.oninput=note.oninput=paint;
 q('[data-exit]').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 share.onclick=async()=>{
  try{await navigator.share({text});}catch(e){if(e.name!=='AbortError')status.textContent='暂时无法转发，可以复制文字。';}
 };
 copy.onclick=async()=>{
  const value=text;
  try{
   if(native)await (await import('@capacitor/clipboard')).Clipboard.write({string:value});
   else await navigator.clipboard.writeText(value);
   status.textContent='已复制行程。';return;
  }catch{}
  if(!dialog.open||text!==value)return;
  const field=document.createElement('textarea');
  field.value=value;field.readOnly=true;field.style.cssText='position:fixed;opacity:0;left:0;top:0';
  dialog.append(field);field.select();
  let ok=false;
  try{ok=document.execCommand('copy');}catch{}
  field.remove();copy.focus();
  if(!ok){canvas.hidden=true;q('pre').hidden=false;}
  status.textContent=ok?'已复制行程。':'请长按上方文字复制。';
 };
 image.onclick=async()=>{
  // 现有安卓壳不接收 blob 下载。仅展示干净的图，背景遮实以免截到地图或住址。
  if(native){
   const preview=document.createElement('dialog'),back=document.createElement('button');
   preview.className='wb-invite-capture';preview.setAttribute('aria-label','截屏预览');
   back.textContent='轻触画面返回';preview.onclick=()=>preview.close();
   preview.append(canvas,back);dialog.append(preview);
   const timer=setTimeout(()=>{back.style.opacity='0';},1800);
   preview.onclose=()=>{clearTimeout(timer);q('.wb-invite-view').prepend(canvas);preview.remove();};
   preview.showModal();preview.scrollTop=0;return;
  }
  image.disabled=true;
  try{
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob||!dialog.open)throw Error();
   const a=document.createElement('a');
   a.href=URL.createObjectURL(blob);a.download='一起去走走.png';
   dialog.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),5000);
   status.textContent='如果没有下载，可以截屏或复制文字。';
  }catch{status.textContent='暂时无法导出，试试截屏或复制文字。';}
  finally{image.disabled=false;}
 };
 document.body.append(dialog);dialog.showModal();paint();
}
