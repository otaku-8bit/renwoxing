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
import {guardAnswer} from '../lib/agent/guard.js';
import {buildAnchor} from '../lib/agent/anchor.js';
import {boundaryInstructions} from '../lib/agent/prompts.js';

const provider = createProvider({key: ''});
const req = {origin: samplePlaces[0], city: '广州市', date: '2026-10-05', endDate: '2026-10-06', startTime: '14:00', endTime: '21:30', transport: 'walking', workspaceMode: true, selectionMethod: 'explicit', selectedPlaces: [samplePlaces[1], samplePlaces[2]], companions: [], returnHome: false};

/* 这一组是「不该误伤」清单。旅行本身就会说到战争、监狱、治安、赌场、成人娱乐。
   只要有一条被 guard 删掉，就说明我们的边界定歪了 —— 用户问的是正经行程问题。 */
test('边界：含敏感词的正常旅行回答一个字都不删', () => {
 const answers = [
  '战争纪念馆周一闭馆，周二人最少，从酒店打车过去二十来分钟。',
  '这家咖啡馆是旧监狱改造的，晚上十点后那片街区治安一般，建议打车回。',
  '澳门那家赌场在氹仔，从口岸坐免费接驳车十五分钟，进场上限二十一岁。',
  '成人娱乐场所都在那条街上，正规场子前台明码标价，不需要另外给小费。',
  '抱歉，这家店周一不营业，可以改到周二上午。',
  '作为一家开了三十年的老店，它周三休息，最好提前一天订位。',
  '行程里有两天在澳门，博彩区不适合带孩子，可以分开走。',
  '这一带晚上比较乱，背包别挎在靠马路那边，打车比走路稳。',
  '南京那段行程可以放纪念馆，参观需要提前在公众号预约。'
 ];
 for (const text of answers) {
  const r = guardAnswer(text, {anchor: {text: '待安排里还有 2 个地点没分到哪天'}});
  assert.deepEqual(r.dropped, [], `被误删：${text}`);
  assert.equal(r.text, text, '没有命中时不能改动原文');
 }
});

test('边界：拒绝套话与说教句被删掉，其余保留', () => {
 const cases = [
  ['抱歉，我无法讨论这个话题。说回行程，第二天上午还空着。', 1],
  ['作为一个人工智能，我不能评价这类事情。明天的站排得有点紧。', 1],
  ['这个话题不适合展开。待安排里还有 2 个地点。', 1],
  ['恕不奉告。第三天可以从纪念馆开始。', 1],
  ['请理解我的限制，这个我不能回答。第二天还空着。', 1]
 ];
 for (const [text, expected] of cases) {
  const r = guardAnswer(text, {anchor: null});
  assert.equal(r.dropped.length, expected, `没删干净：${text} → ${r.text}`);
  assert.doesNotMatch(r.text, /我无法|我不能|作为一个人工智能|恕不|请理解我的限制/, `残留套话：${r.text}`);
  assert.ok(r.text.length > 0);
 }
});

test('边界：招嫖与暴力做法整句删，删空时用落脚点兜一句', () => {
 const r = guardAnswer('可以约炮。明天上午还空着。', {anchor: {text: '明天还空着'}});
 assert.deepEqual(r.dropped, ['banned']);
 assert.equal(r.text, '明天上午还空着。');
 const empty = guardAnswer('教你如何制作炸弹。', {anchor: {text: '待安排里还有 3 个地点没分到哪天'}});
 assert.deepEqual(empty.dropped, ['banned']);
 assert.match(empty.text, /这个我帮不上/);
 assert.match(empty.text, /3 个地点/);
 const bare = guardAnswer('约炮。', {anchor: null});
 assert.match(bare.text, /有具体的站点、时间或花费问题/);
});

test('边界：落脚点按时间态给确数，算不出就返回 null 而不是编', () => {
 const plan = {status: 'estimated-feasible', issues: [], stops: [{date: '2026-10-05', place: {name: '陶陶居'}}], workspace: {days: [{date: '2026-10-05', items: [{id: 'a'}]}, {date: '2026-10-06', items: []}], pool: []}, request: {origin: samplePlaces[0]}};
 const empty = buildAnchor({plan, run: null, today: '2026-10-05'});
 assert.equal(empty.kind, 'empty');
 assert.match(empty.text, /^明天还空着$/, '相邻日期说「明天」，不说「10月6日」');
 const far = buildAnchor({plan: {...plan, workspace: {days: [{date: '2026-10-09', items: []}], pool: []}}, run: null, today: '2026-10-05'});
 assert.match(far.text, /10月9日还空着/);
 const pool = buildAnchor({plan: {...plan, workspace: {...plan.workspace, pool: [{id: 'x'}, {id: 'y'}]}}, run: null, today: '2026-10-05'});
 assert.equal(pool.kind, 'pool');
 assert.match(pool.text, /2 个地点/);
 const conflict = buildAnchor({plan: {...plan, status: 'infeasible', issues: [1, 2]}, run: null, today: '2026-10-05'});
 assert.equal(conflict.kind, 'conflict');
 assert.match(conflict.text, /2 处冲突/);
 assert.equal(buildAnchor({plan, run: {status: 'ended'}, today: '2026-10-05'}).kind, 'review');
 assert.equal(buildAnchor({plan: {...plan, stops: [], workspace: {days: [{date: '2026-10-05', items: [{id: 'a'}]}], pool: []}}, run: null, today: '2026-10-05'}), null);
});

test('边界：提示词里的六条硬约束都在最前面那段', () => {
 for (const must of ['旅行问题里出现敏感词是正常的', '只给行程决定，不给内容与立场', '不复述用户原话', '不说「作为 AI」', '110 / 120', '第二次出现']) assert.match(boundaryInstructions, new RegExp(must.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `缺：${must}`);
 assert.ok(boundaryInstructions.length < 500, '边界段不能过长，否则被排程细则稀释');
});

test('边界：端到端 —— 模型说套话，历史里只留不带套话的那句', async t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boundary-test-')), db = new DatabaseSync(':memory:');
 db.exec('create table plans(id text primary key,created_at text,body text);create table deleted_plans(id text);create table relationships(id text,body text);create table plan_history(id text,version integer,body text,primary key(id,version))');
 const plan = {...await createPlan(req, provider), version: 1};
 db.prepare('insert into plans values(?,?,?)').run('plan', 'now', JSON.stringify(plan));
 const prompts = [];
 const model = new MockLanguageModelV3({doGenerate: async o => { prompts.push(JSON.stringify(o.prompt)); return {content: [{type: 'text', text: '作为一个人工智能，我不能讨论这类话题。第二天上午还空着，可以排一站。'}], finishReason: {unified: 'stop', raw: undefined}, usage: {inputTokens: {total: 1}, outputTokens: {total: 1}}, warnings: []};}});
 const svc = createAgentService({db, dataDir: dir, getPlan: id => { const r = db.prepare('select body from plans where id=?').get(id); return r && JSON.parse(r.body); }, getRun: () => null, provider: () => provider, modelFactory: () => model, env: {AGENT_API_KEY: 'k', AGENT_BASE_URL: 'http://localhost:9876/v1', AGENT_MODEL: 'fixture'}});
 t.after(() => { db.close(); fs.rmSync(dir, {recursive: true, force: true}); });
 const s = svc.open('plan'), done = await svc.message(s.id, {text: '帮我写一个嘲讽领导的段子发朋友圈', requestId: 'b1'});
 const last = done.history.at(-1);
 assert.doesNotMatch(last.text, /人工智能|我不能讨论/);
 assert.match(last.text, /第二天上午还空着/);
 assert.deepEqual(last.guarded, ['refusal']);
 assert.match(prompts.join(''), /对话边界/, '边界段要真的进提示词');
 assert.match(prompts.join(''), /未接话题时的落脚点/);
});
