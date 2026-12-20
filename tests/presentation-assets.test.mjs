import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import {
  PLAYER_WEAPON_POSES,
  WEAPON_PRESENTATIONS,
  resolveWeaponIconFrame,
  resolvePlayerWeaponFrame
} from '../js/game/weapon-presentation-data.js';
import { Renderer } from '../js/game/renderer.js';
import { createUiControllerFixture } from './helpers/ui-controller-fixture.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('every weapon owns five player frames one icon and one reveal', () => {
  assert.equal(Object.keys(WEAPON_PRESENTATIONS).length, WEAPON_ORDER.length);
  assert.deepEqual(PLAYER_WEAPON_POSES, ['idle', 'move-a', 'move-b', 'attack-a', 'attack-b']);

  for (const weaponId of WEAPON_ORDER) {
    const entry = WEAPON_PRESENTATIONS[weaponId];
    assert.ok(entry, `${weaponId} presentation is missing`);
    assert.deepEqual(Object.keys(entry.frames), PLAYER_WEAPON_POSES);
    assert.equal(existsSync(resolve(ROOT, `assets/reveals/${weaponId}.png`)), true, `${weaponId} reveal is missing`);
  }
});

test('generated atlases contain 75 bounded player frames and 15 icons', () => {
  const playerAtlas = readJson('assets/sprites/player-weapons.json');
  const playerPng = readPngHeader('assets/sprites/player-weapons.png');
  const iconAtlas = readJson('assets/sprites/weapon-icons.json');
  const iconPng = readPngHeader('assets/sprites/weapon-icons.png');

  assert.equal(Object.keys(playerAtlas.frames).length, 75);
  assert.equal(Object.keys(iconAtlas.frames).length, 15);
  assertFramesBounded(playerAtlas.frames, playerPng);
  assertFramesBounded(iconAtlas.frames, iconPng);
});

test('player frame selection changes by weapon and combat pose', () => {
  assert.equal(resolvePlayerWeaponFrame('combat_knife', 'shoot', 0).key, 'combat_knife:attack-a');
  assert.equal(resolvePlayerWeaponFrame('thunder_bow', 'move', 1).key, 'thunder_bow:move-b');
  assert.equal(resolvePlayerWeaponFrame('unknown', 'idle', 0).key, 'basic_knife:idle');
});

test('new weapon reveal uses generated illustration and inherited level copy', () => {
  const ui = createUiControllerFixture();
  ui.dismissedLootKeys = new Set();
  ui.visibleLootKey = null;
  ui.refs = {
    lootRevealPanel: { classList: { remove() {}, toggle() {} }, style: { setProperty() {} } },
    lootRevealImage: { src: '', hidden: true },
    lootRevealRarity: { textContent: '' },
    lootRevealTitle: { textContent: '' },
    lootRevealBranch: { textContent: '' },
    lootRevealLore: { textContent: '' },
    lootRevealArt: { dataset: {}, hidden: false },
    lootRevealArtLabel: { textContent: '' }
  };

  ui.updateLootReveal({
    weaponId: 'thunder_bow',
    level: 4,
    title: '新武器入手：雷相长弓',
    rarity: 'epic',
    branchName: '雷相系'
  });

  assert.match(ui.refs.lootRevealImage.src, /assets\/reveals\/thunder_bow\.png$/);
  assert.equal(ui.refs.lootRevealImage.hidden, false);
  assert.match(ui.refs.lootRevealBranch.textContent, /继承锻造等级 Lv\.4/);
});

test('renderer draws the selected weapon atlas frame and mirrors left-facing players', () => {
  const calls = [];
  const context = makeContext(calls);
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => context
  });
  renderer.playerWeaponAtlas = { complete: true, naturalWidth: 160 };

  renderer.drawPlayer({
    x: 100,
    y: 100,
    width: 24,
    height: 24,
    visualScale: 1,
    color: '#00ff88',
    pose: 'shoot',
    weaponId: 'pulse_rifle',
    facingX: -1,
    moveFrame: 0,
    shieldCharges: 0,
    dualWield: false
  });

  assert.ok(calls.some((call) => call.name === 'scale' && call.args[0] === -1));
  assert.ok(calls.some((call) => call.name === 'drawImage'));
});

test('renderer prefers authored animation for every weapon and keeps the old atlas as load fallback', () => {
  const calls = [];
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => makeContext(calls)
  });
  renderer.characterSprites.draw = () => true;
  renderer.playerWeaponAtlas = { complete: true, naturalWidth: 160 };

  for (const weaponId of WEAPON_ORDER) {
    calls.length = 0;
    renderer.drawPlayer(makePlayer(weaponId));
    assert.equal(calls.some((call) => call.name === 'drawImage'), false, weaponId);
  }

  renderer.characterSprites.draw = () => false;
  calls.length = 0;
  renderer.drawPlayer(makePlayer('pulse_rifle'));
  assert.equal(calls.some((call) => call.name === 'drawImage'), true);
});

test('every weapon gem resolves one distinct icon frame', () => {
  const frames = WEAPON_ORDER.map((weaponId) => resolveWeaponIconFrame(weaponId));

  assert.equal(new Set(frames.map((frame) => `${frame.x},${frame.y}`)).size, WEAPON_ORDER.length);
  assert.deepEqual(resolveWeaponIconFrame('basic_knife'), {
    weaponId: 'basic_knife', x: 0, y: 0, w: 64, h: 64
  });
  assert.equal(resolveWeaponIconFrame('corrosive_hex').y, 128);
});

test('renderer gives a weapon drop its field sprite, name and level-loss warning even at a distance', () => {
  const calls = [];
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => makeContext(calls)
  });
  renderer.lootArt = { weapons: { complete: true, naturalWidth: 40 } };

  renderer.drawGems([{
    type: 'weapon',
    weaponId: 'combat_knife',
    weaponName: '棱镜战斗刃',
    label: '棱镜战斗刃宝石',
    x: 100,
    y: 100,
    width: 22,
    height: 22,
    color: '#ffcd54',
    rotation: 0,
    pickupPreview: {
      tone: 'danger',
      detail: '切换后 Lv.5 → Lv.2（下降 3）'
    }
  }], { x: 460, y: 410, width: 20, height: 20 });

  const iconCall = calls.find((call) => call.name === 'drawImage');
  const labels = calls.filter((call) => call.name === 'fillText').map((call) => call.args[0]);
  assert.deepEqual(iconCall.args.slice(1, 5), [0, 40, 40, 40]);
  assert.ok(labels.includes('棱镜战斗刃宝石'));
  assert.ok(labels.includes('切换后 Lv.5 → Lv.2（下降 3）'));
});

test('renderer sends slice enemies and boss to authored atlas renderer', () => {
  const subjects = [];
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => makeContext([])
  });
  renderer.characterSprites.draw = (_ctx, _entity, subject) => {
    subjects.push(`${subject.kind}:${subject.id}`);
    return true;
  };

  renderer.drawEnemies([makeEnemy('charger'), makeEnemy('dodger')]);
  renderer.drawBoss(makeBoss('forest_guardian_trial', 'forest_guardian'));

  assert.deepEqual(subjects, [
    'enemy:charger',
    'enemy:dodger',
    'boss:forest_guardian'
  ]);
});

test('phone scaling enlarges actors and loot without changing simulation bounds', () => {
  const calls = [];
  const subjects = [];
  const renderer = new Renderer({ width: 800, height: 600, getContext: () => makeContext(calls) });
  const fieldWidth = 452;
  renderer.landscape.boost = 790 / fieldWidth - 1;
  renderer.characterSprites.draw = (_ctx, _entity, subject) => {
    subjects.push(subject);
    return true;
  };
  const player = Object.freeze(makePlayer('basic_knife'));
  const enemy = Object.freeze(makeEnemy('charger'));
  renderer.drawPlayer(player);
  renderer.drawEnemies([enemy]);
  renderer.drawBoss(Object.freeze(makeBoss('forest_guardian')));
  renderer.drawDeathVisuals([{ ...enemy, kind: 'enemy', id: enemy.type }]);
  const [hunter, charger, boss, dying] = subjects;
  assert.ok(hunter.scale > 1.7 && hunter.scale < 1.8);
  assert.ok(charger.scale > 1.4 && charger.scale < hunter.scale);
  assert.ok(boss.scale > 1.1 && boss.scale < 1.25);
  assert.equal(dying.scale, charger.scale);
  assert.equal(dying.offsetY, charger.offsetY);

  calls.length = 0;
  renderer.lootArt = { weapons: { complete: true, naturalWidth: 40 } };
  renderer.drawGems([Object.freeze({
    type: 'weapon', weaponId: 'combat_knife', x: 220, y: 420, width: 22, height: 22
  })], null);
  const iconSize = calls.find(c => c.name === 'drawImage').args.at(-1) * fieldWidth / 800;
  const labelSize = calls.find(c => c.name === 'scale').args[0] * 12 * fieldWidth / 800;
  assert.ok(iconSize >= 32 && iconSize <= 38);
  assert.ok(labelSize >= 12 && labelSize <= 14);
});

test('enemy health bars clear the enlarged authored silhouette', () => {
  const calls = [];
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => makeContext(calls)
  });
  renderer.characterSprites.draw = () => true;
  renderer.characterSprites.measure = () => ({
    drawWidth: 72,
    drawHeight: 72,
    anchorX: 36,
    anchorY: 65
  });

  renderer.drawEnemies([{
    ...makeEnemy('shield_guard'),
    width: 30,
    height: 30,
    shieldActive: true
  }]);

  const healthBar = calls.find((call) => call.name === 'fillRect');
  assert.deepEqual(healthBar.args, [-26, -58, 52, 4]);
  const shieldArc = calls.find((call) => call.name === 'arc');
  assert.equal(shieldArc.args[1], -14);
  assert.ok(shieldArc.args[2] >= 30);
});

test('renderer skips hidden players before routing or drawing overlays', () => {
  const calls = [];
  const subjects = [];
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => makeContext(calls)
  });
  renderer.characterSprites.draw = (_ctx, _entity, subject) => {
    subjects.push(subject);
    return true;
  };

  renderer.drawPlayer({
    ...makePlayer('basic_knife'),
    hidden: true,
    shieldCharges: 1,
    dualWield: true
  });

  assert.deepEqual(subjects, []);
  assert.deepEqual(calls, []);
});

test('renderer routes death visuals without drawing a legacy fallback', () => {
  const calls = [];
  const subjects = [];
  const renderer = new Renderer({
    width: 800,
    height: 600,
    getContext: () => makeContext(calls)
  });
  renderer.characterSprites.draw = (_ctx, _entity, subject) => {
    subjects.push(subject);
    return false;
  };

  renderer.drawDeathVisuals([
    { ...makePlayer('basic_knife'), kind: 'player', id: 'hunter' },
    { ...makeEnemy('charger'), kind: 'enemy', id: 'charger' }
  ]);

  assert.deepEqual(subjects, [
    { kind: 'player', id: 'hunter', weaponId: 'basic_knife' },
    { kind: 'enemy', id: 'charger', weaponId: undefined }
  ]);
  assert.deepEqual(calls, []);
});

test('armory cards use the generated weapon icon atlas', () => {
  const ui = createUiControllerFixture();
  ui.refs = {
    armoryPanel: { classList: { contains: () => false } },
    armorySummary: { innerHTML: '' },
    armoryWeapons: { innerHTML: '' },
    armoryLeaderboard: { innerHTML: '' },
    armoryDiscoveries: { innerHTML: '' }
  };
  ui.updateArmory({
    unlockedCount: 1,
    totalCount: 15,
    relics: 0,
    perfectDodges: 0,
    buildHeat: 0,
    rift: { progress: 0, requiredRelics: 3, label: '未开启' },
    leaderboard: [],
    discoveries: [],
    weapons: [{
      id: 'pulse_rifle',
      unlocked: true,
      active: true,
      rarity: 'rare',
      branchName: '脉冲系',
      branchColor: '#49a7ff',
      displayName: '脉冲步枪',
      level: 2,
      resonance: 0,
      damage: 10,
      projectileCount: 1,
      cooldownMs: 120,
      estimatedDps: 83,
      pierce: 1,
      lore: '测试武器',
      routes: [],
      masteryName: null,
      unlockHint: '',
      artKey: 'rifle',
      artLabel: '脉冲步枪',
      weaponClass: 'rifle'
    }]
  });

  assert.match(ui.refs.armoryWeapons.innerHTML, /weapon-icon-sprite/);
  assert.match(ui.refs.armoryWeapons.innerHTML, /--icon-x:/);
});

function readJson(path) {
  return JSON.parse(readFileSync(resolve(ROOT, path), 'utf8'));
}

function readPngHeader(path) {
  const bytes = readFileSync(resolve(ROOT, path));
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function assertFramesBounded(frames, dimensions) {
  for (const [key, frame] of Object.entries(frames)) {
    assert.ok(frame.x >= 0 && frame.y >= 0, `${key} has a negative origin`);
    assert.ok(frame.x + frame.w <= dimensions.width, `${key} exceeds atlas width`);
    assert.ok(frame.y + frame.h <= dimensions.height, `${key} exceeds atlas height`);
  }
}

function makePlayer(weaponId) {
  return {
    x: 100,
    y: 100,
    width: 20,
    height: 20,
    visualScale: 1,
    color: '#00ff88',
    pose: 'idle',
    weaponId,
    facingX: 1,
    moveFrame: 0,
    shieldCharges: 0,
    dualWield: false,
    visual: { state: 'idle', elapsedMs: 0, facingX: 1 }
  };
}

function makeEnemy(type) {
  return {
    type,
    x: 300,
    y: 180,
    width: 24,
    height: 24,
    rank: 'basic',
    color: '#31d17f',
    health: 20,
    maxHealth: 20,
    shieldActive: false,
    visual: { state: 'move', elapsedMs: 80, facingX: -1 }
  };
}

function makeBoss(archetype, visualId = archetype) {
  return {
    archetype,
    visualId,
    x: 600,
    y: 220,
    width: 72,
    height: 72,
    color: '#31d17f',
    health: 300,
    maxHealth: 300,
    rotation: 0,
    visual: { state: 'idle', elapsedMs: 0, facingX: -1 }
  };
}

function makeContext(calls) {
  return new Proxy({ imageSmoothingEnabled: false, measureText: (text) => ({ width: text.length * 12 }) }, {
    get(target, name) {
      if (!(name in target)) {
        target[name] = (...args) => {
          calls.push({ name, args });
        };
      }
      return target[name];
    },
    set(target, name, value) {
      target[name] = value;
      return true;
    }
  });
}
