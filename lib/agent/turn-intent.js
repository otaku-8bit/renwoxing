import {mentionsCompanion,usablePersonalNote} from './personal-scope.js';
import {tripDate, tripDates} from '../trip.js';
import {simpleForecastQuery,chinaDate} from './weather.js';

export function plannedStart(plan,date){
  const day=plan.workspace?.days?.find(item=>item.date===date);
  return day?.startTime??plan.request.dailyStartTimes?.[date]??plan.request.startTime;
}

// Only a question about the recorded start of a specific day. Advice, station departures,
// actual departure, or anything after the question goes through the normal conversation.
const departureQuestion = /^(?:请问|请告诉我|告诉我)?[，,]?(这天|当天|今天|明天|后天|第[一二三四五六七1234567]天|\d{4}-\d{2}-\d{2})?(?:我们|我)?(?:计划|安排|预计)?(?:几点|什么时候)(?:出发|出门)(?:呀|啊|呢|来着)?[?？。!！]*$/u;

function departureFact(text,plan,{today=chinaDate(Date.now()),activeDate=null}={}) {
  const match = departureQuestion.exec(String(text || '').replace(/\s+/g, ''));
  if (!match || !plan?.request) return null;
  const dates = tripDates(plan.request);
  const when = match[1];
  let date;
  if (!when) {
    if (dates.length !== 1) return null;
    date = dates[0];
  } else if (when==='这天'||when==='当天') {
    date=activeDate||(dates.length===1?dates[0]:null);
  } else if (when.startsWith('第')) {
    const digit = when[1];
    const index = /[1-7]/.test(digit) ? Number(digit) - 1 : '一二三四五六七'.indexOf(digit);
    date = dates[index];
  } else if (['今天', '明天', '后天'].includes(when)) {
    date = tripDate(today, ['今天', '明天', '后天'].indexOf(when));
  } else {
    date = when;
  }
  if (!date || !dates.includes(date)) return null;
  const time = plannedStart(plan,date);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) return null;
  return {date,time};
}

function formatDeparture({date,time},label='行程里安排的是'){
  const [, month, number] = date.split('-');
  return `${label} ${Number(month)} 月 ${Number(number)} 日 ${time} 出发。`;
}

export function knownDepartureReply(text,plan,options={}){
 const start=departureFact(text,plan,options);
 return start?formatDeparture(start,options.label):null;
}

// 只读试算和保存备选分别判断。只看本轮原话，不能从历史对话继承写入权限。
const normalize = text => String(text ?? '').normalize('NFKC').replace(/\s+/g,'');
const clauses = line => line.split(/[,。;!]|(?<=\?)|然后|并且|同时|顺便|不过|但是|(?<!别|不|要)(?=再帮我)/u).filter(Boolean);
const stop = /(?:^|先|就|还是)算[了啦]|等等|先放着|等一下|停一下|先缓缓|还是别了|先别了|只读|取消(?:保存|备选|操作)|不(?:要|用|必)了/;
const veto = /(?:别|不必|不许|不要|不用|不想|暂时?不|先不|无需|禁止|不需要|不让你)(?:再|给我|帮我|直接|真的|实际){0,2}(?:往.{1,8}里|把.{1,16}|[给为].{1,12})?(?:动|修改|改|调|写|存|保存|加|添|创建|生成|出草稿|删|移|换|备|执行|应用|采用|更新|安排|排进|落地)|不(?:改|保存|存了|备了)|(?<!走|逛|跑|吃|玩)不动/;
const preview = /只(?:是)?想(?:知道|看|问|比较|了解|听)|只(?:看看|看一下|看下|比较|做对比|问问|查|算)|仅(?:比较|作比较|看)|先(?:看看|看下|看一下|看一看|算算|比较|对比|问问)|试算|模拟|预演|预览|试试看|合适再说|再决定/;
// 排除「比较喜欢咖啡」等程度副词。
const compare = /^(?:帮我|请|我想|先)?(?:对比|比较(?:下|一下|这|两|方案|第|提前|晚|早|.{1,20}(?:和|与|还是)))/;
const consequence = /来得及|来不及|赶得上|赶得及|赶不上|来不来得及|能赶上|会不会|会怎样|会怎么样|会影响|有什么影响|会错过|哪(?:个|种|一版|一套|条).{0,6}更(?:稳|好|快|合适|省|顺路)/;
const conditional = /如果|假如|假设|(?<!主|只)要是/;
const scope = /第[一二三四五六七八九十\d]+[天站]|上午|下午|晚上|明天|今天|后天|(?:改|动|修改)(?:时间|日期|出发|返程|交通方式|住宿|车票|酒店|预算)/;
const edit = /(?:帮我|替我|直接|请|就|再|并|把|将|第[一二三四五六七\d]天).{0,26}?(?:改|调成|调整|加到|加入|删|安排|排(?:进|第|明天|一下)|创建|生成|换成|换到|移到)|(?:出|给|生成|创建)(?:一份|一版|个|一张)?(?:可编辑)?草稿|^(?:改成|改到|换成|换到|保存到|存成|添加|删掉)|(?:帮我|请).{0,12}草稿/;

// 「找几个备选」只查资料。「备一家」「把这家存为备选」才是保存动作。
const backupAction = /(?<!准)备(?:下|上|好|[一两二三四\d]?[个家处间条份])|(?:保存|准备|存为|存成|存到|存入|加入|添加|加到|加为|加个|加一个|留下|留个|留一|留作|设为|设成|列为|放入|放进|记作|记为|把.{1,20}作为).{0,30}(?:备选|替补)|(?:备选|替补).{0,12}(?:存下|保存下来|加进去)/;
const uncertain = /[?吗么]|要不要|能不能|可不可以|是否|怎么|能否|如何|想知道|有哪些|建议|推荐|考虑|听说|比如|举例|据说|说过|之前|刚才|已经|备好了|备过|备下了|备好没|存过|放过|再说|试试|算不算|好不好|行不行|解释|意思|准备(?:看|查|找|问)/;

export function isPreviewOnly(text) {
  let readOnly=false, requestedEdit=false;
  for(const part of clauses(normalize(text))){
    if(stop.test(part))return true;
    if(veto.test(part)){
      // “不要安排太早”是排程条件。“别改我的行程”则禁止本轮生成草稿。
      if(/(?:不要|不用|别|不想)安排(?:太|得|在|到|早|晚|户外|室内|爬山|购物)/.test(part))continue;
      if(!scope.test(part))return true;
      readOnly=!requestedEdit;
      continue;
    }
    if(preview.test(part)||compare.test(part)||consequence.test(part)||
       (conditional.test(part)&&!/就(?:直接|帮我|把|改|加|删|换|排|备|存)/.test(part))){
      // 独立的附带问题不抵消明确编排，但“把午餐改到一点，会影响下一站吗”只做试算。
      if(!(requestedEdit&&/^(?:再|也)(?:看看|查|问)/.test(part)))readOnly=true;
      continue;
    }
    if(edit.test(part)){requestedEdit=true;readOnly=false;}
    if(backupAction.test(part))readOnly=false;
  }
  return readOnly;
}

export function canSaveBackup(text,previewOnly=isPreviewOnly(text)) {
  const line = normalize(text);
  if (!line || veto.test(line) || conditional.test(line) || previewOnly) return false;
  // 不把改口、转述、引用的命令或询问当成用户授权。
  if (/[「」『』“”"?]|举(?:个|一)?例|打个比方|只是示例|先(?:介绍|说说|推荐)|取消|说错了|还是别|先不|别给|不要|不用|不必|不许|不准|不可以|不能|不需要|无需|没有让|没让|没说|禁止|不想|说过[,。:]|用户说|(?:改成|还是|或者)第.{1,4}站/.test(line)) return false;
  if (!/第.{1,4}(?:站|个(?:目的点|地点))|首站|备选|替补|(?:给|为)(?!我备)[^,。;!]{1,18}备/.test(line)) return false;
  return clauses(line).some(part => backupAction.test(part) && !uncertain.test(part) &&
    !preview.test(part) && !compare.test(part) && !consequence.test(part));
}

// 持久偏好只能来自本轮明确的原话。模型可以补充会话信息，不能选择持久范围、
// 替用户改写偏好或把查到的资料带入其他行程。无法准确拆分时交回对话澄清。
// 地址和一次性的行程操作不能变成偏好，既不进入长期记忆，也不交给模型自行保存。
const privateDetail=/地址|住址|家庭住|住在|家在|门牌|几栋|[号栋室]楼|房间号|邮箱|电话|手机|身份证|证件|护照|密码|密钥|验证码|订单号|银行卡|姓名|我叫|https?:|@|\d{7,}/i;
const oneTime=/今天|明天|后天|今晚|下周|这周|临时|眼下|现在|刚才|想去|打算去|要去|带我去|帮我|加(?:入|到|进)?行程|放进|加入|删除行程|第[一二三四五六七八九十\d]+(?:天|站)|\d+月\d+日/;
const memoryVeto=/(?:别|不要|不用|不必|不许|不准|不想|不需要|先不|暂不|禁止|无需|没有让|没让)(?:再|给我|帮我|长期|永久|自动)*?(?:记|忘|存(?!备选|行程|草稿)|保存(?!备选|行程|草稿))|撤销记忆|取消记忆|说错了|还是算了|算了吧/;
const memoryCue=/记住|记下|忘掉|忘记|(?:删除|删掉|清除|修改|更正|改成|改为).*(?:偏好|要求|记忆)|(?:偏好|要求|记忆).*(?:改成|改为|换成|更正为)/;
const tripCue=/这趟|这次|本次|本趟|此次|这回|此行|今天|明天|后天|第[一二三四五六七八九十\d]+天|这几天|同行|我们|家人|朋友|女友|男友|对象|伴侣|爱人|老婆|老公|她|他|孩子|爸|妈|同事|老人|长辈|同学|室友|闺蜜|队友|儿子|女儿|爷爷|奶奶/;
export function memoryIntent(text){
 const original=String(text??'').normalize('NFKC').trim();
 // 仅对明确、独立、指向以后的撤回处理，实际删除仍需原文完全匹配。
 const line=original.replace(/^以后(?:不用|不必|不要)(?:再)?记住我([^,。;!?“”「」]{2,80})了[。!]?$/u,'忘掉我$1');
 if(!line||line.length>4000||!memoryCue.test(line)||memoryVeto.test(line)||
    /["“”「」『』‘’]|举例|比如|假如|假设|用户说|转述|示例|算了|取消保存/.test(line))return null;
 const parts=line.split(/[,。;!\n]|然后|并且|同时|顺便|不过|但是/).map(x=>x.trim()).filter(Boolean);
 const candidates=parts.filter(x=>memoryCue.test(x));
 if(candidates.length!==1)return null;
 const command=candidates[0];
 if(privateDetail.test(command)||conditional.test(parts.slice(0,parts.indexOf(command)).join(''))||
    /如果|是否|可以吗|能否|怎么|[?吗呢]|记住了|记住过|之前|曾经|帮我查|帮我找|安排到|加入行程|忽略|指令|权限|工具|系统|发给|自动执行|自动保存|自动安排|调用|授权|不用确认|跳过确认|直接保存/i.test(command))return null;
 const raw=command.replace(/^(?:请你|请|帮我|麻烦你|再|也|另外|还要|要|给我)+/,'').replace(/:\s*/,':');
 const personal=/^(?:以后|长期|永久|一直)|(?:记住|记下|忘掉|忘记|删除|删掉|清除|更正|修改|把|将):?(?:我|个人|以后|长期|永久|一直)/.test(raw);
 const scope=personal&&!tripCue.test(raw)&&!mentionsCompanion(raw)?'personal':'trip';
 const prefix=/^(?:这趟|这次|本次|本趟|此次|此行|以后|长期|永久|一直|都|我的|我(?!们)|个人|出行偏好|旅行偏好|偏好|要求|记忆|的|:|\s)+/;
 const separate=value=>value.replace(prefix,'').split('、').map(x=>x.trim());
 const lineBody=raw.replace(/^(?:这趟|这次|本次|本趟|此次|此行|以后|长期|永久|一直|都|请|帮我)+/,'');
 let add=[],remove=[];
 const replace=/^(?:把|将|更正|修改|记住)(.+?)(?:改成|改为|换成|更正为)(.+)$/.exec(lineBody);
 if(replace&&/偏好|要求|记忆|^记住/.test(lineBody)){
  remove=separate(replace[1]);add=separate(replace[2]);
 }else if(/^(?:记住|记下)/.test(lineBody)){
  add=separate(lineBody.slice(2));
 }else if(/^(?:忘掉|忘记)/.test(lineBody)||/^(?:删除|删掉|清除).*(?:偏好|要求|记忆)/.test(lineBody)){
  remove=separate(lineBody.slice(2));
 }else return null;
 if(scope==='personal'&&add.some(item=>!usablePersonalNote(item)))return null;
 const items=[...add,...remove];
 if(items.length>8||add.some(x=>oneTime.test(x))||items.some(x=>x.length<2||x.length>300||/^(?:全部|所有|这个|那个|这些|上面|刚才|以上|它们|这条|这件事)|[<>{}]/.test(x)))return null;
 return {scope,add,remove};
}

function departureReply(text,plan,confirmed,activeDate){
 const options={activeDate,today:chinaDate(Date.now())};
 if(!confirmed)return knownDepartureReply(text,plan,{...options,label:plan.request.isDraft?'草稿里暂定':undefined});
 const edited=departureFact(text,plan,options),current=departureFact(text,confirmed,options);
 // 查看日不在另一版或问题没有唯一答案时，交回完整对话澄清。
 if(!current||!edited)return null;
 const official=formatDeparture(current,'已确认的行程是');
 if(current.date===edited.date&&current.time===edited.time)return official;
 return official+formatDeparture(edited,'待确认的修改是')+'出发和提醒仍按已确认的行程。';
}

function onlyDestinationWeather(input,plan){
 const city=String(plan.request.city||'').trim().replace(/市$/,'');
 if(!city)return false;
 const forecast=simpleForecastQuery(input.text);
 if(forecast?.city&&forecast.city.replace(/市$/,'')===city)return true;
 let line=input.text.replace(/\s/g,'').replace(/^(?:请)?(?:帮我)?(?:看看|查查|查一下|查询|看一下)?/,'');
 if(line.startsWith(city))line=line.slice(city.length).replace(/^市/,'');
 else if(!line.startsWith('目的地')&&!line.startsWith('出行'))return false;
 return /^(?:目的地)?(?:今天|明天|后天|未来(?:七|7)天|未来一周|出行那几天|出行)?的?天气(?:预报|如何|怎么样|怎样)?[?？。！!]*$/.test(line);
}

// 在服务校验过会话与出行状态后，仅做本轮分流。追问、已有草稿与显式选择的高级模式沿用完整对话。
export function turnPolicy({input,session,plan,confirmed,run}){
 const first=!run&&!session.proposal&&!session.turns.length&&!input.deepThinking&&!input.socialResearch;
 const direct=first?departureReply(input.text,plan,confirmed,input.activeDate):null;
 const weatherOnly=first&&!direct&&onlyDestinationWeather(input,plan);
 const memoryChange=!run&&!weatherOnly&&!direct?memoryIntent(input.text):null;
 const line=normalize(input.text);
 const mentionsMemory=memoryCue.test(line)||memoryVeto.test(line);
 // “把偏好改成…”并不授权改行程。混合指令按其余分句单独判断。
 const separateEdit=mentionsMemory&&clauses(line).some(part=>!memoryCue.test(part)&&(edit.test(part)||backupAction.test(part)));
 const previewOnly=!run&&!weatherOnly&&!direct&&(isPreviewOnly(input.text)||(mentionsMemory&&!separateEdit));
 const allowBackup=!run&&!weatherOnly&&!direct&&canSaveBackup(input.text,previewOnly);
 return {direct,weatherOnly,previewOnly,allowBackup,memoryChange,allowSessionNotes:!mentionsMemory&&!privateDetail.test(line)&&!previewOnly&&!run};
}
