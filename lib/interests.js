/* 这个人的口味 —— 清洗、映射、给模型的那一段。
   词表在 public/interests-catalog.js，浏览器和服务端读的是同一份。

   一个人出行时它是最重要的那股劲；有同行人时它只代表他自己那一份。 */
import {classicThemes} from './provider.js';
import {EAT_INTERESTS, PLAY_INTERESTS, INTEREST_GROUPS} from '../public/interests-catalog.js';

export {EAT_INTERESTS, PLAY_INTERESTS, INTEREST_GROUPS};

const BY_ID = new Map();
for (const group of INTEREST_GROUPS) for (const item of group.items) BY_ID.set(item.id, item);

export const emptyInterests = () => ({eat: [], play: []});

/* 只留认识的 id，去重，按词表顺序排 —— 存下来的顺序不该由点击先后决定，
   不然同一份偏好在两处会显示成两种次序。 */
export function normalizeInterests(input) {
  const source = input && typeof input === 'object' ? input : {};
  const out = emptyInterests();
  for (const group of INTEREST_GROUPS) {
    const picked = Array.isArray(source[group.key]) ? source[group.key] : [];
    const wanted = new Set(picked.map(value => String(value || '').trim()));
    out[group.key] = group.items.filter(item => wanted.has(item.id)).map(item => item.id);
  }
  return out;
}

export function interestsFrom(profile) {
  return normalizeInterests(profile && profile.interests);
}

export function countInterests(interests) {
  const clean = normalizeInterests(interests);
  return clean.eat.length + clean.play.length;
}

export function hasInterests(interests) {
  return countInterests(interests) > 0;
}

export function interestLabels(interests) {
  const clean = normalizeInterests(interests);
  return INTEREST_GROUPS.map(group => ({
    key: group.key,
    label: group.label,
    items: group.items.filter(item => clean[group.key].includes(item.id)).map(item => item.label)
  })).filter(group => group.items.length);
}

/* 偏好落到线上灵感的类型词。只留 classicThemes 里真有的 —— 这不是防御性代码，
   是「标签改了、类型词改了」之后仍然不会把不存在的词发给检索的那道闩。
   映射不到任何词的标签（咖啡、小酒馆、菜市场）不硬凑，它们只影响 AI 那一侧。 */
export function preferThemes(interests) {
  const clean = normalizeInterests(interests);
  const themes = [];
  for (const group of INTEREST_GROUPS) {
    for (const item of group.items) {
      if (!clean[group.key].includes(item.id)) continue;
      for (const theme of item.themes) {
        if (classicThemes.includes(theme) && !themes.includes(theme)) themes.push(theme);
      }
    }
  }
  return themes;
}

/* 给模型的那一段。三条规矩按重要性排：
   ① 本条指令优先 —— 他今天想吃辣，就不能拿「平时偏清淡」去劝；
   ② 相反时要先说一句 —— 不是偷偷照办，也不是拒绝，是把两件事都摆出来；
   ③ 有同行人时偏好只代表他自己 —— 同行人的口味在关系档案里，两边冲突要问。 */
export function preferencesBrief(interests, {solo = true} = {}) {
  const groups = interestLabels(interests);
  if (!groups.length) return '';
  const line = groups.map(group => group.label + '：' + group.items.join('、')).join('；');
  const rules = solo
    ? '这趟只有他一个人，推荐和取舍默认按这个来：同类里先给他挑这几样，排序也顺着它。'
    : '这趟有同行人，这份偏好只代表他自己那一份；同行人的口味见关系档案，两边都要照顾，冲突时问他一句，不要替他决定。';
  return [
    '他的口味 —— ' + line + '。',
    rules,
    '挑的时候用半句话说清依据（例如「你偏好古镇，先给你这几处」），不必每条都提。',
    '但当次要求永远压过这份偏好：他这一条说得具体，就照他说的做。若这一条与偏好相反（比如平时偏清淡，这次明确要吃重辣），第一句先把这件事说出来（「你平时偏清淡，这次要重辣」），再照他的要求办；不要用偏好去劝他，也不要因此不给建议。'
  ].join('\n');
}
