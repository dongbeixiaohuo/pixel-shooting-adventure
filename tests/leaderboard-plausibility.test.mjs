import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunTicket, normalizeLeaderboardSubmission } from '../js/shared/leaderboard-rules.js';

function submit(overrides = {}, durationMs = 60_000) {
  const now = Date.UTC(2026, 8, 7);
  const ticket = createRunTicket({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'local-boundary-test' }, { now, runId: 'local-only' });
  return normalizeLeaderboardSubmission({
    runId: ticket.runId, challengeId: ticket.challengeId, mode: 'normal', ruleVersion: ticket.ruleVersion,
    score: 2600, level: 8, maxCombo: 47, perfectDodges: 7, ...overrides
  }, ticket, now + durationMs);
}

test('implausible dodge bonuses cannot bypass base score validation', () => {
  assert.throws(() => submit({ score: 100, level: 1, maxCombo: 0, perfectDodges: 100_000 }),
    (error) => error.statusCode === 422 && /闪避/.test(error.message));
});

test('combo count must fit the score earned by its kills', () => {
  assert.throws(() => submit({ score: 100, level: 1, maxCombo: 1000 }),
    (error) => error.statusCode === 422 && /连击/.test(error.message));
});

test('very large kill bursts are constrained by elapsed run time even with a large score', () => {
  assert.throws(() => submit({ score: 10000, level: 1, maxCombo: 500 }, 3000),
    (error) => error.statusCode === 422 && /连击/.test(error.message));
});

test('minimum progression time continues increasing beyond level 60', () => {
  assert.throws(() => submit({ level: 999 }, 60_000),
    (error) => error.statusCode === 422 && /用时/.test(error.message));
});

test('ordinary runs and generous multi-projectile dodge bursts remain accepted', () => {
  assert.equal(submit().maxCombo, 47);
  assert.equal(submit({ score: 1500, level: 3, maxCombo: 50, perfectDodges: 280 }, 3000).perfectDodges, 280);
  assert.equal(submit({ score: 1800, level: 5, maxCombo: 100 }, 20_000).maxCombo, 100,
    'a failed hidden-trial stake may remove ten percent of earned points');
});
