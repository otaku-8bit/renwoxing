/* 这一轮「感兴趣」的那一批 —— 本地灵感和线上灵感共用一份。
   两边的牌是两个池子（自己贴进来的 / 高德按城找的），但人挑东西时不分池子：
   在线上留下的灵隐寺、回本地又挑了两处，那就是这一趟想去的三处。
   所以这一批只有一个列表（public/inspiration.js 的 state.liked），
   换 tab 不清、换一批不清；只有「落进某一天」和「重新洗一遍」才收。

   这个文件只回答「哪几个键留下」，不碰界面 —— 跟 deck-quota 一样，
   能在 node 里逐格试，不用开浏览器。 */

export const isOnlineCard = card => card?.source === 'online';

/* 本地那一池子的卡变了（删了一张、换了城）。
   线上的卡本来就不在 localKeys 里 —— 不能因为「不在本地池子里」就被一起筛掉，
   那正是两边各过各的、挑完换一边就没了的那种孤立。 */
export function pruneKeep(keys, localKeys, cardOf) {
  const local = new Set(localKeys);
  return keys.filter(key => local.has(key) || isOnlineCard(cardOf(key)));
}

/* 「重新洗一遍」洗的是本地这一池子牌：本地挑的跟着这一轮重来，
   线上挑的是另一池子的 —— 不该被这一下抹掉。 */
export function dropLocal(keys, cardOf) {
  return keys.filter(key => isOnlineCard(cardOf(key)));
}

/* 这一批里两边各有几处。混着的时候才值得在纸上说一句
   （「这一轮 5 处（本地 2 · 线上 3）」），单边的时候说了是废话。 */
export function batchSplit(cards) {
  const online = cards.filter(isOnlineCard).length;
  return {total: cards.length, online, local: cards.length - online, mixed: online > 0 && online < cards.length};
}
