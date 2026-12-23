/* 「小红书先走免费通道，读不到再让用户决定要不要付费」这条路的几条边界。
   起因：小红书网页版不用 Cookie 也能读（`scripts/xhs-reader.py`，curl_cffi 的浏览器指纹），
   但那一路会失败 —— 没带 token、token 过期、被要求登录。
   失败时**绝不能悄悄改成 TikHub**：那是按次计费的调用，替用户按这一下等于替他花钱。
   所以服务端只回一个 `code:'paid-required'`，界面拿它长出一枚按钮。

   这几条用例都不碰网络：`xhsReader` 是注进来的假货。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createAgentService} from '../lib/agent/service.js';
import {parseNoteUrl} from '../lib/notes.js';

const NOTE = '000000000000000000001013';
const TOKEN = 'AB' + 'fixture'.repeat(6) + '=';
const env = {AGENT_API_KEY: 'k', AGENT_BASE_URL: 'http://127.0.0.1:9/v1', AGENT_MODEL: 'm', TIKHUB_API_KEY: 'tk'};

function fixture({free, social} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xhs-free-'));
  const db = new DatabaseSync(':memory:');
  db.exec('create table plans(id text primary key,created_at text,body text);create table relationships(id text,body text)');
  const calls = {free: 0, social: 0};
  const svc = createAgentService({
    db, dataDir: dir, getPlan: () => null, getRun: () => null,
    provider: () => ({search: async () => [], route: async () => null}),
    modelFactory: () => { throw new Error('不该走到模型这一步'); },
    socialFetch: async () => { calls.social++; if (social) return social(); throw new Error('付费通道被调用了'); },
    xhsReader: async () => { calls.free++; return free; },
    env
  });
  return {svc, calls};
}

test('带 token 的链接：shareUrl 留着 token，url 不留', () => {
  const link = parseNoteUrl(`https://www.xiaohongshu.com/explore/${NOTE}?xsec_token=${TOKEN}&xsec_source=pc_share`);
  assert.equal(link.platform, 'xiaohongshu');
  assert.match(link.shareUrl, /xsec_token=AB/);
  /* 存库、贴给别人用的那条必须干净：token 会过期，写进库半年后打开就是 404。 */
  assert.equal(link.url, `https://www.xiaohongshu.com/explore/${NOTE}`);
});

test('免费通道读不到：回 paid-required，并且没去碰付费通道', async () => {
  const {svc, calls} = fixture({free: {ok: false, code: 'login', reason: '被要求登录'}});
  const error = await svc.parseNote(`https://www.xiaohongshu.com/explore/${NOTE}?xsec_token=${TOKEN}`)
    .then(() => null, e => e);
  assert.ok(error, '应该抛错');
  assert.match(error.message, /免费通道这次没读到/);
  assert.match(error.message, /被要求登录/);
  assert.equal(error.code, 'paid-required');
  assert.equal(calls.free, 1);
  /* 关键：这一下没花出去的钱，不能自己花。 */
  assert.equal(calls.social, 0);
});

test('链接本身指不到那一篇：不给「付费再读一次」，因为花了也读不到', async () => {
  const {svc, calls} = fixture({free: {ok: false, code: 'expired', reason: '这条链接指不到那一篇'}});
  const error = await svc.parseNote(`https://www.xiaohongshu.com/explore/${NOTE}?xsec_token=${TOKEN}`)
    .then(() => null, e => e);
  assert.ok(error);
  assert.equal(error.code, undefined);
  assert.match(error.message, /重新「分享 → 复制链接」/);
  assert.equal(calls.social, 0);
});

test('用户按了付费那枚：直接走 TikHub，不再试一次免费', async () => {
  const {svc, calls} = fixture({
    free: {ok: false, code: 'login', reason: '被要求登录'},
    social: () => { throw new Error('付费通道回了一句错'); }
  });
  const error = await svc.parseNote(`https://www.xiaohongshu.com/explore/${NOTE}?xsec_token=${TOKEN}`, {paid: true})
    .then(() => null, e => e);
  assert.ok(error);
  /* 报什么错不重要，重要的是它确实去了 TikHub 那一头，而且没再敲一次免费的门。 */
  assert.equal(calls.free, 0);
  assert.equal(calls.social, 1);
  assert.match(error.message, /TikHub/);
});

test('抖音没有免费通道：照旧只有 TikHub，没配密钥时说清是哪一家', async () => {
  const {svc, calls} = fixture({free: {ok: true, note: {}}});
  const svc2 = createAgentService({
    db: new DatabaseSync(':memory:'), dataDir: os.tmpdir(), getPlan: () => null, getRun: () => null,
    provider: () => ({}), modelFactory: () => { throw new Error('不该走到模型'); },
    socialFetch: async () => { throw new Error('不该联网'); },
    xhsReader: async () => { throw new Error('抖音不该走免费通道'); },
    env: {AGENT_API_KEY: 'k', AGENT_BASE_URL: 'http://127.0.0.1:9/v1', AGENT_MODEL: 'm'}
  });
  const error = await svc2.parseNote('https://www.douyin.com/video/0000000000000001001')
    .then(() => null, e => e);
  assert.ok(error);
  assert.match(error.message, /读抖音的正文要先/);
  assert.equal(calls.free, 0);
  void svc;
});
