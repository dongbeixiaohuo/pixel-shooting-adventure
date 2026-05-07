import test from 'node:test';
import assert from 'node:assert/strict';

import { ENEMY_TYPES } from '../js/game/world-data.js';
import {
  BOSS_SPRITE_KEYS,
  getBossSprite,
  getEnemySprite,
  getPlayerSprite,
  validateSpriteAsset
} from '../js/game/sprite-assets.js';

test('player sprite is a valid pixel asset', () => {
  assert.equal(validateSpriteAsset(getPlayerSprite()), true);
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
