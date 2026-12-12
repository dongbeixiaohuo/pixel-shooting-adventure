import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { advanceTimebreak, createTimebreak, empowerBlade, gainShards, timebreakView, shortRunOptions,
  SHARDS, STOP_MS } from '../js/game/timebreak.js';
import { buildQuickEncounter, createQuickRun, QUICK_UPGRADES } from '../js/game/quick-run-system.js';
import { getQuickAttackProfile } from '../js/game/quick-attack-data.js';
import { DAILY_RULE_VERSION, getChallengeDay } from '../js/game/daily-challenge.js';
import { BattlefieldBackgroundRenderer } from '../js/game/battlefield-background-renderer.js';
import { drawWeaponEffects } from '../js/game/weapon-effect-renderer.js';
import { drawHunterLight, drawTimebreak } from '../js/game/timebreak-renderer.js';

const player = { x: 100, y: 290, width: 20, height: 20 };
const foe = x => ({ ...player, x, health: 100 });
const daily = { day: getChallengeDay(), ruleVersion: DAILY_RULE_VERSION };

function replay(formation = 0) {
  const fixture = makeQuickEngine();
  fixture.engine.quickProgress.tutorialComplete = true;
  fixture.engine.quickProgress.runs = formation;
  fixture.engine.start('quick');
  return fixture;
}

function tick(engine, ms = 50) {
  engine.update(ms);
  engine.input.endFrame();
}

test('timebreak needs earned charge and 180 consecutive frozen milliseconds, then spends exactly once', () => {
  const m = createTimebreak();
  const update = (ms, stopped, acted, targets = [foe(50)]) =>
    advanceTimebreak(m, ms, stopped, acted, player, targets);
  update(2000, true, false);
  assert.equal(m.rest, 0);
  assert.equal(gainShards(m, SHARDS - 1), false);
  assert.equal(gainShards(m, 3), true);
  assert.equal(gainShards(m), false);
  update(STOP_MS - 1, true, false);
  assert.equal(update(1, false, true), undefined);
  assert.equal(m.rest, 0);
  update(STOP_MS, true, false);
  assert.equal(update(10, false, false), undefined);
  assert.equal(update(10, false, true, []), undefined);
  assert.equal(timebreakView(m).armed, true);
  assert.equal(update(10, false, true).length, 1);
  assert.equal(update(10, false, true), undefined);
  assert.equal(m.casts, 1);
  assert.equal(m.charge, 0);
  update(410, true, false);
  assert.equal(m.echo, null);
});

test('four closest living targets are locked individually, presentation retains no actor references', () => {
  const m = createTimebreak(), boss = foe(85);
  const enemies = [foe(710), foe(300), foe(130), foe(130), { ...foe(100), health: 0 }];
  gainShards(m, SHARDS);
  advanceTimebreak(m, 180, true, false, player, enemies, boss);
  const cuts = advanceTimebreak(m, 20, false, true, player, enemies, boss);
  assert.deepEqual(cuts.map(p => p.targetOnly), [boss, enemies[2], enemies[3], enemies[1]]);
  assert.deepEqual(cuts.map(p => p.damage), [38, 21, 21, 21]);
  const view = timebreakView(m);
  view.echo.cuts[0].x = 900;
  boss.x = 800;
  assert.equal(m.echo.cuts[0].x, 95);
  assert.equal(cuts.every(p => p.hiddenProjectile && p.pierceLeft === 1), true);
});

test('real input freezes and releases one cut per overlapping enemy without a charge refund', () => {
  const {engine} = replay();
  const m = engine.quickRun.breaker;
  for (const e of engine.enemies) Object.assign(e, {x: 500, y: 250, health: 1});
  engine.chargeTimebreak(5);
  const t = engine.worldTimeMs;
  for (let i = 0; i < 4; i++) tick(engine);
  assert.equal(engine.worldTimeMs, t);
  assert.equal(engine.getSnapshot().quickRun.breaker.armed, true);
  engine.input.setVirtualMovement(0, 1);
  tick(engine);
  assert.equal(m.casts, 1);
  assert.equal(m.charge, 0);
  assert.equal(engine.combo.count, 4);
  assert.equal(engine.score, 4 * (20 + 15));
  assert.equal(engine.quickRun.pack, 1);
  assert.equal(engine.playerProjectiles.filter(p => p.timebreak).length, 0);
  tick(engine);
  assert.equal(m.casts, 1);
});

test('a relic kill cannot be scored again by status cleanup', () => {
  const {engine} = replay();
  const target = engine.enemies[0];
  engine.enemies = [target];
  engine.applyTimeRelicBlast({x: target.x, y: target.y, radius: 100, damage: 500});
  assert.equal(engine.enemies.length, 0);
  engine.cleanupDefeatedByStatus();
  assert.equal(engine.combo.count, 1);
  assert.equal(engine.score, 20);
  assert.equal(engine.quickRun.breaker.charge, 1);
});

test('repeat stage one gives exactly the pictured relic with one choice, then only the chosen path levels', () => {
  const {engine, ui} = replay();
  const run = engine.quickRun;
  for (const tier of [1, 2, 3]) {
    run.pack = 3;
    engine.enemies.length = 0;
    engine.advanceLevelIfClear(0);
    assert.equal(engine.timeRelicChoiceOpen, false);
    const options = ui.last.showQuickChoice[1];
    const option = options.find(x => x.id === 'vitality');
    assert.equal(option.tier, tier);
    assert.equal(Boolean(option.relic), tier === 1);
    assert.equal(engine.chooseQuickUpgrade('vitality'), true);
    assert.equal(engine.chooseQuickUpgrade('power'), false);
    assert.equal(engine.timeRelicIds.length, 1);
    if (tier === 1) assert.equal(engine.timeRelicIds[0], option.relic.id);
    assert.equal(engine.player.shieldCharges, tier * (tier + 1) / 2);
    assert.equal(run.breaker.power, 0);
    assert.equal(engine.getSnapshot().quickRun.breaker.loadout, '镜甲' + 'ⅠⅡⅢ'[tier - 1]);
  }
});

test('blade path tiers change actual attacks and compose on the same projectile', () => {
  for (const rank of [1, 2, 3]) {
    const m = { ...createTimebreak(), power: rank, pierce: rank };
    for (let i = 1; i <= 5 - rank; i++) {
      const blade = {};
      empowerBlade(m, blade);
      assert.equal(blade.chainJumps, rank);
      assert.equal(blade.blastRadius, i === 5 - rank ? 100 : undefined);
    }
  }
  assert.equal(shortRunOptions(QUICK_UPGRADES, null), QUICK_UPGRADES);
});

test('returning formations and guardians rotate while tutorial and daily keep their authored boss', () => {
  const layouts = new Set(), guardians = new Set(), openings = new Set();
  for (let formation = 0; formation < 3; formation++) {
    const options = { combatPacing: true, formation };
    const encounter = buildQuickEncounter(1, 1, player, null, options);
    layouts.add(JSON.stringify(encounter.enemies.map(({x,y}) => [x,y])));
    const {boss} = buildQuickEncounter(4, 0, player, null, options);
    guardians.add(boss.visualId);
    openings.add(getQuickAttackProfile(boss).rotation[0]);
    assert.equal(boss.shieldActive, true);
    const challenge = buildQuickEncounter(4, 0, player, daily, options);
    assert.equal(challenge.boss.visualId, 'rhythm_gatekeeper');
    assert.ok(!challenge.boss.shieldActive);
    assert.equal(getQuickAttackProfile(challenge.boss), getQuickAttackProfile('quick_boss'));
  }
  assert.deepEqual([layouts.size, guardians.size, openings.size], [3, 3, 3]);
  assert.equal(buildQuickEncounter(4).boss.visualId, 'rhythm_gatekeeper');
  assert.equal(createQuickRun(daily, {combatPacing:true}).breaker, null);
});

test('each guardian loses the shield when a timebreak hits, normal hits still deal damage', () => {
  for (let formation = 0; formation < 3; formation++) {
    const {engine} = replay(formation);
    engine.quickRun.stage = 4;
    engine.level = 5;
    engine.spawnLevel();
    const b = engine.boss;
    engine.playerProjectiles.push({x: b.x, y: b.y, width: 12, height: 12, damage: 10, pierceLeft: 1, owner: 'player'});
    engine.handlePlayerProjectiles();
    assert.ok(b.health < b.maxHealth && b.health > b.maxHealth - 10);
    assert.equal(b.shieldActive, true);
    engine.chargeTimebreak(5);
    for (let i = 0; i < 4; i++) tick(engine);
    engine.input.setVirtualMovement(1, 0);
    tick(engine);
    assert.equal(b.shieldActive, false);
    assert.equal(engine.quickRun.breaker.charge, 0);
  }
});

test('new runs reset the meter, daily, training and campaign never show an armed meter', () => {
  const {engine} = replay();
  engine.chargeTimebreak(5);
  engine.start('quick');
  assert.equal(engine.quickRun.breaker.charge, 0);
  engine.start('quick', 'guest', {tutorial:true});
  assert.equal(engine.getSnapshot().quickRun.breaker, null);
  engine.start('quick', 'guest', {dailyChallenge:daily});
  assert.equal(engine.quickRun.breaker, null);
  engine.start('normal');
  assert.equal(engine.quickRun, null);
});

test('a combined blade explodes once at its target and arcs only within range', () => {
  const { engine } = replay();
  const direct = foe(420), nearby = foe(480), distant = foe(695);
  engine.enemies = [nearby, direct, distant];
  const blade = { x: direct.x, y: direct.y, width: 10, height: 10, damage: 10, pierceLeft: 1,
    weaponId: 'basic_knife', owner: 'player', vx: 10, vy: 0 };
  empowerBlade({ power: 1, pierce: 1, shots: 3 }, blade);
  engine.playerProjectiles.push(blade);
  engine.handlePlayerProjectiles();
  assert.deepEqual([direct.health, nearby.health, distant.health], [90, 87, 100]);
  const wheels = engine.weaponEffects.items.filter(e => e.kind === 'flare');
  assert.equal(wheels.length, 1);
  assert.equal(wheels[0].radius, 100);
  assert.equal(wheels[0].x, direct.x + 10);
  const arc = engine.weaponEffects.items.find(e => e.kind === 'chain');
  assert.equal(arc.targetX, nearby.x + 10);
  assert.equal(arc.color, '#bb86ff');
});

test('the four arenas share one lazy image and an unavailable atlas falls back to campaign art', () => {
  const requested = [];
  const create = src => {
    requested.push(src);
    return { src, complete: true, naturalWidth: 1448, naturalHeight: 1086 };
  };
  const bg = new BattlefieldBackgroundRenderer(create);
  const state = { level: 1, quickRun: createQuickRun(), presentation: {reduceBackgroundMotion:true} };
  const draws = [];
  for (const stage of [1,2,3,4]) {
    state.quickRun.stage = stage;
    assert.ok(bg.prepare(state));
    bg.draw({drawImage: (...args) => draws.push(args)}, state, 800, 600);
  }
  assert.deepEqual(requested, ['assets/backgrounds/quick-realms.webp']);
  assert.equal(new Set(draws.map(args => args.slice(1, 3).join(','))).size, 4);
  bg.realms.naturalWidth = 0;
  assert.ok(bg.prepare(state));
  assert.ok(requested.length > 1);
  requested.length = 0;
  const challengeBg = new BattlefieldBackgroundRenderer(create);
  challengeBg.prepare({level: 1, quickRun: createQuickRun(daily)});
  assert.ok(!requested.some(src => src.includes('quick-realms')));
});

test('reduced effects keep the wing cue and release without extra motes or blade sparks', () => {
  const render = reduced => {
    const calls = [];
    const ctx = new Proxy({}, { get: (target, key) => target[key] ?? ((...args) => calls.push([key, ...args])) });
    const breaker = {armed:true, ready:true, charge:5, echo:{x:30,y:40,left:290,cuts:[{x:20,y:70}]}};
    drawHunterLight(ctx, {worldTimeMs: 20, player, quickRun:{breaker}}, reduced);
    drawTimebreak(ctx, player, breaker, reduced);
    drawWeaponEffects(ctx, [{kind:'flare', x:21, y:35, radius:100}], 'combat', {reducedEffects:reduced});
    assert.equal(calls.filter(([k]) => k === 'save').length, calls.filter(([k]) => k === 'restore').length);
    assert.ok(calls.some(([k]) => k === 'quadraticCurveTo'));
    assert.ok(calls.some(([k,x]) => k === 'lineTo' && x === 51));
    return calls.filter(([k]) => k === 'fillRect').length;
  };
  assert.ok(render(true) < render(false));
});
