/* 印记里那一站「加入灵感」，去处是灵感页那一池素材卡（inspirations）。

   它跟「想去的地方」（wishes）是两件事，别混（见 lib/inspiration.js 开头）：
   - 素材卡是「看到一处、先收着」，摊在灵感页上能一张一张翻、能挑一天；
   - 「想去的地方」是自己说了「我要去」、还要补一句为什么想去的那张清单，
     排进某一天就交出去。
   翻旧账时冒出来的「那家还想再去」只是一闪念，落在池子里最轻 ——
   不占清单，也不用当场解释为什么想去。

   认法跟服务端判重一致（lib/inspiration.js 的 cardKey）：没有原文的卡按「城市 + 名字」。
   有 placeId 的再按 placeId 认一道 —— 同一处换个写法，也不该在池子里存成两张。 */
import {cityKey} from '/stamps.js';
import {toast} from '/wishes.js';

const api = async (url, options) => {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || '请求没有完成，请稍后再试');
  return data;
};

const nameKey = card => `nm:${cityKey(card?.city)}|${String(card?.name || '').trim()}`;
const placeKey = card => card?.placeId ? `id:${card.placeId}` : '';

/* 池子里这一处是哪一条：要能再点一下取消。两种认法都登记，
   因为库里那张卡可能没有 placeId（早先存的），而手上这张有。 */
const known = new Map();
function hydrate(list) {
  known.clear();
  const cards = [...(list?.wall || []), ...(list?.packs || []).flatMap(pack => pack.items || [])];
  for (const card of cards) {
    if (!card?.id) continue;
    known.set(nameKey(card), card.id);
    if (placeKey(card)) known.set(placeKey(card), card.id);
  }
}
const idOf = card => known.get(nameKey(card)) || known.get(placeKey(card)) || '';
export const shelfCollected = card => Boolean(idOf(card));

export const shelfChanges = new EventTarget();
let snapshot = null, reading = null;
let writes = Promise.resolve();

function acceptShelf(next) {
  if (!Array.isArray(next?.wall) || !Array.isArray(next?.packs)) throw new Error('暂时读不到灵感，请重试');
  snapshot = next;
  hydrate(next);
  shelfChanges.dispatchEvent(new CustomEvent('change', {detail: next}));
  return next;
}

export function ensureShelf({refresh = false} = {}) {
  if (reading) return reading;
  if (snapshot && !refresh) return Promise.resolve(snapshot);
  const before = snapshot;
  reading = api('/api/inspiration')
    .then(next => snapshot === before ? acceptShelf(next) : snapshot)
    .finally(() => { reading = null; });
  return reading;
}

// 服务返回整个素材库，顺序提交才能避免较早返回的整库数据覆盖后一次改动。
export function changeShelf(url, options) {
  const result = writes.then(() => api(url, options)).then(acceptShelf);
  writes = result.catch(() => {});
  return result;
}

/* 按一下就存，再按一下取消。不弹纸 —— 那一刻人是在翻旧账，不是来填表的。 */
export async function toggleShelf(button, card) {
  if (button.dataset.busy) return;
  button.dataset.busy = '1';
  button.classList.add('is-busy');
  try {
    await ensureShelf();
    const id = idOf(card);
    if (id) {
      await changeShelf('/api/inspiration/' + encodeURIComponent(id), {method: 'DELETE'});
      paintShelf(button, shelfCollected(card));
      toast(`把「${card.name}」从灵感里去掉了`,'ok');
    } else {
      const next = await changeShelf('/api/inspiration', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({cards: [card]})
      });
      paintShelf(button, shelfCollected(card));
      /* 服务端按自己的判重算：这一处早就在池子里时 saved=0，别报成「刚存进去」。 */
      toast(next.saved ? `把「${card.name}」加入灵感了` : `「${card.name}」已经在灵感里了`,'ok');
    }
  } catch (error) {
    toast(error.message, 'fail');
  } finally {
    delete button.dataset.busy;
    button.classList.remove('is-busy');
  }
}

/* 只换状态、不换字：字一直是「加入灵感」，勾没勾上由末尾那一枚圆框说。
   读屏那句得跟着走 —— 一枚永远叫「加入灵感」的按钮，勾上之后按它会取消，
   名字不改就是在骗读屏。 */
export function paintShelf(button, done) {
  const name = button.dataset.svName || '';
  button.classList.toggle('is-collected', done);
  button.setAttribute('aria-pressed', done ? 'true' : 'false');
  button.setAttribute('aria-label', done ? `取消灵感：${name}` : `加入灵感：${name}`);
  if (done) button.title = '再点一下从灵感里取消';
  else button.removeAttribute('title');
}
