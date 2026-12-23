// These are cues for fetching only relevant decision rules. They are not POI filters:
// the provider's verified place, the user's request, and the schedule take precedence.
const purposes = {
 food: {
  name:'吃饭',
  words:/吃(?:点|顿|个|一顿|什么|东西|饭|早饭|午饭|晚饭|早餐|午餐|晚餐|当地|本地|海鲜|素)|就餐|用餐|觅食|聚餐|下馆子|好吃的|哪里好吃|有什么好吃|吃完饭|吃完午饭|吃完晚饭|尝尝本地|美食|餐馆|餐厅|菜馆|饭馆|早茶|茶楼|夜宵|宵夜|早饭|午饭|晚饭|早餐|午餐|晚餐|小吃|火锅|面馆|粉店|烧烤|烤肉|料理|日料|西餐|素食|素菜|[粤川湘鲁苏浙闽徽赣滇黔晋豫]菜|本帮菜|东北菜|潮汕菜|糖水铺/i,
  rule:'先对菜系、忌口和这顿是正餐还是顺路简餐，再比具体分店、人均、到店路程和当餐供餐时段。过敏原、后厨交叉接触、是否有位、是否供应某道菜不能从店名、评分或营业时间推断；缺证明时点明要向店家确认。'
 },
 attraction: {
  name:'游览景点',words:/景点|景区|景观|名胜|古镇|园林|古迹|文物|故居|地标|游乐园|游乐场|主题乐园|水族馆|海洋馆|动物园|寺庙|游览|观光|老街/i,
  rule:'先按想看的内容、游览范围和真实可用时段选。区分景区入口与内部打卡点；核入园时段、最后入场、换乘和园内步行，别把同一景区拆成多站凑数。'
 },
 museum: {
  name:'看展或逛馆',words:/博物[馆院]|美术馆|展览馆|纪念馆|科技馆|展览|特展|看展|省博|国博|故宫/i,
  rule:'核具体馆区、展览日期、预约场次、闭馆和最后入馆。馆开门不代表特展开放或有余票；缺少预约证据就标待确认。专程看展时按实际可用时间留足参观和入馆缓冲。'
 },
 outdoor: {
  name:'户外活动',words:/公园|登山|爬山|徒步|登顶|骑行|骑车郊游|郊游|露营|野餐|海边|沙滩|海滩|亲水|赏花|看花|花期|赏枫|红叶|银杏|观鸟|日出|日落|划船|滑雪/i,
  rule:'先判断当天与当地是否适合；天气、日照、地形、封闭或花期与结论有关才核查。地图的营业时间不能证明步道开放；没有当日信息时以条件句说明，并给附近可替代的走法。'
 },
 show: {
  name:'看演出或赛事',words:/演出|演唱会|音乐会|音乐节|话剧|舞台剧|剧场|剧院|脱口秀|球赛|赛事|看戏|看球|戏曲|球场看球/i,
  rule:'以场馆、场次、开演和最晚入场为时间锚点，倒排取票、入场与交通；散场后是否赶得上返程单独检查。场馆营业或地图收录不能证明那天有演出、余票或售票价格。'
 },
 walk: {
  name:'散步或逛街',words:/散步|散散步|步行街|逛街|街区漫步|city\s*walk|压马路|沿[江河湖]走|走步道/i,
  rule:'围绕可走通的街段、明确起终点和休息/离开的位置来串，按真实步行路径核对。步行量、坡度、台阶与遮阴涉及同行人的明确需求时再查，未知时别保证无障碍。'
 },
 shopping: {
  name:'购物或逛市集',words:/购物|商场|商圈|买手店|买伴手礼|买特产|市集|集市|赶集|菜市场/i,
  rule:'分清专门购买某物还是随意逛。查具体商户或集市举办的日期、地点，商场开门不代表店铺营业。大件或生鲜采购考虑携带和回程；缺货、折扣或摊位到场不能凭印象保证。'
 },
 activity: {
  name:'体验活动',words:/手作|手工体验|陶艺|密室|剧本杀|攀岩|滑冰|滑板场|亲子乐园|采摘|游泳馆|羽毛球馆|卡丁车/i,
  rule:'查看场次、预约、活动时长、装备与入场限制。只有年龄/身高、经验或无障碍条件实际影响参加资格时才追问；以场地方当日规则为准，勿将地图收录当成有空场。'
 },
 cafe: {
  name:'找地方坐坐',words:/咖啡|书店|茶馆|茶室|喝茶|下午茶|甜品店/i,
  rule:'核实具体分店，再看是否适合想做的事（短休、聊天、阅读等）、到店方便和营业时段。安静程度、有座、插座、低消和能坐多久需要店方或相应来源，不能从“书店/咖啡馆”推断。'
 }
};

const negative = /(?:不是|不想|不打算|不准备|不考虑|不用|不要|拒绝|跳过|避开|别|不去|不)(?:再|专门|专程|去|找|安排|考虑|逛|看|吃|喝|参加|参观|任何|了|和|或|、|\s)*$/u;
const nearbyAnchor = /^(?:的)?(?:附近|旁边|周边|旁|门口|对面)/u;

// Ignore "不想看演出" and the reference POI in "省博附近找饭店". A category
// mentioned in a later independent clause is evaluated on its own.
export function travelPurposes(text) {
 const line=String(text||'');
 const hits=[];
 for(const [key,entry] of Object.entries(purposes)){
  for(const match of line.matchAll(new RegExp(entry.words.source,'gi'))){
   const prefix=line.slice(0,match.index);
   const suffix=line.slice(match.index+match[0].length);
   if(negative.test(prefix) || nearbyAnchor.test(suffix))continue;
   if(/^(?:就算了|就免了|不用了|不去了)/u.test(suffix))continue;
   hits.push({key,at:match.index});
   break;
  }
 }
 return [...new Set(hits.sort((a,b)=>a.at-b.at).map(hit=>hit.key))];
}

const practicalNeeds=[
 [/赶(?:早|末|晚|最后一班)?(?:火车|高铁|动车|航班|飞机|末班车)|航班|登机|起飞|乘机|检票|高铁站|机场|火车站/u,'接驳：用户给了车次或航班时，分清发车/起飞、检票停止、值机或登机截止；以实际车站、航站楼和入口倒排接驳。时刻、截止和排队缓冲须分开标注。只协助当前行程往返，不代订票。'],
 [/行李|寄存|大箱子|拉杆箱|拖箱/u,'行李：结合起终点、是否折返及取回时限判断要不要寄存；柜点位置、尺寸、空柜和营业时间需要分别核实。'],
 [/轮椅|无障碍|无台阶|不能爬楼|推车|婴儿车|助行器/u,'通行：核对从下车点、入口、场内到出口的整段无台阶走法及电梯状态；有无障碍标识不能保证全程可达。只问影响这一次进出的条件，证据不足时给确认渠道或可替代路线。']
];

const continuation=/按刚才|照旧|沿用|不变|预算改|换一家|换一处|换个近|第二[个家套]|第一[个家套]|那家|那个|这家|那附近|刚才|再便宜|再近|人均|改成|提前|推迟|呢[？?]?$/u;

export function buildPurposeInstructions(text,{history=[]}={}) {
 let keys=travelPurposes(text);
 if(!keys.length && continuation.test(String(text||''))){
  const previous=[...history].reverse().find(item=>item?.role==='user' && travelPurposes(item.text||item.content).length);
  if(previous)keys=travelPurposes(previous.text||previous.content);
 }
 const needs=practicalNeeds.filter(([pattern])=>pattern.test(text)).map(([,rule])=>rule);
 if(!keys.length && !needs.length)return '';
 const lines=['【本次出行目的】只回答用户要做的事。推荐时以匹配用户条件为先，评分只能辅助；同名地点、营业信息的适用日期和来源要核对。用户只问一家店或一个场馆的事实，就只回答这一项。'];
 if(/附近|周边|顺路|离我近|不想绕路/u.test(text)){
  lines.push('附近以用户指的馆区、街区、站点或已授权位置为中心。只有城市时别说离用户很近；若附近是必要条件，只问一个便于定位的公开地标。顺路则比较绕行和返程，直线距离不能代替步行路线。');
 }
 if(keys.length>1)lines.push('混合安排按原话的主次、先后和预约来串；“顺便、附近、之后”决定哪一站服务于哪一站。只在必要时给取舍，不为每种活动各凑一套。');
 for(const key of keys)lines.push(purposes[key].name+'：'+purposes[key].rule);
 return [...lines,...needs].join('\n');
}
