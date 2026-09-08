import test from 'node:test';
import assert from 'node:assert/strict';

import { getWeaponStats } from '../js/core/weapon-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { createUiControllerFixture } from './helpers/ui-controller-fixture.mjs';
import {
  LONG_TERM_CHALLENGES,
  claimLongTermChallenge,
  createLongTermProgress,
  getLongTermChallengeState,
  getResonanceBonuses,
  getResonanceInvestment,
  investResonance,
  recordLongTermRun
} from '../js/game/long-term-challenge-system.js';

test('long-term challenge track contains repeat-session campaign rift survival dodge and combo goals', () => {
  assert.ok(LONG_TERM_CHALLENGES.length >= 10);
  assert.deepEqual(new Set(LONG_TERM_CHALLENGES.map((challenge) => challenge.metric)), new Set([
    'runs',
    'campaignClears',
    'hiddenClears',
    'survivalBestLevel',
    'totalPerfectDodges',
    'bestCombo'
  ]));
  assert.equal(new Set(LONG_TERM_CHALLENGES.map((challenge) => challenge.id)).size, LONG_TERM_CHALLENGES.length);
});

test('run progress accumulates once per recorded result and exposes claimable milestones', () => {
  const profile = profileFixture();
  recordLongTermRun(profile, {
    mode: 'survival',
    level: 24,
    maxCombo: 58,
    perfectDodges: 31
  });
  recordLongTermRun(profile, {
    mode: 'normal',
    level: 55,
    maxCombo: 22,
    perfectDodges: 21
  });

  assert.deepEqual(profile.longTerm, {
    runs: 2,
    survivalBestLevel: 24,
    totalPerfectDodges: 52,
    bestCombo: 58,
    resonanceCores: 0,
    claimedChallenges: []
  });
  const state = getLongTermChallengeState(profile);
  assert.ok(state.challenges.some((challenge) => challenge.id === 'survival-20' && challenge.claimable));
  assert.ok(state.challenges.some((challenge) => challenge.id === 'dodges-50' && challenge.claimable));
  assert.ok(state.challenges.some((challenge) => challenge.id === 'combo-50' && challenge.claimable));
});

test('challenge rewards can be claimed exactly once and become resonance cores', () => {
  const profile = profileFixture();
  profile.longTerm.runs = 3;

  const first = claimLongTermChallenge(profile, 'runs-3');
  const replay = claimLongTermChallenge(profile, 'runs-3');

  assert.equal(first.ok, true);
  assert.equal(first.reward, 1);
  assert.equal(profile.longTerm.resonanceCores, 1);
  assert.deepEqual(profile.longTerm.claimedChallenges, ['runs-3']);
  assert.deepEqual(replay, { ok: false, reason: 'claimed' });
});

test('players choose which unlocked weapon receives an escalating bounded resonance investment', () => {
  const profile = profileFixture();
  profile.unlockedWeapons.push('pulse_rifle');
  profile.longTerm.resonanceCores = 8;

  assert.deepEqual(getResonanceInvestment(profile, 'pulse_rifle'), {
    points: 0,
    effectivePoints: 0,
    cost: 1,
    canInvest: true,
    maxed: false,
    bonuses: getResonanceBonuses(0)
  });
  assert.equal(investResonance(profile, 'pulse_rifle').ok, true);
  assert.equal(investResonance(profile, 'pulse_rifle').ok, true);
  assert.equal(investResonance(profile, 'pulse_rifle').ok, true);
  assert.equal(profile.resonance.pulse_rifle, 3);
  assert.equal(profile.longTerm.resonanceCores, 5);
  assert.equal(getResonanceInvestment(profile, 'pulse_rifle').cost, 2);
  assert.deepEqual(investResonance(profile, 'prism_beam'), { ok: false, reason: 'locked' });

  profile.resonance.pulse_rifle = 10;
  assert.deepEqual(investResonance(profile, 'pulse_rifle'), { ok: false, reason: 'maxed' });
});

test('resonance changes real weapon output but remains capped at ten effective points', () => {
  const baseline = getWeaponStats('pulse_rifle', 5);
  const ten = getResonanceBonuses(10);
  const overflow = getResonanceBonuses(99);
  const resonant = getWeaponStats('pulse_rifle', 5, ten.modifiers);

  assert.ok(resonant.damage > baseline.damage);
  assert.ok(resonant.cooldownMs < baseline.cooldownMs);
  assert.ok(resonant.projectileSpeed > baseline.projectileSpeed);
  assert.deepEqual(overflow, ten);
  assert.ok(ten.damagePercent <= 15);
  assert.ok(ten.cooldownPercent <= 8);
});

test('legacy profiles receive safe long-term defaults', () => {
  assert.deepEqual(createLongTermProgress({}), {
    runs: 0,
    survivalBestLevel: 0,
    totalPerfectDodges: 0,
    bestCombo: 0,
    resonanceCores: 0,
    claimedChallenges: []
  });
});

test('long-term challenge UI distinguishes progress claimable and claimed rewards', () => {
  const ui = createUiControllerFixture();
  ui.refs = {
    longTermCoreCount: { textContent: '' },
    longTermChallenges: { innerHTML: '' }
  };

  ui.updateLongTermChallenges({
    resonanceCores: 4,
    challenges: [
      { id: 'runs-3', name: '再启协议', summary: '完成 3 局', current: 3, target: 3, progress: 1, reward: 1, complete: true, claimable: true, claimed: false },
      { id: 'runs-10', name: '惯性猎手', summary: '完成 10 局', current: 3, target: 10, progress: 0.3, reward: 2, complete: false, claimable: false, claimed: false },
      { id: 'combo-50', name: '链式回响', summary: '达到 50 连击', current: 50, target: 50, progress: 1, reward: 2, complete: true, claimable: false, claimed: true }
    ]
  });

  assert.equal(ui.refs.longTermCoreCount.textContent, 4);
  assert.match(ui.refs.longTermChallenges.innerHTML, /data-state="claimable"/);
  assert.match(ui.refs.longTermChallenges.innerHTML, /data-challenge-claim="runs-3"/);
  assert.match(ui.refs.longTermChallenges.innerHTML, /--challenge-progress: 30%/);
  assert.match(ui.refs.longTermChallenges.innerHTML, /data-state="claimed"/);
  assert.match(ui.refs.longTermChallenges.innerHTML, /已领取/);
});

test('game engine records one long-term result, claims a reward, and invests it into combat stats', () => {
  const { engine } = makeEngine();
  engine.start('survival', '长期猎手');
  engine.level = 22;
  engine.score = 2400;
  engine.combo.maxCombo = 54;
  engine.perfectDodges = 50;

  engine.recordRunResult();
  engine.recordRunResult();

  assert.equal(engine.profile.longTerm.runs, 1);
  assert.equal(engine.profile.longTerm.survivalBestLevel, 22);
  assert.equal(engine.profile.longTerm.totalPerfectDodges, 50);
  assert.equal(engine.claimLongTermChallenge('survival-20').ok, true);
  assert.equal(engine.profile.longTerm.resonanceCores, 2);

  const baseline = getWeaponStats('basic_knife', 1);
  assert.equal(engine.investWeaponResonance('basic_knife').ok, true);
  const resonant = engine.getActiveWeaponStats();
  assert.ok(resonant.damage >= baseline.damage);
  assert.ok(resonant.cooldownMs < baseline.cooldownMs);
});

test('game engine attaches the server run ticket to the finished public score', async () => {
  let startedRun = null;
  let submittedEntry = null;
  const leaderboardClient = {
    async startRun(run) {
      startedRun = run;
      return {
        runId: 'run-engine-1',
        challengeId: 'WEEKLY-2026-08-03',
        issuedAt: 1000
      };
    },
    async submit(entry) {
      submittedEntry = entry;
      return { entries: [{ ...entry, buildCode: 'PRISM-1234ABCD' }] };
    }
  };
  const { engine } = makeEngine({ leaderboardClient });
  engine.start('normal', '公网猎手');
  await engine.pendingLeaderboardRun;
  engine.level = 8;
  engine.score = 3200;
  engine.recordRunResult();
  engine.confirmLeaderboardSubmission({ name: '公网猎手', resultId: engine.leaderboardResult.id });
  await engine.pendingLeaderboardSubmission;

  assert.equal(startedRun.mode, 'normal');
  assert.match(startedRun.deviceId, /^device-/);
  assert.equal(submittedEntry.runId, 'run-engine-1');
  assert.equal(submittedEntry.challengeId, 'WEEKLY-2026-08-03');
  assert.equal(submittedEntry.name, '公网猎手');
});

function profileFixture() {
  return {
    unlockedWeapons: ['basic_knife'],
    resonance: {},
    campaign: { completions: 0 },
    hiddenTrial: { clears: 0 },
    longTerm: createLongTermProgress({})
  };
}

function makeEngine(options = {}) {
  globalThis.window ??= {
    addEventListener() {},
    removeEventListener() {}
  };
  const engine = new GameEngine({
    width: 800,
    height: 600,
    getContext: () => ({ imageSmoothingEnabled: false })
  }, createUiSpy(), {
    storage: createMemoryStorage(),
    random: () => 0.5,
    leaderboardClient: options.leaderboardClient,
    audio: {
      activate() {},
      setMusicEnabled() {},
      setMusicPaused() {},
      setMusic() {},
      playClear() {},
      playBossEnter() {},
      playHighlight() {}
    }
  });
  return { engine };
}

function createUiSpy() {
  return {
    showMenu() {},
    showGameOver() {},
    showPause() {},
    showUpgrade() {},
    showArmory() {},
    showDiagnostics() {},
    showFinale() {},
    updateHud() {},
    updateDiagnostics() {},
    updateUpgradeOptions() {},
    updateStartLeaderboard() {},
    updateLongTermChallenges() {}
  };
}

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    }
  };
}
