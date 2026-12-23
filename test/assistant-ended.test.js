import {tripDates} from '../lib/trip.js';
import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

/* 已结束的行程进编排台之后，「AI 助手」按钮曾经是灰的：它跟着排程一起被锁定，
   点下去没反应也不报错。助手只是开一段对话，不该跟排程一起锁死；
   真要动计划，由服务端在「出行中」拦、在「结束后」拒绝采用草稿。 */
const wb = fs.readFileSync(new URL('../public/workbench.js', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const ai = fs.readFileSync(new URL('../public/assistant.js', import.meta.url), 'utf8');
const svc = fs.readFileSync(new URL('../lib/agent/service.js', import.meta.url), 'utf8');

test('编排台：行程锁定时不连「AI 助手」一起禁用', () => {
  const locked = wb.match(/if\(getRun\(\)\)host\.querySelectorAll\('([^']+)'\)/);
  assert.ok(locked, '找不到「出行中锁定」那一行');
  assert.ok(!locked[1].includes('[data-ai-assistant]'), 'AI 助手不该在锁定名单里');
  assert.ok(locked[1].includes('[data-settings]'), '出行设置照旧锁定');
  assert.ok(/querySelectorAll\('\[data-ai-assistant\]'\)\.forEach\(el=>el\.disabled=false\)/.test(wb), '渲染时要明确把它放开');
});

test('编排台：把「这趟已结束」告诉助手', () => {
  assert.ok(app.includes("readOnly:state.run?.status==='ended'"), '打开助手时要带上只读标记');
});

test('助手：只读时说明清楚、不给采用按钮', () => {
  assert.ok(ai.includes('readOnly:ro=false'), 'open 要接受只读标记');
  assert.ok(ai.includes('ai-readonly'), '顶部要有一句「助手只读」');
  assert.ok(ai.includes('data-ai-apply'), '正常行程仍要有「采用到当前行程」');
  assert.ok(ai.includes("p.applied?'':readOnly?") || ai.includes('readOnly?'), '只读时不能露出采用按钮');
});

test('服务端：只拦出行中，结束后可对话、不能采用', () => {
  assert.ok(svc.includes('run&&!endedRun'), '出行中仍要拒绝改计划');
  assert.ok(/const run=getRun\(s\.planId\),endedRun=run\?\.status==='ended'/.test(svc), '判定要落在 ended');
  assert.ok(svc.includes('这趟行程已经结束，排程已定格'), '采用被拒时要说清原因');
  // 实际注册的只读工具和发给模型的结束态指令由 agent.test.js 的 SDK 调用断言。
});

test('复盘连续新建两次仍只读，重新打开和切换普通行程各用自己的操作', async () => {
  const controls = new Map();
  const handlers = new Map();
  const dialog = {
    classList: {toggle() {}}, setAttribute() {}, showModal() { this.open = true; },
    querySelectorAll: () => [],
    querySelector(selector) {
      if (selector.includes('data-ai-date')) return null;
      if (!controls.has(selector)) controls.set(selector, {classList: {toggle() {}}, value:'', style:{}});
      return controls.get(selector);
    },
    addEventListener(type, handler) { handlers.set(type, handler); }
  };
  const document = {createElement: () => dialog, body: {append() {}}};
  const context = vm.createContext({...uiKit,tripDates,document, clearTimeout});
  vm.runInContext(ai.replace(/^import .+;$/gm, '').replace(/^export function /gm, 'function '), context);
  const calls = [];
  const assistant = context.createAssistant({api: async (path, options) => {
    if (path === '/api/agent/settings') return {configured: {}, ready: false};
    assert.equal(path, '/api/agent/sessions');
    const request = JSON.parse(options.body);
    calls.push(request);
    return {context: [], events: [], history: [], sources: [], proposal: request.fresh ? null : {days: [], pending: []}};
  }});
  const results = () => dialog.querySelector('.ai-results').innerHTML;
  const expectReview = () => {
    assert.match(dialog.innerHTML, /行程已经结束 · 助手只读/);
    assert.match(results(), /回顾这趟行程/);
    assert.match(results(), /算算总花费/);
    assert.doesNotMatch(results(), /安排待选地点|data-ai-apply/);
  };
  const startFresh = () => handlers.get('click')({target: {closest: () => ({hasAttribute: name => name === 'data-ai-new'})}});
  const ended = {id: 'ended', request: {city: '广州', date: '2026-12-12'}, stops: []};
  await assistant.open(ended, {readOnly: true});
  expectReview();
  for (let i = 0; i < 2; i++) {
    await startFresh();
    expectReview();
  }
  await assistant.open(ended, {readOnly: true});
  expectReview();
  await assistant.open({...ended, id: 'editable'});
  assert.doesNotMatch(dialog.innerHTML, /行程已经结束 · 助手只读/);
  assert.match(results(), /data-ai-apply/);
  await startFresh();
  assert.match(results(), /安排待选地点/);
  assert.deepEqual(calls.map(({planId, fresh}) => [planId, fresh]), [
    ['ended', false], ['ended', true], ['ended', true], ['ended', false], ['editable', false], ['editable', true]
  ]);
});
