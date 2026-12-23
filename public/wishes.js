import {uiIcon} from './navigation.js';
/* 灵感 · 想去的地方
   这一页只做一件事：接住「看到了、想去、但今天排不进去」的那一下。
   它不生成内容、不做推荐 —— 那是别人的资产；这里攒的是自己的念头。

   收录口有两处，同一套手感：
   - 地点搜索的详情面板（source=search）、灵感页右下角那一枚圆里的「＋ 存一个」
     （source=manual）：先弹一层纸，让人顺手补一句为什么想去（collectWish）。

   印记里那一站那枚「加入灵感」不往这儿收 —— 它进的是灵感页那一池素材卡
   （见 inspiration-shelf.js）。两者的差别是：那边是「看到一处、先收着」，
   这边是「自己说了要去」；混在一起，池子和清单就成了同一件事。

   这一块一条都没有的时候整块不出现（见 render）—— 它是「已经存下的堆在这儿」，
   不是一张等人来填的空表。顶上那枚「＋ 存一个」因此挪进了右下角那一枚圆：
   入口不能长在一块可能不存在的地方。

   排进行程的会自动挪到下面折叠区，去过的整条移出（服务端算，见 lib/wishes.js）。
   暂时选入或移出本次安排，不会改动收藏。只有明确点删除才会移除。
   所以这个文件只负责画和写，不判断「算不算去过」。
*/
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const api = async (url, options) => {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || '请求没有完成，请稍后再试');
  return data;
};
const json = body => ({method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});

let data = null, loading = null, listBusy = false;
/* 现在看的是「本地灵感」还是「线上灵感」那一屏。那枚「删掉……挑的」按它分边：
   删哪一边的库存，跟着眼前这一屏走，不是另开一处让人再选一遍。 */
let shelf = 'local';
const SHELF_NAME = {local: '本地灵感', online: '线上灵感'};
/* 按钮上只用「本地 / 线上的」：它就在「想去的地方」这一行上，上面两颗切换写着
   「本地灵感 / 线上灵感」，多带那两个字既不会更清楚，还会在 320 上把
   「＋ 存一个」挤到第二行去。完整说法留给确认框。 */
const SHELF_SHORT = {local: '本地的', online: '线上的'};

/* 删东西要点两下：第一下只把字换成「再点一下」，四下之内不再点就自己复原。
   原来走 window.confirm —— 有些内嵌浏览器里它直接返回 false，按下去像没反应；
   而这枚字只有 11px、一行高，手机上本来就点不准，先点一下看到字变了才知道点到了。 */
let purgeArmed = false, purgeTimer = null;
/* 单条「删掉」同样两下。记着是谁被点开了，换一条时先把上一条的字还回去。 */
let dropArmed = null, dropTimer = null;

export function setWishShelf(name) {
  const next = name === 'online' ? 'online' : 'local';
  if (next === shelf) return;
  shelf = next;
  purgeArmed = false;
  clearTimeout(purgeTimer);
  paintPurge();
}

/* 这一边从卡组存进来的，还有几条没排进日程。
   只数 open：已经排进日程的收在下面折叠区，那批归行程管，这里不碰。 */
const shelfRows = () => (data?.open || []).filter(item => item.shelf === shelf);

/* 一枚按钮，字跟着边和条数走：空着就收起来 —— 一枚写着「0 处」的删按钮，只会让人以为按坏了。 */
function paintPurge() {
  const button = document.getElementById('wish-purge');
  if (!button) return;
  const mine = shelfRows().length;
  button.hidden = !mine;
  /* 删成功时它被 disable 过；这枚按钮不在列表里、不会被重画，
     不在这里恢复的话，它下次重新出现就是一枚点不动的死按钮。 */
  button.disabled = false;
  button.classList.toggle('is-armed', purgeArmed && mine > 0);
  button.textContent = purgeArmed
    ? `再点一下，删这 ${mine} 处`
    : `删掉${SHELF_SHORT[shelf]} ${mine} 处`;
  button.setAttribute('aria-label', purgeArmed
    ? `再点一下确认，删掉${SHELF_NAME[shelf]}里挑的 ${mine} 处，另一边的会留着`
    : `删掉${SHELF_NAME[shelf]}里挑的 ${mine} 处，另一边的会留着`);
}

function summaryLine() {
  if (!data) return '';
  /* 这块只在「有东西堆着」的时候才出现，条数下面的清单一眼就数得出来，
     右边那枚「删掉线上的 2 处」也已经带着数了 —— 标题行再报一遍
     「3 处」，一屏就有三个说得差不多的数字。
     只留一句别处没有的：最久放了几天（那是个别条目里看不出来的账）。 */
  const oldest = data.open.reduce((max, item) => Math.max(max, item.days || 0), 0);
  return oldest >= 2 ? `最久放了 ${oldest} 天` : '';
}

function itemHtml(item, {planned = false} = {}) {
  const where = [item.city, item.address && !item.address.includes(item.city || '\u0000') ? item.address : ''].filter(Boolean).join(' · ');
  const reason = item.reason ? `<p class="wish-reason">${esc(item.reason)}</p>` : '';
  /* 没排进日程的那些不再标「今天存的 / 昨天存的」—— 列表本来就是按时间倒序，
     每一条都写一遍等于把顺序抄在纸上。排进日程的仍写「排进 11-19」：那是去向，不是时间戳。 */
  const foot = planned
    ? `<span class="wish-state">排进 ${esc(shortDate(item.plannedDate))}</span>`
    : '';
  const acts = planned ? '' : `<span class="wish-acts">
    <button type="button" data-wish-pick="${esc(item.id)}" aria-pressed="false">选入这次</button>
    <button type="button" data-wish-drop="${esc(item.id)}">删掉</button></span>`;
  return `<article class="wish-item${planned ? ' is-planned' : ''}" data-wish="${esc(item.id)}">
      <p class="wish-line"><b class="wish-name">${esc(item.name)}</b>${where ? `<span class="wish-where">${esc(where)}</span>` : ''}</p>
      ${reason}
      ${foot || acts ? `<p class="wish-foot"><span class="wish-meta">${foot}</span>${acts}</p>` : ''}
    </article>`;
}

function shortDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  return m ? `${Number(m[2])} 月 ${Number(m[3])} 日` : '';
}

// 同一条收藏可以反复选入。只改按钮，不重建列表，保留原焦点。
let picks = new Set();
export function syncWishPicks(ids = picks) {
  picks = new Set(ids);
  document.querySelectorAll('#wish-list [data-wish-pick]').forEach(button => {
    const picked = picks.has(button.dataset.wishPick);
    button.setAttribute('aria-pressed', String(picked));
    button.textContent = picked ? '已选入 · 移出' : '选入这次';
  });
  const view = document.getElementById('wish-selection');
  if (view) {
    view.hidden = !picks.size;
    view.textContent = `查看待加入的 ${picks.size} 处`;
  }
}

function render() {
  const list = document.getElementById('wish-list');
  if (!list || !data) return;
  const plannedBox = document.getElementById('wish-planned');
  const note = document.getElementById('wish-note');
  const end = document.getElementById('wish-end');
  const summary = document.getElementById('wish-summary');
  if (summary) summary.textContent = summaryLine();
  list.innerHTML = data.open.map(item => itemHtml(item)).join('');
  syncWishPicks();
  window.dispatchEvent(new CustomEvent('inspiration-wishes-loaded', {detail: {open: data.open}}));
  /* 一条都没有就整块收起来：这一块是「已经存下的堆在这儿」，不是一张等着被填的空表。
     顶上那行标题、那句说明、还有一枚删按钮，空着的时候全是空转。 */
  const has = data.open.length > 0 || data.planned.length > 0;
  const block = list.closest('.wish-block');
  if (block) block.hidden = !has;
  if (end) end.hidden = !has;
  if (plannedBox) {
    plannedBox.hidden = !data.planned.length;
    const label = document.getElementById('wish-planned-label');
    if (label) label.textContent = `已经排进日程 · ${data.planned.length}`;
    const inner = document.getElementById('wish-planned-list');
    if (inner) inner.innerHTML = data.planned.map(item => itemHtml(item, {planned: true})).join('');
  }
  /* 去过的不占位置，但要让人知道它们去哪了 —— 不然会以为记录被吞了。 */
  if (note) {
    note.hidden = !data.visited;
    note.textContent = data.visited ? `另有 ${data.visited} 处已经去过，收在「出行者印记」里。` : '';
  }
  if (end) end.hidden = !has;
  paintPurge();
}

export function applyWishes(next) {
  if (!Array.isArray(next?.open) || !Array.isArray(next?.planned)) return;
  loading = null;
  data = next;
  render();
}

export async function mountInspiration() {
  try {
    loading = loading || api('/api/wishes');
    const request = loading;
    const result = await request;
    if (request === loading) applyWishes(result);
  } catch (error) {
    /* 读不到就什么都不长 —— 这一块本来就是「有东西才出现」，
       读失败时说一句就够，不必撑一张写着「读取失败」的纸。 */
    toast(error.message, 'fail');
    loading = null;
  }
}

/* 一处收录口共用的一层纸。预填的字段来自别处（地点搜索的行、印记里的站），
   人只需要补一句为什么想去 —— 别的都能从那边带过来。 */
let dialogEl = null;
function dialog(payload = {}, onSaved) {
  if (!dialogEl) {
    dialogEl = document.createElement('dialog');
    dialogEl.className = 'wish-dialog';
    dialogEl.setAttribute('aria-labelledby', 'wish-dialog-title');
    document.body.append(dialogEl);
    dialogEl.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-wish-cancel')) { dialogEl.close(); return; }
    });
  }
  const editing = Boolean(payload.id);
  dialogEl.dataset.id = payload.id || '';
  dialogEl.innerHTML = `<form class="wish-form" method="dialog">
      <header class="wish-form-head">
        <h2 id="wish-dialog-title">${editing ? '改这一处' : '存一个想去的地方'}</h2>
      </header>
      <label class="wish-field"><span>去哪儿</span><input name="name" maxlength="80" required value="${esc(payload.name || '')}" placeholder="店名、景点名，或一句话"></label>
      <label class="wish-field is-half"><span>哪座城</span><input name="city" maxlength="40" value="${esc(payload.city || '')}" placeholder="选填"></label>
      <label class="wish-field"><span>为什么想去</span><textarea name="reason" rows="2" maxlength="200" placeholder="谁说的、在哪看到的、想到什么">${esc(payload.reason || '')}</textarea></label>
      <p class="wish-form-note">这句话一年后比地名有用。可以空着，以后再补。</p>
      <div class="wish-form-foot">
        <button type="button" data-wish-cancel>先不存</button>
        <button type="submit" class="wish-save" data-wish-save>${editing ? '改好了' : '存下'}</button>
      </div>
      <p class="wish-form-status" role="status"></p>
    </form>`;
  dialogEl.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    save(event.currentTarget.querySelector('[data-wish-save]'), onSaved);
  });
  dialogEl.dataset.payload = JSON.stringify({
    placeId: payload.placeId || '',
    location: payload.location || '',
    address: payload.address || '',
    category: payload.category || '',
    source: payload.source || 'manual'
  });
  if (!dialogEl.open) dialogEl.showModal();
  const first = dialogEl.querySelector('input[name="name"]');
  if (first) { first.focus(); if (payload.name) first.setSelectionRange(first.value.length, first.value.length); }
}

async function save(button, onSaved) {
  if (button.disabled) return;
  const form = button.closest('form');
  const status = form.querySelector('.wish-form-status');
  const values = Object.fromEntries(new FormData(form));
  const extra = JSON.parse(dialogEl.dataset.payload || '{}');
  const id = dialogEl.dataset.id;
  button.disabled = true;
  if (status) status.textContent = '';
  try {
    const body = {...extra, ...values};
    data = id
      ? await api('/api/wishes/' + id, {...json({name: body.name, city: body.city, reason: body.reason}), method: 'PUT'})
      : await api('/api/wishes', json(body));
    if (form.isConnected && dialogEl.open) {
      dialogEl.close();
      onSaved?.();
    }
    applyWishes(data);
    if (!id && data.existed) toast('已经存过这处地点了','ok');
    /* 从搜索或印记里收进来的，人此刻不在灵感页 —— 得给个回执，
       否则点完对话框一关，什么也没发生的样子。
       从这一页那一枚圆里写的也一样：那块「想去的地方」原本不出现，
       存完才在下边长出来，不说一句会以为没存上。 */
    else if (!id) toast(`存下「${body.name}」`,'ok');
  } catch (error) {
    if (status) { status.textContent = error.message; status.classList.add('is-error'); }
  } finally {
    button.disabled = false;
  }
}

export function collectWish(payload, onSaved) { dialog(payload, onSaved); }

/* 页面上那一下轻提示：不打断、不弹窗，自己走。
   原来只有一句话、只有一种长相 —— 「存下了」和「没存下」看起来一模一样，
   而且错误比成功消失得更快，人还没读明白就没影了。
   现在按结果分三档：ok（勾）/ warn（叹号）/ fail（叉），图标、底色、停留时长都跟着变。
   toast(text, true) 是旧写法（warn），继续认，别的地方不用改。 */
const TOAST_ICON = {
  ok: uiIcon('ok'),
  warn: uiIcon('warning'),
  fail: uiIcon('close'),
};
/* 成功一句话就够；出错要让人读得完，多停一会儿。 */
const TOAST_MS = { ok: 1900, warn: 2600, fail: 3400, plain: 2400 };
let toastEl = null, toastTimer = null;
function toastHide() { if (toastEl) toastEl.classList.remove('is-on'); }
/* opts.onTap：这一下不只表示「知道了」，还能顺手做一件事
   —— 比如把刚删掉的那样东西放回来。没给就照常关掉。 */
export function toast(text, type, opts) {
  const kind = type === true ? 'warn' : type === 'ok' || type === 'warn' || type === 'fail' ? type : 'plain';
  if (!toastEl) {
    toastEl = document.createElement('p');
    toastEl.className = 'wish-toast';
    /* 图标只从上面那几张常量里取，文字一律走 textContent —— 提示里常带地名和用户输入。 */
    toastEl.innerHTML = '<span class="wt-icon" aria-hidden="true"></span><span class="wt-text"></span>';
    document.body.append(toastEl);
  }
  const onTap = typeof opts?.onTap === 'function' ? opts.onTap : null;
  /* 用 onclick 赋值而不是 addEventListener：一条紧接一条的时候不会越挂越多。 */
  /* 打开的 dialog 在 top layer，且页面其余部分是 inert：提示留在 body 里会被它整个盖住，
     点也点不到（准备清单里删掉一样东西，那句「点一下放回来」就点不了）。
     有弹窗就挂进弹窗里，没有就回 body —— 两边都要能放。 */
  const host = document.querySelector('dialog[open]') || document.body;
  if (toastEl.parentElement !== host) host.append(toastEl);
  toastEl.onclick = onTap || toastHide;
  toastEl.classList.toggle('is-tappable', Boolean(onTap));
  toastEl.querySelector('.wt-icon').innerHTML = TOAST_ICON[kind] || '';
  toastEl.querySelector('.wt-text').textContent = text;
  toastEl.dataset.kind = kind;
  /* 出错是「有事发生了」，念给读屏听；其余只是状态。 */
  toastEl.setAttribute('role', kind === 'fail' ? 'alert' : 'status');
  toastEl.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(toastHide, TOAST_MS[kind]);
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  /* 别处的收录口只带数据、不带逻辑：目前只剩地点搜索的详情面板那一处。
     它先弹一层纸（人正看着详情，补一句很顺手）。
     印记里那一站不走这里 —— 它收进的是灵感页的素材卡，见 inspiration-shelf.js。 */
  if (button.hasAttribute('data-wish-collect')) {
    const payload = {
      name: button.dataset.wishName || '',
      city: button.dataset.wishCity || '',
      address: button.dataset.wishAddress || '',
      placeId: button.dataset.wishPlaceId || '',
      location: button.dataset.wishLocation || '',
      category: button.dataset.wishCategory || '',
      source: button.dataset.wishSource || 'manual'
    };
    collectWish(payload);
    return;
  }
  /* 一次清掉这一边从卡组挑的。分边删是为了不误伤另一本账：
     在线上划的往往是「顺手多划了几张」，本地的那些是自己一条条贴进来的。
     先问一句条数，再说清另一边的和已经排进日程的不动 —— 这类动作最怕删完了才知道删了什么。 */
  if (button.hasAttribute('data-wish-purge')) {
    const rows = shelfRows();
    if (!rows.length) return;
    if (!purgeArmed) {
      purgeArmed = true;
      paintPurge();
      clearTimeout(purgeTimer);
      purgeTimer = setTimeout(() => { purgeArmed = false; paintPurge(); }, 4000);
      return;
    }
    purgeArmed = false;
    clearTimeout(purgeTimer);
    const mine = SHELF_NAME[shelf];
    const count = rows.length;
    button.disabled = true;
    try {
      data = await api('/api/wishes?shelf=' + shelf, {method: 'DELETE'});
      applyWishes(data);
      toast(`删掉了${mine}里挑的 ${count} 处`,'ok');
    } catch (error) {
      button.disabled = false;
      paintPurge();
      toast(error.message, 'fail');
    }
    return;
  }
  if (button.hasAttribute('data-wish-pick')) {
    const item = data?.open.find(row => row.id === button.dataset.wishPick);
    if (item) window.dispatchEvent(new CustomEvent('inspiration-wish-pick', {detail: {item}}));
    return;
  }
  if (button.hasAttribute('data-wish-drop')) {
    const id = button.dataset.wishDrop;
    const item = (data?.open || []).find(x => x.id === id);
    if (!item) return;
    if (!dropArmed || dropArmed.id !== id) {
      /* 换一条之前，先把上一条的字还回去 —— 不然它会一直停在「再点一下」。 */
      if (dropArmed) {
        dropArmed.button.textContent = '删掉';
        dropArmed.button.classList.remove('is-armed');
      }
      clearTimeout(dropTimer);
      button.textContent = '再点一下';
      button.classList.add('is-armed');
      dropArmed = {button, id};
      dropTimer = setTimeout(() => {
        if (!dropArmed || dropArmed.id !== id) return;
        dropArmed.button.textContent = '删掉';
        dropArmed.button.classList.remove('is-armed');
        dropArmed = null;
      }, 4000);
      return;
    }
    clearTimeout(dropTimer);
    dropArmed = null;
    button.disabled = true;
    try {
      data = await api('/api/wishes/' + id, {method: 'DELETE'});
      applyWishes(data);
    }
    catch (error) { button.disabled = false; toast(error.message, 'fail'); }
  }
});
