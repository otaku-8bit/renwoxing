import {uiIcon} from './navigation.js';
/* 走完的一趟 → 一张能发的图 + 两段能发的话。

   入口是「行程」页已结束那张票的票根：上面写着「分享行程」（`data-story-plan`）。
   票根原本是撕下来进详情的那块，现在走完的那趟把它让给了「带走这一趟」。
   只给走完的票，因为出图和文案都需要「确定走完了的一天」——灵感页那一刻还没有。

   两条边界写死在这里，别在后来的改动里悄悄越过去：
   ① 模型只读事实卡（服务端 `/story-card` 发下来的那份）和用户自己写的两句。
      卡不在这里拼 —— 假日要联网查，两边各拼一份迟早会对不上。
      照片不进 prompt —— 界面上就要写清「模型看不到」。
   ② 图上的东西全部来自 card 和照片，不画地图底图、不补路线。
      我们只有站点和顺序，没有底图，硬画一张「地图」就是假的。
*/

import {
  frameGrid, frameOverflow, routeCurves, doodleSlots, seeded,
  heroFrames, scatterFrames, bowCurves
} from '/story-layout.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

async function api(url, options) {
  const response = await fetch(url, options), body = await response.json();
  if (!response.ok) throw new Error(body.error || '请求失败');
  return body;
}

const dayText = value => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  return m ? `${Number(m[2])} 月 ${Number(m[3])} 日` : '';
};
const spanText = minutes => {
  if (!Number.isFinite(Number(minutes)) || Number(minutes) <= 0) return '';
  const n = Math.round(Number(minutes));
  const h = Math.floor(n / 60), m = n % 60;
  if (h && m) return `${h} 小时 ${m} 分`;
  return h ? `${h} 小时` : `${m} 分钟`;
};

const kmText = value => (Number.isFinite(Number(value)) && Number(value) > 0 ? `直线约 ${Number(value).toFixed(1)} 公里` : '');

let dialog = null;
let state = null;

function shellHtml() {
  return `<header class="story-head">
      <div>
        <p class="story-kicker" data-story-kicker></p>
        <h2>分享行程</h2>
      </div>
      <button type="button" class="story-close" data-story-close aria-label="关闭分享行程" data-ui-dismiss>${uiIcon('close')}</button>
    </header>
    <div class="story-body">
      <p class="story-lede">照片只用于排版，文案取自到访记录和你的填写。</p>
      <section class="story-block">
        <h3>照片 <span data-story-framehint></span></h3>
        <div class="story-frames" data-story-frames></div>
        <div class="story-photos" data-story-photos></div>
        <div class="story-photo-acts">
          <label class="story-upload">添加照片
            <input type="file" accept="image/*" multiple data-story-upload class="story-file-input">
          </label>
          <button type="button" class="story-amap" data-story-amap hidden>用高德的图</button>
        </div>
        <p class="story-photo-note" data-story-photonote role="status"></p>
        <button type="button" class="story-preview-go" data-story-preview>使用模板</button>
      </section>
      <label class="story-field">当时的感受（选填）
        <textarea data-story-feeling rows="2" maxlength="200"></textarea>
      </label>
      <details class="story-facts">
        <summary>${uiIcon('forward','ui-disclosure')}这一趟的到访记录</summary>
        <ol data-story-facts></ol>
        <p data-story-factfoot class="story-factfoot"></p>
        <div data-story-other-records hidden></div>
      </details>
      <p class="story-status" data-story-status role="status"></p>
      <section class="story-result" data-story-result hidden>
      <div class="story-tabs" role="tablist">
        <button type="button" data-story-tab="xhs" class="is-on">小红书</button>
        <button type="button" data-story-tab="moment">朋友圈</button>
      </div>
      <article class="story-out" data-story-out></article>
      <p class="story-note" data-story-note hidden></p>
      <div class="story-result-foot">
        <button type="button" data-story-copy>复制这段</button>
        <button type="button" data-story-image>存成一张图</button>
      </div>
    </section>
    </div>
    <div class="story-image" data-story-image-panel role="region" aria-label="挑一个模板" hidden>
      <header class="story-image-head">
        <p class="story-image-kicker">挑一个模板</p>
        <button type="button" class="story-image-back" data-story-back>回到文字</button>
      </header>
      <div class="story-image-stage">
        <canvas data-story-canvas width="1080" height="1440" aria-label="这一趟的图片预览"></canvas>
      </div>
      <!-- 三种版式放在图下面（不是上面）：先看图，不先用一排按钮拦人。
           点一下换一种摆法，数据是同一份，不重新请求。 -->
      <div class="story-template-tabs" role="tablist" aria-label="换一种版式">
        <button type="button" role="tab" data-story-template="ledger">手账</button>
        <button type="button" role="tab" data-story-template="collage">拼贴</button>
        <button type="button" role="tab" data-story-template="wander">漫游</button>
      </div>
      <div class="story-image-feedback"><span data-story-image-status role="status"></span><button type="button" data-story-image-retry hidden>重试</button></div>
      <footer class="story-image-foot">
        <button type="button" data-story-download>保存图片</button>
      </footer>
    </div>
    <footer class="story-foot">
      <button type="button" class="primary" data-story-run>写成两版</button>
    </footer>`;
}

function ensure() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'story-dialog';
  dialog.className = 'story-dialog';
  dialog.innerHTML = shellHtml();
  document.body.appendChild(dialog);
  dialog.addEventListener('click', onClick);
  /* 选文件要在 dialog 上收：input 是自己吐 change 的，点它不会冒 click 到按钮。 */
  dialog.addEventListener('change', event => {
    const input = event.target.closest('[data-story-upload]');
    if (input) { upload(input.files).catch(error => { $('[data-story-status]').textContent = error.message; }); input.value = ''; }
  });
  dialog.addEventListener('keydown',event=>{
    if(!event.target.matches?.('[data-story-template]'))return;
    const buttons=[...dialog.querySelectorAll('[data-story-template]')];
    const i=buttons.indexOf(event.target),n=buttons.length;
    const next={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[event.key];
    if(next===undefined)return;
    event.preventDefault();buttons[next].focus();buttons[next].click();
  });
  dialog.addEventListener('cancel',event=>{
    if (!$('[data-story-image-panel]').hidden) { event.preventDefault(); leaveImage(); }
  });
  dialog.addEventListener('close', () => { if (!dialog.open) releaseStory(); });
  return dialog;
}

function releaseStory() {
  if (!state) return;
  state.controller.abort();
  state.imageController?.abort();
  state.local.forEach(item => URL.revokeObjectURL(item.url));
  state = null;
}
function isCurrent(session) { return state === session && dialog.open; }

function $(selector) { return dialog.querySelector(selector); }

/* 一张图上有几个框，等于这一趟去了几处 —— 所以框不是「挑几张照片」拼出来的，
   是跟着行程来的。每站在候选里的照片默认进自己的框，也能点掉、换一张。

   键有三种前缀：m 是这一趟在站内传的、l 是刚在这层里选的本地文件、
   a 是高德上那几处的实景图（取回来要过服务端，见 server 的 /api/photo）。 */
const KEY = {media: id => 'm:' + id, local: n => 'l:' + n, amap: place => 'a:' + place};

function photoUrl(item) { return (item.source === 'record' ? '/api/photos/' : '/api/media/') + encodeURIComponent(item.id); }

function pool() {
  return [
    ...state.photos.map(item => ({key: KEY.media(item.id), name: item.name, place: item.place || '', url: photoUrl(item)})),
    ...state.local
  ];
}

function srcOf(key) {
  if (!key) return '';
  if (key.startsWith('l:')) return state.local.find(item => item.key === key)?.url || '';
  if (key.startsWith('a:')) return state.amap.get(key) || '';
  const item = state.photos.find(photo => KEY.media(photo.id) === key);
  return item ? photoUrl(item) : '';
}

function paintFrames() {
  const stops = state.card?.stops || [];
  const byKey = new Map(pool().map(item => [item.key, item]));
  const filled=state.frames.filter(Boolean).length;
  const showFrames=byKey.size>0||filled>0;
  $('[data-story-framehint]').textContent=showFrames&&state.frames.length?`已选 ${filled} / ${state.frames.length}`:'';
  const frameList=$('[data-story-frames]');
  frameList.hidden=!showFrames;
  frameList.innerHTML = state.frames.map((key, index) => {
    const stop = stops[index] || {};
    /* 高德的图不在候选池里（它只在框里出现），所以要自己拼一条 ——
       否则「用高德的图」按完，框还是显示「空着」，看着像没生效。 */
    const item = byKey.get(key) || (key ? {key, name: stop.name, url: srcOf(key)} : null);
    return `<button type="button" class="story-frame${key ? ' is-on' : ''}${state.photoTarget===index?' is-target':''}" data-story-frame="${index}" ${key?'':`aria-pressed="${state.photoTarget===index}"`} aria-label="${esc(stop.name)}，${key?'移除照片':'为此站选择照片'}" title="${esc(stop.name)}${key ? ' · 移除照片' : ' · 选择此站'}">
      <span class="story-frame-pic">${item ? `<img src="${esc(item.url)}" alt="">` : '<span class="story-frame-empty"></span>'}</span>
      <span class="story-frame-name">${index + 1}. ${esc(stop.name)}</span>
    </button>`;
  }).join('');
}

function paintPhotos() {
  const box = $('[data-story-photos]');
  const items = pool();
  if (items.length) {
    box.innerHTML = items.map(item => {
      if (!state.frames.length) return `<a class="story-photo" href="${esc(item.url)}" target="_blank" rel="noopener" aria-label="查看${esc(item.name || '照片')}"><img src="${esc(item.url)}" alt="${esc(item.name || '照片')}" loading="lazy"></a>`;
      const at = state.frames.indexOf(item.key);
      return `<button type="button" class="story-photo${at >= 0 ? ' is-on' : ''}" data-story-photo="${esc(item.key)}" aria-pressed="${at >= 0}" title="${esc(item.name || '照片')}"><img src="${esc(item.url)}" alt="${esc(item.name || '照片')}" loading="lazy">${at >= 0 ? `<span class="story-photo-no">${at + 1}</span>` : ''}</button>`;
    }).join('');
  } else {
    box.innerHTML = '';
  }
  /* 只要还有空框、而高德那边有这一站的图，就给这枚按钮 ——
     不要求「一张照片都没有」：三站里只拍了一站的人，剩下两站也想有图。
     这一段不能落在上面的空态分支里，否则一张照片都没有时它永远不亮。 */
  const amap = $('[data-story-amap]');
  const stops = state.card?.stops || [];
  const canFill = state.frames.some((key, index) => !key && stops[index] && state.fallback.some(item => item.place === stops[index].id));
  amap.hidden = !canFill;
}

function paintPhotoNote() {
  $('[data-story-photonote]').textContent = state.photoNote || '';
}

function assign(key) {
  const at = state.frames.indexOf(key);
  const target = state.photoTarget;
  const hasTarget=Number.isInteger(target) && state.frames[target]===null;
  if (at >= 0) {
    state.frames[at] = null;
    if(!hasTarget){state.photoNote='';return;}
  }
  const empty = hasTarget ? target : state.frames.indexOf(null);
  if (empty < 0) { state.photoNote = '每个框都有图了。点一下某个框把它空出来，再换这张。'; return; }
  state.frames[empty] = key;
  state.photoTarget = null;
  state.photoNote = '';
}

/* 站里传的照片默认按地点 ID 落到自己那一站。 */
function prefillFrames() {
  const used = new Set();
  state.frames = (state.card?.stops || []).slice(0, 12).map(stop => {
    const hit = state.photos.find(item => item.place === stop.id && !used.has(item.id));
    if (!hit) return null;
    used.add(hit.id);
    return KEY.media(hit.id);
  });
}


function paintFacts() {
  const card = state.card;
  /* 星期和假期也要摆在卡上：文案里会写「周六去的」，用户得能当场核对。 */
  const when = card.date && card.daily?.[0] ? [card.daily[0].weekday, card.daily[0].holiday].filter(Boolean).join(' · ') : '';
  /* 每一段包一层：320 宽下「周六」会被拆成「周 / 六」，中文可断在任何字之间。
     nowrap 到段内，断行只落在「 · 」上。 */
  $('[data-story-kicker]').innerHTML = [dayText(card.date), card.city, `${card.stops.length} 处`, when]
    .filter(Boolean).map(item => `<span>${esc(item)}</span>`).join(' · ');
  $('[data-story-facts]').innerHTML = card.stops.map(stop => `<li><b>${esc(stop.arrive || '—')}</b><span>${esc(stop.name)}</span><i>${esc([spanText(stop.minutes), stop.category].filter(Boolean).join(' · '))}</i>${stop.note ? `<s>${esc(stop.note)}</s>` : ''}</li>`).join('');
  const longest = card.longest ? `最长一段 ${kmText(card.longest.km)}（${card.longest.from} → ${card.longest.to}）` : '';
  const foot = [
    kmText(card.km),
    longest,
    card.span ? spanText(card.span) : '',
    card.spent != null ? `已记花费 ¥${card.spent.toFixed(2)}` : '',
    card.avgRating ? `平均 ${card.avgRating} 星` : ''
  ].filter(Boolean).join(' · ');
  const box = $('[data-story-factfoot]');
  /* 没坐标那几站必须写出来：不然「4.3 公里」看着像整趟，其实是少算了两处。 */
  const missing = card.kmMissing ? `另有 ${card.kmMissing} 站没有坐标，上面这些数没算它们。` : '';
  box.textContent = [foot, missing].filter(Boolean).join(' ');
  box.hidden = !box.textContent;
}

/* 票根上的「分享行程」点了之后由 app.js 撕票，撕开的那一下再进来 ——
   这里只负责把弹层打开、把这一趟读出来。动效不在这一页，因为「撕」是
   票根自己的事：纸从票身上脱下来，撕完才有资格谈「带走这一趟」。 */
export async function openStory(planId) {
  const d = ensure();
  releaseStory();
  const session = state = {planId, controller: new AbortController(), imageVersion: 0, imageController: null, photoTarget: null, card: null, photos: [], local: [], fallback: [], amap: new Map(), frames: [], result: null, tab: 'xhs', busy: false, photoNote: '', template: 'ledger'};
  $('[data-story-result]').hidden = true;
  setImagePanel(false);
  $('[data-story-run]').hidden = false;
  $('[data-story-run]').textContent = '写成两版';
  $('[data-story-run]').disabled = true;
  $('[data-story-status]').textContent = '正在读这一趟…';
  $('[data-story-frames]').innerHTML = '';
  $('[data-story-kicker]').textContent = '';
  $('[data-story-framehint]').textContent = '';
  $('[data-story-factfoot]').textContent = '';
  $('[data-story-other-records]').hidden = true;
  $('[data-story-preview]').disabled = true;
  $('[data-story-upload]').disabled = true;
  $('[data-story-photos]').innerHTML = '';
  $('[data-story-facts]').innerHTML = '';
  $('[data-story-feeling]').value = '';
  $('[data-story-amap]').hidden = true;
  paintPhotoNote();
  d.showModal();
  try {
    /* 一次问齐：卡（含公里、时长、星期、假期）、能选的照片、旅途里的记录，
       以及「一处都没传照片」时能顶上的高德实景图。 */
    const data = await api('/api/plans/' + planId + '/story-card', {signal: session.controller.signal});
    if (!isCurrent(session)) return;
    state.card = data.card;
    state.photos = data.photos || [];
    state.fallback = data.fallback || [];
    state.notes = data.notes || [];
    state.amap = new Map(state.fallback.map(item => [KEY.amap(item.place), '/api/photo?url=' + encodeURIComponent(item.url)]));
    prefillFrames();
    paintFacts();
    paintFrames();
    paintPhotos();
    const filled = state.frames.filter(Boolean).length;
    $('[data-story-status]').textContent = data.sharedNoteCount ? `会参考已到访地点的 ${data.sharedNoteCount} 条随记。` : '';
    const hasVisits = Boolean(state.card.stops.length);
    const pending = [...(data.otherRecords || [])];
    for (const note of state.notes) {
      const shown = [...state.card.stops, ...pending].some(item => (item.name || item.place) === note.place && item.note === note.note);
      if (!shown) pending.push(note);
    }
    $('[data-story-upload]').disabled = !hasVisits;
    const other = $('[data-story-other-records]');
    const records = pending.map(record => {
      const fields = [record.note, record.cost != null ? `已付 ¥${Number(record.cost).toFixed(2)}` : '', record.refund ? `已退 ¥${Number(record.refund).toFixed(2)}` : '', record.rating ? `${record.rating} 星` : ''];
      return `<p>${esc(String(record.place || '其他记录').replace(/^示例·/, ''))} · ${esc(fields.filter(Boolean).join(' · ') || '有媒体记录')}</p>`;
    });
    if (records.length) {
      other.innerHTML = '<strong>其他已保存的记录</strong><p>未到访只计费用，文字和照片不自动分享。</p>' + records.join('');
      other.hidden = false;
    }
    if (!hasVisits) {
      const empty = data.hasEvents ? '没有到访记录' : '旧行程缺少到访记录';
      $('[data-story-status]').textContent = data.plannedCount ? `${empty}。原计划 ${data.plannedCount} 站。` : `${empty}。`;
      $('[data-story-framehint]').textContent = '';
    }
    $('[data-story-preview]').disabled = !hasVisits;
    if (state.photos.length && filled < state.frames.length) state.photoNote = '可点选空框，再为那一站挑照片。';
    paintPhotoNote();
    $('[data-story-run]').disabled = !hasVisits;
  } catch (error) {
    if (!isCurrent(session)) return;
    $('[data-story-status]').textContent = error.message;
    $('[data-story-run]').hidden = true;
  }
}

async function upload(files) {
  const list = [...(files || [])].filter(file => /^image\//.test(file.type));
  if (!list.length) return;
  let added = 0, placed = 0, oversized = 0;
  for (const file of list.slice(0, 12)) {
    if (file.size > 12_000_000) { oversized++; continue; }
    const url = URL.createObjectURL(file);
    const key = KEY.local(state.local.length);
    state.local.push({key, name: file.name.replace(/\.[^.]+$/, ''), url});
    added += 1;
    /* 新传进来的直接填空框，省一次点击 —— 传图的人下一步就是想让它出现在图上。 */
    assign(key);
    if (state.frames.includes(key)) placed++;
  }
  const notes=[];
  if (added>placed) notes.push(`${added-placed} 张已放入候选照片`);
  if (oversized) notes.push(`${oversized} 张超过 12 MB`);
  if (list.length>12) notes.push('每次最多添加 12 张');
  state.photoNote = notes.join(' · ');
  paintFrames();
  paintPhotos();
  paintPhotoNote();
}

/* 一处都没传照片时的兜底。图片早跟着行程存好了，不发新请求、不占地图配额。 */
function useAmap() {
  let filled = 0;
  (state.card?.stops || []).slice(0, 12).forEach((stop, index) => {
    if (state.frames[index]) return;
    const hit = state.fallback.find(item => item.place === stop.id);
    if (!hit) return;
    state.frames[index] = KEY.amap(hit.place);
    filled += 1;
  });
  state.photoNote = filled ? `从高德取了 ${filled} 张，点框可以拿掉。` : '这几处在高德上也没有图。';
  paintFrames();
  paintPhotos();
  paintPhotoNote();
}

function paintResult() {
  const result = state.result;
  if (!result) return;
  $('[data-story-result]').hidden = false;
  $('[data-story-run]').textContent = '再写一次';
  $('[data-story-tab="xhs"]').classList.toggle('is-on', state.tab === 'xhs');
  $('[data-story-tab="moment"]').classList.toggle('is-on', state.tab === 'moment');
  const out = $('[data-story-out]');
  if (state.tab === 'xhs') {
    out.innerHTML = `<h3>${esc(result.xhs.title)}</h3><div class="story-text">${esc(result.xhs.body).replace(/\n/g, '<br>')}</div>`;
  } else {
    out.innerHTML = `<div class="story-text">${esc(result.moment).replace(/\n/g, '<br>')}</div>`;
  }
  /* 数出来不合格的地方直说。不拦着不让复制 —— 人可能就是想发短一点的，
     但他得知道「这版不是按规范来的」，而不是我们假装没这回事。 */
  const note = $('[data-story-note]');
  const issues = result.issues || [];
  note.textContent = issues.length ? `这版有几处没达标：${issues.join('；')}。可以直接再写一次。` : '';
  note.hidden = !issues.length;
  /* 结果区在事实卡下面，事实卡一展开就把它顶到屏幕外了 ——
     刚写完没人想自己往下找，滚过去。 */
  $('[data-story-result]').scrollIntoView({block: 'nearest'});
}

function currentText() {
  if (!state?.result) return '';
  return state.tab === 'xhs' ? `${state.result.xhs.title}\n\n${state.result.xhs.body}` : state.result.moment;
}

async function run() {
  if (!state?.card?.stops?.length || state.busy) return;
  const session = state;
  session.busy = true;
  const button = $('[data-story-run]');
  button.disabled = true;
  const status = $('[data-story-status]');
  status.textContent = '正在写…（要等模型，一般十几秒）';
  try {
    const data = await api('/api/plans/' + session.planId + '/story', {
      signal: session.controller.signal,
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        feeling: $('[data-story-feeling]').value
      })
    });
    if (!isCurrent(session)) return;
    state.result = data;
    state.tab = 'xhs';
    paintResult();
    status.textContent = '';
  } catch (error) {
    if (isCurrent(session)) status.textContent = error.message;
  } finally {
    session.busy = false;
    if (isCurrent(session)) button.disabled = false;
  }
}

async function copy() {
  const session = state;
  const tab = session?.tab;
  const text = currentText();
  if (!text) return;
  const status = $('[data-story-status]');
  try {
    await navigator.clipboard.writeText(text);
    if (!isCurrent(session) || session.tab !== tab) return;
    status.textContent = tab === 'xhs' ? '小红书这一版已复制。' : '朋友圈这一版已复制。';
  } catch {
    if (!isCurrent(session) || session.tab !== tab) return;
    status.textContent = '没能写进剪贴板，选中文字手动复制吧。';
  }
}

/* ── 出图：一张 3:4 的竖图 ──
   框数跟着这一趟的站数走，不跟着照片数走：AI 生图控不了数量（提示词写 exactly 5
   也出过 7 个），所以框在这里画。纸、撕边、连线、涂鸦也在这里画 —— 不是给模型
   的提示词，是画布上的一笔一笔，所以每次都长一样。 */
const W = 1080, H = 1440;
const PAD = 96;
/* 框区上下边界：上面是页眉四行，下面留一句话、落款和一枚日期戳。 */
const FRAME_TOP = 404, FRAME_BOTTOM = 1176;
/* 桌面露出来的那一圈：有这一圈，才看得出「一张纸放在桌上」。 */
const DESK = 42;
const PAPER = '#f9f3e0';
const INK = '#2f271c';
const MUTED = '#8b7a60';
const LINE_INK = 'rgba(126,104,72,.58)';

function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const ch of String(text || '')) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = ch; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function loadSrc(src,signal) {
  if (!src || signal.aborted) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    const finish = value => {
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      img.onload=null; img.onerror=null;
      if (!value) img.removeAttribute('src');
      resolve(value);
    };
    const abort=()=>finish(null);
    const timer=setTimeout(abort,12000);
    img.onload=()=>finish(img); img.onerror=abort;
    signal.addEventListener('abort',abort,{once:true});
    img.src=src;
  });
}

/* 同一趟每次画出来要一样：撕边和涂鸦的抖动都从这里取。 */
function seedOf(card) {
  let hash = 2166136261;
  for (const ch of `${card?.date || ''}|${(card?.stops || []).length}|${card?.city || ''}`) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/* 纸的颗粒：做成一张 160×160 的透明噪声再平铺，
   比逐像素刷 150 万个点快，也不会在缩放时糊成一片灰。 */
let grain = null;
function grainPattern(ctx) {
  if (grain) return grain;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 160;
  const g = tile.getContext('2d');
  const data = g.createImageData(160, 160);
  let s = 0x9e3779b9;
  for (let i = 0; i < data.data.length; i += 4) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const v = (s >>> 24) / 255;
    const shade = v > 0.5 ? 255 : 0;
    data.data[i] = data.data[i + 1] = data.data[i + 2] = shade;
    data.data[i + 3] = Math.round(Math.abs(v - 0.5) * 46);
  }
  g.putImageData(data, 0, 0);
  grain = ctx.createPattern(tile, 'repeat');
  return grain;
}

/* 撕开的边不是波浪，是密集的小折口。所以用直线段一段一段折，
   不用 quadratic 平滑 —— 一平滑就变成手撕便签纸的那种弧。 */
function tornPath(ctx, x, y, w, h, rnd) {
  const step = 12;
  const bite = () => (rnd() * 2 - 1) * 6.5 + (rnd() < 0.08 ? -7 : 0);
  ctx.beginPath();
  ctx.moveTo(x, y + bite());
  for (let px = x; px < x + w - step; px += step) ctx.lineTo(px + step, y + bite());
  ctx.lineTo(x + w, y + bite());
  for (let py = y; py < y + h - step; py += step) ctx.lineTo(x + w + bite(), py + step);
  for (let px = x + w; px > x + step; px -= step) ctx.lineTo(px - step, y + h + bite());
  for (let py = y + h; py > y + step; py -= step) ctx.lineTo(x + bite(), py - step);
  ctx.lineTo(x + bite(), y);
  ctx.closePath();
}

function paintDesk(ctx) {
  ctx.fillStyle = '#b39c7b';
  ctx.fillRect(0, 0, W, H);
  const rnd = seeded(0x51ed);
  for (let i = 0; i < 9; i++) {
    const cx = rnd() * W, cy = rnd() * H, r = 180 + rnd() * 320;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, i % 2 ? 'rgba(196,178,150,.30)' : 'rgba(122,102,74,.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.fillStyle = grainPattern(ctx);
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  /* 桌沿压暗：纸的四角要沉下去，中间才浮起来。 */
  const vig = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.22, W / 2, H / 2, H * 0.9);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(46,32,18,.45)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function paintPaper(ctx, seed) {
  const x = DESK, y = DESK, w = W - DESK * 2, h = H - DESK * 2;

  /* 先铺一层错开 12px 的暗色，是纸的厚度。没有这一层，撕边看着像贴纸。 */
  ctx.save();
  ctx.translate(0, 12);
  ctx.fillStyle = '#c5b69c';
  tornPath(ctx, x, y, w, h, seeded(seed + 9001));
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(46,32,16,.55)';
  ctx.shadowBlur = 52;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = PAPER;
  tornPath(ctx, x, y, w, h, seeded(seed));
  ctx.fill();
  ctx.restore();

  ctx.save();
  tornPath(ctx, x, y, w, h, seeded(seed));
  ctx.clip();
  ctx.fillStyle = grainPattern(ctx);
  ctx.globalAlpha = 0.6;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  /* 磕碰的黄斑：一张旧纸不会是均匀的米色。 */
  const blot = seeded(seed + 31);
  for (let i = 0; i < 8; i++) {
    const cx = x + blot() * w, cy = y + blot() * h, r = 120 + blot() * 280;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(152,124,84,.085)');
    g.addColorStop(1, 'rgba(152,124,84,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const vig = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.24, W / 2, H * 0.5, H * 0.9);
  vig.addColorStop(0, 'rgba(120,98,66,0)');
  vig.addColorStop(1, 'rgba(104,82,52,.20)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, Math.min(w, h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/* 四角星：手账里那种一笔画出来的闪光，不是五角星。 */
function sparkle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.15, y - r * 0.15, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.15, y + r * 0.15, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.15, y + r * 0.15, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.15, y - r * 0.15, x, y - r);
  ctx.stroke();
}

/* 三个点加一道弧，像随手记的「这儿不错」。 */
function dots(ctx, x, y, r, rnd) {
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(x + (rnd() * 2 - 1) * r, y + (rnd() * 2 - 1) * r * 0.7, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, r * 0.8, Math.PI * 0.9, Math.PI * 1.5);
  ctx.stroke();
}

function plane(ctx, x, y, s, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-s, s * 0.5);
  ctx.lineTo(s, 0);
  ctx.lineTo(-s, -s * 0.42);
  ctx.lineTo(-s * 0.52, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-s * 0.52, 0);
  ctx.lineTo(s, 0);
  ctx.stroke();
  /* 一道尾迹：单单一架纸飞机，看着像贴图。 */
  ctx.beginPath();
  ctx.moveTo(-s * 1.15, s * 0.72);
  ctx.quadraticCurveTo(-s * 1.7, s * 0.36, -s * 2.1, s * 0.66);
  ctx.stroke();
  ctx.restore();
}

/* 黄色小标签：贴在框边上，写这一站是第几站。
   模板里是图钉图标，这里换成数字 —— 一样的黄，但能看出走的顺序。 */
function pinTag(ctx, x, y, index, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-7 * Math.PI) / 180);
  ctx.shadowColor = 'rgba(48,34,16,.22)';
  ctx.shadowBlur = size * 0.22;
  ctx.shadowOffsetY = size * 0.06;
  ctx.fillStyle = '#f0d493';
  roundRect(ctx, -size / 2, -size * 0.46, size, size * 0.92, size * 0.16);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#6a5225';
  ctx.font = `600 ${Math.round(size * 0.46)}px "SF Mono", Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(index + 1), 0, 1);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

/* 一圈日期戳。红色偏灰，像盖旧了的印泥，不是新买的印章。 */
function stamp(ctx, x, y, r, label) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-11 * Math.PI) / 180);
  ctx.strokeStyle = 'rgba(150,74,58,.46)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(150,74,58,.60)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(r * 0.27)}px "SF Mono", Menlo, monospace`;
  ctx.letterSpacing = '2px';
  ctx.fillText('TRAVEL', 0, -r * 0.24);
  ctx.letterSpacing = '0px';
  ctx.font = `400 ${Math.round(r * 0.24)}px "SF Mono", Menlo, monospace`;
  ctx.fillText(label, 0, r * 0.22);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

/* 照片的空白相纸：虚线框加一座远山，比写「暂无图片」干净。
   山按正方形画、居中放进框里 —— 原来拿 w/h 的相对坐标直接铺，
   框一扁山就跟着被压扁，看着像把照片横向拉过一道。 */
function placeholder(ctx, x, y, w, h) {
  const dash = Math.max(6, Math.round(Math.min(w, h) * 0.035));
  ctx.save();
  ctx.strokeStyle = 'rgba(150,133,105,.38)';
  ctx.lineWidth = Math.max(1.5, w * 0.006);
  ctx.setLineDash([dash, dash]);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
  const unit = Math.min(w, h) * 0.95;
  const left = x + (w - unit) / 2;
  const top = y + (h - unit) / 2;
  ctx.beginPath();
  ctx.arc(left + unit * 0.63, top + unit * 0.36, unit * 0.075, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(left + unit * 0.18, top + unit * 0.74);
  ctx.lineTo(left + unit * 0.42, top + unit * 0.48);
  ctx.lineTo(left + unit * 0.58, top + unit * 0.66);
  ctx.lineTo(left + unit * 0.7, top + unit * 0.55);
  ctx.lineTo(left + unit * 0.84, top + unit * 0.74);
  ctx.stroke();
  ctx.restore();
}

/* 站与站之间那根虚线。点已经由 story-layout 算成「笔怎么划过去」的
   密集采样点了，这里只管连起来 —— 不要再额外加圆角或平滑，那会把
   已经排好的弧度压平。 */
function strokeRoute(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.stroke();
}

function routeLines(ctx, frames) {
  const curves = routeCurves(frames, {x: DESK + 16, y: 330, w: W - (DESK + 16) * 2, h: FRAME_BOTTOM - 300});
  if (!curves.length) return;
  ctx.save();
  ctx.strokeStyle = LINE_INK;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([10, 9]);
  for (const curve of curves) strokeRoute(ctx, curve.points);
  ctx.setLineDash([]);
  ctx.restore();
}

/* 起点和终点这两个记号必须画在框之后 —— 跟着线一起画的话，
   它们正好落在第一张和最后一张的边缘上，会被后画的框盖掉。 */
function routeMarks(ctx, frames) {
  const curves = routeCurves(frames, {x: DESK + 16, y: 330, w: W - (DESK + 16) * 2, h: FRAME_BOTTOM - 300});
  if (!curves.length) return;
  ctx.save();
  ctx.strokeStyle = LINE_INK;
  ctx.fillStyle = 'rgba(126,104,72,.78)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  /* 点已经密到 7px 一个，取相邻两点算方向会被噪声带偏，所以朝前数几个。 */
  const head = curves[0].points;
  const first = head[0];
  const lead = head[Math.min(6, head.length - 1)];
  const lx = lead.x - first.x, ly = lead.y - first.y;
  const span = Math.hypot(lx, ly) || 1;
  /* 起点：一圈实心点，像地图上的「你在这儿」。要往外挪 15px，
     压在第一张照片的边上会看着像弹了个按钮。 */
  const px = first.x + (lx / span) * 15;
  const py = first.y + (ly / span) * 15;
  const tail = curves[curves.length - 1].points;
  const far = Math.hypot(tail[tail.length - 1].x - first.x, tail[tail.length - 1].y - first.y);
  const single = curves.length === 1 && far < 90;
  if (!single) {
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }
  /* 终点：纸飞机，朝最后一段的方向飞。 */
  const last = curves[curves.length - 1].points;
  const end = last[last.length - 1];
  const prev = last[Math.max(0, last.length - 7)];
  const angle = Math.atan2(end.y - prev.y, end.x - prev.x);
  /* 最后一段是垂直下来的（跨行走走廊），飞机跟着往下就成了「钉在框上」。
     这种时候让它从框的右上角飞出去，水平一点。 */
  const vertical = Math.abs(angle) > Math.PI / 3;
  const tilt = vertical ? 0.16 : angle;
  const mx = vertical ? 30 : Math.cos(angle) * 26;
  const my = vertical ? -8 : Math.sin(angle) * 26;
  plane(ctx, end.x + mx, end.y + my, 19, tilt);
  ctx.restore();
}

function drawFrame(ctx, frame, stop, img, index, total, opts = {}) {
  const {x, y, w, h, angle} = frame;
  /* 拼贴和漫游两种版式不要那行站名：参照的两种样子，照片下面都不写字。
     字一加上，重心就从「一页照片」变成「一张表格」。 */
  const showFoot = opts.foot !== false;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((angle * Math.PI) / 180);

  /* 相纸比照片只大一圈：白边太宽像证件照，太窄不像拍立得。 */
  const side = Math.round(w * (showFoot ? 0.055 : 0.042));
  const foot = showFoot ? Math.round(w * 0.27) : side;
  ctx.shadowColor = 'rgba(48,34,18,.26)';
  ctx.shadowBlur = Math.round(w * 0.08);
  ctx.shadowOffsetY = Math.round(w * 0.026);
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const px = -w / 2 + side, py = -h / 2 + side;
  const pw = w - side * 2, ph = h - side - foot;

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();
  if (img) {
    /* cover：宁可裁掉两头，也不要压扁人脸。 */
    const scale = Math.max(pw / img.width, ph / img.height);
    const dw = img.width * scale, dh = img.height * scale;
    ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = 'rgba(60,50,35,.035)';
    ctx.fillRect(px, py, pw, ph);
    placeholder(ctx, px + 1, py + 1, pw - 2, ph - 2);
  }
  ctx.restore();

  /* 白边里两行：站名，下面一行编号和到达时间。
     上一版把它们摊在左下角和右下角，长站名一写就直接压到时间上。 */
  const name = String(stop?.name || '');
  if (showFoot && name) {
    const size = Math.max(12, Math.round(w * 0.074));
    const metaSize = Math.max(9, Math.round(w * 0.055));
    const time = String(stop?.arrive || '').trim();
    const meta = [String(index + 1).padStart(2, '0'), time].filter(Boolean).join(' · ');
    /* 先设字体再量宽 —— 反过来的话，量的是上一段留下的字号（页眉那个 29px），
       六个字会被判成放不下，站名就一个字一行地竖着掉下来。 */
    ctx.fillStyle = '#3b3126';
    ctx.font = `500 ${size}px "Songti SC", "STSong", "PingFang SC", serif`;
    const lines = wrap(ctx, name, pw - 6).slice(0, 2);
    const nameH = lines.length * size * 1.22;
    const blockH = nameH + (meta ? metaSize * 1.7 : 0);
    const top = h / 2 - foot + Math.max(3, (foot - blockH) / 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => ctx.fillText(line, 0, top + i * size * 1.22));
    if (meta) {
      ctx.fillStyle = 'rgba(122,104,78,.78)';
      ctx.font = `500 ${metaSize}px "SF Mono", Menlo, monospace`;
      ctx.fillText(meta, 0, top + nameH + metaSize * 0.5);
    }
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  /* 胶带：只贴在指定那一角，一半压在相纸上、一半在外面。
     贴四角就成了「装裱」，一角的才是随手按上去的。 */
  if (opts.tape) tapeOnFrame(ctx, w, h, opts.tape, index);

  /* 黄标签一半压在框上。只给前几张、且这一趟不超过 9 处 ——
     12 处时框宽 188 和 7 处差不多，靠宽度分不开；但四列排下去，
     头两行的标签会连成一条黄边，把照片压掉一半。 */
  if (opts.tag !== false && index < 6 && total <= 9) {
    /* 跟框宽走，但要有上限：只有一处时框宽 647，按比例算出来的标签
       能有 149——那不是标签，是贴了张便条。 */
    const tag = Math.min(72, Math.max(28, Math.round(w * 0.23)));
    /* 贴哪一边看它在这一行里的位置：行首贴左、行尾贴右，中间的交替。
       光按奇偶分，两站并排时两个标签都挤到中间，像一副扑克牌。 */
    const cols = frame.cols || 1;
    const onRight = cols <= 1 ? true
      : frame.col === 0 ? false
        : frame.col === cols - 1 ? true
          : index % 2 === 0;
    pinTag(ctx, (onRight ? 1 : -1) * (w / 2 - tag * 0.18), -h / 2 + tag * 0.34, index, tag);
  }
  ctx.restore();
}
/* ── 拼贴 / 漫游两种版式共用的小零件 ────────────────────────────── */

/* 一张平整的纸：底色 + 颗粒 + 四角压暗。拼贴版式不露桌面，
   整张画布就是这页纸本身；漫游版式拿它铺牛皮纸底。 */
function paperFlat(ctx, seed, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = grainPattern(ctx);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  const blot = seeded(seed + 17);
  for (let i = 0; i < 7; i += 1) {
    const cx = blot() * W, cy = blot() * H, r = 150 + blot() * 300;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(158,126,80,.06)');
    g.addColorStop(1, 'rgba(158,126,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const vig = ctx.createRadialGradient(W / 2, H * 0.44, H * 0.3, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(150,112,62,0)');
  vig.addColorStop(1, 'rgba(146,106,56,.16)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

/* 胶带：一头贴在相纸边上、一半悬在外面。画在框的坐标系里，
   所以它会跟着照片一起歪，看着像一起按下去的。 */
function tapeOnFrame(ctx, w, h, corner, index = 0) {
  const tw = Math.round(w * 0.38);
  const th = Math.max(15, Math.round(w * 0.088));
  const cx = corner[1] === 'l' ? -w / 2 + tw * 0.3 : w / 2 - tw * 0.3;
  const cy = corner[0] === 't' ? -h / 2 + th * 0.26 : h / 2 - th * 0.26;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((corner[1] === 'l' ? -1 : 1) * (index % 2 ? 9 : 6) * Math.PI) / 180);
  /* 两头不是直角：真胶带撕下来是斜的，直角一眼就假。 */
  ctx.fillStyle = 'rgba(222,203,168,.86)';
  ctx.beginPath();
  ctx.moveTo(-tw / 2, -th / 2);
  ctx.lineTo(tw / 2, -th / 2 + 2.5);
  ctx.lineTo(tw / 2 - 2, th / 2);
  ctx.lineTo(-tw / 2 + 3, th / 2 - 2);
  ctx.closePath();
  ctx.fill();
  /* 几条竖纹：和纸胶带那种一丝丝的质感，纯色块看着像创可贴。 */
  ctx.strokeStyle = 'rgba(168,144,108,.22)';
  ctx.lineWidth = 1.2;
  for (let i = 1; i < 4; i += 1) {
    const px = -tw / 2 + (tw / 4) * i;
    ctx.beginPath();
    ctx.moveTo(px, -th / 2 + 3);
    ctx.lineTo(px + 1.5, th / 2 - 3);
    ctx.stroke();
  }
  ctx.restore();
}

/* 圆形印：两圈虚线 + 两行字。跟日期戳（stamp）不是一回事 ——
   那枚是英文的小圆戳，这枚是「任我行 · 行程记录」的落款印。 */
function inkStamp(ctx, x, y, r, line1, line2) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-9 * Math.PI) / 180);
  ctx.strokeStyle = 'rgba(126,86,52,.5)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(126,86,52,.62)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(r * 0.26)}px "Songti SC", "STSong", serif`;
  ctx.fillText(line1, 0, -r * 0.2);
  ctx.font = `400 ${Math.round(r * 0.23)}px "Songti SC", "STSong", serif`;
  ctx.fillText(line2, 0, r * 0.26);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

/* 便签：一张歪着的小纸，上面一句手写体。头上一截胶带。 */
function noteCard(ctx, x, y, w, text, {h = 140, angle = -2.4, index = 0} = {}) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.shadowColor = 'rgba(48,34,16,.24)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 7;
  ctx.fillStyle = '#fdf8ec';
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 3, -h / 2);
  ctx.lineTo(w / 2, -h / 2 + 4);
  ctx.lineTo(w / 2 - 2, h / 2);
  ctx.lineTo(-w / 2, h / 2 - 3);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.fillStyle = '#4c3c28';
  ctx.font = '400 30px "Songti SC", "STSong", "PingFang SC", serif';
  const lines = wrap(ctx, text, w - 64).slice(0, 3);
  ctx.textAlign = 'center';
  const lh = 42;
  const top = -((lines.length - 1) * lh) / 2;
  lines.forEach((line, i) => ctx.fillText(line, 0, top + i * lh + 10));
  ctx.textAlign = 'start';

  /* 胶带压在便签头顶正中。别复用 tapeOnFrame —— 那个是按「框的角」定位的，
     传进去的是框宽，位置会跑到便签外面去。 */
  ctx.save();
  ctx.translate(-w * 0.18, -h / 2 + 4);
  ctx.rotate((-8 * Math.PI) / 180);
  const tw = Math.round(w * 0.34);
  const th = 30;
  ctx.fillStyle = 'rgba(222,203,168,.88)';
  ctx.beginPath();
  ctx.moveTo(-tw / 2, -th / 2);
  ctx.lineTo(tw / 2, -th / 2 + 3);
  ctx.lineTo(tw / 2 - 3, th / 2);
  ctx.lineTo(-tw / 2 + 2, th / 2 - 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(168,144,108,.22)';
  ctx.lineWidth = 1.1;
  for (let i = 1; i < 4; i += 1) {
    const px = -tw / 2 + (tw / 4) * i;
    ctx.beginPath();
    ctx.moveTo(px, -th / 2 + 3);
    ctx.lineTo(px + 1.6, th / 2 - 3);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

/* 最下面那条说明：一行字躺在半透明的色条里。 */
function bottomStrip(ctx, y, text) {
  const h = 76;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.46)';
  roundRect(ctx, PAD, y, W - PAD * 2, h, h / 2);
  ctx.fill();
  ctx.fillStyle = '#6b5a41';
  ctx.font = '400 27px "PingFang SC", -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, y + h / 2 + 2);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

/* 题图上的大字：优先用写好的那版标题（模型给的，≤20 字），
   没有就只写城市名。不拼「XX这一趟」—— 题图是封面，不是通知，
   多两个字反而像没起好名字。 */
function tripTitle(card) {
  const model = String(state?.result?.xhs?.title || '').trim();
  if (model && model.length <= 20) return model;
  const city = String(card?.city || '').replace(/市$/, '');
  return city || '这一趟';
}

function tripSub(card) {
  const stops = card.stops || [];
  return [card.days ? `${card.days} 天` : '', stops.length ? `${stops.length} 处` : ''].filter(Boolean).join(' · ');
}

/* 日期：起止日大小颠倒的不写区间。老数据里有 endDate 早于 date 的，
   照着拼就是「2026.10.10 - 10.06」，看着像软件算错了。 */
function tripDates(card) {
  const from = String(card.date || '').replace(/-/g, '.');
  const end = String(card.endDate || '');
  if (!end || end <= String(card.date || '')) return from;
  const to = end.replace(/-/g, '.');
  return to.slice(5) !== from.slice(5) ? `${from} - ${to.slice(5)}` : from;
}

/* 一句话的手写体下划线：杂志标题下面那道波浪，比一条直线温和。 */
function squiggle(ctx, x, y, len, rnd) {
  ctx.beginPath();
  const n = Math.max(3, Math.round(len / 28));
  ctx.moveTo(x, y);
  for (let i = 0; i < n; i += 1) {
    const x0 = x + (len / n) * i;
    const x1 = x0 + len / n;
    ctx.quadraticCurveTo((x0 + x1) / 2, y + (i % 2 ? 5 : -5), x1, y);
  }
  ctx.stroke();
}

/* 页眉右上角那架小飞机，慢悠悠往下飞 —— 模板里也有这么一只。 */
function headerPlane(ctx) {
  ctx.save();
  ctx.strokeStyle = 'rgba(120,98,68,.55)';
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  plane(ctx, W - PAD - 34, 196, 24, 0.22);
  ctx.restore();
}

/* ── 版式一：贴进手账（网格 + 路线） ──────────────────────────────
   这是最早那一版，也是默认版：每个站一个框、一排排摆好，站与站之间
   一条虚线走过去，框上贴编号。它最像「一页手账」，也最省照片 ——
   一张照片都没有时，虚线留白还能看出这一趟走了哪几处。 */
function paintLedger(ctx, card, seed, images) {
  paintDesk(ctx);
  paintPaper(ctx, seed);

  /* 页眉：上面一行小字（左「旅行手账」，右年月），下面城市名。
     原样照抄模板那三块的排法 —— 大标题压不住整张纸，图就散。 */
  ctx.fillStyle = MUTED;
  ctx.font = '400 24px "SF Mono", Menlo, monospace';
  ctx.letterSpacing = '5px';
  ctx.fillText('TRAVEL NOTES', PAD, 132);
  const stampLabel = String(card.date || '').slice(5).replace('-', '.');
  ctx.textAlign = 'right';
  ctx.fillText(String(card.date || '').replace(/-/g, '.'), W - PAD, 132);
  ctx.textAlign = 'start';
  ctx.letterSpacing = '0px';

  ctx.fillStyle = INK;
  ctx.font = '600 80px "Songti SC", "STSong", "PingFang SC", serif';
  const title = card.city || '这一趟';
  ctx.fillText(title, PAD, 234);
  const titleW = ctx.measureText(title).width;

  ctx.strokeStyle = 'rgba(126,104,72,.42)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  squiggle(ctx, PAD, 262, Math.min(titleW, W - PAD * 2 - 120), seeded(seed + 5));

  ctx.fillStyle = '#6b6154';
  ctx.font = '400 29px "PingFang SC", -apple-system, sans-serif';
  /* 日期上一行已经有了，这里换成星期：同一天写的日期重复两遍等于没写。 */
  const when = card.days > 1 ? `${card.days} 天` : card.days === 1 ? card.daily?.[0]?.weekday : '';
  const sub = [when, `${card.stops.length} 处`, kmText(card.km)].filter(Boolean).join(' · ');
  ctx.fillText(sub, PAD, 318);

  ctx.strokeStyle = 'rgba(126,104,72,.34)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([9, 9]);
  ctx.beginPath();
  ctx.moveTo(PAD, 362);
  ctx.lineTo(W - PAD, 362);
  ctx.stroke();
  ctx.setLineDash([]);
  headerPlane(ctx);

  /* 一个站一个框。照片按 frames 里的分配贴，空着的画虚线留白。
     加载是并行的：一屏七八张图串行等，人会觉得「卡住了」。 */
  const stops = card.stops || [];
  const area = {x: PAD, y: FRAME_TOP, w: W - PAD * 2, h: FRAME_BOTTOM - FRAME_TOP};
  const frames = frameGrid(stops.length, area);
  frames.forEach((frame, index) => drawFrame(ctx, frame, stops[index], images[index], index, frames.length));
  /* 线画在框上面。网格布局里两张照片之间的缝只有三四十像素，线藏在框背后
     就只剩几个点，看着根本没有线 —— 压在上面虽然盖住一点照片，但路是连的。 */
  routeLines(ctx, frames);
  routeMarks(ctx, frames);

  /* 空隙里的星星和点点。位置是算出来的，压在框上就一个都不放。 */
  const slots = doodleSlots(frames, {x: area.x, y: area.y - 18, w: area.w, h: area.h + 30}, 6, seed + 12);
  ctx.save();
  ctx.strokeStyle = 'rgba(120,98,68,.40)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  const rnd = seeded(seed + 77);
  slots.forEach((slot, index) => {
    if (index % 3 === 0) sparkle(ctx, slot.x, slot.y, slot.r * 1.12);
    else if (index % 3 === 1) dots(ctx, slot.x, slot.y, slot.r, rnd);
    else sparkle(ctx, slot.x, slot.y, slot.r * 0.92);
  });
  ctx.restore();

  /* 摆不下的那几处要说一句 —— 悄悄少画比多画一行字更糟。 */
  let cursor = FRAME_BOTTOM + 54;
  const overflow = frameOverflow(stops.length);
  if (overflow) {
    ctx.fillStyle = MUTED;
    ctx.font = '400 23px "PingFang SC", sans-serif';
    ctx.fillText(`还有 ${overflow} 处没画进来`, PAD, cursor);
    cursor += 46;
  }

  /* 一句话：用户写的那句感受优先；没写就用模型的标题。
     右边要给日期戳留位置，所以不铺满整宽。 */
  const line = ($('[data-story-feeling]').value || '').trim() || state.result?.xhs?.title || '';
  if (line) {
    ctx.fillStyle = INK;
    ctx.font = '400 37px "Songti SC", "STSong", "PingFang SC", serif';
    const lines = wrap(ctx, line, W - PAD * 2 - 190).slice(0, 2);
    lines.forEach((text, index) => ctx.fillText(text, PAD, cursor + index * 48));
    cursor += (lines.length - 1) * 48;
  }

  /* 落款和日期戳挤在最后一行：左边签名，右边盖一枚当天的戳。 */
  ctx.fillStyle = 'rgba(140,120,92,.9)';
  ctx.font = '400 22px "SF Mono", Menlo, monospace';
  ctx.letterSpacing = '3px';
  ctx.fillText('任我行 · 行程记录', PAD, H - 96);
  ctx.letterSpacing = '0px';
  if (stampLabel) stamp(ctx, W - PAD - 56, H - 132, 56, stampLabel);
}

/* ── 版式二：拼贴（左一张大图，右一列小图） ──────────────────────── */
function paintCollage(ctx, card, seed, images) {
  paperFlat(ctx, seed, '#f8f1e1');

  /* 页眉三行居中：大字、一行小字、一枚日期药丸。参照的那张就是这个
     结构，多一行就散。字号按「两行也压得住」定 —— 标题超过 9 个字。 */
  const title = tripTitle(card);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7c4a22';
  ctx.font = '600 92px "Songti SC", "STSong", "PingFang SC", serif';
  const lines = wrap(ctx, title, W - PAD * 2).slice(0, 2);
  const lh = 108;
  const firstBaseline = lines.length > 1 ? 178 : 216;
  lines.forEach((line, i) => ctx.fillText(line, W / 2, firstBaseline + i * lh));

  /* 天数·处数只在底条上写一次 —— 上下各写一遍，像同一句话说了两遍。 */
  const subY = firstBaseline + (lines.length - 1) * lh + 54;

  const dates = tripDates(card);
  if (dates) {
    ctx.font = '500 23px "SF Mono", Menlo, monospace';
    const pillW = ctx.measureText(dates).width + 60;
    const pillY = subY + 28;
    const pillH = 46;
    ctx.fillStyle = 'rgba(140,98,54,.92)';
    roundRect(ctx, W / 2 - pillW / 2, pillY, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = '#fdf6e8';
    ctx.textBaseline = 'middle';
    ctx.fillText(dates, W / 2, pillY + pillH / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.textAlign = 'start';

  /* 框区：左栏一张大图，底下一张便签；右栏小图填满整高。 */
  const stops = card.stops || [];
  const area = {x: PAD, y: 470, w: W - PAD * 2, h: 660};
  /* 便签上只写他自己写的那句话。以前没写就填「走过 N 处」，
     可底条上已经有「N 处」了，同一件事说两遍；所以没写就不贴便签，
     大图顺势长高，把左下那块地方吃掉。 */
  const feeling = ($('[data-story-feeling]').value || '').trim();
  const frames = heroFrames(stops.length, area, feeling ? {noteSpace: 190} : {fill: true});
  /* 六处以上右栏排不下、退回网格：网格不写字就成了九宫格相册，
     分不清哪张是哪站，所以退回网格时把站名和编号还回来。 */
  const grid = frames[0]?.shape === 'grid';
  frames.forEach((frame, index) => drawFrame(ctx, frame, stops[index], images[index], index, frames.length, {
    foot: grid,
    tag: grid,
    /* 大图贴左上角，第一张小图贴右上角，其余不贴 —— 全贴就成了花边。 */
    tape: grid ? '' : (frame.shape === 'hero' ? 'tl' : (index === 1 ? 'tr' : ''))
  }));

  const overflow = frameOverflow(stops.length);
  if (overflow) {
    ctx.fillStyle = MUTED;
    ctx.font = '400 23px "PingFang SC", sans-serif';
    ctx.fillText(`还有 ${overflow} 处没画进来`, PAD, area.y + area.h + 34);
  }

  /* 便签压在左栏下方 —— 大图底下那块空白，正好放他自己写的那句话。 */
  if (feeling) {
    const noteY = area.y + (frames[0]?.h || 0) + 36;
    noteCard(ctx, PAD, noteY, 340, feeling, {h: 148, angle: -2.2, index: 1});
  }

  inkStamp(ctx, W - PAD - 62, 1196, 56, '任我行', '行程记录');
  bottomStrip(ctx, 1268, [tripSub(card), kmText(card.km)].filter(Boolean).join(' · '));
}

/* ── 版式三：漫游（牛皮纸上一张张散着贴，虚线箭头连着） ───────────── */
function paintWander(ctx, card, seed, images) {
  /* 底：牛皮纸 + 两张错开的纸边。参照那张是「几张纸随手叠在一起」，
     只有一张整齐的白纸就没有那种翻手账的手感了。 */
  paperFlat(ctx, seed, '#c3aa85');
  const stack = [
    {dx: -34, dy: 24, a: -3.2, c: '#eee2c7'},
    {dx: 26, dy: -18, a: 2.2, c: '#f4ead2'}
  ];
  for (const sheet of stack) {
    ctx.save();
    ctx.translate(W / 2 + sheet.dx, H / 2 + sheet.dy);
    ctx.rotate((sheet.a * Math.PI) / 180);
    ctx.shadowColor = 'rgba(46,32,14,.35)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = sheet.c;
    tornPath(ctx, -W / 2 + 74, -H / 2 + 66, W - 148, H - 132, seeded(seed + sheet.dx + 500));
    ctx.fill();
    ctx.restore();
  }

  /* 主纸：正张歪 1 度。所有内容都在这个坐标系里画。 */
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate((-1.1 * Math.PI) / 180);
  ctx.translate(-W / 2, -H / 2);
  ctx.shadowColor = 'rgba(46,32,14,.42)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#fbf6e9';
  tornPath(ctx, 74, 66, W - 148, H - 132, seeded(seed + 77));
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.save();
  tornPath(ctx, 74, 66, W - 148, H - 132, seeded(seed + 77));
  ctx.clip();
  ctx.fillStyle = grainPattern(ctx);
  ctx.globalAlpha = 0.45;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  ctx.restore();

  /* 右上角日期条：参照那张是把日期贴在最上面，标题才有地方铺开。 */
  const dates = tripDates(card);
  if (dates) {
    ctx.font = '500 24px "SF Mono", Menlo, monospace';
    const tabW = ctx.measureText(dates).width + 56;
    const tabX = W - PAD - tabW;
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.beginPath();
    ctx.moveTo(tabX, 92);
    ctx.lineTo(tabX + tabW, 88);
    ctx.lineTo(tabX + tabW - 2, 148);
    ctx.lineTo(tabX + 2, 152);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4a3f31';
    ctx.textAlign = 'center';
    ctx.fillText(dates, tabX + tabW / 2, 128);
  }
  ctx.textAlign = 'start';

  /* 标题：大宋体、贴左边。参照那张的字占满整宽才压得住下面一堆照片。 */
  ctx.fillStyle = '#241f1b';
  ctx.font = '700 104px "Songti SC", "STSong", "PingFang SC", serif';
  const title = tripTitle(card);
  let titleSize = 104;
  while (ctx.measureText(title).width > W - PAD * 2 && titleSize > 56) {
    titleSize -= 6;
    ctx.font = `700 ${titleSize}px "Songti SC", "STSong", "PingFang SC", serif`;
  }
  ctx.fillText(title, PAD, 306);

  /* 天数·处数不在这写第二遍 —— 底条上已经有了。 */
  const stops = card.stops || [];
  const area = {x: PAD, y: 428, w: W - PAD * 2, h: 640};
  const frames = scatterFrames(stops.length, area);
  const grid = frames[0]?.shape === 'grid';
  frames.forEach((frame, index) => drawFrame(ctx, frame, stops[index], images[index], index, frames.length, {
    foot: grid,
    tag: grid,
    tape: grid ? '' : (frame.tape || '')
  }));

  /* 站与站之间补一笔虚线箭头。画在框之后：箭头要压在相纸边上，
     藏在框背后就只剩几粒点。退回网格时不画 —— 网格本来就是一行行排好的，
     再说「下一站在哪」是画蛇添足，弧线还会从照片上穿过去。 */
  const curves = grid ? [] : bowCurves(frames, area, 1);
  if (curves.length) {
    ctx.save();
    ctx.strokeStyle = 'rgba(126,104,72,.62)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([9, 10]);
    for (const curve of curves) strokeRoute(ctx, curve.points);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(126,104,72,.72)';
    for (const curve of curves) {
      const pts = curve.points;
      const end = pts[pts.length - 1];
      const prev = pts[Math.max(0, pts.length - 6)];
      const angle = Math.atan2(end.y - prev.y, end.x - prev.x);
      ctx.save();
      ctx.translate(end.x, end.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(-16, -8);
      ctx.lineTo(0, 0);
      ctx.lineTo(-16, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  const overflow = frameOverflow(stops.length);
  if (overflow) {
    ctx.fillStyle = MUTED;
    ctx.font = '400 23px "PingFang SC", sans-serif';
    ctx.fillText(`还有 ${overflow} 处没画进来`, PAD, 1082);
  }

  /* 便签 + 落款印：压在照片下面的那条空当里。 */
  const feeling = ($('[data-story-feeling]').value || '').trim();
  if (feeling) noteCard(ctx, PAD, 1096, 372, feeling, {h: 136, angle: 2.0, index: 0});
  inkStamp(ctx, W - PAD - 66, 1168, 58, '任我行', '行程记录');

  bottomStrip(ctx, 1256, [
    stops.length ? `${stops.length} 个瞬间` : '',
    card.days ? `${card.days} 天` : '',
    kmText(card.km)
  ].filter(Boolean).join(' · '));

  ctx.restore();
}

/* 三种版式：手账（网格+路线）、拼贴（一大一小）、漫游（散贴+箭头）。
   用户在图那一页上选，选完就按那一版重画一遍 —— 同一趟数据，三种摆法。 */
function setImagePanel(open) {
  $('[data-story-image-panel]').hidden=!open;
  for (const selector of ['.story-head','.story-body','.story-foot']) $(selector).inert=open;
}

function leaveImage() {
  if (!state) return;
  state.imageVersion++;
  state.imageController?.abort();
  setImagePanel(false);
  state.imageFrom?.focus({preventScroll:true});
}

async function paintImage() {
  const session=state, card=session?.card;
  if (!card?.stops.length) return;
  const canvas=$('[data-story-canvas]'), panel=$('[data-story-image-panel]');
  const status=$('[data-story-image-status]'), retry=$('[data-story-image-retry]'), save=$('[data-story-download]');
  session.imageController?.abort();
  const controller=session.imageController=new AbortController();
  const version=++session.imageVersion;
  if(panel.hidden){
    session.imageFrom=document.activeElement;
    setImagePanel(true);
    $('[data-story-back]').focus({preventScroll:true});
  }
  status.textContent='正在排版…'; retry.hidden=true;
  canvas.hidden=true; save.disabled=true; save.textContent='保存图片';
  paintTemplateTabs();
  try{
    const images=await Promise.all(session.frames.map(key=>loadSrc(srcOf(key),controller.signal)));
    if(!isCurrent(session)||version!==session.imageVersion)return;
    const ctx=canvas.getContext('2d'),seed=seedOf(card);
    ctx.clearRect(0,0,W,H);
    if(session.template==='collage')paintCollage(ctx,card,seed,images);
    else if(session.template==='wander')paintWander(ctx,card,seed,images);
    else paintLedger(ctx,card,seed,images);
    const missing=session.frames.filter((key,i)=>key&&!images[i]).length;
    status.textContent=missing?`${missing} 张照片未能读取，图中已留白。`:'';
    retry.hidden=!missing;
    save.textContent=missing?'保存留白版':'保存图片';
    canvas.hidden=false; save.disabled=false;
  }catch(error){
    if(!isCurrent(session)||version!==session.imageVersion)return;
    status.textContent='图片预览未生成，请重试。';retry.hidden=false;
  }
}

function paintTemplateTabs() {
  const current = state?.template === 'collage' || state?.template === 'wander' ? state.template : 'ledger';
  for (const button of dialog.querySelectorAll('[data-story-template]')) {
    button.tabIndex=button.dataset.storyTemplate===current?0:-1;
    button.classList.toggle('is-on', button.dataset.storyTemplate === current);
    button.setAttribute('aria-selected', button.dataset.storyTemplate === current ? 'true' : 'false');
  }
}

async function download() {
  const canvas = $('[data-story-canvas]');
  const session = state;
  const version = session?.imageVersion;
  let blob;
  try{blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));}catch{}
  if (!session || !isCurrent(session) || version !== session.imageVersion) return;
  if(!blob){$('[data-story-image-status]').textContent='图片未能导出，请再试一次。';return;}
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = [session.card.city || '这一趟',session.card.date].filter(Boolean).join('-')+'.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function onClick(event) {
  const target = event.target;
  if (target.closest('[data-story-close]')) { dialog.close(); return; }
  if (target.closest('[data-story-run]')) { run(); return; }
  if (target.closest('[data-story-tab="xhs"]')) { if (state) { state.tab = 'xhs'; paintResult(); } return; }
  if (target.closest('[data-story-tab="moment"]')) { if (state) { state.tab = 'moment'; paintResult(); } return; }
  if (target.closest('[data-story-copy]')) { copy(); return; }
  /* 出图不要求先有文案：有人只想存张图。没写文案时图上就少那一句。 */
  if (target.closest('[data-story-image]')) { if (state?.card) void paintImage(); return; }
  if (target.closest('[data-story-back]')) { leaveImage(); return; }
  if (target.closest('[data-story-image-retry]')) { void paintImage(); return; }
  const tpl = target.closest('[data-story-template]');
  if (tpl) {
    if (!state?.card) return;
    state.template = tpl.dataset.storyTemplate;
    void paintImage();
    return;
  }
  if (target.closest('[data-story-download]')) { download(); return; }
  if (target.closest('[data-story-amap]')) { if (state) useAmap(); return; }
  if (target.closest('[data-story-preview]')) { if (state?.card) void paintImage(); return; }
  const frame = target.closest('[data-story-frame]');
  if (frame) {
    if (!state) return;
    const index = Number(frame.dataset.storyFrame);
    const filled=Boolean(state.frames[index]);
    state.frames[index]=null;
    state.photoTarget=index;
    state.photoNote=filled?'':`为「${state.card.stops[index].name}」挑一张照片。`;
    paintFrames();
    paintPhotos();
    paintPhotoNote();
    $(`[data-story-frame="${index}"]`)?.focus({preventScroll:true});
    return;
  }
  const photo = target.closest('[data-story-photo]');
  if (photo) {
    if (!state) return;
    const key=photo.dataset.storyPhoto;
    assign(key);
    paintFrames();
    paintPhotos();
    paintPhotoNote();
    [...dialog.querySelectorAll('[data-story-photo]')].find(item=>item.dataset.storyPhoto===key)?.focus({preventScroll:true});
    return;
  }
}

/* 入口在 app.js 的 bindPlanBook：那里先撕票（和进详情同一套纸的动效），
   撕到出画那一刻才叫我。票根是动态渲染的，绑在那儿才有 #trips-list / #trips-now 两份。
   别在这里再挂一个 document 监听 —— 两边都响，一次点击会开两次。 */
