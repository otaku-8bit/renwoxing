import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanAnalysisPoints, pointsText} from '../lib/analysis-points.js';

/* 面板上那几条不是一段话，是「标签 + 一句话」。
   模型会多写、会在标签里加冒号、会说「以上四条」、会交代「清单没给」——
   这些都得在服务端挡掉，不能指望提示词。 */

test('一条一句：标签和句子分开留着，标签不加标点', () => {
  const points = cleanAnalysisPoints([
    {label: '天气', text: '阴，露天的照常放这天。'},
    {label: '吃饭：', text: '中间没留吃饭，得空出一顿的时间。'},
    {label: ' 放得下 ', text: '一天排得开，不用拆两天。'}
  ]);
  assert.deepEqual(points.map(point => point.label), ['天气', '吃饭', '放得下']);
  assert.equal(points[1].text, '中间没留吃饭，得空出一顿的时间。');
});

test('标签削到四个字：多了就不是标签，是半句话', () => {
  const [point] = cleanAnalysisPoints([{label: '关于吃饭这件事', text: '留一顿的时间。'}]);
  assert.equal(point.label, '关于吃饭');
});

test('同一个标签只留第一条：它会拿「吃饭」写两条', () => {
  const points = cleanAnalysisPoints([
    {label: '吃饭', text: '中间没留吃饭。'},
    {label: '吃饭', text: '别在景区里找吃的。'}
  ]);
  assert.equal(points.length, 1);
  assert.equal(points[0].text, '中间没留吃饭。');
});

test('交代清单的整条丢掉：那是它对我们说的话', () => {
  const points = cleanAnalysisPoints([
    {label: '天气', text: '清单里没给天气，就不提了。'},
    {label: '吃饭', text: '中间没留吃饭，得空出一顿的时间。'}
  ]);
  assert.deepEqual(points.map(point => point.label), ['吃饭']);
});

test('四条封顶，多的不要：天气、放得下、吃饭、走法', () => {
  const points = cleanAnalysisPoints(
    ['天气', '放得下', '吃饭', '走法', '别的', '再一条'].map(label => ({label, text: `${label}这一条。`}))
  );
  assert.equal(points.length, 4);
  assert.equal(points[3].label, '走法');
});

test('太长的一条在逗号处收口，不硬切半个词', () => {
  const long = '运河·塘栖古镇 → 拱宸桥 18 公里、香积寺 → 鼓楼 7.2 公里、灵隐寺 → 良渚 12 公里、还有一段没说完';
  const [point] = cleanAnalysisPoints([{label: '打车', text: long}]);
  assert.ok(point.text.length <= 61, point.text);
  assert.ok(!point.text.endsWith('、'), '不该停在顿号后面');
});

test('模型忘了起名：句子留着，标签空着', () => {
  const [point] = cleanAnalysisPoints([{text: '一天排得开。'}]);
  assert.equal(point.label, '');
  assert.equal(point.text, '一天排得开。');
});

test('不是数组、空串、只有空白的，都给空结果', () => {
  assert.deepEqual(cleanAnalysisPoints(null), []);
  assert.deepEqual(cleanAnalysisPoints([]), []);
  assert.deepEqual(cleanAnalysisPoints([{label: '天气', text: '   '}]), []);
});

test('拼回文本：缓存和日志要的一行一条', () => {
  assert.equal(pointsText([{label: '天气', text: '阴。'}, {label: '', text: '一天排得开。'}]), '天气：阴。\n一天排得开。');
  assert.equal(pointsText([]), '');
  assert.equal(pointsText(null), '');
});
