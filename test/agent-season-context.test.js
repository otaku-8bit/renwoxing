import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonLine} from '../lib/agent/season.js';

const now = new Date('2026-11-29T18:30:00Z'); // 上海 11 月 30 日
const prompt = fields => seasonLine(now, {city: '杭州市', weatherAvailable: true, ...fields});

test('按真实选中日跨月判断，天气窗口含今天及未来六天', () => {
  const line = prompt({dates:['2026-12-07','2026-11-30','2026-12-06','2026-12-06']});
  assert.ok(line.includes('出行日 2026-11-30、2026-12-06、2026-12-07。'));
  assert.ok(line.includes('11月（秋）、12月（冬）'));
  assert.ok(line.includes('只查 2026-11-30、2026-12-06 的逐日预报'));
  assert.ok(!line.includes('2026-12-01'));
});

test('改问明天按北京时间取日期，不继承旧行程月份', () => {
  const line = prompt({dates:['2027-04-01'], text:'明晚呢'});
  assert.ok(line.includes('出行日 2026-12-01'));
  assert.ok(!line.includes('2027-04-01'));
  assert.ok(prompt({text:'下周二要去'}).includes('出行日 2026-12-08。'));
});

test('目的地或日期未知时不推当地四季，未查证不许承诺花况、日落或供应', () => {
  const overseas = prompt({city:'悉尼',dates:['2027-04-18']});
  assert.ok(!overseas.includes('（春）'));assert.ok(overseas.includes('当地季节'));
  assert.ok(prompt({dates:[]}).includes('未定出行日期'));
  for (const text of ['明年三月去','今天订明晚','春节想去','2026-02-30']) {
    const line = prompt({text,dates:['2026-11-30']});
    assert.ok(!line.includes('出行日 2026-11-30'),text);
    assert.ok(line.includes('日期未落实'),text);
  }
  assert.ok(overseas.includes('时令菜单'));assert.ok(overseas.includes('日出日落时刻'));
});

test('预报覆盖、只做灵感和行后复盘的能力分别表述', () => {
  assert.ok(prompt({dates:['2026-12-07']}).includes('之外'));
  assert.ok(!prompt({text:'今天去',weatherAvailable:false}).includes('只查'));
  assert.ok(prompt({ended:true,text:'昨晚天气怎么样'}).includes('历史事实'));
  assert.ok(!prompt({ended:true}).includes('逐日预报'));
});
