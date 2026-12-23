/* 采用的范围：整份 / 只取某一天 / 把某一天存成一张新行程。
   起因是用户拿到一份草稿后，常常只认可其中一天 —— 整份采用会把他满意的部分也一起换掉。
   三条路共用同一道闸：版本要对、出行中不许改、锁定的站点不许被挪走。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {MockLanguageModelV3} from 'ai/test';
import {createAgentService} from '../lib/agent/service.js';
import {createPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';

const provider = createProvider({key: ''});
const req = {origin: samplePlaces[0], city: '广州市', date: '2026-11-02', endDate: '2026-11-03', startTime: '09:00', endTime: '21:00', transport: 'walking', workspaceMode: true, selectionMethod: 'explicit', selectedPlaces: [samplePlaces[1], samplePlaces[2]], companions: [], returnHome: false};
const [P1, P2] = [samplePlaces[1], samplePlaces[2]];
const result = content => ({content, finishReason: {unified: 'stop', raw: undefined}, usage: {inputTokens: {total: 1}, outputTokens: {total: 1}}, warnings: []});
const call = input => result([{type: 'tool-call', toolCallId: crypto.randomUUID(), toolName: 'propose_itinerary', input: JSON.stringify(input)}]);
const say = text => result([{type: 'text', text}]);
const draft = days => ({summary: '示例草稿', days});

async function fixture(t, steps) { return queue(t, [...steps]); }
/* 多轮时不能按「第几次调用」写死脚本：一轮里模型可能被叫两次以上。
   这里用一个会取完的队列，取完就一直说「好。」。 */
function queue(t, steps) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-scope-')), db = new DatabaseSync(':memory:');
  db.exec('create table plans(id text primary key,created_at text,body text);create table deleted_plans(id text);create table relationships(id text,body text);create table plan_history(id text,version integer,body text,primary key(id,version))');
  const model = new MockLanguageModelV3({doGenerate: async () => steps.length ? steps.shift() : say('好。')});
  const getPlan = id => { const r = db.prepare('select body from plans where id=?').get(id); return r && JSON.parse(r.body); };
  return createPlan(req, provider).then(plan => {
    plan = {...plan, version: 1};
    db.prepare('insert into plans values(?,?,?)').run('plan', 'now', JSON.stringify(plan));
    const svc = createAgentService({db, dataDir: dir, getPlan, getRun: () => null, provider: () => provider, modelFactory: () => model, env: {AGENT_API_KEY: 'k', AGENT_BASE_URL: 'http://127.0.0.1:9/v1', AGENT_MODEL: 'm'}});
    t.after(() => { db.close(); fs.rmSync(dir, {recursive: true, force: true}); });
    return {svc, db, plan, getPlan};
  });
}
async function scripted(t) { return queue(t, []); }
const itemsOf = (plan, date) => plan.workspace.days.find(d => d.date === date).items.map(x => x.id);

test('采用范围：只取第二天，第一天不动，被换下的地点回待安排', async t => {
  const f = await fixture(t, [call(draft([{date: req.date, items: [{placeId: P1.id, duration: 60}]}, {date: req.endDate, items: [{placeId: P2.id, duration: 90}]}])), say('草稿')]);
  const s = f.svc.open('plan'), done = await f.svc.message(s.id, {text: '排一下', requestId: 'a1'});
  const r = await f.svc.apply(s.id, {proposalId: done.proposal.id, scope: 'day', date: req.endDate});
  assert.deepEqual(itemsOf(r.plan, req.endDate), [P2.id], '第二天要换成草稿里那天的安排');
  assert.deepEqual(itemsOf(r.plan, req.date), [], '第一天一个字都不该动');
  assert.equal(r.plan.version, 2);
  assert.equal(r.plan.request.isDraft, false, '采用后就是已确认的行程');
  assert.equal(r.session.proposal.appliedScope, 'day');
  assert.equal(r.session.proposal.appliedDate, req.endDate);
  assert.deepEqual(f.getPlan('plan').workspace.pool.map(x => x.id).sort(), [P1.id].sort(), '没被采用的地点回到待安排');
  assert.ok(f.db.prepare('select body from plan_history').get(), '旧版本要留底，能撤销');
});

test('采用范围：锁定的站点不能被「只取一天」挪走', async t => {
  const f = await queue(t, [
    call(draft([{date: req.date, items: [{placeId: P1.id, duration: 60}]}])), say('第一份'),
    call(draft([{date: req.date, items: [{placeId: P2.id, duration: 60}]}])), say('第二份')
  ]);
  const s = f.svc.open('plan');
  const first = await f.svc.message(s.id, {text: '第一天排 P1', requestId: 'b1'});
  await f.svc.apply(s.id, {proposalId: first.proposal.id, scope: 'day', date: req.date});
  /* 第二份草稿生成时还没锁；锁是在之后才勾上的 —— 这正是现实里的顺序：
     用户先让 AI 重排，翻完草稿才想起「这站我锁过」。 */
  const second = await f.svc.message(s.id, {text: '换成 P2', requestId: 'b2'});
  assert.ok(second.proposal && second.proposal.id !== first.proposal.id, '第二份草稿要重新生成');
  await f.svc.message(s.id, {text: '顺便锁一下第一站', requestId: 'b3', lockedIds: [P1.id]});
  await assert.rejects(() => f.svc.apply(s.id, {proposalId: second.proposal.id, scope: 'day', date: req.date}), /锁定的站点/);
});

test('采用范围：把某一天存成一张新行程，原计划不动，日期可以另选', async t => {
  const f = await fixture(t, [call(draft([{date: req.date, items: [{placeId: P1.id, duration: 60}]}])), say('草稿')]);
  const s = f.svc.open('plan'), done = await f.svc.message(s.id, {text: '排第一天', requestId: 'c1'});
  const around = {...f.plan};
  const r = await f.svc.apply(s.id, {proposalId: done.proposal.id, scope: 'standalone', date: req.date, targetDate: '2026-11-20'});
  assert.notEqual(r.plan.id, 'plan', '要是一张新行程，不能覆盖原来那张');
  assert.equal(r.plan.version, 1);
  assert.equal(r.plan.request.date, '2026-11-20', '存到哪一天由用户选');
  assert.deepEqual(r.plan.workspace.days.map(d => d.date), ['2026-11-20'], '这张行程只有一天');
  assert.deepEqual(itemsOf(r.plan, '2026-11-20'), [P1.id]);
  assert.equal(r.detached, true);
  assert.equal(r.session.proposal.applied, false, '单独存不影响这份草稿继续用于当前行程');
  assert.deepEqual(f.getPlan('plan').workspace.days.map(d => d.date), around.workspace.days.map(d => d.date), '原计划日期不变');
  assert.equal(f.getPlan('plan').workspace.pool.length, around.workspace.pool.length, '原计划待安排不变');
});

test('采用范围：整份采用仍然只做一次，重复调用返回同一份', async t => {
  const f = await fixture(t, [call(draft([{date: req.date, items: [{placeId: P1.id, duration: 60}]}])), say('草稿')]);
  const s = f.svc.open('plan'), done = await f.svc.message(s.id, {text: '排第一天', requestId: 'd1'});
  const a = await f.svc.apply(s.id, {proposalId: done.proposal.id, scope: 'plan'});
  const b = await f.svc.apply(s.id, {proposalId: done.proposal.id, scope: 'plan'});
  assert.equal(a.plan.version, 2);
  assert.equal(b.plan.version, 2);
  assert.equal(a.session.proposal.appliedScope, 'all');
});

test('采用范围：草稿把别的一天的站挪过来时，不静默删掉原来那天', async t => {
  const f = await queue(t, [
    call(draft([{date: req.date, items: [{placeId: P1.id, duration: 60}]}])), say('第一份'),
    call(draft([{date: req.date, items: []}, {date: req.endDate, items: [{placeId: P1.id, duration: 60}]}])), say('第二份')
  ]);
  const s = f.svc.open('plan');
  const first = await f.svc.message(s.id, {text: '第一天排 P1', requestId: 'e1'});
  await f.svc.apply(s.id, {proposalId: first.proposal.id, scope: 'day', date: req.date});
  const second = await f.svc.message(s.id, {text: '把它挪到第二天', requestId: 'e2'});
  /* 照抄会让同一站同时出现在两天里；把原那天悄悄少一站更糟 —— 用户看不出为什么。 */
  await assert.rejects(() => f.svc.apply(s.id, {proposalId: second.proposal.id, scope: 'day', date: req.endDate}), /现在还排在11月2日/);
  assert.deepEqual(itemsOf(f.getPlan('plan'), req.date), [P1.id], '被拒绝时原行程一个字都不动');
});
