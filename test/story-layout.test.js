import test from 'node:test';
import assert from 'node:assert/strict';
import {
  frameGrid, frameOverflow, routeCurves, doodleSlots, seeded, MAX_FRAMES
} from '../lib/story-layout.js';

const AREA = {x: 84, y: 392, w: 912, h: 794};

/* 框数是这条需求的地基：一趟去了 7 处，图上就得有 7 个框。
   这里不测「好不好看」，只钉住三件能算的事：数量、不重叠、比例。 */
test('one frame per stop, from 1 to 12', () => {
  for (let n = 0; n <= MAX_FRAMES; n += 1) {
    assert.equal(frameGrid(n, AREA).length, n, `${n} 处应有 ${n} 个框`);
  }
});

test('more than twelve stops collapses to twelve frames and says how many are left', () => {
  assert.equal(frameGrid(20, AREA).length, MAX_FRAMES);
  assert.equal(frameOverflow(20), 8);
  assert.equal(frameOverflow(12), 0);
  assert.equal(frameOverflow(3), 0);
});

test('frames sit inside the area and keep the polaroid ratio', () => {
  for (let n = 1; n <= MAX_FRAMES; n += 1) {
    for (const frame of frameGrid(n, AREA)) {
      assert.ok(frame.x >= AREA.x, `${n} 处：框跑出左边界`);
      assert.ok(frame.y >= AREA.y, `${n} 处：框跑出上边界`);
      assert.ok(frame.x + frame.w <= AREA.x + AREA.w, `${n} 处：框跑出右边界`);
      assert.ok(frame.y + frame.h <= AREA.y + AREA.h, `${n} 处：框跑出下边界`);
      const ratio = frame.h / frame.w;
      assert.ok(Math.abs(ratio - 1.22) < 0.02, `${n} 处：比例 ${ratio.toFixed(2)} 不像相纸`);
    }
  }
});

/* 两个框叠在一起，用户看到的就是一张烂图 —— 而且照片会互相盖住。 */
test('no two frames overlap', () => {
  for (let n = 2; n <= MAX_FRAMES; n += 1) {
    const frames = frameGrid(n, AREA);
    for (let i = 0; i < frames.length; i += 1) {
      for (let j = i + 1; j < frames.length; j += 1) {
        const a = frames[i], b = frames[j];
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        assert.ok(apart, `${n} 处：第 ${i + 1} 和第 ${j + 1} 个框叠在一起`);
      }
    }
  }
});

test('the lone frame in an odd last row is centered', () => {
  const frames = frameGrid(3, AREA);
  const last = frames[2];
  const left = last.x - AREA.x, right = AREA.x + AREA.w - (last.x + last.w);
  assert.ok(Math.abs(left - right) <= 2, '第三个框没居中');
});

test('a single stop gets one big frame, not a thumbnail', () => {
  const [only] = frameGrid(1, AREA);
  assert.ok(only.w > AREA.w * 0.55, '只有一处时框太小了');
});

test('nonsense input returns nothing rather than throwing', () => {
  assert.deepEqual(frameGrid(0, AREA), []);
  assert.deepEqual(frameGrid(-3, AREA), []);
  assert.deepEqual(frameGrid('x', AREA), []);
  assert.deepEqual(frameGrid(4, {x: 0, y: 0, w: 0, h: 0}), []);
});

/* ── 连线：从这张的边走到下一张的边 ── */
test('one curve per gap, and none for a single frame', () => {
  const frames = frameGrid(5, AREA);
  assert.equal(routeCurves(frames, AREA).length, 4);
  assert.deepEqual(routeCurves(frameGrid(1, AREA), AREA), []);
  assert.deepEqual(routeCurves([], AREA), []);
});

/* 线要从相纸边缘出来。从照片正中出发的话，后半截被框盖住，
   图上只剩缝隙里几截碎虚线，像虚线掉了一地。 */
test('route ends sit on the frame border, never inside it', () => {
  const frames = frameGrid(4, AREA);
  const curves = routeCurves(frames, {x: 0, y: 0, w: 1080, h: 1440});
  assert.equal(curves.length, 3);
  curves.forEach((curve, i) => {
    for (const [point, frame] of [[curve.points[0], frames[i]], [curve.points[curve.points.length - 1], frames[i + 1]]]) {
      const onEdge = Math.abs(point.x - frame.x) < 1.5
        || Math.abs(point.x - (frame.x + frame.w)) < 1.5
        || Math.abs(point.y - frame.y) < 1.5
        || Math.abs(point.y - (frame.y + frame.h)) < 1.5;
      assert.ok(onEdge, '线的端点没落在框边上');
      assert.ok(point.x >= frame.x - 1 && point.x <= frame.x + frame.w + 1, '端点跑出框左/右');
      assert.ok(point.y >= frame.y - 1 && point.y <= frame.y + frame.h + 1, '端点跑出框上/下');
    }
  });
});

/* 跨行走「下去—横向—再下去」，横的那一段落在两行之间的缝里。
   斜穿的话会把站名压掉，12 处时整张图没法看。
   判的是「走哪条路」（corners），不是「笔怎么划」（points）——
   后者是斜的、带弧的，本来就该是斜的。 */
test('a diagonal step detours through the gap between rows', () => {
  const frames = frameGrid(4, AREA);
  const step = routeCurves(frames, {x: 0, y: 0, w: 1080, h: 1440})[1];
  assert.equal(step.corners.length, 4, '跨行是不是走了折线');
  const [from, , , to] = step.corners;
  const corridor = step.corners[1].y;
  assert.equal(step.corners[2].y, corridor, '横的那一段不水平');
  assert.ok(corridor > from.y && corridor < to.y, '走廊没落在两行之间');
});

test('route points stay inside the paper', () => {
  const bounds = {x: 58, y: 330, w: 964, h: 846};
  for (let n = 2; n <= 12; n += 1) {
    for (const curve of routeCurves(frameGrid(n, AREA), bounds)) {
      for (const point of curve.points) {
        assert.ok(point.x >= bounds.x && point.x <= bounds.x + bounds.w, `${n} 处：点跑出左右`);
        assert.ok(point.y >= bounds.y && point.y <= bounds.y + bounds.h, `${n} 处：点跑出上下`);
      }
    }
  }
});

/* ── 「乱套」有三种样子，机器也要判得出来 ──
   模型画的那条线之所以经不起看，就是三样全占：自己跟自己交叉、一段叠在
   另一段上、走到一半往回拐。这三件都是几何，能量，所以钉成不变量。 */
const segmentOf = (curve, i) => [curve.points[i], curve.points[i + 1]];
/* 两端各收 2px 再判：同一张照片上两条线的端点本来就该碰在一起，
   那不算交叉；收掉 2px 就不会把「接上」误判成「交叉」。 */
function shrinkSeg([a, b], pad = 2) {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const p = Math.min(pad, len / 3);
  return [{x: a.x + ux * p, y: a.y + uy * p}, {x: b.x - ux * p, y: b.y - uy * p}];
}
function crosses([a, b], [c, d]) {
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const within = (p, q, r) => q.x >= Math.min(p.x, r.x) - 0.01 && q.x <= Math.max(p.x, r.x) + 0.01
    && q.y >= Math.min(p.y, r.y) - 0.01 && q.y <= Math.max(p.y, r.y) + 0.01;
  const o1 = side(a, b, c), o2 = side(a, b, d), o3 = side(c, d, a), o4 = side(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && within(a, c, b)) return true;
  if (o2 === 0 && within(a, d, b)) return true;
  if (o3 === 0 && within(c, a, d)) return true;
  if (o4 === 0 && within(c, b, d)) return true;
  return false;
}
/* 线段有没有钻进框里。贴边不算，钻进去才算。 */
function entersBox([a, b], box) {
  const x0 = box.x + 1.5, x1 = box.x + box.w - 1.5;
  const y0 = box.y + 1.5, y1 = box.y + box.h - 1.5;
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (!clip(-dx, a.x - x0)) return false;
  if (!clip(dx, x1 - a.x)) return false;
  if (!clip(-dy, a.y - y0)) return false;
  if (!clip(dy, y1 - a.y)) return false;
  return t1 - t0 > 1e-6;
}

test('no two stretches of the route cross, and none lie on top of another', () => {
  for (let n = 3; n <= MAX_FRAMES; n += 1) {
    const curves = routeCurves(frameGrid(n, AREA), AREA);
    const segs = [];
    curves.forEach((curve, ci) => {
      for (let i = 0; i < curve.points.length - 1; i += 1) segs.push({ci, i, seg: shrinkSeg(segmentOf(curve, i))});
    });
    for (let i = 0; i < segs.length; i += 1) {
      for (let j = i + 1; j < segs.length; j += 1) {
        const a = segs[i], b = segs[j];
        /* 同一条曲线相邻的几段本来就首尾相接，收掉 2px 之后仍可能擦边；
           它们是同一条笔画，不算交叉。 */
        if (a.ci === b.ci && Math.abs(a.i - b.i) <= 2) continue;
        assert.ok(!crosses(a.seg, b.seg),
          `${n} 处：第 ${a.ci + 1} 段和第 ${b.ci + 1} 段交叉或叠在一起`);
      }
    }
  }
});

/* 线只能一路向前（朝终点的方向投影一直增加），不能走过去又拐回来。
   横着走的那一段有起伏，y 会有上有下 —— 那不是「回头」，只要它在
   前进方向上的投影不倒车就不算。 */
test('the route never doubles back on itself', () => {
  for (let n = 2; n <= MAX_FRAMES; n += 1) {
    for (const curve of routeCurves(frameGrid(n, AREA), AREA)) {
      const pts = curve.points;
      const head = pts[0];
      const tail = pts[pts.length - 1];
      const len = Math.hypot(tail.x - head.x, tail.y - head.y) || 1;
      const ux = (tail.x - head.x) / len;
      const uy = (tail.y - head.y) / len;
      let progress = 0;
      for (const point of pts) {
        const next = (point.x - head.x) * ux + (point.y - head.y) * uy;
        /* 8px 的容差：弧度本身会让投影有极小抖动，那不是倒车。 */
        assert.ok(next >= progress - 8, `${n} 处：线走到一半往回拐了`);
        progress = Math.max(progress, next);
      }
    }
  }
});

/* 线从两张照片之间的缝里过，不能横穿照片 —— 横穿会把站名和时间压掉。 */
test('the route never runs over a photo', () => {
  for (let n = 2; n <= MAX_FRAMES; n += 1) {
    const frames = frameGrid(n, AREA);
    routeCurves(frames, AREA).forEach((curve, ci) => {
      for (let i = 0; i < curve.points.length - 1; i += 1) {
        for (const frame of frames) {
          assert.ok(!entersBox(segmentOf(curve, i), frame), `${n} 处：第 ${ci + 1} 段从照片上穿过去了`);
        }
      }
    });
  }
});

/* ── 涂鸦：只落在空隙里 ── */
test('doodles never land on a frame', () => {
  const frames = frameGrid(6, AREA);
  const slots = doodleSlots(frames, AREA, 6, 12345);
  assert.ok(slots.length > 0);
  for (const slot of slots) {
    for (const frame of frames) {
      const overlap = slot.x + slot.r > frame.x && slot.x - slot.r < frame.x + frame.w
        && slot.y + slot.r > frame.y && slot.y - slot.r < frame.y + frame.h;
      assert.ok(!overlap, '涂鸦压到框上了');
    }
  }
});

test('the same trip always gets the same doodles', () => {
  const frames = frameGrid(6, AREA);
  assert.deepEqual(doodleSlots(frames, AREA, 6, 99), doodleSlots(frames, AREA, 6, 99));
  assert.notDeepEqual(doodleSlots(frames, AREA, 6, 99), doodleSlots(frames, AREA, 6, 100));
});

test('seeded random stays in [0, 1) and repeats', () => {
  const a = seeded(42);
  const b = seeded(42);
  for (let i = 0; i < 50; i += 1) {
    const v = a();
    assert.ok(v >= 0 && v < 1, '随机数越界');
    assert.equal(v, b(), '同一种子给出的序列不一样');
  }
});
