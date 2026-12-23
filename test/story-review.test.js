import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MockLanguageModelV3} from 'ai/test';
import {createAgentService} from '../lib/agent/service.js';

const day = '2026-12-07';
const stops = ['甲', '乙', '丙'].map((name, index) => ({
  date: day, begin: '08:30', leave: '11:00', duration: 150,
  place: {id: name, name, location: [113.2 + index * 0.01, 23.12], photos: [{url: 'https://example.test/' + index}]}
}));
const plan = {request: {date: day, city: '广州'}, stops};
const event = (type, index, time) => ({type, place: stops[index].place, at: time && day + 'T' + time + ':00Z'});

function service(t, model) {
  const db = new DatabaseSync(':memory:');
  const dataDir = mkdtempSync(join(tmpdir(), 'story-review-'));
  t.after(() => { db.close(); rmSync(dataDir, {recursive: true, force: true}); });
  const env = model ? {AGENT_API_KEY: 'test', AGENT_BASE_URL: 'http://localhost:9876/v1', AGENT_MODEL: 'fixture'} : {};
  return createAgentService({db, dataDir, env, modelFactory: () => model});
}

test('零站提前结束、纯跳过和无事件的历史记录只显示原始素材，不生成到访或文案', async t => {
  const svc = service(t);
  const entries = {乙: {note: '记得下次预约', actualCost: 0, media: [{id: 'pic', kind: 'image'}]}};
  const records = [{placeId: '甲', placeName: '甲', note: '老照片', photoId: 'photo.jpg'}];
  for (const run of [{status: 'ended', endedBy: 'manual', events: [], records}, {events: [event('skip', 1, '01:00')], records}, {events: [event('arrive', 1, '00:59'), event('skip', 1, '01:00')], records}, {status: 'ended', records}]) {
    const data = await svc.storyCard({plan, entries, run});
    assert.deepEqual(data.card.stops, []);
    assert.equal(data.plannedCount, 3);
    assert.deepEqual(data.fallback, []);
    assert.deepEqual(data.photos.map(item => item.id), ['pic', 'photo.jpg']);
    assert.equal(data.photos[1].source, 'record');
    assert.deepEqual(data.notes, [{place: '甲', note: '老照片'}]);
    assert.equal(data.otherRecords[0].note, '记得下次预约');
    assert.equal(data.card.spent, 0);
    assert.equal(data.hasEvents, Array.isArray(run.events));
    await assert.rejects(svc.writeStory({plan, entries, run}), /没有到访记录/);
  }
});

test('一站提前结束与全部走完取现场时刻，金额精确到分，缺失的钟点不补计划值', async t => {
  const svc = service(t);
  const entries = {甲: {actualCost: 18.50}, 乙: {actualCost: null}};
  const run = {events: [event('arrive', 0, '01:23'), event('complete', 0, '01:47'), event('skip', 1, '01:49')]};
  const one = await svc.storyCard({plan, entries, run});
  assert.deepEqual(one.card.stops.map(stop => stop.name), ['甲']);
  assert.deepEqual(one.fallback.map(item => item.place), ['甲']);
  assert.equal(one.card.stops[0].arrive, '09:23');
  assert.equal(one.card.stops[0].leave, '09:47');
  assert.equal(one.card.span, 24);
  assert.equal(one.card.spent, 18.50);
  const all = await svc.storyCard({plan, entries: {...entries, 乙: {actualCost: 0.2}}, run: {events: [...run.events.slice(0, 2), event('complete', 2, '02:00'), event('arrive', 1, '02:40')]}});
  assert.deepEqual(all.card.stops.map(stop => stop.name), ['甲','丙','乙']);
  assert.equal(all.card.stops[1].arrive, '');
  assert.equal(all.card.stops[1].minutes, null);
  assert.equal(all.card.stops[2].leave, '');
  assert.equal(all.card.span, null);
  assert.equal(all.card.spent, 18.70);
  assert.ok(all.card.km > 0);
  const late = await svc.storyCard({plan: {...plan, stops: []}, run: {events: [{...event('complete', 1, '02:00'), visit: {date: '2026-11-30'}}]}});
  assert.equal(late.card.stops[0].name, '乙');
  assert.equal(late.card.stops[0].leave, '');
  assert.equal(late.card.date, '');
  assert.equal(late.card.spent, null);
});


test('跨日计划的 34:00 和当天提前到场都保存实际打卡时刻', async t => {
  const svc = service(t);
  const next = '2026-12-08';
  const planNext = {...plan, stops: [{...stops[0], date: next, begin: '34:00'}]};
  const run = {events: [
    {type: 'arrive', place: stops[0].place, visit: {date: next}, at: next + 'T01:55:00Z'},
    {type: 'complete', place: stops[0].place, visit: {date: next}, at: next + 'T02:15:00Z'}
  ]};
  const {card} = await svc.storyCard({plan: planNext, run});
  assert.equal(card.date, next);
  assert.equal(card.stops[0].arrive, '09:55');
  assert.equal(card.stops[0].leave, '10:15');
  assert.equal(card.span, 20);
});

test('跨两晚的真实入住与退房归为一站，入住当日支出只算一次',async t=>{
  const svc=service(t);
  const room={id:'room',name:'江畔小旅店',category:'lodging',checkIn:day,checkOut:'2026-12-09'};
  const overnight={...plan,stops:[{date:day,place:room}]};
  const run={events:[
    {type:'arrive',place:room,visit:{date:day},at:day+'T10:20:00Z'},
    {type:'complete',place:room,visit:{date:day},at:'2026-12-09T01:05:00Z'}
  ]};
  const {card}=await svc.storyCard({plan:overnight,run,entries:{room:{actualCost:398.60}}});
  assert.equal(card.stops.length,1);
  assert.equal(card.stops[0].leave,'第 3 天 09:05');
  assert.equal(card.stops[0].minutes,38*60+45);
  assert.equal(card.spent,398.60);
  run.events[1].at='2026-12-10T01:05:00Z';
  const late=await svc.storyCard({plan:overnight,run});
  assert.equal(late.card.stops[0].minutes,null,'偏离退房日的补记不猜时长');
});

test('生成接口送给模型的事实与分享卡一致，照片和未到访计划不进入模型', async t => {
  const model = new MockLanguageModelV3({doGenerate: async () => ({
    content: [{type: 'tool-call', toolCallId: 'story', toolName: 'write_story', input: JSON.stringify({
      xhsTitle: '首站', xhsBody: '正文'.repeat(100) + '\n#旅途 #到访 #记录', moment: '记录'.repeat(32)
    })}],
    finishReason: {unified: 'tool-calls'}, usage: {inputTokens: {total: 1}, outputTokens: {total: 1}}, warnings: []
  })});
  const svc = service(t, model);
  const input = {plan, entries: {甲: {actualCost: 18.5, media: [{id: 'private-photo', kind: 'image'}]}},
    run: {events: [event('arrive', 0, '01:00')], records: [{note: '原始笔记', placeName: '甲'}]}};
  const view = await svc.storyCard(input);
  await svc.writeStory(input);
  const prompt = model.doGenerateCalls[0].prompt.flatMap(message => Array.isArray(message.content) ? message.content : []).map(part => part.text || '').join('');
  const json = prompt.split('交出来的时候调用 write_story 这个工具。').at(-1).trim();
  const payload = JSON.parse(json);
  assert.deepEqual(payload.事实卡, view.card);
  assert.deepEqual(payload.现场记录, view.notes);
  assert.doesNotMatch(prompt, /private-photo/);
  const duplicate = {...stops[1], place: {...stops[1].place, name: '甲'}};
  const ambiguous = {...input, plan: {...plan, stops:[stops[0],duplicate,stops[2]]}, run: {
    events:[...input.run.events, {type:'skip',place:duplicate.place}],
    records:[
      {placeId:'甲',placeName:'甲',note:'可分享'},
      {placeId:'乙',placeName:'甲',note:'同名未到访'},
      {placeName:'甲',note:'无标识的同名站'},
      {placeName:'丙',note:'未到访地点'},
      {note:'没有来源的文字'}
    ]
  }};
  const pending=await svc.storyCard(ambiguous);
  assert.equal(pending.notes.length,5,'原始素材都能在本地回顾');
  assert.equal(pending.sharedNoteCount,1);
  await svc.writeStory(ambiguous);
  const body=model.doGenerateCalls[1].prompt.flatMap(m=>Array.isArray(m.content)?m.content:[]).map(p=>p.text||'').join('');
  assert.match(body,/可分享/);
  assert.doesNotMatch(body,/同名未到访|无标识的同名站|未到访地点|没有来源的文字/);
});

test('跳过后只累计实际付款净额，不把未去地点的照片和文字带入事实卡', async t=>{
  const svc=service(t);
  const run={events:[event('arrive',0,'01:23'),event('complete',0,'01:47'),event('skip',1,'01:50'),event('arrive',2,'02:15')]};
  const entries={甲:{actualCost:23.80},乙:{actualCost:55.60,note:'还没进馆，已经买票。',media:Array.from({length:8},(_,i)=>({kind:'image',id:'extra-'+i}))}};
  const activePlan={...plan,stops:[stops[0],stops[2]]};
  const view=await svc.storyCard({plan:activePlan,entries,run});
  assert.equal(view.card.spent,79.40);
  assert.equal(view.photos.length,8);
  assert.deepEqual(view.card.stops.map(s=>s.name),['甲','丙']);
  assert.doesNotMatch(JSON.stringify(view.card),/还没进馆|extra-/);
  entries.乙.refund=10.01;
  const after=await svc.storyCard({plan:activePlan,entries,run});
  assert.equal(after.card.spent,69.39);
  assert.equal(after.otherRecords.length,1);
  assert.equal(after.otherRecords[0].refund,10.01);
  assert.equal(after.otherRecords[0].cost,55.60);
});
