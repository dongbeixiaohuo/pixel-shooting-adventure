import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const ticket = { runId: 'consent-run', challengeId: 'consent-week' };
const receipt = (entry) => ({ entry, entries: [entry] });
const confirm = (engine, name, resultId = engine.getSnapshot().leaderboardResult?.id) => {
  assert.equal(typeof engine.confirmLeaderboardSubmission, 'function');
  return engine.confirmLeaderboardSubmission({ name, resultId });
};

test('finishing, waiting, returning to menu and restarting cannot upload without confirmation', async () => {
  const submitted = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: async () => ticket, submit: async (entry) => { submitted.push(entry); return receipt(entry); }
  } });
  engine.start('normal', '本机名字');
  await engine.pendingLeaderboardRun;
  engine.score = 120;
  engine.recordRunResult();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(submitted.length, 0, 'recording locally is not consent to publish');
  assert.equal(engine.getSavedLeaderboard()[0].score, 120);
  assert.equal(engine.getSnapshot().leaderboardResult.uploadStatus, 'idle');
  assert.equal(engine.getSnapshot().leaderboardResult.canSubmit, true);
  assert.equal(await engine.retryLeaderboardSubmission(), null, 'retry cannot act as initial consent');
  await assert.rejects(() => engine.submitLeaderboardEntry(engine.leaderboardResult), (error) => error.code === 'UPLOAD_NOT_CONFIRMED');
  assert.equal(submitted.length, 0);
  engine.quit();
  assert.equal(engine.getSnapshot().leaderboardResult.canSubmit, true);
  engine.restart();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(submitted.length, 0);
});

test('confirmation publishes the chosen name but cannot alter the locally captured score or build', async () => {
  const submitted = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: async () => ticket, submit: async (entry) => { submitted.push(entry); return receipt(entry); }
  } });
  engine.start('survival', '本机名字');
  await engine.pendingLeaderboardRun;
  engine.score = 123;
  engine.recordRunResult();
  const local = engine.getSavedLeaderboard()[0];
  const progress = JSON.stringify(engine.profile.longTerm);
  engine.score = 9999;
  await confirm(engine, '  午休  猎手  ');
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].name, '午休 猎手');
  assert.equal(submitted[0].score, local.score);
  assert.equal(submitted[0].build, local.build);
  assert.equal(submitted[0].runId, ticket.runId);
  assert.equal(submitted[0].mode, 'survival');
  assert.equal(engine.getSavedLeaderboard()[0].name, '本机名字');
  assert.equal(JSON.stringify(engine.profile.longTerm), progress);
  assert.equal(engine.getSnapshot().leaderboardResult.publicName, '午休 猎手');
  assert.equal(engine.getSnapshot().leaderboardResult.canSubmit, false);
});

test('the public name is locked before awaiting a ticket and cannot change in an uncertain retry', async () => {
  let deliverTicket;
  const submitted = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: () => new Promise((resolve) => { deliverTicket = resolve; }),
    submit: async (entry) => { submitted.push(entry); if (submitted.length === 1) throw new Error('response lost'); return receipt(entry); }
  } });
  engine.start('normal');
  engine.score = 200;
  engine.recordRunResult();
  const pending = confirm(engine, '原公开名字');
  assert.equal(confirm(engine, '双击修改'), pending);
  deliverTicket(ticket);
  await pending;
  assert.equal(engine.leaderboardResult.uploadStatus, 'failed');
  assert.equal(confirm(engine, '不允许改名'), null);
  await engine.retryLeaderboardSubmission();
  assert.equal(submitted.length, 2);
  assert.deepEqual(submitted[1], submitted[0]);
  assert.equal(submitted[0].name, '原公开名字');
  assert.equal(Object.isFrozen(submitted[0]), true);
});

test('a stale confirmation is rejected after a new result replaces the visible result', async () => {
  const submitted = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: async () => ticket, submit: async (entry) => { submitted.push(entry); return receipt(entry); }
  } });
  engine.start('normal');
  await engine.pendingLeaderboardRun;
  engine.recordRunResult();
  const firstId = engine.getSnapshot().leaderboardResult?.id;
  assert.ok(firstId, 'a result has an identity for the confirmation UI');
  engine.start('survival');
  await engine.pendingLeaderboardRun;
  engine.recordRunResult();
  assert.notEqual(engine.getSnapshot().leaderboardResult.id, firstId);
  assert.equal(confirm(engine, '旧界面名字', firstId), null);
  assert.equal(confirm(engine, '无明确成绩', null), null);
  assert.equal(submitted.length, 0);
  await confirm(engine, '新界面名字');
  assert.equal(submitted[0].mode, 'survival');
});

test('missing or late failed tickets make public confirmation unavailable without replacing the ticket', async () => {
  for (const late of [false, true]) {
    let rejectTicket;
    let requests = 0;
    const { engine } = makeQuickEngine({ leaderboardClient: {
      startRun: () => { requests += 1; return new Promise((resolve, reject) => { rejectTicket = reject; }); },
      submit: () => assert.fail('no ticket, no public write')
    } });
    engine.start('normal');
    if (!late) { rejectTicket(new Error('offline')); await engine.pendingLeaderboardRun; }
    engine.recordRunResult();
    if (late) { rejectTicket(new Error('offline')); await engine.pendingLeaderboardRun; }
    assert.equal(engine.getSnapshot().leaderboardResult.uploadStatus, 'unavailable');
    assert.equal(engine.getSnapshot().leaderboardResult.canSubmit, false);
    assert.equal(confirm(engine, '不应提交'), null);
    assert.equal(requests, 1);
  }
});

test('blank public names stay anonymous and quick, daily and checkpoint results cannot publish', async () => {
  const { engine } = makeQuickEngine({ leaderboardClient: { startRun: async () => ticket, submit: async (entry) => receipt(entry) } });
  engine.start('normal', '之前的名字');
  await engine.pendingLeaderboardRun;
  engine.recordRunResult();
  await confirm(engine, '   ');
  assert.equal(engine.leaderboardResult.payload.name, '匿名猎手');
  engine.start('quick');
  engine.recordRunResult();
  assert.equal(confirm(engine, '短局'), null);
  engine.start('quick', undefined, { dailyChallenge: { day: '2026-09-06', ruleVersion: 'daily-v1' } });
  engine.recordRunResult();
  assert.equal(confirm(engine, '每日'), null);
  engine.start('normal');
  engine.resumeCampaignCheckpoint(engine.getCampaignCheckpoint());
  engine.recordRunResult();
  assert.equal(confirm(engine, '续玩'), null);
});
