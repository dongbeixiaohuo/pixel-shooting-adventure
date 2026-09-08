import test from 'node:test';
import assert from 'node:assert/strict';
import { ExperienceClient } from '../js/game/experience-client.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

async function harness(t, options = {}) {
  let time = 0, utcTime = Date.parse('2026-09-08T12:00:00Z'), id = 0;
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const experience = new ExperienceClient({ storage, schedule: () => null, now: () => utcTime,
    createId: () => '00000000-0000-4000-8000-' + String(++id).padStart(12, '0'),
    fetchImpl: async () => new Response('{"version":1,"enabled":true}') });
  await experience.setConsent(true);
  const before = { raf: globalThis.requestAnimationFrame, document: globalThis.document };
  globalThis.requestAnimationFrame = () => {};
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  t.after(() => { globalThis.requestAnimationFrame = before.raf; globalThis.document = before.document; });
  const game = makeQuickEngine({ ...options, storage, experienceClient: experience, nowMonotonic: () => time });
  game.engine.renderer.render = () => {};
  return { ...game, experience, at: value => { time = value; },
    utcAt: value => { utcTime = value; }, frame: value => { time = value; game.engine.frame(value); } };
}

test('real engine lifecycle records actual starts, frozen foreground minutes, terminal stage and same-page restart', async t => {
  const { engine, experience, at, frame } = await harness(t);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'run_start').length, 0, 'constructor reset is not a start');
  engine.start('quick'); engine.skipTutorial();
  assert.equal(experience.pendingEvents.filter(e => e.type === 'run_start').length, 1);
  frame(10000); at(20000); engine.setPaused(true);
  frame(80000); at(90000); engine.resume();
  frame(129000);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'run_minute').length, 0);
  frame(131000);
  assert.equal(engine.worldTimeMs, 0);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'run_minute').length, 1);
  at(132000); engine.finishQuickRun(false); engine.recordRunResult();
  const end = experience.pendingEvents.filter(e => e.type === 'run_end');
  assert.equal(end.length, 1); assert.equal(end[0].data.outcome, 'death');
  engine.restart();
  assert.equal(experience.pendingEvents.filter(e => e.type === 'restart').length, 1);
});

test('hidden and wave-choice intervals do not count; explicit quit is distinct from just hiding the page', async t => {
  const { engine, experience, at, frame } = await harness(t);
  engine.start('quick'); engine.skipTutorial();
  frame(10000); at(20000); globalThis.document.visibilityState = 'hidden'; engine.setPageVisible(false);
  at(120000); globalThis.document.visibilityState = 'visible'; engine.setPageVisible(true);
  frame(130000);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'run_end').length, 0);
  engine.quickRun.awaitingChoice = true; engine.syncQuickPlayTime();
  frame(250000);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'run_minute').length, 0);
  at(250001); engine.quit();
  assert.equal(experience.pendingEvents.filter(e => e.type === 'run_end').at(-1)?.data.outcome, 'quit');
});

test('first effective input needs movement or a real attack, not idle frames or just starting', async t => {
  const { engine, experience, frame } = await harness(t);
  engine.start('quick'); engine.skipTutorial(); frame(100);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'first_input').length, 0);
  engine.input.setVirtualMovement(1, 0); frame(120); frame(150);
  const first = experience.pendingEvents.filter(e => e.type === 'first_input');
  assert.equal(first.length, 1); assert.equal(first[0].data.ms, 120);
});

test('only a visible, unpaused next-day effective action marks an old run active once', async t => {
  const { engine, experience, frame, utcAt } = await harness(t);
  engine.start('quick'); engine.skipTutorial(); frame(100);
  utcAt(Date.parse('2026-09-09T12:00:00Z'));
  engine.attackOrdinal = 4; frame(120);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'active_day').length, 0, 'historic attack ordinal is idle');
  engine.setPaused(true); engine.input.setVirtualMovement(1, 0); frame(150);
  assert.equal(experience.pendingEvents.filter(e => e.type === 'active_day').length, 0, 'paused movement is ignored');
  engine.resume(); engine.input.setVirtualMovement(1, 0); frame(180); frame(210);
  const activity = experience.pendingEvents.filter(e => e.type === 'active_day');
  assert.equal(activity.length, 1); assert.equal(activity[0].data.runId, experience.run.id);
});

test('a real next-day movement still records activity before that frame resolves a lethal collision', async t => {
  const { engine, experience, frame, utcAt } = await harness(t);
  engine.start('quick'); engine.skipTutorial(); frame(100);
  utcAt(Date.parse('2026-09-09T12:00:00Z'));
  engine.player.health = 1; engine.player.shieldCharges = 0; engine.player.invulnerableMs = 0;
  engine.enemies = []; engine.boss = null;
  engine.enemyProjectiles = [{ owner: 'enemy', x: 0, y: 0, width: 800, height: 600, damage: 999,
    vx: 0, vy: 0, ageMs: 0, lifeMs: 10000 }];
  engine.input.setVirtualMovement(1, 0); frame(120);
  assert.equal(engine.state, 'gameover');
  const active = experience.pendingEvents.find(e => e.type === 'active_day');
  const end = experience.pendingEvents.find(e => e.type === 'run_end');
  assert.equal(active?.data.runId, end?.data.runId);
  assert.ok(experience.pendingEvents.indexOf(active) < experience.pendingEvents.indexOf(end));
});

test('a rejected ranked ticket emits only its anonymous mode and does not prevent play', async t => {
  const { engine, experience } = await harness(t, { leaderboardClient: {
    startRun: async () => { throw Object.assign(new Error('limited'), { statusCode: 429 }); }
  } });
  engine.start('normal'); await engine.pendingLeaderboardRun;
  assert.equal(engine.state, 'playing');
  assert.deepEqual(experience.pendingEvents.find(e => e.type === 'rate_limit')?.data, { mode: 'normal' });
});
