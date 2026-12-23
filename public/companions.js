import {uiIcon} from './navigation.js';
/* 关系档案 · 同行摘要
   布局与功能点来自「行途志个人主页概念稿」的同行者档案区，落点为
   关系档案中「某一位」的详情页：照片条（最近 3 张留念）+ 一起出行多少回 /
   去过几座城 + 哪几座城 + 最近一次同行（地点 · 日期 · 状态）。
   档案卡片上另有一行「一起出行 N 回 · 广州、南京」，列表页就地看得见。
   所有数值均取自 /api/companions 的真实记录，不做推算与虚构文案。
   通过自定义事件与 relationships.js 解耦，避免模块互相引用。 */

const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photoGlyph=uiIcon('gallery');
// 状态用词沿用应用既有口径（历史计划列表）
const stateLabel={active:'进行中',ended:'已结束',planned:'已制定',draft:'待确认'};
const dateText=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||'');return m?`${Number(m[2])}月${Number(m[3])}日`:'日期未填写';};

async function digest(){const response=await fetch('/api/companions');if(!response.ok)throw Error('同行记录暂时未能读取');return response.json();}
// 视图切换时容器会被整体替换，写入前确认容器仍是发起请求的那一个。
const alive=(id,node)=>node.isConnected&&document.getElementById(id)===node;

function statsHtml(cells){return `<div class="rel-stats-row">${cells.map(([label,value])=>`<span class="rel-stats-cell"><strong>${Number(value)||0}</strong><small>${escape(label)}</small></span>`).join('')}</div>`;}

/* 爱心：走完一趟半颗，20 趟满 10 颗，满了就停（换算在 lib/relationships.js，
   这里只负责画）。0 颗时整排不出现 —— 还没攒到就摆十个空盘，像在催人。
   每颗两层：描边一层、实心一层；半颗只把实心那层左半边露出来。 */
const heartPath='M12 20.4 4.9 13.5a4.8 4.8 0 0 1 0-6.8 4.8 4.8 0 0 1 6.8 0l.3.3.3-.3a4.8 4.8 0 0 1 6.8 6.8Z';
const HEART_SLOTS=10;
function heartsHtml(item){
  const value=Number(item.hearts)||0;
  if(!(value>0))return '';
  const cells=[];
  for(let i=0;i<HEART_SLOTS;i++){
    const fill=value>=i+1?'full':value>i?'half':'empty';
    cells.push(`<span class="rel-heart" data-fill="${fill}"><svg class="rel-heart-line" viewBox="0 0 24 24" aria-hidden="true"><path d="${heartPath}"/></svg><svg class="rel-heart-solid" viewBox="0 0 24 24" aria-hidden="true"><path d="${heartPath}"/></svg></span>`);
  }
  return `<div class="rel-hearts" role="img" aria-label="一起走过 ${Number(item.finished)||0} 趟">${cells.join('')}</div>`;
}

function digestHtml(item){
  // 没有一起出发过的行程，也没有留念照片时，整块摘要没有信息量，就不显示。
  if(!item.trips&&!item.photos.length)return '';
  const tiles=item.photos.slice(0,3).map(id=>`<span><img src="/api/media/${encodeURIComponent(id)}" alt="共同出行留念" loading="lazy"></span>`);
  while(tiles.length<3)tiles.push(`<span class="is-empty" aria-hidden="true">${photoGlyph}</span>`);
  // 只留两个数：一起去过多少回、去过几座城。原先的「共同足迹」按人累加，
  // 两个人同行时一趟 3 处会读成 6 处，跟左边「1 回」并排着自相矛盾。
  const stats=[['一起出行',item.trips],['去过的城市',item.cities]];
  // 城名按去的次数排，多的在前；名字之间只用间隔号，不做成标签墙。
  const cityList=item.cityList||[];
  const cityLine=cityList.length
    ?`<p class="rel-digest-cities"><small>一起去过</small><span>${cityList.map(c=>escape(c.name)).join('<i aria-hidden="true">·</i>')}</span></p>`
    :'';
  const last=item.last;
  const lastLine=last
    ?`<span class="rel-digest-place">${escape(last.name||last.city||'未记录地点')}</span><span class="rel-digest-dot" aria-hidden="true">·</span><span>${dateText(last.date)}</span><span class="rel-digest-dot" aria-hidden="true">·</span><span class="rel-digest-state" data-state="${escape(last.status)}">${stateLabel[last.status]||'已制定'}</span>`
    :'<span class="rel-muted">还没有一起出发的行程</span>';
  return `<div class="rel-digest-photos">${tiles.join('')}</div>${heartsHtml(item)}${statsHtml(stats)}${cityLine}<p class="rel-digest-last"><small>最近一次同行</small>${lastLine}</p>`;
}

// 详情页：某一位的同行摘要
export async function mountCompanionDigest(id){
  const box=document.getElementById('rel-digest');if(!box)return;
  try{const data=await digest();if(!alive('rel-digest',box))return;const item=(data.items||[]).find(x=>x.id===id);box.innerHTML=item?digestHtml(item):'';}
  catch{if(alive('rel-digest',box))box.innerHTML='';}
}

/* 档案卡片上的一行：跟这个人一起出行过多少回、去过哪几座城。
   只在有行程时出现 —— 「一起出行 0 回」不如不写。 */
function summaryLine(item){
  const names=(item.cityList||[]).map(c=>c.name);
  const shown=names.slice(0,3).join('、');
  const more=names.length>3?` 等 ${names.length} 座城`:'';
  return `一起出行 ${item.trips} 回${shown?` · ${shown}${more}`:''}`;
}
async function fillCardTrips(){
  const nodes=[...document.querySelectorAll('[data-rel-trips]')];
  if(!nodes.length)return;
  try{
    const data=await digest(),byId=new Map((data.items||[]).map(x=>[x.id,x]));
    for(const node of nodes){
      if(!node.isConnected)continue;
      const item=byId.get(node.dataset.relTrips);
      if(!item||!item.trips){node.hidden=true;node.textContent='';continue;}
      node.textContent=summaryLine(item);node.hidden=false;
    }
  }catch{for(const node of nodes)node.hidden=true;}
}

document.addEventListener('rel:detail',event=>{if(event.detail?.id)mountCompanionDigest(event.detail.id);});
document.addEventListener('rel:list',()=>fillCardTrips());
