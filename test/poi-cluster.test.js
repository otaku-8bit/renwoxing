import test from 'node:test';
import assert from 'node:assert/strict';
import { clusterByDistrict } from '../lib/poi-cluster.js';

const item = (id, district) => ({ id, district });

/* 「同区域优先」只在同一批里做：六张同一个区，剩下三张从第二大的区补。 */
test('最大的那个区打头，最多占六张，其余按区的大小往后排', () => {
  const out = clusterByDistrict([
    item('a1', '西湖区'), item('b1', '余杭区'), item('a2', '西湖区'),
    item('c1', '萧山区'), item('a3', '西湖区'), item('a4', '西湖区'),
    item('a5', '西湖区'), item('a6', '西湖区'), item('a7', '西湖区'),
    item('b2', '余杭区'),
  ]);
  assert.deepEqual(out.slice(0, 6).map(x => x.id), ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
  /* 第七张开始换第二个区，不是继续把西湖区排完。 */
  assert.equal(out[6].district, '余杭区');
  /* 一张都不能丢：聚拢只改顺序，不改内容。 */
  assert.equal(out.length, 10);
  assert.deepEqual(new Set(out.map(x => x.id)).size, 10);
});

test('区名空着的不抢主位', () => {
  const out = clusterByDistrict([
    item('x1', ''), item('x2', ''), item('x3', ''),
    item('a1', '西湖区'), item('a2', '西湖区'),
  ]);
  assert.equal(out[0].district, '西湖区');
});

test('只有一个区（或没有区）时原样返回', () => {
  const same = [item('a', '西湖区'), item('b', '西湖区')];
  assert.deepEqual(clusterByDistrict(same).map(x => x.id), ['a', 'b']);
  const none = [item('a', ''), item('b', '')];
  assert.deepEqual(clusterByDistrict(none).map(x => x.id), ['a', 'b']);
  assert.deepEqual(clusterByDistrict([]), []);
  assert.deepEqual(clusterByDistrict(null), []);
});
