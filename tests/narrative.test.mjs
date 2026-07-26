import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GEM_LABELS,
  getBossDeathLine,
  getBossSpecForLevel,
  getChapterForLevel,
  getChapterTheme,
  getLevelIntroLine,
  getMemoryFragment
} from '../js/game/narrative-data.js';

test('chapter lookup maps campaign levels to protocol regions', () => {
  assert.equal(getChapterForLevel(1).id, 'life');
  assert.equal(getChapterForLevel(11).id, 'sun');
  assert.equal(getChapterForLevel(21).id, 'echo');
  assert.equal(getChapterForLevel(31).id, 'gravity');
  assert.equal(getChapterForLevel(41).id, 'entropy');
  assert.equal(getChapterForLevel(55).id, 'null_regent');
});

test('chapter theme exposes playable rendering metadata', () => {
  const theme = getChapterTheme(1);

  assert.equal(theme.name, '绿焰森林');
  assert.equal(theme.protocol, '生命协议');
  assert.match(theme.backgroundA, /^#/);
  assert.match(theme.enemyColor, /^#/);
});

test('story hooks provide level intros, memory fragments, and boss lines', () => {
  assert.ok(getLevelIntroLine(1).includes('锚点零号'));
  assert.ok(getMemoryFragment(21, 2).includes('洛恩'));
  assert.ok(getBossDeathLine(10, '翠核母树 伊芙拉').includes('生命结束'));
});

test('boss specs bind five protocol bosses to encounter system', () => {
  assert.equal(getBossSpecForLevel(5, getChapterTheme(5)).name, '藤冠猎手');
  assert.equal(getBossSpecForLevel(20, getChapterTheme(20)).name, '太阳债主 赫里昂');
  assert.equal(getBossSpecForLevel(40, getChapterTheme(40)).name, '断层守门人 阿特拉斯');
});

test('all eleven boss encounters declare unique visual identities', () => {
  const levels = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  const visualIds = levels.map((level) => getBossSpecForLevel(level, getChapterTheme(level)).visualId);

  assert.deepEqual(visualIds, [
    'rhythm_gatekeeper',
    'forest_guardian',
    'solar_sniper_array',
    'helion',
    'seventh_anchor',
    'mnemosyne',
    'fallen_star_twins',
    'atlas_gatekeeper',
    'vulcan_executor',
    'null_vanguard',
    'null_regent'
  ]);
  assert.equal(new Set(visualIds).size, levels.length);
});

test('gem labels use narrative resource names', () => {
  assert.equal(GEM_LABELS.normal, '生命晶尘');
  assert.equal(GEM_LABELS.advanced, '魂质碎片');
  assert.equal(GEM_LABELS.shield, '静滞棱片');
});
