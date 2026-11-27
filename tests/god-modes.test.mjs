import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { saveTestPreference } from '../js/game/test-modes.js';
import { CAMPAIGN_FINAL_LEVEL, HIDDEN_TRIAL_STAGE_COUNT } from '../js/game/hidden-trial-system.js';

const PROFILE = 'prism-era-collection-profile-v1';
const SAVE = 'prism-era-campaign-checkpoint-v1';

test('test preference saves reject silent write failures', () => {
  const raw = JSON.stringify({ settings: { musicEnabled: true } });
  assert.equal(saveTestPreference({ getItem: () => raw, setItem() {} }, PROFILE, 'musicEnabled', false, ['musicEnabled']), false);
});

test('test console never steals upgrade, loot or result modal focus', () => {
  const { engine } = create();
  engine.start('normal');
  for (const flag of ['upgradeOpen', 'armoryOpen', 'firstUpgradeGuideOpen']) {
    engine[flag] = true;
    assert.equal(engine.openTestConsole(), false, flag);
    engine[flag] = false;
  }
  engine.state = 'gameover';
  assert.equal(engine.openTestConsole(), false);
  engine.state = 'finale';
  assert.equal(engine.openTestConsole(), false);
});
const create = (options = {}) => makeQuickEngine({ loadCrownAssets: async () => ({ ready: true }), ...options });
async function code(engine, value) {
  assert.equal(engine.openTestConsole?.(), true, 'the native test console can open');
  return engine.submitTestCode(value);
}

test('codes are independent, normalized, reversible and never use infinite HP', async () => {
  const { engine } = create();
  engine.start('normal');
  engine.player.health = 1;
  await code(engine, ' iddqd ');
  assert.equal(engine.player.health, engine.player.maxHealth);
  assert.equal(engine.player.godMode, true);
  await code(engine, 'IDKFA');
  assert.equal(engine.testModes.crown, true);
  assert.equal(engine.player.godMode, true);
  await code(engine, 'IDDQD');
  assert.equal(engine.player.godMode, false);
  assert.equal(engine.testModes.crown, true);
  await code(engine, 'IDKFA');
  assert.equal(engine.testModes.crown, false);
  assert.equal(engine.testModes.tainted, true);
  assert.equal(Number.isFinite(engine.player.health), true);
  const before = engine.testModes.getView();
  await code(engine, 'wrong');
  await code(engine, '');
  assert.deepEqual(engine.testModes.getView(), before);
  engine.closeTestConsole();
  assert.equal(engine.paused, true);
});

test('god health consumes attacks, not shields, with bounded hit feedback; off is mortal', async () => {
  let hits = 0;
  const { engine } = create({ audio: { playPlayerHit() { hits++; } } });
  engine.start('normal');
  await code(engine, 'IDDQD');
  engine.player.invulnerableMs = 0;
  engine.player.shieldCharges = engine.progression.shieldCharges = 2;
  engine.enemies = [];
  engine.boss = null;
  const attack = () => {
    engine.enemyProjectiles.push({ x: engine.player.x, y: engine.player.y, width: 8, height: 8, damage: 10000 });
    engine.handleEnemyDamage();
  };
  attack(); attack();
  assert.equal(engine.enemyProjectiles.length, 0);
  assert.equal(engine.player.health, 100);
  assert.equal(engine.player.shieldCharges, 2);
  assert.equal(hits, 1);
  engine.updateTimers(500);
  attack();
  assert.equal(hits, 2);
  await code(engine, 'IDDQD');
  engine.player.shieldCharges = 0;
  attack();
  assert.equal(engine.state, 'gameover');
  assert.equal(engine.getSavedLeaderboard().length, 0);
});

test('armed codes that are both off before start do not taint; starting enabled skips tickets', async () => {
  let tickets = 0;
  const { engine } = create({ leaderboardClient: { startRun() { tickets++; return Promise.resolve({ runId: 'ticket' }); } } });
  await code(engine, 'IDDQD'); await code(engine, 'IDDQD');
  engine.start('normal');
  assert.equal(engine.testModes.tainted, false);
  assert.equal(tickets, 1);
  engine.quit();
  await code(engine, 'IDDQD');
  engine.start('normal');
  assert.equal(engine.testModes.tainted, true);
  assert.equal(engine.player.godMode, true);
  assert.equal(tickets, 1);
  engine.quit();
  assert.equal(engine.testModes.god, false);
  assert.equal(engine.testModes.crown, false);
});

test('late run tickets cannot restore eligibility after enabling a mode', async () => {
  let resolve;
  const { engine } = create({ leaderboardClient: { startRun: () => new Promise(r => { resolve = r; }) } });
  engine.start('normal');
  const pending = engine.pendingLeaderboardRun;
  await code(engine, 'IDDQD');
  resolve({ runId: 'late', challengeId: 'week' });
  await pending;
  assert.equal(engine.leaderboardRun, null);
  assert.equal(engine.leaderboardRunStatus, 'test');
  engine.score = 999999;
  engine.recordRunResult();
  assert.equal(engine.leaderboardResult, null);
});

test('test results, tutorial and collection writes do not change normal storage in any mode', async () => {
  for (const mode of ['quick', 'normal', 'survival']) {
    const { engine, values } = create();
    engine.start(mode);
    await code(engine, 'IDDQD');
    const saved = [...values];
    engine.skipTutorial();
    engine.score = 8888;
    engine.profile.campaign.completions = 10;
    engine.unlockedWeapons.push('chrono_cannon');
    engine.persistCollectionProfile();
    engine.recordRunResult(); engine.recordRunResult();
    engine.saveQuickProgress(); engine.refreshKeepsakes();
    assert.deepEqual([...values], saved, mode);
    engine.quit();
    assert.equal(engine.profile.campaign.completions, 0);
    assert.equal(engine.unlockedWeapons.includes('chrono_cannon'), false);
  }
});

test('checkpoint retries retain test origin without touching the normal save', async () => {
  const { engine, values } = create();
  engine.startCampaign();
  const normalSave = values.get(SAVE);
  await code(engine, 'IDDQD');
  engine.level = 2;
  engine.spawnLevel();
  const point = engine.getCampaignCheckpoint();
  assert.equal(point.testOnly, true);
  assert.equal(engine.retryCampaignSave(), false);
  assert.equal(values.get(SAVE), normalSave);
  engine.restart();
  assert.equal(engine.testModes.tainted, true);
  assert.equal(engine.testModes.god, false);
  assert.equal(values.get(SAVE), normalSave);
  engine.quit();
  engine.resumeCampaignCheckpoint(point);
  assert.equal(engine.testModes.tainted, true);
});

test('preferences merge only changed fields into current storage, never a test profile or stale tab', async () => {
  const { engine, values } = create();
  engine.start('normal');
  await code(engine, 'IDDQD');
  engine.profile.campaign.completions = 999;
  values.set(PROFILE, JSON.stringify({ campaign: { completions: 7 }, settings: { musicEnabled: true, oneHandEnabled: true } }));
  engine.setMusicEnabled(false);
  const saved = JSON.parse(values.get(PROFILE));
  assert.equal(saved.campaign.completions, 7);
  assert.equal(saved.settings.musicEnabled, false);
  assert.equal(saved.settings.oneHandEnabled, true);
  values.set(PROFILE, '{broken');
  engine.setOneHandEnabled(false);
  assert.equal(values.get(PROFILE), '{broken', 'unreadable profile is not overwritten');
});

test('closing or quitting during image load cancels activation; failed loads leave equipment intact', async () => {
  for (const cancel of ['closeTestConsole', 'quit']) {
    let resolve;
    const { engine } = create({ loadCrownAssets: () => new Promise(r => { resolve = r; }) });
    engine.start('normal');
    engine.openTestConsole();
    const pending = engine.submitTestCode('IDKFA');
    engine[cancel]();
    resolve({ ready: true });
    await pending;
    assert.equal(engine.testModes.crown, false);
    assert.equal(engine.testModes.tainted, false);
    assert.equal(engine.activeWeaponId, 'basic_knife');
  }
  let fail = true;
  const { engine } = create({ loadCrownAssets: async () => {
    if (fail) throw new Error('offline');
    return { ready: true };
  } });
  engine.start('normal');
  assert.equal(await code(engine, 'IDKFA'), false);
  assert.equal(engine.testModes.crown, false);
  assert.equal(engine.testModes.tainted, false);
  assert.equal(engine.activeWeaponId, 'basic_knife');
  fail = false;
  assert.equal(await code(engine, 'IDKFA'), true);
});

test('only a newly pressed crown volley can choose a campaign supply altar', async () => {
  const { engine } = create();
  engine.start('normal');
  await code(engine, 'IDKFA');
  engine.level = 3;
  engine.spawnLevel();
  engine.player.x = 180;
  engine.player.y = 244;
  engine.input.setVirtualButton('Space', true);
  engine.input.endFrame(); // Already holding fire when the room opens.
  const step = () => { engine.update(1000 / 60); engine.input.endFrame(); };
  for (let frame = 0; frame < 150; frame++) step();
  assert.equal(engine.supplyAltars.length, 3);
  engine.input.setVirtualButton('Space', false);
  step();
  for (let frame = 0; frame < 240 && engine.supplyAltars.length; frame++) {
    engine.input.setVirtualButton('Space', frame % 2 === 0);
    step();
  }
  assert.equal(engine.supplyAltars.length, 0);
});

test('crown alone remains mortal and charges one action for a volley, preserving normal equipment', async () => {
  const { engine } = create();
  engine.start('normal');
  const original = engine.activeWeaponId;
  await code(engine, 'IDKFA');
  assert.equal(engine.player.godMode, false);
  const actions = [], queue = engine.queueAction.bind(engine);
  engine.queueAction = action => { actions.push(action); return queue(action); };
  engine.fireFinalCrown();
  engine.fireFinalCrown();
  engine.crownSystem.update(180, { player: engine.player, targets: [], projectiles: engine.playerProjectiles });
  assert.deepEqual(actions, ['shoot']);
  assert.equal(engine.playerProjectiles.length, 6);
  assert.ok(engine.playerProjectiles.every(p => p.damage === 300));
  engine.switchWeapon(); engine.useWeaponSkill();
  assert.equal(engine.activeWeaponId, original);
  engine.enemies = []; engine.boss = null;
  engine.player.invulnerableMs = 0; engine.player.shieldCharges = 0;
  engine.enemyProjectiles.push({ x: engine.player.x, y: engine.player.y, width: 8, height: 8, damage: 7 });
  engine.handleEnemyDamage();
  assert.equal(engine.player.health, 93);
  await code(engine, 'IDKFA');
  assert.equal(engine.activeWeaponId, original);
  assert.equal(engine.crownSystem.pending.length, 0);
  assert.equal(engine.playerProjectiles.length, 0);
});

test('test daily results explicitly say unsaved, not storage failure, without writing a record', async () => {
  const { engine, ui, values } = create();
  await code(engine, 'IDDQD');
  engine.start('quick', 'Tester', { dailyChallenge: { day: '2026-09-08', ruleVersion: 'daily-v2' } });
  assert.ok(engine.quickRun.challenge);
  const before = [...values];
  engine.score = 99999;
  engine.finishQuickRun(true);
  assert.deepEqual([...values], before);
  assert.match(ui.last.showGameOver[1], /测试局.*不保存/);
  assert.doesNotMatch(ui.last.showGameOver[1], /保存失败|已保存/);
});

test('test finales and hidden rewards remain in memory, preserve the normal checkpoint and clear attacks', async () => {
  const { engine, ui, values } = create();
  engine.startCampaign();
  await code(engine, 'IDKFA');
  const before = [...values];
  engine.level = CAMPAIGN_FINAL_LEVEL;
  engine.fireFinalCrown();
  assert.equal(engine.completeCampaign(), true);
  assert.equal(engine.crownSystem.pending.length, 0);
  assert.deepEqual([...values], before);
  assert.equal(engine.getCampaignSaveView().testOnly, true);
  assert.equal(engine.getCampaignSaveView().canRetry, false);
  assert.match(ui.last.showFinale[1].reward, /测试局.*不保存/);
  engine.hiddenRift.opened = true;
  assert.equal(engine.enterHiddenTrial(), true);
  engine.hiddenTrialRun.stage = HIDDEN_TRIAL_STAGE_COUNT;
  assert.equal(engine.completeHiddenTrial(), true);
  assert.equal(engine.profile.hiddenTrial.clears, 1);
  assert.match(ui.last.showFinale[1].reward, /测试局.*不保存/);
  assert.deepEqual([...values], before);
  engine.finishFinale();
  assert.equal(engine.profile.hiddenTrial.clears, 0);
  assert.deepEqual([...values], before);
});

test('an older confirmed normal result submission is not rewritten or cancelled by a later test run', async () => {
  let resolveTicket;
  const submitted = [];
  const { engine } = create({ leaderboardClient: {
    startRun: () => new Promise(resolve => { resolveTicket = resolve; }),
    submit: async payload => { submitted.push(payload); return { entries: [] }; }
  } });
  engine.start('normal', 'Normal'); engine.score = 123; engine.recordRunResult();
  const pending = engine.confirmLeaderboardSubmission({ name: 'Normal', resultId: engine.leaderboardResult.id });
  engine.quit(); await code(engine, 'IDDQD'); engine.start('normal', 'Tester');
  engine.score = 99999;
  resolveTicket({ runId: 'normal-ticket', challengeId: 'normal-week' });
  await pending;
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].score, 123);
  assert.equal(submitted[0].name, 'Normal');
  assert.equal(submitted[0].runId, 'normal-ticket');
  assert.equal(engine.leaderboardRunStatus, 'test');
});
