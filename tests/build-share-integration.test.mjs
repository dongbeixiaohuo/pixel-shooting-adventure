import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { decodeBuildShare, encodeBuildShare } from '../js/shared/build-share.js';

const imported = {
  weaponId: 'combat_knife', weaponLevel: 5, evolutionId: 'silver_tempest',
  specializationId: null, secondaryWeaponId: 'basic_knife',
  upgrades: { speed: 3 }, timeRelics: ['stillness_charge', 'afterglow_cell'],
};

test('a shared build restores the real combat configuration as a non-ranked trial', async () => {
  const code = encodeBuildShare(imported);
  const { engine } = makeQuickEngine();
  const preview = engine.previewBuildShare(code);
  assert.equal(preview.ok, true);
  assert.match(preview.label, /棱镜风暴/);
  assert.equal(engine.startImportedBuild(code), true);
  assert.equal(engine.state, 'playing');
  assert.equal(engine.activeWeaponId, 'combat_knife');
  assert.equal(engine.weaponLevels.combat_knife, 5);
  assert.equal(engine.weaponEvolutions.combat_knife.id, 'silver_tempest');
  assert.deepEqual(engine.timeRelicIds, imported.timeRelics);
  assert.equal(engine.afterglowCapacityMs, 600);
  assert.equal(engine.testModes.tainted, true);
  assert.equal(engine.profile.unlockedWeapons.includes('combat_knife'), false);

  const exported = decodeBuildShare(engine.getBuildShareCode());
  assert.equal(exported.weaponId, imported.weaponId);
  assert.equal(exported.weaponLevel, 5);
  assert.equal(exported.upgrades.speed, 3);
  assert.deepEqual(exported.timeRelics, imported.timeRelics);
  engine.recordRunResult();
  await engine.pendingLeaderboardSubmission;
  assert.equal(engine.getSavedLeaderboard().length, 0);
});

test('unknown game content and oversized relic collections cannot enter a build trial', () => {
  const { engine } = makeQuickEngine();
  assert.equal(engine.previewBuildShare(encodeBuildShare({ ...imported, weaponId: 'unknown_weapon' })).ok, false);
  assert.equal(engine.previewBuildShare(encodeBuildShare({
    ...imported, timeRelics: ['stillness_charge', 'afterglow_cell', 'path_fold', 'pressure_cycle', 'dodge_capacitor'],
  })).ok, false);
  assert.equal(engine.startImportedBuild('PRISM-12345678'), false);
  assert.equal(engine.state, 'menu');
});

test('secondary weapon level roundtrips independently and legacy codes retain their prior behavior', () => {
  const { engine } = makeQuickEngine();
  assert.equal(engine.startImportedBuild(encodeBuildShare({ ...imported, secondaryWeaponLevel: 2 })), true);
  assert.equal(engine.weaponLevels.basic_knife, 2);
  assert.equal(decodeBuildShare(engine.getBuildShareCode()).secondaryWeaponLevel, 2);
  assert.equal(engine.startImportedBuild(encodeBuildShare(imported)), true);
  assert.equal(engine.weaponLevels.basic_knife, 5);
  assert.throws(() => encodeBuildShare({ ...imported, secondaryWeaponLevel: 6 }), /secondaryWeaponLevel/);
  assert.throws(() => encodeBuildShare({ ...imported, secondaryWeaponId: imported.weaponId, secondaryWeaponLevel: 2 }), /conflicts/);
});
