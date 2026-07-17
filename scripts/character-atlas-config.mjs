import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';

const COMMON = ['#061019', '#132b35', '#f1fff8', '#f0b889'];

export const CHARACTER_ATLAS_JOBS = Object.freeze([
  job('player:basic_knife', 'assets/source/characters/hunter-basic-knife-source.png', [
    ...COMMON, '#1d4960', '#3183a8', '#5ee7ff', '#00ff88', '#ffcd54', '#8d7cff'
  ]),
  job('enemy:charger', 'assets/source/characters/charger-source.png', [
    ...COMMON, '#173b26', '#28683f', '#31d17f', '#7dff9b', '#ff6f5c', '#ffb84a'
  ]),
  job('enemy:sniper', 'assets/source/characters/sniper-source.png', [
    ...COMMON, '#4c3217', '#8a5c1e', '#ffcd54', '#fff2a8', '#ff6f5c', '#5ee7ff'
  ]),
  job('enemy:tank', 'assets/source/characters/tank-source.png', [
    ...COMMON, '#142f20', '#245438', '#3f7f4f', '#7dff9b', '#b6d58a', '#ff6f5c'
  ]),
  job('boss:rhythm_gatekeeper', 'assets/source/characters/rhythm-gatekeeper-source.png', [
    ...COMMON, '#10291b', '#225f39', '#31d17f', '#7dff9b', '#ffcd54', '#ff6f5c',
    '#5ee7ff', '#8d7cff'
  ], {
    packedRows: true,
    framePadding: 4,
    rowSources: { 6: 'assets/source/characters/rhythm-gatekeeper-death-source.png' }
  })
]);

function job(key, source, palette, options = {}) {
  return Object.freeze({
    key,
    source,
    output: CHARACTER_ANIMATION_SPECS[key].image,
    metadata: CHARACTER_ANIMATION_SPECS[key].metadata,
    palette: Object.freeze(palette),
    alphaThreshold: 96,
    packedRows: options.packedRows ?? false,
    framePadding: options.framePadding ?? 0,
    rowSources: Object.freeze({ ...(options.rowSources ?? {}) }),
    spec: CHARACTER_ANIMATION_SPECS[key]
  });
}
