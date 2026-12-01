import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { createProjectiles } from '../js/core/weapon-system.js';
import { AudioFeedback } from '../js/game/audio-system.js';
import { drawWeaponEffects } from '../js/game/weapon-effect-renderer.js';
import { DodgeMovementWindow } from '../js/game/dodge-movement.js';

function setup(weaponId = 'scatter_fang') {
  const { engine } = makeQuickEngine();
  engine.start('quick');
  engine.skipTutorial();
  engine.activeWeaponId = weaponId;
  engine.weaponLevels[weaponId] = 1;
  const target = engine.enemies[0];
  Object.assign(target, { x: 300, y: 220, health: 1000, maxHealth: 1000 });
  const projectile = { weaponId, attackId: 'shot:1', direction: { x: 1, y: 0 }, damage: 8, color: '#fff' };
  return { engine, target, projectile };
}

test('a casual quick starter blade splits a hollow projectile at contact without increasing damage', () => {
  const { engine } = setup('basic_knife');
  engine.input.setVirtualButton('Space', true);
  engine.processAttackInput();
  const blade = engine.playerProjectiles[0];
  const damage = blade.damage;
  const shot = { hostileAttack: true, primitive: 'aimed', counterKind: 'parry',
    parryable: true, collides: true, x: blade.x, y: blade.y, width: 8, height: 8 };
  const solid = { ...shot, counterKind: 'dodge', parryable: false };
  engine.enemyProjectiles.push(shot, solid);
  engine.handlePlayerProjectiles();
  assert.deepEqual(engine.enemyProjectiles, [solid]);
  assert.equal(blade.damage, damage);
  const split = engine.weaponEffects.items.find(item => item.style === 'split_shell');
  assert.deepEqual([split.x, split.y], [shot.x + 4, shot.y + 4]);
  engine.start('quick', 'Tester', { dailyChallenge: { day: '2026-12-02', ruleVersion: 'daily-v2' } });
  engine.input.setVirtualButton('Space', true);
  engine.processAttackInput();
  assert.ok(engine.playerProjectiles.length);
  assert.notEqual(engine.playerProjectiles[0].parriesProjectiles, true);
});

test('representative weapons have distinct local impacts, without changing target geometry or health', () => {
  const shapes = new Set();
  for (const id of ['scatter_fang', 'pierce_lance', 'chrono_cannon']) {
    const { engine, target, projectile } = setup(id);
    const before = [target.x, target.y, target.width, target.height, target.health];
    engine.renderImpactEffect({ kind: 'weapon_hit', target, projectile });
    const impact = engine.weaponEffects.items.find(e => e.kind === 'combat_strike');
    assert.ok(impact, id);
    assert.equal(impact.timeDomain, 'real');
    shapes.add(impact.style);
    assert.deepEqual([target.x, target.y, target.width, target.height, target.health], before);
  }
  assert.equal(shapes.size, 3);
});

test('ordinary scatter hits stay local and multiple pellets share one impact accent', () => {
  const { engine, target, projectile } = setup();
  for (let i = 0; i < 5; i++) engine.renderImpactEffect({ kind: 'weapon_hit', target, projectile: { ...projectile } });
  assert.equal(engine.screenImpact.remainingMs, 0);
  assert.equal(engine.weaponEffects.items.filter(e => e.kind === 'combat_strike').length, 1);
});

test('scatter damage numbers combine the same shot on the same target, without changing damage', () => {
  const { engine, target } = setup();
  engine.playerProjectiles = createProjectiles({ weaponId: 'scatter_fang', level: 1,
    origin: { x: 310, y: 230 }, direction: { x: 1, y: 0 }, attackId: 'shot:1' });
  for (const p of engine.playerProjectiles) Object.assign(p, { x: target.x, y: target.y });
  engine.handlePlayerProjectiles();
  const numbers = engine.particles.floaters.filter(f => /^-/.test(f.value));
  assert.equal(numbers.length, 1);
  assert.equal(Number(numbers[0].value.slice(1)), Math.round(1000 - target.health));
});

test('every actual incoming hit has readable centered damage text and a local impact ring, including special attacks', () => {
  for (const kind of ['projectile', 'special', 'enemy', 'boss']) {
    const { engine } = setup();
    engine.enemies = [];
    engine.boss = null;
    engine.enemyProjectiles = [];
    engine.player.invulnerableMs = 0;
    engine.player.shieldCharges = 0;
    engine.particles.reducedMotion = true;
    const damage = 17;
    const hitbox = { x: engine.player.x, y: engine.player.y, width: 24, height: 32, damage };
    if (kind === 'projectile') engine.enemyProjectiles = [{ ...hitbox, width: 8, height: 8 }];
    if (kind === 'special') engine.enemyProjectiles = [{ ...hitbox, width: 8, height: 8,
      hostileAttack: true, primitive: 'beam', attackEntityId: `hit-${kind}` }];
    if (kind === 'enemy') engine.enemies = [{ ...hitbox, visual: {} }];
    if (kind === 'boss') engine.boss = { ...hitbox, visual: {} };
    const healthBefore = engine.player.health;
    const center = { x: engine.player.x + engine.player.width / 2, y: engine.player.y + engine.player.height / 2 };
    engine.handleEnemyDamage();
    assert.equal(engine.player.health, healthBefore - damage, `${kind}: real damage must still apply`);
    const number = engine.particles.floaters.find(floater => floater.value === `-${damage}`);
    assert.ok(number, `${kind}: a hit must not rely on the health bar alone`);
    assert.equal(number.x, center.x, `${kind}: damage text follows the player center`);
    assert.equal(number.y, center.y - 12, `${kind}: damage text is above the player center`);
    const ring = engine.particles.rings.find(item => item.color === '#ff5d78');
    assert.ok(ring, `${kind}: local hit ring remains visible with reduced motion`);
    assert.equal(ring.x, center.x, `${kind}: hit ring is centered on the player`);
    assert.equal(ring.y, center.y, `${kind}: hit ring is centered on the player`);
  }
});

test('cosmetic hit feedback completes during time stop, while enemies and damaging fields stay frozen', () => {
  const { engine, target, projectile } = setup();
  engine.renderImpactEffect({ kind: 'weapon_hit', target, projectile });
  engine.particles.text(300, 200, '-8');
  engine.weaponEffects.emit({ kind: 'rune_zone', lifeMs: 1000 });
  const before = [target.x, target.y, target.health, engine.worldTimeMs];
  engine.update(1000);
  assert.deepEqual([target.x, target.y, target.health, engine.worldTimeMs], before);
  assert.equal(engine.particles.floaters.length, 0);
  assert.equal(engine.weaponEffects.items.some(e => e.kind === 'combat_strike'), false);
  assert.equal(engine.weaponEffects.items.find(e => e.kind === 'rune_zone').lifeMs, 1000);
});

test('dual wield shows each actual release at its own muzzle even while the primary is recording beam tracks', () => {
  const { engine } = setup('prism_beam');
  engine.unlockedWeapons = ['prism_beam', 'pulse_rifle'];
  engine.secondaryWeaponId = 'pulse_rifle';
  engine.player.dualWield = true;
  engine.player.counterWindowMs = 900;
  const stats = engine.getActiveWeaponStats();
  const primaryY = engine.player.y + engine.player.height / 2;
  for (let i = 0; i < 3; i++) {
    engine.weaponEffects.clear();
    engine.releaseAttack({ attackToken: String(i), startsCycle: true, sequenceIndex: 0 }, stats);
    const releases = engine.weaponEffects.items.filter(e => e.kind === 'release_signature');
    const expected = i === 2 ? [['prism_beam', primaryY], ['pulse_rifle', primaryY + 12]]
      : [['pulse_rifle', primaryY + 12]];
    assert.deepEqual(releases.map(e => [e.weaponId, e.y]), expected);
    assert.ok(engine.weaponEffects.items.filter(e => e.kind === 'counter_release').length <= 1);
  }
});

test('strong counter accent can override a recent ordinary impact instead of being throttled', () => {
  const { engine } = setup();
  engine.triggerScreenImpact(2, 100, '#fff');
  engine.triggerScreenImpact(7, 180, '#fff');
  assert.equal(engine.screenImpact.intensity, 7);
  assert.equal(engine.triggerScreenImpact(7, 180, '#fff'), false);
});

test('counter release is visibly separate and does not add damage beyond the existing formula', () => {
  const { engine, projectile } = setup();
  engine.player.counterWindowMs = 900;
  engine.applyCounterWindow(projectile);
  assert.equal(projectile.damage, Math.ceil(8 * 2.4));
  const before = projectile.damage;
  engine.emitWeaponReleaseEffect('scatter_fang', { origin: { x: 120, y: 200 }, targetPoint: { x: 300, y: 200 },
    direction: { x: 1, y: 0 }, projectiles: [projectile], command: {} });
  assert.ok(engine.weaponEffects.items.some(e => e.kind === 'counter_release' && e.timeDomain === 'real'));
  assert.equal(projectile.damage, before);
});

test('signature impact sound accents are distinct and rate limited', () => {
  let now = 0;
  const audio = new AudioFeedback({ clock: () => now, assetPlayer: { play: () => true }, contextFactory: () => null });
  for (const weaponId of ['scatter_fang', 'pierce_lance', 'chrono_cannon']) audio.playWeaponImpact(weaponId);
  const accents = audio.history.filter(e => e.name.startsWith('strike:'));
  assert.equal(accents.length, 3);
  assert.equal(new Set(accents.map(e => e.frequency)).size, 3);
  audio.playWeaponImpact('scatter_fang');
  assert.equal(audio.history.filter(e => e.name === 'strike:scatter_fang').length, 1);
  now = 500;
  audio.playWeaponImpact('scatter_fang');
  assert.equal(audio.history.filter(e => e.name === 'strike:scatter_fang').length, 2);
});

test('replay combat pacing is opt-in by completed tutorial, but daily and explicit tutorial stay unchanged', () => {
  const { engine } = makeQuickEngine();
  engine.quickProgress.tutorialComplete = true;
  engine.start('quick');
  assert.equal(engine.quickRun.combatPacing, true);
  assert.ok(engine.enemies.length >= 4);
  engine.start('quick', 'Tester', { tutorial: true });
  assert.notEqual(engine.quickRun.combatPacing, true);
  engine.start('quick', 'Tester', { dailyChallenge: { day: '2026-10-23', ruleVersion: 'daily-v2' } });
  assert.notEqual(engine.quickRun.combatPacing, true);
  assert.equal(engine.enemies.length, 1);
});

test('new impact and counter effects actually paint distinct bounded shapes', () => {
  const paths = [];
  const ctx = new Proxy({}, { get: (_, name) => (...args) => paths.push([name, ...args]), set: () => true });
  for (const style of ['fang', 'lance', 'chrono', 'counter']) {
    paths.length = 0;
    drawWeaponEffects(ctx, [{ kind: style === 'counter' ? 'counter_release' : 'combat_strike',
      style, x: 100, y: 100, radius: 32, direction: { x: 1, y: 0 }, color: '#fff', lifeMs: 100, maxLifeMs: 200 }]);
    assert.ok(paths.some(p => p[0] === 'stroke'), style);
    assert.ok(paths.every(p => p[0] !== 'fillRect' || p[3] <= 4), 'no opaque bands across the battlefield');
  }
});

test('normal movement can earn a counter at 30, 60 and 144 FPS; standing still cannot earn another', () => {
  for (const fps of [30, 60, 144]) {
    const { engine, target } = setup();
    engine.quickRun = null;
    engine.tutorial = null;
    Object.assign(target, { x: 650, y: 450, speed: 0, attackInitialDelayMs: 60000 });
    engine.player.x = 100; engine.player.y = 100;
    const nearMiss = () => ({ owner: 'enemy', x: engine.player.x + engine.player.width + 6,
      y: engine.player.y + 10, width: 8, height: 8, vx: 0, vy: 0, damage: 20, ageMs: 0, lifeMs: 5000 });
    engine.enemyProjectiles = [nearMiss()];
    engine.input.setVirtualMovement(0, 1);
    for (let frame = 0; frame < Math.ceil(fps / 10); frame++) engine.update(1000 / fps);
    assert.equal(engine.perfectDodges, 1, `${fps} FPS near miss`);
    assert.ok(engine.player.counterWindowMs > 0);
    assert.equal(engine.player.health, 100);
    engine.input.setVirtualMovement(0, 0);
    engine.update(1000 / fps);
    engine.enemyProjectiles = [nearMiss()];
    engine.player.counterWindowMs = 0;
    engine.handleEnemyDamage();
    assert.equal(engine.perfectDodges, 1, 'stationary near miss must not grant a counter');
    assert.equal(engine.player.counterWindowMs, 0);
    // The same movement evidence does not turn a real hit into a dodge.
    engine.enemyProjectiles = [{ ...nearMiss(), x: engine.player.x, y: engine.player.y }];
    engine.handleEnemyDamage();
    assert.equal(engine.player.health, 80);
    assert.equal(engine.perfectDodges, 1);
  }
});

test('dodge movement has a bounded real-time window and measures net displacement, not jitter', () => {
  const movement = new DodgeMovementWindow();
  assert.equal(movement.record(6, 0, 30), 6);
  assert.equal(movement.record(-6, 0, 30), 0);
  movement.record(0, 0, 20);
  assert.equal(movement.record(40, 0, 200), 20);
  assert.equal(movement.record(0, 0, 16), 0);
  assert.equal(movement.record(1, 0, 16), 1);
  assert.equal(movement.record(NaN, 0, 16), 0);
  for (let frame = 0; frame < 1440; frame++) movement.record(200 / 144, 0, 1000 / 144);
  assert.ok(movement.samples.length <= 15);
});
