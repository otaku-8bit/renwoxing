/* 一批牌怎么排：先按区县聚拢，让人顺着一条动线走。

   原来一批是「评分随机一洗，全市混着端」。分数上去了，动线上是散的：
   西湖区一处、余杭一处、萧山一处，做攻略时根本排不进半天。
   一屏九张里能有六张在同一个区，剩下三张从第二大的区补 —— 这一批就能
   当真按「今天在西湖区逛」来用。

   只在**同一批内**聚拢，不动全局顺序：下一批是另一个类型词、另一次洗牌，
   不会永远困在一个区里。区县来自高德 adname（卡上 district），没有区名的
   不抢主位 —— 那多半是跨省大景区或数据不全，拿它当头会把整批带散。 */
export function clusterByDistrict(items,{primary=6}={}){
  const list=Array.isArray(items)?items:[];
  const groups=new Map();
  for(const item of list){
    const key=String(item?.district||'').trim();
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  if(groups.size<=1)return [...list];
  const ranked=[...groups.entries()].sort((a,b)=>b[1].length-a[1].length);
  const head=ranked.find(([key])=>key)||ranked[0];
  const rest=ranked.filter(group=>group!==head);
  const out=head[1].slice(0,Math.max(1,primary));
  for(const [,group] of rest)out.push(...group);
  /* 主区多出来的那些接在最后：一张都不丢（调用方按批切前九张，
     切掉的本来就轮不到），但也不让它们挤掉第二、第三个区的位置。 */
  out.push(...head[1].slice(Math.max(1,primary)));
  return out;
}
