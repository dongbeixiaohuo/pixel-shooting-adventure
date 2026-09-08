import test from 'node:test';
import assert from 'node:assert/strict';

import { getWeaponStats, WEAPONS } from '../js/core/weapon-system.js';
import { GameEngine } from '../js/game/game-engine.js';
import { updateBoss } from '../js/game/enemy-ai-system.js';
import {
  CAMPAIGN_COMPLETION_SCORE_BONUS,
  HIDDEN_TRIAL_SCORE_BONUS,
  HIDDEN_TRIAL_STAGE_COUNT,
  buildHiddenTrialStage,
  calculateHiddenTrialStake
} from '../js/game/hidden-trial-system.js';
import { CAMPAIGN_ENDING, HIDDEN_TRIAL_ENDING } from '../js/game/narrative-data.js';
import { createUiControllerFixture } from './helpers/ui-controller-fixture.mjs';

test('campaign finale content defines a complete normal and hidden ending', () => {
  assert.ok(CAMPAIGN_ENDING.lines.length >= 3);
  assert.ok(HIDDEN_TRIAL_ENDING.lines.length >= 3);
  assert.notEqual(CAMPAIGN_ENDING.title, HIDDEN_TRIAL_ENDING.title);
});

test('normal campaign ends at level 55 without spawning level 56', () => {
  const { engine, ui } = makeEngine();
  engine.start('normal', '终局测试');
  engine.level = 55;
  engine.score = 9000;
  engine.enemies = [];
  engine.boss = null;
  let spawned = 0;
  engine.spawnLevel = () => { spawned += 1; };

  engine.advanceLevelIfClear(5000);

  assert.equal(engine.state, 'finale');
  assert.equal(engine.runStage, 'campaign_victory');
  assert.equal(engine.level, 55);
  assert.equal(spawned, 0);
  assert.equal(engine.score, 9000 + CAMPAIGN_COMPLETION_SCORE_BONUS);
  assert.equal(engine.profile.campaign.completions, 1);
  assert.equal(engine.runRecorded, false, 'the score remains open while the player decides on the trial');
  assert.equal(ui.lastFinale.visible, true);
  assert.equal(ui.lastFinale.view.outcome, 'campaign');

  engine.advanceLevelIfClear(5000);
  assert.equal(engine.profile.campaign.completions, 1, 'the finale reward must be idempotent');
});

test('survival mode remains endless after level 55', () => {
  const { engine } = makeEngine();
  engine.start('survival', '无尽测试');
  engine.level = 55;
  engine.enemies = [];
  engine.boss = null;
  let spawned = 0;
  engine.spawnLevel = () => { spawned += 1; };

  engine.advanceLevelIfClear(5000);

  assert.equal(engine.state, 'playing');
  assert.equal(engine.runStage, 'campaign');
  assert.equal(engine.level, 56);
  assert.equal(spawned, 1);
  assert.equal(engine.profile.campaign.completions, 0);
});

test('hidden trial stays locked until the persistent rift is open', () => {
  const { engine } = makeEngine();
  engine.start('normal', '门槛测试');
  engine.state = 'finale';
  engine.runStage = 'campaign_victory';
  engine.hiddenRift = {
    opened: false,
    progress: 2,
    requiredRelics: 3,
    pity: 0,
    rarePityLimit: 4,
    openedAtLevel: null
  };
  engine.score = 6000;

  assert.equal(engine.enterHiddenTrial(), false);
  assert.equal(engine.state, 'finale');
  assert.equal(engine.score, 6000);
  assert.equal(engine.profile.hiddenTrial.attempts, 0);
});

test('campaign victory flows through all hidden trial stages and grants the hidden ending', () => {
  const { engine, ui, storage } = makeEngine();
  engine.start('normal', '裂隙测试');
  engine.level = 55;
  engine.score = 10000;
  engine.enemies = [];
  engine.boss = null;
  engine.hiddenRift = {
    opened: true,
    progress: 3,
    requiredRelics: 3,
    pity: 0,
    rarePityLimit: 4,
    openedAtLevel: 40
  };

  engine.advanceLevelIfClear(5000);

  const campaignScore = 10000 + CAMPAIGN_COMPLETION_SCORE_BONUS;
  const campaignRewardId = engine.finalResult.reward.weaponId;
  assert.equal(engine.score, campaignScore);
  assert.ok(WEAPONS[campaignRewardId]);
  assert.ok(engine.unlockedWeapons.includes(campaignRewardId));
  assert.equal(ui.lastFinale.view.trial.available, true);

  const expectedStake = calculateHiddenTrialStake(campaignScore);
  engine.player.health = 1;
  assert.equal(engine.enterHiddenTrial(), true);
  assert.equal(engine.state, 'playing');
  assert.equal(engine.runStage, 'hidden_trial');
  assert.equal(engine.hiddenTrialRun.stage, 1);
  assert.equal(engine.hiddenTrialRun.stake, expectedStake);
  assert.equal(engine.score, campaignScore - expectedStake);
  assert.ok(engine.player.health >= Math.ceil(engine.player.maxHealth * 0.65));
  assert.ok(engine.player.shieldCharges >= 1);
  assert.ok(engine.enemies.length > 0);
  assert.equal(engine.boss, null);
  assert.equal(engine.profile.hiddenTrial.attempts, 1);

  for (let expectedStage = 2; expectedStage <= HIDDEN_TRIAL_STAGE_COUNT; expectedStage += 1) {
    engine.enemies = [];
    engine.boss = null;
    engine.advanceLevelIfClear(5000);
    assert.equal(engine.hiddenTrialRun.stage, expectedStage);
  }
  assert.equal(engine.boss.timeRule, 'rift_trial');

  engine.enemies = [];
  engine.boss = null;
  engine.advanceLevelIfClear(5000);

  assert.equal(engine.state, 'finale');
  assert.equal(engine.runStage, 'hidden_victory');
  assert.equal(engine.score, campaignScore + HIDDEN_TRIAL_SCORE_BONUS);
  assert.equal(engine.profile.hiddenTrial.clears, 1);
  assert.equal(ui.lastFinale.view.outcome, 'hidden');
  assert.equal(ui.lastFinale.view.trial.available, false);
  assert.ok(engine.finalResult.reward.label.length > 0);

  const persisted = JSON.parse(storage.getItem('prism-era-collection-profile-v1'));
  assert.equal(persisted.campaign.completions, 1);
  assert.equal(persisted.hiddenTrial.attempts, 1);
  assert.equal(persisted.hiddenTrial.clears, 1);

  assert.equal(engine.finishFinale(), true);
  assert.equal(engine.state, 'menu');
  assert.equal(engine.runRecorded, true);
  assert.equal(engine.getSavedLeaderboard()[0].score, campaignScore + HIDDEN_TRIAL_SCORE_BONUS);
});

test('hidden trial defeat keeps the stake spent and records the failed outcome', () => {
  const { engine } = makeEngine();
  engine.start('normal', '失败测试');
  engine.state = 'finale';
  engine.runStage = 'campaign_victory';
  engine.score = 8000;
  engine.hiddenRift = {
    opened: true,
    progress: 3,
    requiredRelics: 3,
    pity: 0,
    rarePityLimit: 4,
    openedAtLevel: 35
  };

  const stake = calculateHiddenTrialStake(engine.score);
  assert.equal(engine.enterHiddenTrial(), true);
  engine.player.health = 1;
  engine.player.shieldCharges = 0;
  engine.player.invulnerableMs = 0;
  engine.lastMovementDistance = 0;
  engine.enemies = [];
  engine.boss = null;
  engine.enemyProjectiles = [{
    owner: 'enemy',
    x: engine.player.x,
    y: engine.player.y,
    width: engine.player.width,
    height: engine.player.height,
    damage: 999
  }];

  engine.handleEnemyDamage();

  assert.equal(engine.state, 'gameover');
  assert.equal(engine.runStage, 'hidden_trial_failed');
  assert.equal(engine.score, 8000 - stake);
  assert.equal(engine.profile.hiddenTrial.attempts, 1);
  assert.equal(engine.profile.hiddenTrial.clears, 0);
  assert.equal(engine.runRecorded, true);
  assert.match(engine.getSavedLeaderboard()[0].build, /隐藏试炼失败/);
});

test('hidden trial builder produces two gauntlets and a dedicated final boss', () => {
  const first = buildHiddenTrialStage(1);
  const second = buildHiddenTrialStage(2);
  const final = buildHiddenTrialStage(3);

  assert.ok(first.enemies.length >= 6);
  assert.equal(first.boss, null);
  assert.ok(second.enemies.length > first.enemies.length);
  assert.equal(second.boss, null);
  assert.ok(final.enemies.length >= 3);
  assert.equal(final.boss.name, '裂隙锚点 洛恩');
  assert.equal(final.boss.timeRule, 'rift_trial');
  assert.equal(final.boss.visualId, 'seventh_anchor');
  assert.ok(final.boss.maxHealth > 2500);
  assert.ok(final.boss.maxHealth <= 2800);
  assert.ok(final.boss.maxHealth / getWeaponStats('pulse_rifle', 5).estimatedDps <= 17);

  for (const encounter of [first, second, final]) {
    assert.ok(encounter.enemies.every((enemy) => enemy.hiddenTrial === true));
    assert.ok(encounter.enemies.every((enemy) => enemy.health === enemy.maxHealth));
    assert.ok(encounter.enemies.every((enemy) => enemy.maxHealth <= 300));
  }
});

test('legacy rift trial fallback telegraphs and fires when no shared attack profile is supplied', () => {
  const { boss } = buildHiddenTrialStage(3);
  const enemyProjectiles = [];
  const options = {
    boss,
    enemies: [],
    enemyProjectiles,
    player: { x: 110, y: 250, width: 20, height: 20 },
    threat: { score: 5, modifiers: { enemyAggression: 1 } },
    deltaMs: 1000,
    worldTimeMs: 1000,
    level: 55,
    theme: { enemyColor: '#f1fff8' },
    timeState: { movementDistance: 12, actionPulseMs: 36 }
  };
  boss.fireCooldownMs = 0;

  updateBoss(options);
  assert.ok(boss.telegraphs.length >= 3);
  assert.ok(boss.telegraphs.every((telegraph) => telegraph.kind.startsWith('rift_trial')));

  updateBoss({ ...options, deltaMs: 2000, worldTimeMs: 3000 });
  assert.ok(enemyProjectiles.length >= 3);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'rift_trial'));

  boss.fireCooldownMs = 0;
  updateBoss({ ...options, deltaMs: 16, worldTimeMs: 3200 });
  assert.ok(boss.telegraphs.some((telegraph) => telegraph.kind === 'rift_trial_radial'));
  assert.ok(boss.telegraphs.some((telegraph) => telegraph.kind === 'rift_trial_cross'));

  const echoProjectileCount = enemyProjectiles.length;
  updateBoss({ ...options, deltaMs: 2000, worldTimeMs: 5200 });
  assert.ok(enemyProjectiles.length > echoProjectileCount);
  assert.ok(enemyProjectiles.every((projectile) => projectile.timeRule === 'rift_trial'));
});

test('legacy collection profiles receive safe campaign and hidden trial defaults', () => {
  const storage = createMemoryStorage();
  storage.setItem('prism-era-collection-profile-v1', JSON.stringify({
    version: 2,
    unlockedWeapons: ['basic_knife'],
    hiddenRift: { opened: true, progress: 3, requiredRelics: 3, pity: 1, rarePityLimit: 4 },
    settings: { musicEnabled: true }
  }));

  const { engine } = makeEngine({ storage });

  assert.deepEqual(engine.profile.campaign, {
    completions: 0,
    bestScore: 0,
    completedAt: null
  });
  assert.deepEqual(engine.profile.hiddenTrial, {
    attempts: 0,
    clears: 0,
    bestScore: 0,
    firstClearAt: null
  });
});

test('finale UI exposes the locked trial requirement and the enabled risk choice', () => {
  const ui = createUiControllerFixture();
  ui.refs = createFinaleRefs();

  ui.showFinale(true, {
    outcome: 'campaign',
    kicker: '战役完成',
    title: '时间重新流动',
    narrative: ['第一行', '第二行'],
    stats: '等级 55 / 分数 12000',
    reward: '永久奖励：虚空连发器',
    trial: {
      available: false,
      status: '遗物密钥信号 2/3',
      buttonLabel: '隐藏试炼未解锁'
    }
  });

  assert.equal(ui.refs.finalePanel.classList.hidden, false);
  assert.equal(ui.refs.finalePanel.dataset.outcome, 'campaign');
  assert.equal(ui.refs.enterHiddenTrialBtn.disabled, true);
  assert.match(ui.refs.finaleTrialStatus.textContent, /2\/3/);

  ui.showFinale(true, {
    outcome: 'campaign',
    kicker: '战役完成',
    title: '时间重新流动',
    narrative: ['裂隙已经回应。'],
    stats: '等级 55 / 分数 12000',
    reward: '永久奖励：虚空连发器',
    trial: {
      available: true,
      status: '押注 1200 分，失败扣除，胜利返还并追加奖励。',
      buttonLabel: '进入隐藏试炼 · 押注 1200'
    }
  });

  assert.equal(ui.refs.enterHiddenTrialBtn.disabled, false);
  assert.match(ui.refs.enterHiddenTrialBtn.textContent, /1200/);
});

function makeEngine(options = {}) {
  globalThis.window ??= {
    addEventListener() {},
    removeEventListener() {}
  };
  const storage = options.storage ?? createMemoryStorage();
  const ui = createUiSpy();
  const engine = new GameEngine({
    width: 800,
    height: 600,
    getContext: () => ({ imageSmoothingEnabled: false })
  }, ui, {
    storage,
    random: () => 0.5,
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
  return { engine, ui, storage };
}

function createUiSpy() {
  return {
    lastFinale: { visible: false, view: null },
    showMenu() {},
    showGameOver() {},
    showPause() {},
    showUpgrade() {},
    showArmory() {},
    showDiagnostics() {},
    updateHud() {},
    updateDiagnostics() {},
    updateUpgradeOptions() {},
    updateStartLeaderboard() {},
    showFinale(visible, view = null) {
      this.lastFinale = { visible, view };
    }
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

function createFinaleRefs() {
  const textRef = () => ({ textContent: '' });
  return {
    finalePanel: {
      dataset: {},
      classList: {
        hidden: true,
        toggle(_name, hidden) {
          this.hidden = hidden;
        }
      }
    },
    finaleKicker: textRef(),
    finaleTitle: textRef(),
    finaleNarrative: textRef(),
    finaleStats: textRef(),
    finaleReward: textRef(),
    finaleTrialStatus: textRef(),
    enterHiddenTrialBtn: { textContent: '', disabled: false, hidden: false },
    finaleReturnBtn: { textContent: '' }
  };
}
