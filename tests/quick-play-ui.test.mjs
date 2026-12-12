import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { UIController } from '../js/game/ui-controller.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { getDailyChallengeEntry } from '../js/game/daily-challenge.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function mountUi(t) {
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], {
    id: match[1], value: '', textContent: '', dataset: {}, style: {}, hidden: false, disabled: false,
    handlers: new Map(),
    classList: { toggle() {}, contains() { return false; } },
    addEventListener(type, handler) { this.handlers.set(type, handler); },
    setAttribute() {},
    focus() {},
    querySelectorAll() { return []; }
  }]));
  const previous = globalThis.document;
  globalThis.document = { querySelectorAll: () => elements.values(), getElementById: (id) => elements.get(id) ?? null, addEventListener() {} };
  t.after(() => { globalThis.document = previous; });
  return { ui: new UIController(), elements };
}

test('short-run results name the current mode and offer a direct full campaign start', t => {
  const { ui, elements } = mountUi(t);
  const { engine } = makeQuickEngine();
  ui.bind({ start: (mode, name, options) => engine.startCampaign(name, options) });
  assert.ok(elements.has('gameOverCampaignBtn'));
  for (const victory of [true, false]) {
    engine.start('quick'); engine.finishQuickRun(victory);
    ui.showGameOver(true, '短局结束', '结果', engine.getResultFeedback(victory));
    assert.equal(elements.get('gameOverCampaignBtn').hidden, false);
    assert.equal(elements.get('gameOverRestartBtn').textContent, '再玩一局短局');
  }
  elements.get('gameOverCampaignBtn').handlers.get('click')();
  assert.equal(engine.mode, 'normal');
  assert.equal(engine.quickRun, null);
  assert.equal(engine.level, 1);
  ui.showGameOver(true, '战役结束', '结果', engine.getResultFeedback());
  assert.equal(elements.get('gameOverCampaignBtn').hidden, true);
});

test('local result previews the guardian actually encountered on the next run', t => {
  const { ui, elements } = mountUi(t);
  const { engine } = makeQuickEngine();
  engine.quickProgress.tutorialComplete = true;
  engine.start('quick');
  for (let run = 0; run < 3; run++) {
    engine.finishQuickRun(false);
    ui.showGameOver(true, '本局结束', '再试', engine.getResultFeedback());
    const html = elements.get('arcadeMedals').innerHTML;
    assert.equal(elements.get('quickTrophies').hidden, false);
    assert.equal(typeof elements.get('saveQuickCard').onclick, 'function');
    engine.start('quick');
    engine.quickRun.stage = 4;
    engine.level = 5;
    engine.spawnLevel();
    assert.ok(html.includes(engine.boss.name));
    assert.ok(html.includes('data-guardian="' + engine.boss.visualId + '"'));
  }
  ui.showGameOver(true, '结束', '结束', { mode: 'normal' });
  assert.equal(elements.get('arcadeMedals').hidden, true);
  assert.equal(elements.get('quickTrophies').hidden, true);
  assert.equal(elements.get('saveQuickCard').onclick, null);
});

test('choice copy distinguishes keeping a fusion from unlocking it and escapes both text fields', t => {
  const { ui, elements } = mountUi(t);
  ui.showQuickChoice(true, [true, false].map((retained, i) => ({
    id: i ? 'power' : 'vitality', title: '强化', tier: 2, description: '升级效果',
    retained, fusion: { name: '<星>', detail: '格挡 & 反击' }
  })), 3);
  const html = elements.get('quickChoices').innerHTML;
  assert.match(html, /保留 · &lt;星&gt;/);
  assert.match(html, /激活 · &lt;星&gt;/);
  assert.match(html, /格挡 &amp; 反击/);
});

test('anonymous feedback is optional, native, closed by default and after both main result actions', t => {
  const { ui, elements } = mountUi(t);
  assert.ok(elements.has('experienceConsent'), 'an explicit labelled opt-in control is required');
  assert.match(html, /<details id="experienceSettings" class="comfort-settings">/);
  assert.match(html, /<label[^>]*>[\s\S]*id="experienceConsent"/);
  assert.ok(html.indexOf('id="experienceFeedbackPanel"') > html.indexOf('id="gameOverQuitBtn"'));
  const actions = [];
  ui.bind({ setExperienceConsent: value => actions.push(value), retryExperience: () => actions.push('retry'),
    sendExperienceFeedback: value => actions.push(value) });
  ui.updateExperience({ consented: false, status: 'off', queued: 0, dropped: 0, canFeedback: false, feedbackStatus: 'unavailable' });
  assert.equal(elements.get('experienceConsent').checked, false);
  assert.equal(elements.get('experienceFeedbackForm').hidden, true);
  elements.get('experienceConsent').handlers.get('change')({ currentTarget: { checked: true } });
  ui.updateExperience({ consented: true, status: 'sent', queued: 0, dropped: 0, canFeedback: true, death: true, feedbackStatus: 'ready' });
  elements.get('experienceRelaxed').value = '3'; elements.get('experienceUnderstood').value = '2';
  elements.get('experienceFeedbackForm').handlers.get('submit')({ preventDefault() {} });
  assert.deepEqual(actions, [true, { relaxed: 3, understood: 2 }]);
  ui.updateExperience({ consented: true, status: 'failed', queued: 2, dropped: 0, canFeedback: true, death: true, feedbackStatus: 'queued' });
  assert.match(elements.get('experienceFeedbackStatus').textContent, /未发送|失败/);
  assert.equal(elements.get('experienceFeedbackRetry').hidden, false);
  assert.equal(elements.get('experienceFeedbackSubmit').disabled, true);
  ui.showGameOver(false); ui.showGameOver(true, 'next');
  assert.equal(elements.get('experienceRelaxed').value, '');
  assert.equal(elements.get('experienceFeedbackPanel').open, false);
});

test('feedback completion restores focus before native hiding or disabling loses the active control', t => {
  const { ui, elements } = mountUi(t);
  const doc = ui.modalFocus.doc;
  for (const [id, property, destination] of [
    ['experienceFeedbackSubmit', 'disabled', 'gameOverRestartBtn'],
    ['experienceFeedbackRetry', 'hidden', 'gameOverRestartBtn'],
    ['experienceRetryBtn', 'hidden', 'experienceConsent']
  ]) {
    const control = elements.get(id), target = elements.get(destination);
    const state = { consented: true, status: 'failed', queued: 1, dropped: 0,
      canFeedback: true, death: true, feedbackStatus: id === 'experienceFeedbackSubmit' ? 'ready' : 'queued' };
    ui.updateExperience(state);
    let value = control[property];
    Object.defineProperty(control, property, { configurable: true,
      get: () => value, set: next => {
        value = next;
        if (next && doc.activeElement === control) doc.activeElement = null;
      } });
    doc.activeElement = control;
    target.focus = () => { doc.activeElement = target; };
    ui.updateExperience({ ...state, status: 'sent', queued: 0, feedbackStatus: 'sent' });
    assert.equal(doc.activeElement, target, id);
  }
});

test('optional keepsake menu shows locked choices and saves through explicit native controls', (t) => {
  const { ui, elements } = mountUi(t);
  assert.ok(elements.get('keepsakeSelect'), 'cosmetic selection needs a labelled menu control');
  const calls = [];
  ui.bind({ selectKeepsake: id => calls.push(id), retryKeepsakes: () => calls.push('retry') });
  const item = { id: 'first_clear', title: '时间学徒', symbol: '◇', requirement: '通关 1 次轻松短局', unlocked: false };
  ui.updateKeepsakes({ items: [item], selected: null, saved: true });
  assert.equal(elements.get('keepsake-first_clear').disabled, true);
  assert.equal(elements.get('keepsakeSelect').value, '');
  assert.match(elements.get('keepsake-first_clear').textContent, /通关 1 次/);
  ui.updateKeepsakes({ items: [{ ...item, unlocked: true }], selected: item, saved: false, error: 'write' });
  assert.equal(elements.get('keepsake-first_clear').disabled, false);
  assert.match(elements.get('keepsakeSaveStatus').textContent, /未保存.*本页/);
  assert.equal(elements.get('retryKeepsakesBtn').hidden, false);
  elements.get('keepsakeSelect').handlers.get('change')({ currentTarget: { value: 'first_clear' } });
  elements.get('retryKeepsakesBtn').handlers.get('click')();
  assert.deepEqual(calls, ['first_clear', 'retry']);
  let focused = false;
  elements.get('keepsakeSelect').focus = () => { focused = true; };
  ui.modalFocus.doc.activeElement = elements.get('retryKeepsakesBtn');
  ui.updateKeepsakes({ items: [{ ...item, unlocked: true }], selected: item, saved: true });
  assert.equal(focused, true);
  assert.equal(elements.get('retryKeepsakesBtn').hidden, true);
  assert.match(html, /<label for="keepsakeSelect">/);
  assert.match(html, /<details id="keepsakesPanel" class="comfort-settings">/);
});

test('cosmetic result notice follows restart controls and disappears in a new result', (t) => {
  const { ui, elements } = mountUi(t);
  assert.ok(elements.get('resultRewardNotice'), 'unlocks should be visible without a claim modal');
  ui.showGameOver(true, 'stats', '完成', { rewardNotice: '新纪念：时间学徒', keepsake: { id: 'first_clear', title: '<称号>', symbol: '◇' } });
  assert.equal(elements.get('resultRewardNotice').textContent, '新纪念：时间学徒');
  assert.equal(elements.get('resultKeepsake').textContent, '◇ <称号>');
  assert.equal(elements.get('resultKeepsake').dataset.keepsake, 'first_clear');
  assert.ok(html.indexOf('id="gameOverRestartBtn"') < html.indexOf('id="resultRewardNotice"'));
  ui.showGameOver(false);
  ui.showGameOver(true, 'next');
  assert.equal(elements.get('resultRewardNotice').hidden, true);
  assert.equal(elements.get('resultKeepsake').hidden, true);
});

test('campaign entry and pause distinguish a saved entrance from a failed or corrupt save', (t) => {
  const { ui } = mountUi(t);
  assert.equal(typeof ui.updateCampaignSave, 'function');
  ui.updateCampaignSave({ status: 'ready', level: 12, playerName: '<猎手>', active: true, error: null, canRetry: false });
  assert.equal(ui.refs.continueCampaignBtn.disabled, false);
  assert.match(ui.refs.continueCampaignBtn.textContent, /第 12 关.*非排名/);
  assert.match(ui.refs.campaignSaveStatus.textContent, /<猎手>/);
  assert.match(ui.refs.pauseCampaignSaveStatus.textContent, /已保存.*关内/);
  ui.updateCampaignSave({ status: 'ready', level: 11, active: true, error: 'write', canRetry: true });
  assert.match(ui.refs.pauseCampaignSaveStatus.textContent, /保存失败.*第 11 关/);
  assert.equal(ui.refs.retryCampaignSaveBtn.hidden, false);
  ui.updateCampaignSave({ status: 'invalid', active: false, error: null, canRetry: false });
  assert.equal(ui.refs.continueCampaignBtn.disabled, true);
  assert.match(ui.refs.campaignSaveStatus.textContent, /损坏.*保留/);
  assert.equal(ui.refs.pauseCampaignSaveStatus.hidden, true);
});

test('new campaign replacement confirmation can be cancelled and is bound to the reviewed record', (t) => {
  const { ui } = mountUi(t);
  const oldConfirm = globalThis.confirm;
  t.after(() => { globalThis.confirm = oldConfirm; });
  const calls = [];
  const start = (...args) => { calls.push(args); return { confirmReplacement: true, expectedRaw: 'old-slot' }; };
  globalThis.confirm = () => false;
  ui.requestStart('normal', start);
  assert.equal(calls.length, 1);
  globalThis.confirm = (message) => { assert.match(message, /替换.*无法恢复/); return true; };
  ui.requestStart('normal', start);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], ['normal', '匿名猎手', { replaceCheckpoint: 'old-slot' }]);
});

test('campaign continue and save retry use the visible entry and pause actions', (t) => {
  const { ui, elements } = mountUi(t);
  assert.ok(elements.get('continueCampaignBtn'), 'persistent continuation needs a menu entry');
  const calls = [];
  ui.bind({ continueCampaign: () => calls.push('continue'), retryCampaignSave: () => calls.push('retry') });
  elements.get('continueCampaignBtn').handlers.get('click')();
  elements.get('retryCampaignSaveBtn').handlers.get('click')();
  elements.get('menuRetryCampaignSaveBtn').handlers.get('click')();
  assert.deepEqual(calls, ['continue', 'retry', 'retry']);
});

test('campaign retry success and an unavailable continue action keep keyboard focus on a visible control', (t) => {
  const { ui, elements } = mountUi(t);
  assert.ok(elements.get('continueCampaignBtn'));
  for (const [button, primary] of [['retryCampaignSaveBtn', 'resumeBtn'], ['menuRetryCampaignSaveBtn', 'startQuickBtn'], ['continueCampaignBtn', 'startQuickBtn']]) {
    let focused = false;
    elements.get(primary).focus = () => { focused = true; };
    ui.updateCampaignSave({ status: 'ready', level: 1, active: true, error: 'write', canRetry: true });
    ui.modalFocus.doc.activeElement = elements.get(button);
    ui.updateCampaignSave({ status: 'empty', active: true, error: null, canRetry: false });
    assert.equal(focused, true, button);
  }
});

test('a campaign result tells the player that retry starts at the checkpoint without ranking', (t) => {
  const { ui } = mountUi(t);
  const { engine } = makeQuickEngine();
  engine.startCampaign();
  engine.player.invulnerableMs = 0;
  engine.player.shieldCharges = 0;
  engine.enemyProjectiles = [{ owner: 'enemy', x: engine.player.x, y: engine.player.y, width: 8, height: 8, damage: 200 }];
  engine.handleEnemyDamage();
  ui.showGameOver(true, '分数 20', '再试试', engine.getResultFeedback());
  assert.match(ui.refs.gameOverRestartBtn.textContent, /第 1 关.*非排名/);
  assert.equal(ui.refs.deathHint.hidden, false);
  assert.match(ui.refs.deathHint.textContent, /50%/);
  assert.ok(ui.refs.deathHint.textContent.includes(engine.deathFeedback.hint));
});

test('leaderboard controls select mode and version without changing the game mode', (t) => {
  const { ui, elements } = mountUi(t);
  const selections = [];
  ui.bind({ setLeaderboardSelection: (value) => selections.push(value) });
  elements.get('leaderboardMode').handlers.get('change')({ currentTarget: { value: 'survival' } });
  elements.get('leaderboardRuleVersion').handlers.get('change')({ currentTarget: { value: 'legacy-v1' } });
  assert.deepEqual(selections, [{ mode: 'survival' }, { ruleVersion: 'legacy-v1' }]);
  ui.updateStartLeaderboard([], 'loading', { board: 'all_time', mode: 'survival', ruleVersion: 'legacy-v1' });
  assert.match(elements.get('startLeaderboardTitle').textContent, /生存.*历史/);
  assert.match(elements.get('startLeaderboardStatus').textContent, /连接中/);
  assert.doesNotMatch(elements.get('startLeaderboard').innerHTML, /暂无上榜/);
  ui.updateStartLeaderboard([], 'shared', { board: 'all_time', mode: 'normal', ruleVersion: 'ranked-v2' });
  assert.match(elements.get('startLeaderboardTitle').textContent, /战役.*当前/);
  assert.equal(elements.get('leaderboardMode').value, 'normal');
  assert.equal(elements.get('leaderboardRuleVersion').value, 'ranked-v2');
});

test('tutorial HUD calls this safe practice, not an already-started enemy wave', (t) => {
  const { engine } = makeQuickEngine();
  const { ui } = mountUi(t);
  engine.start('quick', '匿名猎手', { tutorial: true });
  ui.updateHud(engine.getSnapshot());
  assert.match(ui.refs.quickProgress.textContent, /操作练习.*不扣血.*不计分/);
  engine.skipTutorial();
  ui.updateHud(engine.getSnapshot());
  assert.match(ui.refs.quickProgress.textContent, /第 1\/3 波/);
  assert.match(ui.refs.quickProgress.textContent, /1\/4 组/);
  assert.match(ui.refs.quickProgress.textContent, /猎犬.*侧面/);
});

test('a checkpoint run visibly declines both ranked boards and offers no score upload retry', (t) => {
  const { engine } = makeQuickEngine();
  const { ui } = mountUi(t);
  engine.start('normal');
  engine.resumeCampaignCheckpoint(engine.getCampaignCheckpoint());
  ui.updateHud(engine.getSnapshot());
  assert.match(ui.refs.rankedRunStatus.textContent, /检查点续玩.*不参与本机或公网排名/);
  engine.recordRunResult();
  ui.updateHud(engine.getSnapshot());
  assert.equal(ui.refs.resultRetryUploadBtn.hidden, true);
  assert.equal(ui.refs.resultRetryLocalBtn.hidden, true);
  assert.equal(ui.refs.resultSaveStatus.textContent, '');
});

test('empty names do not block immediate play', (t) => {
  const { ui, elements } = mountUi(t);
  let started = null;
  ui.requestStart('normal', (...args) => { started = args; });
  assert.deepEqual(started, ['normal', '匿名猎手']);
  ui.updateStartGate();
  assert.equal(elements.get('startNormalBtn').disabled, false);
  assert.equal(elements.get('startSurvivalBtn').disabled, false);
});

test('binding unlocks the entry without overriding an unsupported daily challenge', (t) => {
  const { ui, elements } = mountUi(t);
  const controls = elements.get('entryControls');
  assert.ok(controls, 'native disabled group protects controls before JavaScript loads');
  controls.disabled = true;
  ui.updateDailyChallenge(getDailyChallengeEntry('https://game.example/?daily=2026-09-06&rules=daily-old'));
  ui.updateStartGate();
  assert.equal(controls.disabled, true, 'a name update cannot prematurely unlock the app');
  let started;
  ui.bind({ start: (...args) => { started = args; } });
  assert.equal(controls.disabled, false);
  assert.equal(elements.get('startupStatus').hidden, true);
  assert.equal(elements.get('startDailyBtn').disabled, true);
  elements.get('startQuickBtn').handlers.get('click')();
  assert.deepEqual(started, ['quick', '匿名猎手']);
});

test('build sharing previews an exact code, exports the armory build and requires revalidation after edits', (t) => {
  const { ui, elements } = mountUi(t);
  const started = [];
  ui.bind({
    previewBuildShare: (code) => code === 'PRISM2.valid' ? { ok: true, label: '镜刑刃 · 非排名试玩' } : { ok: false, error: '坏校验' },
    startImportedBuild: (code) => started.push(code)
  });
  elements.get('buildShareInput').value = 'PRISM2.valid';
  elements.get('previewBuildShareBtn').handlers.get('click')();
  assert.equal(elements.get('startImportedBuildBtn').disabled, false);
  assert.match(elements.get('buildShareStatus').textContent, /非排名试玩/);
  elements.get('startImportedBuildBtn').handlers.get('click')();
  assert.deepEqual(started, ['PRISM2.valid']);
  elements.get('buildShareInput').handlers.get('input')();
  assert.equal(elements.get('startImportedBuildBtn').disabled, true);

  const { engine } = makeQuickEngine();
  engine.timeRelicIds = ['path_fold'];
  ui.updateArmory(engine.getArmoryState());
  assert.match(elements.get('armoryBuildShareCode').value, /^PRISM2\./);
});

test('entering play pauses the start-screen demo and does not resume it on return', (t) => {
  const { ui, elements } = mountUi(t);
  let pauses = 0;
  const video = elements.get('entryDemo');
  video.pause = () => { pauses += 1; };
  ui.showMenu(false);
  assert.equal(pauses, 1);
  ui.showMenu(true);
  assert.equal(pauses, 1);
});

test('time relic dialog renders authored choices and submits the selected id', (t) => {
  const { ui, elements } = mountUi(t);
  const selected = [];
  ui.bind({ chooseTimeRelic: (id) => selected.push(id) });
  ui.showTimeRelicChoice(true, [{ id: 'stillness_charge', name: '静观电容', school: '停驻爆发', description: '停住蓄力。' }], 0);
  assert.match(elements.get('timeRelicChoices').innerHTML, /静观电容/);
  assert.match(elements.get('timeRelicChoiceStatus').textContent, /0\/4/);
  elements.get('timeRelicChoices').handlers.get('click')({
    target: { closest: () => ({ dataset: { timeRelic: 'stillness_charge' } }) }
  });
  assert.deepEqual(selected, ['stillness_charge']);
});

test('failed demo media gives a non-blocking fallback and a later successful load clears it', (t) => {
  const { ui, elements } = mountUi(t);
  ui.bind({});
  const video = elements.get('entryDemo');
  video.handlers.get('error')?.();
  assert.match(elements.get('entryDemoStatus').textContent, /仍可直接开始/);
  video.handlers.get('loadeddata')?.();
  assert.match(elements.get('entryDemoStatus').textContent, /实机画面.*脚本操作/);
});

test('interacting with the silent demo does not start background music', (t) => {
  const { ui, elements } = mountUi(t);
  let activations = 0;
  ui.bind({ activateAudio: () => { activations += 1; } });
  const pointerDown = elements.get('menu').handlers.get('pointerdown');
  pointerDown({ target: { closest: () => elements.get('entryDemo') } });
  assert.equal(activations, 0);
  pointerDown({ target: { closest: () => null } });
  assert.equal(activations, 1);
});

test('menu and pause expose the same optional one-hand setting and explain tutorial and save limits', (t) => {
  const { engine } = makeQuickEngine();
  const { ui, elements } = mountUi(t);
  ui.bind({ setOneHandEnabled: (enabled) => engine.setOneHandEnabled(enabled) });
  const menuToggle = elements.get('menuOneHandToggle');
  const pauseToggle = elements.get('pauseOneHandToggle');
  assert.ok(menuToggle && pauseToggle, 'both menus have a labelled native checkbox');
  ui.updateHud(engine.getSnapshot());
  assert.equal(menuToggle.checked, false);
  menuToggle.handlers.get('change')({ currentTarget: { checked: true } });
  ui.updateHud(engine.getSnapshot());
  assert.equal(pauseToggle.checked, true);
  assert.match(elements.get('controlSettingsStatus').textContent, /松手|回中/);
  engine.start('quick', undefined, { tutorial: true });
  ui.updateHud(engine.getSnapshot());
  assert.match(elements.get('pauseControlSettingsStatus').textContent, /练习.*手动/);
  engine.controlSettingsSaveFailed = true;
  ui.updateHud(engine.getSnapshot());
  assert.match(elements.get('controlSettingsStatus').textContent, /本次访问/);
  pauseToggle.handlers.get('change')({ currentTarget: { checked: false } });
  ui.updateHud(engine.getSnapshot());
  assert.equal(menuToggle.checked, false);
});

test('a daily link opens a dated secondary entry, while an unsupported link disables only that challenge', (t) => {
  const { ui, elements } = mountUi(t);
  assert.equal(typeof ui.updateDailyChallenge, 'function');
  const entry = getDailyChallengeEntry('https://game.example/?daily=2026-09-06&rules=daily-v2');
  ui.updateDailyChallenge(entry);
  assert.equal(elements.get('dailyChallengeEntry').open, true);
  assert.match(elements.get('dailyChallengeLabel').textContent, /2026-09-06.*daily-v2/);
  assert.equal(elements.get('startDailyBtn').disabled, false);
  let name;
  ui.bind({ startDaily: (value) => { name = value; } });
  elements.get('startDailyBtn').handlers.get('click')();
  assert.equal(name, '匿名猎手');
  ui.updateDailyChallenge(getDailyChallengeEntry('https://game.example/?daily=2026-09-06&rules=daily-old'));
  assert.equal(elements.get('startDailyBtn').disabled, true);
  assert.equal(elements.get('copyDailyLinkBtn').disabled, true);
  assert.match(elements.get('dailyChallengeStatus').textContent, /不支持/);
  assert.equal(elements.get('startQuickBtn').disabled, false);
});

test('daily menu distinguishes no result, a saved zero, and unavailable storage without disabling play', (t) => {
  const { ui, elements } = mountUi(t);
  const entry = getDailyChallengeEntry('https://game.example/?daily=2026-09-06&rules=daily-v2');
  const best = elements.get('dailyBest');
  assert.ok(best, 'daily entry has its own record, separate from quick best');
  ui.updateDailyChallenge({ ...entry, best: { record: null, available: true } });
  assert.match(best.textContent, /还没有.*纪录/);
  ui.updateDailyChallenge({ ...entry, best: { record: { bestScore: 0, completed: false }, available: true } });
  assert.match(best.textContent, /本机最佳 0.*尚未通关/);
  ui.updateDailyChallenge({ ...entry, best: { record: { bestScore: 500, completed: true }, available: false } });
  assert.match(best.textContent, /读写不可用.*本页最佳 500/);
  assert.equal(elements.get('startDailyBtn').disabled, false);
  ui.updateDailyChallenge({ ...entry, best: { record: null, available: false } });
  assert.match(best.textContent, /读写不可用.*暂无可读取/);
  ui.updateDailyChallenge(getDailyChallengeEntry('https://game.example/?daily=2026-09-06&rules=unknown'));
  assert.equal(best.textContent, '');
});

test('daily HUD and result identify the date, preserve direct retry and clear share fields for a normal result', (t) => {
  const { engine } = makeQuickEngine();
  const { ui, elements } = mountUi(t);
  const challenge = { day: '2026-09-06', ruleVersion: 'daily-v2' };
  engine.start('quick', undefined, { dailyChallenge: challenge });
  ui.updateHud(engine.getSnapshot());
  assert.match(ui.refs.quickProgress.textContent, /每日.*09-06/);
  ui.showGameOver(true, '挑战结束', '休息一下', { challenge });
  assert.ok(elements.get('resultChallengePanel'), 'challenge result includes an optional share action');
  assert.equal(elements.get('resultChallengePanel').hidden, false);
  assert.match(elements.get('resultChallengeLabel').textContent, /2026-09-06.*daily-v2/);
  assert.equal(elements.get('gameOverRestartBtn').textContent, '重试同一挑战');
  ui.showGameOver(true, '普通短局结束');
  assert.equal(elements.get('resultChallengePanel').hidden, true);
  assert.equal(elements.get('gameOverRestartBtn').textContent, '再来一局');
});

test('share failure exposes a selectable link; a late clipboard response cannot overwrite a new run', async (t) => {
  const { ui, elements } = mountUi(t);
  assert.ok(elements.get('copyDailyLinkBtn'), 'there is an explicit share button, never automatic clipboard writes');
  const url = 'https://game.example/?daily=2026-09-06&rules=daily-v2';
  let complete;
  ui.bind({ shareDaily: () => Promise.resolve({ url, copied: false }) });
  await elements.get('copyDailyLinkBtn').handlers.get('click')();
  assert.equal(elements.get('dailyShareLink').value, url);
  assert.equal(elements.get('dailyShareLink').hidden, false);
  assert.match(elements.get('dailyShareStatus').textContent, /手动复制/);
  ui.bind({ shareDaily: () => new Promise((resolve) => { complete = resolve; }) });
  const pending = elements.get('resultShareDailyBtn').handlers.get('click')();
  ui.showGameOver(false);
  complete({ url, copied: true });
  await pending;
  assert.equal(elements.get('resultShareLink').value, '');
  assert.equal(elements.get('resultShareStatus').textContent, '');
});

test('daily sharing retains a viewport-bounded scrollable result panel', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.match(css, /#gameOverMenu\s+\.panel\s*\{[^}]*max-height:[^}]*overflow-y:\s*auto/s);
});

test('starting preserves a trimmed player-selected name', (t) => {
  const { ui, elements } = mountUi(t);
  elements.get('playerNameInput').value = '  午休 猎手  ';
  let started;
  ui.requestStart('survival', (...args) => { started = args; });
  assert.deepEqual(started, ['survival', '午休 猎手']);
});

test('result primary action restarts directly and menu remains a separate action', (t) => {
  const { ui, elements } = mountUi(t);
  const calls = [];
  ui.bind({ restart: () => calls.push('restart'), quit: () => calls.push('quit') });
  elements.get('gameOverRestartBtn').handlers.get('click')();
  assert.deepEqual(calls, ['restart']);
  assert.ok(elements.has('gameOverQuitBtn'));
  elements.get('gameOverQuitBtn').handlers.get('click')();
  assert.deepEqual(calls, ['restart', 'quit']);
});

test('menu describes shooting as an action that advances time', () => {
  assert.doesNotMatch(html, /Time Moves Only When You Move/);
  assert.match(html, /移动和开火都会推进时间/);
  assert.doesNotMatch(html, /id="startNormalBtn"[^>]*disabled/);
});

test('gameplay explicitly receives keyboard focus after leaving menu controls', (t) => {
  const { ui, elements } = mountUi(t);
  let focused = false;
  elements.get('gameCanvas').focus = () => { focused = true; };
  ui.focusGameplay?.();
  assert.equal(focused, true);
});

test('the primary entry starts a local quick run; replay and tutorial skip are explicit', (t) => {
  const { ui, elements } = mountUi(t);
  const calls = [];
  ui.bind({ start: (...args) => calls.push(args), replayTutorial: () => calls.push('replay'), skipTutorial: () => calls.push('skip') });
  assert.ok(elements.has('startQuickBtn'));
  elements.get('startQuickBtn').handlers.get('click')();
  assert.deepEqual(calls[0], ['quick', '匿名猎手']);
  elements.get('replayTutorialBtn').handlers.get('click')();
  elements.get('skipTutorialBtn').handlers.get('click')();
  assert.deepEqual(calls.slice(1), ['replay', 'skip']);
  assert.match(html, /<details[^>]*class="advanced-entry"/);
});

test('quick choices dispatch a single selected upgrade and result titles reset', (t) => {
  const { ui, elements } = mountUi(t);
  let chosen;
  ui.bind({ chooseQuickUpgrade: (id) => { chosen = id; } });
  ui.showQuickChoice(true, [{ id: 'power', title: '伤害', description: '提升' }], 2);
  elements.get('quickChoices').handlers.get('click')({ target: { closest: () => ({ dataset: { quickUpgrade: 'power' } }) } });
  assert.equal(chosen, 'power');
  ui.showGameOver(true, '通关', '短局完成');
  assert.equal(elements.get('gameOverTitle').textContent, '短局完成');
  ui.showGameOver(true, '战役失败');
  assert.equal(elements.get('gameOverTitle').textContent, '游戏结束');
});

test('menu and pause expose the same independent visual choices and storage failure is visible', (t) => {
  const { ui, elements } = mountUi(t);
  const selected = [];
  ui.bind({ setVisualSetting: (...args) => selected.push(args) });
  for (const prefix of ['menu', 'pause']) {
    for (const key of ['reduceShake', 'reduceFlashes', 'reduceBackgroundMotion']) {
      const id = `${prefix}${key[0].toUpperCase()}${key.slice(1)}`;
      assert.ok(elements.has(id), id);
      elements.get(id).handlers.get('change')({ currentTarget: { checked: true } });
      assert.deepEqual(selected.at(-1), [key, true]);
    }
  }
  ui.updateVisualSettings({ reduceShake: true, reduceFlashes: false, reduceBackgroundMotion: true, settingsSaved: false });
  assert.equal(elements.get('menuReduceShake').checked, true);
  assert.equal(elements.get('pauseReduceFlashes').checked, false);
  assert.match(elements.get('visualSettingsStatus').textContent, /仅在本次访问生效/);
});

test('result feedback uses text, and a later win clears the previous cause and hint', (t) => {
  const { ui, elements } = mountUi(t);
  ui.showGameOver(true, '本局分数 10', '下次再试', { cause: '<img onerror=bad> 的接触伤害', hint: '拉开距离', growth: '本局成长：刀光更狠' });
  assert.equal(elements.get('deathCause')?.textContent, '<img onerror=bad> 的接触伤害');
  assert.equal(elements.get('deathHint').textContent, '拉开距离');
  assert.equal(elements.get('runGrowth').textContent, '本局成长：刀光更狠');
  ui.showGameOver(true, '本局分数 100', '短局通关');
  assert.equal(elements.get('deathCause').textContent, '');
  assert.equal(elements.get('deathHint').textContent, '');
  assert.equal(elements.get('deathCause').hidden, true);
});

test('score saving shows independent local and public states, with retry actions in the result and menu', (t) => {
  const { ui, elements } = mountUi(t);
  const calls = [];
  ui.bind({ retryLeaderboardSubmission: () => calls.push('upload'), retryLocalResultSave: () => calls.push('local') });
  ui.updateResultSave({ localSaved: false, uploadStatus: 'failed', canRetry: true });
  for (const prefix of ['result', 'menuResult']) {
    assert.match(elements.get(`${prefix}SaveStatus`).textContent, /本机保存失败/);
    assert.match(elements.get(`${prefix}SaveStatus`).textContent, /公网提交未确认/);
    assert.equal(elements.get(`${prefix}RetryUploadBtn`).hidden, false);
    assert.equal(elements.get(`${prefix}RetryLocalBtn`).hidden, false);
    elements.get(`${prefix}RetryUploadBtn`).handlers.get('click')();
    elements.get(`${prefix}RetryLocalBtn`).handlers.get('click')();
  }
  assert.deepEqual(calls, ['upload', 'local', 'upload', 'local']);
  ui.updateResultSave({ localSaved: true, uploadStatus: 'submitting', canRetry: false });
  assert.match(elements.get('resultSaveStatus').textContent, /本局成绩已保存在本机.*公网提交中/);
  assert.equal(elements.get('resultRetryUploadBtn').disabled, true);
  assert.equal(elements.get('resultRetryLocalBtn').hidden, true);
  ui.updateResultSave({ localSaved: false, uploadStatus: 'submitted', canRetry: false });
  assert.match(elements.get('resultSaveStatus').textContent, /本机保存失败.*公网已保存/);
  ui.updateResultSave(null);
  assert.equal(elements.get('lastResultPanel').hidden, true);
  assert.equal(elements.get('resultSaveStatus').textContent, '');
});

test('public upload is an optional native form with a shared editable draft, not an effect of viewing results', (t) => {
  const { ui, elements } = mountUi(t);
  const confirmed = [];
  ui.bind({ confirmLeaderboardSubmission: (value) => confirmed.push(value) });
  const state = { id: 4, localSaved: true, uploadStatus: 'idle', canSubmit: true, canRetry: false, publicName: '匿名猎手' };
  ui.updateResultSave(state);
  assert.ok(elements.get('resultUploadForm'), 'the result has an explicit upload confirmation form');
  for (const prefix of ['result', 'menuResult']) {
    assert.equal(elements.get(`${prefix}UploadForm`).hidden, false);
    assert.equal(elements.get(`${prefix}PublicName`).value, '匿名猎手');
    assert.equal(elements.get(`${prefix}RetryUploadBtn`).hidden, true);
  }
  assert.equal(confirmed.length, 0);
  elements.get('resultPublicName').handlers.get('input')({ currentTarget: { value: ' 午休猎手 ' } });
  ui.updateResultSave({ ...state });
  assert.equal(elements.get('resultPublicName').value, ' 午休猎手 ', 'a HUD frame must not erase a draft or caret');
  assert.equal(elements.get('menuResultPublicName').value, ' 午休猎手 ');
  let prevented = false;
  elements.get('menuResultUploadForm').handlers.get('submit')({ preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(confirmed, [{ resultId: 4, name: ' 午休猎手 ' }]);
  ui.updateResultSave({ ...state, canSubmit: false, uploadStatus: 'submitting', publicName: '午休猎手' });
  assert.equal(elements.get('resultUploadForm').hidden, true);
  assert.match(elements.get('resultSaveStatus').textContent, /午休猎手/);
  ui.updateResultSave({ ...state, id: 5, publicName: '新一局' });
  assert.equal(elements.get('resultPublicName').value, '新一局');
});

test('upload forms and draft names disappear for quick results and the start screen promises voluntary upload', (t) => {
  const { ui, elements } = mountUi(t);
  ui.updateResultSave({ id: 1, localSaved: true, uploadStatus: 'idle', canSubmit: true, publicName: '旧代号' });
  assert.ok(elements.get('resultUploadForm'));
  ui.updateResultSave(null);
  assert.equal(elements.get('resultUploadForm').hidden, true);
  assert.equal(elements.get('menuResultUploadForm').hidden, true);
  assert.equal(elements.get('resultPublicName').value, '');
  elements.get('playerNameInput').value = '名字';
  ui.updateStartGate();
  assert.match(elements.get('playerNameError').textContent, /主动|选择/);
  assert.doesNotMatch(elements.get('playerNameError').textContent, /会以此名字提交/);
});

test('losing upload eligibility moves focus out of the hidden confirmation form without blocking restart', (t) => {
  const { ui, elements } = mountUi(t);
  const state = { id: 1, localSaved: true, uploadStatus: 'idle', canSubmit: true, publicName: '匿名猎手' };
  ui.updateResultSave(state);
  assert.ok(elements.get('resultConfirmUploadBtn'));
  for (const [prefix, primary] of [['result', 'gameOverRestartBtn'], ['menuResult', 'startQuickBtn']]) {
    let focused = false;
    elements.get(primary).focus = () => { focused = true; };
    ui.updateResultSave(state);
    ui.modalFocus.doc.activeElement = elements.get(`${prefix}ConfirmUploadBtn`);
    ui.updateResultSave({ ...state, uploadStatus: 'unavailable', canSubmit: false });
    assert.equal(focused, true);
  }
});

test('a retry action that becomes disabled or hidden returns focus to the visible primary action', (t) => {
  const { ui, elements } = mountUi(t);
  for (const [prefix, primary] of [['result', 'gameOverRestartBtn'], ['menuResult', 'startQuickBtn']]) {
    let focused = false;
    elements.get(primary).focus = () => { focused = true; };
    ui.updateResultSave({ localSaved: false, uploadStatus: 'failed', canRetry: true });
    ui.modalFocus.doc.activeElement = elements.get(`${prefix}RetryUploadBtn`);
    ui.updateResultSave({ localSaved: false, uploadStatus: 'submitting', canRetry: false });
    assert.equal(focused, true, `${prefix} upload`);
    focused = false;
    ui.modalFocus.doc.activeElement = elements.get(`${prefix}RetryLocalBtn`);
    ui.updateResultSave({ localSaved: true, uploadStatus: 'submitted', canRetry: false });
    assert.equal(focused, true, `${prefix} local`);
  }
});
