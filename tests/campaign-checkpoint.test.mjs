import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { normalizeCampaignCheckpoint } from '../js/game/campaign-checkpoint.js';
import { WEAPONS, WEAPON_MASTERIES } from '../js/core/weapon-system.js';

function enterSecondLevel(engine) {
  engine.start('normal', '休息猎手');
  engine.enemies = [];
  engine.advanceLevelIfClear(16);
  engine.performUpgrade('speed');
  engine.closeUpgrade();
  assert.equal(engine.level, 2);
}

test('campaign checkpoint retains the level entrance, not later damage, loot or live entities', () => {
  const { engine } = makeQuickEngine();
  enterSecondLevel(engine);
  assert.equal(typeof engine.getCampaignCheckpoint, 'function');
  const point = engine.getCampaignCheckpoint();
  assert.equal(point.level, 2);
  assert.equal(point.playerName, '休息猎手');
  assert.equal(point.upgradeLevels.speed, 2);
  assert.equal(point.gems.normal, 0);
  engine.player.health = 1;
  engine.gems.normal = 999;
  engine.score = 900;
  engine.enemyProjectiles.push({ damage: 99 });
  assert.deepEqual(engine.getCampaignCheckpoint(), point);
  point.gems.normal = 123;
  assert.equal(engine.getCampaignCheckpoint().gems.normal, 0, 'no exposed mutable snapshot');
  const serialized = JSON.stringify(point);
  for (const privateKey of ['deviceId', 'runId', 'profile', 'enemyProjectiles', 'enemies', 'attackState']) {
    assert.equal(Object.hasOwn(point, privateKey), false, `${privateKey} is not a checkpoint field`);
  }
  assert.ok(serialized.length < 32768);
});

test('campaign checkpoints restore selected time relics and remaining afterglow with legacy defaults', () => {
  const original = makeQuickEngine().engine;
  enterSecondLevel(original);
  original.timeRelicIds = ['path_fold', 'afterglow_cell'];
  original.afterglow.remainingMs = 123;
  original.unlockedWeapons.push('combat_knife');
  original.secondaryWeaponId = 'combat_knife';
  original.spawnLevel();
  const point = original.getCampaignCheckpoint();
  assert.deepEqual(point.timeRelicIds, ['path_fold', 'afterglow_cell']);
  assert.equal(point.afterglowMs, 123);
  assert.equal(point.secondaryWeaponId, 'combat_knife');

  const restored = makeQuickEngine().engine;
  assert.equal(restored.resumeCampaignCheckpoint(point), true);
  assert.deepEqual(restored.timeRelicIds, ['path_fold', 'afterglow_cell']);
  assert.equal(restored.afterglow.remainingMs, 123);
  assert.equal(restored.secondaryWeaponId, 'combat_knife');

  delete point.timeRelicIds;
  delete point.afterglowMs;
  delete point.secondaryWeaponId;
  const legacy = normalizeCampaignCheckpoint(point);
  assert.deepEqual(legacy.timeRelicIds, []);
  assert.equal(legacy.afterglowMs, 360);
  point.timeRelicIds = ['not_a_relic'];
  assert.equal(normalizeCampaignCheckpoint(point), null);
});

test('a freshly constructed engine can restore a checkpoint without any ranked ticket or result', async () => {
  const original = makeQuickEngine().engine;
  enterSecondLevel(original);
  assert.equal(typeof original.getCampaignCheckpoint, 'function');
  const point = JSON.parse(JSON.stringify(original.getCampaignCheckpoint()));
  const calls = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: () => { calls.push('ticket'); return Promise.resolve({ runId: 'wrong' }); },
    submit: () => { calls.push('submit'); return Promise.resolve({}); }
  } });
  assert.equal(typeof engine.resumeCampaignCheckpoint, 'function');
  assert.equal(engine.resumeCampaignCheckpoint(point), true);
  assert.equal(engine.state, 'playing');
  assert.equal(engine.level, 2);
  assert.equal(engine.currentPlayerName, '休息猎手');
  assert.equal(engine.progression.speed, 224);
  assert.equal(engine.player.health, 100);
  assert.equal(engine.firstUpgradeGuideShown, true);
  assert.equal(engine.playerProjectiles.length, 0);
  assert.equal(engine.enemyProjectiles.length, 0);
  assert.ok(engine.enemies.length > 0);
  assert.equal(engine.leaderboardRunStatus, 'checkpoint');
  engine.recordRunResult();
  await engine.pendingLeaderboardSubmission;
  assert.deepEqual(calls, []);
  assert.equal(engine.getSavedLeaderboard().length, 0, 'resumed results cannot mix with local ranked-v2 results');
  assert.match(engine.getResultFeedback().growth, /续玩.*不参与排名/);
  engine.restart();
  assert.equal(engine.level, 2, 'restart retries this checkpoint, not a new ranked run');
  assert.deepEqual(calls, []);
});

test('invalid or incompatible checkpoint leaves an existing run and its profile untouched', () => {
  const { engine } = makeQuickEngine();
  engine.start('quick');
  engine.skipTutorial();
  assert.equal(typeof engine.resumeCampaignCheckpoint, 'function');
  const player = engine.player;
  const profile = JSON.stringify(engine.profile);
  for (const point of [null, {}, { version: 999, level: 4 }, '{broken', 'x'.repeat(32769)]) {
    assert.equal(engine.resumeCampaignCheckpoint(point), false);
    assert.equal(engine.player, player);
    assert.equal(engine.mode, 'quick');
    assert.equal(JSON.stringify(engine.profile), profile);
  }
});

test('quick, survival, hidden trial and finished games cannot expose a campaign checkpoint', () => {
  const { engine } = makeQuickEngine();
  assert.equal(typeof engine.getCampaignCheckpoint, 'function');
  for (const mode of ['quick', 'survival']) {
    engine.start(mode);
    assert.equal(engine.getCampaignCheckpoint(), null);
  }
  engine.start('normal');
  assert.ok(engine.getCampaignCheckpoint());
  engine.runStage = 'hidden_trial';
  assert.equal(engine.getCampaignCheckpoint(), null);
  engine.runStage = 'campaign';
  engine.state = 'gameover';
  assert.equal(engine.getCampaignCheckpoint(), null);
});

test('checkpoint validation rejects unsafe values and unknown inherited inventory keys', () => {
  const original = makeQuickEngine().engine;
  enterSecondLevel(original);
  const valid = original.getCampaignCheckpoint();
  const mutations = [
    (p) => { p.version = 2; }, (p) => { p.mode = 'survival'; },
    (p) => { p.level = 56; }, (p) => { p.score = -1; },
    (p) => { p.health = 0; }, (p) => { p.health = 1000; },
    (p) => { p.worldTimeMs = NaN; }, (p) => { p.gems.normal = Infinity; },
    (p) => { p.upgradeLevels.speed = 99; }, (p) => { p.upgradeDraft = ['unknown']; },
    (p) => { p.activeWeaponId = 'constructor'; },
    (p) => { p.weaponLevels.basic_knife = 6; },
    (p) => { p.weaponLevels.prism_beam = 5; },
    (p) => { p.weaponEvolutions.basic_knife = 'wind_blade_array'; },
    (p) => { p.weaponMasteries.toString = 'overdrive'; },
    (p) => { p.weaponMasteries.constructor = 'overdrive'; },
    (p) => { p.weaponMasteries.basic_knife = 'overdrive'; },
    (p) => { p.catalysts = ['unknown']; },
    (p) => { p.skillCooldownMs = 9999; }
  ];
  for (const mutate of mutations) {
    const candidate = structuredClone(valid);
    mutate(candidate);
    assert.equal(normalizeCampaignCheckpoint(candidate), null, mutate.toString());
  }
  valid.profile = { deviceId: 'do-not-restore', settings: {} };
  valid.runId = 'do-not-restore';
  assert.equal(Object.hasOwn(normalizeCampaignCheckpoint(valid), 'profile'), false);
  assert.equal(Object.hasOwn(normalizeCampaignCheckpoint(valid), 'runId'), false);
});

test('checkpoint round trip preserves earned build, cooldown, materials and draft without live transients', () => {
  const { engine: original } = makeQuickEngine();
  enterSecondLevel(original);
  original.level = 6;
  original.score = 1700;
  original.worldTimeMs = original.time.worldTimeMs = 4820;
  original.fireClockMs = 6000;
  original.skillReadyAt = 7000;
  original.activeWeaponId = original.player.weaponId = 'combat_knife';
  original.unlockedWeapons.push('combat_knife');
  original.weaponLevels.combat_knife = 5;
  original.weaponEvolutions.combat_knife = { ...WEAPONS.combat_knife.evolutions[0] };
  original.weaponMasteries.combat_knife = { ...WEAPON_MASTERIES[0], evolutionRouteId: original.weaponEvolutions.combat_knife.id };
  original.player.health = 67.5;
  original.player.shieldCharges = 2;
  original.gems = { normal: 12, ultimate: 4, advanced: 3, shield: 2, relic: 1 };
  original.grantUpgradeDraft(6);
  original.combo.maxCombo = 21;
  original.perfectDodges = 8;
  original.buildHeat = 3;
  original.buildHighlights = [{ id: 'clip', name: '高光' }];
  original.spawnLevel();
  const point = original.getCampaignCheckpoint();
  const { engine, storage } = makeQuickEngine();
  engine.profile.unlockedWeapons.push('prism_beam');
  const profile = JSON.stringify(engine.profile);
  assert.equal(engine.resumeCampaignCheckpoint(point), true);
  assert.equal(engine.level, 6);
  assert.equal(engine.score, 1700);
  assert.equal(engine.worldTimeMs, 4820);
  assert.equal(engine.fireClockMs, 6000);
  assert.equal(engine.skillReadyAt, 7000);
  assert.equal(engine.player.health, 67.5);
  assert.equal(engine.player.shieldCharges, 2);
  assert.equal(engine.progression.shieldCharges, 2);
  assert.equal(engine.progression.weaponLevel, 5);
  assert.equal(engine.weaponEvolutions.combat_knife.id, 'silver_tempest');
  assert.equal(engine.weaponMasteries.combat_knife.id, 'overdrive');
  assert.deepEqual(engine.getWeaponDisplay(), original.getWeaponDisplay());
  assert.deepEqual(engine.gems, original.gems);
  assert.deepEqual(engine.getUpgradeDraftState(), original.getUpgradeDraftState());
  assert.equal(engine.combo.maxCombo, 21);
  assert.equal(engine.combo.count, 0, 'active streak is not a level checkpoint');
  assert.equal(engine.perfectDodges, 8);
  assert.deepEqual(engine.buildHighlights, point.buildHighlights);
  assert.ok(engine.unlockedWeapons.includes('prism_beam'), 'newer collection entries are not rolled back');
  assert.equal(JSON.stringify(engine.profile), profile, 'restoring itself never overwrites the profile');
  assert.equal(storage.getItem('prism-era-build-leaderboard-v1'), null);
  assert.equal(engine.time.pendingActionTimeMs, 0);
  engine.update(50);
  assert.equal(engine.worldTimeMs, 4820, 'returning to the tab cannot advance the restored world');
});

test('late old ranked ticket cannot re-enable ranking for a resumed checkpoint', async () => {
  let resolveTicket;
  const submissions = [];
  const { engine } = makeQuickEngine({ leaderboardClient: {
    startRun: () => new Promise((resolve) => { resolveTicket = resolve; }),
    submit: (payload) => { submissions.push(payload); return Promise.resolve({}); }
  } });
  enterSecondLevel(engine);
  const request = engine.pendingLeaderboardRun;
  engine.resumeCampaignCheckpoint(engine.getCampaignCheckpoint());
  resolveTicket({ runId: 'old-ranked-ticket', challengeId: 'week' });
  await request;
  assert.equal(engine.leaderboardRun, null);
  assert.equal(engine.leaderboardRunStatus, 'checkpoint');
  engine.recordRunResult();
  await engine.retryLeaderboardSubmission();
  assert.deepEqual(submissions, []);
  assert.equal(engine.leaderboardResult, null);
  assert.equal(engine.beginLeaderboardRun(), null);
});

test('later level entrance includes the newly earned upgrade choice and restart isolation', () => {
  const { engine } = makeQuickEngine();
  enterSecondLevel(engine);
  engine.enemies = [];
  engine.advanceLevelIfClear(1700);
  assert.equal(engine.level, 3);
  const point = engine.getCampaignCheckpoint();
  assert.equal(point.upgradeDraftCharges, 1);
  assert.equal(point.upgradeDraftLevel, 3);
  engine.resumeCampaignCheckpoint(point);
  assert.equal(engine.upgradeDraftCharges, 1);
  engine.quit();
  engine.start('quick');
  assert.equal(engine.resumedCampaign, false);
  assert.equal(engine.getCampaignCheckpoint(), null);
  engine.start('normal');
  assert.equal(engine.level, 1);
  assert.equal(engine.resumedCampaign, false);
});

test('checkpoint upgrade opportunities must be possible at the saved level', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const first = engine.getCampaignCheckpoint();
  assert.equal(normalizeCampaignCheckpoint({ ...first, upgradeDraftLevel: 55 }), null);
  assert.equal(normalizeCampaignCheckpoint({ ...first, upgradeDraftCharges: 3 }), null);
  assert.equal(normalizeCampaignCheckpoint({ ...first, upgradeLevels: { ...first.upgradeLevels, speed: 2 } }), null);
  enterSecondLevel(engine);
  const spent = engine.getCampaignCheckpoint();
  assert.equal(spent.upgradeLevels.speed, 2);
  assert.equal(normalizeCampaignCheckpoint({ ...spent, upgradeDraftCharges: 1 }), null, 'cannot spend and also retain the only earned charge');
  const capped = { ...spent, level: 5, upgradeLevels: { ...spent.upgradeLevels, speed: 4 }, upgradeDraft: ['speed'] };
  assert.equal(normalizeCampaignCheckpoint(capped), null);
  assert.ok(normalizeCampaignCheckpoint({ ...capped, upgradeDraft: ['health'] }));
});

test('an empty checkpoint name restores the ordinary anonymous default', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const point = engine.getCampaignCheckpoint();
  for (const playerName of ['', '   ']) {
    assert.equal(normalizeCampaignCheckpoint({ ...point, playerName }).playerName, '匿名猎手');
  }
});

test('all 55 real campaign entrance transitions stay serializable as regular upgrades reach their caps', () => {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  for (let level = 1; level <= 55; level += 1) {
    assert.equal(engine.level, level);
    const point = engine.getCampaignCheckpoint();
    assert.ok(point, `level ${level} entrance must remain valid`);
    assert.deepEqual(normalizeCampaignCheckpoint(JSON.stringify(point)), point);
    if (level === 55) break;
    engine.gems = { normal: 1000, ultimate: 1000, advanced: 1000, shield: 1000, relic: 0 };
    if (engine.upgradeDraftCharges > 0 && engine.upgradeDraft.length) engine.performUpgrade(engine.upgradeDraft[0]);
    if (engine.supplyAltars.length) {
      const altar = engine.supplyAltars[1];
      engine.playerProjectiles.push({ supplyChoice: true, x: altar.x + 20, y: altar.y + 20, width: 6, height: 6,
        damage: 1, pierceLeft: 1, hitTimes: new Map() });
      engine.handlePlayerProjectiles();
    }
    // Enemy deaths and currency are fixtures; altar choices and wave transitions still use the real flow.
    for (let room = 0; room < 3 && engine.level === level; room += 1) {
      engine.enemies = [];
      engine.boss = null;
      engine.advanceLevelIfClear(3000);
      if (engine.firstUpgradeGuideOpen) {
        engine.performUpgrade('speed');
        engine.closeUpgrade();
      }
    }
  }
  assert.ok(Object.values(engine.getCampaignCheckpoint().upgradeLevels).every((level) => level === 4));
});
