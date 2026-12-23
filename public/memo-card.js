/* 随手拍的成品卡：按下快门的那一张，套一层固定骨架再存。
   和「分享图」不是一件事 —— 那是整趟行程的拼图（story.js 里的手账/拼贴/漫游），
   这里只装这一站、这一下，所以只有一套：拍立得。

   模板全部走配置：每套只有一组数字（画布多大、照片窗在哪、字落在哪、印章盖在哪），
   渲染器认这些数字，不加 if。

   图上没有一个字是用户手输的：城市、点位、日期、时长、公里都由这里从行程里取。
*/

/* 城市归一：和 `lib/stamps.js` 的 cityKey 同一套规则。
   为什么不直接 import —— 这个文件要在 node 里跑测试，浏览器端又只能按 `/xxx.js` 取，
   两份路径对不上。规则本身很短，抄一份比引一个装不进来的依赖稳。 */
const CITY_SUFFIXES = ['特别行政区', '自治区', '地区', '市', '省', '区', '县'];
export function cityName(value) {
  let s = String(value || '').trim();
  if (s.length > 2 && s.endsWith('城区')) s = s.slice(0, -2);
  for (const suffix of CITY_SUFFIXES) {
    if (s.length > suffix.length + 1 && s.endsWith(suffix)) { s = s.slice(0, -suffix.length); break; }
  }
  return s;
}

export const MEMO_TEMPLATES = [
  {
    key: 'polaroid',
    name: '拍立得',
    paint: 'paper',
    /* 三种边：白边最干净、米黄最像旧相纸、毛边是手撕的。主界面不解释，点一枚就知道。 */
    variants: [
      {key: 'white', name: '白边', paper: '#fffdf7'},
      {key: 'kraft', name: '米黄', paper: '#f3e7cd'},
      {key: 'torn', name: '毛边', paper: '#fbf4e4'}
    ]
  },
  {
    key: 'film',
    name: '胶片',
    paint: 'film',
    /* 胶片带本身也要能换色：原色是暖褐、褪色偏橄榄、夜场是黑卡黑片。
       齿孔跟着纸走 —— 孔是「透过去的底」，夜场得是亮孔，不然两团黑糊在一起。 */
    variants: [
      {key: 'day', name: '原色', paper: '#faf7f1', film: '#3a2f26', hole: '#faf7f1', ink: '#2f2620', muted: '#8b7a63'},
      {key: 'faded', name: '褪色', paper: '#efe6d3', film: '#4d4133', hole: '#efe6d3', ink: '#443829', muted: '#8a7a63'},
      {key: 'night', name: '夜场', paper: '#2a231d', film: '#12100d', hole: '#e8ddc6', ink: '#f1e8d6', muted: '#a6967e'}
    ]
  },
  {
    key: 'ticket',
    name: '票根',
    paint: 'ticket',
    /* 票根那张卡本身就是一张纸：bg 是它圆角外面露出来的底色（出片是 JPEG，不能真挖空）。 */
    variants: [
      {key: 'cream', name: '米白', paper: '#faf5ea', bg: '#eee4d1', ink: '#423528', muted: '#8d7c62', seal: '#a3583f'},
      {key: 'kraft', name: '牛皮', paper: '#eadcbf', bg: '#d9c9a4', ink: '#42341f', muted: '#7f6c50', seal: '#96543a'},
      {key: 'blush', name: '淡粉', paper: '#f9ece7', bg: '#ecd8d1', ink: '#4a322b', muted: '#93756b', seal: '#ab5348'}
    ]
  }
];

export const DEFAULT_TEMPLATE = 'polaroid';

export function memoTemplateOf(key) {
  return MEMO_TEMPLATES.find(t => t.key === key) || MEMO_TEMPLATES[0];
}

export function memoVariantOf(key, variant) {
  const template = memoTemplateOf(key);
  return template.variants.find(v => v.key === variant) || template.variants[0];
}

/* 画幅：拍之前先选，取景框就长这个样子，出片也是这个比例。
   1:1 是默认 —— 最稳，横着竖着都装得下。 */
export const MEMO_RATIOS = [
  {key: '1:1', name: '1:1', ratio: 1},
  {key: '4:3', name: '4:3', ratio: 4 / 3},
  {key: '3:4', name: '3:4', ratio: 3 / 4},
  {key: '16:9', name: '16:9', ratio: 16 / 9},
  {key: '9:16', name: '9:16', ratio: 9 / 16}
];
export const DEFAULT_RATIO = '1:1';
export function ratioOf(key) {
  return (MEMO_RATIOS.find(r => r.key === key) || MEMO_RATIOS[0]).ratio;
}

/* 骨架。坐标是 1080 宽的画布上的绝对像素，浏览器里再按设备像素比放大。
   照片窗不是写死的方框：它按选中的画幅现算 —— 拍立得那圈纸边不变，只有中间那块照片跟着比例走。
   竖图再长也有上限（`maxPhotoH`），否则 9:16 会出一张两米长的卡。 */
const CARD = {
  polaroid: {
    paint: 'paper',
    w: 1080,
    pad: 72,          /* 照片离卡边 */
    band: 342,        /* 照片底下那条留白：字和印章住这儿，高度不随画幅变 */
    maxPhotoH: 1548,
    textX: 84,
    radius: 4
  },
  /* 胶片：上下两条齿孔把画面框住，所以照片宽要先让掉胶片自己的边（filmPad），
     再让掉卡上的留白（margin）。齿孔条高度固定，照片多高它就多高。 */
  film: {
    paint: 'film',
    w: 1080,
    margin: 118,      /* 纸边：片子四周这一圈纸是大口呼吸的地方 */
    filmPad: 18,      /* 画面左右那一道片基，薄 */
    perf: 58,         /* 齿孔条高 */
    perfW: 46,        /* 孔宽 */
    perfH: 38,        /* 孔高：占到条子三分之二，孔才顶着条子的上下沿 */
    perfGap: 64,      /* 孔距：一排八枚孔走完一条带子，孔之间的黑比孔宽 */
    inset: 6,         /* 孔条和画面之间那一点点片基 */
    bandRadius: 14,
    label: 42,        /* 顶上那行小字离片子的距离 */
    bottom: 214,
    maxPhotoH: 1210,
    radius: 3
  },
  /* 票根：上半票面、下半票根，中间一道可撕的虚线 + 两侧缺口。
     缺口落在虚线上，所以它的 y 由照片高度现算。 */
  ticket: {
    paint: 'ticket',
    w: 1080,
    page: 36,         /* 票外面那圈白页：票是躺在纸上的一张卡，边上有影 */
    pad: 96,          /* 票面自己的纸边 */
    notch: 26,
    tear: 52,         /* 照片底到虚线 */
    bottom: 372,
    maxPhotoH: 900,
    radius: 20
  }
};

/* 每套模板的骨架都是「照片窗 + 字 + 印章」，只是摆放规矩不同：
   paint 决定用哪支笔，其余全是数字。 */
export function memoLayout(template, ratioKey = DEFAULT_RATIO) {
  const key = template in CARD ? template : DEFAULT_TEMPLATE;
  const base = CARD[key];
  const ratio = ratioOf(ratioKey);

  if (base.paint === 'film') {
    const maxW = base.w - base.margin * 2 - base.filmPad * 2;
    let photoW = maxW;
    let photoH = photoW / ratio;
    if (photoH > base.maxPhotoH) { photoH = base.maxPhotoH; photoW = photoH * ratio; }
    photoW = Math.round(photoW);
    photoH = Math.round(photoH);
    const bandW = photoW + base.filmPad * 2;
    const bandH = photoH + base.perf * 2 + base.inset * 2;
    const bandX = Math.round((base.w - bandW) / 2);
    const bandY = base.margin;
    const bottom = bandY + bandH;
    return {
      key, ratio, paint: 'film',
      w: base.w,
      h: bottom + base.bottom,
      band: {x: bandX, y: bandY, w: bandW, h: bandH, perf: base.perf,
        perfW: base.perfW, perfH: base.perfH, perfGap: base.perfGap, r: base.bandRadius},
      photo: {x: bandX + base.filmPad, y: bandY + base.perf + base.inset, w: photoW, h: photoH, r: base.radius},
      /* 顶上那行小字：和片子左对齐，压在纸的留白里，只是给这组照片起个名字。 */
      label: {x: base.w / 2, y: bandY - base.label, size: 21},
      /* 字跟胶片带的左边对齐：竖画幅收窄时片子会往中间缩，字也得跟着。 */
      place: {x: bandX + 2, y: bottom + 74, size: 42, width: 700},
      when: {x: bandX + 3, y: bottom + 134, size: 28, width: 640},
      stamp: {cx: base.w - bandX - 46, cy: bottom + 92, r: 46}
    };
  }

  if (base.paint === 'ticket') {
    /* 照片、字、虚线全部相对「票面」算，不相对画布 —— 外面那圈白页只是衬底，
       算进去的话笔画一多就会有一处对不齐。 */
    const cardX = base.page;
    const cardW = base.w - base.page * 2;
    const textX = cardX + base.pad;
    const maxW = cardW - base.pad * 2;
    let photoW = maxW;
    let photoH = photoW / ratio;
    if (photoH > base.maxPhotoH) { photoH = base.maxPhotoH; photoW = photoH * ratio; }
    photoW = Math.round(photoW);
    photoH = Math.round(photoH);
    const photoX = Math.round(cardX + (cardW - photoW) / 2);
    const photoY = base.page + base.pad;
    const tearY = photoY + photoH + base.tear;
    const cardH = tearY + base.bottom - base.page;
    return {
      key, ratio, paint: 'ticket',
      w: base.w,
      h: cardH + base.page * 2,
      card: {x: cardX, y: base.page, w: cardW, h: cardH, r: base.radius},
      photo: {x: photoX, y: photoY, w: photoW, h: photoH, r: 5},
      tear: {y: tearY, r: base.notch, x0: cardX + base.notch + 12, x1: cardX + cardW - base.notch - 12},
      title: {x: textX, y: tearY + 122, size: 74, width: 680},
      place: {x: textX, y: tearY + 194, size: 40, width: 600},
      when: {x: textX, y: tearY + 250, size: 38, width: 540},
      valid: {x: textX + 318, y: tearY + 322, size: 32},
      stamp: {cx: cardX + cardW - base.pad - 30, cy: tearY + 180, r: 72}
    };
  }

  const maxW = base.w - base.pad * 2;
  let photoW = maxW;
  let photoH = photoW / ratio;
  if (photoH > base.maxPhotoH) { photoH = base.maxPhotoH; photoW = photoH * ratio; }
  photoW = Math.round(photoW);
  photoH = Math.round(photoH);
  const bottom = base.pad + photoH;
  return {
    key, ratio, paint: 'paper',
    w: base.w,
    h: bottom + base.band,
    photo: {x: Math.round((base.w - photoW) / 2), y: base.pad, w: photoW, h: photoH, r: base.radius},
    place: {x: base.textX, y: bottom + 84, size: 46, width: 540},
    when: {x: base.textX + 2, y: bottom + 156, size: 25, width: 600},
    stamp: {cx: base.w - 136, cy: bottom + 110, r: 58}
  };
}

/* 微调里那排比例：`fill` 是「照片铺满照片窗」，其余是「照片按这个比例摆在窗里，空出来的地方露纸」。
   和拍之前选的那排同一个清单 —— 两处对不上，人就会觉得选了没用。 */
export const MEMO_CROPS = [
  {key: 'fill', name: '填满', ratio: 0},
  ...MEMO_RATIOS
];

/* 四款滤镜：只用 canvas 认的那几个滤镜函数拼，不引第三方。
   色偏靠 sepia + saturate 拉，比叠一层半透明色块稳 —— 叠色块会连纸边一起染。 */
export const MEMO_FILTERS = [
  {key: '', name: '原片', css: ''},
  {key: 'film', name: '复古胶片', css: 'sepia(.16) contrast(1.05) saturate(.9)'},
  {key: 'clean', name: '日系清透', css: 'brightness(1.05) contrast(.93) saturate(.92)'},
  {key: 'warm', name: '暖调手账', css: 'sepia(.12) saturate(1.06) brightness(1.02)'},
  {key: 'gallery', name: '冷白展馆', css: 'saturate(.84) brightness(1.04) contrast(1.03)'}
];

export const EDIT_DEFAULT = {crop: 'fill', filter: '', bright: 0, contrast: 0, saturate: 0, rotate: 0, flip: false};

/* 面板上滑出来的值不一定规整（拖得快、或者存下来的旧状态），先夹一遍再画。 */
export function normalizeEdit(edit) {
  const e = edit || {};
  const limit = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  const crop = MEMO_CROPS.some(c => c.key === e.crop) ? e.crop : 'fill';
  const filter = MEMO_FILTERS.some(f => f.key === e.filter) ? e.filter : '';
  const rotate = ((Math.round((Number(e.rotate) || 0) / 90) * 90) % 360 + 360) % 360;
  return {
    crop, filter, rotate,
    flip: !!e.flip,
    bright: limit(e.bright, -50, 50),
    contrast: limit(e.contrast, -50, 50),
    saturate: limit(e.saturate, -50, 50)
  };
}

/* 三根滑块统一按百分比算：0 是原样，+50 是 1.5 倍，-50 是一半。
   滤镜先上，滑块后上 —— 先定色调再调明暗，顺序反了会把滤镜的色偏也一起放大。 */
export function editFilter(edit) {
  const e = normalizeEdit(edit);
  const parts = [];
  const filter = MEMO_FILTERS.find(f => f.key === e.filter);
  if (filter?.css) parts.push(filter.css);
  if (e.bright) parts.push(`brightness(${(1 + e.bright / 100).toFixed(2)})`);
  if (e.contrast) parts.push(`contrast(${(1 + e.contrast / 100).toFixed(2)})`);
  if (e.saturate) parts.push(`saturate(${(1 + e.saturate / 100).toFixed(2)})`);
  return parts.length ? parts.join(' ') : 'none';
}

/* 按比例在照片窗里取一块最大的居中矩形。`ratio` 是宽/高，0 表示铺满。 */
export function cropBox(box, ratio) {
  const r = Number(ratio) || 0;
  if (!r || !box?.w || !box?.h) return {...box};
  const inner = box.w / box.h;
  const w = r >= inner ? box.w : box.h * r;
  const h = r >= inner ? box.w / r : box.h;
  const width = Math.max(1, Math.round(w)), height = Math.max(1, Math.round(h));
  return {
    x: Math.round(box.x + (box.w - width) / 2),
    y: Math.round(box.y + (box.h - height) / 2),
    w: width, h: height, r: box.r || 0
  };
}

/* 转 90° 之后原图的宽高要换过来 —— 取样框是按「转过之后」的图算的。 */
export function orientedSize(w, h, rotate) {
  const iaw = Math.max(1, Math.round(Number(w) || 0));
  const iah = Math.max(1, Math.round(Number(h) || 0));
  return (Math.round((Number(rotate) || 0) / 90) % 2 + 2) % 2
    ? {w: iah, h: iaw}
    : {w: iaw, h: iah};
}

/* 照片怎么塞进照片窗：按短边等比放大、居中裁，绝不拉伸。
   返回的是原图上的取样矩形 —— 这一步单独拿出来是为了能算、能测。 */
export function coverRect(imageW, imageH, box) {
  const iw = Number(imageW) || 0, ih = Number(imageH) || 0;
  if (!iw || !ih || !box?.w || !box?.h) return {sx: 0, sy: 0, sw: iw, sh: ih};
  const scale = Math.max(box.w / iw, box.h / ih);
  const sw = box.w / scale, sh = box.h / scale;
  return {sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh};
}

/* 一句短句只取开头：卡片不是正文，长句子会挤成一团。
   没写感想就留白 —— 不替他编一句。 */
export function cardLine(note, limit = 16) {
  const text = String(note || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const first = text.split(/[。！？!?；;\n]/)[0].trim() || text;
  const chars = [...first];
  return chars.length <= limit ? first : chars.slice(0, limit).join('') + '…';
}

const INK = '#3b3128';
const MUTED = '#8d7c62';
const SEAL = '#9a5a44';
const SANS = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
const SERIF = '"Songti SC","STSong","Source Han Serif SC",serif';

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (radius <= 0) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/* 固定种子的伪随机：同一张图每次出图都得一样，不然「保存」点两次得到两张不同的纸。 */
function seeded(seed) {
  let s = (seed || 1) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 16777216;
  };
}

let grainTile = null;
function grainPattern(ctx) {
  if (grainTile) return grainTile;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 160;
  const g = tile.getContext('2d');
  const data = g.createImageData(160, 160);
  let s = 0x9e3779b9;
  for (let i = 0; i < data.data.length; i += 4) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const v = (s >>> 24) / 255;
    const shade = v > 0.5 ? 255 : 0;
    data.data[i] = data.data[i + 1] = data.data[i + 2] = shade;
    data.data[i + 3] = Math.round(Math.abs(v - 0.5) * 40);
  }
  g.putImageData(data, 0, 0);
  grainTile = ctx.createPattern(tile, 'repeat');
  return grainTile;
}

/* 手撕的边是一串小折口，不是波浪 —— 用直线段折，一平滑就变成便签纸的弧。 */
function tornPath(ctx, x, y, w, h, rnd) {
  const step = 12;
  const bite = () => (rnd() * 2 - 1) * 7 + (rnd() < 0.08 ? -7 : 0);
  ctx.beginPath();
  ctx.moveTo(x, y + bite());
  for (let px = x; px < x + w - step; px += step) ctx.lineTo(px + step, y + bite());
  ctx.lineTo(x + w, y + bite());
  for (let py = y; py < y + h - step; py += step) ctx.lineTo(x + w + bite(), py + step);
  for (let px = x + w; px > x + step; px -= step) ctx.lineTo(px - step, y + h + bite());
  for (let py = y + h; py > y + step; py -= step) ctx.lineTo(x + bite(), py - step);
  ctx.lineTo(x + bite(), y);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  let out = String(text || '');
  if (ctx.measureText(out).width <= maxWidth) return out;
  const chars = [...out];
  while (chars.length > 1 && ctx.measureText(chars.join('') + '…').width > maxWidth) chars.pop();
  return chars.join('') + '…';
}

/* 城市印章：一圈实线 + 一圈虚线，中间两个字。歪一点点，像随手盖的。 */
function drawSeal(ctx, x, y, r, text, {alpha = 0.52, rotation = -8, color = SEAL} = {}) {
  const chars = [...String(text || '')].slice(0, 4);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.075);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = Math.max(1.4, r * 0.034);
  ctx.setLineDash([r * 0.12, r * 0.11]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (chars.length) {
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.min(r * 0.62, (r * 1.42) / chars.length);
    ctx.font = `600 ${Math.round(size)}px ${SERIF}`;
    ctx.fillText(chars.join(''), 0, r * 0.02);
  }
  ctx.restore();
}

/* 转过、翻过的原图事先摊平到一张离屏画布上：转一次存一次，
   拖滑块的时候不用每帧再转一遍 —— 重算的只有亮度和颜色。 */
let oriCache = null;
function orientedSource(image, rotate, flip) {
  if (oriCache && oriCache.image === image && oriCache.rotate === rotate && oriCache.flip === flip) return oriCache;
  const size = orientedSize(image.width, image.height, rotate);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const g = canvas.getContext('2d');
  g.translate(size.w / 2, size.h / 2);
  g.rotate((rotate * Math.PI) / 180);
  /* 翻转在照片自己的坐标里做：先翻再转，翻的才是「照片的左右」，
     而不是转完之后屏幕上的左右。 */
  if (flip) g.scale(-1, 1);
  g.drawImage(image, -image.width / 2, -image.height / 2);
  oriCache = {image, rotate, flip, canvas, w: size.w, h: size.h};
  return oriCache;
}

/* 照片最后落在哪一块。除了「填满」以外的档位，照片都会比照片窗小一圈 ——
   这时候得防一件事：照片窗是顶着卡边的，一缩小照片就贴着卡边悬在那儿，
   看着像印歪了，而不是像一张照片摆在卡上。所以缩进去的照片一律离卡边留一道缝。 */
export function photoTarget(layout, cropKey) {
  const crop = MEMO_CROPS.find(c => c.key === cropKey) || MEMO_CROPS[0];
  const box = cropBox(layout.photo, crop.ratio);
  if (!crop.ratio) return box;
  const edge = Math.round(Math.min(layout.w, layout.h) * 0.045);
  const hugs = box.x < edge || box.y < edge
    || layout.w - (box.x + box.w) < edge || layout.h - (box.y + box.h) < edge;
  if (!hugs) return box;
  const room = {
    x: edge, y: edge,
    w: Math.min(layout.photo.w, layout.w - edge * 2),
    h: Math.min(layout.photo.h, layout.h - edge * 2)
  };
  /* 留缝之后还得容得下这块照片，否则宁可让它贴边 —— 总比缩成一个邮票强。 */
  if (room.w < box.w * 0.6 || room.h < box.h * 0.6) return box;
  return cropBox(room, crop.ratio);
}

/* 一张照片铺进照片窗，居中裁。没图（拍完取帧失败）就留一块淡纸色，不画假东西。
   比例不是「填满」的时候，照片只占窗里的一块，周围露纸 —— 所以补一道极细的边，
   不然看着像印歪了，而不是像一张照片摆在卡上。 */
function placePhoto(ctx, layout, image, edit, bleed = false) {
  const e = normalizeEdit(edit);
  const win = layout.photo;
  /* 不套框那一档（bleed）：画布就是照片本身，没有纸边，照片不必「离卡边留一道缝」。 */
  const target = bleed
    ? cropBox(win, (MEMO_CROPS.find(c => c.key === e.crop) || MEMO_CROPS[0]).ratio)
    : photoTarget(layout, e.crop);
  const framed = !bleed && (target.w !== win.w || target.h !== win.h);
  ctx.save();
  roundRect(ctx, target.x, target.y, target.w, target.h, target.r || 0);
  ctx.clip();
  if (image?.width) {
    const src = orientedSource(image, e.rotate, e.flip);
    const crop = coverRect(src.w, src.h, target);
    const filter = editFilter(e);
    if (filter !== 'none') ctx.filter = filter;
    ctx.drawImage(src.canvas, crop.sx, crop.sy, crop.sw, crop.sh, target.x, target.y, target.w, target.h);
    ctx.filter = 'none';
  } else {
    ctx.fillStyle = '#e7ddca';
    ctx.fillRect(target.x, target.y, target.w, target.h);
  }
  ctx.restore();
  if (framed) {
    ctx.save();
    ctx.strokeStyle = 'rgba(80,64,44,.12)';
    ctx.lineWidth = 2;
    roundRect(ctx, target.x, target.y, target.w, target.h, target.r || 0);
    ctx.stroke();
    ctx.restore();
  }
}

function paintPaper(ctx, w, h, paper) {
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = grainPattern(ctx);
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/* 画一张卡。canvas 的尺寸由骨架决定（含画幅），调用方只给数据和图。 */
export async function paintMemoCard(canvas, {template = DEFAULT_TEMPLATE, variant = '', ratio = DEFAULT_RATIO, image = null, data = {}, edit = null} = {}) {
  /* 不套框：整张画布就是照片。拍完第一次进来就是这一档 —— 套不套框、套哪一套，
     由人自己点，不替他决定；纸、字、印章这时候都不该先斩后奏地印上去。
     这一档里「比例」改的是成片本身：选 3:4 就出一张 3:4 的图，不是把方图裁个边留着底色。 */
  if (!template) {
    const crop = MEMO_CROPS.find(c => c.key === ((edit && edit.crop) || 'fill')) || MEMO_CROPS[0];
    const r = crop.ratio || ratioOf(ratio);
    const w = 1080;
    const h = Math.round(w / r);
    const plain = {key: 'none', ratio: r, w, h, photo: {x: 0, y: 0, w, h, r: 0}};
    const ctx = canvas.getContext('2d');
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    placePhoto(ctx, plain, image, edit, true);
    return {width: w, height: h, template: 'none', variant: '', ratio: r};
  }
  const layout = memoLayout(template, ratio);
  const skin = memoVariantOf(layout.key, variant);
  const ctx = canvas.getContext('2d');
  canvas.width = layout.w;
  canvas.height = layout.h;
  ctx.clearRect(0, 0, layout.w, layout.h);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = '0px';

  PAINTERS[layout.paint](ctx, layout, skin, image, edit, data);

  return {width: layout.w, height: layout.h, template: layout.key, variant: skin.key, ratio: layout.ratio};
}

/* 落款：点位名、日期、城市印章。三套卡都用这一套字，字的位置各自在骨架里给。 */
function paintFacts(ctx, layout, skin, data, opts = {}) {
  const place = String(data.place || '');
  const when = String(data.when || '');
  const city = String(data.city || '');
  /* 胶片和票根上写「城市 · 点位」：这两张卡没有第二处写城市，
     光一个「东关街」放出去，别人不知道在哪个城。拍立得有印章，照旧只写点位。 */
  const line = opts.withCity && city && !place.startsWith(city) ? `${city} · ${place}` : place;
  ctx.fillStyle = opts.ink || skin.ink || INK;
  ctx.font = `400 ${layout.place.size}px ${SERIF}`;
  /* 主行也放开字距：参考图那行地名是「松」的，挤在一起就变成标题栏了。 */
  ctx.letterSpacing = opts.whenFont === 'serif' ? '3px' : '0px';
  ctx.fillText(fitText(ctx, line, layout.place.width), layout.place.x, layout.place.y);
  ctx.letterSpacing = '0px';
  if (when) {
    ctx.fillStyle = opts.muted || skin.muted || MUTED;
    ctx.font = `400 ${layout.when.size}px ${opts.whenFont === 'serif' ? SERIF : SANS}`;
    ctx.letterSpacing = opts.whenFont === 'serif' ? '4px' : '1px';
    ctx.fillText(fitText(ctx, when, layout.when.width), layout.when.x, layout.when.y);
    ctx.letterSpacing = '0px';
  }
  if (city) {
    drawSeal(ctx, layout.stamp.cx, layout.stamp.cy, layout.stamp.r, city,
      {alpha: opts.sealAlpha ?? 0.52, color: opts.seal || skin.seal || SEAL});
  }
}

/* 纸卡（拍立得）：一圈纸边，照片压在上面，字和章落在下面那条留白里。 */
function paintPaperCard(ctx, layout, skin, image, edit, data) {
  const rnd = seeded((data.seed || 0) + 7);
  const torn = skin.key === 'torn';

  if (torn) {
    /* 毛边：纸先撕出来，纸外面的缝能看见一点点底色。 */
    ctx.fillStyle = '#e9dfcc';
    ctx.fillRect(0, 0, layout.w, layout.h);
    ctx.save();
    tornPath(ctx, 10, 10, layout.w - 20, layout.h - 20, rnd);
    ctx.fillStyle = skin.paper;
    ctx.fill();
    ctx.restore();
    ctx.save();
    tornPath(ctx, 10, 10, layout.w - 20, layout.h - 20, rnd);
    ctx.clip();
    paintPaper(ctx, layout.w, layout.h, skin.paper);
    ctx.restore();
  } else {
    paintPaper(ctx, layout.w, layout.h, skin.paper);
  }

  placePhoto(ctx, layout, image, edit);
  paintFacts(ctx, layout, skin, data);
}

/* 胶片：一条深色片基包住画面，上下各一排齿孔。
   孔的颜色跟着纸走 —— 孔是「透过去的底」，不是白点；夜场那档得是亮孔，
   不然片基和孔两团黑糊成一块，看不出是胶片。 */
function paintFilmCard(ctx, layout, skin, image, edit, data) {
  const band = layout.band;
  paintPaper(ctx, layout.w, layout.h, skin.paper);

  ctx.save();
  ctx.fillStyle = skin.film;
  roundRect(ctx, band.x, band.y, band.w, band.h, band.r);
  ctx.fill();
  ctx.restore();

  /* 孔数先算、空隙再均分：按固定步长硬排，最后那个孔会被尾巴截掉，
     左边贴边、右边空一截 —— 一眼看得出整条是歪的。 */
  const span = band.w - band.perfGap * 2;
  const count = Math.max(1, Math.floor((span + band.perfGap) / (band.perfW + band.perfGap)));
  const gap = count > 1 ? (span - count * band.perfW) / (count - 1) : 0;
  const rows = [
    band.y + (band.perf - band.perfH) / 2,
    band.y + band.h - band.perf + (band.perf - band.perfH) / 2
  ];
  ctx.save();
  ctx.fillStyle = skin.hole;
  for (const rowY of rows) {
    for (let i = 0; i < count; i += 1) {
      roundRect(ctx, band.x + band.perfGap + i * (band.perfW + gap), rowY, band.perfW, band.perfH, Math.round(band.perfH * 0.28));
      ctx.fill();
    }
  }
  ctx.restore();

  placePhoto(ctx, layout, image, edit);
  paintFacts(ctx, layout, skin, data, {sealAlpha: 0.56, withCity: true, whenFont: 'serif'});

  /* 顶上那行小字：整组照片的名字，不是这一张的信息。所以用最轻的一档灰，
     字距拉到很松，读起来像印在纸头上的一行小字，不是一个标题。 */
  const label = layout.label;
  if (label) {
    ctx.save();
    ctx.fillStyle = skin.muted || MUTED;
    ctx.globalAlpha = 0.78;
    ctx.font = `400 ${label.size}px ${SERIF}`;
    ctx.letterSpacing = '6px';
    ctx.textAlign = 'center';
    ctx.fillText('城市胶片', label.x, label.y);
    ctx.textAlign = 'start';
    ctx.restore();
  }
}

/* 票根：上半票面，下半票根，中间一道可撕的虚线和两个缺口。
   圆角和缺口都是「画」出来的，不是挖出来的 —— 出片走 JPEG，挖空的地方会变成黑的。 */
function paintTicketCard(ctx, layout, skin, image, edit, data) {
  const card = layout.card;
  /* 白页：和票面同一族的白，只亮一点点。票之所以像「一张票」，
     靠的是它压在白页上的那道影，不是靠外框。 */
  ctx.fillStyle = '#fdfbf6';
  ctx.fillRect(0, 0, layout.w, layout.h);

  ctx.save();
  ctx.shadowColor = 'rgba(94,74,48,.20)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  roundRect(ctx, card.x, card.y, card.w, card.h, card.r);
  ctx.fillStyle = skin.paper;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRect(ctx, card.x, card.y, card.w, card.h, card.r);
  ctx.clip();
  paintPaper(ctx, layout.w, layout.h, skin.paper);
  ctx.restore();

  placePhoto(ctx, layout, image, edit);

  const tear = layout.tear;
  /* 缺口：贴着票边的两个半圆。画的是白页的颜色，不是「挖洞」——
     出片是 JPEG，挖出来的地方会变黑。 */
  ctx.save();
  for (const cx of [card.x, card.x + card.w]) {
    ctx.beginPath();
    ctx.arc(cx, tear.y, tear.r, 0, Math.PI * 2);
    ctx.fillStyle = '#fdfbf6';
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(120,104,82,.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 12]);
  ctx.beginPath();
  ctx.moveTo(tear.x0, tear.y);
  ctx.lineTo(tear.x1, tear.y);
  ctx.stroke();
  ctx.restore();

  const title = layout.title;
  ctx.fillStyle = skin.ink;
  ctx.font = `500 ${title.size}px ${SERIF}`;
  ctx.letterSpacing = '5px';
  ctx.fillText(fitText(ctx, '城市漫游票根', title.width), title.x, title.y);
  ctx.letterSpacing = '0px';

  paintFacts(ctx, layout, skin, data, {sealAlpha: 0.62, withCity: true, whenFont: 'serif'});

  /* 「当日有效」前面那截线：短、淡，和两边都一样细，不抢字。 */
  const valid = layout.valid;
  ctx.save();
  ctx.strokeStyle = 'rgba(120,104,82,.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(valid.x - 236, valid.y - 11);
  ctx.lineTo(valid.x - 34, valid.y - 11);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = skin.muted;
  ctx.font = `400 ${valid.size}px ${SANS}`;
  ctx.letterSpacing = '4px';
  ctx.fillText('当日有效', valid.x, valid.y);
  ctx.letterSpacing = '0px';

  /* 两角贴的胶带：窄、淡、半透，压在票和白页的交界上 ——
     只是「贴过」的痕迹，面积大了就变成装饰。 */
  ctx.save();
  ctx.globalAlpha = 0.78;
  for (const [cx, angle] of [[card.x + 48, -18], [card.x + card.w - 48, 15]]) {
    ctx.save();
    ctx.translate(cx, card.y + card.h - 24);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.fillStyle = '#e9dbba';
    ctx.fillRect(-78, -16, 156, 32);
    ctx.restore();
  }
  ctx.restore();
}

/* 骨架里的 paint 字段选一支笔，渲染器不加 if。 */
const PAINTERS = {paper: paintPaperCard, film: paintFilmCard, ticket: paintTicketCard};

/* 存下来的文件名。带城市和点位，回到相册里也认得出是哪一处。 */
export function memoCardName(data = {}, at = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  const who = [data.city, data.place].filter(Boolean).join('-');
  return `${who || '随手拍'}-${stamp}.jpg`;
}
