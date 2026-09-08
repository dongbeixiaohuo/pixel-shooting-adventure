import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../js/shared/leaderboard-rules.js';
import { LeaderboardClient } from '../js/game/leaderboard-client.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const current = 'ranked-v2';
const legacy = 'legacy-v1';
const now = Date.UTC(2026, 8, 6);
const makeTicket = () => rules.createRunTicket({ mode: 'normal', ruleVersion: current }, { now, runId: 'version-run' });
const score = (ticket) => ({ ...ticket, score: 100, level: 1, maxCombo: 1, perfectDodges: 0 });

test('new ranked tickets require the supported explicit mode and rule version', () => {
  assert.equal(makeTicket().ruleVersion, current);
  for (const payload of [{ mode: 'normal' }, { mode: 'quick', ruleVersion: current }, { mode: 'normal', ruleVersion: legacy }]) {
    assert.throws(() => rules.createRunTicket(payload, { now, runId: 'invalid' }), (error) => error.statusCode === 400);
  }
});

test('version and mode remain immutable through score normalization and retries', () => {
  const ticket = makeTicket();
  const accepted = rules.normalizeLeaderboardSubmission(score(ticket), ticket, now + 4000);
  assert.equal(accepted.ruleVersion, current);
  for (const changed of [{ mode: 'survival' }, { mode: 'unknown' }, { ruleVersion: legacy }, { ruleVersion: undefined }]) {
    assert.throws(() => rules.normalizeLeaderboardSubmission({ ...score(ticket), ...changed }, ticket, now + 4000), (error) => error.statusCode === 409);
  }
  const used = { ...ticket, usedAt: now + 4000, receipt: { id: 'entry-one', ...accepted } };
  assert.equal(rules.getSubmissionReceipt(score(ticket), used, now + 8000).ruleVersion, current);
  assert.throws(() => rules.getSubmissionReceipt({ ...score(ticket), ruleVersion: legacy }, used, now + 8000), (error) => error.statusCode === 409);
  const future = { ...ticket, ruleVersion: 'ranked-v3' };
  assert.throws(() => rules.normalizeLeaderboardSubmission(score(future), future, now + 4000), (error) => error.statusCode === 409);
});

test('unversioned old tickets finish only into the legacy partition', () => {
  const ticket = makeTicket();
  delete ticket.ruleVersion;
  const accepted = rules.normalizeLeaderboardSubmission(score(ticket), ticket, now + 4000);
  assert.equal(accepted.ruleVersion, legacy);
  assert.throws(() => rules.normalizeLeaderboardSubmission({ ...score(ticket), ruleVersion: current }, ticket, now + 4000), (error) => error.statusCode === 409);
});

test('ranking and archive limits cannot mix or evict another mode or rule version', () => {
  const base = { challengeId: 'this-week', mode: 'normal', ruleVersion: current, createdAt: now, score: 10, rankScore: 10 };
  const entries = [
    { ...base, id: 'current-normal' },
    { ...base, id: 'survival', mode: 'survival', score: 999, rankScore: 999 },
    { ...base, id: 'legacy', ruleVersion: undefined, score: 9999, rankScore: 9999 }
  ];
  assert.deepEqual(rules.sortLeaderboardEntries(entries, 'all_time', 'this-week').map((e) => e.id), ['current-normal']);
  assert.deepEqual(rules.sortLeaderboardEntries(entries, 'weekly', 'this-week', { mode: 'survival' }).map((e) => e.id), ['survival']);
  assert.deepEqual(rules.sortLeaderboardEntries(entries, 'all_time', 'this-week', { ruleVersion: legacy }).map((e) => e.id), ['legacy']);
  const flood = Array.from({ length: 505 }, (_, i) => ({ ...base, id: `survival-${i}`, mode: 'survival', score: 5000 + i }));
  const archive = rules.trimLeaderboardArchive([...flood, ...entries]);
  assert.equal(archive.filter((e) => e.mode === 'survival').length, 500);
  assert.ok(archive.some((e) => e.id === 'current-normal'));
  assert.ok(archive.some((e) => e.id === 'legacy'));
});

test('the browser requests a complete board identity and refuses mismatched metadata', async () => {
  let requested;
  const client = new LeaderboardClient({ fetchImpl: async (url) => {
    requested = new URL(url, 'https://local.test');
    return Response.json({ board: 'all_time', mode: 'survival', ruleVersion: legacy, entries: [] });
  } });
  await client.load('all_time', { mode: 'survival', ruleVersion: legacy });
  assert.equal(requested.searchParams.get('mode'), 'survival');
  assert.equal(requested.searchParams.get('ruleVersion'), legacy);
  await assert.rejects(() => client.load('weekly'), /partition/i);
});

test('late board success or failure cannot overwrite a newer partition choice', async () => {
  for (const fail of [false, true]) {
    const pending = [];
    const { engine } = makeQuickEngine({ leaderboardClient: { load: (board, selection) => new Promise((resolve, reject) => pending.push({ board, selection, resolve, reject })) } });
    const old = engine.refreshLeaderboard();
    const recent = engine.setLeaderboardSelection({ mode: 'survival', ruleVersion: current });
    pending.at(-1).resolve({ board: 'weekly', mode: 'survival', ruleVersion: current, entries: [{ mode: 'survival', ruleVersion: current, score: 40 }] });
    await recent;
    if (fail) pending[0].reject(new Error('old request failed'));
    else pending[0].resolve({ entries: [{ mode: 'normal', ruleVersion: current, score: 999 }] });
    await old;
    assert.equal(engine.leaderboardSource, 'shared');
    assert.equal(engine.sharedLeaderboard[0].score, 40);
    assert.equal(engine.leaderboardMeta.mode, 'survival');
  }
});

test('local old data remains accessible only as legacy and best results use the same rules', () => {
  const { engine, storage } = makeQuickEngine();
  storage.setItem('prism-era-build-leaderboard-v1', JSON.stringify([{ name: '旧成绩', score: 9999, mode: 'normal' }]));
  engine.savedLeaderboard = null;
  engine.start('normal');
  engine.score = 123;
  engine.recordRunResult();
  assert.equal(engine.getRunPersonalBest(), 123);
  assert.equal(engine.getSavedLeaderboard().length, 2);
  assert.deepEqual(engine.getLocalBoardEntries().map((e) => e.score), [123]);
  engine.leaderboardRuleVersion = legacy;
  engine.leaderboardBoard = 'all_time';
  assert.deepEqual(engine.getLocalBoardEntries().map((e) => e.score), [9999]);
  engine.leaderboardMode = 'survival';
  assert.deepEqual(engine.getLocalBoardEntries(), []);
  const reloaded = makeQuickEngine({ storage }).engine;
  assert.equal(reloaded.getSavedLeaderboard().find((e) => e.score === 9999).ruleVersion, legacy);
});

test('a completed submission cannot replace a different selected board or its loading request', async () => {
  for (const fail of [false, true]) {
    let complete;
    const { engine } = makeQuickEngine({ leaderboardClient: {
      startRun: async () => makeTicket(),
      submit: (entry) => new Promise((resolve, reject) => { complete = () => fail ? reject(new Error('unconfirmed')) : resolve({ entry, entries: [entry] }); }),
      load: async (board, selection) => ({ board, ...selection, entries: [{ ...selection, score: 777 }] })
    } });
    engine.start('normal');
    await engine.pendingLeaderboardRun;
    engine.recordRunResult();
    engine.confirmLeaderboardSubmission({ name: '匿名猎手', resultId: engine.leaderboardResult.id });
    await Promise.resolve();
    await engine.setLeaderboardSelection({ mode: 'survival' });
    complete();
    await engine.pendingLeaderboardSubmission;
    assert.equal(engine.leaderboardMeta.mode, 'survival');
    assert.equal(engine.sharedLeaderboard[0].score, 777);
    assert.equal(engine.leaderboardSource, 'shared');
    assert.equal(engine.leaderboardResult.uploadStatus, fail ? 'failed' : 'submitted');
  }
});
