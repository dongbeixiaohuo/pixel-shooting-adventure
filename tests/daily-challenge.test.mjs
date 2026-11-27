import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuickEncounter } from '../js/game/quick-run-system.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import * as daily from '../js/game/daily-challenge.js';

const descriptor = { day: '2026-09-06', ruleVersion: 'daily-v2' };

test('daily encounters reproduce every initial entity across all stages and packs despite cosmetic randomness', () => {
  for (let stage = 1; stage <= 4; stage += 1) {
    for (let pack = 0; pack < (stage === 4 ? 1 : 4); pack += 1) {
      const first = buildQuickEncounter(stage, pack, undefined, descriptor);
      for (let i = 0; i < 37; i += 1) Math.random();
      const second = buildQuickEncounter(stage, pack, undefined, descriptor);
      assert.deepEqual(second, first, `stage ${stage}, pack ${pack}`);
    }
  }
});

test('daily start skips practice and has the same initial combat state regardless of permanent profile', () => {
  const { engine: first } = makeQuickEngine();
  const { engine: second } = makeQuickEngine();
  second.profile.unlockedWeapons.push('magic_orb');
  second.profile.hiddenRift.pity = 999;
  second.profile.resonance.basic_knife = 12;
  first.start('quick', '甲', { dailyChallenge: descriptor });
  second.start('quick', '乙', { dailyChallenge: descriptor });
  assert.equal(first.tutorial.active, false, 'the challenge has a fixed start, practice stays a separate entry');
  assert.deepEqual(first.quickRun.challenge, descriptor);
  assert.deepEqual(second.enemies, first.enemies);
  assert.deepEqual(second.player, first.player);
  assert.deepEqual(second.progression, first.progression);
  assert.deepEqual(second.getResonanceModifiers('basic_knife'), first.getResonanceModifiers('basic_knife'));
});

test('invalid or unsupported daily conditions cannot silently start a different game', () => {
  const { engine } = makeQuickEngine();
  for (const dailyChallenge of [
    {}, [], { ...descriptor, day: '2026-02-30' }, { ...descriptor, day: '2099-01-01' },
    { ...descriptor, day: '2026-9-6' }, { ...descriptor, ruleVersion: 'daily-v1' },
    { ...descriptor, seed: 123 }, { ...descriptor, health: 999 }, { ...descriptor, day: '2025-12-31' }
  ]) {
    assert.equal(engine.start('quick', '甲', { dailyChallenge }), false);
    assert.equal(engine.state, 'menu');
  }
  assert.equal(engine.start('normal', '甲', { dailyChallenge: descriptor }), false);
});

test('daily retries keep the original day and reset choices while ordinary quick clears the daily state', () => {
  const { engine } = makeQuickEngine();
  const input = { ...descriptor, day: '2026-09-01' };
  engine.start('quick', '午休', { dailyChallenge: input });
  const originalEnemies = structuredClone(engine.enemies);
  input.day = '2026-09-02';
  engine.quickRun.choices.push('power');
  engine.quickRun.activeMs = 7000;
  engine.restart();
  assert.deepEqual(engine.quickRun.challenge, { ...descriptor, day: '2026-09-01' });
  assert.equal(engine.quickRun.activeMs, 0);
  assert.deepEqual(engine.quickRun.choices, []);
  assert.deepEqual(engine.enemies, originalEnemies);
  assert.equal(engine.currentPlayerName, '午休');
  engine.start('quick');
  assert.equal(engine.quickRun.challenge, null);
  assert.equal(engine.tutorial.active, true, 'entering a challenge does not mark practice as completed');
});

test('daily results never mix with ordinary quick personal best, campaign progress or public rankings', () => {
  const calls = [];
  const { engine, ui, values } = makeQuickEngine({ leaderboardClient: {
    startRun: () => calls.push('ticket'), submit: () => calls.push('submit')
  } });
  const profile = structuredClone(engine.profile);
  const progress = structuredClone(engine.quickProgress);
  engine.start('quick', '甲', { dailyChallenge: descriptor });
  engine.score = 600;
  engine.finishQuickRun(true);
  assert.deepEqual(engine.quickProgress, progress);
  assert.deepEqual(engine.profile, profile);
  assert.deepEqual([...values.keys()], ['prism-era-daily-records-daily-v2', 'prism-era-keepsakes-v1']);
  assert.deepEqual(JSON.parse(values.get('prism-era-keepsakes-v1')),
    { version: 1, unlocked: ['daily_wanderer'], selected: '' }, 'only cosmetic IDs are stored, never scores or player names');
  assert.deepEqual(calls, []);
  assert.equal(engine.recordRunResult(), null);
  assert.match(ui.last.showGameOver[1], /每日挑战.*2026-09-06.*daily-v2/);
  assert.match(ui.last.showGameOver[1], /本机最佳 600.*已保存/);
  assert.deepEqual(ui.last.showGameOver[3].challenge, descriptor);
  assert.deepEqual(engine.getSnapshot().quickRun.challenge, descriptor);
});

test('daily best survives a new engine, lower scores and completion remain independent, and quitting does not record', () => {
  const { engine, storage, values } = makeQuickEngine();
  engine.start('quick', '不应保存代号', { dailyChallenge: descriptor });
  engine.score = 800;
  engine.finishQuickRun(false);
  const reloaded = makeQuickEngine({ storage }).engine;
  assert.equal(typeof reloaded.getDailyBest, 'function');
  assert.deepEqual(reloaded.getDailyBest(descriptor), { record: { ...descriptor, bestScore: 800, completed: false }, available: true });
  reloaded.start('quick', undefined, { dailyChallenge: descriptor });
  reloaded.score = 100;
  reloaded.finishQuickRun(true);
  assert.deepEqual(makeQuickEngine({ storage }).engine.getDailyBest(descriptor).record,
    { ...descriptor, bestScore: 800, completed: true });
  assert.equal(reloaded.dailyResult.newBest, false);
  const saved = [...values];
  assert.equal(reloaded.recordRunResult(), null, 'one terminal result is recorded once');
  reloaded.restart();
  reloaded.score = 900;
  reloaded.quit();
  assert.deepEqual([...values], saved, 'an unfinished attempt does not replace a completed result');
  assert.doesNotMatch(JSON.stringify([...values]), /不应保存代号/);
});

test('daily save failure retains page best, is disclosed on result and menu, and later successful play persists it', () => {
  const values = new Map();
  let writable = false;
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => {
    if (!writable) throw new Error('quota');
    values.set(key, value);
  } };
  const { engine, ui } = makeQuickEngine({ storage });
  engine.start('quick', undefined, { dailyChallenge: descriptor });
  engine.score = 700;
  engine.finishQuickRun(false);
  assert.match(ui.last.showGameOver[1], /保存失败.*本页最佳 700/);
  assert.equal(typeof engine.getDailyBest, 'function');
  assert.equal(engine.getDailyBest(descriptor).available, false);
  assert.equal(engine.getDailyBest(descriptor).record.bestScore, 700);
  assert.equal(makeQuickEngine({ storage }).engine.getDailyBest(descriptor).record, null);
  writable = true;
  engine.restart();
  engine.score = 100;
  engine.finishQuickRun(true);
  assert.equal(engine.getDailyBest(descriptor).available, true);
  assert.deepEqual(makeQuickEngine({ storage }).engine.getDailyBest(descriptor).record,
    { ...descriptor, bestScore: 700, completed: true });
  assert.match(ui.last.showGameOver[1], /本机最佳 700.*已保存/);
});

test('a corrupted daily archive is not overwritten by play and daily best is not queried from storage on every snapshot', () => {
  const key = 'prism-era-daily-records-daily-v2';
  const values = new Map([[key, '{corrupt']]);
  let reads = 0;
  const storage = { getItem: (name) => { reads += 1; return values.get(name) ?? null; },
    setItem: (name, value) => values.set(name, value) };
  const { engine, ui } = makeQuickEngine({ storage });
  assert.equal(typeof engine.getDailyBest, 'function');
  assert.deepEqual(engine.getDailyBest(descriptor), { record: null, available: false });
  engine.start('quick', undefined, { dailyChallenge: descriptor });
  engine.score = 30;
  engine.finishQuickRun(false);
  assert.equal(values.get(key), '{corrupt');
  assert.match(ui.last.showGameOver[1], /保存失败/);
  const before = reads;
  for (let i = 0; i < 20; i += 1) { engine.getSnapshot(); engine.getDailyBest(descriptor); }
  assert.equal(reads, before, 'UI snapshots read cached records, not synchronous storage');
});

test('menu actions attach the selected day best and never carry yesterday best to today or an unsupported link', () => {
  const { engine } = makeQuickEngine();
  engine.start('quick', undefined, { dailyChallenge: descriptor });
  engine.score = 500;
  engine.finishQuickRun(true);
  let address = 'https://game.example/?daily=2026-09-06&rules=daily-v2';
  let entry;
  const actions = daily.createDailyChallengeActions({ game: engine,
    ui: { updateDailyChallenge: (value) => { entry = value; } }, getAddress: () => address,
    getNow: () => Date.parse('2026-09-07T12:00:00Z') });
  actions.refresh();
  assert.deepEqual(entry.best, { record: { ...descriptor, bestScore: 500, completed: true }, available: true });
  address = 'https://game.example/';
  actions.refresh();
  assert.equal(entry.challenge.day, '2026-09-07');
  assert.equal(entry.best.record, null);
  address = 'https://game.example/?daily=2026-09-06&rules=unknown';
  actions.refresh();
  assert.equal(entry.best, null);
});

test('challenge day changes at Beijing midnight and past links keep their original day', () => {
  const midnight = Date.parse('2026-09-06T16:00:00Z');
  assert.equal(daily.getChallengeDay(midnight - 1), '2026-09-06');
  assert.equal(daily.getChallengeDay(midnight), '2026-09-07');
  assert.equal(typeof daily.getDailyChallengeEntry, 'function');
  const entry = daily.getDailyChallengeEntry('https://game.example/play/', midnight);
  assert.deepEqual(entry.challenge, { ...descriptor, day: '2026-09-07' });
  assert.equal(entry.fromLink, false);
  const past = daily.getDailyChallengeEntry('https://game.example/play/?daily=2026-09-06&rules=daily-v2', midnight);
  assert.deepEqual(past.challenge, descriptor);
  assert.equal(past.fromLink, true);
});

test('malformed, future and unsupported challenge links fail closed while tracking query is harmless', () => {
  assert.equal(typeof daily.getDailyChallengeEntry, 'function');
  const now = Date.parse('2026-09-06T04:00:00Z');
  const invalid = [
    '?daily=2026-02-30&rules=daily-v2', '?daily=2026-09-07&rules=daily-v2',
    '?daily=2026-09-06', '?rules=daily-v2', '?daily=&rules=daily-v2',
    '?daily=2026-09-06&daily=2026-09-06&rules=daily-v2',
    '?daily=2026-09-06&rules=daily-v2&rules=daily-v2', '?daily=not-a-date&rules=daily-v2'
  ];
  for (const query of invalid) {
    const entry = daily.getDailyChallengeEntry(`https://game.example/${query}`, now);
    assert.equal(entry.status, 'invalid', query);
    assert.equal(entry.challenge, null);
  }
  const unsupported = daily.getDailyChallengeEntry('https://game.example/?daily=2026-09-06&rules=daily-v0', now);
  assert.equal(unsupported.status, 'unsupported');
  assert.equal(unsupported.challenge, null);
  assert.match(unsupported.message, /规则.*不.*支持/);
  assert.equal(daily.getDailyChallengeEntry('https://game.example/?utm_source=friend', now).status, 'ready');
});

test('a share link contains only the fixed day and rule version, not user data or unrelated URL parameters', () => {
  assert.equal(typeof daily.createDailyChallengeUrl, 'function');
  const url = daily.createDailyChallengeUrl(descriptor, 'https://game.example/play/?name=private&runId=secret#private');
  assert.equal(url, 'https://game.example/play/?daily=2026-09-06&rules=daily-v2');
  assert.deepEqual(daily.getDailyChallengeEntry(url).challenge, descriptor);
  assert.equal(daily.createDailyChallengeUrl(descriptor, 'javascript:alert(1)'), null);
  assert.equal(daily.createDailyChallengeUrl(descriptor, 'https://name:secret@game.example/'), null);
  assert.equal(daily.createDailyChallengeUrl({ ...descriptor, ruleVersion: 'future' }, 'https://game.example'), null);
});

test('share copying reports success only after the real clipboard operation succeeds and always offers the plain URL', async () => {
  assert.equal(typeof daily.copyDailyChallengeLink, 'function');
  const url = 'https://game.example/?daily=2026-09-06&rules=daily-v2';
  assert.deepEqual(await daily.copyDailyChallengeLink(descriptor, 'https://game.example', null), { url, copied: false });
  assert.deepEqual(await daily.copyDailyChallengeLink(descriptor, 'https://game.example', {
    writeText: async () => { throw new Error('denied'); }
  }), { url, copied: false });
  let copiedText;
  assert.deepEqual(await daily.copyDailyChallengeLink(descriptor, 'https://game.example', {
    writeText: async (text) => { copiedText = text; }
  }), { url, copied: true });
  assert.equal(copiedText, url);
});

test('the actual menu actions refresh today, start anonymous play, and share the completed run rather than a later day', async () => {
  assert.equal(typeof daily.createDailyChallengeActions, 'function');
  const { engine } = makeQuickEngine();
  let now = Date.parse('2026-09-05T15:59:59Z');
  let rendered;
  let copied;
  const actions = daily.createDailyChallengeActions({ game: engine,
    ui: { updateDailyChallenge: (entry) => { rendered = entry; } },
    getAddress: () => 'https://game.example/?tracking=private', getNow: () => now,
    clipboard: { writeText: async (value) => { copied = value; } }
  });
  actions.refresh();
  assert.equal(rendered.challenge.day, '2026-09-05');
  now += 2000;
  actions.start('');
  assert.equal(rendered.challenge.day, '2026-09-06');
  assert.equal(engine.currentPlayerName, '匿名猎手');
  assert.deepEqual(engine.quickRun.challenge, descriptor);
  assert.equal(await actions.share(true), null, 'the result action cannot share an unrelated playing run');
  engine.finishQuickRun(false);
  now = Date.parse('2026-09-07T12:00:00Z');
  actions.refresh();
  await actions.share(true);
  assert.equal(copied, 'https://game.example/?daily=2026-09-06&rules=daily-v2');
});

test('an invalid incoming link cannot be started through the real menu action', () => {
  assert.equal(typeof daily.createDailyChallengeActions, 'function');
  const { engine } = makeQuickEngine();
  const actions = daily.createDailyChallengeActions({ game: engine,
    ui: { updateDailyChallenge() {} }, getAddress: () => 'https://game.example/?daily=bad&rules=daily-v2'
  });
  assert.equal(actions.start('匿名'), false);
  assert.equal(engine.state, 'menu');
});

test('daily paths vary by date but remain in safe spawn lanes', () => {
  const player = { x: 700, y: 470, width: 20, height: 20 };
  const fingerprints = new Set();
  for (const day of ['2026-09-01', '2026-09-02', '2026-09-03']) {
    const encounter = buildQuickEncounter(2, 3, player, { ...descriptor, day });
    fingerprints.add(JSON.stringify(encounter.enemies.map(({ x, y, phase }) => ({ x, y, phase }))));
    for (const enemy of encounter.enemies) assert.ok(Math.hypot(enemy.x + enemy.width / 2 - 710, enemy.y + enemy.height / 2 - 480) >= 250);
  }
  assert.equal(fingerprints.size, 3);
});

test('two real engines driven by identical continuous input reproduce all daily combat frames and completion', (t) => {
  // Control wall time as well as input; CPU execution time is not deterministic combat state.
  let now = 0;
  const first = makeQuickEngine({ nowMonotonic: () => now }).engine;
  const second = makeQuickEngine({ nowMonotonic: () => now }).engine;
  second.profile.resonance.basic_knife = 99;
  for (const engine of [first, second]) engine.start('quick', undefined, { dailyChallenge: descriptor });
  const entityState = ({ x, y, health, phase, damage, vx, vy, attackState }) => ({ x, y, health, phase, damage, vx, vy,
    attackPhase: attackState?.phase, pattern: attackState?.patternId });
  const combatState = (engine) => ({ state: engine.state, score: engine.score, worldTime: engine.worldTimeMs,
    run: engine.quickRun, player: entityState(engine.player), progression: engine.progression,
    enemies: engine.enemies.map(entityState), boss: engine.boss ? entityState(engine.boss) : null,
    projectiles: engine.enemyProjectiles.map(entityState) });
  let frames = 0;
  while (first.state === 'playing' && frames < 3000) {
    now += 50;
    for (const engine of [first, second]) {
      if (engine.quickRun.awaitingChoice) engine.chooseQuickUpgrade(['power', 'pierce', 'vitality'][engine.quickRun.stage - 1]);
      engine.input.setVirtualButton('Space', true);
      engine.input.setVirtualMovement(Math.cos(frames / 45), Math.sin(frames / 45));
      engine.update(50);
      engine.input.endFrame();
      // Simulate unrelated particles/audio consuming random numbers between runs.
      for (let i = 0; i < 13; i += 1) Math.random();
    }
    assert.deepEqual(combatState(second), combatState(first), `frame ${frames}`);
    frames += 1;
  }
  assert.equal(first.runStage, 'quick_victory');
  assert.deepEqual(first.quickRun.choices, ['power', 'pierce', 'vitality']);
  assert.equal(first.quickProgress.runs, 0);
  t.diagnostic(JSON.stringify({ kind: 'synthetic-continuous-input-not-human', day: descriptor.day, simulatedSeconds: frames * 0.05, score: first.score }));
});


test('daily relic draft is independent of each instance random stream', () => {
  const { engine: first } = makeQuickEngine();
  const { engine: second } = makeQuickEngine();
  first.random = () => 0;
  second.random = () => 0.999;
  first.start('quick', '甲', { dailyChallenge: descriptor });
  second.start('quick', '乙', { dailyChallenge: descriptor });
  for (const engine of [first, second]) {
    for (let pack = 0; pack < 4; pack++) {
      engine.enemies = [];
      engine.advanceLevelIfClear(16);
    }
    assert.equal(engine.timeRelicChoiceOpen, true);
    assert.equal(engine.timeRelicDraft.length, 3);
  }
  assert.deepEqual(first.timeRelicDraft, second.timeRelicDraft);
  assert.equal(daily.getDailyChallengeEntry('https://game.example/?daily=2026-09-06&rules=daily-v1').status, 'unsupported');
});

test('v1 stored scores are isolated from v2', () => {
  const { storage } = makeQuickEngine();
  const legacyKey = 'prism-era-daily-records-daily-v1';
  const legacy = JSON.stringify({ version: 1, records: [{ ...descriptor, ruleVersion: 'daily-v1', bestScore: 999, completed: true }] });
  storage.setItem(legacyKey, legacy);
  const { engine } = makeQuickEngine({ storage });
  assert.equal(engine.getDailyBest(descriptor).record, null);
  engine.start('quick', '甲', { dailyChallenge: descriptor });
  engine.score = 12;
  engine.finishQuickRun(false);
  assert.equal(engine.getDailyBest(descriptor).record.bestScore, 12);
  assert.equal(storage.getItem(legacyKey), legacy);
});
