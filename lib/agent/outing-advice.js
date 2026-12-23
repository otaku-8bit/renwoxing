import {pickScenes} from './scenes.js';
import {clock, span} from './outing-choice.js';

// 只看当轮明确的同行情况。已有的场景规则负责一般偏好，这里只补一个实际取舍。
function context(text) {
 const line=String(text||'').replace(/“[^”]*”|「[^」]*」|「[^」]*$|关于[^，。！？\n]{1,10}的(?:电影|书|展览)|(?:昨天|上次|之前|日记里|举例)[^，。！？\n]*/g,'')
  .replace(/(?:这次|现在|今天)?(?:不再|不要|不|没)(?:和|跟|带|陪)(?:着|上)?(?:我)?(?:朋友|同事|爸妈|爸爸|妈妈|长辈|孩子|娃|小孩|宝宝|对象|伴侣)/g,'')
  .replace(/(?:朋友|同事|爸妈|爸爸|妈妈)(?:说|告诉我|推荐的)/g,'');
 const scenes=pickScenes({text:line});
 const has=key=>scenes.includes(key);
 const multiple=has('kids')&&has('elders')||has('family')&&has('couple');
 const kind=multiple?'family':['kids','elders','friends','couple','solo','family'].find(has);
 return {kind,line};
}
const concise=/只(?:需要|要|查|看|报|说|给)(?:我)?(?:个)?(?:地[址点]|路线|距离|时间|价格|费用|结论|结果|名字|店名|交通|天气)|(?:不要|不需要|不用|别)(?:再)?(?:给我|给|补充)?(?:建议|解释|提醒|多说)|不用你安排/;
const fixed=/时间紧|赶时间|别耽误|赶车|赶飞机|赶高铁|末班|检票|固定时间|预约了|订好了|已订|必须|不能晚|最晚|不能迟到|准时|按时[回返]|前[回返]|票已买|买了.{0,5}票/;
const dining=art=>['coffee','food','dinner'].includes(art);

// 返程只用实际核过方向的步行估时。没余量时不暗示可以继续逛。
function turnBack(row) {
 const route=row.back;
 const minutes=route?.result?.minutes;
 if(route?.mode!=='walking'||route.result?.source!=='amap'||!Number.isInteger(minutes)||minutes<=0||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.finish)||!Number.isFinite(row.spare))return '';
 const leave=span(row.finish)-minutes;
 if(leave<0)return '';
 if(row.spare<10)return '遇到排队就早点折返，别把回程时间挤掉。';
 return '按这次估算，约 '+clock(leave)+' 开始往回走，给路上留点余地。';
}

export function sceneAdvice(text,policy,row,other) {
 if(!row?.stops?.length||concise.test(text))return '';
 const {kind,line}=context(text);
 const meal=row.stops.length===1&&dining(row.stops[0].art);
 const back=turnBack(row);
 const constrained=row.back||policy.roundTrip||policy.otherReturn||fixed.test(line)||
  row.stops.some(stop=>stop.ticketLocked||stop.fixedStart||stop.ticketId);
 const room=!constrained&&row.stops.length===1&&Number.isFinite(row.spare)&&row.spare>=45;
 const chat=meal&&policy.chat&&!/外带|带走|打包|外卖|不想坐/.test(line);
 const privatePlan=/惊喜|保密|不想发|不要发|别发|不发|不用发|不想分享|不要分享|不想问|别问/.test(line);
 if(policy.knee||/轮椅|无障碍|推车|膝盖疼/.test(line.replace(/(?:不用|不需要|不带|没带|不坐)(?:轮椅|无障碍|推车)/g,''))){
  return '先确认从下车点到入口有没有台阶，哪里能坐下歇脚。'+back;
 }
 if(kind==='family')return '先留出大家都想参加的那一段，其他活动看当天的精力。'+back;
 if(kind==='kids'){
  if(/午睡|午休/.test(line)&&!/(?:不用|不需要|不要|不|没)(?:午睡|午休)/.test(line))return '给午休留出时间，排队太久的项目可以下次再玩。'+back;
  return '可以从孩子最感兴趣的部分开始，累了就早点收尾。'+back;
 }
 if(kind==='elders'){
  if(meal)return '如果要等位，可以先看预计要等多久，再决定要不要留下。'+back;
  return '先留出长辈最期待的那一段，其他活动按大家的节奏来。'+back;
 }
 if(kind==='friends'){
  if(privatePlan)return (meal?'提前确认能不能坐在一起。':'先定好一个好认的会合点。')+back;
  if(/晚到|分批|陆续|下班时间不同|到得晚|有人.{0,4}迟到/.test(line))return '把具体入口发给大家，晚到的人可以直接来会合。'+back;
  return (meal?'先确认能不能坐在一起，再把分店地址发给同行的人。':'先和大家对一下最早要走的时间，方便一起收尾。')+back;
 }
 if(kind==='couple'){
  const check=chat?'可以先问店里能不能坐下来聊天。':'';
  if(back)return check+back;
  if(privatePlan)return check+'先把会合的具体入口认准，省得到时来回找。';
  if(room&&!/只去一|只想|只要|只聊|不要再|不想再|别再|不加|别加|不想逛|不散步|不换|不想换|别换|不打算走|别安排第二/.test(line)){
   return check+(chat?'聊得开心就再坐一会儿，之后怎么过可以一起定。':'先享受这一站，之后想继续还是收尾，可以到时一起决定。');
  }
  return check+'把碰头点发给对方，确认一下方不方便。';
 }
 if(back)return (chat?'先确认店里有堂食座位。':'')+back;
 if(kind==='solo'){
  if(meal&&/套餐|单人餐|起订/.test(line))return '下单前先看单人能不能用，有没有最低消费。';
  return room?'喜欢就多留一会儿，尽兴了就收尾，不用凑满时段。':'先保留自己最想做的一件事，给返程留点余地。';
 }
 if(chat)return other?'先确认能堂食、有座位，再从两家里挑一处。':'先确认能堂食、有座位再出发。';
 return '';
}

const hints={
 couple:'有余量时留一个两人能一起决定的环节。时间紧时只约核心活动，勿承诺现场氛围。',
 kids:'把孩子最期待的放在前面，具体说在哪一步能收尾。没有路线就不报返程时刻。',
 elders:'先问或沿用长辈想做的事。用户明确不便时，说明到入口哪一段仍待核实。',
 friends:'给一个具体会合办法，提到分批到场才说明迟到的人怎么加入。',
 solo:'照顾独自活动的节奏，给自然收尾的时机。选套餐时核对单人适用条件。',
 family:'给一段大家可共同参与的活动，分开行动时才建议会合办法。'
};
export function sceneGuidance(text){
 if(!text||concise.test(text)||!/安排|推荐|规划|去哪|怎么[过玩]|约会|聚会|出游|想去|帮我[找挑选]|没头绪|改成|换成/.test(text))return '';
 const {kind,line}=context(text);
 if(!kind)return '';
 if(fixed.test(line))return '先保住明确的截止时间或场次，有冲突只建议缩短自由活动，不能改动固定安排。';
 return hints[kind];
}
