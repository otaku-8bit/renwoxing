/* 「这一批挑够了没有」—— 线上灵感卡组在半路停下来的判据。
   抽出来是因为它要能在 node 里单独跑：门槛是 2 还是 3、剩下几张就不拦，
   这些改一次就影响所有人的手速，靠肉眼试是试不出来的。

   为什么数「留下几张」而不是「划了几张」：
   划完 23 张才让人决定换不换，等于逼人把一批看完；而留下的张数本身就在说话 ——
   一张没留，是这个类型不对味；留够 3 张，是对味但再去更多也排不进一天。
   两种都该停，只是话不一样（多了是「够了」，一处没留是「不对味」）。

   为什么门槛按品类分叉：
   一天最多两顿正餐，「本地菜」挑 2 家就够排了；景点一天走 3~4 处，留 3 张才像样。
   同一个数套两品类，要么在餐厅里过早打断，要么在博物馆里太晚才停。 */
export const STOP_QUOTA = 3;
export const STOP_QUOTA_FOOD = 2;
/* 一张都没留时，划到第几张就不再陪着划：8 张够看出这个类型合不合意了。 */
export const STOP_FLAT = 8;
/* 剩不到三张就别拦 —— 让人划两下自然过完，比停下来再问一句还多一次点击。 */
export const STOP_TAIL = 3;

export const isFoodWord = word => /本地菜|本地小吃/.test(word);

export const deckQuota = theme => (isFoodWord(theme) ? STOP_QUOTA_FOOD : STOP_QUOTA);

/* 返回 '' 或 'enough'（挑够了）。
   全从参数读，不碰全局 —— 这一条要能被测试逐格试。

   **'enough' 现在只用来出一句提示，不拦人。** 以前它会停下整组卡、问
   「接着看，还是换一批」，答完才恢复 —— 可两个答案他本来都能直接做
   （划一下就接着看，底下的「换一批」就在那儿），拦住手只是为了让他先回答
   一句废话。现在只在计数那行右边写一句「够排一天了」，卡片照常能划。
   用户原话：「这个很矛盾啊 只要做个不需要选择的小提示出来就可以了」。

   **「划了八张一处没留」不再停。** 线上是一条流：划到底会自动续下一批，
   而下一批本来就会避开这一批的类型，所以「不对味」已经自动处理了，
   再拦一次只是每八张把人打断一次（用户原话：「还是一组一组的」）。 */
export function deckStop({source, asked, status, theme, total, done, kept}) {
  if (source !== 'online') return '';
  if (asked) return '';
  if (status !== 'ready') return '';
  if (total - done < STOP_TAIL) return '';
  if (kept >= deckQuota(theme)) return 'enough';
  return '';
}
