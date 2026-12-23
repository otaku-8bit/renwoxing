import test from 'node:test';
import assert from 'node:assert/strict';
import {pickScenes, sceneText, pickMode, modeText, MODES, COMPANIONS} from '../lib/agent/scenes.js';

test('指定了地点就按地点串', () => {
  const keys = pickScenes({ text: '就按我留的这几处排一天', places: [{ name: '花港观鱼' }] });
  assert.ok(keys.includes('pinned'));
  assert.match(sceneText(keys), /不要来回折返/);
});

test('提到了钱就按钱倒推', () => {
  assert.ok(pickScenes({ text: '预算 300，怎么安排' }).includes('budget'));
  assert.ok(pickScenes({ text: '150 以内' }).includes('budget'));
  assert.ok(pickScenes({ text: '人均别太高' }).includes('budget'));
});

test('提到时间就按时间倒推', () => {
  assert.ok(pickScenes({ text: '明天下午有空' }).includes('time'));
  assert.ok(pickScenes({ text: '只有三个小时' }).includes('time'));
});

/* 同行身份是这一套里最容易帮倒忙的：没提就别替人假设，
   提了就得真的换一批地方，不能还是原来那批。 */
test('两个人的说法都认得', () => {
  for (const text of ['和女朋友出去', '约会', '跟老公两个人', '二人世界']) {
    assert.ok(pickScenes({ text }).includes('couple'), `没认出：${text}`);
  }
});

test('带娃和带长辈是两套，不是一套', () => {
  assert.ok(pickScenes({ text: '带孩子去' }).includes('kids'));
  assert.ok(pickScenes({ text: '带我爸妈' }).includes('elders'));
  /* 都提到时以更具体的那个为准：带娃带老人，先按娃的节奏算。 */
  const both = pickScenes({ text: '带孩子和爸妈一起' });
  assert.ok(both.includes('kids'));
  assert.ok(both.includes('elders'));
});

test('朋友、家人、一个人各自成套', () => {
  assert.ok(pickScenes({ text: '闺蜜一起' }).includes('friends'));
  assert.ok(pickScenes({ text: '全家人' }).includes('family'));
  assert.ok(pickScenes({ text: '一个人逛逛' }).includes('solo'));
});

test('什么都没提就一条都不加', () => {
  const keys = pickScenes({ text: '这附近有什么' });
  assert.deepEqual(keys, []);
  assert.equal(sceneText(keys), '');
});

test('说过的话要真的进约束里', () => {
  const text = sceneText(['pinned', 'couple', 'budget']);
  assert.match(text, /必须去/);
  assert.match(text, /菜系按本人意愿选/);
  assert.match(text, /要不要排队/);
  assert.match(text, /三项拆开算/);
});

/* 身份只说「怎么排」，不说「要几套」。
   出几套由 pickMode 定 —— 以前这一段把三套的名字钉在提示词里，
   于是不管问什么都回三套，用户说「结果都区别不大」就是从这里来的。 */
test('身份只说怎么排，不再规定出几套', () => {
  const text = sceneText(['couple']);
  assert.match(text, /预算、兴趣和菜系沿用本人选择/);
  assert.ok(!/三套|两到三套/.test(text), '身份那一段又管起套数了');
});

test('每个身份都给了能落地的一条', () => {
  for (const item of COMPANIONS) {
    assert.ok(item.text.length >= 2, `${item.label} 的约束太少`);
    assert.ok(item.words instanceof RegExp);
  }
});

/* 这一组最容易骗人的地方：把高德没有的字段写成筛选条件，
   模型就会「假装筛过」。凡是拿不到的，必须显式标成「筛不出来」。 */
test('高德没有的字段，只能写成「筛不出来」', () => {
  const text = sceneText(['couple']);
  assert.match(text, /筛不出来/);
  assert.match(text, /包间/);
  assert.match(text, /景观位/);
  assert.match(text, /不许当筛选条件/);
});

test('身份不替用户定菜系、价位或评分门槛', () => {
 for(const key of COMPANIONS.map(item=>item.key)){
  const text=sceneText([key]);
  assert.doesNotMatch(text,/评分 ≥|至少一套拿吃饭|预算的 40%|人均 [0-9]/);
  assert.match(text,/截止时间和无障碍/);
 }
 assert.match(sceneText(['kids','elders']),/硬限制取交集/);
 assert.ok(!pickScenes({text:'想找一家附近的粤菜馆'}).includes('family'));
 assert.ok(pickScenes({text:'我们一家三口出游'}).includes('family'));
});

test('下拉选了身份，就算话里没提也生效', () => {
  const keys = pickScenes({ text: '下午有空，预算 200', who: 'couple' });
  assert.ok(keys.includes('couple'));
  assert.match(sceneText(keys), /【同行：约会】/);
});

test('下拉与话里说的取并集，不互相顶掉', () => {
  /* 选了「带娃」又说「和我妈一起」：多半是真的一家三代，两套都要在。 */
  const keys = pickScenes({ text: '周末和我妈一起，带孩子', who: 'kids' });
  assert.ok(keys.includes('kids'));
  assert.ok(keys.includes('elders'));
});

test('「一个人」和别人同时出现时让位', () => {
  /* 下拉停在默认「一个人」，但这句说的是「和女朋友」——
     一个人和两个人是矛盾的，按刚说的那句算。 */
  const keys = pickScenes({ text: '和女朋友出去', who: 'solo' });
  assert.ok(keys.includes('couple'));
  assert.ok(!keys.includes('solo'));
});

test('没选也没提，就不替人假设', () => {
  const keys = pickScenes({ text: '下午有空，预算 200', who: '' });
  for (const item of COMPANIONS) assert.ok(!keys.includes(item.key), `凭空多了 ${item.label}`);
});

/* 下拉里那几项要互斥 —— 这是这一版改掉的毛病：
   以前「两个人」「朋友」「家人」「带娃」「带长辈」混着摆，既是人数又是关系
   又是「谁需要照顾」，两个朋友出门会去选「两个人」，然后拿到约会那套约束。
   现在每一项都是「这次是什么局」。 */
test('几类同行互斥，不留同一件事的两个入口', () => {
  const labels = COMPANIONS.map(item => item.label);
  assert.equal(new Set(labels).size, labels.length);
  /* 「两个人」是人数，不是局；「家人」被「带娃」「带长辈」盖住 */
  assert.ok(!labels.includes('两个人'));
  assert.ok(!labels.includes('家人'));
  /* 但话里说「全家人」还要认 —— 去掉的只是下拉里那个入口 */
  assert.ok(pickScenes({ text: '全家人一起' }).includes('family'));
});

/* ---------- 这一次出几套 ---------- */

/* 这一版最大的改动：以前不管用户说什么都回三套，信息不够时就靠猜 ——
   猜错的那一套要读六百字才发现不对。现在说了偏好就出那一套，没说就先问。 */
test('说了想要哪种过法，就只出那一种', () => {
  assert.equal(pickMode({ text: '想安静一点，找个地方坐一下午' }), 'quiet');
  assert.equal(pickMode({ text: '就想到处逛逛，多打卡' }), 'wander');
  assert.equal(pickMode({ text: '想有点仪式感，纪念日' }), 'ritual');
});

test('什么都没说就先问，不猜', () => {
  assert.equal(pickMode({ text: '明天下午有空，预算 200' }), null);
  assert.equal(pickMode({ text: '这附近有什么' }), null);
  assert.equal(pickMode({}), null);
});

/* 「都给我看看」才给两三套；「都行」是另一件事 —— 他把选择权推给我了，
   那是让我挑一套并说清凭什么挑，不是把三套一起摆出来。 */
test('要对比和「你定」是两条路', () => {
  assert.equal(pickMode({ text: '都给我看看' }), 'all');
  assert.equal(pickMode({ text: '多给几套对比一下' }), 'all');
  assert.equal(pickMode({ text: '都行，你定吧' }), 'any');
});

/* 上一轮问过「①②③」，他回一个「2」—— 光看这个数字什么也代表不了，
   得回上一句去数。没问过就给不了，别硬猜成第一种。 */
test('回一个数字时，靠上一句问的那三行去数', () => {
  const history = [
    { role: 'user', content: '明天下午有空' },
    { role: 'assistant', content: '今天想怎么过？\n① 出去逛 —— 多走多看\n② 安静待着 —— 少赶路\n③ 有点仪式感 —— 一顿正经饭' },
  ];
  assert.equal(pickMode({ text: '2', history }), 'quiet');
  assert.equal(pickMode({ text: '②', history }), 'quiet');
  assert.equal(pickMode({ text: '第三个', history }), 'ritual');
  assert.equal(pickMode({ text: '2' }), null, '没问过就不该把 2 猜成某一种');
});

/* 「不要出去逛」「不太想走」里的那几个字是他不要的。
   否定的那一句要是也算数，人会拿到自己刚否掉的那一套。 */
test('否定的那一句不算数', () => {
  assert.equal(pickMode({ text: '不想出去逛，想安静待着' }), 'quiet');
  /* 「特别」里也有个「别」，不能当成否定 —— 不然这句话会认不出来。 */
  assert.equal(pickMode({ text: '我特别想去逛逛' }), 'wander');
});

/* 三套的差异得能被验证：处数、每处停多久、钱花在哪一档。
   只换形容词的三套，用户一眼就看出来是同一批地方换了顺序。 */
test('三套的筛法、走法、写法各不相同', () => {
  const texts = MODES.map(mode => modeText(mode.key));
  assert.equal(new Set(texts).size, MODES.length);
  assert.match(texts[0], /3–4 处/);
  assert.match(texts[1], /1–2 处/);
  assert.match(texts[2], /2–3 处/);
});
