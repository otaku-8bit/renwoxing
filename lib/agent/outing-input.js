// 只规整明确的价格和同日时间段，不重写原话、地点名或记忆命令。
const digits='零一二三四五六七八九';
function number(s){
 if(/^\d+$/.test(s))return Number(s);
 const n=s.replaceAll('两','二').replaceAll('〇','零');
 if(!/^(?:[一二三四五六七八九]千零?)?(?:[一二三四五六七八九]百零?)?(?:[一二三四五六七八九]?十)?[零一二三四五六七八九]?$/.test(n)||/[千百][一二三四五六七八九]$/.test(n))return NaN;
 let total=0,count=0;
 for(const c of n){
  if(digits.includes(c))count=digits.indexOf(c);
  else{total+=(count||1)*({十:10,百:100,千:1000}[c]);count=0;}
 }
 return total+count;
}
export function normalizeAmounts(raw){
 return String(raw||'').normalize('NFKC').replace(/(人均|每人|预算|合计|总共|一共|不超过|别超过|最多|上限|控制在|不高于)(\s*(?:是|有|在|约)?\s*[¥￥]?\s*)([零〇一二两三四五六七八九十百千]+)(?=块|元|人民币|左右|上下|以内|以下|封顶|[，,。！？?!\s]|$)/g,
 (all,key,space,n)=>number(n)>0?key+space+number(n):all);
}
function price(line){
 if(/美元|港[币元]|澳[币元]|日元|韩元|欧元|英镑|新台币|[€£$]/.test(line))return '';
 const matches=[...normalizeAmounts(line).matchAll(/(人均|每人|总预算|总共|一共|合计|预算|不超过|别超过)\s*(?:预算|是|有|在|约|不超过|别超过)?\s*[¥￥]?\s*([1-9]\d{0,4})(?:元|块钱?)?(?=以内|左右|[，,。！？?!\s]|$)/g)];
 if(matches.length!==1)return '';
 const [,key,amount]=matches[0];
 return (/人均|每人/.test(key)?'人均':/总|合计|一共/.test(key)?'合计':'预算')+' '+amount+' 元';
}
function clock(period,value,minute){
 let h=number(value),m=minute==='半'?30:Number(minute||0);
 if(h<0||h>23||m>59||!Number.isInteger(h))return null;
 if(/下午|傍晚|晚上/.test(period)&&h>0&&h<12)h+=12;
 if(/中午/.test(period)&&h<4)h+=12;
 return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
}
function windowOf(line){
 const m=line.normalize('NFKC').match(/(早上|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})(?:点|时|:)(半|\d{1,2})?分?\s*(?:到|至|[-~–—])\s*(早上|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})(?:点|时|:)(半|\d{1,2})?分?/);
 if(!m)return '';
 const start=clock(m[1],m[2],m[3]),end=clock(m[4]||m[1],m[5],m[6]);
 return start&&end&&end>start?start+'–'+end:'';
}
export const changesCompany=text=>/(?:改成|换成|改为|换个同行人|改跟|换人|这次|这回)(?:只|就|还是)?(?:和|跟|带|陪|是|由)?(?:我|自己|独自|一个人|爸妈|父母|妈妈|爸爸|朋友|同事|孩子|娃|长辈|女友|男友|对象|家人|老人|外婆|爷爷|奶奶)/.test(text);
export function outingInput(text,history=[]){
 const follow=changesCompany(text)||/^(?:那|然后|还有|要不要|几点|时间|什么时候|需要|怎么|我该|预算|改成|换成|还是)/.test(text);
 let previous=follow&&Array.isArray(history)?history.slice(-6).filter(x=>x?.role==='user').map(x=>String(x.text||x.content||'').slice(0,600)).slice(-2):[];
 if(previous.at(-1)===text)previous.pop();
 let budget='',window='';
 for(const line of [...previous,text]){
  if(/另一次|换个话题|换一趟|重新开始|另外一趟|重新来|清空|不用考虑之前/.test(line))budget=window='';
  if(/记住|忘掉|举例|比如|昨天|上次|日记|[“”「」"]/.test(line))continue;
  const costLine=line.replace(/(?:步行|走路|走|路上|车程|路程)\s*(?:不超过|别超过)\s*[0-9一二两三四五六七八九十百千]+\s*(?:分钟|小时|公里|米)/g,'');
  if(/预算|人均|每人|一共|总共|合计|别超过|不超过/.test(costLine)){
   const next=price(costLine);
   const unchanged=/(?:还是|沿用|照旧|不变|刚才|之前|原来|一样|照上次)/.test(line)&&!/(?:不限|不管|不考虑|取消|改到|改为|改成[\d零一二两三四五六七八九十百千]|[\d十百千]\s*[元块])/.test(line);
   if(next||!unchanged)budget=next;
  }
  const period=windowOf(line);
  if(period||/上午|早上|下午|晚上|中午|[\d一二两三四五六七八九十](?:点|时)|\d[:：]\d/.test(line))window=period;
 }
 const near=!/不用少走|不必少走|不怕走|想多走|不是要少走/.test(text)&&
  /附近|别太远|走不远|不想走远|近一点|不要太远|(?:别|不要|不想|不能)(?:安排)?走(?:得)?太远|少走路|膝盖不好|少折腾|不能走太久/.test(text);
 return {budget,window,near};
}

// 仅用于没查路线、未指定地点的初步讨论。不能凭空承诺返程或改变约定日期。
export function keepIdeaGrounded(text,said,limits){
 let answer=said.replace(/\*\*/g,'').replace(/^(?:一句话建议|一句话安排|我的建议是|建议如下)[：:]\s*/,'');
 if(/迟到|晚到/.test(text))answer=answer.replace(/(?<=[。！])[^。！？\n]*(?:迟到|晚到|原因|什么事|为什么)[^。！？\n]*[？?]\s*$/,'');
 // 未查询预报的思路答复只能给条件式备选。
 const unverified=answer.split(/[。！？\n]/).some(s=>!/如果|假如|要是|万一|若|可能|预报|遇到|担心/.test(s)&&
  /不算暴晒|容易闷热|天气晴朗|不会下雨|肯定下雨|当天气温|最高温度|降水概率|[0-9]℃|天气很热|太阳很晒/.test(s));
 const day=text.match(/下周末|这周末|周末|明天|后天/)?.[0];
 const shifted=day&&!/今天|今日/.test(text)&&/今天|今日/.test(answer);
 const guarantee=/(?:能|可|赶得及|来得及|保证|准时)(?:够|以|在|按时|准时|顺利|轻松|\d|[:：点分前]){0,12}(?:回|返)|回得来/.test(answer);
 if((shifted||guarantee||unverified)&&limits.window&&/带娃|带孩子|带小孩|亲子/.test(text)&&/容易累|少走|走不远|别太累/.test(text)){
  return (day||'')+limits.window+'，带孩子就挑一处近的、能随时坐下休息的地方。先玩一小会儿，孩子还想玩就多待一会儿，累了随时收尾。\n来回路上要多久还没算。'+(/别问|不要问/.test(text)?'记得给回程留时间。':'你们大概从哪个片区出发？');
 }
 return shifted?answer.replace(/^(今天|今日)/,day):answer;
}
