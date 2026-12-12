import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { WEAPONS, WEAPON_ORDER, WEAPON_MASTERIES } from '../js/core/weapon-system.js';
import { UIController } from '../js/game/ui-controller.js';

test('normal combat snapshots do not construct the full upgrade panel state', () => {
  const { engine } = makeQuickEngine();
  engine.getWeaponUpgradeState = () => { throw new Error('expensive panel state'); };
  assert.doesNotThrow(() => engine.getSnapshot());
});

test('lightweight upgrade readiness matches the detailed panel for each weapon boundary', () => {
  const { engine } = makeQuickEngine();
  for (const weaponId of WEAPON_ORDER) {
    engine.activeWeaponId = weaponId;
    for (const level of [1, 4, 5]) for (const funds of [0, 1, 2, 8]) for (const hasCatalyst of [false, true]) for (const stage of ['base', 'evolved', 'mastered']) {
      engine.weaponLevels[weaponId] = level;
      engine.gems = { ultimate: funds, advanced: funds };
      engine.catalysts = hasCatalyst ? [WEAPONS[weaponId].catalyst] : [];
      engine.weaponEvolutions[weaponId] = stage === 'base' ? null : WEAPONS[weaponId].evolutions[0];
      engine.weaponMasteries[weaponId] = stage === 'mastered' ? WEAPON_MASTERIES[0] : null;
      const full = engine.getWeaponUpgradeState();
      assert.deepEqual(engine.getUpgradeReadiness(), engine.getUpgradeReadiness(full), `${weaponId}/${level}/${funds}/${hasCatalyst}/${stage}`);
    }
  }
});

test('unchanged HUD snapshots make no repeated property writes', (t) => {
  let writes = 0;
  const tracked = (values = {}) => new Proxy(values, { set(target, key, value) { writes += 1; target[key] = value; return true; } });
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const refs = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], tracked({
    id: match[1], style: tracked(), dataset: tracked(), classList: { toggle() {}, contains() { return false; } }, setAttribute() {}
  })]));
  const previous = globalThis.document;
  globalThis.document = { querySelectorAll: () => refs.values(), getElementById: (id) => refs.get(id) ?? null, addEventListener() {} };
  t.after(() => { globalThis.document = previous; });
  const ui = new UIController();
  const { engine } = makeQuickEngine();
  ui.updateHud(engine.getSnapshot());
  assert.ok(writes > 0);
  writes = 0;
  ui.updateHud(engine.getSnapshot());
  assert.equal(writes, 0);
  engine.player.health -= 7;
  ui.updateHud(engine.getSnapshot());
  assert.equal(refs.get('healthValue').textContent, '93/100');
  assert.equal(writes, 2, 'only the health text and bar should change');
});

test('real frames reuse the armory briefly while direct snapshots stay immediate', () => {
  let now = 1000;
  const { engine } = makeQuickEngine({ nowMonotonic: () => now });
  engine.armoryOpen = true;
  let derivations = 0;
  const encode = engine.getBuildShareCode.bind(engine);
  engine.getBuildShareCode = () => { derivations += 1; return encode(); };
  const first = engine.getSnapshot({ armoryCacheMs: 250 }).armory;
  assert.strictEqual(engine.getSnapshot({ armoryCacheMs: 250 }).armory, first);
  assert.equal(derivations, 1);
  now += 249;
  assert.strictEqual(engine.getSnapshot({ armoryCacheMs: 250 }).armory, first);
  assert.equal(derivations, 1);
  now += 1;
  assert.notStrictEqual(engine.getSnapshot({ armoryCacheMs: 250 }).armory, first);
  assert.equal(derivations, 2);
  assert.notStrictEqual(engine.getSnapshot().armory, first, 'fixed-clock tests and diagnostics bypass the frame cache');
  assert.equal(derivations, 3);
});
