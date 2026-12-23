/* 能力清单：让模型知道自己这一轮缺什么。
   背景（AGENT-AUDIT 第三轮 c3）：没配网页搜索 Key 时，research_web 仍然挂在工具清单里，
   一调必失败，模型于是把「查不了」说成「查不到可靠依据，不方便展开」——
   用户以为它在回避，其实它只是没有工具。两件事在用户那里完全不同。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCapabilityLine} from '../lib/agent/prompts.js';
import {createTravelTools} from '../lib/agent/tools.js';

const plan = {request: {origin: {id: 'o', name: '起点'}, city: '广州市', date: '2026-11-02', endDate: '2026-11-02', startTime: '09:00', endTime: '21:00', transport: 'walking'}, workspace: {days: [{date: '2026-11-02', items: [], note: '', companions: null, startTime: '09:00', endTime: '21:00'}], pool: []}};
const session = {candidates: {}, sources: [], events: []};
const provider = {mode: 'demo', search: async () => [], nearby: async () => [], placeById: async () => null, route: async () => ({})};
const build = research => createTravelTools({plan, session, provider, research, social: null, weather: null, onEvent: () => {}, signal: undefined});

test('能力清单：缺哪项就直说缺，且要求不要包装成内容拒绝', () => {
  const full = buildCapabilityLine({search: true, social: true});
  assert.equal(full, '', '能力齐的时候不占字数');
  const noWeb = buildCapabilityLine({search: false, social: false});
  assert.match(noWeb, /不可用：外部网页、社交攻略/);
  assert.match(noWeb, /不要包装成内容拒绝/);
  assert.ok(noWeb.length < 80, '这一行是每轮都发的，超过 80 字就不划算');
});

test('没有搜索能力时，research_web 不进入工具清单', () => {
  assert.equal(build(null).research_web, undefined, '挂着必然失败的工具，只会让模型说「不方便展开」');
  assert.ok(build(async () => []).research_web, '有搜索能力时工具要在');
});
