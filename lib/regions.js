import { REGION_CHILDREN } from './regions-data.js';

/* 行政区划的最后一层兜底。以前没 Key 时这里只塞了一条「广东省」，
   于是「活动区域」那一栏全省都选不到别的地方 —— 看着像坏了，其实是
   数据源压根没接上。现在内置完整的省市区三级表，接口挂了也照样能选。
   高德 adcode 的尾零就代表层级：省 0000、市 00、其余是区县。 */
function levelOf(adcode) {
  const code = String(adcode || '');
  if (code === '100000') return 'country';
  if (code.endsWith('0000')) return 'province';
  if (code.endsWith('00')) return 'city';
  return 'district';
}

export function offlineDistricts(code = '100000') {
  const rows = REGION_CHILDREN[String(code || '100000')];
  if (!Array.isArray(rows)) return [];
  return rows.map(([adcode, name, lng, lat, citycode]) => ({
    name,
    adcode,
    level: levelOf(adcode),
    ...(Number.isFinite(lng) && Number.isFinite(lat) ? { center: `${lng},${lat}` } : {}),
    ...(citycode ? { citycode } : {})
  }));
}

export const hasOfflineRegions = Boolean(REGION_CHILDREN['100000']?.length);

/* 按名字在整张表里找坐标。给天气兜底用：Open-Meteo 的地理编码对中国
   县级市、省直管市几乎没有覆盖 —— 搜「天门」只回六个同名小村落
   （黑龙江、山西、重庆、四川、甘肃），湖北天门市一条都没有。
   而我们这张表里有全国每个区县的中心点，用它比让用户去补地级市名靠谱。
   整表里这类「省直辖的市」有 323 个，缺的不是一个两个。 */
let flatIndex = null;
function regionRows() {
  if (flatIndex) return flatIndex;
  const rows = [];
  for (const [pcode, pname, plng, plat] of REGION_CHILDREN['100000'] || []) {
    rows.push({ name: pname, adcode: String(pcode), level: 'province', lng: plng, lat: plat, province: pname });
    /* 省下面是市，市下面是区县 —— 但省的下一层也可能直接是区县：
       湖北的「天门 / 潜江 / 仙桃 / 神农架」都是省直辖，没有中间那一级。
       所以两层都按「有什么收什么」铺，不假定层级。 */
    for (const [ccode, cname, clng, clat] of REGION_CHILDREN[String(pcode)] || []) {
      rows.push({ name: cname, adcode: String(ccode), level: levelOf(ccode), lng: clng, lat: clat, province: pname });
      for (const [dcode, dname, dlng, dlat] of REGION_CHILDREN[String(ccode)] || []) {
        rows.push({ name: dname, adcode: String(dcode), level: levelOf(dcode), lng: dlng, lat: dlat, province: pname });
      }
    }
  }
  flatIndex = rows;
  return rows;
}

const stripSuffix = value => String(value || '').trim().replace(/(自治县|自治旗|特别行政区|林区|特区|市辖区|市|县|区|旗)$/, '');
const stripProvince = value => String(value || '').trim().replace(/(维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市)$/, '');

/* 返回 {name, adcode, lng, lat, province} 或 null。
   同名有多处时按「写了省就只在那省里找」→「地级市优先于区县」来收；
   还是分不出来就返回 null，让上层老实说重名，不硬猜一个给用户。 */
export function findRegionByName(rawName, rawProvince = '') {
  const name = String(rawName || '').trim();
  if (!name || name.length > 60) return null;
  const province = stripProvince(rawProvince);
  const rows = regionRows();
  const within = province ? rows.filter(row => stripProvince(row.province) === province) : rows;
  const short = stripSuffix(name);
  const rank = row => (row.level === 'city' ? 0 : row.level === 'province' ? 1 : 2);
  const usable = list => list.filter(row => Number.isFinite(row.lng) && Number.isFinite(row.lat));
  // 先要名字一字不差（「天门市」对上「天门市」），其次才去掉后缀比（「天门」对上「天门市」）。
  for (const hits of [within.filter(row => row.name === name), within.filter(row => stripSuffix(row.name) === short)]) {
    const found = usable(hits);
    if (!found.length) continue;
    const best = Math.min(...found.map(rank));
    const top = found.filter(row => rank(row) === best);
    if (top.length !== 1) return null;
    return top[0];
  }
  return null;
}
