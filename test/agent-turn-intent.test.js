import test from 'node:test';
import assert from 'node:assert/strict';
import {isPreviewOnly, knownDepartureReply} from '../lib/agent/turn-intent.js';

const days = [
  {date:'2026-12-31', startTime:'09:00'},
  {date:'2027-01-02', startTime:'13:15'}
];
const flexible = {
  request:{dateMode:'flexible', date:days[0].date, endDate:days[1].date, selectedDates:days.map(d => d.date), startTime:'07:00'},
  workspace:{days}
};
const clock = {today:'2026-12-31'};

test('按实际选中的第二天取每日出发时间；明天碰到跳过的日期交回对话', () => {
  assert.match(knownDepartureReply('第二天几点出发？', flexible, clock), /1 月 2 日 13:15/);
  assert.match(knownDepartureReply('请问，后天我们几点出发？', flexible, clock), /1 月 2 日 13:15/);
  assert.match(knownDepartureReply('2026-12-31 预计几点出发', flexible, clock), /12 月 31 日 09:00/);
  assert.equal(knownDepartureReply('明天几点出发？', flexible, clock), null);
  assert.equal(knownDepartureReply('第三天几点出发？', flexible, clock), null);
  assert.equal(knownDepartureReply('几点出发？', flexible, clock), null);
});

test('单日旧数据可读，读不到时不猜测；建议/交通/实际/复合问法不被吞掉', () => {
  const legacy = {request:{date:days[0].date, startTime:'06:35'}};
  assert.match(knownDepartureReply('几点出发？', legacy), /06:35/);
  assert.equal(knownDepartureReply('几点出发？', {request:{date:days[0].date}}), null);
  for (const text of ['我们应该几点出发？','几点出发才能赶上预约？','公交几点出发？','我们实际几点出发？','几点出发？顺便看看天气']) {
    assert.equal(knownDepartureReply(text, legacy), null, text);
  }
});

test('明确的假设、对比、暂不修改都走只读', () => {
  for (const text of ['如果晚半小时呢？','要是把出发改到十点，会错过什么？','如果把第二天推迟半小时，先不要改','先不要改，如果九点出门会不会迟到','比较一下原方案和晚半小时的方案','比较A和B','只想看看，不要改行程','先别改，我想看晚半小时的影响']) {
    assert.equal(isPreviewOnly(text), true, text);
  }
});

test('明确要求改动以及混合动作回到正常的提议流程', () => {
  for (const text of ['帮我把第二天改到十点','这天怎么安排','比较喜欢咖啡，帮我找家店','比较一下这两个方案，然后把第二天改成十点','只想看看上午，顺便给下午备一个咖啡馆','要是下雨就帮我改成室内活动，可以吗？','不要改第一天，把第二天改成十点']) {
    assert.equal(isPreviewOnly(text), false, text);
  }
});

test('浏览日只解释这天，明确日期与实时时间仍按用户原话',()=>{
 const context={...clock,activeDate:days[1].date};
 assert.match(knownDepartureReply('这天几点出发？',flexible,context),/13:15/);
 assert.match(knownDepartureReply('第一天几点出发？',flexible,context),/09:00/);
 assert.match(knownDepartureReply('今天几点出发？',flexible,context),/09:00/);
 assert.equal(knownDepartureReply('这天几点出发？',flexible,clock),null);
 assert.equal(knownDepartureReply('这天几点出发？',flexible,{activeDate:'2027-01-01'}),null);
});
