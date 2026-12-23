import {uiIcon} from './navigation.js';
import {avatar as companionAvatar} from './relationships.js';
/* 个人页 · 行途志概念稿落地 + 出行者印记（城市图预设 / 邮戳 / 盖章动画）
   结构：身份区（一行「我的空间」）+ 数据行 + 出行者印记（邮票墙）+ 档案与设置。
   数据来源全部为现成接口：
   - /api/plans      出行历史（走完的趟数）、点亮城市（已结束行程去过的城市）
   - /api/companions 同行次数、档案份数
   - /api/map-usage  本月地点搜索次数
   概念稿里没有数据来源的部分不做：总里程、NO. 编号、成就名（首次海岛之类）。

   印记 = 已结束行程去过的城市。每枚邮票：
   城市图（内置预设插画） + 衬线城市名 + 点亮年月 / 到访次数 + 右上角「已去过」邮戳。
   邮戳在首次进入个人页时逐枚盖下（localStorage 记已盖过的城市，只盖没盖过的）。 */

import {shelfCollected, ensureShelf, toggleShelf, paintShelf, shelfChanges} from '/inspiration-shelf.js';
import {toast} from '/wishes.js';
import {loadInterests, metaText} from '/interests.js';

const $=id=>document.getElementById(id);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let version=0;

const api=async url=>{const r=await fetch(url);if(!r.ok)throw Error('暂时未能读取');return r.json();};
/* 写一条（设城市封面）。失败时把服务端的中文原因原样带出去，
   不要翻成一句笼统的「保存失败」——人得知道是这张图不在该城记录里。 */
const apiSend=async(url,method,body)=>{
  const r=await fetch(url,{method,headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(data.error||'暂时未能保存');
  return data;
};

/* ============================================================
   一、城市图预设
   每座城市一套「天空渐变 + 远层剪影 + 近层地标」的纯 SVG 插画。
   离线内置，不联网、不依赖外部图片，风格统一。
   想换成真实照片时，在 CITY_PRESETS 里加 image:'/assets/xxx.jpg' 即可，
   scene() 会优先用图片。
   ============================================================ */

const hash=s=>{let h=2166136261;for(const ch of String(s||'')){h^=ch.codePointAt(0);h=Math.imul(h,16777619);}return h>>>0;};

/* [天空上, 天空下, 远层, 近层] */
const CITY_PRESETS={
  '北京': {palette:['#f8e9d3','#edd6b2','#c9a274','#8a6142'], motif:'temple'},
  '上海': {palette:['#e5eaf2','#cdd8e7','#9dabc0','#5b6a83'], motif:'pearl'},
  '广州': {palette:['#fce9d6','#f5d5b2','#c99c6e','#88633f'], motif:'tower'},
  '深圳': {palette:['#e3eff1','#c9e0e6','#8fb1b8','#4e707c'], motif:'skyline'},
  '杭州': {palette:['#eaf2eb','#d3e5da','#9cb8a5','#5e7d68'], motif:'pagoda'},
  '苏州': {palette:['#eff1eb','#dce3d7','#a8b3a3','#6a7a67'], motif:'bridge'},
  '南京': {palette:['#f1eaf0','#ded2e0','#a594a8','#695b72'], motif:'wall'},
  '西安': {palette:['#f8f0dd','#eeddbc','#c2a879','#866e46'], motif:'wall'},
  '成都': {palette:['#e9f1ed','#d2e2d9','#92b09c','#54806a'], motif:'mountain'},
  '重庆': {palette:['#f4ebda','#e4d2b3','#b69971','#796143'], motif:'skyline'},
  '厦门': {palette:['#e7f2f5','#cee4ea','#8eb3bd','#4d7885'], motif:'sea'},
  '青岛': {palette:['#e9f1f6','#d2e2ec','#92adbd','#537489'], motif:'dome'},
  '哈尔滨':{palette:['#eff3f7','#dae3eb','#a8b7c6','#697b8d'], motif:'dome'},
  '拉萨': {palette:['#e7f0f9','#cee0f2','#9cb2c9','#637991'], motif:'palace'},
  '三亚': {palette:['#fdf1de','#f6dcb6','#b7c8a7','#70906a'], motif:'sea'},
  '丽江': {palette:['#f3ede1','#e1d7c3','#b2a589','#7c7055'], motif:'lantern'},
  '桂林': {palette:['#eaf2f0','#d4e6e2','#9ab8b2','#5b7d78'], motif:'mountain'},
  '长沙': {palette:['#f7ece4','#eddac9','#c3a189','#87664f'], motif:'skyline'},
  '武汉': {palette:['#eef0ea','#dde2d6','#a9b4a2','#6b7666'], motif:'bridge'},
  '天津': {palette:['#eef1f4','#dae1e8','#a8b4c0','#697684'], motif:'bridge'},
  '昆明': {palette:['#f2f1e6','#e3e2cd','#b4b499','#78785c'], motif:'mountain'},
  '大理': {palette:['#eaf2f3','#d4e6e8','#9cb7bd','#5e7e87'], motif:'sea'},
  '香港': {palette:['#e8ecf2','#d1dae7','#92a0b6','#546076'], motif:'skyline'},
  '澳门': {palette:['#f5ece0','#e7d6bf','#bca07a','#816749'], motif:'dome'},
  '台北': {palette:['#ebf1ef','#d5e1dd','#9bafaa','#5e746f'], motif:'tower'},
};

/* 未收录城市的兜底配色，按名字 hash 取，保证同一城市每次一致 */
const FALLBACK_PALETTES=[
  ['#f6ecdc','#ecdcc1','#c6ab84','#87684a'],
  ['#e9f1ec','#d3e5db','#97b6a3','#577e69'],
  ['#e8edf3','#d2dce8','#97a4b8','#57657a'],
  ['#f2ebef','#e0d4e0','#a99aab','#6c5f6f'],
  ['#eef1ea','#dde3d5','#a9b4a0','#6a765f'],
  ['#f3eedf','#e5dcc4','#bcae91','#7d7053'],
];

/* 地标剪影：坐标固定 120×80，地平线 y=62，p 为 {sky1,sky2,far,near} */
const MOTIF={
  /* 殿宇 / 角楼 */
  temple:p=>`
    <path d="M4 62 L4 54 L20 54 L20 62 Z M100 62 L100 54 L116 54 L116 62 Z" fill="${p.far}"/>
    <path d="M8 54 L8 47 L18 47 L18 54 Z M102 54 L102 47 L112 47 L112 54 Z" fill="${p.far}"/>
    <path d="M34 62 L34 55 L86 55 L86 62 Z" fill="${p.near}"/>
    <path d="M30 55 Q60 42 90 55 L85 58 Q60 48 35 58 Z" fill="${p.near}"/>
    <path d="M38 44 Q60 31 82 44 L77 47 Q60 37 43 47 Z" fill="${p.near}"/>
    <path d="M56 30 L64 30 L64 35 L56 35 Z" fill="${p.near}"/>`,
  /* 细腰电视塔 */
  tower:p=>`
    <path d="M4 62 L4 50 L22 50 L22 62 Z M98 62 L98 52 L116 52 L116 62 Z" fill="${p.far}"/>
    <path d="M48 62 L48 55 L72 55 L72 62 Z" fill="${p.near}"/>
    <path d="M56 55 Q57 42 58.5 30 L61.5 30 Q63 42 64 55 Z" fill="${p.near}"/>
    <ellipse cx="60" cy="46" rx="8" ry="5" fill="${p.near}"/>
    <ellipse cx="60" cy="27" rx="6" ry="5.5" fill="${p.near}"/>
    <path d="M60 21.5 L60 11" stroke="${p.near}" stroke-width="1.6" stroke-linecap="round"/>`,
  /* 多球塔 */
  pearl:p=>`
    <path d="M4 62 L4 50 L22 50 L22 62 Z M98 62 L98 52 L116 52 L116 62 Z" fill="${p.far}"/>
    <path d="M46 62 L46 54 L74 54 L74 62 Z" fill="${p.near}"/>
    <path d="M49 54 Q55 41 58.8 30 M71 54 Q65 41 61.2 30" stroke="${p.near}" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M59.2 54 L60 32 L61.4 32 L62.2 54 Z" fill="${p.near}"/>
    <ellipse cx="60.7" cy="46" rx="8.5" ry="6.5" fill="${p.near}"/>
    <ellipse cx="60.7" cy="30" rx="7" ry="6.5" fill="${p.near}"/>
    <ellipse cx="60.7" cy="16.5" rx="4" ry="3.6" fill="${p.near}"/>
    <path d="M60.7 13 L60.7 7" stroke="${p.near}" stroke-width="1.4" stroke-linecap="round"/>`,
  /* 楼群 */
  skyline:p=>{
    const boxes=[[6,48],[20,40],[34,46],[48,32],[62,44],[76,36],[90,46],[104,42]];
    const far=boxes.map(([x,h])=>`<rect x="${x}" y="${h+5}" width="11" height="${57-h}" fill="${p.far}"/>`).join('');
    const near=boxes.map(([x,h],i)=>`<rect x="${x+4}" y="${h}" width="12" height="${62-h}" fill="${p.near}"/>`+
      (i%2?`<path d="M${x+10} ${h-6} L${x+10} ${h}" stroke="${p.near}" stroke-width="1.3"/>`:'')).join('');
    return far+near;
  },
  /* 多层宝塔 */
  pagoda:p=>`
    <path d="M4 62 L4 53 L20 53 L20 62 Z M100 62 L100 53 L116 53 L116 62 Z" fill="${p.far}"/>
    <path d="M56 62 L56 44.5 L64 44.5 L64 62 Z" fill="${p.near}"/>
    <path d="M43 44.5 L77 44.5 L72 47 L48 47 Z" fill="${p.near}"/>
    <path d="M46 38.5 L74 38.5 L69.5 41 L50.5 41 Z" fill="${p.near}"/>
    <path d="M49 33 L71 33 L66.5 35.5 L53.5 35.5 Z" fill="${p.near}"/>
    <path d="M52 27.5 L68 27.5 L64 30 L56 30 Z" fill="${p.near}"/>
    <path d="M58.5 17 L61.5 17 L61.5 27.5 L58.5 27.5 Z" fill="${p.near}"/>`,
  /* 城墙 / 城楼 */
  wall:p=>`
    <path d="M0 62 L0 50 L120 50 L120 62 Z" fill="${p.far}"/>
    <path d="M0 44 L8 44 L8 50 L16 50 L16 44 L24 44 L24 50 L32 50 L32 44 L40 44 L40 50 L48 50 L48 44 L56 44 L56 50 L64 50 L64 44 L72 44 L72 50 L80 50 L80 44 L88 44 L88 50 L96 50 L96 44 L104 44 L104 50 L112 50 L112 44 L120 44 L120 50 L0 50 Z" fill="${p.far}"/>
    <path d="M44 50 L44 32 L76 32 L76 50 Z" fill="${p.near}"/>
    <path d="M40 32 Q60 24 80 32 L78 34.5 Q60 27.5 42 34.5 Z" fill="${p.near}"/>
    <path d="M46 25 Q60 18 74 25 L72 27.5 Q60 21.5 48 27.5 Z" fill="${p.near}"/>
    <path d="M55 50 L55 39 L65 39 L65 50 Z" fill="${p.sky2}"/>`,
  /* 雪山 */
  mountain:p=>`
    <path d="M-4 62 L28 24 L60 62 Z" fill="${p.far}"/>
    <path d="M40 62 L74 16 L112 62 Z" fill="${p.far}"/>
    <path d="M74 16 L85 30 L74 27.5 L64 33 Z" fill="#ffffff" opacity=".7"/>
    <path d="M-12 62 L20 45 L56 62 Z" fill="${p.near}"/>
    <path d="M64 62 L94 41 L126 62 Z" fill="${p.near}"/>`,
  /* 海岛：远岛 + 椰树 + 帆船 + 水纹 */
  sea:p=>`
    <path d="M16 58 Q30 46 44 58 Z M74 58 Q87 48 100 58 Z" fill="${p.far}"/>
    <path d="M26 62 Q27 46 25.5 38" stroke="${p.near}" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M25.5 38 q-11 -5 -16 1 q10 1 15 4 Z" fill="${p.near}"/>
    <path d="M25.5 38 q11 -5 16 1 q-10 1 -15 4 Z" fill="${p.near}"/>
    <path d="M25.5 38 q-5 -10 1 -13 q2 9 1 12 Z" fill="${p.near}"/>
    <path d="M37 62 Q38 52 37 48" stroke="${p.near}" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <path d="M37 48 q-7 -4 -10 1 q6 1 9 3 Z" fill="${p.near}"/>
    <path d="M37 48 q7 -4 10 1 q-6 1 -9 3 Z" fill="${p.near}"/>
    <path d="M80 62 L94 62 L90 56.5 L84 56.5 Z" fill="${p.near}"/>
    <path d="M87 56 L87 44 L94 56 Z" fill="${p.near}"/>
    <path d="M6 70 q5 -2.4 10 0 t 10 0 t 10 0 M52 74 q5 -2.4 10 0 t 10 0 t 10 0" stroke="${p.far}" stroke-width="1.2" fill="none" opacity=".8"/>`,
  /* 拱桥 + 桥上小亭 */
  bridge:p=>`
    <path d="M0 62 L0 52 L30 52 L30 62 Z M90 52 L120 52 L120 62 Z" fill="${p.far}"/>
    <path d="M14 62 Q60 36 106 62 L100 62 Q60 41 20 62 Z" fill="${p.near}"/>
    <path d="M26 61 Q60 44 94 61" fill="none" stroke="${p.near}" stroke-width="1.1" opacity=".7"/>
    <path d="M52 40 L52 34 L68 34 L68 40 Z" fill="${p.near}"/>
    <path d="M48 34 Q60 28 72 34 L70 36.5 Q60 32 50 36.5 Z" fill="${p.near}"/>`,
  /* 穹顶 */
  dome:p=>`
    <path d="M2 62 L2 50 L22 50 L22 62 Z M98 62 L98 50 L118 50 L118 62 Z" fill="${p.far}"/>
    <path d="M40 62 L40 47 L80 47 L80 62 Z" fill="${p.near}"/>
    <path d="M36 47 L84 47 L84 49.5 L36 49.5 Z" fill="${p.near}"/>
    <path d="M44.5 47 Q47 34 60 25.5 Q73 34 75.5 47 Z" fill="${p.near}"/>
    <path d="M55 26 L65 26 L65 21 L55 21 Z" fill="${p.near}"/>
    <path d="M60 21 L60 12" stroke="${p.near}" stroke-width="1.6"/>
    <path d="M55 15 L65 15" stroke="${p.near}" stroke-width="1.6"/>`,
  /* 层叠宫堡 */
  palace:p=>`
    <path d="M6 62 L6 46 L30 46 L30 62 Z M90 46 L114 46 L114 62 Z" fill="${p.far}"/>
    <path d="M32 62 L32 40 L88 40 L88 62 Z" fill="${p.near}"/>
    <path d="M42 40 L42 28 L78 28 L78 40 Z" fill="${p.near}"/>
    <path d="M50 28 L50 17 L70 17 L70 28 Z" fill="${p.near}"/>
    <path d="M58 17 L58 9 L62 9 L62 17 Z" fill="${p.near}"/>
    <path d="M36 31 L36 28 L84 28 L84 31 Z" fill="${p.near}"/>
    <path d="M46 46 L52 46 L52 52 L46 52 Z M60 46 L66 46 L66 52 L60 52 Z M74 46 L80 46 L80 52 L74 52 Z" fill="${p.sky2}" opacity=".7"/>`,
  /* 老街：坡屋顶 + 木窗 + 灯笼 */
  lantern:p=>`
    <path d="M2 62 L2 50 L12 42 L22 50 L22 62 Z M98 62 L98 50 L108 42 L118 50 L118 62 Z" fill="${p.far}"/>
    <path d="M26 62 L26 46 L94 46 L94 62 Z" fill="${p.near}"/>
    <path d="M40 46 L40 36 L80 36 L80 46 Z" fill="${p.near}"/>
    <path d="M34 36 L60 27 L86 36 L84 39 L60 31.5 L36 39 Z" fill="${p.near}"/>
    <path d="M18 48 L102 42 L102 45 L18 51 Z" fill="${p.near}"/>
    <path d="M34 52 L44 52 L44 62 L34 62 Z M76 52 L86 52 L86 62 L76 62 Z" fill="${p.far}"/>
    <path d="M30 48.5 L30 50.5 M60 46 L60 48 M90 48.5 L90 50.5" stroke="#c9714a" stroke-width="1"/>
    <ellipse cx="30" cy="55.5" rx="5.5" ry="5.5" fill="#c9714a"/>
    <ellipse cx="60" cy="54" rx="6" ry="6" fill="#c9714a"/>
    <ellipse cx="90" cy="55.5" rx="5.5" ry="5.5" fill="#c9714a"/>`,
};

const MOTIF_KEYS=Object.keys(MOTIF);

/* 「广州市」→「广州」：真实数据里的城市名带行政区后缀，预设表用简称 */
function cityKey(name){
  let s=String(name||'').trim();
  for(const suffix of ['特别行政区','自治区','地区','市','省','区','县']){
    if(s.length>suffix.length+1&&s.endsWith(suffix)){s=s.slice(0,-suffix.length);break;}
  }
  return s;
}

/* 一座城市的插画：稳定的配色与地标（同城同图） */
function scene(city,index){
  const key=cityKey(city);
  const preset=CITY_PRESETS[key]||CITY_PRESETS[city];
  const h=hash(key);
  const palette=(preset&&preset.palette)||FALLBACK_PALETTES[h%FALLBACK_PALETTES.length];
  const motif=(preset&&preset.motif)||MOTIF_KEYS[h%MOTIF_KEYS.length];
  const p={sky1:palette[0],sky2:palette[1],far:palette[2],near:palette[3]};
  const uid=`st${index}`;
  const sunX=h%2?20+(h%4)*4:96-(h%4)*4;
  const sunY=15+(h%5)*3;
  const sunR=5+(h%3);
  const draw=MOTIF[motif]||MOTIF.skyline;
  return `<svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sky-${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${p.sky1}"/><stop offset="1" stop-color="${p.sky2}"/>
      </linearGradient>
      <clipPath id="clip-${uid}"><rect width="120" height="80"/></clipPath>
    </defs>
    <g clip-path="url(#clip-${uid})">
      <rect width="120" height="80" fill="url(#sky-${uid})"/>
      <circle cx="${sunX}" cy="${sunY}" r="${sunR+3.5}" fill="#ffffff" opacity=".22"/>
      <circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="#fffdf4" opacity=".92"/>
      <path d="M16 ${sunY+20} q5 -2.6 10 0 q5 -2.6 10 0" fill="none" stroke="#ffffff" stroke-width="1.3" opacity=".55" stroke-linecap="round"/>
      ${draw(p)}
      <rect y="62" width="120" height="18" fill="${p.far}"/>
      <rect y="61.4" width="120" height="1" fill="${p.sky2}" opacity=".8"/>
    </g>
  </svg>`;
}

/* ============================================================
   二、印记数据（一枚 = 一座市）

   立案条件是「这一市里有站留下过照片或文字」，不是「去过」——
   一趟广州→佛山、只在广州拍了两张，佛山一次都不记。
   归集在服务端做（lib/stamps.js）：它按每一站自己的市来分，
   行程写的是哪个市不参与判断，所以一趟跨城行程能给两枚印章各记一次。
   ============================================================ */

const monthText=date=>{const m=/^(\d{4})-(\d{2})/.exec(date||'');return m?`${m[1]}.${m[2]}`:'日期未填写';};
const dayText=date=>{const m=/^\d{4}-(\d{2})-(\d{2})/.exec(date||'');return m?`${m[1]}.${m[2]}`:'—';};

/* 封面只能是这座市自己记录过的照片；没挑过就退回内置的城市插画。 */
function stampArt(city,index){
  return city.cover
    ?`<img src="/api/media/${encodeURIComponent(city.cover)}" alt="${escape(city.name)}的照片" loading="lazy" draggable="false">`
    :scene(city.name,index);
}
function stampHtml(city,index,compact=false){
  const repeat=city.count>1;
  const sub=`${monthText(city.last)} ${repeat?`到访 <b>${city.count}</b> 次`:'点亮'}${city.photos?` · ${city.photos} 张`:''}`;
  const art=stampArt(city,index);
  const seal=compact?'<svg aria-hidden="true" viewBox="0 0 24 24" width="72%" height="72%" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="m3 16 6-9 4 5 3-4 5 8M5 18h14"/><circle cx="15" cy="5" r="1.3" fill="currentColor" stroke="none"/></svg>':'<span>已去过</span>';
  return `<button type="button" class="personal-stamp" data-stamp-city="${escape(city.name)}" aria-label="打开${escape(city.name)}的到访记录，${monthText(city.last)}，到访 ${city.count} 次">
      <span class="stamp-card">
        <span class="stamp-scene${city.cover?' is-photo':''}">${art}</span>
        <span class="stamp-caption"><strong>${escape(city.name)}</strong><span class="stamp-visit${repeat?' is-repeat':''}">${compact?monthText(city.last):sub}</span></span>
      </span>
      <span class="stamp-seal">${seal}</span>
    </button>`;
}

/* ============================================================
   三、盖章动画（首次进入才盖；已盖过的城市保持静态）
   ============================================================ */

const SEEN_KEY='date-agent:sealed-cities';
const readSeen=()=>{try{return new Set(JSON.parse(localStorage.getItem(SEEN_KEY)||'[]'));}catch{return new Set();}};
const writeSeen=set=>{try{localStorage.setItem(SEEN_KEY,JSON.stringify([...set]));}catch{}};

const sealTimers=new WeakMap();
/* box 可以是个人页那一条横向单行，也可以是印记页整版（多个年份段共用一个容器）；
   step 是逐枚落戳的间隔 —— 整版枚数多，间隔要收窄，否则要等三秒才盖完 */
function playSeals(force,box,step=150){
  const grid=box||$('personal-stamps-grid');
  if(!grid)return;
  const cards=[...grid.querySelectorAll('.personal-stamp')];
  if(!cards.length)return;
  clearTimeout(sealTimers.get(grid));
  // 重播时先摘掉类并强制重排，让动画能从零重新开始
  cards.forEach(el=>el.classList.remove('is-sealing'));
  void grid.offsetWidth;
  const seen=readSeen();
  const fresh=cards.filter(el=>force||!seen.has(el.dataset.stampCity));
  if(!fresh.length)return;
  fresh.forEach((el,i)=>el.style.setProperty('--seal-delay',`${160+i*step}ms`));
  requestAnimationFrame(()=>requestAnimationFrame(()=>fresh.forEach(el=>el.classList.add('is-sealing'))));
  fresh.forEach(el=>seen.add(el.dataset.stampCity));
  writeSeen(seen);
  const total=160+fresh.length*step+780+120;
  sealTimers.set(grid,setTimeout(()=>fresh.forEach(el=>{
    el.classList.remove('is-sealing');
    el.style.removeProperty('--seal-delay');
  }),total));
}

/* ============================================================
   三·五、印记条的横向拖动
   个人页里只铺最近去过的几枚，左右拖（或触屏滑）看其余，
   高度恒定，不会把下面的「档案与设置」一直挤下去。
   要看全，走旁边的「全部印记 ›」—— 那是一个独立页面（view=stamps），
   不是在这一条上就地铺开。
   ============================================================ */

/* 一屏放得下三枚；超过三枚才需要拖动，也才需要那行「可横向拖动」的提示。 */
const FITS=3;
let stampsBound=false;

/* 邮票现在是按钮（点开看这一城的记录）。这一条横向可拖，
   拖完手松开浏览器会补一个 click —— 那不是要打开，得吃掉。
   抖动量 ≥4px 才算拖：鼠标手抖两下不该让一次点击失效。 */
let stampDragLifted=false;

function bindStamps(){
  const grid=$('personal-stamps-grid');if(!grid||stampsBound)return;stampsBound=true;
  let drag=null,moved=false;
  grid.addEventListener('pointerdown',e=>{
    // 触屏交给原生惯性滑动；鼠标走拖动，配合 grab 光标
    if(e.pointerType!=='mouse'||e.button!==0||!grid.classList.contains('is-scrollable'))return;
    drag={x:e.clientX,left:grid.scrollLeft};moved=false;
    grid.classList.add('is-dragging');
    e.preventDefault();
  });
  grid.addEventListener('pointermove',e=>{
    if(!drag)return;
    if(Math.abs(e.clientX-drag.x)>4)moved=true;
    grid.scrollLeft=drag.left-(e.clientX-drag.x);
  });
  const release=()=>{
    if(!drag)return;
    drag=null;grid.classList.remove('is-dragging');
    if(moved){stampDragLifted=true;setTimeout(()=>{stampDragLifted=false;},260);}
  };
  grid.addEventListener('pointerup',release);
  grid.addEventListener('pointercancel',release);
  grid.addEventListener('pointerleave',release);
  const toggle=$('personal-stamps-toggle');
  // personal.js 不认识导航：发一条事件，由 app.js 打开对应视图（面包屑 个人 / 出行者印记）
  if(toggle)toggle.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('app:view',{detail:'stamps'})));
}

/* ============================================================
   三·八、页头那枚头像
   默认是帆船标志；也可以换成自己的照片。存的是一张 256 见方的 WebP
   （页面上最大才 64px，这个尺寸已经够细，一条记录也就几十 KB），
   格式与上限跟关系档案那头像一致 —— 两处不该有两套规矩。

   点一下：还没有照片就直接开文件选择；已经有照片就先问一句
   「换一张 / 用回默认」。这一页除了这枚圆不该再常驻别的按钮，
   所以那两个动作住在点开之后的一层纸里。 */

const FACE='<svg viewBox="0 0 36 36" aria-hidden="true"><use href="#rwx-sail-mark"/></svg>';
let profile={avatar:''},profileLoaded=false,avatarBusy=false,avatarDialog=null,avatarInput=null;

function paintAvatar(){
  const box=$('personal-avatar');
  if(!box)return;
  const avatar=profile.avatar;
  box.innerHTML=avatar?`<img src="${avatar}" alt="">`:FACE;
  box.classList.toggle('has-photo',Boolean(avatar));
  box.setAttribute('aria-label',avatar?'换头像':'上传头像');
}

function loadProfile(){
  if(profileLoaded)return Promise.resolve(profile);
  return api('/api/profile').then(data=>{
    profile={avatar:String(data?.avatar||'')};
    profileLoaded=true;
    paintAvatar();
    return profile;
  });
}

function avatarFilePicker(){
  if(!avatarInput){
    avatarInput=document.createElement('input');
    avatarInput.type='file';
    avatarInput.accept='image/png,image/jpeg,image/webp';
    avatarInput.hidden=true;
    avatarInput.addEventListener('change',()=>{
      const file=avatarInput.files&&avatarInput.files[0];
      avatarInput.value='';
      if(file)uploadAvatar(file);
    });
    document.body.append(avatarInput);
  }
  avatarInput.click();
}

async function uploadAvatar(file){
  if(avatarBusy)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8000000){
    toast('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片','warn');
    return;
  }
  avatarBusy=true;
  try{
    /* 解不开的时候浏览器抛的是英文原文（The source image could not be decoded.），
       直接摊给人看等于没说。这一句换成人话，其余错误仍然照后端说的来。 */
    const bitmap=await createImageBitmap(file).catch(()=>{throw new Error('这张图片读不出来，换一张试试');});
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const side=Math.min(bitmap.width,bitmap.height);
    canvas.getContext('2d').drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);
    bitmap.close();
    const saved=await apiSend('/api/profile','PUT',{avatar:canvas.toDataURL('image/webp',0.85)});
    profile={...profile,avatar:String(saved?.avatar||'')};
    profileLoaded=true;
    paintAvatar();
    closeAvatarDialog();
  }catch(error){
    toast(error.message||'这张图片没法用','fail');
  }finally{
    avatarBusy=false;
  }
}

async function resetAvatar(){
  if(avatarBusy)return;
  avatarBusy=true;
  try{
    const saved=await apiSend('/api/profile','PUT',{avatar:''});
    profile={avatar:String(saved?.avatar||'')};
    profileLoaded=true;
    paintAvatar();
    closeAvatarDialog();
  }catch(error){
    toast(error.message||'暂时未能恢复','fail');
  }finally{
    avatarBusy=false;
  }
}

function closeAvatarDialog(){
  if(avatarDialog?.open)avatarDialog.close();
}

function openAvatarDialog(){
  if(!avatarDialog){
    avatarDialog=document.createElement('dialog');
    avatarDialog.className='avatar-dialog';
    avatarDialog.setAttribute('aria-label','头像');
    document.body.append(avatarDialog);
    avatarDialog.addEventListener('click',event=>{
      if(event.target===avatarDialog){closeAvatarDialog();return;}
      const button=event.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-avatar-close')){closeAvatarDialog();return;}
      if(button.hasAttribute('data-avatar-reset')){resetAvatar();return;}
      if(button.hasAttribute('data-avatar-pick')){avatarFilePicker();return;}
    });
  }
  avatarDialog.innerHTML=`<div class="avatar-sheet">
      <button type="button" class="avatar-close" data-avatar-close aria-label="关闭">${uiIcon('close')}</button>
      <img src="${profile.avatar}" alt="当前头像">
      <div class="avatar-acts">
        <button type="button" class="primary" data-avatar-pick>换一张</button>
        <button type="button" class="text-link" data-avatar-reset>用回默认</button>
      </div>
    </div>`;
  if(!avatarDialog.open)avatarDialog.showModal();
}

const avatarBox=$('personal-avatar');
if(avatarBox)avatarBox.addEventListener('click',()=>{
  if(avatarBusy)return;
  if(profile.avatar)openAvatarDialog();
  else avatarFilePicker();
});

/* ============================================================
   四、渲染
   ============================================================ */

function paintFriends(items){
  const row=$('personal-friends');
  const previous=row.scrollLeft;
  row.innerHTML=items.map(person=>
    `<button type="button" data-personal-mate="${escape(person.id)}" aria-label="查看${escape(person.name)}的档案">${companionAvatar(person)}<small>${escape(person.name)}</small></button>`
  ).join('')+`<button type="button" data-personal-add aria-label="添加同行人"><span class="rel-avatar">${uiIcon('add')}</span><small>添加</small></button>`;
  row.scrollLeft=previous;
}

function render(plans,companions,usage,stampData){
  const cities=stampData?.cities||[];
  const totals=companions?.totals||{};
  /* 三格。「共同足迹」撤掉了：它按人累加，两个人同行时同一处地点会算两遍，
     一趟里能读出 6 处，跟旁边那格「同行次数 1」并排就是自相矛盾。
     现在只在关系档案里说「一起去过哪几座城、多少回」。
     第三格是「出行历史」：只数走完的趟数（status 为 ended），草稿和没出发的都不算 ——
     原来数的是全部计划，草稿也计入，跟「记录已完成行程」不是一回事。 */
  const done=plans?.filter(plan=>plan.status==='ended').length;
  const cells=[['同行次数',companions?totals.trips||0:null],['点亮城市',stampData?cities.length:null],['出行历史',plans?done:null]];
  const actions=['relationships','stamps','past'];
  $('personal-stats').innerHTML=cells.map(([label,value],i)=>`<button type="button" class="personal-stats-cell" data-personal-stat="${actions[i]}"><strong>${value??'—'}</strong><small>${label}${value===null?' · 读取失败':''}</small></button>`).join('');
  if(companions?.items)paintFriends(companions.items);
  else $('personal-friends').textContent=companions?'':'同行人暂时读不到';
  const error=$('personal-data-error');
  if(error)error.hidden=Boolean(plans&&stampData&&companions&&usage);
  const grid=$('personal-stamps-grid'),
        scrollable=cities.length>FITS;
  /* 数字已经在上面那三格里说过一次；这里只在能横向拖动时提示一句操作。 */
  $('personal-stamps-count').textContent=scrollable?'可横向拖动':'';
  grid.innerHTML=!stampData
    ?'<span class="personal-stamps-empty"><strong>暂时读不到城市印记</strong></span>'
    :cities.length
    ?cities.map((city,index)=>stampHtml(city,index,true)).join('')
    :'<span class="personal-stamps-empty"><strong>还没有留过记录的城市</strong><span>在行程中留下照片或文字，就能收藏城市印记。</span></span>';
  grid.classList.toggle('is-scrollable',scrollable);
  const toggle=$('personal-stamps-toggle');
  /* 只要有一点亮就给入口：印记页不只是把这一条铺开，
     点开每一枚看记录、以及页尾那些只打过卡的城，都只在那一页有。 */
  if(toggle)toggle.hidden=!cities.length&&!(stampData?.bare||[]).length;
  bindStamps();
  bindStampOpen(grid);
  const replay=$('personal-seal-replay');
  if(replay){
    replay.hidden=!cities.length;
    replay.onclick=()=>playSeals(true);
  }
  if(cities.length)playSeals();

  $('personal-rel-meta').textContent=companions?`${totals.profiles||0} 份档案`:'暂时读不到';
  /* 严格读取：接口失败不能写成「还没选」，也不能让旧请求覆盖后来的页面。 */
  const intMeta=$('personal-int-meta');
  const requestVersion=version;
  if(intMeta)loadInterests({strict:true}).then(interests=>{
    if(requestVersion===version)intMeta.textContent=metaText(interests);
  }).catch(()=>{
    if(requestVersion!==version)return;
    intMeta.textContent='暂时读不到';
    if(error)error.hidden=false;
  });
  const search=usage?.categories?.search;
  /* 地图服务通不通原来写在顶栏右边，顶栏收掉之后挪到这一行 ——
     「AI 与地图设置」本来就是这件事的地方。 */
  const mode=document.body.dataset.mapMode;
  const modeText=mode==='sample'?'演示版':mode==='down'?'连不上地图服务':'已连接地图服务';
  $('personal-ai-meta').textContent=!usage?'用量暂时读不到':mode?`${modeText}${search?` · 本月搜索 ${search.usedMonth} 次`:''}`:(search?`本月搜索 ${search.usedMonth} 次`:'');
}

/* ============================================================
   五、印记整页（view=stamps）
   个人页那一条只铺最近几枚，看全要到这一页 —— 是一个独立页面，
   不是在那一条上就地铺开。
   版式照搬历史页的簿册语言：刊头 + 页边注 + 收尾线；
   页边注写年份（不是月份），一枚印记只有跨年才读得出先后。
   ============================================================ */

/* 个人页与印记页共用同一次请求：从个人页点进来不该再等一次网络 */
let plansCache=null,plansCacheAt=0,stampsCache=null,stampsCacheAt=0;
function loadPlans(){
  if(plansCache&&Date.now()-plansCacheAt<20000)return Promise.resolve(plansCache);
  return api('/api/plans').then(data=>{plansCache=data.items||[];plansCacheAt=Date.now();return plansCache;});
}
function loadStamps(){
  if(stampsCache&&Date.now()-stampsCacheAt<20000)return Promise.resolve(stampsCache);
  return api('/api/stamps').then(data=>{stampsCache=data||{cities:[],bare:[]};stampsCacheAt=Date.now();return stampsCache;});
}

/* 只打过卡、什么也没留下的城市：不进墙，但也不能假装没去过 ——
   一行折叠交代清楚，点开能看到各自走了几趟、最近是哪天。 */
function bareHtml(bare){
  return `<details class="stamps-bare"><summary>${uiIcon('forward','ui-disclosure')}另有 ${bare.length} 座城只打过卡、没留下记录</summary><ul>${
    bare.map(city=>`<li><b>${escape(city.name)}</b><span>${city.visits.length} 趟 · 最近 ${monthText(city.visits[0]?.date)}</span></li>`).join('')
  }</ul></details>`;
}

let stampsPageVersion=0;
export function renderStampsPage(){
  const request=++stampsPageVersion;
  const box=$('stamps-list');
  if(!box)return;
  if(!box.childElementCount||box.querySelector('[data-stamps-retry]'))box.innerHTML='<p class="quiet-empty">正在读取印记…</p>';
  return loadStamps().then(data=>{
    if(request!==stampsPageVersion)return;
    const cities=data?.cities||[],bare=data?.bare||[];
    const summary=$('stamps-summary'),hint=$('stamps-hint'),end=$('stamps-end'),replay=$('stamps-replay');
    const visits=cities.reduce((n,city)=>n+city.count,0);
    if(summary)summary.textContent=cities.length?`${cities.length} 城 · ${visits} 趟有记录`:'';
    if(hint)hint.hidden=!cities.length;
    if(end)end.hidden=!cities.length&&!bare.length;
    if(replay)replay.hidden=!cities.length;
    if(!cities.length){
      box.innerHTML='<p class="quiet-empty">还没有留过记录的城市。行程里给一个地方拍张照、或写几个字，这里会留下第一枚印记。</p>'
        +(bare.length?bareHtml(bare):'');
      return;
    }
    /* 按「最近一次的年份」分段。cities 本身已按最近去过倒序，
       分段顺序天然是从今年往回翻。 */
    const groups=new Map();
    for(const city of cities){
      const year=String(city.last||city.first||'').slice(0,4)||'未写日期';
      if(!groups.has(year))groups.set(year,[]);
      groups.get(year).push(city);
    }
    let html='',n=0;
    for(const [year,list] of groups){
      // 页边注：年份 + 段内枚数，与历史页的「月份 + 趟数」同一位置、同一套字
      html+='<p class="hp-group" aria-hidden="true"><i>'+escape(year)+'<b>'+list.length+' 枚</b></i></p>';
      // 每段一个网格：一个 grid 不能跨段，否则页边注会被挤进格子
      html+='<div class="personal-stamps-grid is-page">'+list.map(city=>stampHtml(city,n++)).join('')+'</div>';
    }
    if(bare.length)html+=bareHtml(bare);
    box.innerHTML=html;
    /* 顶部已经写了「3 城 · 3 趟有记录」，年份旁也有枚数；收尾这一行只剩两截线，不显示。 */
    if(end)end.hidden=true;
    if(replay)replay.onclick=()=>playSeals(true,$('stamps-list'),90);
    bindStampOpen(box);
    // 整版只在没盖过时补盖；从个人页点进来通常都已盖过，不会重播
    playSeals(false,$('stamps-list'),90);
  }).catch(()=>{
    if(request!==stampsPageVersion)return;
    box.innerHTML='<p class="quiet-empty" role="status">暂时读不到印记。 <button class="history-trash" type="button" data-stamps-retry>重试</button></p>';
    box.querySelector('[data-stamps-retry]').onclick=renderStampsPage;
    if($('stamps-summary'))$('stamps-summary').textContent='';
    for(const id of ['stamps-end','stamps-hint','stamps-replay'])if($(id))$(id).hidden=true;
  });
}

export function renderPersonal(){
  const v=++version;
  /* 头像单独读、单独画：它不该等印记和地图用量那一串。
     读不到就留默认帆船，这枚圆不是非有不可的。 */
  loadProfile().catch(()=>{});
  Promise.allSettled([loadPlans(),loadStamps(),api('/api/companions'),api('/api/map-usage')]).then(([plans,stamps,companions,usage])=>{
    if(v!==version)return;
    const planItems=plans.status==='fulfilled'?plans.value||[]:null;
    const stampData=stamps.status==='fulfilled'?stamps.value:null;
    const companionData=companions.status==='fulfilled'?companions.value:null;
    const usageData=usage.status==='fulfilled'?usage.value:null;
    render(planItems,companionData,usageData,stampData);
  });
}
document.addEventListener('click',event=>{
  if(event.target.closest?.('#personal-data-retry'))renderPersonal();
});

/* ============================================================
   六、一枚印章点开之后（同一页的一层纸，不是第三个页面）
   面包屑已经是「个人 / 出行者印记」，再往下加一级会把「一墙邮票」切成碎片。
   所以点开是盖在当前页上的一层纸：关掉就回到那堵墙，位置还在。
   分层的单位是「趟」（日期 + planId），不是一条跨天流水 ——
   同一座城去过四次，就是四段，各自从那天说起。

   时间有两个来源，不能混：
   - 排的时间（stop.begin）是人出发前定的；
   - 点「已到达／逛完了」的时刻（run.events[].at）才是真的。
   左边写排的时间、右边写真的时刻；补点的要标「补记」，
   不然 10.28 的行程写成「01:51 逛完」会被当成就那么晚才走完。
   ============================================================ */

let stampView=null,stampViewKey='',stampViewReturn=null;
const savingCovers=new Set();
shelfChanges.addEventListener('change',()=>{
  if(stampView?.open)paintShelfMarks(stampView);
});

/* 页上的时刻取「真的那一下」：点过到达就用到达，点过逛完就用逛完，
   都没点才退回排的时间。原来左边一律写排的时间，图上写着 15:12、
   实际是三天后补点，读起来像两套钟。
   补点的站例外：那时「逛完」的时刻是自己被窝里补点的那一下，
   不是到访的时刻，写出来只会让人以为半夜去了药房 —— 退回排的时间。 */
const stampTime=stop=>stop.late?(stop.begin||''):(stop.arrived||stop.done||stop.begin||'');

/* 例外只做一枚小徽标挂在图注后面。原来「逛完 22:00 / 10.31 补记」右对齐拉
   到另一头，视线要横跨整页才能把「哪一站」和「什么状态」连起来。 */
const stampWhen=stop=>{
  if(stop.skipped)return {label:'跳过',muted:true};
  /* 跨天补点只写「补记」，完整日期放 title；同日补点写「补记 04:14」——
     时刻才是有用的那半句，它说明这站是在夜里补的，不是在街上补的。 */
  if(stop.late)return {label:stop.doneDate===stop.date?`补记 ${stop.done}`:'补记',late:true,title:stop.doneDate===stop.date?'':`${dayText(stop.doneDate)} ${stop.done} 才补点`};
  return null;
};

const weekText=date=>{
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date||'');
  if(!m)return '';
  const at=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
  return '周'+'日一二三四五六'[at.getUTCDay()];
};

/* 图注里不需要行政层级：「广州市天河区天晖幼儿园」写成「天晖幼儿园」。
   只削开头那一段，削完若是空的就退回原名，绝不把站名削没。 */
const shortPlace=(name,city)=>{
  let text=String(name||'');
  const bare=String(city||'');
  if(bare&&text.startsWith(bare)){
    text=text.slice(bare.length);
    if(text.startsWith('市'))text=text.slice(1);
  }
  const district=/^[\u4e00-\u9fa5]{2,4}(?:区|县)/.exec(text);
  if(district&&text.length>district[0].length)text=text.slice(district[0].length);
  return text||name;
};

function stampTripHtml(trip,city){
  const day=dayText(trip.date);
  const week=weekText(trip.date);
  const blocks=[],bare=[];
  for(const stop of trip.stops){
    const photos=stop.media.filter(item=>item.kind==='image');
    if(!photos.length&&!stop.note){bare.push(stop);continue;}
    blocks.push({stop,photos});
  }
  const blockHtml=blocks.map(({stop,photos})=>{
    const when=stampWhen(stop);
    const time=stampTime(stop);
    /* 一条 = 一刻 + 一句话 + 几张缩略图，跟朋友圈一样是「文字在上、图在下」。
       原来是整宽铺开的一张张原图：一张手机截图就有一屏高，
       一页里翻三屏才看得到第二条；缩略图点开仍然能放大看原图。 */
    const shown=photos.slice(0,9);
    const rest=photos.length-shown.length;
    /* 张数只决定两件事：1 张按原比例放大，2/4 张在 3 列网格里留出右边一列。
       其余一律顺着三列排 —— 朋友圈的格子尺寸恒定，不随张数变。 */
    const count=shown.length;
    const shape=count===1?' is-one':(count===2||count===4?' is-pair':'');
    const plate=shown.length?`<div class="sv-plate${shape}">${shown.map((item,i)=>{
      const more=rest&&i===shown.length-1;
      return `<button type="button" class="sv-shot" data-memo-view="${escape(item.id)}" aria-label="放大查看：${escape(city.name)} ${escape(day)} 第 ${i+1} 张"><img src="/api/media/${encodeURIComponent(item.id)}" alt="" loading="lazy" draggable="false">${more?`<span class="sv-more">共 ${photos.length} 张</span>`:''}</button>`;
    }).join('')}</div>`:'';
    const note=stop.note?`<p class="sv-note">${escape(stop.note)}</p>`:'';
    const badge=when?`<span class="sv-badge${when.late?' is-late':''}${when.muted?' is-muted':''}"${when.title?` title="${escape(when.title)}"`:''}>${escape(when.label)}</span>`:'';
    /* 翻到这一站，最容易冒出来的是「那家还想再去」。就放在图注行末尾 ——
       不另起一行按钮，也不进九宫格，免得一条动态底下挂一整套操作。
       字只有「加入灵感」一句，勾没勾上交给末尾那一枚小圆框：
       勾上 = 已经收进灵感那一池素材，再点一下就是取消（池子里那条一并去掉）。
       去处是灵感页的素材卡，不是「想去的地方」—— 见 inspiration-shelf.js。
       换成改字的话，同一行还要挤站名和徽标，图注会被撑成两行。 */
    const wanted={placeId:stop.placeId||'',name:stop.name,city:city.name,location:stop.location||'',category:stop.category||''};
    const picked=shelfCollected(wanted);
    const again=stop.skipped?'':`<button type="button" class="sv-again${picked?' is-collected':''}" data-sv-save data-sv-name="${escape(stop.name)}" data-sv-city="${escape(city.name)}" data-sv-place-id="${escape(stop.placeId||'')}" data-sv-location="${escape(stop.location||'')}" data-sv-category="${escape(stop.category||'')}" aria-pressed="${picked}" aria-label="${picked?`取消灵感：${escape(stop.name)}`:`加入灵感：${escape(stop.name)}`}"${picked?' title="再点一下从灵感里取消"':''}><span class="sv-again-text">加入灵感</span><i class="sv-tick" aria-hidden="true"></i></button>`;
    return `<figure class="sv-block${photos.length?' has-photo':' has-note'}">
        <figcaption class="sv-cap">
          <span class="sv-cap-text">${time?`<b>${escape(time)}</b>`:''}${escape(shortPlace(stop.name,city.name))}</span>${badge}${again}
        </figcaption>
        ${note}${plate}
      </figure>`;
  }).join('');
  /* 只打过卡、没留图没留字的那几站不占版面：它们是「还去过」，不是这一页要讲的事。
     时刻也不写 —— 这一行是名单，加上时刻又会变回台账。 */
  const bareHtml=bare.length?`<p class="sv-also">还去了 ${bare.map(stop=>
    `<span>${escape(shortPlace(stop.name,city.name))}</span>`
  ).join('')}</p>`:'';
  const empty=blocks.length?'':'<p class="sv-also">这一趟没有留下照片或文字。</p>';
  return `<section class="sv-trip">
      <header class="sv-trip-head">
        <span class="sv-date">${escape(day)}</span>
        ${week?`<span class="sv-week">${escape(week)}</span>`:''}
        ${city.count>1?`<span class="sv-trip-meta">${trip.stops.length} 站</span>`:''}
      </header>
      ${blockHtml}${empty}${bareHtml}
    </section>`;
}

function stampCoverHtml(city){
  const pool=city.trips.flatMap(trip=>trip.stops.flatMap(stop=>stop.media.filter(item=>item.kind==='image')));
  if(!pool.length)return '';
  return `<details class="sv-cover">
      <summary>${uiIcon('forward','ui-disclosure')}挑一张当城市封面</summary>
      <div class="sv-cover-row">
        <button type="button" class="sv-cover-pick${city.cover?'':' is-current'}" data-sv-cover="" aria-pressed="${!city.cover}" aria-label="用城市插画当封面"><span class="sv-cover-art">插画</span></button>
        ${pool.map(item=>`<button type="button" class="sv-cover-pick${city.cover===item.id?' is-current':''}" data-sv-cover="${escape(item.id)}" aria-pressed="${city.cover===item.id}" aria-label="用这张照片当${escape(city.name)}的封面"><img src="/api/media/${encodeURIComponent(item.id)}" alt="" loading="lazy" draggable="false"></button>`).join('')}
      </div>
      <p class="sv-cover-tip" role="status">${savingCovers.has(city.key)?'正在保存封面…':''}</p>
    </details>`;
}

function stampSheetHtml(city){
  /* 0 张、0 段不写出来：一排「0 段文字」会让人以为记录丢了。 */
  const meta=[`${city.count} 趟`,`${city.visits} 站`];
  if(city.photos)meta.push(`${city.photos} 张照片`);
  if(city.notes)meta.push(`${city.notes} 段文字`);
  /* 时间跨度并进这一行：单趟写「2026.10」，多趟写「2026.09–2026.10」。
     原来自占一行「第一次 · 最近」，四行刊头压得比内容还重。 */
  const first=monthText(city.first),last=monthText(city.last);
  if(first&&last)meta.push(first===last?first:`${first}–${last}`);
  return `<div class="sv-sheet">
      <header class="sv-head">
        <h2 class="sv-title" id="sv-title">${escape(city.name)}</h2>
        <p class="sv-meta">${meta.join(' · ')}</p>
        <button type="button" class="sv-close" data-sv-close aria-label="关闭">${uiIcon('close')}</button>
      </header>
      <div class="sv-body">${city.trips.map(trip=>stampTripHtml(trip,city)).join('')}${stampCoverHtml(city)}</div>
    </div>`;
}

function ensureStampView(){
  if(stampView)return stampView;
  stampView=document.createElement('dialog');
  stampView.className='stamp-view';
  stampView.setAttribute('aria-labelledby','sv-title');
  document.body.append(stampView);
  stampView.addEventListener('click',event=>{
    if(event.target===stampView||event.target.closest('[data-sv-close]')){closeStampView();return;}
    const pick=event.target.closest('[data-sv-cover]');
    if(pick){setStampCover(pick.dataset.svCover);return;}
    /* 图注末尾那枚「加入灵感」：按一下就收进灵感那一池素材卡，再按一下取消。
       它不收进「想去的地方」—— 那是另一张清单（见 inspiration-shelf.js）。 */
    const save=event.target.closest('[data-sv-save]');
    if(save)toggleShelf(save,{
      name:save.dataset.svName||'',
      city:save.dataset.svCity||'',
      placeId:save.dataset.svPlaceId||'',
      location:save.dataset.svLocation||'',
      category:save.dataset.svCategory||'',
      art:save.dataset.svCategory||'',
      blurb:''
    });
  });
  stampView.addEventListener('cancel',event=>{event.preventDefault();closeStampView();});
  /* 「挑一张当城市封面」在页脚：展开时如果不把这一块带进视野，
     点完看起来毫无反应，候选图全在可视区下面。toggle 不冒泡，用捕获。 */
  stampView.addEventListener('toggle',event=>{
    if(event.target.matches?.('.sv-cover')&&event.target.open)event.target.scrollIntoView({block:'nearest'});
  },true);
  return stampView;
}

function closeStampView(){
  if(!stampView?.open)return;
  stampView.close();
  /* 关掉把焦点还到刚才那一枚：键盘用户不会因此掉回页面顶部。 */
  if(stampViewReturn?.isConnected)stampViewReturn.focus({preventScroll:true});
  stampViewReturn=null;
}

function currentCity(){
  return (stampsCache?.cities||[]).find(city=>city.key===stampViewKey)||null;
}

function openStampView(city,from){
  const view=ensureStampView();
  stampViewKey=city.key;stampViewReturn=from||null;
  view.innerHTML=stampSheetHtml(city);
  view.querySelector('.sv-body').scrollTop=0;
  if(!view.open)view.showModal();
  /* 先按手上已有的状态画，再去把灵感那一池读回来补一遍：
     早先收进去的那几处，不该还挂着空的圆框。读失败就算了 ——
     那一刻点下去，服务端仍会判重，最差只是多点一下才看到勾上。 */
  paintShelfMarks(view);
  ensureShelf().then(()=>paintShelfMarks(view)).catch(()=>{});
}

/* 印记里那几枚「加入灵感」按池子里的状态重画：只勾圆框，不动字。
   重开这一页、换一座城再翻回来，都得跟着走。 */
function paintShelfMarks(root){
  root.querySelectorAll('[data-sv-save]').forEach(button=>{
    paintShelf(button,shelfCollected({
      name:button.dataset.svName||'',
      city:button.dataset.svCity||'',
      placeId:button.dataset.svPlaceId||''
    }));
  });
}

async function setStampCover(mediaId){
  const key=stampViewKey;
  if(!key||savingCovers.has(key))return;
  savingCovers.add(key);
  const updateTip=text=>{
    if(!stampView?.open||stampViewKey!==key)return;
    const tip=stampView.querySelector('.sv-cover-tip');
    if(tip)tip.textContent=text;
  };
  updateTip('正在保存封面…');
  try{
    const url='/api/stamps/'+encodeURIComponent(key)+'/cover';
    const result=mediaId?await apiSend(url,'PUT',{mediaId}):await apiSend(url,'DELETE');
    const saved=result.cities?.find(city=>city.key===key);
    if(!saved)return;
    // Other cities can be edited while this request is in flight.
    const cachedCity=stampsCache?.cities.find(city=>city.key===key);
    if(cachedCity)cachedCity.cover=saved.cover;
    document.querySelectorAll('.personal-stamp[data-stamp-city]').forEach((tile,index)=>{
      if(tile.dataset.stampCity!==saved.name)return;
      const scene=tile.querySelector('.stamp-scene');
      scene.innerHTML=stampArt(saved,'cover-'+index);
      scene.classList.toggle('is-photo',Boolean(saved.cover));
    });
    if(stampView?.open&&stampViewKey===key){
      stampView.querySelectorAll('[data-sv-cover]').forEach(button=>{
        const selected=button.dataset.svCover===(saved.cover||'');
        button.classList.toggle('is-current',selected);
        button.setAttribute('aria-pressed',String(selected));
      });
      updateTip('封面已更新');
    }
  }catch(error){
    updateTip(error.message||'暂时未能保存，请重试');
  }finally{
    savingCovers.delete(key);
  }
}

/* 个人页那一条和印记整页各绑一次，两边都能点开。 */
const stampOpenBound=new WeakSet();
function bindStampOpen(scope){
  if(!scope||stampOpenBound.has(scope))return;
  stampOpenBound.add(scope);
  scope.addEventListener('click',event=>{
    const card=event.target.closest('.personal-stamp[data-stamp-city]');
    if(!card)return;
    /* 在个人页那一条里横向拖完，手松开浏览器会补一个 click；那不是要打开。 */
    if(stampDragLifted)return;
    const city=(stampsCache?.cities||[]).find(item=>item.name===card.dataset.stampCity);
    if(city)openStampView(city,card);
  });
}
