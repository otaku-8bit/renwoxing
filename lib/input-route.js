/* 面板里那一句话，到底该「解析成灵感素材」还是「交给 AI 对话」。

   为什么不用「有没有链接」一刀切：粘贴进来的常常是一整段攻略正文，
   没有链接，但里面全是「上午九点从龙井出发，走二十分钟到九溪，
   中午人均 60」—— 那是素材，不是提问。反过来，「大慈岩怎么去」
   六个字，没有任何游记特征，那是提问。

   所以判两件事：**它像不像一段行程记录**，以及**它是不是在问我**。
   两样都能看出来就判，看不出来就交给用户点一下（unsure）。

   一条经验：**「推荐」不能当判据**。攻略写「推荐下午去，光线最好」，
   提问也说「推荐个地方」—— 同一个词两边都出现。区分它们的是句式：
   记录用陈述（几点、多少钱、怎么走），提问用请求（能不能、帮我、吗）。 */

export const ROUTE = {IMPORT: 'import', CHAT: 'chat', UNSURE: 'unsure'};

/* 带协议算链接；不带协议的分享串（小红书那种「复制打开」）也算。 */
const LINK = /(https?:\/\/[^\s]+)|(xiaohongshu\.com|xhslink\.com|mp\.weixin\.qq\.com|dianping\.com|mafengwo\.cn|ctrip\.com\/you)/i;

/* 地点后缀：数点位用，不追求认全，够区分「一处」和「一串」。 */
const PLACE = /([\u4e00-\u9fa5]{1,8}(寺|庙|园|馆|湖|山|街|镇|村|塔|桥|殿|阁|楼|宫|观|湾|溪|谷|洞|岛|湿地|景区|公园|古道))/g;

const ORDER = /(上午|中午|下午|傍晚|晚上|第[一二三四五]天|第[一二三四五]日|第一站|第二站|第三站|\d{1,2}\s*[:：]\s*\d{2}|→|->|第[一二三四五]站)/;
const DETAIL = /(门票|票价|免费|预约|人均|打车|地铁|公交|骑行|步行|分钟|公里|营业|开门|关门|闭馆|排队|好吃|必吃|拍照|日落|日出|住)/;

/* 「在问我」的三种写法：请求、问句、偏好。 */
const ASK_HEAD = /^\s*(帮我|给我|能不能|可不可以|要不要|麻烦|请问|请帮|推荐一下|想问问|问一下|有没有)/;
const ASK_TAIL = /[？?]\s*$|(吗|呢)\s*[。！!]?\s*$/;
const ASK_WORD = /(怎么去|怎么走|哪里|哪儿|哪个|什么|多少|合适吗|值不值|好不好|贵不贵|几点关门|怎么安排)/;
const PREF = /^\s*((我)?(喜欢|想|想要|想去|不想|怕|讨厌|计划|打算))/;
/* 「明天下午有空，想出去走走」—— 开头是时间，不是「我想」，靠 PREF 抓不住。 */
const INTENT = /(有空|出去走走|出去逛逛|出去转转|想出去|不知道去哪|不知道玩什么|闲着没事)/;
/* 「推荐」单独拎出来，且只认「推荐一下／推荐几个／推荐个」。
   攻略里也写「推荐下午三点去」——那句话后面跟的是时间，不是要一个推荐。 */
const ASK_RECO = /推荐\s*(一下|几个|个|些|点|家|条)/;

/* 裸短句（两三个字，没有标点）：「大慈岩」「杭州」—— 多半是在查这一处。 */
const BARE = /^[\u4e00-\u9fa5A-Za-z·\-\s]{2,4}$/;

const countPlaces = text => new Set((text.match(PLACE) || []).map(word => word.replace(/^(在|去|到|从|和|与|的)/, ''))).size;

export function classifyInput(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return {route: ROUTE.UNSURE, reason: '空', score: 0};

  const places = countPlaces(text);
  const link = LINK.test(text);
  /* 判长短要看正文，不能连着链接一起数 —— 一条小红书地址本身就三十多个字符，
     带上它之后什么都算「长」，短问句永远进不了对话。 */
  const body = text.replace(LINK, '').trim();
  const short = body.length <= 30;

  /* 一、带链接。
     只有「短 + 明显在问」才算它是在问链接里的东西；其余一律先当素材收进来。
     收完再给一枚「用这个素材排路线」，比在入口猜准得多。 */
  if (link) {
    const askingShort = short && (ASK_HEAD.test(text) || ASK_TAIL.test(body) || ASK_WORD.test(text) || ASK_RECO.test(text));
    return askingShort
      ? {route: ROUTE.CHAT, reason: '链接 + 明确提问', score: 0.8}
      : {route: ROUTE.IMPORT, reason: '带链接', score: 0.95};
  }

  /* 二、短句和请求 —— 这些几乎不可能是行程记录。 */
  if (ASK_HEAD.test(text)) return {route: ROUTE.CHAT, reason: '开头是请求', score: 0.9};
  if (ASK_RECO.test(text)) return {route: ROUTE.CHAT, reason: '在要一个推荐', score: 0.85};
  if (BARE.test(text)) return {route: ROUTE.CHAT, reason: '一个短地名', score: 0.7};
  if (INTENT.test(text) && short) return {route: ROUTE.CHAT, reason: '在说想出去', score: 0.8};
  if (PREF.test(text) && !ORDER.test(text)) return {route: ROUTE.CHAT, reason: '在说偏好', score: 0.75};
  if (short && ASK_TAIL.test(text)) return {route: ROUTE.CHAT, reason: '短问句', score: 0.85};
  if (short && ASK_WORD.test(text) && places < 2) return {route: ROUTE.CHAT, reason: '短句里在问', score: 0.8};

  /* 三、像一段行程记录：有顺序或细节，且不是在问。
     一处也能判 —— 「推荐下午三点去灵隐寺，打车二十分钟，门票 30」
     虽然只有一个点位，但那是一段记录，不是提问。 */
  const hasOrder = ORDER.test(text);
  const hasDetail = DETAIL.test(text);
  const statement = !ASK_TAIL.test(text);
  if (places >= 2 && (hasOrder || hasDetail) && statement) {
    return {route: ROUTE.IMPORT, reason: `${places} 处 + ${hasOrder ? '有顺序' : '有细节'}`, score: 0.85};
  }
  if (places >= 1 && hasDetail && (hasOrder || text.length >= 40) && statement) {
    return {route: ROUTE.IMPORT, reason: '一处 + 游记细节', score: 0.7};
  }

  /* 四、还剩一种：一段不短的陈述，但只提到一处、也没细节。
     既不值得存成卡（信息太少），也不像提问 —— 交给用户点一下。 */
  return {route: ROUTE.UNSURE, reason: '看不出是记录还是提问', score: 0.4};
}
