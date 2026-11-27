import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DAILY_RECORDS_KEY,
  getDailyRecord,
  loadDailyRecords,
  saveDailyResult
} from '../js/game/daily-records.js';

class MapStorage {
  #items = new Map();

  getItem(key) {
    return this.#items.has(key) ? this.#items.get(key) : null;
  }

  setItem(key, value) {
    this.#items.set(key, String(value));
  }

  value(key) {
    return this.getItem(key);
  }
}

const NOW = Date.UTC(2026, 8, 7, 12);
const TODAY = { day: '2026-09-07', ruleVersion: 'daily-v2' };
const YESTERDAY = { day: '2026-09-06', ruleVersion: 'daily-v2' };

test('缺失存储键返回可写空状态和当前规则键', () => {
  const storage = new MapStorage();

  assert.equal(DAILY_RECORDS_KEY, 'prism-era-daily-records-daily-v2');
  assert.deepEqual(loadDailyRecords(storage, Date.UTC(2026, 8, 7)), {
    records: [],
    readable: true
  });
});

test('首次零分往返保存，和空记录明确区分', () => {
  const storage = new MapStorage();
  const first = saveDailyResult(storage, loadDailyRecords(storage, NOW), TODAY, { score: 0, completed: false }, NOW);

  assert.equal(first.saved, true);
  assert.equal(first.newBest, true);
  assert.deepEqual(first.best, { day: '2026-09-07', ruleVersion: 'daily-v2', bestScore: 0, completed: false });
  assert.deepEqual(loadDailyRecords(storage, NOW).records, [first.best]);
});

test('同日通关独立合并，只有首次成绩或更高分才是 newBest', () => {
  const storage = new MapStorage();
  const first = saveDailyResult(storage, { records: [], readable: true }, TODAY, { score: 80, completed: false }, NOW);
  const sameScore = saveDailyResult(storage, first.state, TODAY, { score: 80, completed: false }, NOW);
  const completedAtLowerScore = saveDailyResult(storage, sameScore.state, TODAY, { score: 30, completed: true }, NOW);
  const higherScore = saveDailyResult(storage, completedAtLowerScore.state, TODAY, { score: 90, completed: true }, NOW);

  assert.equal(first.newBest, true);
  assert.equal(sameScore.newBest, false);
  assert.equal(completedAtLowerScore.newBest, false);
  assert.equal(higherScore.newBest, true);
  assert.deepEqual(completedAtLowerScore.best, { day: '2026-09-07', ruleVersion: 'daily-v2', bestScore: 80, completed: true });
  assert.deepEqual(loadDailyRecords(storage, NOW).records, [higherScore.best]);
});

test('按日期和版本隔离，不把旧日期或旧规则当作今天', () => {
  const storage = new MapStorage();
  const yesterday = saveDailyResult(storage, { records: [], readable: true }, YESTERDAY, { score: 70, completed: true }, NOW);
  const today = saveDailyResult(storage, yesterday.state, TODAY, { score: 10, completed: false }, NOW);

  assert.deepEqual(getDailyRecord(today.state, YESTERDAY), { day: '2026-09-06', ruleVersion: 'daily-v2', bestScore: 70, completed: true });
  assert.deepEqual(getDailyRecord(today.state, TODAY), { day: '2026-09-07', ruleVersion: 'daily-v2', bestScore: 10, completed: false });
  storage.setItem('prism-era-daily-records-daily-v0', JSON.stringify({ version: 1, records: [{ day: '2026-09-07', ruleVersion: 'daily-v0', bestScore: 999, completed: true }] }));
  assert.match(storage.value('prism-era-daily-records-daily-v0'), /daily-v0/);
});

test('损坏、未知 schema、非法条目和超大文本不可读且绝不覆盖', () => {
  for (const raw of [
    '{not-json',
    JSON.stringify({ version: 2, records: [] }),
    JSON.stringify({ version: 1, records: [{ ...TODAY, bestScore: -1, completed: false }] }),
    'x'.repeat(1024 * 1024 + 1)
  ]) {
    const storage = new MapStorage();
    storage.setItem(DAILY_RECORDS_KEY, raw);
    const loaded = loadDailyRecords(storage, NOW);
    const result = saveDailyResult(storage, loaded, TODAY, { score: 9, completed: false }, NOW);
    assert.equal(loaded.readable, false);
    assert.equal(result.saved, false);
    assert.equal(storage.value(DAILY_RECORDS_KEY), raw);
  }
});

test('读写失败和无 Storage 都明确不可持久化，恢复后可合并并保存本页最佳', () => {
  class FlakyStorage extends MapStorage {
    failRead = false;
    failWrite = true;
    getItem(key) { if (this.failRead) throw new Error('read failed'); return super.getItem(key); }
    setItem(key, value) { if (this.failWrite) throw new Error('write failed'); super.setItem(key, value); }
  }
  const storage = new FlakyStorage();
  const failed = saveDailyResult(storage, { records: [], readable: true }, TODAY, { score: 55, completed: false }, NOW);
  assert.equal(failed.saved, false);
  assert.equal(failed.best.bestScore, 55);
  storage.failWrite = false;
  const recovered = saveDailyResult(storage, failed.state, TODAY, { score: 20, completed: true }, NOW);
  assert.equal(recovered.saved, true);
  assert.deepEqual(loadDailyRecords(storage, NOW).records, [{ ...TODAY, bestScore: 55, completed: true }]);
  storage.failRead = true;
  assert.equal(loadDailyRecords(storage, NOW).readable, false);
  assert.equal(saveDailyResult(null, recovered.state, TODAY, { score: 60, completed: false }, NOW).saved, false);
});

test('两个实例先后保存时合并磁盘与本页状态，不让低分覆盖高分或其他日期', () => {
  const storage = new MapStorage();
  const a = loadDailyRecords(storage, NOW);
  const b = loadDailyRecords(storage, NOW);
  const fromB = saveDailyResult(storage, b, TODAY, { score: 90, completed: false }, NOW);
  const fromA = saveDailyResult(storage, a, YESTERDAY, { score: 30, completed: true }, NOW);
  const retryA = saveDailyResult(storage, fromA.state, TODAY, { score: 20, completed: true }, NOW);

  assert.deepEqual(loadDailyRecords(storage, NOW).records, [
    { ...TODAY, bestScore: 90, completed: true },
    { ...YESTERDAY, bestScore: 30, completed: true }
  ]);
  assert.equal(retryA.best.bestScore, 90);
});

test('读取和查询返回脱离状态的对象，非法新结果不会写成零分或改变旧状态', () => {
  const storage = new MapStorage();
  const saved = saveDailyResult(storage, { records: [], readable: true }, TODAY, { score: 12, completed: false }, NOW);
  const record = getDailyRecord(saved.state, TODAY);
  assert.notEqual(saved.best, saved.state.records[0]);
  record.bestScore = 999;
  const loaded = loadDailyRecords(storage, NOW);
  loaded.records[0].bestScore = 777;
  assert.equal(getDailyRecord(saved.state, TODAY).bestScore, 12);
  assert.equal(loadDailyRecords(storage, NOW).records[0].bestScore, 12);

  const invalid = saveDailyResult(storage, saved.state, TODAY, { score: -1, completed: false }, NOW);
  assert.equal(invalid.saved, false);
  assert.equal(invalid.best, null);
  assert.deepEqual(invalid.state, saved.state);
  assert.notEqual(invalid.state, saved.state);
  assert.equal(loadDailyRecords(storage, NOW).records[0].bestScore, 12);
});
