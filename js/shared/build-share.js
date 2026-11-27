const PREFIX = 'PRISM2';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const CODE = /^PRISM2\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/;
const INPUT_FIELDS = new Set([
  'weaponId', 'weaponLevel', 'evolutionId', 'specializationId',
  'secondaryWeaponId', 'secondaryWeaponLevel', 'upgrades', 'timeRelics'
]);
const PAYLOAD_FIELDS = [
  'version', 'weaponId', 'weaponLevel', 'evolutionId', 'specializationId',
  'secondaryWeaponId', 'upgrades', 'timeRelics'
];

function fail(message) {
  throw new Error(`Invalid build share: ${message}`);
}

function plainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function validId(value) {
  return typeof value === 'string' && ID.test(value);
}

function nullableId(value, field) {
  if (value === undefined || value === null) return null;
  if (!validId(value)) fail(`${field} must be null or a valid id`);
  return value;
}

function normalize(build, encoded = false) {
  if (!plainObject(build)) fail('build must be a plain object');
  const allowed = encoded ? new Set([...PAYLOAD_FIELDS, 'secondaryWeaponLevel']) : INPUT_FIELDS;
  for (const key of Object.keys(build)) {
    if (!allowed.has(key)) fail(`unknown field: ${key}`);
  }
  if (encoded) {
    for (const key of PAYLOAD_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(build, key)) fail(`missing field: ${key}`);
    }
    if (build.version !== 1) fail('unsupported payload version');
  }
  if (!validId(build.weaponId)) fail('weaponId must be a valid id');
  if (!Number.isInteger(build.weaponLevel) || build.weaponLevel < 1 || build.weaponLevel > 5) {
    fail('weaponLevel must be an integer from 1 to 5');
  }

  if (build.secondaryWeaponLevel !== undefined) {
    const level = build.secondaryWeaponLevel;
    if (!build.secondaryWeaponId || !Number.isInteger(level) || level < 1 || level > 5) {
      fail('secondaryWeaponLevel must be an integer from 1 to 5 with a secondary weapon');
    }
    if (build.secondaryWeaponId === build.weaponId && level !== build.weaponLevel) {
      fail('secondaryWeaponLevel conflicts with the level of the same weapon');
    }
  }

  const sourceUpgrades = build.upgrades === undefined ? {} : build.upgrades;
  if (!plainObject(sourceUpgrades)) fail('upgrades must be a plain object');
  const entries = Object.entries(sourceUpgrades);
  if (entries.length > 16) fail('upgrades must contain at most 16 entries');
  for (const [key, value] of entries) {
    if (!validId(key)) fail('upgrades contains an invalid id');
    if (!Number.isInteger(value) || value < 0 || value > 20) {
      fail('upgrades values must be integers from 0 to 20');
    }
  }
  entries.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);

  const sourceRelics = build.timeRelics === undefined ? [] : build.timeRelics;
  if (!Array.isArray(sourceRelics)) fail('timeRelics must be an array');
  const timeRelics = [];
  const seen = new Set();
  for (const relic of sourceRelics) {
    if (!validId(relic)) fail('timeRelics contains an invalid id');
    if (!seen.has(relic)) {
      seen.add(relic);
      timeRelics.push(relic);
      if (timeRelics.length > 6) fail('timeRelics must contain at most 6 unique ids');
    }
  }

  return {
    version: 1,
    weaponId: build.weaponId,
    weaponLevel: build.weaponLevel,
    evolutionId: nullableId(build.evolutionId, 'evolutionId'),
    specializationId: nullableId(build.specializationId, 'specializationId'),
    secondaryWeaponId: nullableId(build.secondaryWeaponId, 'secondaryWeaponId'),
    ...(build.secondaryWeaponLevel !== undefined ? { secondaryWeaponLevel: build.secondaryWeaponLevel } : {}),
    upgrades: Object.fromEntries(entries),
    timeRelics
  };
}

function encodePayload(text) {
  const bytes = new TextEncoder().encode(text);
  let base64;
  if (typeof Buffer === 'function') {
    base64 = Buffer.from(bytes).toString('base64');
  } else {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    base64 = btoa(binary);
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodePayload(payload) {
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    let bytes;
    if (typeof Buffer === 'function') {
      bytes = new Uint8Array(Buffer.from(padded, 'base64'));
    } else {
      const binary = atob(padded);
      bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    fail('payload is not valid base64url or UTF-8');
  }
}

function checksum(payload) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < payload.length; index += 1) {
    hash = Math.imul(hash ^ payload.charCodeAt(index), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function encodeBuildShare(build) {
  const payload = encodePayload(JSON.stringify(normalize(build)));
  return `${PREFIX}.${payload}.${checksum(payload)}`;
}

export function decodeBuildShare(code) {
  if (typeof code !== 'string') fail('code must be a string');
  if (code.length > 4096) fail('code exceeds 4096 characters');
  const match = CODE.exec(code);
  if (!match) fail('code must use PRISM2.<base64url>.<8 lowercase hex digits>');
  const [, payload, sum] = match;
  if (checksum(payload) !== sum) fail('checksum mismatch');

  const text = decodePayload(payload);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail('payload is not valid JSON');
  }
  const build = normalize(parsed, true);
  if (encodePayload(JSON.stringify(build)) !== payload) fail('non-canonical payload encoding');
  return build;
}
