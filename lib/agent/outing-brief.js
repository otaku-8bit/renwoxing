import {changesCompany} from './outing-input.js';
// 跨页仅允许用户看得见、能取消的短标签。模型回复和自由文本不能成为日程指令。
const scenes=[
 ['初次约会',/第一次(?:和她|和他|跟她|跟他)?约会|初次约会|第一次见面约会/],
 ['陪长辈',/(?:带|陪|和|跟)(?:着|上|我|家里)*?(?:爸妈|父母|爸爸|妈妈|长辈|爷爷|奶奶|外婆|外公|姥姥|姥爷|老人)/],
 ['亲子出行',/亲子游|带娃|带(?:着|上)?(?:孩子|小孩|宝宝)/],
 ['朋友聚会',/朋友聚会|朋友聚餐|和朋友一起|跟朋友出去/],
 ['独自出行',/独自出行|自己一个人|我一个人|只有我(?:自己)?去|我自己去|我独自去/]
];
const wishes=[
 ['想多聊天',/想聊天|多聊|好好聊|聊聊天|适合聊天|方便聊天/],
 ['节奏宽松',/轻松|悠闲|慢慢逛|别太赶|不用太赶|不想太累/],
 ['少走路',/少走路|少步行|少走点路|不想走太多路|走不远|别安排走太远|不能走太远/],
 ['少换乘',/少换乘|少换车|尽量直达/]
];
const allowed=new Set([...scenes,...wishes].map(([label])=>label));
function clean(labels){
 if(!Array.isArray(labels))return [];
 return [...new Set(labels.filter(x=>allowed.has(x)))].slice(0,4);
}
export function outingBrief(text,history){
 const lines=(Array.isArray(history)?history:[]).slice(-6).filter(x=>x?.role==='user').map(x=>x.text);
 let labels=[];
 for(const value of [...lines,text]){
  if(typeof value!=='string'||value.length>600)continue;
  if(/今天我自己|换个人|这次我自己|换个话题|另一次|重新开始|换一趟|另外一趟|忘掉|别记|别带上|不用考虑|不再考虑|改主意/.test(value))labels=[];
  if(changesCompany(value)&&!/比如|举例|[“”「」"]|日记/.test(value))labels=[];
  if(/假设|比如|如果|举例|[“”「」"]|日记/.test(value))continue;
  for(const part of value.split(/[，。！,;；\n]|但是|不过/)){
   if(/上次|以前|昨天|曾经|过去/.test(part))continue;
   if(/不是|不想(?!太累|走太多路)|不用(?!太赶)|不要|取消|不需要|别再|不考虑|不必/.test(part)){labels=[];continue;}
   const found=scenes.filter(([,re])=>re.test(part));
   if(found.length>1){labels=[];continue;}
   if(found.length===1&&labels[0]!==found[0][0])labels=[found[0][0]];
   for(const [label,re] of wishes)if(re.test(part))labels.push(label);
  }
 }
 return clean(labels);
}
// 每个安排按日期和实际加入的地点绑定。删除或移出当天后不再生效。
export function retainBriefs(old,ws,notes,previous){
 const result=[];
 const accepted=clean(notes);
 const existing=new Set(previous?.days.flatMap(d=>d.items.map(x=>x.id)).concat(previous.pool.map(x=>x.id))||[]);
 for(const day of ws.days){
  const ids=day.items.map(x=>x.id);
  const added=accepted.length?ids.filter(id=>!existing.has(id)):[];
  const prior=old?.find(b=>b.date===day.date);
  const kept=prior?.ids.filter(id=>ids.includes(id))||[];
  if(added.length)result.push({date:day.date,ids:added,notes:accepted});
  else if(kept.length)result.push({date:day.date,ids:kept,notes:clean(prior.notes)});
 }
 return result.length?{outingBriefs:result}:{};
}
export function briefFor(plan,date){
 if(!plan.workspace||!plan.outingBriefs?.length)return [];
 const active=date||(plan.workspace.days.length===1?plan.workspace.days[0].date:null);
 return retainBriefs(plan.outingBriefs,plan.workspace).outingBriefs?.find(b=>b.date===active)?.notes||[];
}
