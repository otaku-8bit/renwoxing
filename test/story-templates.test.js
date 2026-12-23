import test from 'node:test';
import assert from 'node:assert/strict';
import {heroFrames, scatterFrames, bowCurves} from '../lib/story-layout.js';

const AREA = {x: 96, y: 428, w: 888, h: 640};

const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const inside = (frame, area) => frame.x >= area.x && frame.y >= area.y
  && frame.x + frame.w <= area.x + area.w && frame.y + frame.h <= area.y + area.h;

/* ── 版式二「拼贴」：一大一小 ──
   和网格版式共用同一条地基（一站一框、不重叠、不出界），差别在「谁大」：
   第一张要明显压过其余，否则换版式等于白换。 */
test('collage keeps one frame per stop, and the hero dominates the page', () => {
  for (let n = 1; n <= 5; n += 1) {
    const frames = heroFrames(n, AREA);
    assert.equal(frames.length, n, `${n} 处应有 ${n} 个框`);
    if (n < 3) continue;
    const hero = frames[0];
    assert.equal(hero.shape, 'hero');
    assert.ok(hero.h / hero.w > 1.2, `${n} 处：大图不是竖的，压不住版面`);
    /* 三处以上大图要明显高过别人 —— 只高一点点等于没有主次，
       那就退回网格版式了，换这一版没意义。 */
    for (const other of frames.slice(1)) {
      assert.ok(hero.h > other.h * 1.25, `${n} 处：大图没有明显比别人高`);
    }
  }
});

test('collage frames stay inside the area and never overlap', () => {
  for (let n = 1; n <= 5; n += 1) {
    const frames = heroFrames(n, AREA);
    for (const frame of frames) assert.ok(inside(frame, AREA), `${n} 处：框跑出区域`);
    for (let i = 0; i < frames.length; i += 1) {
      for (let j = i + 1; j < frames.length; j += 1) {
        assert.ok(apart(frames[i], frames[j]), `${n} 处：第 ${i + 1} 和第 ${j + 1} 个框叠在一起`);
      }
    }
  }
});

/* 只有一两张时右栏撑满整高，大图若还是固定 0.62 高，左下角会空一大块。
   noteSpace 是左下那张便签占的高度，大图要长到它头顶。 */
test('with one or two small frames the hero grows to leave room for the note', () => {
  for (const n of [2, 3]) {
    const plain = heroFrames(n, AREA)[0];
    const withNote = heroFrames(n, AREA, {noteSpace: 190})[0];
    assert.ok(withNote.h > plain.h, `${n} 处：大图没跟着便签长高`);
    assert.ok(withNote.y + withNote.h + 190 <= AREA.y + AREA.h + 1, `${n} 处：大图长过头，便签放不下`);
  }
});

/* 他没写那句话时便签不贴了，左栏下半截就空出来。这时大图要放弃 1.41 的比例、
   直接把左栏整块吃掉，否则底下留一个方方正正的空洞。 */
test('without the note the hero fills the whole left column', () => {
  for (const n of [3, 4, 5]) {
    const hero = heroFrames(n, AREA, {fill: true})[0];
    assert.equal(hero.y, AREA.y, `${n} 处：大图没贴着顶边`);
    assert.equal(hero.h, AREA.h, `${n} 处：大图没长满左栏`);
    const frames = heroFrames(n, AREA, {fill: true});
    for (let i = 1; i < frames.length; i += 1) {
      assert.ok(apart(hero, frames[i]), `${n} 处：大图压到了右栏`);
    }
    for (const frame of frames) assert.ok(inside(frame, AREA), `${n} 处：框跑出区域`);
  }
});

test('more than five stops falls back to the grid instead of squeezing', () => {
  const frames = heroFrames(7, AREA);
  assert.equal(frames.length, 7);
  assert.ok(frames.every(frame => frame.shape === 'grid'), '七处时没有退回网格');
});

test('collage layout rejects nonsense input instead of throwing', () => {
  assert.deepEqual(heroFrames(0, AREA), []);
  assert.deepEqual(heroFrames(-2, AREA), []);
  assert.deepEqual(heroFrames('x', AREA), []);
  assert.deepEqual(heroFrames(3, {x: 0, y: 0, w: 0, h: 0}), []);
});

/* ── 版式三「漫游」：散着贴 ── */
test('scatter keeps one frame per stop and stays inside the area', () => {
  for (let n = 1; n <= 6; n += 1) {
    const frames = scatterFrames(n, AREA);
    assert.equal(frames.length, n, `${n} 处应有 ${n} 个框`);
    for (const frame of frames) assert.ok(inside(frame, AREA), `${n} 处：框跑出区域`);
  }
});

/* 散贴最容易犯的错是压在一起 —— 一旦叠上，下面那张就有一半看不见。 */
test('scattered frames never overlap, even at six', () => {
  for (let n = 2; n <= 6; n += 1) {
    const frames = scatterFrames(n, AREA);
    for (let i = 0; i < frames.length; i += 1) {
      for (let j = i + 1; j < frames.length; j += 1) {
        assert.ok(apart(frames[i], frames[j]), `${n} 处：第 ${i + 1} 和第 ${j + 1} 个框叠在一起`);
      }
    }
  }
});

test('scattered frames spread over the page, not down one column', () => {
  const frames = scatterFrames(5, AREA);
  const xs = frames.map(frame => frame.x + frame.w / 2);
  const ys = frames.map(frame => frame.y + frame.h / 2);
  assert.ok(Math.max(...xs) - Math.min(...xs) > AREA.w * 0.3, '横向没铺开');
  assert.ok(Math.max(...ys) - Math.min(...ys) > AREA.h * 0.4, '纵向没铺开');
});

test('more than six stops falls back to the grid', () => {
  assert.ok(scatterFrames(8, AREA).every(frame => frame.shape === 'grid'));
});

/* 四张是最常见的张数（一天走三四站）。只用左上那四格时，最下边缘到七成就停，
   底下空出一条，看着像没画完 —— 所以四张必须有一张落到下半页。 */
test('four scattered frames reach the lower half of the page', () => {
  const frames = scatterFrames(4, AREA);
  const lowest = Math.max(...frames.map(frame => frame.y + frame.h));
  assert.ok(lowest > AREA.y + AREA.h * 0.85, '四张时下半页还是空的');
});

/* ── 散贴之间那道箭头 ── */
test('one bow per gap, both ends on the frame border', () => {
  const frames = scatterFrames(5, AREA);
  const curves = bowCurves(frames, AREA, 1);
  assert.equal(curves.length, 4);
  curves.forEach((curve, i) => {
    for (const [point, frame] of [[curve.points[0], frames[i]], [curve.points[curve.points.length - 1], frames[i + 1]]]) {
      const onEdge = Math.abs(point.x - frame.x) < 1.5
        || Math.abs(point.x - (frame.x + frame.w)) < 1.5
        || Math.abs(point.y - frame.y) < 1.5
        || Math.abs(point.y - (frame.y + frame.h)) < 1.5;
      assert.ok(onEdge, '箭头的端点没落在相纸边上');
    }
  });
});

test('the bow actually bows — a straight line would look like a ruler', () => {
  const frames = scatterFrames(4, AREA);
  const curve = bowCurves(frames, AREA, 1)[0];
  const a = curve.points[0];
  const b = curve.points[curve.points.length - 1];
  const mid = curve.points[Math.floor(curve.points.length / 2)];
  const offLine = Math.abs((b.x - a.x) * (a.y - mid.y) - (a.x - mid.x) * (b.y - a.y))
    / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
  assert.ok(offLine > 10, '这条线是直的，没有弧');
});

test('bows stay inside the area', () => {
  for (let n = 2; n <= 6; n += 1) {
    for (const curve of bowCurves(scatterFrames(n, AREA), AREA, 1)) {
      for (const point of curve.points) {
        assert.ok(point.x >= AREA.x - 1 && point.x <= AREA.x + AREA.w + 1, `${n} 处：弧跑出左右`);
        assert.ok(point.y >= AREA.y - 1 && point.y <= AREA.y + AREA.h + 1, `${n} 处：弧跑出上下`);
      }
    }
  }
});

test('the same trip always bows the same way', () => {
  const frames = scatterFrames(5, AREA);
  assert.deepEqual(bowCurves(frames, AREA, 1), bowCurves(frames, AREA, 1));
});
