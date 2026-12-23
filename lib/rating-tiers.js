/* 评分分档：一批里先出高分，再往下走，但每一档内部谁先谁后是随机的。

   为什么不再按 0.1 分一桶：4.7 和 4.6 摆在一起时，按 0.1 排死等于「头一张永远是
   那一处 4.8」的变体 —— 分数细到 0.1，桶就多到洗不开（每桶一两处，档内随机
   退化成固定顺序）。按 0.5 分一层，一桶里通常十处上下，随机才真的随机。

   为什么不是严格按档排死：一批只端九张，严格排死的话 3.8~3.9 那批永远在
   队尾 —— 永远没人看见，等于白翻。所以按权重抽：高分档权重高（先出、出得多），
   低分档也留一点份额（偶尔露一面）。3.8 分以下一张都不给。

   权重 10 : 6 : 3 : 1（原来是 8:4:2:1）—— 往高分再偏一档：既然门槛已经从 3.5
   收到 3.8，池子里剩下的低分本就不多，把份额继续压在 4.0 以下那两层没有意义，
   4.0 以下只留「偶尔露一面」的份。 */
export const RATING_FLOOR=3.8;
/* 吃的门槛单列：餐饮评分普遍挤在 4.6~4.9，用景点那道门槛等于没筛；
   而低于 4.3 的馆子在「约会去哪吃」这件事上没有推荐价值。 */
export const FOOD_FLOOR=4.3;
export const RATING_TIERS=[
  {key:'perfect',label:'5 分',min:5,weight:10},
  {key:'great',label:'4.5 以上',min:4.5,weight:6},
  {key:'good',label:'4 分以上',min:4,weight:3},
  {key:'fair',label:'3.8 以上',min:3.8,weight:1}
];

/* 大模型给的质量档（lib/poi-judge.js）。有档就按档出牌，不再看分数 ——
   一处分 4.6 的培训画室和一处 4.6 的省美术馆，评分区分不出来，档位能。
   C 直接不出牌：那是「品类对、性质不对」，硬规则漏网的那一类。
   没判过的按 B 算（不知道就当中等），不让它压过 S/A，也不至于被埋掉。 */
export const GRADE_WEIGHTS={S:4,A:4,B:2,C:0};
export const GRADES=['S','A','B'];

/* 高德没给分的按 4.6 算 —— 西湖这类老景区常常没有大众评分，
   当成 0 分等于把最该被看见的藏起来（老实现也是这么处理的）。 */
export const ASSUMED_RATING=4.6;

export function ratingOf(card){
  const r=Number(card?.rating);
  return Number.isFinite(r)&&r>0?r:null;
}

export function scoreOf(card){
  const r=ratingOf(card);
  return r===null?ASSUMED_RATING:r;
}

/* 分到哪一层；低于 3.8 的返回 null（调用方据此剔掉）。 */
export function tierOf(rating){
  const score=rating!==null&&rating!==undefined&&Number.isFinite(Number(rating))?Number(rating):ASSUMED_RATING;
  return RATING_TIERS.find(tier=>score>=tier.min)||null;
}

export function keepsRating(card){
  const r=ratingOf(card);
  return r===null||r>=RATING_FLOOR;
}

/* 大模型判过的档：'s' / 'a' / 'b' / 'c' 都认。认不出、没判过 → null。 */
export function gradeOf(card){
  const grade=String(card?.grade||'').trim().toUpperCase();
  return Object.hasOwn(GRADE_WEIGHTS,grade)?grade:null;
}

/* 分档随机：每次从「还有牌的档」里按权重抽一层，再从那一层里随机抽一张。
   一批里只要有一张带质量档，整批就按档出牌 —— 分数那套对「性质不对的点位」
   没有分辨力，混着用等于把大模型的判断稀释掉。
   rng 可注入，测试里能复现。 */
export function tieredShuffle(items,{rng=Math.random}={}){
  const list=Array.isArray(items)?items:[];
  const byGrade=list.some(card=>gradeOf(card));
  const buckets=new Map((byGrade?GRADES:RATING_TIERS.map(tier=>tier.key)).map(key=>[key,[]]));
  for(const card of list){
    if(byGrade){
      const grade=gradeOf(card)||'B';
      if(!buckets.has(grade))continue; // C 不出牌
      buckets.get(grade).push(card);
      continue;
    }
    if(!keepsRating(card))continue;
    const tier=tierOf(scoreOf(card));
    if(!tier)continue;
    buckets.get(tier.key).push(card);
  }
  const liveTiers=byGrade?GRADES.map(key=>({key,weight:GRADE_WEIGHTS[key]})):RATING_TIERS;
  const out=[];
  for(;;){
    const live=liveTiers.filter(tier=>buckets.get(tier.key).length);
    if(!live.length)break;
    const total=live.reduce((sum,tier)=>sum+tier.weight,0);
    let point=rng()*total,chosen=live[live.length-1];
    for(const tier of live){
      if(point<tier.weight){chosen=tier;break;}
      point-=tier.weight;
    }
    const pool=buckets.get(chosen.key);
    out.push(pool.splice(Math.floor(rng()*pool.length),1)[0]);
  }
  return out;
}
