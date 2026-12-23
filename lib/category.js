/* 卡面那些小标签，收成五个大类 + 一个「全部」。

   为什么要收：线上灵感只搜七个类型词，能真正出现的标签只有
   「展览 / 古建 / 公园 / 水边 / 山野 / 街巷 / 美食」这七个；
   书店、学府、园林、咖啡几乎不出现。标签太多，等于没有分类。

   为什么是这五个：判断标准是「一眼知道这地方是干嘛的、今天想不想去」——
   看展（室内，下雨也能去）、看古建（抬头看建筑）、去自然（看天气、要走远）、
   逛街（一条街逛半天）、吃饭。正好对上「一天怎么排」的五种选择。

   每个大类两件事：
   · words —— 先从哪几个类型词里取（高德的搜索词，省检索、也保证相关）；
   · arts  —— 取回来再按算出来的类别筛一道（同一个词里混着好几类：
     「名胜古迹」会同时给寺庙、西湖、古镇）。
   只给 words 不给 arts，选「古建」会混进西湖；只给 arts 不给 words，
   等于全城乱搜，检索费翻几倍。两个一起用。 */

export const CATEGORIES = [
  {key: 'exhibition', label: '展览', words: ['博物馆', '美术馆'], arts: ['museum']},
  {key: 'heritage', label: '古建', words: ['名胜古迹', '古镇'], arts: ['temple', 'garden']},
  {key: 'nature', label: '自然', words: ['5A景区', '名胜古迹', '公园', '湿地公园'], arts: ['park', 'mountain', 'water']},
  {key: 'street', label: '街巷', words: ['古镇', '名胜古迹', '特色商业街'], arts: ['street']},
  {key: 'food', label: '美食', words: ['本地菜', '本地小吃'], arts: ['food', 'coffee']}
];

/* art → 大类。卡面就写大类名（「自然」），不再写「公园 / 山野 / 水边」——
   那三个是同一件事的三种样子，写细了反而要记七个词。 */
export const categoryForArt = art => CATEGORIES.find(item => item.arts.includes(String(art || ''))) || null;

/* null = 不筛（「全部」）。认不出来的 key 也当全部，别让一个错的参数把这一屏弄空。 */
export const categoryOf = key => CATEGORIES.find(item => item.key === String(key || '')) || null;

/* 菜单里摆什么：「全部」在最前面。 */
export const categoryMenu = () => [{key: '', label: '全部'}, ...CATEGORIES.map(({key, label}) => ({key, label}))];
