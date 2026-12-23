import {usablePersonalNote} from './personal-scope.js';
// 只提取能映射到公交接口的偏好。无把握时让模型澄清，不自动替用户取舍。
const rules = [
 ['lessWalking',/少(?:走(?:点|些|一点|几步)?(?:路)?|步行)|(?:步行|走路)(?:距离)?(?:最少|最短|少点|越少越好)|不想走太多路|尽量别走路|(?:别|不要|不想)(?:安排)?走(?:得)?太远|走不远|不能走太远/],
 ['fewerTransfers',/少(?:换乘|换车|转车)|(?:换乘|换车|转车)(?:次数)?(?:最少|越少越好)|尽量直达|不想换车/],
 ['fastest',/最快|耗时最短|(?:时间|速度|效率)优先|赶时间|用时最短/]
];
function match(text){
 const line=String(text||'').normalize('NFKC').split(/[,。;!\n]|但是|不过|(?=今天|现在|这次|本次)/)
  .filter(part=>!/(?:上次|那次|以前|之前|当时|昨天|过去|曾经|上回)/.test(part)).join('，');
 const hits=rules.filter(([,re])=>re.test(line));
 if(!hits.length)return;
 if(/忘掉|忘记|取消|别记|删掉|不用|不必|不需要|不考虑|不再|不赶时间|不求最快|不要最快|不要(?:再|优先)?少|别(?:再|优先)?少|不是|举例|假设|如果|[“”「」"]/.test(line))return null;
 if(hits.length===1)return hits[0][0];
 const preferred=hits.filter(([,re])=>new RegExp('(?:优先|首选|更想|改为|改成)(?:考虑)?(?:'+re.source+')|(?:'+re.source+')优先').test(line));
 return preferred.length===1?preferred[0][0]:null;
}
export function resolveTransitPreference({text,tripNotes=[],personalNotes=[]}){
 for(const value of [text,tripNotes.join('，'),personalNotes.filter(usablePersonalNote).join('，')]){
  const result=match(value);
  if(result!==undefined)return result||undefined;
 }
}
export const transitAdvice='公交只按实际返回的 strategy 解释选择。缺失的步行距离和换乘次数是未知，不能说成零。用户同时要求省时、少走或少换乘且选择冲突时，先问哪项优先。';
