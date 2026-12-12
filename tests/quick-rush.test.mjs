import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { castRush, createRush, parseRoll, perfectRush, reportRush, rushKill, tickRush } from '../js/game/quick-rush.js';
import { QuickReplay } from '../js/game/quick-replay.js';
import { createQuickRun } from '../js/game/quick-run-system.js';
import { timebreakView } from '../js/game/timebreak.js';
import { DAILY_RULE_VERSION } from '../js/game/daily-challenge.js';

function start(seed = 0.42, roll) {
  const f = makeQuickEngine({ random: () => seed });
  f.engine.quickProgress.tutorialComplete = true;
  f.engine.start('quick', '猎手', { roll });
  return f;
}

function tick(g, frames = 1) {
  for (let i = 0; i < frames; i++) {
    g.update(50);
    g.input.endFrame();
  }
}

function pick(g, id) {
  g.quickRun.pack = 3;
  g.enemies.length = 0;
  g.advanceLevelIfClear(0);
  assert.equal(g.chooseQuickUpgrade(id), true);
}

test('first play, training, daily, campaigns and test runs stay out of rush events and sharing', () => {
  const { engine: g, ui, values } = makeQuickEngine();
  g.start('quick');
  assert.equal(g.quickRun.breaker.rush, undefined);
  g.quickProgress.tutorialComplete = true;
  g.saveQuickProgress();
  for (const options of [{ tutorial: true }, { testOrigin: true }, {
    dailyChallenge: { day: '2026-07-27', ruleVersion: DAILY_RULE_VERSION }
  }]) {
    g.start('quick', '猎手', { roll: '#rift1=7.2', ...options });
    assert.ok(!g.quickRun.breaker?.rush);
  }
  g.start('normal');
  assert.equal(g.quickRun, null);
  g.start('quick');
  assert.ok(g.quickRun.breaker.rush);
  g.testModes.toggle('god');
  g.syncTestModes();
  assert.equal(g.quickRun.breaker.rush, null);
  const previous = [...values];
  g.finishQuickRun(false);
  assert.equal(ui.last.showGameOver[3].arcade, null);
  assert.deepEqual([...values], previous);
});

test('the same challenge link reproduces random drops, enemies, run challenge and guardian without trusting any stats', () => {
  const { engine: a } = start(0.013);
  a.quickRun.formation = 77;
  const hash = reportRush(a.quickRun, false).hash;
  assert.deepEqual(parseRoll(hash), { formation: 77, seed: 13000000 });
  const { engine: b } = start(0.88, hash);
  assert.equal(b.quickRun.challenge, null);
  assert.deepEqual(b.quickRun.breaker.rush, a.quickRun.breaker.rush);
  const describe = g => g.enemies.map(e => [e.type, e.x, e.y, e.health, e.fireCooldownMs, e.phase, e.crowned]);
  for (const g of [a, b]) {
    g.spawnLevel();
    g.quickRun.pack = 3;
    g.enemies.length = 0;
    g.advanceLevelIfClear(0);
  }
  assert.deepEqual(a.quickRun.bonuses, b.quickRun.bonuses);
  for (const g of [a, b]) g.chooseQuickUpgrade('power');
  assert.deepEqual(describe(a), describe(b));
  for (const g of [a, b]) { pick(g, 'power'); pick(g, 'vitality'); }
  assert.equal(a.boss.trial, 2);
  assert.equal(b.boss.trial, a.boss.trial);
  assert.equal(b.score, 0);
  for (const invalid of ['#rift2=2.1', '#rift1=-1.5', '#rift1=2.5&score=999', '#rift1=0.kkkkkkk', '#rift1=abc.']) {
    assert.equal(parseRoll(invalid), null);
  }
});

test('a golden elite can expire without blocking the room and only a timely kill grants one homing star', () => {
  const { engine: g } = start();
  const m = g.quickRun.breaker, r = m.rush;
  Object.assign(g.quickRun, { stage: r.room, pack: r.pack });
  g.spawnLevel();
  const marked = g.enemies.at(-1);
  assert.equal(g.enemies.filter(e => e.crowned).length, 1);
  assert.ok(r.hunt > 0);
  tick(g, 90);
  assert.equal(r.hunt, 4100);
  tickRush(g, r, 4200, 4200, 4200);
  assert.equal(marked.crowned, false);
  rushKill(g, r, marked, null);
  assert.ok(!r.treasure);
  g.spawnLevel();
  const elite = g.enemies.at(-1);
  const blade = { x: elite.x, y: elite.y, width: 8, height: 8, damage: 900, pierceLeft: 1 };
  g.pushPlayerProjectiles([blade]);
  g.handlePlayerProjectiles();
  assert.ok(r.treasure);
  assert.equal(r.hunt, 0);
  const view = timebreakView(m).rush;
  view.treasure.x = -1000;
  assert.notEqual(r.treasure.x, -1000);
  tickRush(g, r, 1000, 0, 0);
  assert.equal(r.trial, -1);
  tickRush(g, r, 380, 380, 380);
  assert.equal(r.trial, r.reward);
  assert.equal(m.charge, 5);
  assert.ok(!r.treasure);
  tick(g, 4);
  g.input.setVirtualMovement(0, 1);
  tick(g);
  assert.equal(r.trial, -1);
  assert.equal(m.casts, 1);
  assert.equal(m.charge, 0);
  assert.equal(r.art, -1);
});

test('a one-shot star still lands visually after a clear without carrying damage into a fresh pack', () => {
  const { engine: g } = start();
  const m = g.quickRun.breaker, r = m.rush, target = g.enemies[0];
  r.trial = 0;
  m.charge = 5;
  g.enemies = [target];
  target.health = 1;
  tick(g, 4);
  g.input.setVirtualMovement(0, 1);
  tick(g);
  assert.equal(g.quickRun.pack, 1);
  assert.equal(r.trial, -1);
  assert.equal(r.queue.length, 0);
  assert.equal(r.effects.length, 1);
  assert.equal(r.effects[0].style, 0);
  assert.equal(r.effects[0].x, target.x + target.width / 2);
  tick(g, 4);
  assert.ok(g.enemies.length > 1 && g.enemies.every(e => e.health === e.maxHealth));
});

test('a banked star reaches an unawakened guardian fight but never replaces a permanent awakening', () => {
  for (const last of ['vitality', 'power']) {
    const { engine: g } = start();
    const m = g.quickRun.breaker, r = m.rush;
    pick(g, 'power');
    pick(g, 'power');
    r.trial = 2;
    m.charge = 5;
    pick(g, last);
    assert.equal(timebreakView(m).rush.art, last === 'power' ? '赤焰天陨' : '千镜幻影');
    tick(g, 4);
    g.input.setVirtualMovement(0, 1);
    tick(g);
    assert.equal(r.trial, -1);
    assert.equal(timebreakView(m).rush.art, last === 'power' ? '赤焰天陨' : '');
  }
});

test('a real near miss slows the world for 950 active milliseconds without slowing the hunter or stacking indefinitely', () => {
  const { engine: g } = start();
  const r = g.quickRun.breaker.rush;
  const p = g.player;
  g.dodgeMovementDistance = 16;
  p.invulnerableMs = 0;
  g.enemyProjectiles = [{ owner: 'enemy', x: p.x + p.width + 3, y: p.y, width: 8, height: 8, damage: 20, ageMs: 200, lifeMs: 2000 }];
  g.handleEnemyDamage();
  assert.equal(r.slow, 950);
  assert.equal(g.perfectDodges, 1);
  g.enemyProjectiles.length = 0;
  tick(g, 22);
  assert.equal(r.slow, 950);
  assert.equal(g.worldTimeMs, 0);
  const y = p.y;
  g.input.setVirtualMovement(0, 1);
  tick(g);
  const cost = g.timeState.worldDeltaMs / (p.y - y);
  assert.equal(r.slow, 900);
  perfectRush(r);
  assert.equal(r.slow, 900);
  tick(g, 18);
  assert.equal(r.slow, 0);
  const y2 = p.y;
  tick(g);
  assert.ok(Math.abs(cost / (g.timeState.worldDeltaMs / (p.y - y2)) - 0.32) < 0.001);
  assert.ok(y2 - y >= g.progression.speed * 0.95);
  assert.ok(p.y > y2);
});

test('four final paths each change a real cast, respect time stop and never refund charges on delayed boss hits', () => {
  for (const [picks, label, styles] of [
    [['power','power','power'], '赤焰天陨', [0]],
    [['pierce','pierce','pierce'], '万雷归一', [1, 1, 1]],
    [['vitality','vitality','vitality'], '千镜幻影', [2, 2]],
    [['pierce','vitality','power'], '时空主宰', [2, 1, 0]]
  ]) {
    const { engine: g } = start();
    for (const id of picks) pick(g, id);
    const m = g.quickRun.breaker, r = m.rush;
    assert.equal(timebreakView(m).rush.art, label);
    assert.equal(m.charge, 5);
    tick(g, 4);
    assert.equal(g.boss.health, 350);
    g.input.setVirtualMovement(0, 1);
    tick(g);
    assert.equal(m.casts, 1);
    assert.equal(m.charge, 0);
    assert.equal(g.boss.shieldActive, false);
    const health = g.boss.health;
    assert.deepEqual(r.queue.map(q => q.style), styles);
    tickRush(g, r, 500, 0, 0);
    assert.equal(r.effects.length, 0);
    tick(g, 8);
    assert.ok(g.boss.health < health);
    assert.deepEqual(r.effects.map(e => e.style), styles);
    assert.equal(m.bossHits, 0);
    assert.equal(m.charge, 0);
    assert.equal(reportRush(g.quickRun, true).clip, label);
    const snapshot = timebreakView(m).rush;
    snapshot.effects[0].x = -100;
    assert.notEqual(r.effects[0].x, -100);
    g.restart();
    assert.equal(g.quickRun.breaker.rush.queue.length, 0);
    assert.equal(g.quickRun.breaker.rush.art, -1);
  }
});

test('a real awakening beats the trial in replay selection, except for a full eight-enemy streak', () => {
  for (const streak of [0, 7, 8]) {
    const { engine: g } = start();
    const r = g.quickRun.breaker.rush;
    r.trial = 0;
    const target = g.enemies[0];
    castRush(g, r, [{ targetOnly: target }]);
    assert.equal(r.highlight.title, '赤焰天陨');
    for (let i = 0; i < streak; i++) rushKill(g, r, target);
    for (const id of ['power', 'pierce', 'vitality']) pick(g, id);
    tick(g, 4);
    g.input.setVirtualMovement(0, 1);
    tick(g);
    assert.equal(reportRush(g.quickRun, true).clip, streak === 8 ? '星爆 · 8 连破' : '时空主宰');
  }
});

test('a chain travels to actual nearby enemies at most three times, with no stale pack damage or duplicate scoring', () => {
  const { engine: g } = start();
  const m = g.quickRun.breaker, r = m.rush;
  const first = g.enemies[0];
  g.enemies = Array.from({ length: 5 }, (_, i) => ({ ...first, id: 't' + i, x: 180 + i * 70, y: 100, health: 5 }));
  g.pushPlayerProjectiles([{ x: 180, y: 100, width: 8, height: 8, damage: 10, pierceLeft: 1, timebreak: true }]);
  g.handlePlayerProjectiles();
  assert.equal(g.enemies.length, 4);
  assert.equal(r.queue.length, 1);
  for (let i = 0; i < 4; i++) {
    tickRush(g, r, 100, 100, 100);
    g.handlePlayerProjectiles();
  }
  assert.equal(g.enemies.length, 1);
  assert.equal(g.combo.count, 4);
  assert.equal(m.charge, 0);
  assert.equal(r.peak, 4);
  assert.equal(g.score, 140);
  assert.equal(r.queue.length, 0);
  rushKill(g, r, g.enemies[0], { flare: true });
  g.quickRun.pack++;
  g.spawnLevel();
  assert.equal(r.queue.length, 0);
});

test('meteor splashes close targets, lightning reaches distant targets, mirror targets only its victim', () => {
  for (const [art, near, far] of [[0, true, false], [1, true, true], [2, false, false]]) {
    const { engine: g } = start();
    const r = g.quickRun.breaker.rush;
    r.trial = art;
    const [target, second, third] = g.enemies;
    g.enemies = [target, second, third];
    for (const [i, e] of g.enemies.entries()) Object.assign(e, { x: [200, 290, 680][i], y: 200, health: 100 });
    castRush(g, r, [{ targetOnly: target }]);
    tickRush(g, r, 100, 100, 100);
    g.handlePlayerProjectiles();
    assert.ok(target.health < 100);
    assert.equal(second.health < 100, near);
    assert.equal(third.health < 100, far);
  }
});

test('run grade needs victory and uses real active time, parries, clean play and burst peak', () => {
  const q = createQuickRun(null, { combatPacing: true });
  q.breaker.rush = createRush(571);
  Object.assign(q.breaker.rush, { peak: 5, parries: 3, goal: 1 });
  q.activeMs = 60000;
  assert.equal(reportRush(q, true).grade, 'SSS');
  assert.equal(reportRush(q, false).grade, '未通关');
  assert.equal(reportRush(q, false).won, false);
  q.activeMs++;
  q.breaker.hits++;
  assert.equal(reportRush(q, true).grade, 'S');
  assert.equal(reportRush(q, true).won, false);
});

test('settled card and results never show 60 seconds for a missed 60-second award', () => {
  for (const [activeMs, seconds, won] of [[59420, 60, true], [60000, 60, true], [60001, 61, false]]) {
    const { engine: g, ui } = start();
    g.quickRun.activeMs = activeMs;
    g.playClock.reset();
    g.finishQuickRun(true);
    const [, text, , { arcade }] = ui.last.showGameOver;
    assert.ok(text.includes('游玩 ' + seconds + ' 秒'));
    assert.equal(arcade.seconds, seconds);
    assert.equal(arcade.rush.complete[1], won);
  }
});

test('the bounded local replay protects its best moment and stops sampling after a long freeze', t => {
  const before = globalThis.document;
  let allocated = 0;
  const context = { drawImage() {} };
  globalThis.document = { createElement() { allocated++; return { getContext: () => context }; } };
  t.after(() => { if (before) globalThis.document = before; else delete globalThis.document; });
  const reel = new QuickReplay();
  let mark;
  for (let i = 0; i < 420; i++) {
    if (i % 37 === 0) mark = { title: '片段' + i };
    reel.capture({}, 80, mark, true);
    assert.ok(allocated <= 41);
    assert.equal(new Set([...reel.pool, ...reel.ring, ...reel.clip]).size, allocated);
  }
  const current = reel.clip.slice();
  for (let i = 0; i < 100; i++) reel.capture({}, 80, mark, true);
  assert.deepEqual(reel.clip.slice(0, current.length), current);
  const last = reel.ring.at(-1);
  for (let i = 0; i < 5; i++) reel.capture({}, 100, mark, false);
  assert.notEqual(last, reel.ring.at(-1));
  const still = reel.ring.at(-1);
  reel.capture({}, 400, mark, false);
  assert.equal(reel.ring.at(-1), still);
  globalThis.document.createElement = () => { throw new Error('no surface'); };
  const unavailable = new QuickReplay();
  assert.doesNotThrow(() => unavailable.capture({}, 80, null, true));
  assert.equal(unavailable.failed, true);
});
