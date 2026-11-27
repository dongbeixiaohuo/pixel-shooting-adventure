import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expandAuthoredAttackData, HOSTILE_ATTACK_PROFILES, HIDDEN_TRIAL_ATTACK_PROFILE } from '../js/game/hostile-attack-data.js';
import { QUICK_ATTACK_PROFILES } from '../js/game/quick-attack-data.js';

test('the production attack data exactly matches every normalized authored profile', async () => {
  const packed = JSON.parse(await readFile(new URL('../js/game/hostile-attack-profiles.json', import.meta.url), 'utf8'));
  const authored = {
    profiles: Object.values(HOSTILE_ATTACK_PROFILES),
    hidden: HIDDEN_TRIAL_ATTACK_PROFILE,
    quick: Object.values(QUICK_ATTACK_PROFILES)
  };
  assert.equal(JSON.stringify(expandAuthoredAttackData(packed)), JSON.stringify(authored));
});
