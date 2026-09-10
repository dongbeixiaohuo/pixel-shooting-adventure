import test from 'node:test';
import assert from 'node:assert/strict';
import { runCampaignInputAudit } from '../scripts/campaign-input-audit.mjs';

test('a bounded input diagnostic reports incomplete instead of claiming a short sample is a campaign clear', () => {
  const result = runCampaignInputAudit({ maxSeconds: 2, maxRetries: 0 });
  assert.equal(result.terminal, 'time_limit');
  assert.equal(result.completedCampaign, false);
  assert.equal(result.completedHiddenTrial, false);
  assert.deepEqual(result.enteredLevels, [1]);
  assert.equal(result.events[0].health, 100);
  assert.equal(result.events[0].score, 0);
  assert.ok(result.final.attacks > 0, 'the real input/update path fired attacks');
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.unexpectedRequests, []);
});

test('continuous combat reaches successive saved entrances and real death retries only the earned checkpoint', () => {
  const result = runCampaignInputAudit({ seed: 3501, maxSeconds: 200, maxRetries: 1 });
  assert.equal(result.terminal, 'death');
  assert.equal(result.completedCampaign, false);
  assert.ok(result.enteredLevels.length >= 6, 'real first Boss and early campaign transitions were exercised');
  assert.deepEqual(result.enteredLevels, Array.from({ length: result.enteredLevels.length }, (_, index) => index + 1));
  assert.equal(result.retries, 1);
  const retry = result.events.find((event) => event.type === 'checkpoint_retry');
  const death = result.events.find((event) => event.type === 'death');
  assert.equal(retry.level, death.level);
  assert.equal(retry.checkpoint.level, death.level);
  assert.equal(retry.checkpoint.error, null);
  assert.ok(retry.health >= retry.maxHealth * 0.5, 'the engine applies its death-only recovery, not an audit health injection');
  assert.ok(result.events.some((event) => event.type === 'first_upgrade_confirmed'));
  assert.ok(result.events.some((event) => event.type === 'loot_reveal'));
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.unexpectedRequests, []);
});

test('the diagnostic restores global scheduling, randomness and network even when reporting throws', () => {
  const original = { random: Math.random, raf: globalThis.requestAnimationFrame, fetch: globalThis.fetch };
  assert.throws(() => runCampaignInputAudit({ onEvent() { throw new Error('reporting-failed'); } }), /reporting-failed/);
  assert.equal(Math.random, original.random);
  assert.equal(globalThis.requestAnimationFrame, original.raf);
  assert.equal(globalThis.fetch, original.fetch);
});

test('invalid diagnostic bounds fail before changing global state', () => {
  const random = Math.random;
  for (const options of [{ seed: 0 }, { seed: NaN }, { maxSeconds: Infinity }, { maxSeconds: 0 }, { maxRetries: -1 }, { maxRetries: 100 }]) {
    assert.throws(() => runCampaignInputAudit(options));
  }
  assert.equal(Math.random, random);
});
