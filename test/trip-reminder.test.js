import test from 'node:test';
import assert from 'node:assert/strict';
import {tripReminderAt} from '../public/clock.js';

/* 出发前两小时的提醒时刻。日子和「当天出发」都来自行程本身，
   口径跟全站一致锚死北京时间 —— 换机器时区不该换一个提醒点。 */
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const tomorrow=()=>dayFormat.format(new Date(Date.now()+86400000));
const at=(date,time)=>Date.parse(String(date)+'T'+(time||'09:00')+':00+08:00');

test('第一天 09:00 出发，提醒排在当天 07:00', () => {
  const date=tomorrow();
  const when=tripReminderAt(date,'09:00');
  assert.ok(when instanceof Date, '未来的行程要有提醒');
  assert.equal(when.getTime(),at(date,'09:00')-2*3600000);
});

test('没写出发时间就按 09:00', () => {
  const date=tomorrow();
  assert.equal(tripReminderAt(date)?.getTime(),at(date,'09:00')-2*3600000);
  assert.equal(tripReminderAt(date,'')?.getTime(),at(date,'09:00')-2*3600000);
});

test('出发时间照行程走，不是固定提前一天', () => {
  const date=tomorrow();
  assert.equal(tripReminderAt(date,'18:30')?.getTime(),at(date,'18:30')-2*3600000);
});

test('已经过了那个点就不排 —— 出发后不该再补一声', () => {
  assert.equal(tripReminderAt('2020-01-01','09:00'),null);
});

test('日子不成样子就当作没有提醒，别算出个 1970', () => {
  assert.equal(tripReminderAt('','09:00'),null);
  assert.equal(tripReminderAt('明天','09:00'),null);
  assert.equal(tripReminderAt(null,'09:00'),null);
});

test('提前量只有一个出口，改得动', () => {
  const date=tomorrow();
  assert.equal(tripReminderAt(date,'09:00',{hours:1})?.getTime(),at(date,'09:00')-3600000);
});
