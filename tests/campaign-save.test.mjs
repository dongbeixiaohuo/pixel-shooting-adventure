import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const KEY = 'prism-era-campaign-checkpoint-v1';
function nextLevel(engine) {
  engine.enemies = [];
  engine.advanceLevelIfClear(16);
  engine.performUpgrade('speed');
  engine.closeUpgrade();
  assert.equal(engine.level, 2);
}

test('menu campaign saves each entrance and a new engine continues without a ranked ticket', async () => {
  const { engine, storage, values } = makeQuickEngine();
  assert.equal(typeof engine.startCampaign, 'function');
  assert.deepEqual(engine.startCampaign('歇一会'), { started: true });
  assert.equal(JSON.parse(values.get(KEY)).level, 1);
  nextLevel(engine);
  const entrance = JSON.parse(values.get(KEY));
  assert.equal(entrance.level, 2);
  assert.equal(entrance.upgradeLevels.speed, 2);
  engine.player.health = 1;
  engine.gems.normal = 500;
  engine.score += 500;
  engine.quit();
  assert.deepEqual(JSON.parse(values.get(KEY)), entrance, 'quit must not turn a level entrance into a mid-fight save');
  const calls = [];
  const resumed = makeQuickEngine({ storage, leaderboardClient: {
    startRun() { calls.push('ticket'); return Promise.resolve({ runId: 'wrong' }); },
    submit() { calls.push('submit'); return Promise.resolve({}); }
  } }).engine;
  assert.equal(resumed.resumeSavedCampaign(), true);
  assert.equal(resumed.level, 2);
  assert.equal(resumed.player.health, entrance.health);
  assert.equal(resumed.gems.normal, entrance.gems.normal);
  assert.equal(resumed.score, entrance.score);
  assert.equal(resumed.currentPlayerName, '歇一会');
  resumed.recordRunResult();
  await resumed.pendingLeaderboardSubmission;
  assert.deepEqual(calls, []);
  assert.equal(resumed.getSavedLeaderboard().length, 0);
  resumed.restart();
  assert.equal(resumed.level, 2);
  assert.equal(resumed.leaderboardRunStatus, 'checkpoint');
});

test('starting a new campaign requires confirmation for the exact saved record', () => {
  const { engine, values } = makeQuickEngine();
  assert.equal(typeof engine.startCampaign, 'function');
  engine.startCampaign('旧存档');
  nextLevel(engine);
  engine.quit();
  const raw = values.get(KEY);
  const result = engine.startCampaign('新战役');
  assert.equal(result.confirmReplacement, true);
  assert.equal(result.expectedRaw, raw);
  assert.equal(engine.state, 'menu');
  assert.equal(values.get(KEY), raw);
  // A tab changed the slot while the confirmation was visible.
  values.set(KEY, raw.replace('旧存档', '另一个页面'));
  const changed = values.get(KEY);
  assert.equal(engine.startCampaign('新战役', { replaceCheckpoint: raw }).confirmReplacement, true);
  assert.equal(values.get(KEY), changed);
  assert.deepEqual(engine.startCampaign('新战役', { replaceCheckpoint: changed }), { started: true });
  assert.equal(JSON.parse(values.get(KEY)).level, 1);
  assert.equal(JSON.parse(values.get(KEY)).playerName, '新战役');
});

test('corrupt and incompatible saves are preserved until an explicit replacement', () => {
  const { engine, values } = makeQuickEngine();
  assert.equal(typeof engine.refreshCampaignSave, 'function');
  for (const raw of ['{broken', '{"version":999}', 'x'.repeat(32769)]) {
    values.set(KEY, raw);
    engine.refreshCampaignSave();
    assert.equal(engine.getCampaignSaveView().status, 'invalid');
    assert.equal(engine.resumeSavedCampaign(), false);
    assert.equal(engine.state, 'menu');
    assert.equal(engine.startCampaign('新局').confirmReplacement, true);
    assert.equal(values.get(KEY), raw);
  }
  const raw = values.get(KEY);
  engine.startCampaign('新局', { replaceCheckpoint: raw });
  assert.equal(JSON.parse(values.get(KEY)).version, 1);
});

test('write failure keeps the previous entrance and retries the latest entrance without resetting play', () => {
  const values = new Map();
  let fail = false;
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) { if (key === KEY && fail) throw new Error('quota'); values.set(key, value); }
  };
  const { engine } = makeQuickEngine({ storage });
  assert.equal(typeof engine.startCampaign, 'function');
  engine.startCampaign();
  const old = values.get(KEY);
  fail = true;
  nextLevel(engine);
  assert.equal(values.get(KEY), old);
  assert.equal(engine.getCampaignSaveView().error, 'write');
  assert.equal(engine.getCampaignSaveView().canRetry, true);
  engine.player.health = 8;
  const player = engine.player;
  assert.equal(engine.retryCampaignSave(), false);
  fail = false;
  assert.equal(engine.retryCampaignSave(), true);
  assert.equal(engine.player, player);
  assert.equal(engine.player.health, 8);
  assert.equal(JSON.parse(values.get(KEY)).level, 2);
  assert.equal(JSON.parse(values.get(KEY)).health, 100, 'retry still saves the entrance, not the current player');
  assert.equal(engine.getCampaignSaveView().error, null);
});

test('unavailable storage does not block play or claim success and can recover when it becomes writable', () => {
  let blocked = true;
  const values = new Map();
  const storage = {
    getItem(key) { if (blocked) throw new Error('denied'); return values.get(key) ?? null; },
    setItem(key, value) { if (blocked) throw new Error('denied'); values.set(key, value); }
  };
  const { engine } = makeQuickEngine({ storage });
  assert.equal(typeof engine.startCampaign, 'function');
  assert.deepEqual(engine.startCampaign(), { started: true });
  assert.equal(engine.state, 'playing');
  assert.equal(engine.getCampaignSaveView().status, 'unavailable');
  assert.equal(engine.getCampaignSaveView().error, 'read');
  assert.equal(engine.resumeSavedCampaign(), false);
  blocked = false;
  assert.equal(engine.retryCampaignSave(), true);
  assert.equal(JSON.parse(values.get(KEY)).level, 1);
});

test('another page updating the slot prevents stale autosave, retry and completion cleanup', () => {
  const { engine, storage, values } = makeQuickEngine();
  assert.equal(typeof engine.startCampaign, 'function');
  engine.startCampaign('页面一');
  const other = makeQuickEngine({ storage }).engine;
  other.resumeSavedCampaign();
  nextLevel(other);
  const newer = values.get(KEY);
  engine.refreshCampaignSave();
  assert.equal(engine.getCampaignSaveView().error, 'conflict', 'storage events must show the conflict before another autosave');
  nextLevel(engine);
  assert.equal(engine.getCampaignSaveView().error, 'conflict');
  assert.equal(engine.getCampaignSaveView().canRetry, false);
  assert.equal(engine.retryCampaignSave(), false);
  engine.level = 55;
  engine.completeCampaign();
  assert.equal(values.get(KEY), newer);
});

test('completion clears only this campaign slot and hidden trial never recreates a campaign save', () => {
  const { engine, storage, values } = makeQuickEngine();
  assert.equal(typeof engine.startCampaign, 'function');
  engine.startCampaign();
  values.set('unrelated', 'keep');
  engine.level = 55;
  engine.completeCampaign();
  assert.equal(makeQuickEngine({ storage }).engine.resumeSavedCampaign(), false);
  assert.equal(engine.getCampaignSaveView().status, 'empty');
  assert.equal(values.get('unrelated'), 'keep');
  engine.hiddenRift.opened = true;
  engine.enterHiddenTrial();
  engine.retryCampaignSave();
  assert.equal(makeQuickEngine({ storage }).engine.resumeSavedCampaign(), false);
});

test('quick and survival runs do not read or alter the campaign slot during frame snapshots', () => {
  const { engine, storage, values } = makeQuickEngine();
  assert.equal(typeof engine.startCampaign, 'function');
  engine.startCampaign();
  const saved = values.get(KEY);
  let reads = 0;
  const read = storage.getItem;
  storage.getItem = (key) => { if (key === KEY) reads += 1; return read(key); };
  for (const mode of ['quick', 'survival']) {
    engine.start(mode);
    if (mode === 'quick') engine.skipTutorial();
    for (let i = 0; i < 10; i += 1) engine.getSnapshot();
    assert.equal(values.get(KEY), saved);
  }
  assert.equal(reads, 0, 'no campaign storage access in the frame hot path or unrelated mode start');
});

test('failed completion cleanup is visible and can be retried from the menu without recreating a point', () => {
  let fail = false;
  const values = new Map();
  const { engine } = makeQuickEngine({ storage: {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) { if (key === KEY && fail) throw new Error('quota'); values.set(key, value); }
  } });
  engine.startCampaign();
  const previous = values.get(KEY);
  fail = true;
  engine.level = 55;
  engine.completeCampaign();
  engine.finishFinale();
  assert.equal(engine.getCampaignSaveView().completed, true);
  assert.equal(engine.getCampaignSaveView().error, 'write');
  assert.equal(values.get(KEY), previous);
  fail = false;
  assert.equal(engine.retryCampaignSave(), true);
  assert.equal(values.get(KEY), 'null');
  assert.equal(engine.resumeSavedCampaign(), false);
});

test('a silently ignored storage write is not reported as a saved entrance', () => {
  const { engine } = makeQuickEngine({ storage: { getItem: () => null, setItem() {} } });
  engine.startCampaign();
  assert.equal(engine.getCampaignSaveView().error, 'write');
  assert.equal(engine.getCampaignSaveView().status, 'empty');
});
