/* 这个人的口味 —— 只有数据，没有逻辑。
   两处读同一份：浏览器渲染那两排标签（public/interests.js），
   服务端清洗与生成提示词（lib/interests.js）。放在 public 下是因为
   浏览器只能取到这里的东西；服务端跨目录 import 它，不影响浏览器。
   改词表只改这一个文件，别在两处各抄一遍。

   ---- 两排各沿一把尺子，不要混 ----

   「吃」这一排的尺子是**食物本身**：菜系、品类。
   不是「这一顿排在一天里的什么时候」—— 那是行程结构，不是口味。
   所以这里没有「早餐」「夜宵」：没人说自己爱吃晚饭，只说自己爱吃火锅。
   九个词里六个能落到线上灵感的检索词（川湘菜、咖啡、酒馆落不到，见下）。

   「逛」这一排的尺子是**去哪儿、看什么**：地点与活动的形态。
   不是「怎么走」—— 所以没有「城市散步」（那是走路的方式，而且跟老街重复）。
   八个词全部能落到检索词。上一版只落了四个，剩下四个写着 themes: []，
   原因是白名单没开（剧场 0806、文创园 1201、商业街 0610）加上召回词选错
   —— 那是我把「当前配置」当成了「结构限制」，不是真的落不进去。 */

/* 吃什么：按食物本身分。一个人出门，「爱吃火锅」和「爱吃日料」是两种人，
   而这两种人跟「今天几点吃饭」没有关系。 */
export const EAT_INTERESTS = [
  {id: 'local', label: '本地菜', themes: ['本地菜']},
  {id: 'hotpot', label: '火锅', themes: ['火锅']},
  {id: 'bbq', label: '烧烤', themes: ['烧烤']},
  {id: 'sichuan', label: '川湘菜', themes: []},
  {id: 'noodle', label: '面食小吃', themes: ['本地小吃']},
  {id: 'japanese', label: '日料', themes: ['日料']},
  {id: 'western', label: '西餐', themes: ['西餐']},
  {id: 'coffee', label: '咖啡甜品', themes: []},
  {id: 'bar', label: '酒馆', themes: []}
];

/* 逛什么：按地点的形态分。每一项都回答得了「去哪儿」，
   回答不了「怎么走」的词不许进这一排。 */
export const PLAY_INTERESTS = [
  {id: 'exhibit', label: '看展', themes: ['博物馆', '美术馆']},
  {id: 'heritage', label: '古迹', themes: ['名胜古迹']},
  {id: 'oldtown', label: '老街古镇', themes: ['古镇']},
  {id: 'hike', label: '爬山', themes: ['5A景区']},
  {id: 'water', label: '水边', themes: ['湿地公园']},
  {id: 'park', label: '公园', themes: ['公园']},
  {id: 'shop', label: '市集小店', themes: ['特色商业街']},
  {id: 'show', label: '看演出', themes: ['剧场']}
];

export const INTEREST_GROUPS = [
  {key: 'eat', label: '吃什么', items: EAT_INTERESTS},
  {key: 'play', label: '逛什么', items: PLAY_INTERESTS}
];
