/* 这个人的口味：词表、清洗、映射、给模型的那一段。

   最容易回退的三件事，都在这里锁住：
   ① 标签映射到线上灵感的类型词时，必须真的存在于那张词表里 —— 否则请求带一个
      不存在的词，服务端悄悄忽略，人以为「按我口味挑的」其实什么也没发生；
   ② 映射不到的标签（咖啡、小酒馆、菜市场）不许硬凑成「本地菜」—— 那是骗人；
   ③ 给模型的规则里必须写着「当次要求压过偏好，相反时先说一句」——
      没有这句，模型就会拿「你平时偏清淡」去劝他。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {classicThemes, pickRandomClassic, CLASSIC_PAGES} from '../lib/provider.js';
import {
  INTEREST_GROUPS, normalizeInterests, countInterests, hasInterests,
  interestLabels, preferThemes, preferencesBrief, emptyInterests
} from '../lib/interests.js';

const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const inspiration = fs.readFileSync(new URL('../public/inspiration.js', import.meta.url), 'utf8');

test('两排标签：吃什么、逛什么，各自够用，id 和名字都不重', () => {
  assert.deepEqual(INTEREST_GROUPS.map(group => group.key), ['eat', 'play']);
  assert.deepEqual(INTEREST_GROUPS.map(group => group.label), ['吃什么', '逛什么']);
  const ids = INTEREST_GROUPS.flatMap(group => group.items.map(item => item.id));
  const labels = INTEREST_GROUPS.flatMap(group => group.items.map(item => item.label));
  assert.equal(new Set(ids).size, ids.length, 'id 重了就等于两个标签共用一个开关');
  assert.equal(new Set(labels).size, labels.length, '两个标签同一个字，人分不清选的是哪个');
  for (const group of INTEREST_GROUPS) assert.ok(group.items.length >= 8, group.label + ' 至少八个，少了不算「挑」');
  /* 标签是「食物本身」和「地点形态」，不是「一天里的第几顿」。
     出现「早餐」「夜宵」这类词，就说明这把尺子又歪回行程结构了。 */
  for (const label of labels) assert.doesNotMatch(label, /早餐|早市|夜宵|夜市|午餐|晚餐/, '吃这排按菜系切，不按时段切');
  for (const label of labels) assert.ok(label.length <= 4, label + ' 超过四个字，得靠解释才看得懂，就是不成立');
});

test('每个标签映射的类型词，都得在线上灵感真有的那些里', () => {
  for (const group of INTEREST_GROUPS) {
    for (const item of group.items) {
      assert.ok(Array.isArray(item.themes), item.id + ' 要写 themes，空数组也要写');
      for (const theme of item.themes) {
        assert.ok(classicThemes.includes(theme), item.id + ' 映射到了不存在的类型词：' + theme);
      }
    }
  }
});

test('映射不到类型词的标签不硬凑 —— 咖啡、酒馆、川湘菜就只影响 AI', () => {
  assert.deepEqual(preferThemes({eat: ['coffee', 'bar', 'sichuan'], play: []}), []);
  assert.deepEqual(preferThemes({eat: ['local'], play: []}), ['本地菜']);
  assert.deepEqual(preferThemes({eat: [], play: ['oldtown', 'exhibit']}), ['博物馆', '美术馆', '古镇']);
});

/* 11-19 的返工：第一版「逛」这排八个词里只有四个有 themes，另外四个写着 []，
   勾了它们对线上灵感一点影响都没有 —— 而界面上看不出这件事。这条锁住它：
   逛这一排必须每个词都能改灵感页，落不到就说明白名单或召回词还没补。 */
test('「逛」这排八个词，每个都得能改线上灵感', () => {
  const play = INTEREST_GROUPS.find(group => group.key === 'play');
  for (const item of play.items) {
    assert.ok(item.themes.length > 0, item.label + ' 没有 themes，勾了它灵感页不会有任何变化');
  }
  assert.deepEqual(preferThemes({eat: [], play: ['water']}), ['湿地公园']);
  assert.deepEqual(preferThemes({eat: [], play: ['show']}), ['剧场']);
  assert.deepEqual(preferThemes({eat: [], play: ['shop']}), ['特色商业街']);
});

test('清洗：不认识的 id 丢掉，重复的合并，顺序按词表而不是点击先后', () => {
  assert.deepEqual(normalizeInterests({eat: ['noodle', 'local', 'noodle', '不存在']}), {eat: ['local', 'noodle'], play: []});
  assert.deepEqual(normalizeInterests({eat: 'local'}), emptyInterests(), '不是数组就当没填，别把字符串拆成字');
  assert.deepEqual(normalizeInterests(null), emptyInterests());
  assert.deepEqual(normalizeInterests({play: ['hike']}), {eat: [], play: ['hike']});
});

test('计数与展示：没选就是 0，两排分别写清', () => {
  assert.equal(countInterests({}), 0);
  assert.equal(hasInterests({eat: [], play: []}), false);
  assert.equal(countInterests({eat: ['local', 'coffee'], play: ['oldtown']}), 3);
  assert.deepEqual(interestLabels({eat: ['local'], play: ['oldtown']}), [
    {key: 'eat', label: '吃什么', items: ['本地菜']},
    {key: 'play', label: '逛什么', items: ['老街古镇']}
  ]);
});

test('给模型的那段：一个人走时是风向，有同行人时只是他自己那一份', () => {
  const solo = preferencesBrief({eat: ['local'], play: ['oldtown']});
  assert.match(solo, /他的口味 —— 吃什么：本地菜；逛什么：老街古镇/, '要把勾了的原样说给模型听');
  assert.match(solo, /这趟只有他一个人/);
  assert.match(solo, /当次要求永远压过这份偏好/, '这条少了，模型就会拿「你平时偏清淡」去劝他');
  assert.match(solo, /与偏好相反[\s\S]*第一句先把这件事说出来/, '相反时要先说，不能偷偷照办');
  assert.match(solo, /用偏好去劝他/, '劝阻是明写禁止的');

  const together = preferencesBrief({eat: ['local']}, {solo: false});
  assert.match(together, /这趟有同行人/);
  assert.match(together, /冲突时问他一句/);
  assert.doesNotMatch(together, /这趟只有他一个人/);

  assert.equal(preferencesBrief({eat: [], play: []}), '', '没选就别往提示词里塞一段空话');
});

test('偏好只收小「先挑哪一类」，不改变「哪些类能出」', () => {
  /* 先把所有词写满，只留两个缺口，这样断言不依赖词表顺序。 */
  const full = Object.fromEntries(classicThemes.map(word => [word, CLASSIC_PAGES]));
  /* 古镇一页没给过、博物馆给过一页。不带偏好时只能给古镇；
     带了偏好就先给博物馆，哪怕它翻得更多 —— 这就是「优先」。 */
  const pages = {...full, '博物馆': 1, '古镇': 0};
  assert.equal(pickRandomClassic(pages, {prefer: ['博物馆'], rng: () => 0}).theme, '博物馆');
  assert.equal(pickRandomClassic(pages, {rng: () => 0}).theme, '古镇');

  /* 偏好那两类都翻满了，剩下的照旧出 —— 是「优先」，不是「只看」。 */
  const done = {...full, '古镇': 0};
  const fallback = pickRandomClassic(done, {prefer: ['博物馆', '美术馆'], rng: () => 0});
  assert.equal(fallback.theme, '古镇', '偏好翻满了还锁着，人就会连着几次看到「没有更多」');
});

test('灵感页带上偏好，但自己选了大类就不带', () => {
  assert.match(inspiration, /if \(!catKey\) \{[\s\S]*?query\.set\('prefer'/, '偏好只在没选大类时生效');
  assert.match(inspiration, /preferThemesFrom\(await loadInterests\(\)\)/);
});

test('服务端按字段合并，存头像不抹掉口味', () => {
  assert.match(server, /const readProfile=\(\)=>\{[\s\S]*?interests:normalizeInterests\(saved\.interests\)/, '读的时候要补上默认，前端才不用到处判空');
  assert.match(server, /const body=readProfile\(\);/, '先读旧的再改，不要凭空造一份新 body');
  assert.match(server, /if\(Object\.hasOwn\(input,'avatar'\)\)/);
  assert.match(server, /if\(Object\.hasOwn\(input,'interests'\)\)/);
  assert.match(server, /body\.interests=normalizeInterests\(input\.interests\)/);
  assert.doesNotMatch(server, /const body=\{avatar\};/, '整份覆盖就是那个把口味抹掉的写法');
});

test('AI 那一侧：提示词里带上口味，而且先算清这趟是不是一个人', () => {
  const service = fs.readFileSync(new URL('../lib/agent/service.js', import.meta.url), 'utf8');
  /* 「一个人」不能只看主动名单：某一天和某人一起走的，也不算一个人。 */
  assert.match(service, /const alone=!\(plan\.request\?\.companions\|\|\[\]\)\.length&&!workspaceFromPlan\(plan\)\.days\.some\(day=>\(day\.companions\|\|\[\]\)\.length\)/);
  assert.match(service, /preferencesBrief\(interestsNow\(\),\{solo:alone\}\)/);
  assert.match(service, /function interestsNow\(\)[\s\S]*?catch\{return null;\}/, '读不到口味就当没填，不能拖垮整轮');
});
