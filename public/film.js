import {uiIcon} from './navigation.js';
/* 影视取景地：卡片上的那枚小标识、详情里那一格、地图图层的数据。
   数据一律由服务端带下来（plan 里的 place.film、/api/place-detail 的 film），
   这里只负责画 —— 没有 film 字段就是一个普通地点，连一行 DOM 都不多。 */

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export function filmOf(place) {
  return place?.film || null;
}

/* 卡片角落那一枚。极小、压饱和度、不当链接按 —— 它只是告诉你「这一站有故事」。
   片名不放这儿：站名后面再挂一段，手机上会把标题挤成两行。
   哪部片、站在哪儿拍，交给下面那行机位说。 */
export function filmMark(place) {
  const film = filmOf(place);
  if (!film) return '';
  return `<span class="film-mark" aria-label="影视取景地：《${esc(film.title)}》" title="《${esc(film.title)}》取景地">${uiIcon('film')}</span>`;
}

/* 编排台那一行下面的机位。同一部片在城里常有好几处（《少年的你》在重庆就有
   铜元局站、苏家坝立交、皇冠大扶梯），站名不同、片名相同 ——
   把这两处分开看的不是距离，是「站在哪儿、往哪儿拍」这句话。库里本来就有。
   片名不写在这句里：六个字会把一句机位挤到断在词中间。图标的悬停里带着片名。 */
export function filmShotLine(place) {
  const film = filmOf(place);
  if (!film?.shot) return '';
  return `<p class="wb-item-shot" title="《${esc(film.title)}》">${esc(film.shot)}</p>`;
}

const likeStore = new Set();

/* 「在某某附近」查出来的打卡点，位置已经排在那一站紧后面（顺序在草稿里就钉住了），
   这里补一句「挂在谁旁边、多远」—— 不然两站挨这么近，看着像重复排了一次。
   相关地点不在这天就什么也不说：那时它就是一个普通地点。 */
export function besideLine(place, list) {
  if (!place?.nearPlaceId || !Array.isArray(list)) return '';
  const at = list.findIndex(x => x?.id === place.nearPlaceId);
  if (at < 0) return '';
  const host = String(list[at].name ?? '').replace(/^示例·/, '');
  const meters = Math.round(Number(place.nearMeters));
  /* 「挂在第 N 站」这半句手机上不写：缩进和 └ 已经说明了，站名一说就够 ——
     留着它正好多掉一行，把卡片顶高。 */
  return `<p class="wb-item-beside"><span class="beside-lead">挂在第 ${at + 1} 站</span>「${esc(host)}」旁${Number.isFinite(meters) ? ` · <span class="beside-meters">约 ${meters} 米</span>` : ''}</p>`;
}

/**
 * 详情底部那一格。
 * @param {object} place 行程里的地点（带 film）
 * @param {{photo?:boolean}} opts photo=true 时多一枚「拍一张」，只有旅途页给
 */
export function filmPanel(place, {photo = false} = {}) {
  const film = filmOf(place);
  if (!film) return '';
  const liked = likeStore.has(film.id);
  return `<section class="film-panel" data-film="${esc(film.id)}">
    <header class="film-panel-head"><span aria-hidden="true">${uiIcon('film')}</span><h3>影视取景</h3></header>
    <p class="film-work">《${esc(film.title)}》<span>${esc(film.year)}</span></p>
    ${film.scene ? `<p class="film-scene">${esc(film.scene)}</p>` : ''}
    ${film.shot ? `<p class="film-shot"><b>机位</b>${esc(film.shot)}</p>` : ''}
    <p class="film-credit">内容仅供参考</p>
    <div class="film-actions">
      <button type="button" class="film-like${liked ? ' is-on' : ''}" data-film-like="${esc(film.id)}"
        data-film-name="${esc(place.name || film.name)}" data-film-title="${esc(film.title)}"
        data-film-city="${esc(place.city || '')}" data-film-address="${esc(place.address || '')}"
        data-film-at="${Array.isArray(place.location) ? place.location.join(',') : ''}"
        ${liked ? 'aria-pressed="true"' : 'aria-pressed="false"'}>${liked ? '已加入灵感' : '感兴趣'}</button>
      ${photo ? `<button type="button" class="film-photo" data-film-photo="${esc(place.id || '')}">拍一张</button>` : ''}
    </div>
  </section>`;
}

/* 「感兴趣」写进「想去的地方」（wishes），不是另一套收藏夹。
   排程时 wishes 里 source='film' 的会被写进助手的偏好说明，规划这一天时会优先看一眼。 */
async function likeFilm(button) {
  if (button.disabled) return;
  const id = button.dataset.filmLike;
  if (likeStore.has(id)) return;
  button.disabled = true;
  const at = String(button.dataset.filmAt || '').split(',').map(Number);
  const body = {
    name: button.dataset.filmName || '',
    city: button.dataset.filmCity || '',
    address: button.dataset.filmAddress || '',
    location: at.length === 2 && at.every(Number.isFinite) ? at : undefined,
    category: 'activity',
    source: 'film',
    reason: `《${button.dataset.filmTitle}》取景地`,
  };
  try {
    await fetch('/api/wishes', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
    likeStore.add(id);
    button.classList.add('is-on');
    button.textContent = '已加入灵感';
    button.setAttribute('aria-pressed', 'true');
  } catch {
    button.disabled = false;
    button.textContent = '没存上，再试一次';
  }
}

/* 一个容器里可能有多个影视板块（详情弹层每次重画都会换 DOM），所以按需绑、绑过打标记。 */
export function bindFilmPanel(root) {
  if (!root || root.__filmBound) return;
  root.__filmBound = true;
  root.addEventListener('click', event => {
    const like = event.target.closest('[data-film-like]');
    if (like) { event.preventDefault(); likeFilm(like); return; }
    const photo = event.target.closest('[data-film-photo]');
    if (photo) {
      event.preventDefault();
      document.dispatchEvent(new CustomEvent('date-agent:film-photo', {detail: {placeId: photo.dataset.filmPhoto}}));
    }
  });
}

/** 详情渲染好后调用：把板块滚进视野（从 toast 跳过来时要停在机位那一段）。 */
export function focusFilmShot(root) {
  const panel = root?.querySelector?.('.film-panel');
  if (!panel) return false;
  const reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  panel.scrollIntoView({block: 'center', behavior: reduceMotion ? 'instant' : 'smooth'});
  panel.classList.add('is-flash');
  setTimeout(() => panel.classList.remove('is-flash'), 1600);
  return true;
}
