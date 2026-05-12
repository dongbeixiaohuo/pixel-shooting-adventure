import test from 'node:test';
import assert from 'node:assert/strict';

import { ENEMY_TYPES } from '../js/game/world-data.js';
import {
  BOSS_SPRITE_KEYS,
  getBossSprite,
  getEnemySprite,
  getPlayerSprite,
  PLAYER_POSES,
  validateSpriteAsset
} from '../js/game/sprite-assets.js';

test('player anchor zero poses are valid pixel assets', () => {
  for (const pose of PLAYER_POSES) {
    const sprite = getPlayerSprite(pose);

    assert.equal(validateSpriteAsset(sprite), true, pose);
    assert.equal(sprite.identity, 'anchor_zero');
    assert.equal(sprite.core, '静止核心');
    assert.equal(sprite.hasFrame, false);
  }
});

test('every enemy type has a valid matching sprite', () => {
  for (const type of Object.keys(ENEMY_TYPES)) {
    const sprite = getEnemySprite(type);
    assert.equal(validateSpriteAsset(sprite), true, type);
  }
});

test('boss archetypes have valid sprites', () => {
  for (const key of BOSS_SPRITE_KEYS) {
    assert.equal(validateSpriteAsset(getBossSprite(key)), true, key);
  }
});
