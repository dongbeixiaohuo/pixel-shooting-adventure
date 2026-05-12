import test from 'node:test';
import assert from 'node:assert/strict';

import { CHAPTERS } from '../js/game/narrative-data.js';
import { ENEMY_TYPES } from '../js/game/world-data.js';
import {
  BOSS_SPRITE_KEYS,
  getBossSprite,
  getEnemySprite,
  getPlayerSprite,
  PLAYER_POSES,
  validateSpriteAsset
} from '../js/game/sprite-assets.js';

const PLAYER_IDENTITIES = new Set(['anchor_zero', 'human_samurai_anchor']);

const KEY_ENEMY_TYPES = Object.freeze([
  'charger',
  'dodger',
  'sniper',
  'tank',
  'speedster',
  'support',
  'shield_guard',
  'splitter',
  'time_warper',
  'hazard'
]);

function hasAnyMetadata(sprite, keys) {
  return keys.some((key) => typeof sprite[key] === 'string' && sprite[key].length > 0);
}

test('player visual identity is stable across all three poses', () => {
  assert.deepEqual([...PLAYER_POSES].sort(), ['idle', 'move', 'shoot']);

  for (const pose of PLAYER_POSES) {
    const sprite = getPlayerSprite(pose);

    assert.equal(validateSpriteAsset(sprite), true, `${pose} sprite should be a valid pixel asset`);
    assert.equal(
      PLAYER_IDENTITIES.has(sprite.identity),
      true,
      `${pose} sprite identity should be anchor_zero or human_samurai_anchor`
    );
    assert.equal(sprite.hasFrame, false, `${pose} sprite should not include an identity frame`);
  }
});

test('key enemy visual identities have narrative metadata', () => {
  for (const type of KEY_ENEMY_TYPES) {
    assert.ok(ENEMY_TYPES[type], `${type} should be defined in world enemy data`);

    const sprite = getEnemySprite(type);

    assert.equal(validateSpriteAsset(sprite), true, `${type} sprite should be a valid pixel asset`);
    assert.equal(
      hasAnyMetadata(sprite, ['narrativeRole', 'protocolTag']),
      true,
      `${type} sprite should declare narrativeRole or protocolTag metadata`
    );
  }
});

test('boss visual identities have boss metadata', () => {
  assert.ok(BOSS_SPRITE_KEYS.length > 0, 'boss sprite archetypes should be exported');
  assert.ok(CHAPTERS.length > 0, 'chapter narrative data should be available for boss context');

  for (const key of BOSS_SPRITE_KEYS) {
    const sprite = getBossSprite(key);

    assert.equal(validateSpriteAsset(sprite), true, `${key} sprite should be a valid pixel asset`);
    assert.equal(
      hasAnyMetadata(sprite, ['bossRole', 'protocolTag']),
      true,
      `${key} boss sprite should declare bossRole or protocolTag metadata`
    );
  }
});
