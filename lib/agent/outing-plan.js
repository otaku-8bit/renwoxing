import {sceneAdvice} from './outing-advice.js';
import {poiPhotoUrls} from '../photo-url.js';
// 本轮候选与路线只在内存中使用。既不改用户的必去清单，也不从模型回复推断同行人数。
import {capExceeded,clock,legFor,originOf,price,span,stayMinutes,walking} from './outing-choice.js';
import {changesCompany,outingInput} from './outing-input.js';

function headcount(text){
 const n=text.match(/(?<![\d十])(\d{1,2}|[一二两三四五六七八九十])个?人(?!均)/)?.[1];
 if(n)return Number(n)||(n==='两'?2:'零一二三四五六七八九十'.indexOf(n));
 if(/(?:陪|带|跟|和)(?:我)?(?:爸妈|父母)(?!和|还有|、)/.test(text))return 3;
 if(/(?:陪|带|跟|和)(?:我)?(?:妈妈|爸爸|女朋友|男朋友|对象)(?!和|还有|、)/.test(text))return 2;
 return null;
}
export function outingPolicy(text,past,limits=outingInput(text,past)){
 const previous=past.filter(t=>t.role==='user').map(t=>t.content||t.text).slice(-2).join('\n');
 const switched=changesCompany(text)&&!/重新开始|换个话题|另一次|另外一趟|换一趟|不考虑之前/.test(text);
 const ask=/挑|帮我选|安排|推荐|找[个家一几]|适合在哪|去哪[里儿]|具体地方|约会|聚会|规划|行程/;
 if(/不要推荐|不需要推荐|别推荐|先不查|不用查|别查|不查地图|只问|只想知道|只问问|只聊|不联网|只要文字|不(?:用|要)出方案|不用安排|仅查|怎么称呼/.test(text))return null;
 if(!ask.test(text)&&!(switched&&ask.test(previous)))return null;
 const hard=text.match(/(?:步行|走路|走)(?:最多|不超过|别超过|不能超过|控制在|不要超过)?\s*(\d{1,4})\s*(分钟|米)/);
 const knee=/膝盖不好|走不远|腿脚不便|不能走太久|不方便走路/.test(text);
 const short=!!hard||knee||outingInput(text.replaceAll('附近','')).near;
 const walkOnly=short||/步行往返|全程步行|只走路|只步行|徒步往返/.test(text);
 const joined=switched?previous+'\n'+text:text;
 const roundTrip=!/不用返回|无需返回|不回起点|单程|不用回/.test(text)&&/回到?原点|返回原地|原路返回|回到?(?:出发点|集合点|起点)|回到?同一(?:个)?(?:地铁)?站|往返/.test(joined);
 const otherReturn=!roundTrip&&!/不用回|不考虑返程/.test(text)&&/赶回|回家|返程|回到|返回/.test(joined);
 if(!short&&!limits.budget&&!switched&&!roundTrip&&!otherReturn&&!(limits.window&&/安排|规划|行程/.test(text)))return null;
 const cap=hard?{value:Number(hard[1]),unit:hard[2]}:{value:knee?5:10,unit:'分钟'};
 const count=headcount(text);
 const chat=!/不想聊|不用聊|不想坐|不喝咖啡|不要咖啡/.test(text)&&/聊聊|聊天|聊会|坐坐/.test(switched?previous+'\n'+text:text);
 const directAsk=/指定|必去|一定要去|只去|这几[家个处]|必须去|只能去|我选的|对比|比较|二选一|只查|不要改|要不要带|要带什么|准备什么|买花|送花/.test(text);
 if(directAsk)return null;
 const compare=short&&chat&&!roundTrip&&!otherReturn&&!/只[选去挑要给推荐找]+一|不要备选|不喝|别选|不去|无糖|过敏|忌口|宠物|无障碍|儿童|安静|素食|包间|禁烟|不吃|不要连锁|非连锁|不要咖啡|不要星巴克/.test(joined);
 const max=Number(limits.budget.match(/\d+/)?.[0])||null;
 const perPerson=limits.budget.startsWith('人均');
 const total=limits.budget.startsWith('合计');
 const limit=perPerson?max:total&&count?max/count:null;
 const timing=limits.window.split('–');
 const instruction=[
  switched&&'重新查地点并交一份新建议。仅沿用未变的时段、预算与集合片区，不能复用上一轮推荐作为证据。',
  count&&'这轮按'+count+'人参考。',
  short&&chat&&'用户希望聊天，先查集合点，再用 nearby_places 查附近 0.3 公里内能坐下聊天的店，优先参考人均有据的一家，不用凑景点。只提交已核实步行的首站。',
  roundTrip&&chat&&'先找出发站，再用 nearby_places 搜索站旁 0.3 公里的咖啡店，核对一个合适候选的往返即可。',
  roundTrip&&'要返回起点，填 originRef，去程和返程须分别估算。出发地不能当作游玩站。',
  !short&&'给了起点时用 originRef 标注，核实去程与各段交通。没有出行时段不要猜返程时间。',
  short&&'以一处为主。查集合点和第一站之间的步行路线，有片区无具体起点时可用片区内同名地铁站作假设。用 originRef 填查到的集合点 ID，集合点不算游玩一站。建议累计步行不超'+cap.value+cap.unit+'，可省略的地点不要交进卡片。',
  '按本轮地图 ID 提交 present_plans，核对参考人均。缺价格不估总价，未核实座椅、电梯、坡度及当天余位。'
 ].filter(Boolean).join('');
 return {text,switched,short,walkOnly,chat,compare,roundTrip,otherReturn,knee,cap,count,explicit:!!hard,limit,timing,instruction,...limits,firstDate:!switched&&!/不是第一次|不是约会|不约会|非首次/.test(text)&&/约会|初次见面/.test(text)&&/第一次|初次|首次/.test(text)};
}

// 每加一站，重算从当天起点出发到最后一站（含用户明确要求的返回起点）。
// 拒绝的站点不能污染此前已通过的步行、费用和时间小计。
function evaluate(plan,policy,evidence){
 const origin=originOf(plan,evidence);
 const stops=plan.stops.filter(s=>s.placeId!==origin?.id);
 const {timing,short,cap,roundTrip}=policy;
 const available=timing[1]?span(timing[1])-span(timing[0]):null;
 let last=null;
 const legs=[];
 let stay=0,subtotal=0,priced=0;
 const reject=reason=>({last,reason});
 for(const [i,stop] of stops.entries()){
  const p=evidence.places.get(stop.placeId);
  if(p?.source!=='amap'||!stop.location)return reject(stop.name+'缺少可核对的地图信息。');
  const amount=price(p);
  if(amount&&policy.limit!=null&&subtotal+amount>policy.limit)
   return reject(stop.name+'的参考人均约 '+amount+' 元，加上这站会超出预算。');
  if(amount){subtotal+=amount;priced++;}
  stay+=stayMinutes(stop);
  const start=i?stops[i-1].placeId:origin?.id;
  const outbound=legFor(evidence,start,stop.placeId,policy.walkOnly);
  if(outbound)legs.push(outbound);
  if(!outbound&&(i||origin||policy.explicit||policy.knee||roundTrip))
   return reject(stop.name+'的'+(policy.walkOnly?'步行':'接驳')+'时间还没核实。');
  const back=roundTrip&&legFor(evidence,stop.placeId,origin?.id,policy.walkOnly);
  if(roundTrip&&!back)return reject('从'+stop.name+'返回集合点的时间还没核实。');
  const all=back?[...legs,back]:legs;
  const minutes=all.reduce((sum,r)=>sum+r.result.minutes,0);
  const walk=all.filter(walking);
  const meters=Math.round(walk.reduce((sum,r)=>sum+r.result.distanceKm*1000,0));
  const walked=walk.reduce((sum,r)=>sum+r.result.minutes,0);
  if(short&&capExceeded(cap,meters,walked))
   return reject('算上'+stop.name+(back?'和返程':'')+'要走约 '+meters+' 米、'+walked+' 分钟，路有些长。');
  const used=minutes+stay;
  const spare=available==null?null:available-used;
  if(spare!=null&&spare<0)
   return reject(stop.name+'按默认停留时间'+(back?'加往返路程':'')+'算，会超出 '+(-spare)+' 分钟。');
  last={plan,origin,stops:stops.slice(0,i+1),minutes,meters,walked,subtotal,priced,stay,spare,used,back,
   legs:[...legs],finish:available==null?null:clock(span(timing[0])+used)};
 }
 return {last,reason:''};
}

function estimate(row,policy){
 const {count}=policy;
 const ref=row.priced?'参考人均约 '+Number(row.subtotal.toFixed(2))+' 元'+(count?'，按 '+count+' 人约 '+Number((count*row.subtotal).toFixed(2))+' 元':''):'';
 return ref+(row.priced<row.stops.length?(ref?'，另有费用待核实':'费用待核实'):'');
}
function compare(a,b,policy){
 // 先保障行动条件和有证据的预算，再在同等条件下取舍。
 if(policy.knee&&a.meters!==b.meters)return a.meters-b.meters;
 // 约会选聊天落点时，步行差不超过一分钟，保留模型选出的主选，不因更便宜就改换店铺。
 if(policy.firstDate&&Math.abs(a.walked-b.walked)<=1&&a.priced===b.priced)return 0;
 if(policy.budget&&a.priced!==b.priced)return b.priced-a.priced;
 if(a.walked!==b.walked)return a.walked-b.walked;
 if(a.priced&&b.priced&&a.subtotal!==b.subtotal)return a.subtotal-b.subtotal;
 return a.meters-b.meters;
}
function card(row,variant,evidence,policy){
 const {plan,stops}=row;
 const lead=policy.knee?'优先少走，入口台阶还要确认。':policy.firstDate?'第一次约会，先看哪家有座。':policy.count===1?'找一处歇歇脚。':policy.count>2?'先确认大家能坐在一起。':'选一处坐坐就好。';
 const choiceIntro=variant==='primary'?lead+(policy.window?policy.window+'，':'')+'从'+row.origin.name+'算起。':'';
 return {...plan,title:stops[0].name,stops,cost:null,backAt:'',...(variant?{variant,choiceIntro,detail:'步行 '+row.walked+' 分钟 · '+(row.priced?(policy.count?policy.count+' 人约 '+Number((policy.count*row.subtotal).toFixed(2)):'人均约 '+row.subtotal)+' 元':'价格待核实'),photoUrls:poiPhotoUrls(evidence.places.get(stops[0].placeId))}:{})};
}
function reasonFor(a,b){
 if(!b)return '';
 if(a.walked>b.walked&&a.walked-b.walked<=1)return '两处只差约 1 分钟，现场看哪家有座再定。';
 if(a.walked<b.walked)return '比备选少走约 '+(b.walked-a.walked)+' 分钟。';
 if(a.priced&&b.priced&&a.subtotal<b.subtotal)return '两家步行用时相近，这家参考人均低约 '+Number((b.subtotal-a.subtotal).toFixed(2))+' 元。';
 if(a.meters<b.meters)return '比备选少走约 '+(b.meters-a.meters)+' 米。';
 if(a.priced&&!b.priced)return '这家有人均参考，比较好估算开销。';
 return '两家都近，到了再看哪家有空位。';
}
function tripText(row,policy){
 const {origin,legs,back,stops,spare,finish,minutes,walked,meters,stay}=row;
 const lines=[];
 if(origin&&legs.length){
  const first=legs[0].result;
  lines.push('若从'+origin.name+'出发，'+(walking(legs[0])?'步行约 '+Math.round(first.distanceKm*1000)+' 米、'+first.minutes+' 分钟':'首段约 '+first.minutes+' 分钟')+'。');
 }else if(policy.short)lines.push('还没核实到入口的路程，可以先约在目的地门口。');
 if(back||stops.length>1){
  const whole=back?'往返':origin?'去程和转场':'站间交通';
  lines.push(whole+'约 '+minutes+' 分钟'+(walked?'，其中步行约 '+meters+' 米':'')+'。');
 }
 if(spare!=null){
  const end=back?'回到集合点':'结束';
  const pace=spare<10?'只剩 '+spare+' 分钟余量，建议少停留一会儿。':'';
  lines.push((origin?'':'从首站算，')+'按停留 '+stay+' 分钟估算，约 '+finish+' '+end+'。'+pace);
 }
 if(policy.otherReturn)lines.push('回程还没计入，暂时不能确定能否赶上。');
 else if(!back&&spare!=null)lines.push('未计返程和排队。');
 return lines.join('');
}
function render(row,policy,other,reason){
 const {window,budget,count,switched}=policy;
 const names=row.stops.map(s=>s.name).join(' → ');
 const first=policy.firstDate;
 const intro=first&&row.stops.length===1?'第一次约会，先约一站就好。':policy.knee?'这次先照顾腿脚，少换地方。':'';
 const suggestion=(window?window+'，':'')+'建议去'+names+'。';
 const amount=budget?budget.replace(/^合计/,'总预算').replace(/^人均/,'人均预算')+'。':'';
 const ref=estimate(row,policy)+(row.priced?'，不含交通，实际看点单。':'。');
 const time=tripText(row,policy);
 const note=sceneAdvice(policy.text,policy,row,other);
 const stamp=Date.parse(evidenceDate(row));
 const checked=Number.isFinite(stamp)?' · '+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(stamp)+' 查询':'';
 const source='高德地图'+checked+(switched?' · 原安排未改。':'');
 const notice=row.stops.some(p=>p.art==='museum')?'先核实当天开放和预约。':'';
 const cost=amount+(count&&!row.priced?'按 '+count+' 人，':'')+ref;
 return [intro+suggestion,time+reasonFor(row,other),cost,reason?'备选先不排。'+reason:'',notice+note,source].filter(Boolean).join('\n');
}
function evidenceDate(row){return row.legs[0]?.result.fetchedAt||row.checkedAt;}

export function checkedOuting(plans,policy,evidence){
 if(!policy||!plans.length)return null;
 // 有时模型自己交出两家店。仅当两份单站方案从同一点出发、步行均可核对时合并展示。
 if(policy.compare&&plans.length===2&&plans.every(p=>p.stops.length===1&&['coffee','food','dinner'].includes(p.stops[0].art))){
  const [a,b]=plans,origin=originOf(a,evidence);
  if(origin?.id&&origin.id===originOf(b,evidence)?.id&&a.stops[0].placeId!==b.stops[0].placeId&&
     plans.every(p=>legFor(evidence,origin.id,p.stops[0].placeId,true))){
   return checkedOuting([a],policy,{...evidence,comparison:b});
  }
 }
 const accepted=[],paragraphs=[];
 for(const plan of plans){
  let {last,reason}=evaluate(plan,policy,evidence);
  let other=plans.length===1&&evidence.comparison?evaluate(evidence.comparison,policy,evidence).last:null;
  if(other&&(!last||compare(last,other,policy)>0)){
   [last,other]=[other,last];reason='';
  }
  if(!last){if(reason)paragraphs.push(reason);continue;}
  last.checkedAt=evidence.places.get(last.stops[0].placeId)?.fetchedAt;
  paragraphs.push(render(last,policy,other,reason));
  accepted.push(card(last,other?'primary':null,evidence,policy));
  if(other){
   paragraphs.push('如果人多，可以改去'+other.stops[0].name+'。从同一集合点步行约 '+other.meters+' 米、'+other.walked+' 分钟。'+estimate(other,policy)+'。');
   accepted.push(card(other,'alternative',evidence,policy));
  }
 }
 if(!accepted.length)paragraphs.push('这次还没找到能稳妥排进去的地点。'+(policy.roundTrip?'先核实往返路线，再决定停留多久。':'可以换个碰头点，或缩小范围再找。'));
 return {plans:accepted,text:paragraphs.join('\n\n'),ask:null};
}
