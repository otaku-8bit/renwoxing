import {normalizeAmounts} from './outing-input.js';
// 只做人民币单人餐费的比较；其它币种、区间、多人总额仍交给对话澄清。
export function readFoodBudget(text) {
 const line=normalizeAmounts(text);
 if(!/(?:餐|吃|饭|菜|面馆|咖啡|喝茶|火锅|烧烤|小吃|早茶|酒吧|甜品)/u.test(line))return null;
 if(/美元|港[币元]|澳[币元]|日元|韩元|欧元|新[台币]|英镑|新加坡元|[¥￥$€£]\s*\d+\s*[-~至到]|[€£$]/u.test(line))return null;
 if(/(?:门票|住宿|路费|交通费|全天|一整天|整趟|全程|一共|总预算)/u.test(line))return null;
 const refs=line.match(/人均|每人/g);
 if(refs?.length!==1)return null;
 const m=/(?:人均|每人)\s*(?:餐费|预算)?\s*(不超过|别超过|最多|上限|控制在|不高于)?\s*[¥￥]?\s*(\d+(?:\.\d+)?)\s*(?:元|块钱?|人民币)?\s*(以内|以下|封顶|左右|上下)?/u.exec(line);
 if(!m||Number(m[2])<=0)return null;
 const rest=line.slice(m.index+m[0].length);
 if(/^\s*(?:[-~～到至万千百折成起多余]|以上|起步|美金|一位起)/u.test(rest))return null;
 return {amount:Number(m[2]),kind:m[1]||['以内','以下','封顶'].includes(m[3])?'limit':'reference'};
}

export function foodBudgetEvidence(items,budget) {
 if(!budget)return {};
 const matches=[],above=[],unknown=[];
 for(const p of items) {
  if(p.source==='sample')continue;
  const food=p.typeLabel
   ? /(?:餐饮|餐厅|菜馆|茶艺|咖啡|甜品|饮品|酒吧|面馆)/u.test(p.typeLabel)
   : ['coffee','dinner'].includes(p.category);
  if(!food)continue;
  const key=p.id||p.name;
  if(!key)continue;
  const amount=Number(p.costPerPerson);
  if(!Number.isFinite(amount)||amount<=0)unknown.push(key);
  else if(amount>budget.amount)above.push(key);
  else matches.push(key);
 }
 if(!matches.length&&!above.length&&!unknown.length)return {};
 return {foodBudget:{perPersonCNY:budget.amount,kind:budget.kind,atOrBelow:matches,above,unpriced:unknown,
  notice:'只对照地图所列参考人均。unpriced 表示未提供；reference 表示用户给的大致价位，limit 表示明确上限。实际点单金额未知。'}};
}
