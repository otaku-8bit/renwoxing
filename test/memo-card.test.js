/* 随手拍的成品卡：一张照片套一层骨架。
   这里只测「算得出来的那部分」—— 照片怎么裁、字落在哪、默认套哪一套。
   真正画出来的样子靠 Playwright 看，不靠断言。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MEMO_TEMPLATES, memoTemplateOf, memoVariantOf, memoLayout,
  coverRect, cardLine, cityName, memoCardName, DEFAULT_TEMPLATE,
  MEMO_CROPS, MEMO_RATIOS, DEFAULT_RATIO, ratioOf, MEMO_FILTERS,
  EDIT_DEFAULT, normalizeEdit, editFilter, cropBox, orientedSize, photoTarget
} from '../public/memo-card.js';

const inside = (box, layout) => box.x >= 0 && box.y >= 0
  && box.x + box.w <= layout.w && box.y + box.h <= layout.h;

test('三套模板：拍立得、胶片、票根', () => {
  assert.deepEqual(MEMO_TEMPLATES.map(t => t.key), ['polaroid', 'film', 'ticket'], '一张照片能套的三套框');
  const layout = memoLayout('polaroid');
  assert.ok(layout.w > 0 && layout.h > 0, '画布没有尺寸');
  assert.ok(inside(layout.photo, layout), '照片窗跑出画布');
  assert.ok(layout.stamp.cx > 0 && layout.stamp.cy > 0, '印章没位置');
  assert.equal(memoTemplateOf('daily').key, DEFAULT_TEMPLATE, '旧数据里的日签要退回拍立得');
  assert.equal(memoTemplateOf('nope').key, DEFAULT_TEMPLATE, '认不出来的模板也要退回默认那套');
});

test('胶片：上下两条齿孔把画面框住，落款在片基下面', () => {
  const layout = memoLayout('film');
  assert.equal(layout.paint, 'film');
  assert.ok(layout.band.h >= layout.photo.h + layout.band.perf * 2 - 1, '片基得比画面高出一上一下两条齿孔');
  assert.ok(layout.photo.y >= layout.band.y + layout.band.perf - 1, '画面上沿让开齿孔条');
  assert.ok(layout.photo.x > layout.band.x && layout.photo.w < layout.band.w, '画面两边也得留片基');
  assert.ok(layout.band.y + layout.band.h <= layout.place.y, '点位名压到片基上了');
  assert.ok(layout.h > layout.photo.h, '卡底得留出落款的位置');
  assert.ok(layout.band.perfW > 0 && layout.band.perfGap > 0, '齿孔要有个尺寸，不然画出来是一排白条');
  /* 孔之间的黑要比孔宽：参考图里一排孔是「等距打孔」，孔挨太近就成了一排白牙。 */
  assert.ok(layout.band.perfGap > layout.band.perfW, '孔距要比孔宽，孔才是一枚一枚的');
  assert.ok(layout.band.perfH > layout.band.perf * 0.5, '孔要顶着条子上下沿，不能缩在中间');
  assert.ok(layout.label && layout.label.y < layout.band.y, '纸头上那行小字得在片子上面');
});

test('票根：上一半票面、下一半票根，虚线落在照片下面', () => {
  const layout = memoLayout('ticket');
  assert.equal(layout.paint, 'ticket');
  assert.ok(layout.tear.y > layout.photo.y + layout.photo.h, '可撕的虚线压在照片上了');
  assert.ok(layout.title.y > layout.tear.y, '标题得印在下半张票根上');
  assert.ok(layout.place.y > layout.title.y && layout.when.y > layout.place.y, '点位和日期要一行一行往下排');
  assert.ok(layout.valid.y > layout.when.y && layout.valid.y + layout.valid.size <= layout.h, '「当日有效」掉出卡了');
  assert.ok(layout.stamp.cy > layout.tear.y && layout.stamp.cx + layout.stamp.r < layout.w, '印章压到票面上，或者掉出右边界');
  /* 票是躺在白页上的一张卡：外面那圈白页 + 影，票才有分量。 */
  assert.ok(layout.card.x > 0 && layout.card.y > 0, '票面贴着画布边，看不出是「一张票」');
  assert.ok(layout.card.x + layout.card.w < layout.w, '票面撑满画布，白页没了');
  assert.ok(layout.photo.x - layout.card.x >= 80, '票面上的纸边太窄，照片又顶到卡边了');
});

test('票根不能真挖空：出片是 JPEG，透明的地方会变成黑的', () => {
  const card = fs.readFileSync(new URL('../public/memo-card.js', import.meta.url), 'utf8');
  assert.doesNotMatch(card, /destination-out/, '缺口和圆角都得画出来，不能挖');
  assert.match(card, /const PAINTERS = \{paper: paintPaperCard, film: paintFilmCard, ticket: paintTicketCard\}/, '三套框各有一支笔，靠 paint 字段分发');
  /* 票的影子是它「躺在纸上」的全部依据，删了就成了一个色块。 */
  assert.match(card, /shadowBlur = 30/, '票面要有影，不然只是纸上一块色');
  assert.match(card, /ctx.fillStyle = '#fdfbf6'/, '白页要铺，缺口才有地方透');
});

test('拍立得：照片窗在上、留白在下，字不压在照片上', () => {
  const layout = memoLayout('polaroid');
  assert.ok(layout.photo.y + layout.photo.h <= layout.place.y, '点位名压到照片上了');
  assert.ok(layout.place.y < layout.when.y, '日期要排在点位名下面');
  assert.ok(layout.when.y + 40 <= layout.h, '字掉出画布底边');
  /* 下面那条留白得够宽：拍立得的辨识度全在那块白上。 */
  assert.ok(layout.h - (layout.photo.y + layout.photo.h) > layout.photo.h * 0.25);
});

test('画幅：五档都在，照片窗按选中的那一档变形，卡也跟着长高', () => {
  assert.deepEqual(MEMO_RATIOS.map(r => r.key), ['1:1', '4:3', '3:4', '16:9', '9:16']);
  assert.equal(DEFAULT_RATIO, '1:1', '默认给最稳的那一档');
  for (const item of MEMO_RATIOS) {
    const layout = memoLayout('polaroid', item.key);
    const actual = layout.photo.w / layout.photo.h;
    assert.ok(Math.abs(actual - item.ratio) < 0.01, `${item.name}：照片窗不是这个比例，实际 ${actual.toFixed(3)}`);
    assert.ok(inside(layout.photo, layout), `${item.name}：照片窗跑出画布`);
    assert.ok(layout.photo.w <= 1080 - 72 * 2 + 1, `${item.name}：照片比卡的留边还宽`);
    /* 左右留边一样宽 —— 缩窄的竖版要摆正中间。 */
    assert.ok(Math.abs(layout.photo.x - (layout.w - layout.photo.x - layout.photo.w)) <= 1, `${item.name}：没有居中`);
    /* 字和印章在照片下面，任何一种画幅都不许压到照片上。 */
    assert.ok(layout.photo.y + layout.photo.h <= layout.place.y, `${item.name}：点位名压到照片上了`);
    assert.ok(layout.when.y + 40 <= layout.h, `${item.name}：字掉出画布底边`);
  }
  /* 竖图再长也有上限：9:16 不该出一张两米长的卡。 */
  assert.ok(memoLayout('polaroid', '9:16').h <= 2000, '9:16 的卡撑得太长了');
  /* 认不出来的画幅退回 1:1。 */
  assert.deepEqual(memoLayout('polaroid', 'nope'), memoLayout('polaroid', '1:1'));
  assert.equal(ratioOf('3:4'), 0.75);
});

test('拍立得三种纸边都在，且各有自己的纸色', () => {
  const variants = memoTemplateOf('polaroid').variants;
  assert.deepEqual(variants.map(v => v.key), ['white', 'kraft', 'torn']);
  assert.equal(new Set(variants.map(v => v.paper)).size, 3, '三种纸边得是三种纸色，不然看不出区别');
  for (const variant of variants) {
    assert.equal(memoVariantOf('polaroid', variant.key).key, variant.key);
  }
  assert.equal(memoVariantOf('polaroid', 'nope').key, 'white', '认不出的纸边退回第一种');
});

test('照片按短边铺满、居中裁，绝不拉伸', () => {
  const box = {x: 0, y: 0, w: 400, h: 300};
  /* 竖图进横框：按短边铺满，取样出来是一块和框同比例的切片，上下各裁掉一些。 */
  const tall = coverRect(1000, 2000, box);
  assert.ok(Math.abs(tall.sw / tall.sh - box.w / box.h) < 1e-9, '取样框要和照片窗同比例，否则就是拉伸');
  assert.ok(tall.sw <= 1000.0001 && tall.sh <= 2000.0001, '取样框不能超出原图');
  assert.ok(Math.abs(tall.sy - (2000 - tall.sh) / 2) < 1e-6, '裁切要居中，不能从顶上切');
  /* 横图进方框：短边铺满。 */
  const wide = coverRect(2000, 1000, {x: 0, y: 0, w: 300, h: 300});
  assert.ok(Math.abs(wide.sh - 1000) < 1e-6, '横图的短边该铺满');
  assert.ok(Math.abs(wide.sw - 1000) < 1e-6, '方框取的是一块正方的切片');
  /* 边界：没图的时候别算出 NaN。 */
  const none = coverRect(0, 0, box);
  assert.equal(none.sw, 0);
});

test('短句只取开头一句，没写就留白', () => {
  assert.equal(cardLine(''), '');
  assert.equal(cardLine('   '), '');
  assert.equal(cardLine('风很好。人不多'), '风很好', '只留第一句，卡片不是正文');
  const long = cardLine('这是一句很长很长很长很长很长很长很长很长的话');
  assert.ok([...long].length <= 17, `该收在十六字内，实际 ${[...long].length}`);
  assert.ok(long.endsWith('…'), '收尾要看得见被截了');
});

test('城市名归一：后缀、直辖市的「城区」都去掉', () => {
  assert.equal(cityName('广州市'), '广州');
  assert.equal(cityName('上海城区'), '上海');
  assert.equal(cityName('佛山'), '佛山');
  assert.equal(cityName(''), '');
  assert.equal(cityName('香港特别行政区'), '香港');
});

test('文件名叫得出来是哪一处、哪一刻', () => {
  const at = new Date(2026, 10, 18, 9, 5, 7);
  assert.equal(memoCardName({city: '广州', place: '沙面'}, at), '广州-沙面-20261118-090507.jpg');
  assert.equal(memoCardName({}, at), '随手拍-20261118-090507.jpg');
});

test('拍摄页照新规格排：左补光、右模板、中快门、顶上一关一翻', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  assert.match(html, /class="mc-top"/, '顶部要有一条自己的栏');
  assert.match(html, /data-mc-light/, '左下要有补光');
  assert.match(html, /data-mc-tpl\b/, '右下要有纸边');
  assert.match(html, /data-mc-shutter/, '底部要有快门');
  assert.ok(html.indexOf('data-mc-light') < html.indexOf('data-mc-tpl'), '补光在左、纸边在右');
  /* 快门居中靠的是三格等分，不是两枚按钮把中间挤歪。 */
  assert.match(css, /\.mc-tools\{[^}]*grid-template-columns:1fr auto 1fr/);
  assert.match(css, /\.mc-tools>\[data-mc-light\]\{justify-self:start\}/);
  assert.match(css, /\.mc-tools>\[data-mc-tpl\]\{justify-self:end\}/);
});

test('取景框上有九宫格：四根线，不吃点击', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  const grid = html.slice(html.indexOf('class="mc-grid"'), html.indexOf('class="mc-cardprev"'));
  assert.ok(grid.length > 0, '取景框里没有九宫格');
  assert.equal((grid.match(/<i><\/i>/g) || []).length, 4, '九宫格要四根线：两横两竖');
  assert.ok(html.indexOf('class="mc-frame"') < html.indexOf('class="mc-grid"'), '九宫格得画在画面里');
  assert.match(css, /\.mc-grid\{[^}]*pointer-events:none/, '辅助线不许挡住快门区域的点击');
  for (const pos of ['left:33.333%', 'left:66.666%', 'top:33.333%', 'top:66.666%']) {
    assert.ok(css.includes(pos), `九宫格少了 ${pos} 这根线`);
  }
});

test('画幅在拍之前就能选：取景框按比例变形，抓帧也只抓框里那块', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  assert.match(html, /data-mc-ratios/, '取景那一层要有一排画幅');
  assert.match(app, /buildRatios\(\);paintRatioChrome\(\)/, '进来就得把那一排建出来');
  assert.match(app, /--frame-ar/, '画幅要落到 CSS 变量上，框子才知道自己多长');
  assert.match(css, /\.mc-stage\{[^}]*aspect-ratio:var\(--frame-ar,1\)/, '取景框得跟着画幅走');
  assert.match(css, /width:min\(calc\(100vw - 20px\), calc\(\(100dvh - 308px\) \* var\(--frame-ar,1\)\)\)/,
    '竖版要按屏高收，否则会顶出屏幕；308px 里含框外那圈灯带（两侧各 22px 封顶），少了它矮屏上画幅排和快门会叠在一起');
  assert.doesNotMatch(css, /width:min\([^;]*--led-band/, '取景框尺寸不许再跟灯带粗细挂钩');
  /* 抓帧按画幅裁：框外的画面不该跟着进照片。 */
  const shot = app.slice(app.indexOf('async function takeMemoShot'), app.indexOf('async function saveMemoShot'));
  assert.match(shot, /ratioOf\(memoRatio\)/, '快门得知道自己该裁成什么比例');
  assert.match(shot, /ctx\.drawImage\(video,sx,sy,sw,sh/, '只把框里那一块画进 canvas');
  const paint = app.slice(app.indexOf('async function paintShot'), app.indexOf('function repaintShot'));
  assert.match(paint, /ratio:memoRatio/, '卡上的照片窗得和取景框同一个画幅');
});

test('拍完不是直接存原图：先进模板那一层，点保存才上传', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const shot = app.slice(app.indexOf('async function takeMemoShot'), app.indexOf('async function saveMemoShot'));
  assert.doesNotMatch(shot, /uploadMemoFiles/, '快门按下去那一下不该直接上报');
  assert.match(shot, /openShot\(blob\)/, '拍完要进模板预览');
  const save = app.slice(app.indexOf('async function saveMemoShot'), app.indexOf('function closeMemoShot'));
  assert.match(save, /paintMemoCard|toBlob/, '保存要落成成品图');
  assert.match(save, /uploadMemoFiles\(\[file\]/, '成品得回到这一站的记录里');
  assert.match(app, /paintMemoCard\(canvas/, '预览和成品用的是同一个渲染器');
});

test('补光和模板是两件事：摊开一件就收起另一件', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const light = app.slice(app.indexOf('function setLightPanel'), app.indexOf('let memoStream='));
  assert.match(light, /if\(open\)setTplStrip\(false\)/);
  const strip = app.slice(app.indexOf('function setTplStrip'), app.indexOf('buildPresets();'));
  assert.match(strip, /if\(open\)setLightPanel\(false\)/);
});

test('屏幕补光不进照片：合成那一层只画帧', async () => {
  const card = fs.readFileSync(new URL('../public/memo-card.js', import.meta.url), 'utf8');
  const paint = card.slice(card.indexOf('function placePhoto'), card.indexOf('function paintPaper'));
  assert.match(paint, /drawImage\(src\.canvas/, '照片窗只该画那一帧');
  assert.doesNotMatch(paint, /--mc-|mc-halo|mc-ring/, '补光是屏上的事，画进图里就成了白边');
});

test('三种光是画在取景框里的三种形态，不是框外一圈', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  const frameAt = html.indexOf('class="mc-frame"');
  const glowAt = html.indexOf('data-mc-glow');
  assert.ok(frameAt > -1 && glowAt > frameAt, '光得长在取景框里面');
  assert.ok(glowAt < html.indexOf('class="mc-cardprev"'), '光要在模板预览下面那层，不能盖住卡');
  for (const g of ['ring', 'wash', 'bar']) {
    assert.ok(html.includes(`data-g="${g}"`), `少了 ${g} 这一层`);
    assert.match(css, new RegExp(`\\.mc-glow i\\[data-g="${g}"\\]`), `CSS 里没有 ${g} 的形态`);
  }
  /* 三种形态各自换一种铺法：中间亮、四边更浓的一圈 / 中间一团 / 顶上下压。
     环形不能再退回「两圈大模糊内阴影」—— 那种铺法光全糊在四边，
     中间那张脸一格都照不到，量下来开灯只比关灯亮 8。 */
  /* 环形不是「照亮画面」，是**贴着框内沿的一圈反光**。
     用户两轮都提到「漫射」：灯带只贴在边上，光不该把整个取景框填满 ——
     所以这层不给任何底色，中心那个像素必须还是相机的画面。
     但**不许靠调暗来收边**：贴边两层实心高光，往外两层衰减带加起来 40px 上下，
     画面中间一大块不动，边上的亮度一分不减。 */
  assert.match(css, /i\[data-g="ring"\]\{[^}]*background:none/, '环形那层不许铺满画面：铺满就是漫射');
  /* 「拉到最高」得是人手能拉的，不是写死一条恒亮的边：
     那一圈的颜色只能来自变量，滑块才管得住它。 */
  const ringRule = css.slice(css.indexOf('i[data-g="ring"]{'), css.indexOf('i[data-g="wash"]{'));
  assert.doesNotMatch(ringRule, /rgba?\(|#[0-9a-f]{3,6}\b/, '这一圈的颜色只能来自变量，滑块才管得住它');
  /* 最贴边那层必须是**零模糊的实心线**：带模糊的层掺着画面本色，
     系数怎么加也只是一个掺了绿的中间色 —— 这就是「一节一节往上拔」拔不动的原因。
     零模糊层不掺画面，亮度直接等于灯色；滑块到顶就是这个亮度的顶。 */
  assert.match(ringRule, /inset 0 0 0 2px var\(--led-fill4\)/,
    '贴边要一层零模糊的实心线，否则永远够不到灯色本身');
  assert.match(ringRule, /inset 0 0 2px 0 var\(--led-fill4\)/, '第二层是贴着它的实心高光');
  assert.match(ringRule, /inset 0 0 10px 0 var\(--led-fill4\)/, '第三层还是实心亮线 —— 强度不靠调暗省');
  assert.match(ringRule, /inset 0 0 60px -20px var\(--led-fill3\)/, '衰减带要够宽，亮才收得住而不是被削掉');
  const ringShadow = (ringRule.match(/inset 0 0 (\d+)px/g) || []).map(s => Number(s.match(/(\d+)px/)[1]));
  assert.ok(ringShadow.every(b => b <= 60), `衰减半径 ${ringShadow} 超过 60px 就会糊到画面中间`);
  /* 亮度是靠「压边」不是靠「减光」：fill3 在 .85 以上，被削回过 .55 一档就是变暗。 */
  assert.match(app, /'--led-fill3',rgbaOf\(hex,0\.8[5-9]\*a\)|'--led-fill3',rgbaOf\(hex,0\.9\d?\*a\)/,
    '贴边那圈的光强不许被削，收边靠范围不靠调暗');
  /* 拉满时 fill4 必须真的到 1：系数打折就等于顶被自己削了一截，手够不着天花板。 */
  assert.match(app, /'--led-fill4',rgbaOf\(hex,1\.00\*a\)/, 'fill4 不许打折，否则拉满也到不了灯色');
  assert.match(css, /i\[data-g="wash"\]\{[^}]*radial-gradient/);
  assert.match(css, /i\[data-g="bar"\]\{[^}]*linear-gradient\(to bottom/);
  assert.match(css, /\.mc-glow\{[^}]*mix-blend-mode:screen/, '补光是提亮，不是糊一层灰');
});

test('灯是框外一整圈矩形灯管：把画面整个包起来，不是一堆小方块', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  assert.match(html, /data-mc-leds/, '取景那一层要留出灯带的位置');
  /* 灯在框外，但**只在框外**：外扩量和画出来的粗细是同一对数。
     以前 border 按滑块粗细写、外扩卡在空地上，多出来的宽度整个盖在画面里，
     看着就是画面外面又裹了一圈黄胶带。 */
  assert.match(css, /--led-w:14px;--led-room:10px;--led-room-y:14px/, '粗细和两个方向的空地各自留着');
  /* **横向和纵向必须分开算**。取景框宽 = 屏宽 - 20，左右各只剩 10px；
     一个数管四边的话，滑块从 10 往上全都白给 —— 实测 50% 和 100% 灯带都是 390×390，
     推子后半段整段是死的，人拉了半天什么也没发生。
     现在横向仍卡在左右空地，纵向按上下空地放开，推子这才真的推得动。 */
  assert.match(css, /--led-vx:min\(var\(--led-w\),var\(--led-room\)\)/, '横向厚度只受左右空地约束');
  assert.match(css, /--led-vy:min\(var\(--led-w\),var\(--led-room-y\)\)/, '纵向厚度受上下空地约束');
  const ratiosRule = css.slice(css.indexOf('.memo-camera .mc-ratios{'), css.indexOf('.memo-camera .mc-ratio{'));
  assert.match(ratiosRule, /top:calc\(100% \+ var\(--led-vy\) \+ 8px\)/, '画幅排长在框底下，躲的是纵向那条');
  assert.match(ratiosRule, /z-index:5/, '画幅排要在灯带之上，不能靠位置算得准');
  const ledRule = css.slice(css.indexOf('.memo-camera .mc-leds{'), css.indexOf('/* 拍完那一层'));
  assert.match(ledRule, /left:calc\(-1 \* var\(--led-vx\)\)/, '灯带横向长在取景框外面');
  assert.match(ledRule, /top:calc\(-1 \* var\(--led-vy\)\)/, '灯带纵向长在取景框外面');
  /* 一整圈描边就是灯管本体：四条边首尾相连，四角跟着取景框的圆角接上。
     横竖不同宽，所以 border-width 是「上下 左右」两个数，圆角也分横竖两个半径。 */
  assert.match(ledRule, /border-width:var\(--led-vy\) var\(--led-vx\)/, '上下比左右粗：纵向的空地本来就更多');
  assert.match(ledRule, /border-radius:calc\(24px \+ var\(--led-vx\)\) \/ calc\(24px \+ var\(--led-vy\)\)/,
    '横竖不同宽，圆角也得横竖各给一个，否则角落鼓成怪角');
  /* **光一律不外扩**：发光面积就是这个矩形，外面不许再散雾。
     用户原话「为什么灯光外泄，不要超出容器范围，不需要模拟真实灯光的漫射扩散」。 */
  assert.doesNotMatch(ledRule, /,\s*0 0 [\d.]+px/, '灯带外不许有一圈外扩的晕（外扩层不带 inset）');
  assert.match(ledRule, /box-shadow:inset 0 0 [^;]*var\(--led-halo-soft\)/, '只留贴着画面内沿那一圈反光');
  assert.match(ledRule, /var\(--led-halo-soft\)/, '反光得是灯色');
  /* 别再退回一颗颗方块：方块是另一套东西，这一圈是一整条。 */
  assert.doesNotMatch(css, /\.mc-led\{|\.mc-led-band/, '灯是一整条，不是排开的小方块');
  assert.doesNotMatch(app, /buildLeds|mc-led-band/, '灯是常驻的一圈，不按画幅重排');
  for (const v of ['--led-w', '--led-core', '--led-halo', '--led-halo-soft']) {
    assert.ok(app.includes(`setProperty('${v}'`), `paintGlow 没写 ${v}`);
  }
  /* 粗细滑块 0→100 正好走完框外那一整块纵向空地：推到底就是灯带能长到的边。
     写死一个数就不行（上一版 72）：大屏没到头就先顶住、小屏上过半是空的，两头都不对。 */
  assert.match(app, /const ledW=8\+clamp01\(lightBorder\/100\)\*Math\.max\(0,roomY-8\)/,
    '滑块行程要按纵向空地走，推到底正好贴边，不能留死区');
  /* 默认那一档按像素定：空地大的屏和矮屏默认一样粗 —— 按百分比定的话，
     同一根推子在大屏上是 29px、矮屏上只有 10px，一进来就不是同一条灯。 */
  assert.match(app, /if\(!bwTouched\)lightBorder=Math\.round\(clamp01\(\(21-8\)\/Math\.max\(1,roomY-8\)\)\*100\)/,
    '默认粗细按 21px 反算，不跟着空地漂');
  assert.match(app, /let bwTouched=false/, '得记得这条推子人手动过没有');
  /* 纵向空地必须按**没摊开面板时**的框量：摊开时框会整体上抬（--tune-lift），
     拿抬起来的位置去量，矮屏上会算成 0，灯带整条消失（实测 667 上就是 0px）。
     上移量是 max()/calc()，getComputedStyle 读不出数，所以算在普通像素变量里。 */
  assert.match(css, /--mc-shift:30px/, '框的中线上移量要写成普通像素变量，JS 才读得到');
  assert.match(app, /const ftop=innerHeight\/2-shift-r\.height\/2/, '空地按抬之前的框位置量，不按当前状态量');
  assert.doesNotMatch(app, /--led-band'/, '灯带宽度由 CSS 从 --led-w 推，JS 别另外插一手');
  /* 画面上那一层是灯照进来的光：**只占贴边一圈**，中心还画面本色。
     以前的渐变从中心 0.68 就开始铺，整幅画面泛黄 —— 用户说的「漫射」就是它。 */
  const ringRule = css.slice(css.indexOf('i[data-g="ring"]{'), css.indexOf('i[data-g="wash"]{'));
  assert.doesNotMatch(ringRule, /--mc-bw/, '环形那层不许再自己算一套光斑半径');
  assert.doesNotMatch(ringRule, /38cqmin/, '别退回两圈大模糊内阴影：中间照不到');
  assert.match(ringRule, /background:none/, '中心七成要给画面本色，光只贴着边');
  assert.match(ringRule, /--led-fill4/, '贴边那圈高光还得留');
  assert.match(css, /\.mc-frame\{[^}]*container-type:size/, 'cqmin 得有容器查询撑着');
  /* 亮度滑块走轻微上凸的曲线；但条上的填充和圆点仍按手指真实位置画，
     否则拉到头之前就看不出自己拉到哪了。 */
  assert.match(app, /const p=Math\.pow\(raw,0\.62\)/, '强度曲线：默认档就要亮得看得见');
  assert.match(app, /fill\.style\.width=`\$\{Math\.round\(raw\*100\)\}%`/);
});

test('灯管本体就是灯色本身，不是白管子外面套一圈光', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const glow = app.slice(app.indexOf('function paintGlow()'), app.indexOf('function setLightPanel'));
  /* 管身直接用灯色，只提亮一点点。兑一大半白就变成「米白画框上叠了一层彩色光」——
     用户原话「为什么不是直接让这个框架发绿光 而是在黄色灯光的基础上叠加上去」。 */
  const core = glow.match(/'--led-core',([^;]*)/);
  assert.ok(core, 'paintGlow 要写 --led-core');
  assert.match(core[1], /mixWhite\(hex,0\.30\)/, '管身是灯色本身，兑一点白提亮，别兑成白框');
  assert.doesNotMatch(core[1], /mixWhite\(hex,0\.[5-9]/, '不许再兑大半白，那会变回「白框 + 彩光」');
  /* 画面里那团亮心也是灯色，兑白兑多了就偏黄，跟灯不是一个色。 */
  const c1 = glow.match(/'--mc-c1',rgbaOf\(mixWhite\(hex,([\d.]+)\)/);
  assert.ok(c1, '画面里那层亮心要用灯色兑白');
  assert.ok(Number(c1[1]) <= 0.25, `亮心兑白 ${c1[1]} 太多，会显出「黄光叠在画面上」`);
  /* 灯带和画面之间那道缝不再填光：光一过缝就出了矩形。
     缝本来就只有 2px，不留光也不难看 —— 灯带现在紧贴画面，这道缝已经没有了。 */
  const frame = css.slice(css.indexOf('.memo-camera .mc-frame{'), css.indexOf('.memo-camera.is-front .mc-frame video'));
  assert.doesNotMatch(frame, /box-shadow:0 0 [^;]*var\(--led-halo\)/, '取景框外不许再散光去填缝');
});

test('补光有一枚真正的开关：开/关就一件事，不用先摊开调色台', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  /* 调色台顶上那行：写着「补光」，右边一枚拨动开关。 */
  assert.match(html, /class="mc-power"/, '面板顶要有那一行');
  assert.match(html, /data-mc-power[^>]*role="switch"[^>]*aria-checked="false"/, '开关得是 switch 语义');
  /* 点它只做一件事：翻过来。灯灭就把调色台一起收掉。 */
  assert.match(app, /if\(event\.target\.closest\('\[data-mc-power\]'\)\)\{[\s\S]{0,260}lightOn=!lightOn;paintGlow\(\)/,
    '这枚开关就是电源，按一下就翻');
  assert.match(app, /lightOn=!lightOn;paintGlow\(\);\n  if\(!lightOn\)setLightPanel\(false\)/, '关灯要把台一起收');
  assert.match(app, /\[data-mc-power\]'\)\?\.setAttribute\('aria-checked',String\(lightOn\)\)/, '开关状态得跟着灯走');
  /* 拨到右边 = 亮，轨道用当前灯色；拨到左边 = 灭。 */
  assert.match(css, /\.mc-switch\[aria-checked="true"\]\{background:var\(--mc-hue/, '亮着的开关用这盏灯自己的色');
  assert.match(css, /\.mc-switch\[aria-checked="true"\] i\{left:21px\}/, '拨过去得看见');
  /* 面板是浮在画面之上的另一层：摊开它，取景框不改大小 —— 两件事不该互相挤压。 */
  assert.doesNotMatch(css, /is-tuning \.mc-stage\{[^}]*width:/, '摊开面板不许把取景框挤小');
  assert.match(css, /is-tuning \.mc-stage\{[^}]*--tune-lift/, '矮屏只许往上让，让的是位置不是大小');
  assert.doesNotMatch(css, /\.mc-panel::before\{/, '面板底下不铺底台：那块半透明底板压在画面上，比控件还显眼');
});

test('边框那条只在环形光下出现：另外两种光没有「边框」这回事', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  assert.match(app, /bench\.hidden=lightMode!=='ring'/, '切到柔光/条形时边框那条要收起来');
  assert.match(app, /lightBorder=Math\.round\(clamp01\(\(event\.clientX-rect\.left\)\/rect\.width\)\*100\)/);
  assert.match(css, /\.mc-bw\[hidden\]\{display:none\}/);
});

test('补光面板是一张调色台：拾色器 + 调色块 + 亮度 + 三种发光', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  const panel = html.slice(html.indexOf('class="mc-panel"'), html.indexOf('class="mc-fail"'));
  for (const part of ['data-mc-sv', 'data-mc-hue', 'data-mc-swatches', 'data-mc-lum-track', 'data-mc-modes', 'data-mc-bw-track']) {
    assert.ok(panel.includes(part), `调色台里少了 ${part}`);
  }
  /* 拾色器照 Photoshop 那张摆：方块（横饱和、竖明暗）+ 一条竖的色相。
     圆盘那套只能兑白，取不到暗色 —— 用户要的是全色域，不是一圈粉彩。 */
  assert.doesNotMatch(css, /\.mc-wheel/, '圆盘已经拆了');
  assert.doesNotMatch(app, /conic-gradient|atan2/, '角度取色那套也一起走');
  assert.match(css, /\.mc-sv\{[^}]*linear-gradient\(to top,#000/, '方块竖轴是明暗：往下压到黑');
  assert.match(css, /\.mc-hue\{[^}]*linear-gradient\(to bottom,#ff0000/, '色相条是竖的七段');
  /* 色值模型只有一套：HSV。饱和 0 是白、明暗 0 是黑，方块里每一点都取得到。 */
  assert.match(app, /function hsvToHex\(h,s,v=1\)/);
  assert.doesNotMatch(app, /hslToHex|hexToHsl/, '留两套换算迟早拿错一套');
  assert.match(app, /lightSat=clamp01\(\(event\.clientX-rect\.left\)\/rect\.width\)/);
  assert.match(app, /lightVal=1-clamp01\(\(event\.clientY-rect\.top\)\/rect\.height\)/);
  assert.match(app, /lightHue=clamp01\(\(event\.clientY-rect\.top\)\/rect\.height\)\*359\.9/);
  assert.doesNotMatch(app, /SWATCH_MAX_SAT/, '色域不设上限');
  /* 四枚场景换的是同一个色值，不是另走一条渲染路；换过去要把暗度拉回满 ——
     不然从深色跳到一个「暖白」场景，出来的还是深色。 */
  const preset = app.slice(app.indexOf("const preset=event.target.closest('[data-mc-preset]')"), app.indexOf("const mode=event.target.closest('[data-mc-mode]')"));
  const swatch = app.slice(app.indexOf("const swatch=event.target.closest('[data-mc-swatch]')"), app.indexOf("const mode=event.target.closest('[data-mc-mode]')"));
  assert.match(preset, /lightHue=p\.h;lightSat=p\.s\/100;lightVal=1/, '场景也得落到色相/饱和/明暗上');
  assert.match(swatch, /lightHue=p\.h;lightSat=p\.s\/100;lightVal=1/, '调色块同理');
});

test('比例：在照片窗里取一块居中的最大矩形，绝不越出窗', () => {
  const win = {x: 72, y: 72, w: 936, h: 936, r: 4};
  assert.deepEqual(cropBox(win, 0), win, '“填满”就是原来的照片窗，一个像素都不动');
  for (const crop of MEMO_CROPS.filter(c => c.ratio)) {
    const box = cropBox(win, crop.ratio);
    assert.ok(box.x >= win.x && box.y >= win.y, `${crop.name}：跑到窗外面了`);
    assert.ok(box.x + box.w <= win.x + win.w && box.y + box.h <= win.y + win.h, `${crop.name}：比窗还大`);
    assert.ok(Math.abs(box.w / box.h - crop.ratio) < 0.01, `${crop.name}：比例不对，实际 ${(box.w / box.h).toFixed(3)}`);
    /* 居中：左右上下两边留的纸一样宽。 */
    assert.ok(Math.abs((box.x - win.x) - (win.x + win.w - box.x - box.w)) <= 1, `${crop.name}：没有居中`);
  }
  /* 竖版那一档：高度吃到窗底，宽度收窄 —— 竖拍的头才不会被切掉。 */
  const tall = cropBox(win, 9 / 16);
  assert.equal(tall.h, win.h);
  assert.ok(tall.w < win.w * 0.6);
});

test('缩进去的照片不许贴着卡边 —— 贴着边像印歪了', () => {
  for (const ratio of MEMO_RATIOS) {
    const layout = memoLayout('polaroid', ratio.key);
    assert.deepEqual(photoTarget(layout, 'fill'), layout.photo, `${ratio.name}：填满还是原来的照片窗`);
    for (const crop of MEMO_CROPS.filter(c => c.ratio)) {
      const box = photoTarget(layout, crop.key);
      const edge = Math.round(Math.min(layout.w, layout.h) * 0.045);
      /* 照片窗本来就离边 72 —— 所以只要求「缩进去的那一档」不贴边。 */
      const inset = box.w !== layout.photo.w || box.h !== layout.photo.h;
      if (!inset) continue;
      const gap = Math.min(box.x, box.y, layout.w - box.x - box.w, layout.h - box.y - box.h);
      assert.ok(gap >= edge - 1, `${ratio.name} ${crop.name}：离卡边只有 ${gap}px，看着像印歪了`);
      assert.ok(Math.abs(box.w / box.h - crop.ratio) < 0.01, `${ratio.name} ${crop.name}：比例被改坏了`);
      assert.ok(inside(box, layout), `${ratio.name} ${crop.name}：跑出画布`);
    }
  }
});

test('滤镜和滑块串成一条 filter，超出范围先夹住', () => {
  assert.equal(editFilter(EDIT_DEFAULT), 'none', '什么都不动的时候不该挂一个无效滤镜');
  assert.equal(editFilter({...EDIT_DEFAULT, bright: 20}), 'brightness(1.20)');
  assert.equal(editFilter({...EDIT_DEFAULT, saturate: -50}), 'saturate(0.50)');
  const film = editFilter({...EDIT_DEFAULT, filter: 'film'});
  assert.match(film, /sepia/, '滤镜要落到 canvas 认得的那几个函数上');
  /* 滤镜在前、滑块在后：反了会把滤镜的色偏一起放大。 */
  const both = editFilter({...EDIT_DEFAULT, filter: 'film', contrast: 10});
  assert.ok(both.indexOf('sepia') < both.indexOf('contrast(1.10)'), '滤镜该排在滑块前面');
  /* 面板传上来的值不规整也要能画。 */
  assert.equal(normalizeEdit({bright: 999}).bright, 50);
  assert.equal(normalizeEdit({bright: -999}).bright, -50);
  assert.equal(normalizeEdit({rotate: 450}).rotate, 90, '转几圈都归到 0/90/180/270');
  assert.equal(normalizeEdit({rotate: -90}).rotate, 270);
  assert.equal(normalizeEdit({crop: 'nope', filter: 'nope'}).crop, 'fill');
  assert.equal(normalizeEdit({crop: 'nope', filter: 'nope'}).filter, '');
});

test('转 90° 之后原图的宽高换过来，取样框才落得对', () => {
  assert.deepEqual(orientedSize(2000, 1000, 0), {w: 2000, h: 1000});
  assert.deepEqual(orientedSize(2000, 1000, 90), {w: 1000, h: 2000});
  assert.deepEqual(orientedSize(2000, 1000, 180), {w: 2000, h: 1000});
  assert.deepEqual(orientedSize(2000, 1000, 270), {w: 1000, h: 2000});
});

test('确认页：微调夹在重拍和保存之间，面板里是比例、三滑块、滤镜', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
  const html = app.slice(app.indexOf('memoCamera.innerHTML='), app.indexOf('document.body.append(memoCamera)'));
  const foot = html.slice(html.indexOf('mc-shot-foot'), html.indexOf('<section class="mc-edit"'));
  assert.ok(foot.indexOf('data-mc-retake') < foot.indexOf('data-mc-edit'), '微调在重拍右边');
  assert.ok(foot.indexOf('data-mc-edit') < foot.indexOf('data-mc-save'), '微调在保存左边');
  assert.match(foot, />微调</, '入口上写的字就是「微调」');
  assert.match(html, /data-mc-crop-row/, '要有比例那一排');
  for (const tone of ['bright', 'contrast', 'saturate']) {
    assert.match(html, new RegExp(`data-mc-tone="${tone}"`), `少了 ${tone} 这根滑块`);
  }
  assert.match(html, /data-mc-filter-row/, '要有滤镜那一排');
  assert.match(html, /data-mc-rotate/);
  assert.match(html, /data-mc-flipx/);
  assert.match(html, /data-mc-edit-done/, '改完得有个出口');
  assert.match(html, /data-mc-edit-undo/, '点错了得能退出去');
  const panel = html.slice(html.indexOf('<section class="mc-edit"'));
  assert.ok(panel.indexOf('data-mc-edit-undo') < panel.indexOf('data-mc-edit-done'), '撤销在完成左边');
  /* 面板收着的时候不能占版面；摊开的时候模板条让位。 */
  assert.match(css, /\.mc-edit\[hidden\]\{display:none\}/);
  assert.match(css, /\.mc-shot\.is-editing .mc-shot-foot\{display:none\}/);
  /* 保存是实心的那枚，微调是透明的 —— 层级要分得开。 */
  assert.match(css, /\.mc-shot-tune\{[^}]*background:transparent/);
  assert.match(css, /\.mc-shot-save\{[^}]*background:#b4553a/);
});

test('撤销退回打开面板那一刻，而不是一步步往回退', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const set = app.slice(app.indexOf('function setEditPanel'), app.indexOf('async function takeMemoShot'));
  assert.match(set, /if\(open\)\{editSnapshot=\{\.\.\.memoEdit\}/, '打开面板时先记下这一刻的样子');
  const undo = app.slice(app.indexOf("event.target.closest('[data-mc-edit-undo]')"), app.indexOf('const ratioBtn='));
  assert.match(undo, /memoEdit=\{\.\.\.editSnapshot\}/, '撤销要把参数恢复成快照');
  assert.match(undo, /setEditPanel\(false\)/, '撤销完就退出去 —— 别让人还得再点一次完成');
  assert.match(undo, /repaintShot\(\)/, '退出去之前得把画面还原成原来那张');
});

test('拍完先给原片，套不套框由人自己点', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const card = fs.readFileSync(new URL('../public/memo-card.js', import.meta.url), 'utf8');
  const open = app.slice(app.indexOf('async function openShot'), app.indexOf('function paintShotStrip'));
  assert.match(open, /memoTemplate=''/, '一按快门就跳进拍立得，等于替人做了决定');
  assert.doesNotMatch(open, /memoTemplate=DEFAULT_TEMPLATE/, '别再自动套默认那套');
  /* 确认页那一排是「不加框 + 每一套相框」：收掉它就没有「不加框」这个选项了。 */
  const strip = app.slice(app.indexOf('function paintShotStrip'), app.indexOf('async function paintShot'));
  assert.match(strip, /key:'',name:'不加框'/, '得有不加框这一枚');
  assert.match(strip, /\{key:'',name:'不加框',shape:'none'\},\.\.\.MEMO_TEMPLATES/, '原片在前，相框跟在后面');
  assert.match(strip, /const list=memoTemplate\?memoTemplateOf\(memoTemplate\)\.variants:\[\]/, '没框就没有纸边可挑');
  /* 不套框那一档：画布就是照片本身，不铺纸、不印字、不盖印章。 */
  const paint = card.slice(card.indexOf('export async function paintMemoCard'), card.indexOf('const layout = memoLayout'));
  assert.match(paint, /if \(!template\)/, '没有模板时走原片那一档');
  assert.match(paint, /placePhoto\(ctx, plain, image, edit, true\)/, '原片要铺满，别留纸边那条缝');
  assert.doesNotMatch(paint.slice(0, paint.indexOf('const layout = memoLayout')), /paintPaper/, '原片不该先铺一张纸');
});

test('只剩一套模板时，取景页那排模板条收掉', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const build = app.slice(app.indexOf('function buildTplStrip'), app.indexOf('function paintPaperRow'));
  assert.match(build, /MEMO_TEMPLATES\.length<2\?'':/, '只有一枚按钮的模板条按下去什么都不会变');
});

test('微调只改这一张：重拍清空，保存之前一直带着', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const open = app.slice(app.indexOf('async function openShot'), app.indexOf('function paintShotStrip'));
  assert.match(open, /memoEdit=\{\.\.\.EDIT_DEFAULT\}/, '新拍的一张要从原片开始');
  const paint = app.slice(app.indexOf('async function paintShot'), app.indexOf('function repaintShot'));
  assert.match(paint, /edit:memoEdit/, '预览和成品都得吃同一份微调参数');
  const save = app.slice(app.indexOf('async function saveMemoShot'), app.indexOf('function closeMemoShot'));
  assert.match(save, /querySelector\('\[data-mc-canvas\]'\)/, '存的必须是屏上那张卡，不是原片');
  assert.match(save, /toBlob/, '存的必须是屏上那张卡，不是原片');
});
