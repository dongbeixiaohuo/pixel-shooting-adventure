import test from 'node:test';
import assert from 'node:assert/strict';
import { UIController } from '../js/game/ui-controller.js';
import { readFileSync } from 'node:fs';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const panels = {
  testConsole: ['testCodeInput', 'testCodeSubmit', 'closeTestConsole'],
  menu: ['startQuickBtn', 'startNormalBtn'], pauseMenu: ['resumeBtn', 'quitBtn'],
  gameOverMenu: ['gameOverRestartBtn', 'gameOverQuitBtn'], upgradePanel: ['closeUpgradeBtn'],
  armoryPanel: ['closeArmoryBtn'], finalePanel: ['enterHiddenTrialBtn', 'finaleReturnBtn'],
  quickChoicePanel: ['quickChoiceQuitBtn'], timeRelicChoicePanel: ['timeRelicChoices'], lootRevealPanel: ['closeLootRevealBtn']
};

function mount(t) {
  const previous = globalThis.document;
  const handlers = new Map();
  const doc = { activeElement: null, addEventListener: (type, callback) => handlers.set(type, callback), getElementById: (id) => elements.get(id) };
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => {
    const classes = new Set(['hidden']);
    const node = { id, children: [], hidden: false, disabled: false, tabIndex: 0, isConnected: true, textContent: '', value: '', dataset: {}, style: { setProperty() {} },
      classList: { toggle(key, force) { if (force) classes.add(key); else classes.delete(key); }, contains: (key) => classes.has(key), add: (key) => classes.add(key), remove: (key) => classes.delete(key) },
      addEventListener() {}, setAttribute() {},
      focus() { doc.activeElement = this; },
      contains(target) { return target === this || this.children.some((child) => child.contains(target)); },
      querySelectorAll() { return this.children; }, querySelector() { return this.children[0] ?? null; },
      closest(selector) { return selector.includes('hidden') && (this.hidden || this.concealed) ? this : null; },
      getClientRects() { return this.hidden || this.concealed ? [] : [{}]; }
    };
    return [id, node];
  }));
  const root = elements.get('gameShell');
  root.children = [elements.get('gameCanvas'), ...Object.keys(panels).map((id) => elements.get(id))];
  for (const [id, controls] of Object.entries(panels)) elements.get(id).children = controls.map((control) => elements.get(control));
  doc.querySelectorAll = () => elements.values();
  globalThis.document = doc;
  t.after(() => { globalThis.document = previous; });
  const ui = new UIController();
  const tab = (shiftKey = false) => {
    let prevented = false;
    handlers.get('keydown')?.({ key: 'Tab', code: 'Tab', shiftKey, preventDefault() { prevented = true; } });
    return prevented;
  };
  return { ui, doc, elements, tab, handlers };
}

test('every modal has dialog semantics and an accessible name in the actual page', () => {
  for (const id of Object.keys(panels)) {
    const tag = html.match(new RegExp(`<section id="${id}"[^>]*>`))?.[0] ?? '';
    assert.match(tag, /role="dialog"/, id);
    assert.match(tag, /aria-modal="true"/, id);
    assert.match(tag, /aria-label(?:ledby)?="[^"]+"/, id);
  }
});

test('all modal entry points move focus inside and prevent background interaction', (t) => {
  const { ui, doc, elements } = mount(t);
  for (const [method, id, args] of [
    ['showTestConsole', 'testConsole', [{}]],
    ['showMenu', 'menu', []], ['showPause', 'pauseMenu', []], ['showGameOver', 'gameOverMenu', []],
    ['showUpgrade', 'upgradePanel', []], ['showArmory', 'armoryPanel', []],
    ['showFinale', 'finalePanel', [{ outcome: 'hidden' }]], ['showQuickChoice', 'quickChoicePanel', []],
    ['showTimeRelicChoice', 'timeRelicChoicePanel', [[{ id: 'stillness_charge', name: '静观电容', school: '停驻爆发', description: '停住蓄力。' }], 0]]
  ]) {
    elements.get('gameCanvas').focus();
    ui[method](true, ...args);
    assert.equal(elements.get(id).contains(doc.activeElement), true, id);
    assert.equal(elements.get('gameCanvas').inert, true, id);
    ui[method](false);
    assert.equal(elements.get('gameCanvas').inert, false);
    assert.equal(doc.activeElement, elements.get('gameCanvas'), 'closing restores the previous focus');
  }
  ui.updateLootReveal({ weaponId: 'basic_knife', level: 1, title: '刀' });
  assert.equal(doc.activeElement, elements.get('closeLootRevealBtn'));
  ui.dismissLootReveal();
  assert.equal(doc.activeElement, elements.get('gameCanvas'));
});

test('a shot crossing a reward dialog cannot select the first upgrade or relic', (t) => {
  const { ui, doc, elements, tab, handlers } = mount(t);
  const fire = (target, repeat = false) => {
    let blocked = false;
    handlers.get('keydown')({ code: 'Space', key: ' ', target, repeat, preventDefault() { blocked = true; } });
    return blocked;
  };
  for (const [method, panelId, listId] of [
    ['showQuickChoice', 'quickChoicePanel', 'quickChoices'],
    ['showTimeRelicChoice', 'timeRelicChoicePanel', 'timeRelicChoices']
  ]) {
    const panel = elements.get(panelId);
    const button = { ...elements.get(listId), tagName: 'BUTTON' };
    elements.get(listId).children = [button];
    panel.children = [button];
    elements.get('gameCanvas').focus();
    ui[method](true);
    assert.equal(doc.activeElement, panel);
    assert.ok(fire(panel));
    assert.ok(tab());
    assert.equal(doc.activeElement, button);
    assert.ok(fire(button, true));
    assert.equal(fire(button), false, 'a deliberate Space selects the focused reward');
    ui[method](false);
    assert.equal(doc.activeElement, elements.get('gameCanvas'));
  }
  ui.showGameOver(true);
  assert.ok(fire({ tagName: 'BUTTON' }, true), 'do not restart on a repeated shot');
  assert.equal(fire({ tagName: 'INPUT' }, true), false);
});

test('the last tap of a returning short run cannot immediately restart it and erase its replay', (t) => {
  const { ui, doc, elements, handlers } = mount(t);
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const button = elements.get('gameOverRestartBtn');
  const blocked = (target = button, code = 'Space') => {
    let prevented = false;
    handlers.get('keydown')({ target, code, preventDefault() { prevented = true; } });
    return prevented;
  };
  ui.showGameOver(true, '', '', { arcade: { rush: { complete: [] }, seals: [], next: 0 } });
  assert.equal(doc.activeElement, button);
  now += 48;
  assert.ok(blocked());
  assert.equal(blocked(button, 'Enter'), false);
  assert.equal(blocked(elements.get('watchClip')), false);
  now += 212;
  assert.equal(blocked(), false);
  ui.showGameOver(false);
  ui.showGameOver(true);
  assert.equal(blocked(), false);
});

test('Tab wraps at each modal boundary while native movement within it is retained', (t) => {
  const { ui, doc, elements, tab } = mount(t);
  elements.get('gameCanvas').focus();
  ui.showPause(true);
  assert.equal(tab(), false, 'native Tab can move from the first to the second button');
  elements.get('quitBtn').focus();
  assert.equal(tab(), true);
  assert.equal(doc.activeElement, elements.get('resumeBtn'));
  assert.equal(tab(true), true);
  assert.equal(doc.activeElement, elements.get('quitBtn'));
  elements.get('quitBtn').concealed = true;
  elements.get('resumeBtn').focus();
  assert.equal(tab(), true, 'controls inside a closed details element are not tab stops');
  assert.equal(doc.activeElement, elements.get('resumeBtn'));
});

test('closing a background dialog does not steal focus from a newer one', (t) => {
  const { ui, doc, elements } = mount(t);
  elements.get('gameCanvas').focus();
  ui.showPause(true);
  ui.showMenu(true);
  ui.showPause(false);
  assert.equal(doc.activeElement, elements.get('startQuickBtn'));
  ui.showMenu(false);
  assert.equal(doc.activeElement, elements.get('gameCanvas'), 'do not return to a now hidden pause button');
});

test('refreshing the same modal does not repeatedly move keyboard focus', (t) => {
  const { ui, doc, elements } = mount(t);
  ui.showPause(true);
  elements.get('quitBtn').focus();
  ui.showPause(true);
  assert.equal(doc.activeElement, elements.get('quitBtn'));
});

test('clearing loot on a new run releases its modal and keyboard focus', (t) => {
  const { ui, elements, doc } = mount(t);
  elements.get('gameCanvas').focus();
  ui.updateLootReveal({ weaponId: 'basic_knife', level: 1, title: '刀' });
  ui.updateLootReveal(null);
  assert.equal(elements.get('lootRevealPanel').classList.contains('hidden'), true);
  assert.equal(elements.get('gameCanvas').inert, false);
  assert.equal(doc.activeElement, elements.get('gameCanvas'));
});

test('armory refreshes do not replace identical markup under a keyboard user', (t) => {
  const { ui, elements } = mount(t);
  const { engine } = makeQuickEngine();
  ui.showArmory(true);
  const panel = elements.get('armoryWeapons');
  let writes = 0;
  let markup = '';
  Object.defineProperty(panel, 'innerHTML', { get: () => markup, set(value) { markup = value; writes += 1; } });
  ui.updateArmory(engine.getArmoryState());
  assert.equal(writes, 1);
  ui.updateArmory(engine.getArmoryState());
  assert.equal(writes, 1, 'unchanged cards retain their DOM nodes and focus');
});

test('Escape from a pause checkbox resumes once through the active dialog', (t) => {
  const { ui, elements, handlers } = mount(t);
  let resumed = 0;
  ui.bind({ resume: () => { resumed += 1; ui.showPause(false); } });
  ui.showPause(true);
  elements.get('pauseReduceShake').focus();
  let stopped = false;
  handlers.get('keydown')({ key: 'Escape', code: 'Escape', preventDefault() {}, stopPropagation() { stopped = true; } });
  assert.equal(resumed, 1);
  assert.equal(stopped, true, 'the window input handler must not toggle pause a second time');
});

test('changed upgrade markup restores the same choice, or the close control when it becomes disabled', (t) => {
  const { ui, elements, doc } = mount(t);
  ui.showUpgrade(true);
  const container = elements.get('upgradeOptions');
  const oldChoice = elements.get('startNormalBtn');
  const nextChoice = elements.get('restartBtn');
  oldChoice.dataset.upgrade = nextChoice.dataset.upgrade = 'speed';
  container.children = [oldChoice];
  oldChoice.focus();
  Object.defineProperty(container, 'innerHTML', { set() { container.children = [nextChoice]; doc.activeElement = null; } });
  ui.updateMarkup(container, '<button data-upgrade="speed">下一级</button>', 'upgrade');
  assert.equal(doc.activeElement, nextChoice);
  nextChoice.disabled = true;
  ui.updateMarkup(container, '<button data-upgrade="speed" disabled>材料不足</button>', 'upgrade');
  assert.equal(doc.activeElement, elements.get('closeUpgradeBtn'));
});
