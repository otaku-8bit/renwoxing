import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFactCard, buildNotes, readInput, listPhotos, MAX_FEELING, MAX_DETAIL} from '../lib/story-facts.js';
import {auditStory} from '../lib/story.js';

const place = (name, extra = {}) => ({id: 'p-' + name, name, category: 'walk', address: '某条路 1 号', ...extra});
const stop = (name, begin, leave, duration, date = '2026-10-31', extra = {}) => ({
  place: place(name, extra.place),
  date,
  begin,
  leave,
  duration
});

test('事实卡只收 plan 里真有的东西：没有站点就是空的', () => {
  const card = buildFactCard({request: {city: '聊城', date: '2026-10-31'}});
  assert.equal(card.city, '聊城');
  assert.deepEqual(card.stops, []);
  assert.equal(card.spent, null);
  assert.equal(card.days, 0);
});

test('「示例·」前缀去掉：写进文案的不能是演示数据', () => {
  const card = buildFactCard({stops: [stop('示例·花影咖啡', '09:00', '10:00', 60)]});
  assert.equal(card.stops[0].name, '花影咖啡');
});

test('时间是原样抄的，抄不出来就留空，不猜', () => {
  const card = buildFactCard({stops: [stop('一处', '9:5', '10:00', 60)]});
  assert.equal(card.stops[0].arrive, '');
  assert.equal(card.stops[0].leave, '10:00');
});

test('花费只加用户填的实际花费：人均价是估价，不能当花掉的钱', () => {
  const plan = {stops: [stop('A', '09:00', '10:00', 60), stop('B', '11:00', '12:00', 60)]};
  const entries = {'p-A': {actualCost: 45}, 'p-B': {actualCost: 100}};
  const card = buildFactCard(plan, entries);
  assert.equal(card.spent, 145);
  /* 没填的一分也不算，不拿 0 去摊 */
  assert.equal(buildFactCard(plan, {'p-A': {actualCost: 45}}).spent, 45);
  assert.equal(buildFactCard(plan, {}).spent, null);
});

test('评分只有填过的才平均', () => {
  const plan = {stops: [stop('A', '09:00', '10:00', 60), stop('B', '11:00', '12:00', 60)]};
  const card = buildFactCard(plan, {'p-A': {rating: 5}, 'p-B': {rating: 4}});
  assert.equal(card.avgRating, 4.5);
  assert.equal(buildFactCard(plan, {'p-A': {rating: 5}}).avgRating, 5);
  assert.equal(buildFactCard(plan, {}).avgRating, null);
  /* `Number(null)` 是 0：没填过的站不能算进平均，否则卡片上写「平均 0 星」 */
  assert.equal(buildFactCard(plan, {'p-A': {rating: null}, 'p-B': {rating: 0}}).avgRating, null);
  assert.equal(buildFactCard(plan, {'p-A': {actualCost: null, rating: null}}).stops[0].cost, null);
  assert.equal(buildFactCard(plan, {'p-A': {actualCost: ''}}).stops[0].cost, null);
  assert.equal(buildFactCard(plan, {'p-A': {actualCost: 0}}).stops[0].cost, 0);
});

test('几天看的是 stops 上的日期，不是 request 里写的', () => {
  const plan = {request: {date: '2026-10-30'}, stops: [
    stop('A', '09:00', '10:00', 60, '2026-10-31'),
    stop('B', '14:00', '15:00', 60, '2026-11-01')
  ]};
  const card = buildFactCard(plan);
  assert.equal(card.days, 2);
  assert.equal(card.date, '2026-10-30');
  assert.equal(card.endDate, '2026-11-01');
});

test('类别翻成中文；不认识的类别留空，不硬套', () => {
  const card = buildFactCard({stops: [stop('A', '09:00', '10:00', 60, '2026-10-31', {place: {category: 'coffee'}}), stop('B', '11:00', '12:00', 60, '2026-10-31', {place: {category: '奇怪'}})]});
  assert.equal(card.stops[0].category, '咖啡');
  assert.equal(card.stops[1].category, '');
});

test('有备注就带上，空白备注不算', () => {
  const plan = {stops: [stop('A', '09:00', '10:00', 60)]};
  assert.equal(buildFactCard(plan, {'p-A': {note: '  门口排队 '}}).stops[0].note, '门口排队');
  assert.equal(buildFactCard(plan, {'p-A': {note: '   '}}).stops[0].note, '');
});

test('现场记录只取有字的，最多 20 条', () => {
  const run = {records: [{placeName: 'A', note: '好吃'}, {placeName: 'B', note: '  '}, ...Array.from({length: 25}, (_, i) => ({placeName: 'C' + i, note: '一条'}))]};
  const notes = buildNotes(run);
  assert.equal(notes.length, 20);
  assert.equal(notes[0].note, '好吃');
  assert.ok(!notes.some(item => item.note === ''));
  assert.deepEqual(buildNotes(null), []);
});

test('两句输入超长就报错，不悄悄截断', () => {
  assert.deepEqual(readInput({feeling: ' 有点累 ', detail: ''}), {feeling: '有点累', detail: ''});
  assert.throws(() => readInput({feeling: '字'.repeat(MAX_FEELING + 1)}), /当时的感觉/);
  assert.throws(() => readInput({detail: '字'.repeat(MAX_DETAIL + 1)}), /一个细节/);
  assert.deepEqual(readInput(null), {feeling: '', detail: ''});
});

/* ── 含金量的来源：算得出来的距离和时长 ──
   西湖西线上真实的四处坐标（断桥 → 平湖秋月 → 浙博孤山馆区 → 曲院风荷），
   直线约 2.3 公里。断言给的是一个区间 —— 这些数是给文案用的，
   不是给导航用的，多几十米不重要；重要的是「不能是 0，也不能是 40」。 */
const westlake = (name, lng, lat) => ({place: {id: 'p-' + name, name, category: 'walk', location: [lng, lat]}});

test('公里按人排的顺序累加，不是最近邻重排', () => {
  const plan = {stops: [
    {...westlake('断桥残雪', 120.1548, 30.2588), date: '2026-08-15', begin: '09:20', leave: '10:10', duration: 50},
    {...westlake('平湖秋月', 120.1460, 30.2550), date: '2026-08-15', begin: '10:25', leave: '10:55', duration: 30},
    {...westlake('浙博孤山馆区', 120.1415, 30.2532), date: '2026-08-15', begin: '11:00', leave: '12:15', duration: 75},
    {...westlake('曲院风荷', 120.1355, 30.2476), date: '2026-08-15', begin: '12:40', leave: '13:30', duration: 50}
  ]};
  const card = buildFactCard(plan);
  assert.ok(card.km > 2.0 && card.km < 2.8, `公里数应在 2.0–2.8 之间，实际 ${card.km}`);
  assert.equal(card.kmMissing, 0);
  assert.equal(card.span, 250); // 09:20 → 13:30
  /* 模型会把 430 念成「4 小时 30 分」，所以时长也照人话给一份 */
  assert.equal(card.spanText, '4 小时 10 分');
  assert.equal(card.daily.length, 1);
  assert.equal(card.daily[0].weekday, '周六');
  assert.ok(card.longest);
  assert.equal(card.longest.from, '断桥残雪');
  assert.equal(card.longest.to, '平湖秋月');
});

test('跨天不算走过去的那一段；总时长只在一天时给', () => {
  const plan = {stops: [
    {...westlake('A', 120.15, 30.25), date: '2026-08-15', begin: '09:00', leave: '10:00', duration: 60},
    {...westlake('B', 120.00, 30.10), date: '2026-08-16', begin: '09:00', leave: '10:00', duration: 60}
  ]};
  const card = buildFactCard(plan);
  assert.equal(card.km, null);       // 两天各一站，中间那段不是走出来的
  assert.equal(card.longest, null);
  assert.equal(card.span, null);
  assert.equal(card.daily.length, 2);
});

test('没坐标的站不进公里，但要说出少算了几个', () => {
  const plan = {stops: [
    {...westlake('A', 120.15, 30.25), date: '2026-08-15', begin: '09:00', leave: '10:00', duration: 60},
    {place: {id: 'p-B', name: 'B', category: 'walk'}, date: '2026-08-15', begin: '10:30', leave: '11:00', duration: 30}
  ]};
  const card = buildFactCard(plan);
  assert.equal(card.km, null);       // 一段都量不出来
  assert.equal(card.kmMissing, 1);
});

test('星期按本地日期算，差一天都不行', () => {
  const plan = {stops: [{...westlake('A', 120.15, 30.25), date: '2026-08-15', begin: '09:00', leave: '10:00', duration: 60}]};
  assert.equal(buildFactCard(plan).daily[0].weekday, '周六');
  const next = {stops: [{...westlake('A', 120.15, 30.25), date: '2026-08-16', begin: '09:00', leave: '10:00', duration: 60}]};
  assert.equal(buildFactCard(next).daily[0].weekday, '周日');
});

test('只有真放假的日子写上假期名；调休上班那天不写，免得把人指错', () => {
  const plan = {stops: [
    {...westlake('A', 120.15, 30.25), date: '2026-10-02', begin: '09:00', leave: '10:00', duration: 60},
    {...westlake('B', 120.16, 30.26), date: '2026-10-03', begin: '09:00', leave: '10:00', duration: 60}
  ]};
  const holidayDays = [
    {name: '国庆节', date: '2026-10-02', isOffDay: true},
    {name: '国庆节', date: '2026-10-03', isOffDay: false}
  ];
  const card = buildFactCard(plan, {}, {holidayDays});
  assert.equal(card.daily[0].holiday, '国庆节');
  assert.equal(card.daily[1].holiday, '');
});

test('照片列出能选的那几张，只收图片', () => {
  const plan = {stops: [{place: {id: 'p-A', name: '一处'}}]};
  const entries = {'p-A': {media: [{id: 'm1', kind: 'image'}, {id: 'm2', kind: 'file'}, {id: 'm3', kind: 'image'}]}};
  assert.deepEqual(listPhotos(plan, entries).map(item => item.id), ['m1', 'm3']);
  assert.equal(listPhotos(plan, {}).length, 0);
});

/* ── 交回来之后的对照 ── */
const story = (title, body, moment) => ({xhs: {title, body}, moment});
const goodBody = [
  '① 顺序照抄就行：断桥残雪 → 平湖秋月 → 浙博孤山馆区 → 楼外楼 → 曲院风荷 → 茅家埠。六站一条线，直线 4.3 公里，不用坐车。',
  '② 09:20 出门，16:30 在茅家埠收尾，七小时十分。浙博 75 分钟和茅家埠 50 分钟最值；断桥那 50 分钟基本花在等人让位。',
  '③ 两个人 306 元，这几段都不要门票，钱几乎全在楼外楼那顿：龙井虾仁 168，三个菜刚好。浙博免费，但要提前一天在公众号约，现场不卖票。',
  '④ 曲院风荷到茅家埠这 1.7 公里是最长一段，一整条堤，没岔路也没补给，水先买好。八月还有花，九月只剩叶子。',
  '断桥想拍空镜得八点半前到。',
  '适合想把西线一次走完的人；不适合赶时间的——4.3 公里只是直线，真走起来更长。',
  '#杭州 #西湖 #Citywalk #周末去哪儿'
].join('\n');
const goodMoment = '从断桥一路走到茅家埠，六站四公里出头，一天刚好。浙博那七十多分钟最舒服，断桥反倒没什么好待的。中午在楼外楼吃，三个菜三百出头。想拍空镜得赶早。';

test('合格的就这样放过去', () => {
  assert.deepEqual(auditStory(story('西湖西线6站｜9点后的断桥别去', goodBody, goodMoment)), []);
});

test('数得出来的都数：标题、字数、emoji', () => {
  const long = auditStory(story('这个标题实在太长了根本放不下十八个字对吧', goodBody, goodMoment));
  assert.ok(long.some(line => line.includes('标题')), long.join('/'));
  const manyEmoji = auditStory(story('西湖西线6站', goodBody + '\n😮😮😮', goodMoment));
  assert.ok(manyEmoji.some(line => line.includes('emoji')), manyEmoji.join('/'));
  const short = auditStory(story('短线', '① 走了一圈。', goodMoment));
  assert.ok(short.some(line => line.includes('太短')), short.join('/'));
});

test('朋友圈带标签、带 emoji 都要挑出来', () => {
  const issues = auditStory(story('西湖西线6站', goodBody, goodMoment + ' #西湖 😮'));
  assert.ok(issues.some(line => line.includes('话题标签')), issues.join('/'));
  assert.ok(issues.some(line => line.includes('emoji')), issues.join('/'));
});

test('标签行不算正文长度', () => {
  const short = '① 走了一圈，只有这一句。\n#杭州 #西湖 #Citywalk';
  assert.ok(auditStory(story('短线', short, goodMoment)).some(line => line.includes('太短')));
});
