import test from 'node:test';
import assert from 'node:assert/strict';
import { defineAction, definePattern, defineAttackProfile } from '../js/game/hostile-attack-data.js';
import { HostileAttackDirector } from '../js/game/hostile-attack-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

function pressureFixture() {
  const profile = (id, boss, cost) => defineAttackProfile({
    id, name: id, boss, initialCooldownMs: 5000, rotation: ['attack'],
    patterns: [definePattern({ id: 'attack', telegraphMs: 800, recoverMs: 700,
      threatCost: cost, fullScreen: boss,
      actions: [defineAction({ primitive: 'aimed', counterKind: 'parry', visualKind: id,
        damageShare: 1, params: { speed: 100, lifeMs: 1000, size: 8, targetRule: 'snapshot' } })]
    })]
  });
  const heavy = profile('heavy', false, 3), light = profile('light', false, 1), boss = profile('boss', true, 4);
  const profiles = { heavy, light, boss };
  const source = (id, profileId) => ({ id, attackProfileId: profileId, x: 600, y: 200,
    width: 40, height: 40, health: 100, maxHealth: 100, damage: 10 });
  const active = source('active', 'heavy'), waiting = source('waiting', 'heavy');
  const small = source('small', 'light'), big = source('boss', 'boss');
  const frame = { sources: [active, waiting, small, big],
    player: { x: 200, y: 300, width: 20, height: 20 }, projectiles: [], deltaMs: 0, timeState: {} };
  const director = new HostileAttackDirector({ profileLookup: s => profiles[s.attackProfileId] });
  director.setBossMode(true);
  director.update(frame);
  active.attackState.cooldownMs = 0;
  director.update(frame);
  return { active, waiting, small, big, frame, director };
}

test('a ready full-screen boss gets the next safe window without canceling an already warned attack', () => {
  const { active, waiting, small, big, frame, director } = pressureFixture();
  const activeCast = active.attackState.castId;
  waiting.attackState.cooldownMs = small.attackState.cooldownMs = big.attackState.cooldownMs = 0;
  director.update(frame);
  assert.equal(active.attackState.castId, activeCast, 'existing warning must not be canceled');
  assert.equal(waiting.attackState.phase, 'cooldown', 'new heavy attacks must leave a window for the waiting boss');
  assert.equal(small.attackState.phase, 'telegraph', 'a safe lightweight attack may still start');
  let releasedActive = false, bossStarted = false;
  for (let ms = 0; ms < 4000; ms += 16) {
    director.update({ ...frame, deltaMs: 16 });
    releasedActive ||= frame.projectiles.some(e => e.castId === activeCast);
    updateProjectiles(frame.projectiles, 16, frame.player, {
      targets: frame.sources, onExpire: e => director.onEntityRemoved(e)
    });
    assert.ok(director.budget.reserved <= 22);
    if (big.attackState.phase === 'telegraph') { bossStarted = true; break; }
  }
  assert.ok(releasedActive, 'the old attack must release and finish naturally');
  assert.ok(bossStarted, 'the boss must claim the window after existing heavy attacks end');
});

test('removing a waiting boss releases the scheduling hold on other heavy sources', () => {
  const { waiting, big, frame, director } = pressureFixture();
  waiting.attackState.cooldownMs = big.attackState.cooldownMs = 0;
  director.update(frame);
  assert.equal(waiting.attackState.phase, 'cooldown');
  director.onSourceDefeated({ source: big, projectiles: frame.projectiles, sources: frame.sources });
  frame.sources = frame.sources.filter(s => s !== big);
  director.update(frame);
  assert.equal(waiting.attackState.phase, 'telegraph');
});

test('a boss still in cooldown does not hold the normal enemies', () => {
  const { waiting, big, frame, director } = pressureFixture();
  waiting.attackState.cooldownMs = 0;
  director.update(frame);
  assert.equal(big.attackState.phase, 'cooldown');
  assert.equal(waiting.attackState.phase, 'telegraph');
});

test('the authored final boss and its twelve adds both keep attacking during a minute of real engine updates', () => {
  const { engine: g } = makeQuickEngine();
  g.start('normal'); g.level = 55; g.spawnLevel();
  g.boss.health = g.boss.maxHealth * 0.25;
  g.player.invulnerableMs = 1000000;
  assert.equal(g.enemies.length, 12);
  const start = g.worldTimeMs;
  let leg = 0, firstBossMs = null, laterAddReleased = false;
  const seen = new Set(), bossCasts = new Set();
  for (let frame = 0; frame < 5000 && g.worldTimeMs - start < 60000; frame++) {
    const p = g.player;
    if (leg === 0 && p.x > 650) leg = 1;
    if (leg === 1 && p.y > 450) leg = 2;
    if (leg === 2 && p.x < 150) leg = 3;
    if (leg === 3 && p.y < 150) leg = 0;
    g.input.setVirtualMovement(...[[1, 0], [0, 1], [-1, 0], [0, -1]][leg]);
    g.update(16);
    assert.ok(g.hostileAttackDirector.budget.reserved <= 22);
    for (const entity of g.enemyProjectiles) {
      if (seen.has(entity.attackEntityId)) continue;
      seen.add(entity.attackEntityId);
      if (entity.sourceId === g.boss.id) {
        firstBossMs ??= g.worldTimeMs;
        bossCasts.add(entity.castId);
      } else if (firstBossMs !== null && g.worldTimeMs > firstBossMs + 10000) {
        laterAddReleased = true;
      }
    }
  }
  assert.notEqual(firstBossMs, null, 'the authored boss must not stay unserved for the entire test window');
  assert.ok(bossCasts.size >= 2, 'the boss must keep receiving windows, not just fire once');
  assert.ok(laterAddReleased, 'giving the boss a window must not silence all adds for the rest of the fight');
});
