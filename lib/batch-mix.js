/* 一批怎么端出来。

   **已经不接在线上链路里了。** 11-16 之后灵感页改成「一批只端一个类型词」，
   合批交错（一处古迹、一家馆子、一处古迹）这件事本身没了 —— 那一屏要的是
   「这一批全是古镇」，不是「几类轮着来」。这里留着是因为「一格最多五张、
   整批不超过十二张」这两个数还写在说明文档和测试里，删掉会让那段推导没处可查。

   下面这段是旧逻辑的来龙去脉，留着当档案：

   以前是把每格整盘倒进去：第一格要是「本地菜」，高德那一页二十家馆子
   全进第一批 —— 人往下划三张还是饭馆，看着就是「怎么全是吃的」。
   格子里有多少给多少，是这条毛病的直接原因。

   现在两条约束：

   1. **每格最多 CELL_MAX 张**。一格够多就不再问下一格，所以一批至少两格，
      类型天然是混的。一城 35 格、每格五张，也不会因为一次端二十张而提前见底。

   2. **按格轮转交错**（A1 B1 A2 B2 …），不是「A 的一整段接 B 的一整段」。
      同类连着出现三次，读起来就是「同质化」；交替之后，
      浏览的顺序变成「一处古迹、一家馆子、一处古迹」，不用自己往下找。

   格内的顺序原样保留 —— 那是 orderClassics 排好的（景点按评分分桶洗牌，
   吃食按高德原序），这里只负责不让一格霸占整批。 */

export const CELL_MAX = 5;
export const BATCH_MAX = 12;

export function mixCells(cells, {cellMax = CELL_MAX, batchMax = BATCH_MAX} = {}) {
  const pools = (Array.isArray(cells) ? cells : [])
    .map(cell => (Array.isArray(cell?.items) ? cell.items.slice(0, Math.max(1, cellMax)) : []))
    .filter(items => items.length);
  const out = [];
  for (let round = 0; out.length < batchMax; round += 1) {
    let picked = false;
    for (const pool of pools) {
      if (round >= pool.length) continue;
      if (out.length >= batchMax) break;
      out.push(pool[round]);
      picked = true;
    }
    /* 每一池都比 round 短了 —— 全拿完了，再转也是空转。 */
    if (!picked) break;
  }
  return out;
}
