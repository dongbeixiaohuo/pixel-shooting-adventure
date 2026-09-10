import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const key = 'prism-era-build-leaderboard-v1';
const ticket = { runId: 'first-run', challengeId: 'week-one' };
const receipt = (entry) => ({ entry: { id: 'score-one', ...entry }, entries: [{ id: 'score-one', ...entry }] });

test('local saving distinguishes a durable result from an in-memory fallback and can retry', () => {
  let fail = true;
  const values = new Map();
  const { engine } = makeQuickEngine({ storage: {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) { if (fail) throw new Error('quota'); values.set(key, value); }
  } });
  engine.start('normal');
  engine.score = 123;
  engine.recordRunResult();
  assert.equal(engine.getSnapshot().leaderboardResult.localSaved, false);
  fail = false;
  assert.equal(engine.retryLocalResultSave(), true);
  assert.equal(engine.getSnapshot().leaderboardResult.localSaved, true);
  assert.equal(JSON.parse(values.get(key)).lastEntry.score, 123);
  assert.equal(engine.getSavedLeaderboard().length, 1);
});

test('a score below the local top ten is still saved as the last result', () => {
  const { engine, storage } = makeQuickEngine();
  storage.setItem(key, JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ score: 1000 + i, ruleVersion: 'ranked-v2' }))));
  engine.savedLeaderboard = null;
  engine.start('normal');
  engine.score = 2;
  engine.recordRunResult();
  const stored = JSON.parse(storage.getItem(key));
  assert.equal(stored.entries.length, 10);
  assert.equal(stored.lastEntry.score, 2);
  assert.equal(engine.getSnapshot().leaderboardResult.localSaved, true);
  const reloaded = makeQuickEngine({ storage }).engine;
  assert.equal(reloaded.getSavedLeaderboard()[0].score, 1009);
});

test('a failed upload retries an immutable score with the original ticket without awarding progress again', async () => {
  const submitted = [];
  let starts = 0;
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: async () => { starts += 1; return ticket; },
    submit: async (entry) => { submitted.push(entry); if (submitted.length === 1) throw new Error('offline'); return receipt(entry); }
  } });
  engine.start('normal', '原名字');
  await engine.pendingLeaderboardRun;
  engine.score = 100;
  engine.recordRunResult();
  engine.confirmLeaderboardSubmission({ name: '原名字', resultId: engine.leaderboardResult.id });
  await engine.pendingLeaderboardSubmission;
  assert.equal(engine.getSnapshot().leaderboardResult.uploadStatus, 'failed');
  assert.equal(engine.getSnapshot().leaderboardResult.canRetry, true);
  const progress = JSON.stringify(engine.getPersistentProfile().longTerm);
  engine.score = 9000;
  engine.currentPlayerName = '别的名字';
  await engine.retryLeaderboardSubmission();
  assert.deepEqual(submitted[1], submitted[0]);
  assert.equal(submitted[1].score, 100);
  assert.equal(submitted[1].runId, ticket.runId);
  assert.equal(Object.isFrozen(submitted[1]), true);
  assert.equal(starts, 1);
  assert.equal(engine.getSavedLeaderboard().length, 1);
  assert.equal(JSON.stringify(engine.getPersistentProfile().longTerm), progress);
  assert.equal(engine.getSnapshot().leaderboardResult.uploadStatus, 'submitted');
  await engine.retryLeaderboardSubmission();
  assert.equal(submitted.length, 2);
});

test('repeated clicks share one pending submission and never create another ticket', async () => {
  let resolve;
  let requests = 0;
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: async () => ticket,
    submit: (entry) => { requests += 1; return new Promise((done) => { resolve = () => done(receipt(entry)); }); }
  } });
  engine.start('normal');
  await engine.pendingLeaderboardRun;
  engine.recordRunResult();
  engine.confirmLeaderboardSubmission({ name: '匿名猎手', resultId: engine.leaderboardResult.id });
  await Promise.resolve();
  const first = engine.pendingLeaderboardSubmission;
  assert.equal(engine.retryLeaderboardSubmission(), first);
  assert.equal(engine.retryLeaderboardSubmission(), first);
  assert.equal(requests, 1);
  resolve();
  await first;
});

test('old pending ticket and upload responses cannot change the next run or its board state', async () => {
  let resolveTicket;
  let resolveUpload;
  const submitted = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: () => new Promise((resolve) => { resolveTicket = resolve; }),
    submit: (entry) => { submitted.push(entry); return new Promise((resolve) => { resolveUpload = () => resolve(receipt(entry)); }); }
  } });
  engine.start('normal');
  engine.score = 100;
  engine.recordRunResult();
  engine.confirmLeaderboardSubmission({ name: '匿名猎手', resultId: engine.leaderboardResult.id });
  const pending = engine.pendingLeaderboardSubmission;
  const oldTicket = resolveTicket;
  engine.start('survival');
  oldTicket(ticket);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(submitted[0].runId, ticket.runId);
  assert.equal(submitted[0].mode, 'normal');
  resolveTicket({ runId: 'new-run', challengeId: 'week-two' });
  await engine.pendingLeaderboardRun;
  const board = engine.sharedLeaderboard;
  resolveUpload();
  await pending;
  assert.equal(engine.sharedLeaderboard, board);
  assert.equal(engine.getSnapshot().leaderboardResult, null);
  assert.equal(engine.leaderboardRunStatus, 'ready');
});

test('expired or conflicting submissions show a terminal failure instead of a misleading retry', async () => {
  for (const statusCode of [400, 409, 410, 422]) {
    const { engine } = makeQuickEngine({ leaderboardClient: {
      startRun: async () => ticket,
      submit: async () => { throw Object.assign(new Error('rejected'), { statusCode }); }
    } });
    engine.start('normal');
    await engine.pendingLeaderboardRun;
    engine.recordRunResult();
    engine.confirmLeaderboardSubmission({ name: '匿名猎手', resultId: engine.leaderboardResult.id });
    await engine.pendingLeaderboardSubmission;
    assert.equal(engine.getSnapshot().leaderboardResult.uploadStatus, 'rejected');
    assert.equal(engine.getSnapshot().leaderboardResult.canRetry, false);
    assert.equal(engine.getSnapshot().leaderboardResult.localSaved, true);
  }
});

test('a run without a ticket never obtains a replacement ticket after the game has ended', async () => {
  let requests = 0;
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: async () => { requests += 1; throw new Error('rate limit'); },
    submit: async () => assert.fail('No ticket must mean no public score')
  } });
  engine.start('normal');
  await engine.pendingLeaderboardRun;
  engine.recordRunResult();
  await engine.pendingLeaderboardSubmission;
  assert.equal(engine.getSnapshot().leaderboardResult.uploadStatus, 'unavailable');
  await engine.retryLeaderboardSubmission();
  assert.equal(requests, 1);
});
