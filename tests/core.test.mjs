import test from 'node:test';
import assert from 'node:assert/strict';

import { ACTION_COSTS, getActionTimeMs } from '../js/core/action-cost-table.js';
import { TimeController } from '../js/core/time-controller.js';
import { calculateThreat } from '../js/core/threat-system.js';
import { applyWeaponGemPickup, createProjectiles, getWeaponStats, tryEvolveWeapon } from '../js/core/weapon-system.js';
import { applyUpgrade, createPlayerProgression } from '../js/core/progression.js';
import { ComboTracker } from '../js/core/combo-tracker.js';
import { GameEngine, getGemPickupAction } from '../js/game/game-engine.js';
import { WORLD } from '../js/game/world-data.js';

test('world time advances from actual movement distance', () => {
  const time = new TimeController();

  const frozen = time.update(100, { movementDistance: 0, sprinting: false });
  assert.equal(frozen.scale, 0);
  assert.equal(frozen.label, '时间静止');
  assert.equal(time.worldTimeMs, 0);

  const flowing = time.update(100, { movementDistance: 20, sprinting: false });
  assert.equal(flowing.scale, 1);
  assert.equal(flowing.label, '时间流动中...');
  assert.equal(time.worldTimeMs, 100);
  assert.equal(flowing.movementDistance, 20);
  assert.equal(flowing.actionPulseMs, 0);

  const sprinting = time.update(100, { movementDistance: 20, sprinting: true });
  assert.equal(sprinting.scale, 1.35);
  assert.equal(time.worldTimeMs, 235);
});

test('movement key without displacement does not advance world time or clear pressure', () => {
  const time = new TimeController({ stillnessGraceMs: 200 });

  time.update(260, { movementDistance: 0, moving: true });
  assert.equal(time.worldTimeMs, 0);
  assert.ok(time.pressure > 0);

  const blocked = time.update(100, { movementDistance: 0, moving: true });
  assert.equal(blocked.scale, 0);
  assert.equal(time.worldTimeMs, 0);
  assert.ok(time.pressure > 0);
});

test('queued action time advances less than equivalent movement time', () => {
  const time = new TimeController();
  const fullMovementMs = 20 * ACTION_COSTS.moveMsPerPixel;
  const shootPulseMs = getActionTimeMs('shoot');

  assert.ok(shootPulseMs > 0);
  assert.ok(shootPulseMs < fullMovementMs);

  time.queueActionTime(shootPulseMs);
  const state = time.update(100, { movementDistance: 0 });

  assert.equal(state.movementDistance, 0);
  assert.equal(state.actionPulseMs, shootPulseMs);
  assert.equal(time.worldTimeMs, shootPulseMs);
  assert.equal(state.label, '时间流动中...');
});

test('weapon skill action cost is heavier than shooting but still below full movement', () => {
  const shootPulseMs = getActionTimeMs('shoot');
  const skillPulseMs = getActionTimeMs('weaponSkill');
  const fullMovementMs = 20 * ACTION_COSTS.moveMsPerPixel;

  assert.ok(skillPulseMs > shootPulseMs);
  assert.ok(skillPulseMs < fullMovementMs);
});

test('game engine reports actual player displacement for time accounting', () => {
  const engine = makeMovementEngine({ movement: { x: 1, y: 0 } });

  const movementDistance = engine.movePlayer(100);

  assert.equal(movementDistance, 20);
  assert.equal(engine.player.x, 120);
  assert.equal(engine.player.y, 100);
});

test('clamped movement does not count as time movement', () => {
  const engine = makeMovementEngine({
    x: WORLD.width - 20,
    movement: { x: 1, y: 0 }
  });

  const movementDistance = engine.movePlayer(100);

  assert.equal(movementDistance, 0);
  assert.equal(engine.player.x, WORLD.width - 20);
});

test('only high value gem pickups create action time pulses', () => {
  assert.equal(getGemPickupAction('normal'), null);
  assert.equal(getGemPickupAction('ultimate'), 'pickupUltimateGem');
  assert.equal(getGemPickupAction('advanced'), 'pickupAdvancedGem');
  assert.equal(getGemPickupAction('shield'), 'pickupShieldGem');
});

test('stillness pressure accumulates without advancing world time', () => {
  const time = new TimeController({ stillnessGraceMs: 500 });

  time.update(400, { movementDistance: 0 });
  assert.equal(time.worldTimeMs, 0);
  assert.equal(time.pressure, 0);

  time.update(300, { movementDistance: 0 });
  assert.equal(time.worldTimeMs, 0);
  assert.equal(time.pressure, 0.2);

  time.update(100, { movementDistance: 20 });
  assert.equal(time.pressure, 0);
});

test('threat score increases with boss, elites, projectiles, and time pressure', () => {
  const low = calculateThreat({
    level: 1,
    enemies: [{ rank: 'basic' }],
    projectiles: [],
    boss: null,
    timePressure: 0
  });

  const high = calculateThreat({
    level: 16,
    enemies: [
      { rank: 'elite' },
      { rank: 'elite' },
      { rank: 'basic' },
      { rank: 'support' },
      { rank: 'hazard' }
    ],
    projectiles: Array.from({ length: 24 }, () => ({})),
    boss: { phase: 2 },
    timePressure: 4
  });

  assert.ok(low.score >= 0 && low.score <= 10);
  assert.ok(high.score > low.score);
  assert.ok(high.score <= 10);
  assert.ok(high.modifiers.playerSpeedMultiplier > low.modifiers.playerSpeedMultiplier);
  assert.ok(high.modifiers.enemyAggression > low.modifiers.enemyAggression);
  assert.ok(high.visuals.shake > low.visuals.shake);
});

test('weapon levels add damage, speed, and capped multishot projectiles', () => {
  const stats = getWeaponStats('basic_knife', 5);

  assert.equal(stats.damage, 25);
  assert.equal(stats.projectileSpeed, 1200);
  assert.equal(stats.projectileCount, 3);

  const bullets = createProjectiles({
    weaponId: 'basic_knife',
    level: 5,
    origin: { x: 100, y: 200 },
    direction: { x: 1, y: 0 },
    owner: 'player'
  });

  assert.equal(bullets.length, 3);
  assert.deepEqual(bullets.map((bullet) => bullet.damage), [25, 25, 25]);
  assert.ok(bullets[0].vy < bullets[1].vy);
  assert.ok(bullets[2].vy > bullets[1].vy);
});

test('matching weapon gems reinforce the current branch', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    weaponLevels: {
      basic_knife: 2,
      combat_knife: 1
    }
  };

  const result = applyWeaponGemPickup(loadout, 'basic_knife');

  assert.equal(result.mode, 'reinforce');
  assert.equal(loadout.activeWeaponId, 'basic_knife');
  assert.equal(loadout.weaponLevels.basic_knife, 3);
});

test('different weapon gems switch branch and lower one level', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    weaponLevels: {
      basic_knife: 5,
      combat_knife: 1
    }
  };

  const result = applyWeaponGemPickup(loadout, 'combat_knife');

  assert.equal(result.mode, 'switch');
  assert.equal(loadout.activeWeaponId, 'combat_knife');
  assert.equal(loadout.weaponLevels.combat_knife, 4);
});

test('weapon evolution requires the paired catalyst and max weapon level', () => {
  assert.equal(tryEvolveWeapon('basic_knife', 4, ['attack_core']), null);
  assert.equal(tryEvolveWeapon('basic_knife', 5, []), null);

  const evolved = tryEvolveWeapon('basic_knife', 5, ['attack_core']);
  assert.equal(evolved.id, 'wind_blade_array');
  assert.equal(evolved.name, '绿焰刀阵');
});

test('upgrades consume the correct gem type and refuse unaffordable upgrades', () => {
  const progression = createPlayerProgression();
  const gems = { normal: 5, ultimate: 1, advanced: 0, shield: 0 };

  const speedUpgrade = applyUpgrade(progression, gems, 'speed');
  assert.equal(speedUpgrade.applied, true);
  assert.equal(gems.normal, 2);
  assert.equal(progression.speedLevel, 2);
  assert.ok(progression.speed > 200);

  const failedHealthUpgrade = applyUpgrade(progression, gems, 'health');
  assert.equal(failedHealthUpgrade.applied, false);
  assert.equal(gems.advanced, 0);
  assert.equal(progression.maxHealth, 100);
});

test('max level weapon upgrades do not consume ultimate gems', () => {
  const progression = createPlayerProgression();
  const gems = { normal: 0, ultimate: 2, advanced: 0, shield: 0 };
  progression.weaponLevel = 5;

  const result = applyUpgrade(progression, gems, 'weapon');

  assert.equal(result.applied, false);
  assert.equal(result.reason, 'max-level');
  assert.equal(progression.weaponLevel, 5);
  assert.equal(gems.ultimate, 2);
});

test('time blade size upgrade visibly enlarges blades without resizing the player', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.progression = createPlayerProgression();
  engine.gems = { normal: 2, ultimate: 0, advanced: 0, shield: 0 };
  engine.player = {
    x: 100,
    y: 100,
    width: 20,
    height: 20,
    dualWield: false,
    pose: 'idle',
    poseMs: 0
  };
  engine.activeWeaponId = 'basic_knife';
  engine.weaponLevels = { basic_knife: 1 };
  engine.weaponEvolutions = {};
  engine.enemyProjectiles = [];
  engine.playerProjectiles = [];
  engine.enemies = [];
  engine.boss = null;
  engine.worldTimeMs = 1000;
  engine.lastShotAt = -Infinity;
  engine.threat = {
    modifiers: {
      playerCooldownMultiplier: 1
    }
  };
  engine.particles = {
    burst() {},
    text() {}
  };
  engine.time = {
    queueActionTime() {}
  };
  engine.ui = {
    updateUpgradeOptions() {},
    setUpgradeFeedback() {}
  };

  engine.performUpgrade('bulletSize');
  engine.tryShoot();

  const baseSize = getWeaponStats('basic_knife', 1).projectileSize;
  assert.equal(engine.progression.bulletSizeBonus, 2);
  assert.equal(engine.player.width, 20);
  assert.equal(engine.player.height, 20);
  assert.equal(engine.playerProjectiles[0].width, baseSize + 2);
  assert.equal(engine.playerProjectiles[0].height, baseSize + 2);
});

test('upgrade menu can be toggled closed with U while it is open', () => {
  const engine = Object.create(GameEngine.prototype);
  let visible = true;

  engine.state = 'playing';
  engine.paused = false;
  engine.upgradeOpen = true;
  engine.input = {
    consume: (code) => code === 'KeyU'
  };
  engine.ui = {
    showUpgrade(nextVisible) {
      visible = nextVisible;
    }
  };

  engine.handleGlobalInput();

  assert.equal(engine.upgradeOpen, false);
  assert.equal(visible, false);
});

test('resetting a run clears shot cooldown so restarted games can fire immediately', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.messagePriorityMs = 0;
  engine.lastShotAt = 5000;
  engine.skillReadyAt = 8000;
  engine.particles = {
    burst() {},
    text() {}
  };

  engine.resetRun('normal');

  assert.equal(engine.lastShotAt, -Infinity);
  assert.equal(engine.skillReadyAt, 0);

  engine.tryShoot();

  assert.ok(engine.playerProjectiles.length > 0);
});

test('combo tracker grants milestone rewards and resets after the combo window', () => {
  const combo = new ComboTracker({ windowMs: 3000 });
  let reward = null;

  for (let i = 0; i < 4; i += 1) {
    reward = combo.recordKill(1000 + i * 100);
    assert.equal(reward, null);
  }

  reward = combo.recordKill(1500);
  assert.deepEqual(reward, { normal: 2, ultimate: 0, advanced: 0, shield: 0 });
  assert.equal(combo.count, 5);

  combo.update(4601);
  assert.equal(combo.count, 0);
});

function makeMovementEngine({
  x = 100,
  y = 100,
  movement = { x: 0, y: 0 },
  speed = 200,
  playerSpeedMultiplier = 1
} = {}) {
  const engine = Object.create(GameEngine.prototype);
  engine.input = {
    getMovementVector: () => movement
  };
  engine.progression = { speed };
  engine.threat = {
    modifiers: {
      playerSpeedMultiplier
    }
  };
  engine.player = {
    x,
    y,
    width: 20,
    height: 20
  };
  return engine;
}
