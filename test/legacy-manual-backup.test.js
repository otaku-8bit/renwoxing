import test from 'node:test';
import assert from 'node:assert/strict';
import {carryBackups, editedPlace, recoverBackupPlacement} from '../lib/planner.js';
import {putBackup} from '../lib/backup-store.js';

// 复现旧替换的三个步骤：把 A 备到原站，采用时重建手写 ID，原站与它的备选再移到新 ID。
function legacyPlan(address = '荷花路 17 号') {
  const date = '2026-12-15';
  const original = {id: 'old-station', name: '原站', dayOffset: 0, duration: 60};
  const pending = editedPlace({source: 'manual', category: 'activity', name: '小书店', address, duration: 60});
  const before = putBackup({stops: [{place: original}]}, 0, pending);
  const adopted = editedPlace(pending);
  return {
    request: {date}, stops: [{date, place: adopted}], version: 4,
    workspace: {pool: [pending], days: [{date, items: [adopted]}]},
    backups: carryBackups(before.backups, [{from: original.id, to: adopted.id, snapshot: original}], [adopted])
  };
}

test('旧手写备选换站遗留两个 ID 时，唯一对应的待安排与已采用备选一并清理', async () => {
  const old = legacyPlan();
  const id = old.stops[0].place.id;
  assert.notEqual(id, old.workspace.pool[0].id);
  const recovered = await recoverBackupPlacement(old);
  assert.equal(recovered.version, old.version);
  assert.deepEqual(recovered.stops, old.stops);
  assert.deepEqual(recovered.workspace.pool, []);
  assert.deepEqual(recovered.backups[id], [old.backups[id][0]]);
  assert.equal(old.workspace.pool.length, 1);
  assert.equal(old.backups[id].length, 2);
  assert.equal(await recoverBackupPlacement(recovered), recovered);
});

test('只有名称、多个相似候选或缺少旧换站快照时，不自动移除手写地点', async () => {
  const unnamedAddress = legacyPlan('');
  const ambiguous = legacyPlan();
  const other = editedPlace(ambiguous.workspace.pool[0]);
  ambiguous.workspace.pool.push(other);
  const noSwap = legacyPlan();
  delete noSwap.backups[noSwap.stops[0].place.id][0].place.dayOffset;
  const otherStation = legacyPlan();
  const same = editedPlace(otherStation.workspace.pool[0]);
  otherStation.stops.push({date: otherStation.request.date, place: same});
  otherStation.workspace.days[0].items.push(same);
  for (const plan of [unnamedAddress, ambiguous, noSwap, otherStation]) {
    assert.equal(await recoverBackupPlacement(plan), plan);
  }
});
