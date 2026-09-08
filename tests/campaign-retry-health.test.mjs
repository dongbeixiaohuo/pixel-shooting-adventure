import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const KEY = 'prism-era-campaign-checkpoint-v1';

function checkpoint(health = 1.116666666666651) {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const point = engine.getCampaignCheckpoint();
  return { ...point, level: 35, health, upgradeLevels: { ...point.upgradeLevels, health: 4 } };
}

function die(engine) {
  // Construct only the fatal collider; use the real damage, result and restart paths.
  engine.player.invulnerableMs = 0;
  engine.player.shieldCharges = 0;
  engine.enemies = [];
  engine.boss = null;
  engine.enemyProjectiles = [{ owner: 'enemy', x: engine.player.x, y: engine.player.y,
    width: 8, height: 8, damage: engine.player.maxHealth + 1 }];
  engine.handleEnemyDamage();
  assert.equal(engine.state, 'gameover');
  assert.equal(engine.player.health, 0);
}

test('campaign death retry floors health at half the restored maximum without lowering healthier entrances', () => {
  for (const health of [1.116666666666651, 80, 113.75, 160]) {
    const { engine } = makeQuickEngine();
    const point = checkpoint(health);
    assert.equal(engine.resumeCampaignCheckpoint(point), true);
    assert.equal(engine.player.health, health, 'ordinary checkpoint restore remains exact');
    for (let retry = 0; retry < 2; retry += 1) {
      die(engine);
      assert.equal(engine.restart(), true);
      assert.equal(engine.player.maxHealth, 160);
      assert.equal(engine.player.health, Math.max(health, 80));
      assert.equal(engine.progression.health, engine.player.health);
      assert.equal(engine.player.invulnerableMs, 650, 'existing entrance protection is unchanged');
      assert.equal(engine.level, 35);
      assert.equal(engine.resumedCampaign, true);
      assert.equal(engine.leaderboardRunStatus, 'checkpoint');
      assert.equal(engine.getCampaignCheckpoint().health, health, 'the original entrance is not healed');
      assert.equal(point.health, health, 'the caller snapshot stays immutable');
    }
  }
});

test('death recovery does not rewrite saved entrance health or grant healing to menu continuation or active retries', () => {
  const { engine, storage, values } = makeQuickEngine();
  const point = checkpoint();
  values.set(KEY, JSON.stringify(point));
  assert.equal(engine.resumeSavedCampaign(), true);
  for (const paused of [false, true]) {
    engine.paused = paused;
    engine.restart();
    assert.equal(engine.player.health, point.health, 'keyboard and pause retries restore the original health');
  }
  die(engine);
  engine.restart();
  assert.equal(engine.player.health, 80);
  assert.equal(JSON.parse(values.get(KEY)).health, point.health);
  engine.quit();
  const fresh = makeQuickEngine({ storage }).engine;
  assert.equal(fresh.resumeSavedCampaign(), true);
  assert.equal(fresh.player.health, point.health, 'a new page restores the saved health, not the death recovery');
  assert.equal(fresh.progression.health, point.health);
  assert.equal(JSON.parse(values.get(KEY)).health, point.health);
});

test('retrying a ranked campaign death becomes nonranked without changing the original result or requesting another ticket', async () => {
  const calls = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun() { calls.push('ticket'); return Promise.resolve({ runId: 'original-ranked-ticket' }); },
    submit() { calls.push('submit'); return Promise.resolve({}); }
  } });
  engine.startCampaign();
  await engine.pendingLeaderboardRun;
  engine.player.health = engine.progression.health = 3;
  engine.spawnLevel();
  die(engine);
  const rankedResult = structuredClone(engine.getSavedLeaderboard());
  assert.equal(rankedResult.length, 1);
  assert.equal(engine.resumedCampaign, false, 'the original result remains a ranked first attempt');
  engine.restart();
  assert.equal(engine.player.health, 50);
  assert.equal(engine.leaderboardRunStatus, 'checkpoint');
  assert.equal(engine.leaderboardRun, null);
  die(engine);
  await engine.retryLeaderboardSubmission();
  assert.deepEqual(engine.getSavedLeaderboard(), rankedResult);
  assert.deepEqual(calls, ['ticket']);
});

test('only a campaign checkpoint death offers the recovery hint, preserving the actual counterplay advice', () => {
  const { engine, ui } = makeQuickEngine();
  engine.resumeCampaignCheckpoint(checkpoint());
  assert.doesNotMatch(engine.getResultFeedback().hint, /50%/);
  die(engine);
  const feedback = ui.last.showGameOver[3];
  assert.ok(engine.deathFeedback.hint);
  assert.ok(feedback.hint.includes(engine.deathFeedback.hint));
  assert.match(feedback.hint, /重试.*至少.*50%.*生命/);
  engine.restart();
  assert.match(engine.message, /50%/);
  assert.doesNotMatch(engine.getResultFeedback().hint, /50%/);
});

test('quick, survival, ordinary new runs and hidden trial deaths do not inherit checkpoint recovery', () => {
  for (const mode of ['quick', 'survival', 'normal', 'hidden']) {
    const { engine, ui } = makeQuickEngine();
    if (mode === 'hidden') {
      engine.resumeCampaignCheckpoint(checkpoint());
      engine.runStage = 'hidden_trial';
      engine.spawnLevel();
    } else {
      engine.start(mode);
      if (mode === 'quick') engine.skipTutorial();
    }
    die(engine);
    assert.doesNotMatch(ui.last.showGameOver[3].hint, /50%/);
    engine.restart();
    assert.equal(engine.player.health, 100, `${mode} starts a fresh run with its existing full health`);
    assert.equal(engine.resumedCampaign, false);
  }
});
