/* 一批卡分到几天里。
   只有一条规则：尽量平均，靠前的天多一处；某天满了，就让给后面还有空的天。
   分的时候是按顺序切段的（第一段给第一天），不是你一张我一张地轮 ——
   轮的算法数量也是均分，但一天里会变成「第 1、3、5 处」这种跳着的顺序，
   而人挑的先后本身就是他心里的走法。

   为什么不按「离得近的先放一起」分：手上只有挑过的顺序，没有路线也没有通勤时长，
   真按地理位置分要另跑一遍路径计算 —— 那是「让 AI 排行程」那一层的事。
   这一层只负责别把 8 处一起塞进第一天，剩下的先后到行程里手动调。

   一天封顶 12 项是服务端的硬规矩（workspace 编辑接口一天最多收 12 处），
   这里跟着它，才能保证「说分进 3 天」的时候真放得下。 */
export const DAY_ROOM = 12;

/**
 * @param {Array} cards 这一批要放进去的东西，顺序就是人划的顺序
 * @param {string[]} dates 选中的日子，按日期升序
 * @param {{room?: number[], cap?: number}} options room = 每天还剩几个位置
 * @returns {{groups: Array<{date: string, cards: Array}>, leftover: Array}}
 */
export function splitAcross(cards, dates, {room = [], cap = DAY_ROOM} = {}) {
  const list = Array.isArray(cards) ? cards : [];
  const days = (Array.isArray(dates) ? dates : []).filter(Boolean);
  const groups = days.map(date => ({date, cards: []}));
  if (!list.length || !groups.length) return {groups, leftover: [...list]};
  const limit = groups.map((_, i) => {
    const left = Number(room[i]);
    return Number.isFinite(left) ? Math.max(0, Math.min(cap, Math.floor(left))) : cap;
  });

  /* 先算每天都在第几张切开：每轮把剩下的平均分给还有位置的天，
     一天能分到的不会超过它剩下的位置。位置不够的那天退出下一轮，
     剩下的再在还在的天里均分 —— 这样既均分，又不会有人被塞爆。 */
  const plan = groups.map(() => 0);
  let left = list.length;
  while (left > 0) {
    const open = plan.map((_, i) => i).filter(i => plan[i] < limit[i]);
    if (!open.length) break;
    const each = Math.floor(left / open.length);
    if (!each) {
      /* 剩下的还不够一人一处：靠前的先拿，后面的空着 */
      open.slice(0, left).forEach(i => { plan[i] += 1; });
      left = 0;
      break;
    }
    const extra = left % open.length;
    open.forEach((i, j) => {
      const add = Math.min(each + (j < extra ? 1 : 0), limit[i] - plan[i]);
      plan[i] += add;
      left -= add;
    });
  }

  let cursor = 0;
  groups.forEach((group, i) => {
    group.cards = list.slice(cursor, cursor + plan[i]);
    cursor += plan[i];
  });
  return {groups, leftover: list.slice(cursor)};
}
