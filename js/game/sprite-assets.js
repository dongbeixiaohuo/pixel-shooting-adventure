const BASE_PALETTE = Object.freeze({
  K: '#071018',
  W: '#f1fff8',
  G: '#00ff88',
  C: '#5ee7ff',
  B: '#49a7ff',
  R: '#ff6f5c',
  O: '#ffb84a',
  P: '#8d7cff',
  M: '#ff58d2',
  T: '#74ffd6',
  Y: '#ffcd54',
  S: '#f0b889'
});

export const PLAYER_POSES = Object.freeze(['idle', 'move', 'shoot']);

const PLAYER_SPRITES = Object.freeze({
  idle: makeSprite([
    '....K.....',
    '...KKK....',
    '..KSSSK...',
    '..SWWWS.Y.',
    '.GGWGG.YY.',
    'GGGKG.YY..',
    '.GGGGY....',
    '..K.K.....',
    '.K...K....',
    'C.....C...'
  ], '#00ff88', {
    identity: 'human_samurai',
    hasFrame: false
  }),

  move: makeSprite([
    '....K.....',
    '...KKK....',
    '..KSSSK...',
    '..SWWWSY..',
    '..GGWGGYY.',
    '.GGGKGY...',
    'GGGGY.....',
    '..KK......',
    '.K..K.....',
    'C....C....'
  ], '#00ff88', {
    identity: 'human_samurai',
    hasFrame: false
  }),

  shoot: makeSprite([
    '....K.....',
    '...KKK....',
    '..KSSSK...',
    '..SWWWS...',
    '.GGWGGYYYY',
    'GGGKG..YY.',
    '.GGGG.....',
    '..K.K.....',
    '.K...K....',
    'C.....C...'
  ], '#00ff88', {
    identity: 'human_samurai',
    hasFrame: false
  }),
});

const SPRITES = Object.freeze({
  charger: makeSprite([
    'R......R',
    'RRRKKRRR',
    'RROKKORR',
    'RRRRRRRR',
    '.RRRRRR.',
    '.R.RR.R.',
    'R..RR..R',
    'R......R'
  ], '#ff6f5c'),

  dodger: makeSprite([
    '...P....',
    '..PPP...',
    '.PPKPP..',
    'PPPKPPP.',
    '.PPPPP..',
    '..P.P...',
    '.P...P..',
    '........'
  ], '#8d7cff'),

  sniper: makeSprite([
    '....YY..',
    '...YKY..',
    '..YKKY..',
    'YYYYYYYY',
    '..YKKY..',
    '...YKY..',
    '....Y...',
    '........'
  ], '#ffcd54'),

  tank: makeSprite([
    '..MMMM..',
    '.MKKKKM.',
    'MMWMMWMM',
    'MMMMMMMM',
    'MMKMMKMM',
    '.MMMMMM.',
    '..M..M..',
    '.M....M.'
  ], '#f05c8a'),

  speedster: makeSprite([
    '..C.....',
    '.CCC....',
    '..CCC...',
    '...CCC..',
    '..CCC...',
    '.CCC....',
    'C..C....',
    '........'
  ], '#5ee7ff'),

  support: makeSprite([
    '...G....',
    '..GGG...',
    '.GWWWG..',
    'GGWWWGG.',
    '.GWWWG..',
    '..GGG...',
    '...G....',
    '...G....'
  ], '#7dff9b'),

  shield_guard: makeSprite([
    '..TTTT..',
    '.TWWWWT.',
    'TWWKKWWT',
    'TWWTTWWT',
    '.TWWWWT.',
    '..TTTT..',
    '..T..T..',
    '.T....T.'
  ], '#74ffd6'),

  hazard: makeSprite([
    '..MMMM..',
    '.MKKKKM.',
    'MMKWWKMM',
    'MKWMMWKM',
    'MKWMMWKM',
    'MMKWWKMM',
    '.MKKKKM.',
    '..MMMM..'
  ], '#ff58d2'),

  splitter: makeSprite([
    '...C....',
    '..CCC...',
    '.CCWCC..',
    'CCWKWCC.',
    '.CCWCC..',
    '..CCC...',
    '.C.C.C..',
    'C.....C.'
  ], '#44f5ff'),

  time_warper: makeSprite([
    '..YYYY..',
    '.YKKKKY.',
    'YKYWWKY.',
    'YKYYYYY.',
    'YKYYKKY.',
    'YKYWWKY.',
    '.YKKKKY.',
    '..YYYY..'
  ], '#ffd166')
});

const BOSS_SPRITES = Object.freeze({
  rhythm_gatekeeper: makeSprite([
    '..YYYY..',
    '.YWWWWY.',
    'YWYKKYWY',
    'YKKYYKKY',
    'YKKYYKKY',
    'YWYKKYWY',
    '.YWWWWY.',
    '..Y..Y..'
  ], '#ffcd54'),

  time_combo_gate: makeSprite([
    '..YCCY..',
    '.YCKKCY.',
    'YCKYYKCY',
    'CKYCCYKC',
    'CKYCCYKC',
    'YCKYYKCY',
    '.YCKKCY.',
    '..YCCY..'
  ], '#ffd166'),

  forest_guardian_trial: makeSprite([
    '..GGGG..',
    '.GWWWWG.',
    'GGGKKGGG',
    'GWGYYGWG',
    'GGGYYGGG',
    '.GGGGGG.',
    '..G..G..',
    '.G....G.'
  ], '#31d17f'),

  theme_boss: makeSprite([
    '..WWWW..',
    '.WKKKKW.',
    'WKWGGWKW',
    'WKGYYGKW',
    'WKGYYGKW',
    'WKWGGWKW',
    '.WKKKKW.',
    '..WWWW..'
  ], '#aeb8ff')
});

export const BOSS_SPRITE_KEYS = Object.freeze(Object.keys(BOSS_SPRITES));

export function getPlayerSprite(pose = 'idle') {
  return PLAYER_SPRITES[pose] ?? PLAYER_SPRITES.idle;
}

export function getEnemySprite(type) {
  return SPRITES[type] ?? SPRITES.charger;
}

export function getBossSprite(archetype) {
  return BOSS_SPRITES[archetype] ?? BOSS_SPRITES.theme_boss;
}

export function validateSpriteAsset(sprite) {
  if (!sprite || !Array.isArray(sprite.pixels) || sprite.pixels.length === 0) {
    return false;
  }

  const width = sprite.pixels[0].length;
  if (!Number.isInteger(width) || width <= 0) {
    return false;
  }

  return sprite.pixels.every((row) => {
    return row.length === width && [...row].every((char) => char === '.' || Boolean(sprite.palette[char]));
  });
}

function makeSprite(pixels, glow, metadata = {}) {
  return Object.freeze({
    width: pixels[0].length,
    height: pixels.length,
    pixels: Object.freeze(pixels),
    palette: BASE_PALETTE,
    glow,
    ...metadata
  });
}
