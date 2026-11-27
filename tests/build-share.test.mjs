import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeBuildShare, decodeBuildShare } from '../js/shared/build-share.js';

const FULL_BUILD = {
  weaponId: 'prism_lance-01',
  weaponLevel: 5,
  evolutionId: 'evolution_storm',
  specializationId: 'special_focus',
  secondaryWeaponId: 'secondary_arc',
  upgrades: { damage: 20, cooldown: 0, multishot: 3 },
  timeRelics: ['relic_clock', 'relic_echo', 'relic_clock']
};

const normalized = (overrides = {}) => ({
  version: 1,
  weaponId: 'prism_lance-01',
  weaponLevel: 5,
  evolutionId: 'evolution_storm',
  specializationId: 'special_focus',
  secondaryWeaponId: 'secondary_arc',
  upgrades: { cooldown: 0, damage: 20, multishot: 3 },
  timeRelics: ['relic_clock', 'relic_echo'],
  ...overrides
});

function checksum(payload) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < payload.length; index += 1) {
    hash = Math.imul(hash ^ payload.charCodeAt(index), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function payloadFromText(text) {
  return Buffer.from(new TextEncoder().encode(text)).toString('base64url');
}

function textFromPayload(payload) {
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(payload, 'base64url'));
}

function codeForText(text) {
  const payload = payloadFromText(text);
  return `PRISM2.${payload}.${checksum(payload)}`;
}

function validCode() {
  return encodeBuildShare(FULL_BUILD);
}

test('roundtrips a complete build through the Node Buffer path and deduplicates relics', () => {
  assert.equal(typeof Buffer, 'function');
  const code = validCode();
  assert.match(code, /^PRISM2\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
  assert.deepEqual(decodeBuildShare(code), normalized());
});

test('encoding is deterministic across input field and upgrade key order', () => {
  const reordered = {
    timeRelics: ['relic_clock', 'relic_echo', 'relic_clock'],
    upgrades: { multishot: 3, damage: 20, cooldown: 0 },
    secondaryWeaponId: 'secondary_arc',
    specializationId: 'special_focus',
    evolutionId: 'evolution_storm',
    weaponLevel: 5,
    weaponId: 'prism_lance-01'
  };
  assert.equal(encodeBuildShare(reordered), validCode());
});

test('normalizes omitted optional fields and explicit undefined values', () => {
  const minimal = { weaponId: 'a', weaponLevel: 1 };
  const expected = {
    version: 1,
    weaponId: 'a',
    weaponLevel: 1,
    evolutionId: null,
    specializationId: null,
    secondaryWeaponId: null,
    upgrades: {},
    timeRelics: []
  };
  assert.deepEqual(decodeBuildShare(encodeBuildShare(minimal)), expected);
  assert.equal(encodeBuildShare({
    weaponLevel: 1,
    weaponId: 'a',
    evolutionId: undefined,
    specializationId: undefined,
    secondaryWeaponId: undefined,
    upgrades: undefined,
    timeRelics: undefined
  }), encodeBuildShare(minimal));
});

test('supports the browser btoa/atob path without Buffer and produces the same code', () => {
  const nodeCode = validCode();
  const savedBuffer = globalThis.Buffer;
  try {
    globalThis.Buffer = undefined;
    const browserCode = encodeBuildShare(FULL_BUILD);
    assert.equal(browserCode, nodeCode);
    assert.deepEqual(decodeBuildShare(browserCode), normalized());
  } finally {
    globalThis.Buffer = savedBuffer;
  }
});

test('accepts id and numeric boundaries', () => {
  for (const weaponLevel of [1, 5]) {
    assert.equal(decodeBuildShare(encodeBuildShare({ weaponId: 'a', weaponLevel })).weaponLevel, weaponLevel);
  }
  const longId = 'A_0-'.padEnd(64, 'z');
  const upgrades = Object.fromEntries(Array.from({ length: 14 }, (_, index) => [`upgrade_${index}`, index % 21]));
  const timeRelics = Array.from({ length: 6 }, (_, index) => `relic_${index}`);
  const decoded = decodeBuildShare(encodeBuildShare({
    weaponId: longId,
    weaponLevel: 5,
    evolutionId: null,
    specializationId: null,
    secondaryWeaponId: null,
    upgrades: { zero: 0, twenty: 20, ...upgrades },
    timeRelics
  }));
  assert.equal(decoded.weaponId, longId);
  assert.equal(decoded.upgrades.zero, 0);
  assert.equal(decoded.upgrades.twenty, 20);
  assert.equal(Object.keys(decoded.upgrades).length, 16);
  assert.equal(decoded.timeRelics.length, 6);
});

test('rejects invalid weapon levels with a field-specific error', () => {
  for (const weaponLevel of [undefined, null, 0, 6, 1.5, NaN, Infinity, -Infinity, '1']) {
    assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel }), /weaponLevel/);
  }
});

test('rejects malformed, non-string, and Unicode ids', () => {
  for (const weaponId of [undefined, null, '', 'a'.repeat(65), 'bad.id', 'has space', '脉冲', 1, [], {}]) {
    assert.throws(() => encodeBuildShare({ weaponId, weaponLevel: 1 }), /weaponId/);
  }
  for (const field of ['evolutionId', 'specializationId', 'secondaryWeaponId']) {
    for (const value of ['', 'a'.repeat(65), 'bad.id', '脉冲', 1, [], {}]) {
      assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, [field]: value }), new RegExp(field));
    }
  }
});

test('rejects non-plain upgrades, invalid values, bad keys, and more than 16 entries', () => {
  for (const upgrades of [null, [], 'damage', new Map(), new Date()]) {
    assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, upgrades }), /upgrades/);
  }
  for (const value of [-1, 21, 1.5, NaN, Infinity, -Infinity, '1', null, undefined]) {
    assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, upgrades: { damage: value } }), /upgrades/);
  }
  for (const key of ['', 'a'.repeat(65), 'bad.key', 'bad key', '脉冲']) {
    assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, upgrades: { [key]: 1 } }), /upgrades/);
  }
  const seventeen = Object.fromEntries(Array.from({ length: 17 }, (_, index) => [`u${index}`, 1]));
  assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, upgrades: seventeen }), /upgrades/);
});

test('validates time relics and deduplicates before applying the six-id limit', () => {
  for (const timeRelics of [null, {}, 'relic', [null], [1], [''], ['bad.id'], ['脉冲']]) {
    assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, timeRelics }), /timeRelics/);
  }
  const seven = Array.from({ length: 7 }, (_, index) => `relic_${index}`);
  assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, timeRelics: seven }), /timeRelics/);
  const decoded = decodeBuildShare(encodeBuildShare({
    weaponId: 'a',
    weaponLevel: 1,
    timeRelics: ['r1', 'r1', 'r2', 'r2', 'r3', 'r3', 'r4', 'r5', 'r6']
  }));
  assert.deepEqual(decoded.timeRelics, ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
});

test('rejects array or null root values, extra fields, caller versions, and cycles', () => {
  for (const build of [null, undefined, [], 'build', 1]) {
    assert.throws(() => encodeBuildShare(build), /build/i);
  }
  for (const extra of [{ extra: true }, { version: 1 }, { version: 2 }]) {
    assert.throws(() => encodeBuildShare({ weaponId: 'a', weaponLevel: 1, ...extra }), /field|version/i);
  }
  const cyclic = { weaponId: 'a', weaponLevel: 1 };
  cyclic.self = cyclic;
  assert.throws(() => encodeBuildShare(cyclic), /field|cycle/i);
});

test('rejects malformed codes, score hashes, oversized input, and bad checksums', () => {
  const code = validCode();
  const [prefix, payload, sum] = code.split('.');
  const badSum = `${sum.slice(0, 7)}${sum.endsWith('0') ? '1' : '0'}`;
  const invalid = [
    null, undefined, 1, [], {}, '', 'PRISM-12345678', 'PRISM1.abc.00000000',
    'PRISM2.onlyone', `${prefix}.${payload}`, `${prefix}.${payload}.${sum}.extra`,
    `${prefix}.${payload}=.${sum}`, `${prefix}.not*base64.${sum}`,
    `${prefix}.${payload}.0`, `${prefix}.${payload}.gggggggg`,
    `${prefix}.${payload}.${badSum}`, `${prefix}.${payload.slice(0, -1)}.${sum}`,
    'x'.repeat(4097)
  ];
  for (const value of invalid) {
    assert.throws(() => decodeBuildShare(value), Error);
  }
});

test('rejects an unknown payload version even with a valid checksum', () => {
  const parsed = JSON.parse(textFromPayload(validCode().split('.')[1]));
  parsed.version = 2;
  assert.throws(() => decodeBuildShare(codeForText(JSON.stringify(parsed))), /version/i);
});

test('rejects unknown decoded fields instead of trusting them as combat configuration', () => {
  const parsed = JSON.parse(textFromPayload(validCode().split('.')[1]));
  parsed.damage = 999999;
  assert.throws(() => decodeBuildShare(codeForText(JSON.stringify(parsed))), /field/i);
});

test('rejects invalid UTF-8 and Unicode payload ids safely', () => {
  const invalidBytesPayload = Buffer.from([0xc3, 0x28]).toString('base64url');
  const invalidUtf8 = `PRISM2.${invalidBytesPayload}.${checksum(invalidBytesPayload)}`;
  assert.throws(() => decodeBuildShare(invalidUtf8), /UTF-8/i);

  const unicode = JSON.parse(textFromPayload(validCode().split('.')[1]));
  unicode.weaponId = '脉冲';
  assert.throws(() => decodeBuildShare(codeForText(JSON.stringify(unicode))), /weaponId/);
});

test('rejects noncanonical JSON and base64url encoding even with valid checksums', () => {
  const code = validCode();
  const payload = code.split('.')[1];
  const parsed = JSON.parse(textFromPayload(payload));
  const pretty = codeForText(JSON.stringify(parsed, null, 2));
  assert.throws(() => decodeBuildShare(pretty), /canonical|encoding/i);

  const reordered = codeForText(JSON.stringify({
    weaponId: parsed.weaponId,
    version: parsed.version,
    weaponLevel: parsed.weaponLevel,
    evolutionId: parsed.evolutionId,
    specializationId: parsed.specializationId,
    secondaryWeaponId: parsed.secondaryWeaponId,
    upgrades: parsed.upgrades,
    timeRelics: parsed.timeRelics
  }));
  assert.throws(() => decodeBuildShare(reordered), /canonical|encoding/i);
  assert.throws(() => decodeBuildShare(`PRISM2.${payload}=.${checksum(`${payload}=`)}`), /code|format|canonical|encoding/i);
});
