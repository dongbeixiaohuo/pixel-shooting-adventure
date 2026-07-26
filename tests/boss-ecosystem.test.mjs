import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BOSS_ECOSYSTEMS,
  getBossEcosystemForLevel,
  getEcosystemStage
} from '../js/game/boss-ecosystem-data.js';
import { buildEncounter, createEnemy, getThemeForLevel } from '../js/game/encounter-system.js';
import { updateEnemies } from '../js/game/enemy-ai-system.js';
import { getBossSpecForLevel } from '../js/game/narrative-data.js';

test('campaign is partitioned into eleven five-level boss ecosystems', () => {
  assert.equal(BOSS_ECOSYSTEMS.length, 11);

  const ecosystemIds = new Set();
  const minionIds = new Set();
  BOSS_ECOSYSTEMS.forEach((ecosystem, index) => {
    assert.equal(ecosystem.bossLevel, (index + 1) * 5);
    assert.equal(ecosystem.levelStart, ecosystem.bossLevel - 4);
    assert.equal(ecosystem.levelEnd, ecosystem.bossLevel);
    assert.equal(ecosystem.minions.length, 3);
    assert.equal(ecosystem.bossVisualId, getBossSpecForLevel(ecosystem.bossLevel, {}).visualId);
    assert.ok(!ecosystemIds.has(ecosystem.id), ecosystem.id);
    ecosystemIds.add(ecosystem.id);

    for (const minion of ecosystem.minions) {
      assert.ok(!minionIds.has(minion.id), minion.id);
      minionIds.add(minion.id);
      assert.equal(minion.ecosystemId, ecosystem.id);
      assert.equal(minion.familyMechanic, ecosystem.mechanic);
    }
  });

  assert.equal(minionIds.size, 33);
});

test('every campaign level resolves to its enclosing boss ecosystem', () => {
  for (let level = 1; level <= 55; level += 1) {
    const ecosystem = getBossEcosystemForLevel(level);
    assert.equal(ecosystem.bossLevel, Math.ceil(level / 5) * 5, `level ${level}`);
    assert.equal(getEcosystemStage(level), ((level - 1) % 5) + 1, `level ${level}`);
  }
});

test('each ecosystem teaches one roster before combining all three forms', () => {
  for (const ecosystem of BOSS_ECOSYSTEMS) {
    const expectedIds = new Set(ecosystem.minions.map((minion) => minion.id));
    const stages = Array.from({ length: 5 }, (_, offset) => buildEncounter({
      level: ecosystem.levelStart + offset,
      mode: 'normal'
    }));
    const stageTypes = stages.map((encounter) => new Set(encounter.enemies.map((enemy) => enemy.type)));

    assert.equal(stageTypes[0].size, 1, `${ecosystem.id} stage 1`);
    assert.equal(stageTypes[1].size, 2, `${ecosystem.id} stage 2`);
    assert.equal(stageTypes[2].size, 3, `${ecosystem.id} stage 3`);
    assert.equal(stageTypes[3].size, 3, `${ecosystem.id} stage 4`);
    assert.deepEqual(stageTypes[4], expectedIds, `${ecosystem.id} boss stage`);

    for (const encounter of stages) {
      assert.equal(encounter.ecosystemId, ecosystem.id);
      assert.ok(encounter.enemies.every((enemy) => expectedIds.has(enemy.type)));
      assert.ok(encounter.enemies.every((enemy) => enemy.ecosystemId === ecosystem.id));
      assert.ok(encounter.enemies.every((enemy) => enemy.familyMechanic === ecosystem.mechanic));
    }
    assert.equal(stages[4].boss.visualId, ecosystem.bossVisualId);
  }
});

test('all fifty-five normal stages own a distinct minion composition fingerprint', () => {
  const fingerprints = [];
  for (let level = 1; level <= 55; level += 1) {
    const encounter = buildEncounter({ level, mode: 'normal' });
    const counts = encounter.enemies.reduce((result, enemy) => {
      result[enemy.type] = (result[enemy.type] ?? 0) + 1;
      return result;
    }, {});
    fingerprints.push(JSON.stringify(Object.entries(counts).sort(([left], [right]) => left.localeCompare(right))));
  }

  assert.equal(new Set(fingerprints).size, 55);
});

test('every ecosystem minion can telegraph and release its boss-family mechanic', () => {
  const releasedMechanics = new Set();
  for (const ecosystem of BOSS_ECOSYSTEMS) {
    const enemy = createEnemy(ecosystem.minions[0].id, {
      level: ecosystem.levelStart,
      index: 0,
      theme: getThemeForLevel(ecosystem.levelStart),
      encounterRule: ecosystem.mechanic
    });
    Object.assign(enemy, {
      x: 500,
      y: 250,
      speed: 0,
      fireCooldownMs: 999999,
      specialCooldownMs: 999999,
      familyCooldownMs: 0,
      familyAbilityEnabled: true
    });
    const enemyProjectiles = [];
    const options = {
      enemies: [enemy],
      player: { x: 120, y: 260, width: 28, height: 28 },
      threat: { score: 1, modifiers: { enemyAggression: 1 } },
      deltaMs: 16,
      enemyProjectiles,
      timeState: { pressure: 2, movementDistance: 8, actionPulseMs: 36 }
    };

    updateEnemies(options);
    assert.ok(enemy.familyTelegraphs.length > 0, ecosystem.id);
    assert.equal(enemy.visual.state, 'windup', ecosystem.id);

    options.deltaMs = Math.max(...enemy.familyTelegraphs.map((telegraph) => telegraph.chargeMs)) + 1;
    updateEnemies(options);
    assert.ok(enemyProjectiles.length > 0, ecosystem.id);
    assert.ok(enemyProjectiles.every((projectile) => projectile.familyMechanic === ecosystem.mechanic));
    releasedMechanics.add(enemyProjectiles[0].familyMechanic);
  }

  assert.equal(releasedMechanics.size, 11);
});
