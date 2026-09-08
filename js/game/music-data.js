const TRACK_DEFINITIONS = [
  track({
    id: 'menu',
    key: 'music:menu',
    title: '锚点零号',
    path: 'music/anchor-zero.wav',
    bpm: 96,
    bars: 8,
    style: 'ambient',
    gain: 0.78,
    chords: [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50]]
  }),
  track({
    id: 'battleVerdant',
    key: 'music:battle-verdant',
    title: '世界重新流动',
    path: 'music/world-in-motion.wav',
    bpm: 128,
    bars: 8,
    style: 'drive',
    gain: 0.9,
    chords: [[45, 48, 52], [48, 52, 55], [43, 47, 50], [41, 45, 48]]
  }),
  track({
    id: 'battleAbyss',
    key: 'music:battle-abyss',
    title: '记忆潮汐',
    path: 'music/memory-engine.wav',
    bpm: 112,
    bars: 8,
    style: 'broken',
    gain: 0.88,
    chords: [[38, 41, 45], [34, 38, 41], [41, 45, 48], [36, 40, 43]]
  }),
  track({
    id: 'battleNull',
    key: 'music:battle-null',
    title: '零点棱镜',
    path: 'music/null-prism.wav',
    bpm: 132,
    bars: 8,
    style: 'precision',
    gain: 0.86,
    chords: [[40, 43, 47], [41, 45, 48], [45, 48, 52], [44, 47, 50]]
  }),
  track({
    id: 'boss',
    key: 'music:boss',
    title: '协议坍缩',
    path: 'music/protocol-collapse.wav',
    bpm: 150,
    bars: 8,
    style: 'boss',
    gain: 0.94,
    chords: [[40, 43, 47], [40, 44, 47], [41, 45, 48], [39, 43, 46]]
  }),
  track({
    id: 'defeat',
    key: 'music:defeat',
    title: '时间再次静止',
    path: 'music/time-still.wav',
    bpm: 72,
    bars: 4,
    style: 'lament',
    gain: 0.72,
    chords: [[45, 48, 52], [43, 47, 50], [41, 45, 48], [40, 44, 47]]
  })
];

export const MUSIC_TRACKS = Object.freeze(Object.fromEntries(
  TRACK_DEFINITIONS.map((definition) => [definition.id, definition])
));

export const MUSIC_TRACK_LIST = Object.freeze([...TRACK_DEFINITIONS]);

export function getMusicKeyForScene({ state = 'menu', runStage = null, level = 1, boss = null } = {}) {
  if (runStage === 'quick_victory') return MUSIC_TRACKS.menu.key;
  if (state === 'gameover') return MUSIC_TRACKS.defeat.key;
  if (state !== 'playing') return MUSIC_TRACKS.menu.key;
  if (boss) return MUSIC_TRACKS.boss.key;

  const ecosystemIndex = Math.max(0, Math.floor((Math.max(1, Number(level) || 1) - 1) / 5));
  if (ecosystemIndex < 4) return MUSIC_TRACKS.battleVerdant.key;
  if (ecosystemIndex < 8) return MUSIC_TRACKS.battleAbyss.key;
  return MUSIC_TRACKS.battleNull.key;
}

function track(definition) {
  return Object.freeze({
    ...definition,
    loop: true,
    chords: Object.freeze(definition.chords.map((chord) => Object.freeze([...chord])))
  });
}
