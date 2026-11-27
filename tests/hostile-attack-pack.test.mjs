import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { HOSTILE_ATTACK_PROFILE_PACK } from '../js/game/hostile-attack-profile-pack.js';
import { expandAuthoredAttackData, HOSTILE_ATTACK_PROFILES, HIDDEN_TRIAL_ATTACK_PROFILE } from '../js/game/hostile-attack-data.js';
import { QUICK_ATTACK_PROFILES } from '../js/game/quick-attack-data.js';

test('the production attack pack exactly matches every normalized authored profile', () => {
  const packed = JSON.parse(inflateRawSync(Buffer.from(HOSTILE_ATTACK_PROFILE_PACK, 'base64')).toString('utf8'));
  const authored = {
    profiles: Object.values(HOSTILE_ATTACK_PROFILES),
    hidden: HIDDEN_TRIAL_ATTACK_PROFILE,
    quick: Object.values(QUICK_ATTACK_PROFILES)
  };
  assert.equal(JSON.stringify(expandAuthoredAttackData(packed)), JSON.stringify(authored));
  assert.ok(HOSTILE_ATTACK_PROFILE_PACK.length < 12000, 'the pack must retain its delivery-size benefit');
});
