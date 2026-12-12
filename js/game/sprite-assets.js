// Authoring notes are used by atlas checks only. Keep the fallback pixel art in all builds.
const WITH_NOTES = import.meta.env?.DEV !== false;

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
    '..SWCWS.Y.',
    '.KWPCKW.YY',
    'KKKWCW.YY.',
    '.KWPYK....',
    '..K.K.....',
    '.C...C....',
    'C..P..C...'
  ], '#00ff88', WITH_NOTES && {
    identity: 'anchor_zero',
    narrativeRole: '锚点零号',
    protocolTag: 'zero_point',
    hasFrame: false,
    core: '静止核心'
  }),

  move: makeSprite([
    '....K.....',
    '...KKK....',
    '..KSSSK...',
    '..SWCWSY..',
    '..KWPCWYY.',
    '.KKKWCY...',
    'CKWPYK....',
    '..KK......',
    '.C..K.....',
    'C.P..C....'
  ], '#00ff88', WITH_NOTES && {
    identity: 'anchor_zero',
    narrativeRole: '锚点零号',
    protocolTag: 'zero_point',
    hasFrame: false,
    core: '静止核心'
  }),

  shoot: makeSprite([
    '....K.....',
    '...KKK....',
    '..KSSSK...',
    '..SWCWSYYY',
    '.KWPCKWYYY',
    'KKKWCWYYYY',
    '.KWPYK.YY.',
    '..K.K.....',
    '.C...C....',
    'C..P..C...'
  ], '#00ff88', WITH_NOTES && {
    identity: 'anchor_zero',
    narrativeRole: '锚点零号',
    protocolTag: 'zero_point',
    hasFrame: false,
    core: '静止核心'
  }),
});

const SPRITES = Object.freeze({
  charger: makeSprite([
    'G..RR..G',
    'GGRKKRGG',
    'GRWKKWRG',
    'RRRGGRRR',
    '.RGGGRR.',
    'G.RRR.G.',
    'G..RR..G',
    'G......G'
  ], '#31d17f', WITH_NOTES && {
    narrativeRole: '裂根兽',
    protocolTag: 'life',
    silhouette: 'root_beast'
  }),

  dodger: makeSprite([
    '...G....',
    '..GPG...',
    '.GPKPG..',
    'GPPKPPG.',
    '.GPPPG..',
    '..P.P...',
    '.G...G..',
    '........'
  ], '#8d7cff', WITH_NOTES && {
    narrativeRole: '闪叶猎手',
    protocolTag: 'life',
    silhouette: 'leaf_stalker'
  }),

  sniper: makeSprite([
    '..YYYY..',
    '.YOKKOY.',
    'YOKKKKOY',
    'YYYYYYYY',
    '..YKKY..',
    '.Y.KK.Y.',
    '....Y...',
    '........'
  ], '#ffcd54', WITH_NOTES && {
    narrativeRole: '日冕观测者',
    protocolTag: 'sun',
    silhouette: 'solar_scope'
  }),

  tank: makeSprite([
    '..GGGG..',
    '.GKKKKG.',
    'GGWGGWGG',
    'GGMGGMGG',
    'GGKGGKGG',
    '.GGGGGG.',
    '..G..G..',
    '.G....G.'
  ], '#31d17f', WITH_NOTES && {
    narrativeRole: '树甲守卫',
    protocolTag: 'life',
    silhouette: 'bark_armor'
  }),

  speedster: makeSprite([
    '..G.....',
    '.GCG....',
    '..GCG...',
    '...GCG..',
    '..GCG...',
    '.GCG....',
    'G..G....',
    '........'
  ], '#5ee7ff', WITH_NOTES && {
    narrativeRole: '绿焰幼体',
    protocolTag: 'life',
    silhouette: 'greenflame_runner'
  }),

  support: makeSprite([
    '...Y....',
    '..YGY...',
    '.YGWGY..',
    'GGWCWGG.',
    '.YGWGY..',
    '..YGY...',
    '.G...G..',
    '........'
  ], '#7dff9b', WITH_NOTES && {
    narrativeRole: '灵蜂祭司',
    protocolTag: 'life',
    silhouette: 'spirit_bee'
  }),

  shield_guard: makeSprite([
    '..TTTT..',
    '.TYWWYT.',
    'TWWKKWWT',
    'TTYCCYTT',
    '.TWWWWT.',
    '..TTTT..',
    '..T..T..',
    '.T....T.'
  ], '#74ffd6', WITH_NOTES && {
    narrativeRole: '晶盾矿卫',
    protocolTag: 'sun',
    silhouette: 'crystal_shield'
  }),

  hazard: makeSprite([
    '..MKKM..',
    '.MKKKKM.',
    'MMKWWKMM',
    'MKWMMWKM',
    'MKWPPWKM',
    'MMKWWKMM',
    '.MKKKKM.',
    '..MKKM..'
  ], '#ff58d2', WITH_NOTES && {
    narrativeRole: '裂隙胃囊',
    protocolTag: 'gravity',
    silhouette: 'rift_maw'
  }),

  splitter: makeSprite([
    '...C....',
    '..CPC...',
    '.CPWPC..',
    'CPWKWPC.',
    '.CPWPC..',
    '..CPC...',
    '.C.C.C..',
    'C..P..C.'
  ], '#44f5ff', WITH_NOTES && {
    narrativeRole: '回声复制体',
    protocolTag: 'echo',
    silhouette: 'memory_clone'
  }),

  time_warper: makeSprite([
    '..YYYY..',
    '.YKKKKY.',
    'YKYWWKY.',
    'YKYCYYK.',
    'YKYYCKY.',
    'YKYWWKY.',
    '.YKKKKY.',
    '..Y..Y..'
  ], '#ffd166', WITH_NOTES && {
    narrativeRole: '旧秒术士',
    protocolTag: 'time',
    silhouette: 'broken_clock'
  })
});

const BOSS_SPRITES = Object.freeze({
  rhythm_gatekeeper: makeSprite([
    '..GGGG..',
    '.GKKKKG.',
    'GGYKKYGG',
    'GKKCCKKG',
    'GKGYYGKG',
    'GGGKKGGG',
    '.G.GG.G.',
    'G......G'
  ], '#31d17f', WITH_NOTES && {
    bossRole: '藤冠猎手',
    protocolTag: 'life',
    silhouette: 'vine_crown_hunter'
  }),

  time_combo_gate: makeSprite([
    '..CPCP..',
    '.CPKKPC.',
    'CPKYYKPC',
    'PKYCCYKP',
    'PKYCCYKP',
    'CPKYYKPC',
    '.CPKKPC.',
    '..CPCP..'
  ], '#58d6ff', WITH_NOTES && {
    bossRole: '锚点/回声复合体',
    protocolTag: 'echo',
    silhouette: 'anchor_echo_gate'
  }),

  forest_guardian_trial: makeSprite([
    '.GGGGGG.',
    'GGWGGWGG',
    'GGGKKGGG',
    'GWGCCGWG',
    'GGGYYGGG',
    'GGGGGGGG',
    '.G.GG.G.',
    'G..GG..G'
  ], '#31d17f', WITH_NOTES && {
    bossRole: '翠核母树 伊芙拉',
    protocolTag: 'life',
    silhouette: 'mother_tree_core'
  }),

  theme_boss: makeSprite([
    '..WWWW..',
    '.WKKKKW.',
    'WKWGGWKW',
    'WKGCYGKW',
    'WKGYCGKW',
    'WKWGGWKW',
    '.WKKKKW.',
    '..WWWW..'
  ], '#aeb8ff', WITH_NOTES && {
    bossRole: '协议核心',
    protocolTag: 'protocol',
    silhouette: 'prism_core'
  })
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
