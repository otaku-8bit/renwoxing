import {uiIcon} from './navigation.js';
/* 这个人的口味：两排标签，勾了就是「优先给我这一类」。

   出现在两个地方，同一个弹窗：
   · 第一次打开应用（用户选的时机）—— 没人勾过就先问一次，可以跳过；
   · 「我的空间」里那一行 —— 随时改，改完立刻生效。

   只存 id 到 /api/profile 的 interests 里，词表本身在 interests-catalog.js。
   这里不做「只能选几个」的限制：全勾等于什么都想要，那是他自己的事。 */
import {INTEREST_GROUPS} from '/interests-catalog.js';

const SEEN_KEY = 'date-agent-interests-seen';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

let dialog = null, titleEl = null, leadEl = null, errorEl = null, retryBtn = null, saveBtn = null, skipBtn = null, groupsEl = null;
let draft = {eat: [], play: []};
let saving = null;
let cached = null, inflight = null, firstRun = false, loadReady = false, loadVersion = 0;

export function normalizeList(input) {
  const out = {};
  for (const group of INTEREST_GROUPS) {
    const picked = new Set((Array.isArray(input && input[group.key]) ? input[group.key] : []).map(value => String(value || '')));
    out[group.key] = group.items.filter(item => picked.has(item.id)).map(item => item.id);
  }
  return out;
}

export function countOf(interests) {
  const clean = normalizeList(interests);
  return INTEREST_GROUPS.reduce((sum, group) => sum + clean[group.key].length, 0);
}

/* 只显示主动勾选的标签，不从日记或同行人推断。 */
export function metaText(interests) {
  const clean = normalizeList(interests);
  const names = INTEREST_GROUPS.flatMap(group =>
    group.items.filter(item => clean[group.key].includes(item.id)).map(item => item.label));
  if (!names.length) return '选择喜欢的吃喝和玩法';
  return names.slice(0,3).join(' · ') + (names.length > 3 ? ' 等 ' + names.length + ' 项' : '');
}

export function loadInterests({force = false, strict = false} = {}) {
  if (force) { cached = null; inflight = null; }
  if (cached) return Promise.resolve(cached);
  if (!inflight) inflight = fetch('/api/profile')
    .then(response => (response.ok ? response.json() : Promise.reject(Error('读取失败'))))
    .then(data => { cached = normalizeList(data.interests); return cached; })
    .finally(() => { inflight = null; });
  // Recommendations may continue without preferences; never cache that
  // fallback or let the editor mistake it for the user's saved selection.
  return strict ? inflight : inflight.catch(() => normalizeList(null));
}

export async function saveInterests(interests) {
  const clean = normalizeList(interests);
  const response = await fetch('/api/profile', {
    method: 'PUT',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({interests: clean})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || '暂时未能保存');
  cached = normalizeList(data.interests);
  return cached;
}

/* 一个人出行时，线上灵感先按这个挑类型词（服务端 prefer 参数）。 */
export function preferThemesFrom(interests) {
  const clean = normalizeList(interests);
  const themes = [];
  for (const group of INTEREST_GROUPS) {
    for (const item of group.items) {
      if (!clean[group.key].includes(item.id)) continue;
      for (const theme of item.themes || []) if (!themes.includes(theme)) themes.push(theme);
    }
  }
  return themes;
}

function seen() {
  try { return Boolean(localStorage.getItem(SEEN_KEY)); } catch { return false; }
}

function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* 隐私模式下写不进去，下次再问一次也无妨 */ }
}

/* 第一次打开应用：没勾过、也没跳过过，才问。
   已经在旅途里（?plan=）时不弹 —— 那是回来继续走的，不该先被拦一道。 */
export async function shouldAsk() {
  if (seen()) return false;
  if (new URLSearchParams(location.search).get('plan')) return false;
  try { return countOf(await loadInterests({strict: true})) === 0; } catch { return false; }
}

function paint() {
  if (!groupsEl) return;
  for (const button of groupsEl.querySelectorAll('[data-int]')) {
    const on = draft[button.dataset.intGroup]?.includes(button.dataset.int) || false;
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  const count = countOf(draft);
  if (saveBtn) saveBtn.textContent = count ? `保存偏好 · ${count}` : '保存偏好';
}

function ensure() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'int-dialog';
  dialog.setAttribute('aria-labelledby', 'int-title');
  dialog.innerHTML = `<div class="int-wrap">
    <header class="int-head"><h2 id="int-title">先从你的口味开始</h2><button type="button" class="int-close" data-int-close aria-label="关闭" data-ui-dismiss>${uiIcon('close')}</button></header>
    <p class="int-lead">可以多选，用于推荐吃喝和去处。</p>
    <div class="int-groups"></div>
    <p class="int-error" role="alert"><span data-int-error></span> <button type="button" data-int-retry hidden>重试</button></p>
    <footer class="int-foot"><button type="button" class="int-skip" data-int-skip>先跳过</button><button type="button" class="primary int-save" data-int-save>保存偏好</button></footer>
  </div>`;
  titleEl = dialog.querySelector('#int-title');
  leadEl = dialog.querySelector('.int-lead');
  errorEl = dialog.querySelector('[data-int-error]');
  retryBtn = dialog.querySelector('[data-int-retry]');
  groupsEl = dialog.querySelector('.int-groups');
  saveBtn = dialog.querySelector('[data-int-save]');
  skipBtn = dialog.querySelector('[data-int-skip]');
  groupsEl.innerHTML = INTEREST_GROUPS.map(group => `<section class="int-group"><h3>${esc(group.label)}</h3><div class="int-tags">${group.items.map(item => `<button type="button" class="int-tag" data-int="${esc(item.id)}" data-int-group="${esc(group.key)}" aria-pressed="false" title="${esc(item.hint || '')}">${esc(item.label)}</button>`).join('')}</div></section>`).join('');

  dialog.addEventListener('click', event => {
    const close = event.target.closest('[data-int-close]');
    if (close) { finish(false); return; }
    const skip = event.target.closest('[data-int-skip]');
    if (skip) { finish(false); return; }
    const save = event.target.closest('[data-int-save]');
    if (save) { void commit(); return; }
    if (event.target.closest('[data-int-retry]')) { void readForEdit(); return; }
    const tag = event.target.closest('[data-int]');
    if (!tag || !loadReady || saving) return;
    const key = tag.dataset.intGroup, id = tag.dataset.int;
    const list = draft[key] || (draft[key] = []);
    const at = list.indexOf(id);
    if (at >= 0) list.splice(at, 1); else list.push(id);
    paint();
  });
  /* 点遮罩（dialog 自己那块）等于关掉，和手机上的习惯一致。 */
  dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
  /* showModal 要求元素已经在文档里。忘了挂上去只会在控制台留一句
     InvalidStateError，界面上什么也不发生 —— 那是最难查的一种。 */
  if (!dialog.isConnected) document.body.append(dialog);
  return dialog;
}

async function commit() {
  if (saveBtn.disabled || !loadReady || saving) return;
  const version = loadVersion;
  saveBtn.disabled = true;
  groupsEl.inert = true;
  errorEl.textContent = '';
  saveBtn.textContent = '正在保存…';
  saving = saveInterests(draft);
  try {
    const result = await saving;
    markSeen();
    if (version === loadVersion) close();
    document.dispatchEvent(new CustomEvent('interests-changed', {detail: result}));
  } catch (error) {
    if (version === loadVersion) errorEl.textContent = error.message || '暂时未能保存，请重试';
  } finally {
    saving = null;
    if (version === loadVersion) {
      saveBtn.disabled = false;
      groupsEl.inert = false;
      paint();
    }
  }
}

/* 首次的「先跳过」也算答过：不然每次打开都问一遍，那才叫烦。
   从个人页点进来的取消只是取消，不动这个标记。 */
function finish(saved) {
  if (!saved && firstRun) markSeen();
  close();
}

function close() {
  loadVersion++; loadReady = false;
  if (dialog && dialog.open) dialog.close();
}

async function readForEdit() {
  const version = ++loadVersion;
  loadReady = false; saveBtn.disabled = true; retryBtn.hidden = true;
  groupsEl.hidden = true; groupsEl.inert = false; errorEl.textContent = '正在读取偏好…';
  try {
    if (saving) await saving.catch(() => {});
    if (version !== loadVersion || !dialog.open) return;
    const data = await loadInterests({strict: true});
    if (version !== loadVersion || !dialog.open) return;
    draft = normalizeList(data); loadReady = true; groupsEl.hidden = false;
    errorEl.textContent = ''; saveBtn.disabled = false; paint();
  } catch {
    if (version !== loadVersion || !dialog.open) return;
    errorEl.textContent = '暂时读不到已保存的偏好，请重试。'; retryBtn.hidden = false;
  }
}

export async function openInterests({first = false} = {}) {
  ensure();
  firstRun = first;
  titleEl.textContent = first ? '先从你的口味开始' : '你的口味';
  leadEl.textContent = first
    ? '可以多选，用于推荐吃喝和去处。'
    : '多人出行时，也会参考同行人的偏好。';
  skipBtn.textContent = first ? '先跳过' : '取消';
  if (!dialog.open) dialog.showModal();
  await readForEdit();
}
