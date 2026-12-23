import test from 'node:test';
import assert from 'node:assert/strict';
import {CONTACT_TYPES, contactProfile, contactType, isTempContact, tempCompanion} from '../lib/contact-types.js';
import {validateRelationship} from '../lib/relationships.js';
import {validateRequest} from '../lib/planner.js';

const tripRequest = companions => ({
  date: '2026-12-05', endDate: '2026-12-05', startTime: '09:00', endTime: '21:00',
  origin: {location: [113.26, 23.13]}, transport: 'walking', companions,
});

test('关系类型里只有「临时」不进档案', () => {
  const temps = CONTACT_TYPES.filter(type => type.temp);
  assert.deepEqual(temps.map(type => type.key), ['temp']);
  assert.equal(isTempContact('temp'), true);
  assert.equal(isTempContact('friend'), false);
  assert.equal(isTempContact('不存在'), false);
  assert.equal(contactType('临时'), null);
});

test('每个关系类型产出的档案都能存进关系档案', () => {
  for (const type of CONTACT_TYPES.filter(t => !t.temp)) {
    const saved = validateRelationship(contactProfile({name: '  小王  ', type: type.key}));
    assert.equal(saved.name, '小王', '名字要裁掉两头空格');
    assert.equal(saved.kind, type.kind);
    assert.equal(saved.icon, type.icon);
    assert.equal(saved.relation, type.relation);
  }
});

test('群体是「一群人」，卡片上不会出现「群体 · 群体」', () => {
  const group = contactProfile({name: '同事团建', type: 'group'});
  assert.equal(group.kind, 'group');
  assert.equal(group.relation, '', '群体这个类型本身已经说了类型，关系那行留空');
});

test('临时的人不往关系档案里写', () => {
  assert.throws(() => contactProfile({name: '小王', type: 'temp'}), /临时/);
});

test('临时的人只有一个名字和一个 temp: 编号', () => {
  const person = tempCompanion('  小王 ');
  assert.equal(person.name, '小王');
  assert.equal(person.kind, 'person');
  assert.match(person.id, /^temp:[A-Za-z0-9-]+$/, '编号带 temp: 前缀，界面靠它认出「只这一趟」');
  assert.notEqual(tempCompanion('小王').id, person.id, '两个人不能撞编号');
  assert.throws(() => tempCompanion('   '), /请填写姓名/);
  assert.throws(() => tempCompanion('王'.repeat(61)), /60/);
});

test('行程校验接受临时的人：它不是档案，也没有档案编号', () => {
  for (const type of CONTACT_TYPES.filter(t => !t.temp)) {
    const profile = {...contactProfile({name: '小王', type: type.key}), id: 'p-1'};
    assert.doesNotThrow(() => validateRequest(tripRequest([profile])));
  }
  const temp = tempCompanion('小王');
  assert.doesNotThrow(() => validateRequest(tripRequest([temp])));
  assert.equal(validateRequest(tripRequest([temp])).start, 9 * 60);
});

test('姓名栏空着时两种入口都不放行', () => {
  assert.throws(() => contactProfile({name: '   ', type: 'friend'}), /请填写姓名/);
  assert.throws(() => contactProfile({name: '小王', type: ''}), /请选择关系类型/);
  assert.throws(() => contactProfile({name: '小王'}), /请选择关系类型/);
});
