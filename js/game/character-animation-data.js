import { WEAPON_ORDER } from '../core/weapon-system.js';
import { BOSS_MINION_DEFINITIONS } from './boss-ecosystem-data.js';

const defineState = (row, frames, frameMs, loop = true) => Object.freeze({
  row,
  frames: Object.freeze(frames),
  frameMs,
  loop
});

const defineSpec = (value) => Object.freeze({
  ...value,
  nativeFacingX: value.nativeFacingX < 0 ? -1 : 1,
  anchor: Object.freeze(value.anchor),
  states: Object.freeze(value.states)
});

const normalEnemyStates = () => ({
  idle: defineState(0, [0, 1], 180),
  move: defineState(1, [0, 1, 2, 3], 90),
  windup: defineState(2, [0, 1], 110, false),
  attack: defineState(3, [0, 1], 80, false),
  hurt: defineState(4, [0, 1], 70, false),
  death: defineState(5, [0, 1, 2, 3], 90, false)
});

const playerStates = () => ({
  idle: defineState(0, [0, 1, 2, 3], 160),
  move: defineState(1, [0, 1, 2, 3, 4, 5], 80),
  windup: defineState(2, [0, 1], 90, false),
  attack: defineState(3, [0, 1, 2, 3], 70, false),
  hurt: defineState(4, [0, 1], 80, false),
  death: defineState(5, [0, 1, 2, 3, 4, 5], 100, false)
});

const bossStates = () => ({
  idle: defineState(0, [0, 1, 2, 3], 170),
  move: defineState(1, [0, 1, 2, 3], 120),
  windup: defineState(2, [0, 1, 2], 120, false),
  attack: defineState(3, [0, 1, 2, 3, 4, 5], 85, false),
  hurt: defineState(4, [0, 1], 90, false),
  phase: defineState(5, [0, 1, 2, 3, 4, 5], 100, false),
  death: defineState(6, [0, 1, 2, 3, 4, 5, 6, 7], 120, false)
});

const definePlayerSpec = (weaponId) => {
  const fileStem = weaponId.replaceAll('_', '-');
  return defineSpec({
    key: `player:${weaponId}`,
    kind: 'player',
    id: 'hunter',
    weaponId,
    image: `assets/sprites/characters/hunter-${fileStem}.png`,
    metadata: `assets/sprites/characters/hunter-${fileStem}.json`,
    frameWidth: 48,
    frameHeight: 48,
    columns: 6,
    rows: 6,
    drawWidth: 48,
    drawHeight: 48,
    anchor: { x: 24, y: 43 },
    states: playerStates()
  });
};

const defineNormalEnemySpec = (id, frameSize, drawSize, anchorY) => {
  const fileStem = id.replaceAll('_', '-');
  return defineSpec({
    key: `enemy:${id}`,
    kind: 'enemy',
    id,
    image: `assets/sprites/enemies/${fileStem}.png`,
    metadata: `assets/sprites/enemies/${fileStem}.json`,
    frameWidth: frameSize,
    frameHeight: frameSize,
    columns: 4,
    rows: 6,
    drawWidth: drawSize,
    drawHeight: drawSize,
    anchor: { x: frameSize / 2, y: anchorY },
    states: normalEnemyStates()
  });
};

const ENEMY_VISUAL_GEOMETRY = Object.freeze({
  charger: Object.freeze([32, 58, 29]),
  dodger: Object.freeze([32, 52, 29]),
  sniper: Object.freeze([32, 56, 29]),
  tank: Object.freeze([48, 76, 43]),
  speedster: Object.freeze([32, 48, 29]),
  support: Object.freeze([40, 58, 36]),
  shield_guard: Object.freeze([48, 72, 43]),
  hazard: Object.freeze([40, 62, 36]),
  splitter: Object.freeze([40, 58, 36]),
  time_warper: Object.freeze([40, 62, 36])
});

const defineBossMinionSpec = (minion) => defineNormalEnemySpec(
  minion.id,
  ...ENEMY_VISUAL_GEOMETRY[minion.baseType]
);

const defineBossSpec = (id, options = {}) => {
  const fileStem = id.replaceAll('_', '-');
  return defineSpec({
    key: `boss:${id}`,
    kind: 'boss',
    id,
    image: `assets/sprites/bosses/${fileStem}.png`,
    metadata: `assets/sprites/bosses/${fileStem}.json`,
    frameWidth: 128,
    frameHeight: 128,
    columns: 8,
    rows: 7,
    drawWidth: options.drawWidth ?? 128,
    drawHeight: options.drawHeight ?? 128,
    nativeFacingX: options.nativeFacingX ?? -1,
    anchor: { x: 64, y: 118 },
    states: bossStates()
  });
};

export const CHARACTER_ANIMATION_SPECS = Object.freeze({
  ...Object.fromEntries(WEAPON_ORDER.map((weaponId) => [
    `player:${weaponId}`,
    definePlayerSpec(weaponId)
  ])),
  'enemy:charger': defineNormalEnemySpec('charger', 32, 58, 29),
  'enemy:dodger': defineNormalEnemySpec('dodger', 32, 52, 29),
  'enemy:sniper': defineNormalEnemySpec('sniper', 32, 56, 29),
  'enemy:tank': defineNormalEnemySpec('tank', 48, 76, 43),
  'enemy:speedster': defineNormalEnemySpec('speedster', 32, 48, 29),
  'enemy:support': defineNormalEnemySpec('support', 40, 58, 36),
  'enemy:shield_guard': defineNormalEnemySpec('shield_guard', 48, 72, 43),
  'enemy:hazard': defineNormalEnemySpec('hazard', 40, 62, 36),
  'enemy:splitter': defineNormalEnemySpec('splitter', 40, 58, 36),
  'enemy:time_warper': defineNormalEnemySpec('time_warper', 40, 62, 36),
  ...Object.fromEntries(BOSS_MINION_DEFINITIONS.map((minion) => [
    `enemy:${minion.id}`,
    defineBossMinionSpec(minion)
  ])),
  'boss:rhythm_gatekeeper': defineSpec({
    key: 'boss:rhythm_gatekeeper',
    kind: 'boss',
    id: 'rhythm_gatekeeper',
    image: 'assets/sprites/bosses/rhythm-gatekeeper.png',
    metadata: 'assets/sprites/bosses/rhythm-gatekeeper.json',
    frameWidth: 96,
    frameHeight: 96,
    columns: 8,
    rows: 7,
    drawWidth: 96,
    drawHeight: 96,
    nativeFacingX: -1,
    anchor: { x: 48, y: 86 },
    states: {
      idle: defineState(0, [0, 1, 2, 3], 170),
      move: defineState(1, [0, 1, 2, 3], 120),
      windup: defineState(2, [0, 1, 2], 120, false),
      attack: defineState(3, [0, 1, 2, 3, 4, 5], 85, false),
      hurt: defineState(4, [0, 1], 90, false),
      phase: defineState(5, [0, 1, 2, 3, 4, 5], 100, false),
      death: defineState(6, [0, 1, 2, 3, 4, 5, 6, 7], 120, false)
    }
  }),
  'boss:forest_guardian': defineBossSpec('forest_guardian'),
  'boss:helion': defineBossSpec('helion', { drawWidth: 118, drawHeight: 124 }),
  'boss:mnemosyne': defineBossSpec('mnemosyne', { drawWidth: 148, drawHeight: 112 }),
  'boss:atlas_gatekeeper': defineBossSpec('atlas_gatekeeper', { drawWidth: 136, drawHeight: 136 }),
  'boss:vulcan_executor': defineBossSpec('vulcan_executor', { drawWidth: 138, drawHeight: 138 }),
  'boss:null_regent': defineBossSpec('null_regent', { drawWidth: 136, drawHeight: 148 }),
  'boss:solar_sniper_array': defineBossSpec('solar_sniper_array', { drawWidth: 152, drawHeight: 112 }),
  'boss:seventh_anchor': defineBossSpec('seventh_anchor', { drawWidth: 138, drawHeight: 138 }),
  'boss:fallen_star_twins': defineBossSpec('fallen_star_twins', { drawWidth: 130, drawHeight: 146 }),
  'boss:null_vanguard': defineBossSpec('null_vanguard', { drawWidth: 142, drawHeight: 132 })
});

export function getCharacterAnimationSpec(subject = {}) {
  const kind = subject?.kind;
  const key = kind === 'player'
    ? `player:${subject.weaponId ?? ''}`
    : `${kind ?? ''}:${subject?.id ?? ''}`;
  return CHARACTER_ANIMATION_SPECS[key] ?? null;
}

export function resolveCharacterAnimationFrame(subject = {}) {
  const spec = getCharacterAnimationSpec(subject);
  if (!spec) return null;

  const stateName = Object.hasOwn(spec.states, subject.state) ? subject.state : 'idle';
  const state = spec.states[stateName];
  const elapsedMs = Math.max(0, subject.elapsedMs ?? 0);
  const rawIndex = Math.floor(elapsedMs / state.frameMs);
  const frameIndex = state.loop
    ? rawIndex % state.frames.length
    : Math.min(rawIndex, state.frames.length - 1);
  const column = state.frames[frameIndex];

  return {
    key: spec.key,
    image: spec.image,
    state: stateName,
    frameIndex,
    sourceX: column * spec.frameWidth,
    sourceY: state.row * spec.frameHeight,
    sourceWidth: spec.frameWidth,
    sourceHeight: spec.frameHeight,
    drawWidth: spec.drawWidth,
    drawHeight: spec.drawHeight,
    anchor: spec.anchor
  };
}

export function getCharacterAnimationDuration(subject, stateName) {
  const spec = getCharacterAnimationSpec(subject);
  if (!spec || !Object.hasOwn(spec.states, stateName)) return 0;

  const state = spec.states[stateName];
  return state.frames.length * state.frameMs;
}
