/* 图上有几个框，由「这一趟去了几处」决定，不交给画图的那一方。

   试过让生图模型按数量出框：提示词写 `exactly 5 frames`，三次回来 7 / 8 / 5 个，
   框的大小、角度、位置每次都不一样。既然框数必须等于途经点数，就只能自己算、
   自己画 —— 这个文件只做算术，不碰画布，所以前后端都能用，也能单独测。

   每个框按拍立得的样子摆：相纸宽高比 1 : 1.22，下面留一条写站名。
   轻微旋转是故意的 —— 一排完全水平的白框看着像表格，不像贴上去的。 */

const RATIO = 1.22;
/* ±5.5° 才看得出是随手贴的。3 度的时候像用尺子摆的，一板一眼。 */
const ANGLE = [-5.2, 3.8, -2.6, 4.6, -4.1, 3.2, -4.8, 4.2];
/* 最多摆 12 个框。再多就不是「这一趟的几张照片」，是一面墙；
   超出的站在图外用一行字交代（「还有 N 处」）。 */
export const MAX_FRAMES = 12;
/* 每张数用几列。2 张并排、3–4 张两列、5–9 张三列、再多四列。 */
const COLS = {1: 1, 2: 2, 3: 2, 4: 2, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 4, 11: 4, 12: 4};
/* 旋转会把角甩出去，整片区域先内缩一点，免得贴边的框被裁掉一只角。 */
const MARGIN = 0.03;

export function frameGrid(count, area) {
  const total = Math.min(MAX_FRAMES, Math.max(0, Math.floor(Number(count) || 0)));
  if (!total) return [];
  const aw = Math.max(0, Number(area?.w) || 0);
  const ah = Math.max(0, Number(area?.h) || 0);
  if (!aw || !ah) return [];
  const x = (Number(area?.x) || 0) + aw * MARGIN;
  const y = (Number(area?.y) || 0) + ah * MARGIN;
  const w = aw * (1 - MARGIN * 2);
  const h = ah * (1 - MARGIN * 2);

  /* 几列是按张数定的，不是按面积算出来的 —— 算出来的列数会在 6 张时给出
     两列三行，每个框瘦成一条，而三列两行明明更接近相纸的宽高比。 */
  const cols = COLS[total] || 4;
  const rows = Math.ceil(total / cols);
  /* 间隔别太小：两张并排时 4% 只有 30px，两张照片像被胶水粘住了。 */
  const gap = Math.round(Math.min(w, h) * 0.05);
  const cellW = (w - gap * (cols - 1)) / cols;
  const cellH = (h - gap * (rows - 1)) / rows;
  const boxW = Math.max(1, Math.min(cellW, cellH / RATIO));
  const boxH = boxW * RATIO;

  return Array.from({length: total}, (_, index) => {
    const row = Math.floor(index / cols);
    const inRow = index % cols;
    /* 最后一行常见的是一张或两张：整行居中，别吊在左边 —— 7 张时最后一张
       孤零零贴着左边缘，右边空一大块，看着像少画了。 */
    const inThisRow = Math.min(cols, total - row * cols);
    const shortRow = inThisRow < cols;
    const rowWidth = inThisRow * boxW + (inThisRow - 1) * gap;
    const cellX = shortRow
      ? x + (w - rowWidth) / 2 + inRow * (boxW + gap)
      : x + inRow * (cellW + gap) + (cellW - boxW) / 2;
    const cellY = y + row * (cellH + gap) + (cellH - boxH) / 2;
    return {
      x: Math.round(cellX),
      y: Math.round(cellY),
      w: Math.round(boxW),
      h: Math.round(boxH),
      angle: ANGLE[index % ANGLE.length],
      row,
      col: inRow,
      cols
    };
  });
}

/* 摆不下的那几处，图上用一句话交代 —— 悄悄少画比多画一句更糟。 */
export function frameOverflow(count) {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  return Math.max(0, total - MAX_FRAMES);
}

/* 同一趟的图要每次都长一样：撕边、涂鸦的抖动不能每点一次就变个样，
   否则人会以为「刚才那张更好看」。所以随机数带种子。 */
export function seeded(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 站与站之间的虚线。

   走哪条路是站序定的：同一排直接连，跨排走「下去 — 横穿两排之间的缝 —
   再下去」。但「怎么走过去」不交给尺子 —— 直上直下、四角尖尖的折线
   看着像电路板，不像人拿笔在纸上划的。

   所以每一段都带一点弧：
   · 横着走的那段是几道平缓的波，一路蛇过去；
   · 竖着走的那段（只有从框边到缝中线这么长）向一侧微微鼓起；
   · 拐弯的地方留一圈圆角，不是直角。

   弧的幅度有硬上限：缝只有四十来像素高，摆过 11px 就压到照片上了。
   所以「有趣」是靠节奏（波浪的个数随段长走），不是靠振幅。 */
const BEND_MAX = 12;
/* 波长：长段每 300px 一个波。150 的时候一道缝里能拐五个弯，看着像蚯蚓。 */
const WAVE_LEN = 300;

/* 沿着 from → to 走，中间按正弦摆开。t=0 和 t=1 时偏移为 0，
   所以两个端点仍然精确落在框边上，t 是整数个半波才不会甩出去。 */
function walk(from, to, amp, waves, steps) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const out = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const off = Math.sin(Math.PI * waves * t) * amp;
    out.push({x: from.x + dx * t + nx * off, y: from.y + dy * t + ny * off});
  }
  return out;
}

function sampleQuad(from, control, to, steps) {
  const out = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * control.y + t * t * to.y
    });
  }
  return out;
}

/* 把折线换成带手感的采样点。corners 是原来那 4 个（或 2 个）关键点，
   points 是画的时候真正用的密集点 —— 端点两者一致。 */
function handDrawn(corners, seed) {
  if (corners.length < 2) return {corners, points: corners.slice()};
  /* 拐角先让出一小圈半径：竖段只有从框边到缝中线这么长，半径不能大，
     大了段就没了。 */
  const trim = corners.map(() => 0);
  for (let i = 1; i < corners.length - 1; i += 1) {
    const lenA = Math.hypot(corners[i].x - corners[i - 1].x, corners[i].y - corners[i - 1].y);
    const lenB = Math.hypot(corners[i + 1].x - corners[i].x, corners[i + 1].y - corners[i].y);
    trim[i] = Math.max(0, Math.min(9, lenA * 0.42, lenB * 0.42));
  }

  const points = [{...corners[0]}];
  for (let i = 0; i < corners.length - 1; i += 1) {
    const a = corners[i];
    const b = corners[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.5) continue;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const from = {x: a.x + ux * trim[i], y: a.y + uy * trim[i]};
    const to = {x: b.x - ux * trim[i + 1], y: b.y - uy * trim[i + 1]};
    const span = Math.max(1, len - trim[i] - trim[i + 1]);
    const upright = Math.abs(b.x - a.x) < 0.5;
    /* 同一趟每次都摆同一边：靠段序号定方向，不点一次变一个样。 */
    const side = (i + seed) % 2 ? 1 : -1;
    /* 两张并排照片之间只有四十来像素，这个长度里弯什么都像手抖 —
       给它一点点斜度就够，弧度留给真正长得开的那几段。 */
    const tight = span < 80;
    /* 竖段更短：从框边到缝中线就这么一小截，鼓 8px 会拐成一个钩。
       它只要一点点弧，让人看出是手划的不是尺子压的。 */
    const amp = tight
      ? Math.min(5, span * 0.12)
      : Math.min(BEND_MAX, upright ? span * 0.2 : span * 0.13);
    const waves = Math.max(1, Math.round(span / WAVE_LEN));
    const steps = Math.max(6, Math.min(48, Math.round(span / 7)));
    /* 竖段太短，摆不出一个整波（20px 里左右各抖一次像筛子），
       只朝一侧鼓一下就够。 */
    const points2 = upright
      ? walk(from, to, amp * side, 1, steps)
      : walk(from, to, amp * side, waves, steps);
    points.push(...points2);

    if (trim[i + 1] > 0 && i + 2 < corners.length) {
      const c = corners[i + 1];
      const n = corners[i + 2];
      const len2 = Math.hypot(n.x - c.x, n.y - c.y) || 1;
      const arcEnd = {x: c.x + ((n.x - c.x) / len2) * trim[i + 1], y: c.y + ((n.y - c.y) / len2) * trim[i + 1]};
      points.push(...sampleQuad(to, c, arcEnd, 6));
    }
  }
  return {corners, points};
}

const centerOf = frame => ({x: frame.x + frame.w / 2, y: frame.y + frame.h / 2});
/* 从这一张的中心朝那个方向走，撞到自己的边就停 —— 线从相纸边缘出来。 */
const edgeOf = (frame, toward) => {
  const c = centerOf(frame);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (!dx && !dy) return c;
  const sx = dx ? (frame.w / 2) / Math.abs(dx) : Infinity;
  const sy = dy ? (frame.h / 2) / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return {x: c.x + dx * s, y: c.y + dy * s};
};

/* 返回每两站之间那一段：corners 是「走哪条路」的关键点（判结构用），
   points 是「笔怎么走」的采样点（画的时候用）。 */
export function routeCurves(frames, area) {
  const list = frames || [];
  if (list.length < 2) return [];
  const minX = Number(area?.x) || 0;
  const minY = Number(area?.y) || 0;
  const maxX = minX + (Number(area?.w) || 0);
  const maxY = minY + (Number(area?.h) || 0);
  const clampX = value => Math.min(maxX, Math.max(minX, value));
  const clampY = value => Math.min(maxY, Math.max(minY, value));

  const out = [];
  for (let i = 0; i < list.length - 1; i += 1) {
    const a = list[i];
    const b = list[i + 1];
    const ca = centerOf(a);
    const cb = centerOf(b);
    const corners = [];
    if (Math.abs(cb.y - ca.y) < 60 || Math.abs(cb.x - ca.x) < 60) {
      corners.push(edgeOf(a, cb), edgeOf(b, ca));
    } else {
      const down = cb.y > ca.y;
      const from = {x: clampX(ca.x), y: down ? a.y + a.h : a.y};
      const to = {x: clampX(cb.x), y: down ? b.y : b.y + b.h};
      const corridor = clampY((from.y + to.y) / 2);
      corners.push(from, {x: from.x, y: corridor}, {x: to.x, y: corridor}, to);
    }
    out.push(handDrawn(corners, i));
  }
  return out;
}

/* 星星、点点这类小东西落在框与框的空隙里。位置用拒绝采样找，
   找到的空隙不够就少画几个 —— 宁可空，也别压到站名和照片。 */
export function doodleSlots(frames, area, count, seed) {
  const rnd = seeded(seed);
  const taken = (frames || []).map(frame => ({x: frame.x, y: frame.y, w: frame.w, h: frame.h}));
  const ax = Number(area?.x) || 0;
  const ay = Number(area?.y) || 0;
  const aw = Number(area?.w) || 0;
  const ah = Number(area?.h) || 0;
  const out = [];
  const want = Math.max(0, Math.floor(Number(count) || 0));
  for (let tries = 0; tries < 600 && out.length < want; tries += 1) {
    const r = 15 + rnd() * 13;
    const x = ax + 26 + rnd() * Math.max(1, aw - 52);
    const y = ay + 26 + rnd() * Math.max(1, ah - 52);
    const hit = taken.some(box => x > box.x - r - 16 && x < box.x + box.w + r + 16
      && y > box.y - r - 16 && y < box.y + box.h + r + 16);
    if (hit) continue;
    taken.push({x: x - r, y: y - r, w: r * 2, h: r * 2});
    out.push({x: Math.round(x), y: Math.round(y), r: Math.round(r)});
  }
  return out;
}

/* ────────────────────────────────────────────────────────────────────────
   版式二「拼贴」：左边一张大图，右边一列小图。

   参照的是相册里那种拼贴页 —— 一张竖着的大照片压住左半边，右栏上面
   两张小的，下面几张横的，填满整高。它和网格版式的差别不在颜色，
   在「谁大」：网格里每张一样大，拼贴里第一张占掉四成宽度。

   右栏最多接 4 张（2 小 + 2 横）。再多就没有「小图」这一层了，
   会退回网格 —— 硬塞的话每张会被压成一条，人物脸都看不出。
   返回的框带 shape（hero / small / wide），画的那边按它决定要不要贴胶带。
   ──────────────────────────────────────────────────────────────────────── */
export const HERO_MAX = 5;
const HERO_RATIO = 1.41;

/* 把一段竖着切成 n 段，段间留 gap。最后一段贴着底边收 —— 逐段累加高
   会在舍入上攒出几个像素，最后一张的下边就出了区域。 */
const bands = (top, height, count, gap = 0) => Array.from({length: count}, (_, i) => {
  const y0 = top + Math.round((height * i) / count);
  const y1 = top + Math.round((height * (i + 1)) / count) - (i === count - 1 ? 0 : gap);
  return {y: y0, h: Math.max(1, y1 - y0)};
});

export function heroFrames(count, area, opts = {}) {
  const total = Math.min(MAX_FRAMES, Math.max(0, Math.floor(Number(count) || 0)));
  if (!total) return [];
  const aw = Math.max(0, Number(area?.w) || 0);
  const ah = Math.max(0, Number(area?.h) || 0);
  if (!aw || !ah) return [];
  /* 左下角要放一张便签：右栏只有一两张图时会撑满整高，大图仍是 0.62 高
     的话，左栏下面就空出一大块。这种时候让大图一直长到便签头顶 ——
     noteSpace 是「便签高度 + 间距」，由调用方量好传进来。 */
  const noteSpace = Math.max(0, Number(opts?.noteSpace) || 0);
  /* 五张往上退回网格：右栏已经没有小图的位置了。 */
  if (total > HERO_MAX) return frameGrid(total, area).map(frame => ({...frame, shape: 'grid'}));

  if (total === 1) {
    const w = Math.min(aw * 0.72, ah / HERO_RATIO);
    const h = w * HERO_RATIO;
    return [{
      x: Math.round(area.x + (aw - w) / 2),
      y: Math.round(area.y + (ah - h) / 2),
      w: Math.round(w),
      h: Math.round(h),
      angle: -1.2,
      shape: 'hero'
    }];
  }

  const gap = Math.round(Math.min(aw, ah) * 0.042);
  const leftW = Math.round(aw * 0.4);
  const rest = total - 1;
  /* 右栏只有一两张时，大图吃满整高减去便签；三张以上大图只占 0.62，
     下面留给便签，右栏那几张也正好排满。 */
  const heroWant = rest <= 2 && noteSpace > 0
    ? Math.max(ah * 0.42, ah - noteSpace)
    : ah * 0.7;
  /* 不贴便签时（他没写那句话）左栏会空出下半截，像画到一半停了。
     这时候大图不再守 1.41 的比例，直接把左栏整块吃掉 —— 照片裁得紧一点，
     好过留一个方方正正的空洞。 */
  const fill = !!opts?.fill;
  const heroW = fill ? leftW : Math.min(leftW, Math.round(heroWant / HERO_RATIO));
  const heroH = fill ? ah : Math.round(heroW * HERO_RATIO);
  const out = [{
    x: Math.round(area.x + (leftW - heroW) / 2),
    y: area.y,
    w: heroW,
    h: heroH,
    angle: -1.1,
    shape: 'hero'
  }];

  const rightX = area.x + leftW + Math.round(aw * 0.062);
  const rightW = area.x + aw - rightX;

  /* 只有一张要在右栏：竖着放满，别缩在顶上留一大片白。 */
  if (rest === 1) {
    out.push({x: rightX, y: area.y, w: rightW, h: Math.round(ah * 0.74), angle: 1.2, shape: 'wide'});
    return out;
  }
  /* 两张：右栏上下各一张横图，撑满整高。 */
  if (rest === 2) {
    bands(area.y, ah, 2).forEach((band, i) => {
      out.push({x: rightX, y: band.y, w: rightW, h: band.h, angle: i ? -1.1 : 1.1, shape: 'wide'});
    });
    return out;
  }

  /* 除不尽时把零头留给右边那张：两张都用 round 会多出一个像素，
     第二张的右边就出了区域（实测 985 > 984）。 */
  const halfW = Math.floor((rightW - gap) / 2);
  const wides = rest - 2;
  /* 右栏只剩一张横图时，把它的高度按「横」定下来（0.62 倍宽），
     多出来的高度全给上面两张小图 —— 不然那张会变成一块方板，
     既不像横图，又把大图比下去。两张以上横图时才按小图定高。 */
  const smallH = wides === 1
    ? Math.max(Math.round(ah * 0.2), ah - Math.round(rightW * 0.62) - gap)
    : Math.min(Math.round(ah * (rest === 3 ? 0.34 : 0.32)), Math.round(halfW * 1.3));
  for (let i = 0; i < 2; i += 1) {
    out.push({
      x: rightX + i * (halfW + gap),
      y: area.y,
      w: i ? rightW - halfW - gap : halfW,
      h: smallH,
      angle: i ? 1.4 : -1.6,
      shape: 'small'
    });
  }
  const wideTop = area.y + smallH + gap;
  /* 竖着切成几段时说「最后一段正好收在底边」，不是「每段一样高再累加」——
     累加的话舍入误差会攒到最后一张，把它的下边顶出区域一两个像素。 */
  bands(wideTop, area.y + ah - wideTop, wides).forEach((band, i) => {
    out.push({
      x: rightX,
      y: band.y,
      w: rightW,
      h: band.h,
      angle: i % 2 ? 0.9 : -0.9,
      shape: 'wide'
    });
  });
  return out;
}

/* ───────────────────────────────────────────────────────────────────���────
   版式三「漫游」：不排队，一张张散着贴。

   位置是照着「贴满一页手账」的样子定死的一组比例，不是随机撒 ——
   随机撒出来的框会压在一起、或者挤在一条线上。每个位置还带一个
   胶带方向（tl / tr / bl），画的时候据此贴一角。
   六张以上退回网格：散贴超过六张就不是拼贴，是垃圾堆。
   ──────────────────────────────────────────────────────────────────────── */
export const SCATTER_MAX = 6;
const SCATTER = [
  {x: 0.00, y: 0.00, w: 0.50, h: 0.36, a: -2.2, tape: 'tl'},
  {x: 0.58, y: 0.05, w: 0.33, h: 0.24, a: 2.4, tape: 'tr'},
  {x: 0.33, y: 0.40, w: 0.33, h: 0.31, a: -1.5, tape: 'bl'},
  {x: 0.69, y: 0.38, w: 0.22, h: 0.34, a: 1.9, tape: 'tr'},
  {x: 0.00, y: 0.60, w: 0.31, h: 0.28, a: 2.0, tape: 'tl'},
  {x: 0.40, y: 0.76, w: 0.42, h: 0.20, a: -1.2, tape: 'tl'}
];
/* 张数少了要挑哪几格：不能顺着拿前 N 个 —— 三张时右下角全空，
   看着像漏画了两张。所以按张数挑一组位置，把整页撑开。
   四张特意用第 6 格（贴底那道横条）收尾：只用前四个格时最下边缘到七成高就停了，
   底下留出一条空地，像画到一半没了下文。 */
const SCATTER_PICK = {1: [0], 2: [0, 5], 3: [0, 1, 4], 4: [0, 1, 2, 5], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5]};

export function scatterFrames(count, area) {
  const total = Math.min(MAX_FRAMES, Math.max(0, Math.floor(Number(count) || 0)));
  if (!total) return [];
  const aw = Math.max(0, Number(area?.w) || 0);
  const ah = Math.max(0, Number(area?.h) || 0);
  if (!aw || !ah) return [];
  if (total > SCATTER_MAX) return frameGrid(total, area).map(frame => ({...frame, shape: 'grid'}));

  if (total === 1) {
    const w = Math.min(aw * 0.7, ah / 1.3);
    const h = w * 1.3;
    return [{
      x: Math.round(area.x + (aw - w) / 2),
      y: Math.round(area.y + (ah - h) / 2),
      w: Math.round(w),
      h: Math.round(h),
      angle: -1.4,
      shape: 'hero',
      tape: 'tl'
    }];
  }

  return SCATTER_PICK[total].map(index => {
    const slot = SCATTER[index];
    return {
      x: Math.round(area.x + slot.x * aw),
      y: Math.round(area.y + slot.y * ah),
      w: Math.round(slot.w * aw),
      h: Math.round(slot.h * ah),
      angle: slot.a,
      shape: 'scatter',
      tape: slot.tape
    };
  });
}

/* ────────────────────────────────────────────────────────────────────────
   散贴之间的箭头：一条弧，不是折线。

   网格版式的线要绕开照片、走两行之间的缝，所以是折线；散贴这一版
   照片之间有整片空白，直线反而僵硬。一条两头落在相纸边上、中间
   朝一侧鼓一下的弧，看着像是拿笔在旁边补了一笔。
   bow 有上限：照片之间的空隙没有网格那版那么窄，但鼓过 100px 就
   会顶到旁边的框上。
   ──────────────────────────────────────────────────────────────────────── */
export function bowCurves(frames, area, seed = 0) {
  const list = frames || [];
  if (list.length < 2) return [];
  const minX = Number(area?.x) || 0;
  const minY = Number(area?.y) || 0;
  const maxX = minX + (Number(area?.w) || 0);
  const maxY = minY + (Number(area?.h) || 0);
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  const out = [];
  for (let i = 0; i < list.length - 1; i += 1) {
    const from = edgeOf(list[i], centerOf(list[i + 1]));
    const to = edgeOf(list[i + 1], centerOf(list[i]));
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    /* 同一趟每次摆同一边：靠段序号定，不点一次变一个样。 */
    const side = (i + (Math.abs(Number(seed) || 0) % 2)) % 2 ? 1 : -1;
    const bow = Math.min(96, Math.max(26, len * 0.2)) * side;
    const cx = clamp((from.x + to.x) / 2 + (-dy / len) * bow, minX + 18, maxX - 18);
    const cy = clamp((from.y + to.y) / 2 + (dx / len) * bow, minY + 18, maxY - 18);
    out.push({
      corners: [from, {x: cx, y: cy}, to],
      points: [{...from}, ...sampleQuad(from, {x: cx, y: cy}, to, 36)]
    });
  }
  return out;
}
