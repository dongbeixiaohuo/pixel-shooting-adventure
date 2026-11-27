import test from 'node:test';
import assert from 'node:assert/strict';
import { getWeaponStats, createProjectiles } from '../js/core/weapon-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const origin = { x: 100, y: 100 };
const direction = { x: 1, y: 0 };

function makeShot(weaponId, evolutionRouteId) {
  return createProjectiles({
    weaponId, level: 5, origin, direction, targetPoint: { x: 400, y: 100 },
    attackId: `${weaponId}:test`, modifiers: { evolutionRouteId }
  });
}

function makeCombatEngine(weaponId, evolutionRouteId) {
  const { engine } = makeQuickEngine();
  engine.start('normal');
  engine.firstUpgradeGuideShown = true;
  engine.nextLevelDelayMs = 10000;
  engine.activeWeaponId = weaponId;
  engine.player.weaponId = weaponId;
  engine.unlockedWeapons = [...new Set(['basic_knife', weaponId, 'combat_knife'])];
  engine.weaponLevels[weaponId] = 5;
  engine.weaponEvolutions[weaponId] = { id: evolutionRouteId, path: 'test' };
  engine.enemies = [];
  engine.enemyProjectiles = [];
  engine.boss = null;
  return engine;
}

test('authored evolution routes expose their concrete combat modifiers', () => {
  assert.equal(getWeaponStats('orbit_blade', 5, { evolutionRouteId: 'permanent_orbit' }).orbitLifeMs, 4800);
  assert.equal(getWeaponStats('orbit_blade', 5, { evolutionRouteId: 'echo_saw_crown' }).returnDamageMultiplier, 1.65);
  assert.ok(getWeaponStats('scatter_fang', 5, { evolutionRouteId: 'bloodspark_fan' }).projectileCount
    > getWeaponStats('scatter_fang', 5).projectileCount);
  assert.ok(getWeaponStats('spirit_bell', 5, { evolutionRouteId: 'choir_of_echoes' }).summonFireCooldownMs
    < getWeaponStats('spirit_bell', 5).summonFireCooldownMs);
  assert.ok(getWeaponStats('corrosive_hex', 5, { evolutionRouteId: 'green_malediction' }).curseMs
    >= getWeaponStats('corrosive_hex', 5).curseMs + 1200);
  assert.ok(getWeaponStats('singularity_lotus', 5, { evolutionRouteId: 'whitehole_lotus' }).pullRadius
    > getWeaponStats('singularity_lotus', 5).pullRadius);
  assert.ok(getWeaponStats('starfall_staff', 5, { evolutionRouteId: 'astral_guidance' }).homingStrength
    > getWeaponStats('starfall_staff', 5).homingStrength);
  assert.ok(getWeaponStats('rune_codex', 5, { evolutionRouteId: 'verdant_seal' }).zoneRadius
    > getWeaponStats('rune_codex', 5).zoneRadius);
});

test('echo saw crown empowers only the inbound damage phase', () => {
  const [blade] = makeShot('orbit_blade', 'echo_saw_crown');
  const originalDamage = blade.damage;
  const player = { x: 100, y: 100, width: 20, height: 20 };
  updateProjectiles([blade], blade.maxLifeMs / 2 + 1, player);
  assert.equal(blade.returnPhase, 'inbound');
  assert.equal(blade.damage, originalDamage * 1.65);
  const empoweredDamage = blade.damage;
  updateProjectiles([blade], 10, player);
  assert.equal(blade.damage, empoweredDamage, 'return empowerment is applied once');
});

test('vital razor bloom creates a real non-recursive kill blast', () => {
  const engine = makeCombatEngine('basic_knife', 'vital_razor_bloom');
  const victim = { ...engine.player, id: 'victim', x: 180, y: 100, width: 20, height: 20,
    health: 1, maxHealth: 20, shieldActive: false, color: '#fff', rank: 'basic' };
  const neighbor = { ...victim, id: 'neighbor', x: 205, health: 100, maxHealth: 100 };
  engine.enemies = [victim, neighbor];
  const [blade] = makeShot('basic_knife', 'vital_razor_bloom');
  Object.assign(blade, { x: 180, y: 100, pierceLeft: 99 });
  engine.playerProjectiles = [blade];
  engine.handlePlayerProjectiles();
  assert.equal(engine.enemies.includes(victim), false);
  assert.ok(engine.playerProjectiles.some(projectile => projectile.visualType === 'razor_bloom'));
  engine.handlePlayerProjectiles();
  assert.ok(neighbor.health < 100, 'the bloom damages a nearby enemy through normal collision resolution');
  assert.equal(engine.playerProjectiles.filter(projectile => projectile.visualType === 'razor_bloom').length, 1);
});

test('execution and distance routes alter actual incoming damage', () => {
  const executionEngine = makeCombatEngine('scatter_fang', 'shatter_maw');
  const enemy = { ...executionEngine.player, id: 'low', x: 180, y: 100, width: 20, height: 20,
    health: 24, maxHealth: 100, shieldActive: false, color: '#fff', rank: 'basic' };
  executionEngine.enemies = [enemy];
  const [pellet] = makeShot('scatter_fang', 'shatter_maw');
  Object.assign(pellet, { x: 180, y: 100, pierceLeft: 99 });
  executionEngine.playerProjectiles = [pellet];
  executionEngine.handlePlayerProjectiles();
  assert.equal(executionEngine.enemies.length, 0, 'a non-boss target at 24% health is executed');

  const distanceEngine = makeCombatEngine('pulse_rifle', 'deadeye_pulse');
  const farEnemy = { ...enemy, id: 'far', x: 620, health: 1000, maxHealth: 1000 };
  distanceEngine.enemies = [farEnemy];
  const [pulse] = makeShot('pulse_rifle', 'deadeye_pulse');
  Object.assign(pulse, { x: 620, y: 100, pierceLeft: 99 });
  distanceEngine.playerProjectiles = [pulse];
  distanceEngine.handlePlayerProjectiles();
  assert.equal(farEnemy.health, 1000 - pulse.damage * 1.6);
});

test('nullstorm hits refund the next real weapon cooldown and phase rifle lowers action cost', () => {
  const engine = makeCombatEngine('void_repeater', 'nullstorm_chain');
  engine.lastShotAt = 1000;
  engine.enemies = Array.from({ length: 3 }, (_, index) => ({
    ...engine.player, id: `void-${index}`, x: 180, y: 100, width: 20, height: 20,
    health: 1000, maxHealth: 1000, shieldActive: false, color: '#fff', rank: 'basic'
  }));
  const [shot] = makeShot('void_repeater', 'nullstorm_chain');
  Object.assign(shot, { x: 180, y: 100, pierceLeft: 99, hitAllTargets: true });
  engine.playerProjectiles = [shot];
  engine.handlePlayerProjectiles();
  assert.equal(engine.lastShotAt, 820);

  let actionMs = 0;
  engine.time.queueActionTime = value => { actionMs += value; };
  engine.activeWeaponId = 'pulse_rifle';
  engine.weaponLevels.pulse_rifle = 5;
  engine.weaponEvolutions.pulse_rifle = { id: 'phase_rifle', path: 'tempo' };
  engine.lastShotAt = -Infinity;
  engine.tryShoot();
  assert.equal(actionMs, 36 * 0.65);
});

test('dual wield fires the real secondary weapon once instead of duplicating the active weapon', () => {
  const engine = makeCombatEngine('basic_knife', 'wind_blade_array');
  engine.secondaryWeaponId = 'combat_knife';
  engine.weaponLevels.combat_knife = 5;
  engine.player.dualWield = true;
  engine.player.dualWieldMs = 3600;
  engine.tryShoot();
  assert.deepEqual(new Set(engine.playerProjectiles.map(projectile => projectile.weaponId)),
    new Set(['basic_knife', 'combat_knife']));
  assert.equal(engine.playerProjectiles.filter(projectile => projectile.weaponId === 'basic_knife').length, 3,
    'the evolved primary keeps its own three-blade pattern without a duplicate cast');
  assert.equal(engine.playerProjectiles.filter(projectile => projectile.weaponId === 'combat_knife').length, 1);
  const secondary = engine.playerProjectiles.find(projectile => projectile.weaponId === 'combat_knife');
  assert.equal(secondary.secondaryWeapon, true);
  assert.equal(secondary.baseAttackDamage, getWeaponStats('combat_knife', 5).damage * 0.65);
});

test('secondary singularity scales both the field and the collapse after absorbing a shot', () => {
  const cast = dual => {
    const engine = makeCombatEngine(dual ? 'basic_knife' : 'singularity_lotus', null);
    engine.unlockedWeapons.push('singularity_lotus');
    engine.weaponLevels.singularity_lotus = 5;
    engine.secondaryWeaponId = dual ? 'singularity_lotus' : null;
    engine.player.dualWield = dual;
    engine.tryShoot();
    const field = engine.playerProjectiles.find(p => p.persistentType === 'singularity');
    const direct = field.damage;
    field.ageMs = field.activationDelayMs;
    engine.enemyProjectiles = [{ x: field.x + field.width / 2, y: field.y + field.height / 2, width: 6, height: 6 }];
    engine.handleSingularityAbsorption();
    assert.equal(field.storedShots, 1);
    updateProjectiles(engine.playerProjectiles, 2000, engine.player, { onExpire: p => engine.handlePlayerProjectileExpire(p) });
    const finisher = engine.playerProjectiles.find(p => p.visualType === 'lotus_collapse');
    assert.ok(finisher);
    return { direct, terminal: finisher.damage };
  };
  const single = cast(false), secondary = cast(true);
  assert.ok(Math.abs(secondary.direct - single.direct * 0.65) < 1e-9);
  assert.ok(Math.abs(secondary.terminal - single.terminal * 0.65) < 1e-9);
});
