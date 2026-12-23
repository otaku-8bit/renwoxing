/* 同行身份提示需核实的实际条件。用户明确给出的兴趣、预算与体力优先。 */
const COMPANIONS = [
  {
    key: 'kids',
    label: '带娃',
    words: /孩子|小孩|带娃|儿子|女儿|宝宝|亲子|幼儿园|小学/,
    text: [
      '用户提到推车、午睡、身高限制或儿童票时，核对场地条件与入场规则；未说明年龄且年龄会影响购票才问。',
      '路线可留中途休息或提前离开的选择。儿童椅、无障碍入口未经核实就说未知。',
    ],
  },
  {
    key: 'elders',
    label: '带长辈',
    /* 「和我妈一起」是最常见的说法，只写「老妈」抓不到 —— 补「我妈 / 我爸 / 我母亲」。 */
    words: /爸妈|父母|爸爸|妈妈|老爸|老妈|我妈|我爸|我母亲|我父亲|丈母娘|岳父|岳母|婆婆|公公|长辈|老人|爷爷|奶奶|外公|外婆|带我[爸妈]/,
    text: [
      '优先对照本人说的步行时长、台阶、坡度和换乘。少走路要看从入口到目的点的实际路段。',
      '有明确体力限制时，给最近可休息或折返的位置；年龄本身不能决定口味、消费或是否能爬山。',
    ],
  },
  {
    key: 'couple',
    /* 以前叫「两个人」—— 这是个坑：两个朋友一起出门也会选它，然后拿到
       「一顿正经饭 + 一场展 + 夜景」这套约会约束。这一套算的是**什么局**，
       不是**几个人**，所以标签也得说局。 */
    label: '约会',
    words: /情侣|女朋友|男朋友|女友|男友|老婆|老公|对象|约会|恋人|伴侣|太太|先生|二人世界/,
    text: [
      '按两人明确的喜好和已约好的活动排；有固定开场、订位或返程时间就围着它选附近地点。',
      '菜系按本人意愿选。包间、景观位、要不要排队都需要店方信息；未知时只指出会影响决定的一项。',
    ],
  },
  {
    key: 'friends',
    label: '和朋友',
    /* 「女朋友」里也有「朋友」。不排除的话，一句「和女朋友出去」会同时算成
       两个人 + 朋友，三套方案被两份约束拉扯。 */
    words: /(?<![男女])朋友|闺蜜|哥们|兄弟|同学|同事|一群人|结伴|搭子/,
    text: [
      '多人先看集合点、散场交通与共同可用时段。明确要聚餐才比餐桌、预算和忌口。',
      '已知是分批到场就优先容易会合的地点；桌位数量和预约情况需要门店确认。',
    ],
  },
  {
    key: 'family',
    /* 「家人」和「带娃」「带长辈」是一件事的三种写法：带娃带长辈本来就是家人，
       而这一套的约束又只是那两套的弱化版。改成「一大家子」—— 老人孩子都在、
       不好拆开的时候才选它。 */
    label: '一大家子',
    words: /家人|全家|一家人|一家[三四五六七八九十两二]口|一大家子|家里人|亲戚/,
    /* 原来这三条是「家人」那版，比 kids 还薄 —— 用户选了新标签拿到旧内容，
       等于没选。按「几代人在一张桌子上」重写，和「带娃」「带长辈」不重样：
       那两套讲的是以谁为主，这一套讲的是**谁也不能落下**。 */
    text: [
      '多人同游时，先满足已经说明的行动、饮食和返程限制。要同桌吃饭再核对就餐人数。',
      '多人分头行动时约定会合点；儿童座椅、轮椅通道和包间只据可核实的信息回答。',
    ],
  },
  {
    key: 'solo',
    label: '一个人',
    words: /一个人|独自|自己逛|自己去|solo/i,
    text: [
      '按用户喜欢的节奏安排；若明确只想在一处待着，可以只留一个点。',
      '若查询含最低起订人数的活动或多人餐，核实单人可用性与实际收费。',
    ],
  },
];

/* 三种「过法」。这不是三种长度，是三趟不一样的出门。
   以前只给了三个名字，模型就只在名字上换字，里面还是同一批地方 ——
   用户看得出来：「安静待着」和「出去逛」结果差不多，那这个选择就是假的。
   所以每一套都按三层写死：筛什么、怎么走、怎么写。三层的差异必须能被
   地点类型和停留时长验证，不能只是形容词不同。 */
export const MODES = [
  {
    key: 'wander',
    label: '出去逛',
    hint: '① 出去逛 —— 多走多看，景点、街区、地标都逛到',
    words: /出去逛|逛逛|逛一逛|多逛|多走走|走走|打卡|溜达|citywalk|暴走|景点多|地标|玩得多/i,
    text: [
      '筛：类型落在 风景名胜 / 公园 / 特色街区 / 商圈 / 博物馆；先匹配用户想去的类型和当天可用时间。',
      '排除：单点要走两小时以上、或者要排长队的（大型乐园、索道、演出）—— 它会把一天吃掉，留到最后再说。',
      '走：3–4 处，半天 2–3 处；普通街区可先按 40–60 分钟试排；大景区、展览和用户点名想深逛的地方按实际规模留时；按同行人的脚力压总里程，累了就插一顿饭或一杯咖啡当休息，不要硬撑。',
      '写：一句一处，写清先后和怎么走（步行 / 地铁 / 打车 + 多久）。不要写感受，不要复述「这地方多好看」。',
    ],
  },
  {
    key: 'quiet',
    label: '安静待着',
    hint: '② 安静待着 —— 少赶路，找个地方坐得住',
    words: /安静|清静|松弛|慢一点|慢些|慢慢|不赶|少走|坐着|久坐|发呆|喝茶|咖啡|书店|看展|轻松|佛系|躺/,
    text: [
      '筛：类型落在 咖啡厅 / 茶艺 / 书店 / 美术馆 / 公园里能坐的地方；先核对是否适合久留。',
      '排除：人挤人的打卡点、要爬坡走很远的、需要赶场排队的，一律不排；网红店只在明确不用排队时才提。',
      '走：1–2 处，最多 3 处，想久坐时可以留满 1 小时；临时喝杯咖啡按可用时间缩短；两处之间不超过半小时车程；整个下午留白，不要连续转场。',
      '写：写坐哪儿、喝什么、待多久、看什么。少写路程，不写「打卡」「出片」。',
    ],
  },
  {
    key: 'ritual',
    label: '有点仪式感',
    hint: '③ 有点仪式感 —— 一顿正经饭、一场演出，或者一段夜景',
    // “约会”只说明场合，两个人未必想要仪式感。
    words: /仪式|纪念(?!馆|碑|堂|园)|氛围|惊喜|过生日|生日|周年|拍[照个]|出片|夜景|日落|正经吃|浪漫/,
    text: [
      '筛：类型落在 用户点名的餐饮、剧场、观景或展览；选一处值得围绕它排时间的活动。',
      '排除：流水线网红点、要排队的、吃完就走的快餐，也排除吵闹的亲子场所。',
      '走：2–3 处，只安排 1 个高光（一顿正经饭 / 一场演出 / 一次日落），其余围着它就近排；正餐按餐型、预约和用户给的时长安排；看日落用目的地当天的日落时刻倒推交通。',
      '写：写光、写氛围、写那一刻在做什么；一处最多两句，不要写成攻略。',
    ],
  },
];

/* 只加「用户真的给了」的那一类：
   · 带了地点 → 按地点串（这是硬约束，不是建议）
   · 提到钱或时间 → 按这个倒推处数
   两个都没有就不加，让默认的三维度生效。 */
export function pickScenes({ text = '', places = [], who = '' } = {}) {
  const line = String(text || '');
  const keys = [];
  if (Array.isArray(places) && places.length) keys.push('pinned');
  if (/(\d{2,5})\s*(元|块|以内|左右|预算)|预算|人均|(?:总共|一共|合计)\s*[零〇一二两三四五六七八九十百千\d]|花多少|省一点|别超过|不超过/.test(line)) keys.push('budget');
  if (/半天|一天|几个小时|小时|下午|上午|晚上|明晚|今晚|明早|几点|明天|今天|周末|周[六日天]|晚饭|夜宵/.test(line)) keys.push('time');
  /* 身份可能不止一个：带娃又带爸妈，两套都得照顾。以前只取第一个，
     结果「带孩子和爸妈」只剩娃的约束，长辈少走路那条就没了。 */
  // sceneSource 按换行拼接近期原话。只有明确改口才丢弃上次的同行人，
  // 预算、时间和必去点仍然从整段原话识别。
  const change = [...line.matchAll(/(?:改成|换成|改为|这次|这回|现在)(?:只|就|还是)?(?:和|跟|带|陪|是|由)?/gu)]
    .findLast(hit => {
      const next = line.slice(hit.index + hit[0].length);
      return COMPANIONS.some(item=>liveMatch(item.words,next)===0 || (next.startsWith('我') && liveMatch(item.words,next)===1));
    });
  const companions = change ? line.slice(change.index) : line;
  const said = COMPANIONS.filter(item => liveMatch(item.words, companions) >= 0).map(item => item.key);
  /* 下拉里选的那一位也算。两边取并集而不是二选一：
     选了「两个人」又说了「带我妈」，多半是真的三个人 —— 两套约束都要在。 */
  const replaced = change && /^(?:改成|换成|改为)|只|就/.test(change[0]);
  const picked = !replaced && COMPANIONS.some(item => item.key === who) ? [who] : [];
  let mates = [...new Set([...said, ...picked])];
  /* 「一个人」和别的身份放在一起是矛盾的（一个人怎么又带娃），
     这时按另几位算 —— 那几位是他刚说的、更具体。 */
  if (mates.length > 1) mates = mates.filter(key => key !== 'solo');
  keys.push(...mates);
  return [...new Set(keys)];
}

/* 拼成一段约束。没认出来的那几类就不出现 —— 尤其身份那几类，
   没提就别替人假设「你大概是想约会」。 */
export function sceneText(keys = []) {
  const list = Array.isArray(keys) ? keys : [];
  const blocks = [];
  if (list.includes('pinned')) {
    blocks.push(`【用户点了名的地方】
那几处必须去，先尊重指定顺序与预约，再考虑动线：先按片区聚（同一片走完再换下一片），
不要来回折返，也不要为了凑数绕到反方向。
关键换区段核对交通与步行负担。用户指定的先后或预约优先。`);
  }
  if (list.includes('budget')) {
    blocks.push(`【用户提到了钱】
餐费、门票、交通三项拆开算，只核对已知金额，标明未知项。用户没说人均或总额而这会改变选择时，问清口径。超出先给一个可选取舍，不替他删掉必去点。`);
  }
  if (list.includes('time')) {
    blocks.push(`【用户提到了时间】
从明确的截止时间向前看返程、预约、停留和交通。半天只排半天的活动量；出发或返程时刻没有依据时，说明关键缺项，不另设统一收尾时间。`);
  }

  /* 命中几种就写几种。带娃又带爸妈时两套是叠加的：
     娃要「单程别太长、有室内备选」，长辈要「少爬坡、能坐下来」—— 不冲突，都得照顾。 */
  const mates = COMPANIONS.filter(item => list.includes(item.key));
  for (const mate of mates) {
    blocks.push(`【同行：${mate.label}】\n${mate.text.join('\n')}`);
  }

  if (mates.length) {
    /* 原来这里写的是「三套怎么分」—— 现在三套只在用户明确要比对时出现，
       分不分由外面（pickMode）决定，这一段只管「按身份怎么排」。
       身份说「该带她做什么」，不说「要几套」。 */
    blocks.push('同行只用于核对必要条件。预算、兴趣和菜系沿用本人选择。公开资料中筛不出来的包间、景观位和排队情况不许当筛选条件。');
    if (mates.length > 1) blocks.push('多位同行的硬限制取交集。某人不能久站或有明确忌口时，以这项要求约束共同安排。');
    blocks.push('候选少时先说明能确认的选项。需要放宽距离或预算则先说明代价，不能擅自放宽忌口、截止时间和无障碍需求。');
  }
  return blocks.join('\n\n');
}

/* ---- 这次按哪种过法写 ---- */

export const STYLE_QUESTION = '这次想怎么过？';
const ORDINAL = {'1': 0, '2': 1, '3': 2, '一': 0, '二': 1, '三': 2, '①': 0, '②': 1, '③': 2};

/* 否定的那一句不算：「不要出去逛」里的「出去逛」是他不要的那一种。
   只看命中点前面那几个字，够用了 —— 再远就分不清在否定什么了。
   用了整词（不想 / 不要 / 别去…）而不是单个「别」，不然「特别想去逛逛」会被判成否定。 */
const NEGATED = /(不想|不要|不用|不必|别去|别再|不去|没想|不太|不是|不带|不跟|不和|不是和|不是跟)$/;

function liveMatch(words, line) {
  const all = new RegExp(words.source, words.flags.includes('g') ? words.flags : words.flags + 'g');
  let hit;
  while ((hit = all.exec(line))) {
    if (!NEGATED.test(line.slice(Math.max(0, hit.index - 4), hit.index))) return hit.index;
    if (all.lastIndex === hit.index) all.lastIndex += 1;
  }
  return -1;
}

/* 用上一条可见答复里真实的排列顺序解释「按第二套」。 */
function previousModes(history) {
  const last = [...history].reverse().find(item => item?.role === 'assistant');
  const text = String(last?.content || last?.text || '');
  if (text === STYLE_QUESTION) return MODES;
  return MODES.filter(mode => text.includes(mode.label))
    .sort((a, b) => text.indexOf(a.label) - text.indexOf(b.label));
}

/* 这一轮到底该出几套、出哪一套。
   返回值四种：
     'wander' / 'quiet' / 'ritual' → 只写这一套
     'all'  → 他明说了要比对，给两到三套
     'any'  → 「都行 / 你定」，挑一套并说清为什么挑它
     null   → 还不知道，先问一句（默认走这条） */
export function pickMode({text = '', history = []} = {}) {
  const line = String(text || '').trim();
  if (!line) return null;
  const options = previousModes(Array.isArray(history) ? history : []);
  const ordinal = line.match(/^(?:按|选|我选|沿用|就要|要|就|给我)?\s*第?\s*([①②③123一二三])\s*(?:(?:个|套|种|号)(?=$|[吧啊好，,。！! ]|方案|来)|(?=$|[吧啊好。！!]))/);
  if (ordinal && options[ORDINAL[ordinal[1]]]) return options[ORDINAL[ordinal[1]]].key;

  const compare = /都给我|都看看|都来一套|几套|多套|多给|对比|比较一下|两套都|三套|都要|每个都|全给|挨个/;
  if (liveMatch(compare, line) >= 0 && !/(?:不用|不要|不想|别|不)(?:再)?(?:对比|比较)/.test(line)) return 'all';
  const hits = MODES
    .map(mode => ({key: mode.key, at: liveMatch(mode.words, line)}))
    .filter(item => item.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (hits.length) return hits[0].key;

  const edit = /(?:改成|改到|改为|调到|改一下|照旧|沿用|保持|不变|改预算|换成|推迟|提前|只改)/;
  if (options.length === 1 && edit.test(line)) return options[0].key;
  if (/都行|随便|你定|你说|拿不准|不知道|不太知道|没(?:有)?(?:想法|头绪|主意|经验|想好)|没谱|不会安排|不懂怎么|想不出|选不出|帮我想想|你[来帮我]*(?:决定|推荐|挑|选|安排)|哪个都|都可以|听你的|看你/.test(line)) return 'any';
  return null;
}

/* 这一套具体怎么写。三层差异（筛 / 走 / 写）都要落到可验证的东西上，
   否则模型只会把三个名字互相换着用。 */
export function modeText(key, {who = ''} = {}) {
  const mode = MODES.find(item => item.key === key);
  if (!mode) return '';
  const lines = [
    `【这一次按「${mode.label}」写】`,
    ...mode.text,
    `标题就写「${mode.label}」，正文里要出现这几个字 —— 界面靠它把「创建行程」挂在这一段后面。`,
  ];
  /* 情侣 + 仪式感：本来就是最对味的一组，把高光压到日落或一顿正餐上。 */
  if (key === 'ritual' && who === 'couple') {
    lines.push('两人有明确约好的活动时，以它为中心就近安排，其余时间按他们说的留白。');
  }
  return lines.join('\n');
}

export {COMPANIONS};
