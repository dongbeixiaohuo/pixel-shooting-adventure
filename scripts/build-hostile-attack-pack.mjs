import { readFile, writeFile } from 'node:fs/promises';
import { HOSTILE_ATTACK_PROFILES, HIDDEN_TRIAL_ATTACK_PROFILE } from '../js/game/hostile-attack-data.js';
import { QUICK_ATTACK_PROFILES } from '../js/game/quick-attack-data.js';

const outputUrl = new URL('../js/game/hostile-attack-profiles.json', import.meta.url);
const packProfile = (profile) => [
  profile.id, profile.name, profile.boss, profile.initialCooldownMs, profile.rotation, profile.phases,
  Object.values(profile.patterns).map((pattern) => [
    pattern.id, pattern.telegraphMs, pattern.repeatTelegraphScale, pattern.recoverMs,
    pattern.threatCost, pattern.fullScreen, pattern.trigger, pattern.telegraph,
    pattern.actions.map((action) => [
      action.atMs, action.primitive, action.counterKind, action.visualKind,
      action.damageShare, action.maxHits, action.params
    ])
  ])
];
const source = JSON.stringify({
  profiles: Object.values(HOSTILE_ATTACK_PROFILES).map(packProfile),
  hidden: packProfile(HIDDEN_TRIAL_ATTACK_PROFILE),
  quick: Object.values(QUICK_ATTACK_PROFILES).map(packProfile)
});
const output = source + '\n';

if (process.argv.includes('--check')) {
  const current = await readFile(outputUrl, 'utf8');
  if (current.replaceAll('\r\n', '\n') !== output) throw new Error('Hostile attack pack is stale; run npm run assets:attack-pack');
} else {
  await writeFile(outputUrl, output, 'utf8');
}
console.log(`Hostile attack data: ${Buffer.byteLength(output)} B JSON`);
