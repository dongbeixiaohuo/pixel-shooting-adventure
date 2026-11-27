import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const KEY = 'prism-era-keepsakes-v1';
const progress = (completions = 0, daily = false) => ({ quick: { completions }, daily: { records: daily
  ? [{ day: '2026-09-06', ruleVersion: 'daily-v2', bestScore: 100, completed: true }] : [] } });
function memoryStorage() {
  const values = new Map();
  return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test('first quick victory earns a cosmetic notice without changing combat, profile or replay', () => {
  const calls = [];
  const { engine, ui, storage } = makeQuickEngine({ leaderboardClient: {
    startRun: () => { calls.push('ticket'); }, submit: () => { calls.push('submit'); }
  } });
  const profile = JSON.stringify(engine.profile);
  engine.start('quick');
  engine.skipTutorial();
  const stats = JSON.stringify(engine.progression);
  engine.finishQuickRun(true);
  assert.match(ui.last.showGameOver[3].rewardNotice ?? '', /时间学徒/);
  assert.equal(JSON.stringify(engine.progression), stats);
  assert.equal(JSON.stringify(engine.profile), profile);
  assert.deepEqual(calls, []);
  assert.equal(engine.selectKeepsake('first_clear'), false, 'selection is a menu action, not a result gate');
  engine.quit();
  assert.equal(engine.selectKeepsake('first_clear'), true);
  assert.equal(makeQuickEngine({ storage }).engine.getKeepsakesView().selected.id, 'first_clear');
  engine.start('quick');
  assert.equal(engine.progression.bladeDamageMultiplier, 1);
  assert.equal(engine.getResultFeedback().rewardNotice, '');
  engine.finishQuickRun(false);
  assert.equal(engine.getResultFeedback().rewardNotice, '');
  assert.equal(engine.getResultFeedback().keepsake.id, 'first_clear');
  engine.restart();
  assert.equal(engine.state, 'playing');
});

test('new visitors have no badge selected, no unlock and no unnecessary storage write', async () => {
  const { updateKeepsakes, getKeepsakesView } = await import('../js/game/keepsakes.js');
  const storage = memoryStorage();
  const state = updateKeepsakes(storage, null, progress());
  assert.deepEqual(state.unlocked, []);
  assert.equal(state.selected, '');
  assert.equal(state.saved, true);
  assert.equal(storage.values.size, 0);
  assert.equal(getKeepsakesView(state).selected, null);
});

test('existing milestones unlock three optional badges without streaks or repeated claims', async () => {
  const { updateKeepsakes, getKeepsakesView } = await import('../js/game/keepsakes.js');
  const storage = memoryStorage();
  const one = updateKeepsakes(storage, null, progress(1));
  assert.deepEqual(one.newlyUnlocked, ['first_clear']);
  const three = updateKeepsakes(storage, one, progress(3, true));
  assert.deepEqual(three.unlocked, ['first_clear', 'steady_hunter', 'daily_wanderer']);
  assert.deepEqual(three.newlyUnlocked, ['steady_hunter', 'daily_wanderer']);
  const again = updateKeepsakes(storage, three, progress(3, true));
  assert.deepEqual(again.newlyUnlocked, []);
  const selected = updateKeepsakes(storage, again, progress(), 'daily_wanderer');
  const later = updateKeepsakes(storage, null, progress());
  assert.equal(later.selected, 'daily_wanderer', 'earned badge survives missing old daily records');
  assert.equal(selected.selected, later.selected);
  const view = getKeepsakesView(later);
  assert.equal(view.selected.title, '棱镜旅人');
  view.items[0].title = 'changed';
  assert.equal(getKeepsakesView(later).items[0].title, '时间学徒');
  assert.equal(updateKeepsakes(storage, later, progress(), '').selected, '');
});

test('invalid counts, uncompleted daily attempts and unsupported daily rules cannot unlock', async () => {
  const { updateKeepsakes } = await import('../js/game/keepsakes.js');
  for (const value of [NaN, Infinity, -1, 0.5, '3']) {
    const source = progress(value, true);
    source.daily.records[0].ruleVersion = 'daily-v999';
    assert.deepEqual(updateKeepsakes(memoryStorage(), null, source).unlocked, []);
  }
  const source = progress(0, true);
  source.daily.records[0].completed = false;
  assert.deepEqual(updateKeepsakes(memoryStorage(), null, source).unlocked, []);
});

test('locked or injected selections are rejected without modifying saved data', async () => {
  const { updateKeepsakes } = await import('../js/game/keepsakes.js');
  const storage = memoryStorage();
  const state = updateKeepsakes(storage, null, progress(1));
  const before = storage.getItem(KEY);
  for (const id of ['steady_hunter', '<script>', null, 1]) {
    assert.throws(() => updateKeepsakes(storage, state, progress(), id), /keepsake/i);
    assert.equal(storage.getItem(KEY), before);
  }
});

test('corrupt, unknown and oversized saves are preserved while rewards remain usable in this page', async () => {
  const { updateKeepsakes } = await import('../js/game/keepsakes.js');
  for (const raw of ['{bad', JSON.stringify({ version: 2, unlocked: [], selected: '' }),
    JSON.stringify({ version: 1, unlocked: ['injected'], selected: '' }),
    JSON.stringify({ version: 1, unlocked: [], selected: 'first_clear' }), 'x'.repeat(4097)]) {
    const storage = memoryStorage();
    storage.setItem(KEY, raw);
    const result = updateKeepsakes(storage, null, progress(1), 'first_clear');
    assert.equal(result.saved, false);
    assert.equal(result.error, 'read');
    assert.equal(result.selected, 'first_clear');
    assert.equal(storage.getItem(KEY), raw);
  }
});

test('failed writes preserve in-page unlocks and selection; retry saves them without re-awarding', async () => {
  const { updateKeepsakes } = await import('../js/game/keepsakes.js');
  const storage = memoryStorage();
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('quota'); };
  const failed = updateKeepsakes(storage, null, progress(1), 'first_clear');
  assert.equal(failed.saved, false);
  assert.equal(failed.error, 'write');
  assert.equal(failed.selected, 'first_clear');
  storage.setItem = setItem;
  const retry = updateKeepsakes(storage, failed, progress());
  assert.equal(retry.saved, true);
  assert.deepEqual(retry.newlyUnlocked, []);
  assert.equal(updateKeepsakes(storage, null, progress()).selected, 'first_clear');
  const unavailable = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); } };
  assert.equal(updateKeepsakes(unavailable, null, progress(1)).saved, false);
});

test('sequential tabs merge earned badges and automatic unlocks preserve the latest selection', async () => {
  const { updateKeepsakes } = await import('../js/game/keepsakes.js');
  const storage = memoryStorage();
  const a = updateKeepsakes(storage, null, progress(1));
  const b = updateKeepsakes(storage, null, progress(0, true), 'daily_wanderer');
  const merged = updateKeepsakes(storage, a, progress(3));
  assert.deepEqual(merged.unlocked, ['first_clear', 'steady_hunter', 'daily_wanderer']);
  assert.equal(merged.selected, b.selected);
});

test('daily victory earns its badge without touching ordinary quick wins or ranked profile', () => {
  const { engine, ui } = makeQuickEngine();
  const profile = JSON.stringify(engine.profile);
  engine.start('quick', '匿名猎手', { dailyChallenge: { day: '2026-09-06', ruleVersion: 'daily-v2' } });
  engine.finishQuickRun(true);
  assert.match(ui.last.showGameOver[3].rewardNotice ?? '', /棱镜旅人/);
  assert.equal(engine.quickProgress.completions, 0);
  assert.equal(JSON.stringify(engine.profile), profile);
  engine.recordRunResult();
  assert.equal(engine.getKeepsakesView().items.filter(item => item.unlocked).length, 1);
});
