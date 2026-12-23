/* 相邻两处怎么去。这里判的不是「推荐哪种交通」，是「这个距离值不值得走」。

   为什么不给一个总的「路上要多久」：这一屏连出发地都还没定，更不知道
   这个人打算走路、骑车还是打车。把 54 公里按步速折成「含路上 12 小时」，
   等于替他决定了用脚走 —— 那个数字因此是假的，而不是保守的。

   所以只做一件事：按距离把每一段分档。三公里往上说打车，一两公里说走得到，
   中间那档骑车正好。景点门口要不要打车跟距离无关，跟「那天挤不挤」和
   「那地方是什么」有关 —— 那两样分别来自假期表和类别，一并带出去。 */

/* 一公里出头，走过去比等车快。 */
export const WALK_KM = 1.2;
/* 三公里往上，太阳底下走四十分钟不值；两公里以内骑车正好。 */
export const BIKE_KM = 3;

/* 公园、寺庙、山里、湖边、步行街：车停不到门口的那一类。
   博物馆、书店、咖啡馆不在里面 —— 那些临街，下车就是门。 */
export const SCENIC_ARTS = new Set(['park', 'temple', 'garden', 'mountain', 'water', 'street']);

export function legMode(km) {
  const value = Number(km);
  if (!Number.isFinite(value) || value <= 0) return 'walk';
  if (value < WALK_KM) return 'walk';
  if (value < BIKE_KM) return 'bike';
  return 'cab';
}

/* 值得打车的那几段。不必把每一段都念一遍：走得到的那几段是默认，
   说出来只是让人多读一行 —— 一句「要打车：A → B 18 公里」就够用了。 */
export function cabLegs(legs) {
  return (Array.isArray(legs) ? legs : []).filter(leg => legMode(leg?.km) === 'cab');
}

/* 这一段是不是「景区门口」那类。两头只要有一头是，就够提醒了。 */
export const scenicLeg = leg => Boolean(leg?.fromScenic || leg?.toScenic);

/* 十公里以上不留小数点：12.4 公里和 2.5 公里摆在一行里，精度不是同一个意思。 */
export function kmText(km) {
  const value = Number(km);
  if (!Number.isFinite(value) || value < 1) return '不到 1 公里';
  return value >= 10 ? `${Math.round(value)} 公里` : `${value.toFixed(1)} 公里`;
}

/* 站名留到十二个字（「京杭大运河杭州景区」正好十个，「浙江省博物馆·孤山馆区」
   十一个）。名字里的括号先换成「·」：半角括号在中文名里只是个分组，
   截断时留下一半（「浙江省博物馆(孤山馆…」）看着像坏了。 */
const shortName = value => {
  const name = String(value || '').replace(/[（(]/g, '·').replace(/[）)]/g, '');
  if (name.length <= 12) return name;
  return `${name.slice(0, 12).replace(/·$/, '')}…`;
};

/* 一条链最多四段（五个点）。再长，这一行就成了一张时刻表；
   而常见的批次就是三到五处，四段正好把「从哪到哪」说全。 */
const MAX_LEGS = 4;

/* 行程建议：一条链说完「从哪到哪」和「这段怎么过去」。

   这两件事原来分两条：本地那条只列要打车的几段，模型那条「走法」说顺序、
   省多少公里。摆在一起才发现它们说的是同一趟路 —— 同一行字里
   「塘栖古镇 → 拱宸桥」出现两遍，读的人得自己对一遍才知道那是一条线。
   所以合并成一条链：每到一个点，顺口说这截是走、是骑还是打车。

   顺序用 legs 那条最省走法（dayBudget 算好的）。整条都走得到时不逐段标注 ——
   连着三个「走过去」是噪音，那种情况一句话说完就够了。 */
export function travelBrief({legs, saved = 0, crowded = false, holiday = false} = {}) {
  const list = (Array.isArray(legs) ? legs : []).filter(leg => leg && leg.from && leg.to);
  // 未定位的一段不能被兜底的步行档误报为「都走得到」。
  if (!list.length || list.some(leg => leg.km == null || leg.km === '' || !Number.isFinite(Number(leg.km)) || Number(leg.km) < 0)) return null;
  const cabs = cabLegs(list);
  const saving = Number(saved) >= 1.5;
  const bike = list.some(leg => legMode(leg.km) === 'bike');

  const shown = list.slice(0, MAX_LEGS);
  const points = [shown[0].from, ...shown.map(leg => leg.to)];
  const seq = `${points.map(shortName).join(' → ')}${list.length > shown.length ? '…' : ''}`;

  let text;
  if (!cabs.length) {
    /* 一段车都不用打：整条一句话说完，不逐段念「走过去 / 走过去」。 */
    text = `${seq}；${bike ? '都在三公里内，骑车或走过去' : '都走得到'}`;
    if (saving) text += `，比现在少 ${kmText(Number(saved))}`;
  } else {
    /* 有该打车的段，就逐段标：走得到的那些也写出来 —— 只标打车的话，
       读数的人得自己猜中间那几截怎么办。 */
    const steps = shown.map(leg => {
      const mode = legMode(leg.km);
      const how = mode === 'cab' ? `${kmText(leg.km)}打车` : mode === 'bike' ? '骑车' : '走过去';
      return `${shortName(leg.to)} ${how}`;
    });
    text = `${shortName(shown[0].from)} → ${steps.join(' → ')}${list.length > shown.length ? ' → …' : ''}`;
    /* 「少多少」搁在句尾会粘到最后一段的公里数上（「18 公里打车，少 3.7 公里」
       读着像这一段少了 3.7）。写成「比现在少」，主语就回到了整条路。 */
    if (saving) text += `，比现在少 ${kmText(Number(saved))}`;
  }

  /* 景区门口堵不堵，跟距离无关，跟那几天挤不挤有关 —— 假期和周末才说。
     不说「哪一处是热门景区」：这里没有客流数据，只有「那几天是假期／周末」。
     但可以点名：点的是这一段两头里属于公园寺庙山水的那几个，不是凭空挑的。 */
  if (crowded) {
    const scenic = [];
    for (const leg of cabs.length ? cabs : list) {
      if (!scenicLeg(leg) || legMode(leg.km) === 'walk') continue;
      for (const [name, isScenic] of [[leg.from, leg.fromScenic], [leg.to, leg.toScenic]]) {
        if (isScenic && name && !scenic.includes(name)) scenic.push(name);
      }
    }
    if (scenic.length) {
      const names = scenic.slice(0, 2).map(shortName).join('、');
      text += `；${holiday ? '假期' : '周末'}${names}这类景区门口常堵，打到门口也要走一截`;
    }
  }
  return {label: '行程', text};
}
