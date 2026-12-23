/* 「换一处」时什么叫同类。
   不能只看排程用的粗类目（lodging / activity / walk / coffee …）：高德给青旅的类目
   会被推成 activity，于是附近的搜索落到「科教文化 + 体育休闲」，一家青旅的备选就成了
   教堂、口袋公园、健身房。真正能分出「这是同一类地方」的，是高德那串六位类别码。
   所以这里用类别码的前四位当「家族」：1001 宾馆酒店、0505 咖啡厅、1101 公园广场。 */

/* 键必须带引号：0801 这种前导零在严格模式里是八进制字面量，整份文件会直接语法报错。 */
const FAMILY_LABEL = {
  '1001': '住宿', '1002': '住宿', '1003': '住宿',
  '0505': '咖啡馆', '0501': '中餐厅', '0502': '外国餐厅', '0503': '快餐厅',
  '1101': '公园广场', '1102': '风景名胜',
  '1401': '博物馆', '1402': '展览馆', '1403': '美术馆', '1404': '美术馆',
  '0801': '运动场馆', '0601': '购物'
};

/* 六位类别码 → 前四位。没有码就空串：宁可说「看不出这一类」，也不拿一个大类去凑。 */
export function familyOf(place) {
  const code = String(place?.typecode || '').trim();
  return /^\d{6}$/.test(code) ? code.slice(0, 4) : '';
}

export function familyLabel(place) {
  return FAMILY_LABEL[familyOf(place)] || '';
}

/* 拿什么去问「附近有什么同类的」。有类别码就用「家族 + 00」（100100 = 宾馆酒店），
   没有码时才退回排程类目对应的那一个细分类，仍然不碰「什么都算」的大类。 */
const BY_CATEGORY = {coffee: '050500', dinner: '050000', walk: '110100', exhibition: '140100', lodging: '100100'};

export function similarTypes(place) {
  const family = familyOf(place);
  if (family) return family + '00';
  return BY_CATEGORY[String(place?.category || '')] || '';
}

/* 结果还算不算同类：两边都有类别码时按家族比；有一边没码才退到粗类目。
   粗类目也没有就不收 —— 收进来的一定能被说成「同一个东西的另一个选择」。 */
export function isSimilar(origin, item) {
  const a = familyOf(origin), b = familyOf(item);
  if (a && b) return a === b;
  const ca = String(origin?.category || ''), cb = String(item?.category || '');
  return Boolean(ca && cb && ca === cb);
}

/* 同一处地方的「C 区 / 摩天轮 / 停车场」不是备选：名字就是原名后面挂个后缀，脚下还是那个点。
   连锁的另一家店要留 —— 所以先去掉括号里的门店名再比，两家星巴克不会因此被当成同一处。 */
const baseName = name => String(name || '').replace(/^示例·/, '').replace(/[（(][^）)]*[）)]/g, '').trim();

export function looksLikeSameSpot(origin, item) {
  const a = baseName(origin?.name), b = baseName(item?.name);
  if (!a || !b) return false;
  /* 名字一模一样：只有贴在一起（同一个门里）才算同一处，隔开的两家连锁店是不同的店。 */
  if (a === b) return Number(item?.distanceKm) <= 0.2;
  /* 三个字起才比前缀：两个字的「外滩」会把「外滩源」也带走，那是另一处地方。 */
  return a.length >= 3 && b.startsWith(a);
}
