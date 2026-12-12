import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { clientMembers } from '../build/client-members.js';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { captureCampaignCheckpoint } from '../js/game/campaign-checkpoint.js';
import { WEAPONS } from '../js/core/weapon-system.js';
import { BOSS_ECOSYSTEMS } from '../js/game/boss-ecosystem-data.js';

function publicKeys(value, path = '') {
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    assert.ok(!clientMembers.test(key), 'A persisted or external key would be renamed: ' + path + key);
    publicKeys(item, path + key + '.');
  }
}

test('built clients preserve DOM dataset and element names, saved games and packed attack parameters', () => {
  const root = new URL('../js/', import.meta.url);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) assert.ok(!clientMembers.test(match[1]), match[1]);
  for (const name of readdirSync(root, { recursive: true }).filter(n => n.endsWith('.js'))) {
    const js = readFileSync(new URL(name.replaceAll('\\', '/'), root), 'utf8');
    for (const [, key] of js.matchAll(/\.dataset\??\.(\w+)/g)) assert.ok(!clientMembers.test(key), key);
  }
  const { engine } = makeQuickEngine();
  engine.start('normal');
  const checkpoint = captureCampaignCheckpoint(engine);
  assert.ok(checkpoint);
  publicKeys(checkpoint);
  publicKeys(engine.profile);
  publicKeys(engine.quickProgress);
  publicKeys(JSON.parse(readFileSync(new URL('game/hostile-attack-profiles.json', root), 'utf8')));
});

test('field guide contains every weapon, evolution path, minion and encounter description', () => {
  const guide = JSON.parse(readFileSync(new URL('../js/core/field-guide.json', import.meta.url), 'utf8'));
  const expected = {};
  for (const weapon of Object.values(WEAPONS)) {
    expected[weapon.id] = [weapon.unlockHint, weapon.lore];
    for (const evolution of weapon.evolutions) expected[evolution.id] = evolution.summary;
  }
  for (const family of BOSS_ECOSYSTEMS) {
    expected[family.id] = family.thesis;
    for (const minion of family.minions) expected[minion.id] = minion.lesson;
  }
  assert.deepEqual(expected, guide);
  assert.ok(Object.values(expected).flat().every(line => typeof line === 'string' && line.trim().length > 2));
});
