import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHolidaySource} from '../lib/holidays.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'holidays-'));

const payload = {year: 2026, days: [{name: '元旦', date: '2026-01-01', isOffDay: true}]};

const fakeFetch = (data = payload) => {
  const calls = [];
  const fn = async url => {
    calls.push(String(url));
    return {ok: true, json: async () => data};
  };
  fn.calls = calls;
  return fn;
};

test('第一次问就存下来：文件落在数据目录里', async () => {
  const dataDir = dir();
  const fetchImpl = fakeFetch();
  const source = createHolidaySource({dataDir, fetchImpl});
  const result = await source.year(2026);
  assert.equal(result.days.length, 1);
  assert.ok(fs.existsSync(path.join(dataDir, 'holidays-2026.json')));
});

test('第二次不再下载：一年一份，不该每翻一次日历就下一次', async () => {
  const dataDir = dir();
  const fetchImpl = fakeFetch();
  const source = createHolidaySource({dataDir, fetchImpl});
  await source.year(2026);
  await source.year(2026);
  assert.equal(fetchImpl.calls.length, 1);
});

test('换一个进程也用得上早上存的那份：七天之内只管读文件', async () => {
  const dataDir = dir();
  fs.writeFileSync(path.join(dataDir, 'holidays-2026.json'), JSON.stringify(payload));
  const fetchImpl = fakeFetch();
  const source = createHolidaySource({dataDir, fetchImpl});
  const result = await source.year(2026);
  assert.equal(result.days.length, 1);
  assert.equal(fetchImpl.calls.length, 0);
});

test('文件太旧就重下一次：公告偶尔会补，别拿半年前的当准', async () => {
  const dataDir = dir();
  const file = path.join(dataDir, 'holidays-2026.json');
  fs.writeFileSync(file, JSON.stringify(payload));
  const old = Date.now() - 10 * 86400000;
  fs.utimesSync(file, new Date(old), new Date(old));
  const fetchImpl = fakeFetch({year: 2026, days: []});
  const source = createHolidaySource({dataDir, fetchImpl});
  await source.year(2026);
  assert.equal(fetchImpl.calls.length, 1);
});

test('下载挂了退回旧文件：过期的一年的安排，比空着强', async () => {
  const dataDir = dir();
  const file = path.join(dataDir, 'holidays-2026.json');
  fs.writeFileSync(file, JSON.stringify(payload));
  const old = Date.now() - 10 * 86400000;
  fs.utimesSync(file, new Date(old), new Date(old));
  const source = createHolidaySource({dataDir, fetchImpl: async () => { throw new Error('offline'); }});
  const result = await source.year(2026);
  assert.equal(result.days.length, 1);
});

test('既下不来又没有旧文件：回 null，不是「这一年没有假期」', async () => {
  const source = createHolidaySource({dataDir: dir(), fetchImpl: async () => { throw new Error('offline'); }});
  assert.equal(await source.year(2027), null);
});

test('下载回来的是坏数据：不覆盖好文件', async () => {
  const dataDir = dir();
  const file = path.join(dataDir, 'holidays-2026.json');
  fs.writeFileSync(file, JSON.stringify(payload));
  const old = Date.now() - 10 * 86400000;
  fs.utimesSync(file, new Date(old), new Date(old));
  const source = createHolidaySource({dataDir, fetchImpl: fakeFetch({hello: 'world'})});
  const result = await source.year(2026);
  assert.equal(result.days.length, 1, '该退回旧文件');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).days.length, 1, '旧文件不该被坏数据盖掉');
});
