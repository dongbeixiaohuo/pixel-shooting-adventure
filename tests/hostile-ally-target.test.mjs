import test from 'node:test';
import assert from 'node:assert/strict';

import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { HOSTILE_ATTACK_PROFILES } from '../js/game/hostile-attack-data.js';
import { updateProjectiles } from '../js/game/motion-system.js';

const profile = HOSTILE_ATTACK_PROFILES.furnace_mender;

function hostile(id, { x, y, health, maxHealth, removed = false } = {}) {
  return {
    id,
    attackProfileId: id === 'mender' ? profile.id : undefined,
    x, y, width: 20, height: 20,
    health, maxHealth, damage: 100,
    removed, attackTelegraphs: []
  };
}

function castOverload(source, allies, beforeRelease = null) {
  const enemyProjectiles = [];
  const frame = {
    sources: [source, ...allies], enemyProjectiles, projectiles: enemyProjectiles,
    player: { x: 400, y: 300, width: 20, height: 20 }, deltaMs: 600, timeState: {}
  };
  const director = new HostileAttackDirector({
    profileLookup: (candidate) => candidate?.attackProfileId === profile.id ? profile : null,
    logger: { warn() {} }
  });
  director.update(frame);
  beforeRelease?.({ frame, director, enemyProjectiles });
  frame.deltaMs = 720;
  director.update(frame);
  return { enemyProjectiles, frame, director };
}

test('overload transfer creates its node and heat link for an equally injured ally', () => {
  const source = hostile('mender', { x: 700, y: 260, health: 19.25, maxHealth: 77 });
  const ally = hostile('slag-runner', { x: 100, y: 200, health: 7.5, maxHealth: 30 });
  const { enemyProjectiles, frame, director } = castOverload(source, [ally]);

  const node = enemyProjectiles.find((entity) => entity.visualKind === 'overload_node');
  const link = enemyProjectiles.find((entity) => entity.visualKind === 'overload_heat_link');
  assert.ok(node);
  assert.ok(link);
  assert.equal(node.hostId, ally.id);
  assert.equal(link.targetEntityId, ally.id);
  assert.equal(node.damage, 20);
  assert.equal(link.damage, 80);

  updateProjectiles(enemyProjectiles, 450, frame.player, {
    sources: frame.sources, projectiles: enemyProjectiles,
    onExpire: (entity) => director.onEntityRemoved(entity)
  });
  assert.equal(ally.health, 22.5);
});

test('overload transfer locks its initially lowest ally through the telegraph', () => {
  const source = hostile('mender', { x: 700, y: 260, health: 40, maxHealth: 100 });
  const initiallyLowest = hostile('initially-lowest', { x: 100, y: 100, health: 10, maxHealth: 100 });
  const laterLowest = hostile('later-lowest', { x: 200, y: 100, health: 20, maxHealth: 100 });
  const { enemyProjectiles } = castOverload(source, [initiallyLowest, laterLowest], () => {
    initiallyLowest.health = initiallyLowest.maxHealth;
    laterLowest.health = 1;
  });

  const node = enemyProjectiles.find((entity) => entity.visualKind === 'overload_node');
  const link = enemyProjectiles.find((entity) => entity.visualKind === 'overload_heat_link');
  assert.equal(node?.hostId, initiallyLowest.id);
  assert.equal(link?.targetEntityId, initiallyLowest.id);
});

test('overload transfer locks an empty injured-ally selection through the telegraph', () => {
  const source = hostile('mender', { x: 700, y: 260, health: 40, maxHealth: 100 });
  const laterInjured = hostile('later-injured', { x: 100, y: 100, health: 100, maxHealth: 100 });
  const { enemyProjectiles } = castOverload(source, [laterInjured], () => {
    laterInjured.health = 1;
  });

  assert.equal(enemyProjectiles.some((entity) => entity.visualKind === 'overload_node'), false);
  assert.equal(enemyProjectiles.some((entity) => entity.visualKind === 'overload_heat_link'), false);
});

test('overload transfer never retargets when its initially locked ally dies during telegraph', () => {
  const source = hostile('mender', { x: 700, y: 260, health: 40, maxHealth: 100 });
  const initiallyLowest = hostile('initially-lowest', { x: 100, y: 100, health: 10, maxHealth: 100 });
  const replacement = hostile('replacement', { x: 200, y: 100, health: 20, maxHealth: 100 });
  const { enemyProjectiles } = castOverload(source, [initiallyLowest, replacement], () => {
    initiallyLowest.health = 0;
    initiallyLowest.removed = true;
    replacement.health = 1;
  });

  assert.equal(enemyProjectiles.some((entity) => entity.hostId === replacement.id), false);
  assert.equal(enemyProjectiles.some((entity) => entity.targetEntityId === replacement.id), false);
});

test('overload transfer selects the lowest injured ally independently of the caster health', () => {
  const source = hostile('mender', { x: 700, y: 260, health: 10, maxHealth: 100 });
  const first = hostile('first', { x: 150, y: 120, health: 30, maxHealth: 60 });
  const lowest = hostile('lowest', { x: 250, y: 340, health: 30, maxHealth: 100 });
  const tiedLater = hostile('tied-later', { x: 350, y: 430, health: 15, maxHealth: 50 });
  const { enemyProjectiles } = castOverload(source, [first, lowest, tiedLater]);

  const node = enemyProjectiles.find((entity) => entity.visualKind === 'overload_node');
  const link = enemyProjectiles.find((entity) => entity.visualKind === 'overload_heat_link');
  assert.ok(node);
  assert.ok(link);
  assert.equal(node.hostId, lowest.id);
  assert.equal(link.targetEntityId, lowest.id);
});

test('overload transfer creates no detached node or false link without a live injured ally', () => {
  const source = hostile('mender', { x: 700, y: 260, health: 10, maxHealth: 100 });
  const healthy = hostile('healthy', { x: 100, y: 100, health: 40, maxHealth: 40 });
  const dead = hostile('dead', { x: 150, y: 100, health: 0, maxHealth: 40 });
  const removed = hostile('removed', { x: 200, y: 100, health: 10, maxHealth: 40, removed: true });
  const invalidHealth = hostile('invalid-health', { x: 250, y: 100, health: Number.NaN, maxHealth: 40 });
  const invalidMaximum = hostile('invalid-maximum', { x: 300, y: 100, health: 10, maxHealth: Number.NaN });
  const invalidPosition = hostile('invalid-position', { x: Number.NaN, y: 100, health: 10, maxHealth: 40 });
  const { enemyProjectiles } = castOverload(source, [healthy, dead, removed, invalidHealth, invalidMaximum, invalidPosition]);

  assert.equal(enemyProjectiles.some((entity) => entity.visualKind === 'overload_node'), false);
  assert.equal(enemyProjectiles.some((entity) => entity.visualKind === 'overload_heat_link'), false);
});
