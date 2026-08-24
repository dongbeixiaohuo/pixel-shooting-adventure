import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateThreat } from '../js/core/threat-system.js';
import { buildEncounter } from '../js/game/encounter-system.js';
import { updateBoss, updateEnemies } from '../js/game/enemy-ai-system.js';
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { getHostileAttackProfile } from '../js/game/hostile-attack-data.js';
import { updateProjectiles } from '../js/game/motion-system.js';

test('all 55 levels remain deterministic and within hostile runtime bounds', { concurrency: false }, () => {
  const first = simulateCampaign(0x5eed1234);
  const second = simulateCampaign(0x5eed1234);
  assert.deepEqual(first, second);
  assert.equal(first.length, 55);
  assert.ok(first.every((row) => row.maxThreat <= row.threatLimit));
  assert.ok(first.every((row) => row.maxCombatThreat <= 10));
  assert.ok(first.every((row) => row.maxEntities <= 160));
  assert.ok(first.every((row) => row.maxTrail <= 12 && row.maxHistory <= 8));
  assert.ok(first.every((row) => row.invalidNumbers === 0 && row.legacyEntities === 0));
  assert.ok(first.every((row) => row.reservedAfterClear === 0));
});

test('campaign clear notifies every hostile entity before splicing it', () => {
  const director = new HostileAttackDirector();
  const hostile = [
    { hostileAttack: true, attackEntityId: 'campaign-clear-1' },
    { hostileAttack: true, attackEntityId: 'campaign-clear-2' }
  ];
  const legacy = { owner: 'enemy' };
  const projectiles = [hostile[0], legacy, hostile[1]];
  const removed = [];
  const onEntityRemoved = director.onEntityRemoved.bind(director);
  director.onEntityRemoved = (entity) => {
    removed.push(entity.attackEntityId);
    onEntityRemoved(entity);
  };

  director.clear({ projectiles, reason: 'level-reset' });

  assert.deepEqual(removed, ['campaign-clear-1', 'campaign-clear-2']);
  assert.deepEqual(projectiles, [legacy]);
});

test('only reconcile releases a cast orphaned by hostile entity removal', () => {
  const director = new HostileAttackDirector();
  const entity = { hostileAttack: true, castId: 'campaign-orphan-cast' };
  assert.equal(director.budget.reserve({ castId: entity.castId, cost: 2 }), true);

  director.onEntityRemoved(entity);
  assert.equal(director.budget.reserved, 2);

  director.reconcile({ projectiles: [entity] });
  assert.equal(director.budget.reserved, 0);
});

function simulateCampaign(seed) {
  const restore = Math.random;
  Math.random = seededRandom(seed);
  try {
    return Array.from({ length: 55 }, (_, offset) => simulateLevel(offset + 1));
  } finally {
    Math.random = restore;
  }
}

function simulateLevel(level) {
  const encounter = buildEncounter({ level, mode: 'normal' });
  const player = { x: 160, y: 280, width: 28, height: 28, vx: 70, vy: 0 };
  const projectiles = [];
  const director = new HostileAttackDirector({ random: Math.random, logger: { warn() {} } });
  director.setBossMode(Boolean(encounter.boss));
  let maxThreat = 0;
  let maxCombatThreat = 0;
  let maxTrail = 0;
  let maxHistory = 0;
  let maxEntities = 0;
  let invalidNumbers = 0;
  for (let step = 0; step < 360; step += 1) {
    const deltaMs = 50;
    const worldTimeMs = step * deltaMs;
    player.x = 100 + (step * 7) % 560;
    player.y = 300 + Math.sin(step / 18) * 180;
    const threat = calculateThreat({ level, enemies: encounter.enemies, projectiles, boss: encounter.boss, timePressure: 0 });
    const common = { player, threat, deltaMs, enemyProjectiles: projectiles, timeState: { movementDistance: 3.5, actionPulseMs: step % 17 === 0 ? 50 : 0 } };
    updateEnemies({ enemies: encounter.enemies, ...common, hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)) });
    updateBoss({ boss: encounter.boss, enemies: encounter.enemies, ...common, worldTimeMs, level, theme: encounter.theme, hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)) });
    const sources = encounter.boss ? [...encounter.enemies, encounter.boss] : encounter.enemies;
    director.update({ sources, projectiles, player, deltaMs, worldTimeMs, timeState: common.timeState });
    updateProjectiles(projectiles, deltaMs, player, { targets: sources, timeState: common.timeState, onExpire: (entity) => director.onEntityRemoved(entity) });
    director.reconcile({ sources, projectiles });
    maxThreat = Math.max(maxThreat, director.budget.reserved);
    maxCombatThreat = Math.max(maxCombatThreat, threat.score);
    maxTrail = Math.max(maxTrail, ...projectiles.map((entity) => entity.trail?.length ?? 0), 0);
    maxHistory = Math.max(maxHistory, ...sources.map((source) => source.attackState?.history?.length ?? 0), 0);
    maxEntities = Math.max(maxEntities, projectiles.length);
    invalidNumbers += projectiles.filter((entity) => ![entity.x, entity.y, entity.lifeMs].every(Number.isFinite)).length;
    invalidNumbers += sources.filter((source) => ![source.x, source.y, source.health].every(Number.isFinite)).length;
  }
  const sources = encounter.boss ? [...encounter.enemies, encounter.boss] : encounter.enemies;
  const legacyEntities = projectiles.filter((entity) => entity.owner === 'enemy' && !entity.hostileAttack).length;
  director.clear({ sources, projectiles, reason: 'level-reset' });
  return {
    level,
    profileIds: [...new Set(sources.map((source) => source.attackProfileId))].sort(),
    maxThreat,
    threatLimit: encounter.boss ? 22 : 16,
    maxCombatThreat,
    maxTrail,
    maxHistory,
    maxEntities,
    invalidNumbers,
    legacyEntities,
    reservedAfterClear: director.budget.reserved
  };
}

function seededRandom(initial) {
  let state = initial >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
