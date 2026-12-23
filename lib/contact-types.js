/* 关系类型只有这一份：同行人那一步的「创建联系人」下拉，
   和 个人 → 关系档案 编辑页里那排形象，读的都是这里。
   前六项就是档案里的六个形象（朋友 / 伴侣 / 家人 / 同事·同学 / 群体 / 其他）——
   在档案里点一个形象，等于选了这一项：icon 决定长相，kind 决定是一个人还是一群人，
   relation 决定卡片上那行小字。
   最后一项「临时」只在同行人那一步出现：这个人跟着这一趟走，不写进关系档案。
   relation 对 群体、其他、临时 留空 —— 否则卡片上会出现「群体 · 群体」
   这种同一件事说两遍。 */
export const CONTACT_TYPES = [
  {key: 'friend', label: '朋友', icon: 'friend', kind: 'person', relation: '朋友'},
  {key: 'partner', label: '伴侣', icon: 'partner', kind: 'person', relation: '伴侣'},
  {key: 'family', label: '家人', icon: 'family', kind: 'person', relation: '家人'},
  {key: 'colleague', label: '同事 / 同学', icon: 'colleague', kind: 'person', relation: '同事 / 同学'},
  {key: 'group', label: '群体', icon: 'group', kind: 'group', relation: ''},
  {key: 'other', label: '其他', icon: 'person', kind: 'person', relation: ''},
  {key: 'temp', label: '临时', icon: 'person', kind: 'person', relation: '', temp: true},
];

export function contactType(key) {
  return CONTACT_TYPES.find(type => type.key === key) || null;
}

export function isTempContact(key) {
  return contactType(key)?.temp === true;
}

/* 交给 /api/relationships 的那一份。临时的那一类不该走到这里 ——
   它不进档案，调用方先用 isTempContact 分流，走 tempCompanion。 */
export function contactProfile({name, type} = {}) {
  const clean = String(name ?? '').trim();
  if (!clean) throw new Error('请填写姓名');
  if (clean.length > 60) throw new Error('姓名最多 60 个字');
  const picked = contactType(type);
  if (!picked) throw new Error('请选择关系类型');
  if (picked.temp) throw new Error('临时的人不进关系档案');
  return {name: clean, kind: picked.kind, icon: picked.icon, relation: picked.relation};
}

/* 临时的人只有一个名字和一个编号：行程里同行人本来就只存这三样
   （编号、名字、一个人/一群人），编号带 temp: 前缀，界面据此认出「只这一趟」。
   足迹和同行次数都按档案编号对，这个编号对不上任何档案，所以不会累加。 */
export function tempCompanion(name) {
  const clean = String(name ?? '').trim();
  if (!clean) throw new Error('请填写姓名');
  if (clean.length > 60) throw new Error('姓名最多 60 个字');
  return {id: `temp:${randomId()}`, name: clean, kind: 'person'};
}

// 同行名单保留当时的姓名；档案删除后仍可查看或明确取消勾选。
export function unlistedCompanions(profiles, snapshots) {
  const seen = new Set(profiles.map(person => person.id));
  const missing = [];
  for (const person of snapshots) {
    if (seen.has(person.id)) continue;
    seen.add(person.id);
    missing.push({...person, snapshot: true});
  }
  return missing;
}

function randomId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
