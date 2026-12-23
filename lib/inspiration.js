/* 灵感 · 素材库
   跟「想去的地方」是两件事，别混：
   - 想去的地方（wishes）是我自己说「我要去」，有理由、会被排进日程、去过就移出；
   - 素材（inspirations）是从别人攻略里扒下来的点位，可能是整条路线，未必想去。
   两者共用一套「存下来」的外壳，但状态机完全不同，所以另开两张表。

   存法有两种，对应两种真实场景：
   - 拆开：一篇笔记收了七八个不相干的地方，我只要其中两处 → 存成两张独立卡；
   - 打包：那本来就是一条一日游路线，拆开就失真了 → 存成一个路线包，顺序留着。
   一张卡可以同时在包里和被单独投递，所以 pack_id 只是「它属于哪一包」，不是归属关系。

   这里不写排程。投递到「安排行程」只是把点位复制过去，之后由那边的助手排时间。
*/

import {cityKey} from './stamps.js';
import {poiPhotoUrls} from './photo-url.js';

const LIMITS = {name: 80, blurb: 200, city: 40, district: 40, address: 200, location: 40, category: 20, placeId: 64, photo: 500, art: 12, source: 20};

const clean = (value, max) => String(value ?? '').trim().slice(0, max);

/* 一张卡从解析结果到入库，中间可能被用户改过名字、删掉过几张。
   校验只做「能不能存」，不做「像不像」——名字空的就是不能存，别的都放行。 */
export function validateCard(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const name = clean(raw.name, LIMITS.name);
  if (!name) throw new Error('这张卡没有地名，存不了');
  const location = clean(raw.location, LIMITS.location);
  const photoUrls = poiPhotoUrls({photo:raw.photo, photoUrls:raw.photoUrls,photos:raw.photos});
  const note = raw.note && typeof raw.note === 'object' ? raw.note : {};
  return {
    name,
    blurb: clean(raw.blurb, LIMITS.blurb),
    city: clean(raw.city, LIMITS.city),
    district: clean(raw.district, LIMITS.district),
    address: clean(raw.address, LIMITS.address),
    placeId: clean(raw.placeId, LIMITS.placeId),
    // 坐标格式不对就当没有：宁可让界面退回插画，也不写个坏坐标进库
    location: /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(location) ? location : '',
    category: clean(raw.category, LIMITS.category),
    // http 的图在 https 页面里会被浏览器拦成一块空白，比没图更难看 ——
    // 但直接丢掉又会把高德老二图床的整批图扔了，所以升到 https 再收（lib/photo-url.js）。
    photo: photoUrls[0] || '',
    photoUrls,
    art: clean(raw.art, LIMITS.art) || 'other',
    order: Number.isInteger(raw.order) ? raw.order : 0,
    tags: Array.isArray(raw.tags) ? raw.tags.map(tag => clean(tag, 16)).filter(Boolean).slice(0, 6) : [],
    note: {
      platform: clean(note.platform, LIMITS.source),
      id: clean(note.id, 40),
      title: clean(note.title, 120),
      url: /^https?:\/\//i.test(note.url || '') ? clean(note.url, 500) : '',
      author: clean(note.author, 60)
    }
  };
}

/* 同一篇笔记、同一个地名，别存第二遍。
   判重用「平台 + 笔记编号 + 地名」而不是只看地名：不同笔记里都有「纯阳观」是正常的，
   在「哪一篇里看到的」才是这张卡的身份。手填的卡没有笔记，就退回「地名 + 城市」。 */
export const cardKey = card => card.note?.id
  ? `${card.note.platform}:${card.note.id}:${card.name}`
  : `manual:${cityKey(card.city || '')}:${card.name}`;

export function dedupeCards(cards, existing = []) {
  const seen = new Set(existing.map(cardKey));
  const fresh = [], skipped = [];
  for (const card of cards) {
    const key = cardKey(card);
    if (seen.has(key)) { skipped.push(card.name); continue; }
    seen.add(key);
    fresh.push(card);
  }
  return {fresh, skipped};
}

/* 路线包里顺序是内容的一部分，读的时候按 order 排；没有 order 的按存进来的先后。
   单独存的卡没有包，order 保持 0，墙上一律按时间倒序 —— 那是「最近存了什么」，
   不是「哪天该去哪」，别让两组不同的意思用同一个排序。 */
export function groupInspirations(rows, packs) {
  const byPack = new Map(packs.map(pack => [pack.id, {...pack, items: []}]));
  const wall = [];
  for (const row of rows) {
    if (row.packId && byPack.has(row.packId)) byPack.get(row.packId).items.push(row);
    else wall.push(row);
  }
  const ordered = [...byPack.values()]
    /* 空包不显示。包是因为「装着几张卡」才存在的，空了就没有意义；
       连点两次同一篇笔记会留下一个空壳，那种东西不该出现在列表里。 */
    .filter(pack => pack.items.length)
    .map(pack => ({
      ...pack,
      items: pack.items.sort((a, b) => (a.order || 99) - (b.order || 99) || String(a.createdAt).localeCompare(String(b.createdAt)))
    }));
  return {
    wall: wall.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    packs: ordered.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    total: rows.length
  };
}

/* 库里的行 → 前端的卡。tags 存成 JSON 串（SQLite 没有数组），读坏了就当空，
   别让一条坏标签把整页打不开。 */
export function rowToCard(row) {
  let tags = [];
  try { tags = JSON.parse(row.tags || '[]'); } catch { tags = []; }
  let photos = [];
  try { photos = Array.isArray(row.photoUrls) ? row.photoUrls : JSON.parse(row.photoUrls || '[]'); } catch { /* 旧照片仍可显示 */ }
  const photoUrls = poiPhotoUrls({photo:row.photo, photoUrls:photos});
  return {
    id: row.id,
    name: row.name,
    blurb: row.blurb || '',
    placeId: row.placeId || '',
    city: row.city || '',
    district: row.district || '',
    address: row.address || '',
    location: row.location || '',
    category: row.category || '',
    photo: photoUrls[0] || '',
    photoUrls,
    art: row.art || 'other',
    tags: Array.isArray(tags) ? tags : [],
    packId: row.packId || '',
    order: row.orderIndex || 0,
    note: {
      platform: row.notePlatform || '',
      id: row.noteId || '',
      title: row.noteTitle || '',
      url: row.noteUrl || '',
      author: row.noteAuthor || ''
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

/* 「投递到安排行程」只交出点位本身，不交来源、不给顺序建议。
   顺序是排程那边的事，这里给出去就该是干净的候选。 */
export const toCandidates = cards => cards.map(card => ({
  name: card.name,
  city: card.city || '',
  address: card.address || '',
  location: card.location || '',
  category: card.category || '',
  placeId: card.placeId || ''
}));
