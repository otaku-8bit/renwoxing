// Folder-like navigation: preserve the entry path and truncate on ancestor returns.
const roots=new Set(['home','profile','inspiration','diary']);
export const resolveView=view=>view==='route'?'edit':['upcoming','history'].includes(view)?'trips':view;
const defaults={plan:['home','plan'],pick:['home','plan','pick'],trips:['home','trips'],edit:['home','trips','edit'],date:['home','trips','edit','date'],stamps:['profile','stamps'],relationships:['profile','relationships']};
// Transition direction describes the existing path; it never changes it.
export function viewMotionDirection(from,to,path=[],explicit=null){
 if(!from||from===to)return null;
 if(explicit==='back')return -1;
 const tabs=['home','inspiration','diary','profile'];
 if(tabs.includes(from)&&tabs.includes(to))return Math.sign(tabs.indexOf(to)-tabs.indexOf(from));
 return path.includes(to)?-1:1;
}
export function createViewMotion({elementFor,reduceMotion,motionPreference}){
 let running=null;
 motionPreference?.addEventListener?.('change',event=>{if(event.matches&&running){running.cancel();running=null;}});
 return (from,to,path,explicit)=>{
  if(running){running.cancel();running=null;}
  const direction=viewMotionDirection(from,to,path,explicit),target=elementFor(to);
  if(!direction||!target||reduceMotion()||typeof target.animate!=='function')return;
  if(explicit==='departure')return; // The full-screen departure transition owns this reveal.
  const tabChange=roots.has(from)&&roots.has(to);
  const distance=tabChange?5:12;
  const duration=tabChange?150:(direction<0?175:215);
  running=target.animate([
   {opacity:tabChange ? 0.9 : 0.96,transform:`translateX(${direction*distance}px)`},
   {opacity:1,transform:'translateX(0)'}
  ],{duration,easing:'cubic-bezier(.2,.75,.25,1)'});
 };
}
export function createNavigation(){
 let path=[];
 return {
  get path(){return [...path];},
  visit(view,{descend=false}={}){
   view=resolveView(view);
   if(path.at(-1)===view)return [...path];
   if(roots.has(view))path=[view];
   else if(!path.length)path=defaults[view]||['home',view];
   else {const index=path.lastIndexOf(view);if(index>=0&&!descend)path=path.slice(0,index+1);else path.push(view);}
   return [...path];
  },
  backTo(index){if(!Number.isInteger(index)||index<0||index>=path.length-1)return null;path=path.slice(0,index+1);return path.at(-1);},
  // 直达链接（?view=xxx）用：模块装载时先落过一次 showView('home')，
  // 不清掉的话 path 会变成 首页 + 目标页，面包屑就成了「计划 / 出行者印记」。
  reset(){path=[];}
 };
}

// 共享操作与视觉语义
// 操作图标使用同一 24 单位网格。只允许使用本地字形和预定义的入口，绝不拼接用户数据。
const glyphs = Object.freeze({
  activity: '<path d="m4 18 5-9 4 6 3-5 5 8H4Z"/>',
  coffee: '<path d="M4 5h12v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V5Zm12 1h2a3 3 0 0 1 0 6h-2M3 21h16"/>',
  exhibition: '<path d="m3 8 9-5 9 5H3Zm2 3v8m7-8v8m7-8v8M3 22h18"/>',
  dinner: '<path d="M5 3v6m4-6v6M3 3v5a4 4 0 0 0 8 0V3M7 12v10M18 3v19m0-19c-4 3-4 10 0 10"/>',
  walk: '<path d="m12 2-6 8h3l-5 7h7v5h2v-5h7l-5-7h3l-6-8Z"/>',
  lodging: '<path d="M3 21V5h11v16M14 10h7v11M1 21h22M7 9h3m-3 4h3m-3 4h3m7-3h1m-1 4h1"/>',
  journey: '<rect x="5" y="3" width="14" height="16" rx="3"/><path d="M5 10h14M8 22l2-3m4 0 2 3M8 14h1m6 0h1"/>',
  place: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  origin: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m3 11v-3a6 6 0 0 0-3-5"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  mustgo: '<path d="M6 21V4"/><path d="M6 5h11l-3 4 3 4H6"/>',
  similar: '<path d="M4 9h15M16 6l3 3-3 3M20 15H5M8 12l-3 3 3 3"/>',
  edit: '<path d="m4 20 1-4.5L16.8 3.7a1.7 1.7 0 0 1 2.4 0l1.1 1.1a1.7 1.7 0 0 1 0 2.4L8.5 19Z"/><path d="m15 5.5 3.5 3.5"/>',
  map: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"/>',
  live: '<path d="m20 4-5 16-4-7-7-4 16-5Zm-9 9 6-6"/>',
  interests: '<path d="M4 9V5a1 1 0 0 1 1-1h4l11 11-5 5L4 9Z"/><circle cx="8.5" cy="8.5" r="1.2"/>',
  settings: '<path d="M12 3v3m0 12v3M3 12h3m12 0h3"/><rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 10h6m-6 4h4"/>',
  diary: '<path d="M6 3.5h11.5a2 2 0 0 1 2 2V20H7a2.5 2.5 0 0 1-2.5-2.5V5A1.5 1.5 0 0 1 6 3.5Zm-1.5 14a2.5 2.5 0 0 1 2.5-2.5h12.5M9 7.5h6m-6 3h3.5M8 17.5h11"/>',
  inspiration: '<path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6L12 3Z" stroke-linejoin="round"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/>',
  cycle: '<path d="M4.5 12a7.5 7.5 0 0 1 10.3-7M19.5 12a7.5 7.5 0 0 1-10.3 7M12.4 2.3l2.7 2.8-3.4 1.7m-.1 14.9-2.7-2.8 3.4-1.7"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3.5 11h17M8 15.5h2.5m3 0H16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  forward: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m5.5 9 6.5 6.5L18.5 9"/>',
  add: '<path d="M4 12h16M12 4v16"/>',
  minus: '<path d="M4 12h16"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-.9 6M20 4v6h-6"/>',
  external: '<path d="M6 18 18 6M6.5 6H18v11.5"/>',
  paperclip: '<path d="M18.8 11.1 20 9.8a4.9 4.9 0 0 0-7.1-6.7l-10 10.6a4.2 4.2 0 0 0 6.1 5.8l9-9.6a2.5 2.5 0 0 0-3.7-3.5l-8.1 8.7" transform="translate(.35 .65)"/>',
  chat: '<path d="M14.4 6.45a10 10 0 0 0-4-.76c-4.84.09-8.64 3-8.6 6.86.02 2 1.09 3.65 2.89 4.95L3.5 21.4l4.25-2.56q1.23.32 2.55.29c4.72-.02 8.49-3 8.49-6.78 0-1-.22-1.79-.68-2.57"/><path d="M19 1.75c.53 2.72.92 3.09 3.43 3.66-2.51.44-3.04.98-3.47 3.56-.5-2.57-.89-3.12-3.4-3.56C18 4.85 18.5 4.42 19 1.75Z" stroke-width="1.4"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M6 10H4v10h16V10h-2"/>',
  send: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
  lock: '<rect x="4" y="10.5" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2.5"/>',
  ok: '<path d="m4 12 5 5 11-11"/>',
  warning: '<path d="m10 4-8 14a2 2 0 0 0 2 3h16a2 2 0 0 0 2-3L14 4a2.3 2.3 0 0 0-4 0ZM12 9v4m0 4h.02"/>',
  move: '<g stroke="none" fill="currentColor"><circle cx="9" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="15" cy="18" r="1.4"/></g>',
  like: '<path d="M12 21 4.55 13.7C-.41 8.74 5.96 1.32 11.12 6.2l.88.88.88-.88c5.16-4.88 11.53 2.54 6.57 7.5Z"/>',
  compose: '<path d="M13 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7M16 4l4 4M10 14l1-4 7-7a2.1 2.1 0 0 1 3 3l-7 7-4 1Z" stroke-linejoin="round"/>',
  social: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8" stroke-linecap="round"/>',
  thinking: '<path d="M9 18h6m-5 3h4M8.1 14.4a6 6 0 1 1 7.8 0c-.9.7-.9 1.5-.9 2.6H9c0-1.1 0-1.9-.9-2.6Z"/>',
  cost: '<path d="M5 4v16l3-2 2 2 2-2 2 2 2-2 3 2V4l-3 2-2-2-2 2-2-2-2 2zM9 10h6m-6 4h4"/>',
  camera: '<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.6"/><path d="M8.4 6 9.6 3.8h4.8L15.6 6"/>',
  gallery: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.4" cy="9.6" r="1.5"/><path d="m4.2 17.1 4.5-4 3.5 2.9 3.5-4.1 3.9 4.9"/>',
  bag: '<rect x="5" y="7" width="14" height="14" rx="3"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
  mapTools: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="9" cy="17" r="2" fill="currentColor"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  film: '<path d="M4 10h16v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8Zm0 0-1-4 15.5-3.5 1 4L4 10Zm4-5 3 3m2-4 3 3"/>',
  clipboard: '<rect x="8" y="2" width="8" height="5" rx="1.5"/><path d="M8 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 12h8m-8 4h5"/>',
  glowRing: '<rect x="6.6" y="6.6" width="10.8" height="10.8" rx="2.6"/><rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5.4"/>',
  glowWash: '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5.4"/><path d="M7 15.2c1.4-2.6 2.6-3.9 5-3.9s3.6 1.3 5 3.9"/>',
  glowBar: '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5.4"/><path d="M3.2 8.4h17.6"/>',
  sun: '<circle cx="12" cy="12" r="4.1"/><path d="M12 2.4v2.2M12 19.4v2.2M2.4 12h2.2M19.4 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6"/>',
  flip: '<path d="M4.4 9.3A8 8 0 0 1 19 7.2"/><path d="M19 3.6v3.9h-3.9"/><path d="M19.6 14.7A8 8 0 0 1 5 16.8"/><path d="M5 20.4v-3.9h3.9"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v4.6h-4.6"/>',
  mirror: '<path d="M12 3.6v16.8"/><path d="M8.4 6.8 3.4 12l5 5.2z"/><path d="M15.6 6.8 20.6 12l-5 5.2z" stroke-dasharray="2 2"/>',
});

// 名字由用途决定。地图和相册等相同的图形可以承担不同动作，不能按文字猜路由。
const actions = {
  home: ['calendar','计划'], trips: ['map','行程'], live: ['live','在路上'],
  inspiration: ['inspiration','灵感'], diary: ['diary','日记'], profile: ['person','个人'],
  cycle: ['cycle','旅途'], time: ['calendar','时间'], places: ['place','地点'], people: ['people','同行人'],
  relationships: ['people','关系档案'], interests: ['interests','兴趣偏好'], settings: ['settings','AI 与地图设置'],
  reader: ['paperclip','贴攻略'], ask: ['chat','问 AI'], assistant: ['chat','行程助手'], send: ['send','发送'],
  mapTools: ['mapTools','地图工具'], zoomIn: ['add','放大地图'], zoomOut: ['minus','缩小地图'],
  reload: ['refresh','重新加载地图'], fit: ['fit','查看全部'], locate: ['locate','当前位置'], film: ['film','影视取景地'],
  prevMonth: ['back','上个月'], nextMonth: ['forward','下个月'],
  prevStop: ['back','上一站'], nextStop: ['forward','下一站'],
  edit: ['edit','编辑'], addDay: ['add','添加一天'], close: ['close','关闭'], back: ['back','返回'],
  gallery: ['gallery','相册'], camera: ['camera','拍照'], pack: ['bag','准备清单'],
};
const words = Object.freeze({
  plan:'创建计划', arrange:'安排行程', emptyLive:'今日暂无计划', newChat:'新对话',
  linkPaste:'从剪贴板粘贴', read:'读攻略', findPlace:'查地点', sendMessage:'发送消息',
  sendHint:'发送（⌘ / Ctrl + Enter）', attach:'添加照片或视频', clear:'清空'
});
export function uiName(action) {
  if (Object.hasOwn(words,action)) return words[action];
  if (!Object.hasOwn(actions,action)) throw new RangeError('未知界面动作 '+action);
  return actions[action][1];
}
export function uiIcon(name, className='') {
  const key = Object.hasOwn(actions,name) ? actions[name][0] : name;
  const glyph = Object.hasOwn(glyphs,key) ? key : 'place';
  const extra = /^[a-zA-Z0-9_-]+$/.test(className) ? ' '+className : '';
  return `<svg class="ui-icon${extra}" data-ui-icon="${glyph}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${glyphs[glyph]}</svg>`;
}
export const uiAction = action => uiIcon(action)+'<span>'+uiName(action)+'</span>';

// 仅在首次启动时处理静态模板。动态组件直接调用上面的纯函数，不扫描后续渲染的 DOM。
export function mountUi(root) {
  for (const node of root.querySelectorAll('[data-ui-slot]')) node.outerHTML=uiIcon(node.dataset.uiSlot,node.className);
  for (const node of root.querySelectorAll('[data-ui-label]')) node.textContent=uiName(node.dataset.uiLabel);
  for (const node of root.querySelectorAll('[data-ui-caption]')) {
    // 保留导航按钮里的图标容器与原有动效，只更新紧邻的文字。
    const text=Array.from(node.childNodes).find(n=>n.nodeType===3 && n.textContent.trim());
    if (text) text.textContent=uiName(node.dataset.uiCaption);
  }
  for (const node of root.querySelectorAll('[data-ui-hint]')) node.setAttribute('aria-label',uiName(node.dataset.uiHint));
}

export const QUICK_ACTIONS = Object.freeze({left:'reader',right:'ask'});
export function quickAction(side) {
  return Object.hasOwn(QUICK_ACTIONS,side) ? QUICK_ACTIONS[side] : null;
}

// 选地点和安排行程使用相同缩放步程；各自继续负责示意图的范围限制和重绘。
export function zoomMap(map, step, onSchematic) {
  const amount = Number(step);
  if (amount!==1 && amount!==-1) return;
  if (map) map.setZoom(map.getZoom()+amount);
  else onSchematic(amount>0 ? .8 : 1.25);
}

export function sendShortcut(event,{singleLine=false}={}) {
  return event.key==='Enter' && !event.repeat && !event.isComposing && event.keyCode!==229
    && !event.shiftKey && !event.altKey && !event.defaultPrevented && (singleLine || event.ctrlKey || event.metaKey);
}

// 跨页面的快捷入口
// 浮钮只识别手势，选择和执行分开。只有横穿到对侧后在端区松手才直接打开工具。
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function landing(edge, x, width, armed=false) {
  const band=width*(armed?.325:.29);
  if (edge==='right' && x<band) return 'left';
  if (edge==='left' && x>width-band) return 'right';
  return null;
}

export function bindQuickEntry(box,{onSelect,onDismiss,isPanelOpen}) {
  const toggle=box.querySelector('.insp-fish-toggle');
  const menu=box.querySelector('.insp-fish-stage');
  const cue=box.querySelector('.quick-cue');
  const buttons=[...menu.querySelectorAll('[data-insp-fish-word]')];
  const viewport=window.visualViewport;
  const label=uiName('reader')+'或'+uiName('ask');
  let edge='right', ratio=null, drag=null, skipClick=false, frame=0,restedY=null;
  // Menu buttons and drag cues are derived from the same action as their handlers.
  for (const button of buttons) button.innerHTML=uiAction(quickAction(button.dataset.inspFishWord));
  function bounds(){
    const w=document.documentElement.clientWidth || innerWidth, h=innerHeight;
    const margin=Math.max(8,Math.round((w-880)/2));
    const minY=55, maxY=Math.max(minY,h-116);
    const initial=clamp(Math.round(h*.35),162,300);
    const y=clamp(ratio==null?initial:Math.round(ratio*h),minY,maxY);
    return {w,h,minY,maxY,y,x:edge==='right'?w-margin-30:margin+30};
  }
  function move(x,y) {
    box.style.transform='translate3d('+Math.round(x-30)+'px,'+Math.round(y-27)+'px,0)';
  }
  function logo(side){
    box.dataset.logo=quickAction(side);
  }
  function rest(){
    const {x,y,h}=bounds();
    box.dataset.edge=edge;
    document.body.dataset.toolSide=edge;
    restedY=y;
    move(x,y);
    logo(edge);
    box.style.setProperty('--lift', (clamp(y,74,h-80)-y)+'px');
    delete box.dataset.preview;
    cue.textContent='';
    for (const button of buttons) button.classList.remove('is-target');
  }
  function expanded(){return box.dataset.open==='true';}
  function setMenu(on,focus=false){
    if (!on && (focus||menu.contains(document.activeElement))) toggle.focus({preventScroll:true});
    menu.inert=!on;
    box.dataset.open=String(on);
    box.classList.toggle('is-on',on);
    toggle.setAttribute('aria-expanded',String(on));
    toggle.setAttribute('aria-label',on?'收起快捷操作':label);
    if (on && focus) buttons[0].focus({preventScroll:true});
  }
  function select(side){
    const key=quickAction(side);
    if (!key) return;
    setMenu(false);
    logo(side);
    onSelect(key);
  }
  function position(form){
    if(!form||form.dataset.free==='true')return;
    // 键盘改变可视高度时以仍停在原位的按钮为准，避免浮层跳到按钮上。
    const {x,y}=bounds();
    const anchorY=restedY??y;
    const left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0;
    const w=viewport?.width||innerWidth,h=viewport?.height||innerHeight;
    const space=Math.min(16,Math.max(8,(w-300)/2));
    const wide=Math.min(390,w-2*space);
    const max=Math.max(110,Math.floor(h-2*space));
    form.style.setProperty('--quick-width',wide+'px');
    form.style.setProperty('--quick-limit',max+'px');
    const height=Math.min(max,form.offsetHeight);
    const tx=left+clamp((edge==='left'?x-25:x+25-wide)-left,space,w-wide-space);
    const by=anchorY+35;
    const ty=top+clamp((by+height<=top+h-space?by:anchorY-height-35>=top+space?anchorY-height-35:by)-top,space,h-height-space);
    form.style.left=Math.round(tx)+'px';
    form.style.top=Math.round(ty)+'px';
    form.style.setProperty('--quick-origin',clamp(x-tx,20,wide-20)+'px '+clamp(anchorY-ty,0,height)+'px');
  }
  function reflow(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(!drag&&!isPanelOpen())rest();
      const form=isPanelOpen();
      if(form)position(form);
    });
  }
  function reset(){
    if (drag) finish(true);
    setMenu(false);
    rest();
  }
  function moveGesture(event){
    const g=drag;
    if(!g||event.pointerId!==g.id)return;
    const dx=event.clientX-g.sx, dy=event.clientY-g.sy;
    if(!g.moved && Math.hypot(dx,dy)<7)return;
    if(!g.moved){
      g.moved=true;
      clearTimeout(g.timer);
    }
    // Holding still opens a two-item list. Sliding beyond the list resumes direct dragging.
    if(g.hold && !g.free){
      g.free=Math.abs(dx)>Math.min(185,g.w*.52)||Math.abs(dy)>84;
      if(!g.free){
        g.selected=null;
        for(const button of buttons){
          const rect=button.getBoundingClientRect();
          const hit=event.clientX>=rect.left && event.clientX<=rect.right && event.clientY>=rect.top && event.clientY<=rect.bottom;
          button.classList.toggle('is-target',hit);
          if(hit)g.selected=button.dataset.inspFishWord;
        }
        logo(g.selected||edge);
        return;
      }
    }
    if (!box.classList.contains('is-drag')){
      setMenu(false);
      box.classList.add('is-drag');
    }
    g.cx=clamp(g.x+dx,30,g.w-30);
    g.cy=clamp(g.y+dy,g.minY,g.maxY);
    move(g.cx,g.cy);
    const inside=event.clientX>=-12&&event.clientX<=g.w+12&&event.clientY>=-8&&event.clientY<=g.h+8;
    const dest=inside?landing(edge,g.cx,g.w,!!g.dest):null;
    if(g.dest!==dest){
      g.dest=dest;
      logo(dest||edge);
      if(dest)box.dataset.preview=dest;
      else delete box.dataset.preview;
      cue.textContent=dest?'松开'+uiName(quickAction(dest)):'';
    }
  }
  function finish(cancel=false){
    const g=drag;
    if(!g)return;
    drag=null;
    clearTimeout(g.timer);
    if(toggle.hasPointerCapture?.(g.id))toggle.releasePointerCapture(g.id);
    skipClick=cancel||g.moved||g.hold;
    box.classList.remove('is-drag');
    if(cancel){setMenu(false);rest();return;}
    if(g.hold && !g.free){
      if(g.selected)select(g.selected);
      return;
    }
    if(!g.moved)return;
    if(g.dest)edge=g.dest;
    ratio=g.cy/g.h;
    rest();
    if(g.dest)select(edge);
  }
  for(const type of ['contextmenu','dragstart'])toggle.addEventListener(type,event=>event.preventDefault());
  toggle.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||drag)return;
    skipClick=false;
    if(isPanelOpen())return;
    // 禁止浏览器把浮钮下方的相片当作原生拖放来源。
    if(event.pointerType==='mouse'){
      event.preventDefault();
      toggle.focus({preventScroll:true});
    }
    const g=drag={...bounds(),id:event.pointerId,sx:event.clientX,sy:event.clientY};
    toggle.setPointerCapture(event.pointerId);
    g.timer=setTimeout(()=>{
      if(drag!==g||g.moved)return;
      g.hold=true;
      setMenu(true);
    },300);
  });
  toggle.addEventListener('pointermove',moveGesture);
  toggle.addEventListener('pointerup',event=>{
    if(drag?.id!==event.pointerId)return;
    moveGesture(event);
    finish();
  });
  for(const type of ['pointercancel','lostpointercapture'])toggle.addEventListener(type,event=>{
    if(drag?.id===event.pointerId)finish(true);
  });
  // Never let the synthetic click following a drag reopen or close the chosen panel.
  box.addEventListener('click',event=>{
    event.stopPropagation();
    const choice=event.target.closest('[data-insp-fish-word]');
    if(choice){select(choice.dataset.inspFishWord);return;}
    if(!toggle.contains(event.target))return;
    if(skipClick&&event.detail){skipClick=false;return;}
    if(isPanelOpen()){onDismiss();return;}
    setMenu(!expanded(),event.detail===0);
  });
  box.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||!event.key.startsWith('Arrow'))return;
    event.preventDefault();
    const first=['ArrowLeft','ArrowUp'].includes(event.key);
    if(expanded()){buttons[first?0:1].focus({preventScroll:true});return;}
    if(event.repeat && ['ArrowLeft','ArrowRight'].includes(event.key))return;
    if(isPanelOpen())onDismiss();
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      edge=first?'left':'right';rest();select(edge);
    }else{
      const {y,h,minY,maxY}=bounds();
      ratio=clamp(y+(first?-24:24),minY,maxY)/h;rest();
    }
  });
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.defaultPrevented||document.querySelector('dialog[open]'))return;
    if(drag||expanded()){event.preventDefault();reset();toggle.focus({preventScroll:true});}
  });
  document.addEventListener('click',event=>{
    if(expanded()&&!box.contains(event.target))reset();
  });
  window.addEventListener('blur',()=>{if(drag)finish(true);});
  window.addEventListener('resize',reflow);
  viewport?.addEventListener('resize',reflow);
  viewport?.addEventListener('scroll',reflow);
  // 候选和回复异步增长或键盘弹出时仍保持输入区可见。
  if(window.ResizeObserver){
    const observer=new ResizeObserver(reflow);
    for(const panel of box.parentElement.querySelectorAll('form'))observer.observe(panel);
  }
  rest();
  requestAnimationFrame(()=>{box.dataset.ready='true';});
  return {reset,position,rest};
}
