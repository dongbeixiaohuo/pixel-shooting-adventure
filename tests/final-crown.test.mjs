import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePlayerProjectileHits } from '../js/game/combat-system.js';
const { FinalCrownSystem } = await import('../js/game/final-crown-system.js').catch(() => ({}));
const player = { x: 80, y: 280, width: 20, height: 20, facingX: 1 };
const target = (x, y = 280) => ({ x, y, width: 20, height: 20, health: 10000, maxHealth: 10000 });
function setup() {
  assert.equal(typeof FinalCrownSystem, 'function', 'a dedicated crown lifecycle exists');
  return { system: new FinalCrownSystem(), projectiles: [], targets: [target(400), target(500, 180), target(550, 420)] };
}

test('three staggered six-star volleys then one 120ms charge/160ms cannon, 650ms cooldown', () => {
  const s = setup();
  for (let cycle = 1; cycle <= 4; cycle++) {
    assert.equal(s.system.fire({ ...s, player }), true);
    assert.equal(s.system.fire({ ...s, player }), false);
    if (cycle < 4) {
      s.system.update(0, { ...s, player });
      assert.equal(s.projectiles.length, 1);
      for (let wing = 1; wing < 6; wing++) s.system.update(30, { ...s, player });
      assert.equal(s.projectiles.length, 6);
      assert.equal(new Set(s.projectiles.map(p => p.trackingTarget)).size, 3);
      assert.ok(s.projectiles.every(p => p.damage === 300 && p.maxLifeMs === 1800));
      s.projectiles.length = 0;
      s.system.update(500, { ...s, player });
    } else {
      s.system.update(119, { ...s, player });
      assert.equal(s.projectiles.length, 0);
      s.system.update(1, { ...s, player });
      assert.equal(s.projectiles.length, 1);
      assert.equal(s.projectiles[0].damage, 6000);
      assert.equal(s.projectiles[0].lifeMs, 160);
      s.system.update(159, { ...s, player });
      assert.equal(s.projectiles.length, 1);
      s.system.update(1, { ...s, player });
      assert.equal(s.projectiles.length, 0);
    }
  }
});

test('dead targets retarget, no targets retain finite heading, TTL and trails bounded', () => {
  const s = setup(); s.system.fire({ ...s, player }); s.system.update(0, { ...s, player });
  const star = s.projectiles[0]; star.trackingTarget.health = 0;
  s.system.update(20, { ...s, player });
  assert.ok(star.trackingTarget.health > 0);
  s.targets.length = 0;
  const heading = [star.vx, star.vy];
  s.system.update(20, { ...s, player });
  assert.deepEqual([star.vx, star.vy], heading);
  for (let i = 0; i < 100; i++) s.system.update(20, { ...s, player });
  assert.equal(s.projectiles.length, 0);
  assert.ok(star.trail.length <= 6);
});

test('caps delay acceptance, transition preserves ordinal, disabling resets and removes owned effects only', () => {
  const s = setup();
  s.projectiles.push(...Array.from({ length: 20 }, () => ({ crown: true })));
  assert.equal(s.system.fire({ ...s, player }), false);
  assert.equal(s.system.ordinal, 0);
  s.projectiles.length = 0;
  s.system.fire({ ...s, player });
  s.system.clear(s.projectiles, { preserveOrdinal: true });
  assert.equal(s.system.ordinal, 1);
  s.system.update(650, { ...s, player });
  assert.equal(s.projectiles.length, 0, 'old queue cannot fire in next scene');
  s.projectiles.push({ weaponId: 'basic_knife' });
  s.system.clear(s.projectiles);
  assert.equal(s.system.ordinal, 0);
  assert.equal(s.projectiles.length, 1);
});

test('cannon hits all intersecting enemies and Boss once via ordinary shield/curse/death callbacks', () => {
  const s = setup(); s.targets = [target(400), target(500), target(600)];
  s.targets[0].shieldActive = true; s.targets[0].shieldDamageReduction = 0.5;
  s.targets[1].curseMs = 1000; s.targets[1].damageTakenMultiplier = 1.5;
  const boss = target(700); boss.health = 100;
  const hit = []; let bossDeaths = 0;
  for (let i = 0; i < 4; i++) {
    s.system.fire({ ...s, player });
    if (i < 3) { s.system.clear(s.projectiles, { preserveOrdinal: true }); s.system.update(650, { ...s, player }); }
  }
  s.system.update(120, { ...s, player });
  const resolve = () => resolvePlayerProjectileHits({ projectiles: s.projectiles, enemies: s.targets, boss,
    onWeaponHit: ({ damage }) => hit.push(damage), onBossDefeated: () => bossDeaths++ });
  resolve(); resolve();
  assert.deepEqual(hit.sort((a, b) => a - b), [3000, 6000, 6000, 9000]);
  assert.equal(bossDeaths, 1);
});
