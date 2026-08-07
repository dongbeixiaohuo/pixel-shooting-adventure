import { clamp, normalize, rotate } from './math.js';
import { getWeaponEffectProfile } from './weapon-effect-profiles.js';

export const WEAPONS = {
  basic_knife: {
    id: 'basic_knife',
    name: '符文投射刃',
    rarity: 'common',
    branchName: '生命系',
    branchColor: '#5ee7ff',
    unlockHint: '初始武器。重复武器棱核会转化为奥术晶核。',
    lore: '最稳定的入门刃，适合把移动、射击和时间脉冲接成节奏。',
    baseDamage: 5,
    baseCooldownMs: 200,
    baseProjectileSpeed: 800,
    baseSize: 4,
    color: '#f7d84a',
    catalyst: 'attack_core',
    evolutions: [
      { id: 'wind_blade_array', name: '绿焰刀阵', path: 'tempo', color: '#96fff0', summary: '高射速刀阵，适合持续压制。' },
      { id: 'vital_razor_bloom', name: '生息刃花', path: 'burst', color: '#7dff9b', summary: '击杀后扩散刃花，适合连击清屏。' }
    ]
  },
  combat_knife: {
    id: 'combat_knife',
    name: '棱镜战斗刃',
    rarity: 'uncommon',
    branchName: '奥术系',
    branchColor: '#ffcd54',
    unlockHint: '精英或第 5 关 Boss 有概率掉落。',
    lore: '前方弧斩会切碎敌弹；每折射一枚弹体，本次近战伤害都会提高。',
    baseDamage: 7.68,
    baseCooldownMs: 180,
    baseProjectileSpeed: 1000,
    baseSize: 5,
    color: '#d9e2f1',
    catalyst: 'speed_core',
    evolutions: [
      { id: 'silver_tempest', name: '棱镜风暴', path: 'tempo', color: '#f3f7ff', summary: '双重宽弧高速清弹，覆盖更广但单刃威力降低。' },
      { id: 'mirror_executioner', name: '镜刑刃', path: 'crit', color: '#ffd95a', summary: '弧面收窄，每枚折射敌弹提供更高处决增幅。' }
    ]
  },
  pierce_lance: {
    id: 'pierce_lance',
    name: '炎阳断刃',
    rarity: 'rare',
    branchName: '炎阳系',
    branchColor: '#ff8a5c',
    unlockHint: '第 10 关 Boss 或炎阳主题精英掉落。',
    lore: '把热量压进一条线，专门撕开盾卫和高血量目标。',
    baseDamage: 12,
    baseCooldownMs: 320,
    baseProjectileSpeed: 900,
    baseSize: 5,
    color: '#ff8a5c',
    pierce: 3,
    catalyst: 'precision_core',
    evolutions: [
      { id: 'void_lance', name: '裂空长枪', path: 'pierce', color: '#ff5caa', summary: '穿透层数提升，适合直线清场。' },
      { id: 'sunfall_javelin', name: '坠日标枪', path: 'burst', color: '#ffb84a', summary: '首个命中目标爆裂，适合破盾。' }
    ]
  },
  orbit_blade: {
    id: 'orbit_blade',
    name: '回声轮刃',
    rarity: 'rare',
    branchName: '回声系',
    branchColor: '#8d7cff',
    unlockHint: '回声复制体、时间扭曲者和第 15 关 Boss 概率掉落。',
    lore: '投出后回旋归来，适合边退边把敌人拉进同一条轨迹。',
    baseDamage: 13.91,
    baseCooldownMs: 420,
    baseProjectileSpeed: 500,
    baseSize: 7,
    color: '#67ff7a',
    returns: true,
    catalyst: 'magnet_core',
    evolutions: [
      { id: 'permanent_orbit', name: '永续回声环', path: 'control', color: '#42ffac', summary: '回旋时间更长，适合区域封锁。' },
      { id: 'echo_saw_crown', name: '回声锯冠', path: 'pierce', color: '#b56cff', summary: '回程造成更高伤害，适合贴边反杀。' }
    ]
  },
  scatter_fang: {
    id: 'scatter_fang',
    name: '裂齿散射枪',
    rarity: 'uncommon',
    branchName: '裂齿系',
    branchColor: '#ff6f5c',
    unlockHint: '普通敌群和连击奖励中低概率掉落。',
    lore: '用宽角度弹幕换取贴脸爆发，清理小怪时反馈最直接。',
    baseDamage: 4.6,
    baseCooldownMs: 260,
    baseProjectileSpeed: 760,
    baseSize: 4,
    color: '#ff6f5c',
    pattern: 'wide_spread',
    catalyst: 'attack_core',
    evolutions: [
      { id: 'bloodspark_fan', name: '血火扇面', path: 'burst', color: '#ff3d5a', summary: '提高散射数量，适合近距清屏。' },
      { id: 'shatter_maw', name: '碎星颚', path: 'crit', color: '#ffd166', summary: '命中低血量敌人时造成处决。' }
    ]
  },
  pulse_rifle: {
    id: 'pulse_rifle',
    name: '脉冲步枪',
    rarity: 'rare',
    branchName: '脉冲系',
    branchColor: '#49a7ff',
    unlockHint: '狙击手、时间扭曲者或第 10 关后精英掉落。',
    lore: '稳定高速的中距离武器，适合在移动窗口中精确收割。',
    baseDamage: 9,
    baseCooldownMs: 176,
    baseProjectileSpeed: 1120,
    baseSize: 4,
    color: '#49a7ff',
    catalyst: 'precision_core',
    evolutions: [
      { id: 'phase_rifle', name: '相位步枪', path: 'tempo', color: '#5ee7ff', summary: '降低射击行动成本，适合高速循环。' },
      { id: 'deadeye_pulse', name: '死眼脉冲', path: 'crit', color: '#f7fbff', summary: '远距命中提升伤害，适合点杀精英。' }
    ]
  },
  void_repeater: {
    id: 'void_repeater',
    name: '虚空连发器',
    rarity: 'epic',
    branchName: '虚空系',
    branchColor: '#b56cff',
    unlockHint: '隐藏裂隙、时间扭曲者和 Boss 掉落池。',
    lore: '连续射击会拉开空间裂缝，让敌人在碎裂前先被拖慢。',
    baseDamage: 6,
    baseCooldownMs: 110,
    baseProjectileSpeed: 980,
    baseSize: 4,
    color: '#b56cff',
    slowMs: 900,
    slowMultiplier: 0.45,
    catalyst: 'magnet_core',
    evolutions: [
      { id: 'event_horizon_repeater', name: '视界连发器', path: 'control', color: '#8d7cff', summary: '命中会短暂牵引敌人。' },
      { id: 'nullstorm_chain', name: '零点链暴', path: 'tempo', color: '#d9e2f1', summary: '连续命中会缩短下一轮冷却。' }
    ]
  },
  thunder_bow: {
    id: 'thunder_bow',
    name: '雷相弓',
    rarity: 'epic',
    branchName: '雷相系',
    branchColor: '#ffd95a',
    unlockHint: '高连击奖励和第 15 关后 Boss 掉落。',
    lore: '每次蓄势都像把下一秒拧紧，适合等预警出现后精准反击。',
    baseDamage: 15,
    baseCooldownMs: 360,
    baseProjectileSpeed: 1280,
    baseSize: 5,
    color: '#ffd95a',
    pierce: 2,
    chainJumps: 1,
    chainRadius: 72,
    catalyst: 'precision_core',
    evolutions: [
      { id: 'stormverdict_bow', name: '雷裁弓', path: 'crit', color: '#fff2a8', summary: '反杀窗口首箭必定重击。' },
      { id: 'chainlight_arc', name: '链光弧', path: 'control', color: '#5ee7ff', summary: '命中后向邻近目标跳转电弧。' }
    ]
  },
  chrono_cannon: {
    id: 'chrono_cannon',
    name: '逆秒重炮',
    rarity: 'legendary',
    branchName: '逆秒系',
    branchColor: '#f05c8a',
    unlockHint: '稀有遗物累计 3 个后进入隐藏掉落池。',
    lore: '开火会让屏幕像停顿一拍，随后把压缩的时间一次轰出去。',
    baseDamage: 28,
    baseCooldownMs: 720,
    baseProjectileSpeed: 700,
    baseSize: 9,
    color: '#f05c8a',
    pierce: 4,
    blastRadius: 42,
    catalyst: 'attack_core',
    evolutions: [
      { id: 'doomsday_second', name: '末秒炮', path: 'burst', color: '#ff3d5a', summary: '重炮命中后产生大范围碎裂。' },
      { id: 'rewind_mortar', name: '回溯迫击', path: 'control', color: '#ffb84a', summary: '炮弹回卷并二次命中。' }
    ]
  },
  singularity_lotus: {
    id: 'singularity_lotus',
    name: '奇点莲',
    rarity: 'mythic',
    branchName: '奇点系',
    branchColor: '#f7fbff',
    unlockHint: '隐藏通道和 Boss 武器池极低概率出现。',
    lore: '传说武器。弹道像花瓣一样展开，把敌人拖进一个短暂坍缩点。',
    baseDamage: 18,
    baseCooldownMs: 480,
    baseProjectileSpeed: 860,
    baseSize: 7,
    color: '#f7fbff',
    pierce: 2,
    returns: true,
    pullRadius: 90,
    pullStrength: 18,
    catalyst: 'magnet_core',
    evolutions: [
      { id: 'whitehole_lotus', name: '白洞莲', path: 'control', color: '#ffffff', summary: '花瓣回旋时排斥敌弹。' },
      { id: 'blackstar_blossom', name: '黑星绽放', path: 'burst', color: '#b56cff', summary: '坍缩点结束时产生高伤爆发。' }
    ]
  },
  starfall_staff: {
    id: 'starfall_staff',
    name: '星陨法杖',
    rarity: 'rare',
    weaponClass: 'magic',
    damageType: 'magic',
    branchName: '星术系',
    branchColor: '#9cf7ff',
    unlockHint: '奥术系武器棱核、支援敌人和第 10 关后精英概率掉落。',
    lore: '法杖会把附近敌人的时间残影标成星点，魔弹会自己修正轨迹追过去。',
    baseDamage: 10,
    baseCooldownMs: 260,
    baseProjectileSpeed: 720,
    baseSize: 6,
    color: '#9cf7ff',
    homingStrength: 4.2,
    homingRange: 260,
    catalyst: 'precision_core',
    evolutions: [
      { id: 'meteor_covenant', name: '陨星契约', path: 'burst', color: '#ffb84a', summary: '魔弹坠落时带爆裂火花，适合点燃密集敌群。' },
      { id: 'astral_guidance', name: '星轨导引', path: 'control', color: '#f7fbff', summary: '追踪更稳定，适合边走位边收割。' }
    ]
  },
  prism_beam: {
    id: 'prism_beam',
    name: '棱镜光束',
    rarity: 'epic',
    weaponClass: 'beam',
    damageType: 'magic',
    branchName: '棱光系',
    branchColor: '#f7fbff',
    unlockHint: '隐藏通道开启后，Boss 武器池和高连击奖励中概率出现。',
    lore: '自动锁定最近目标的全场持续光束，高亮棱镜节点会明确标出每次命中。',
    baseDamage: 4.352,
    baseCooldownMs: 410,
    baseProjectileSpeed: 0,
    baseSize: 6,
    color: '#f7fbff',
    pierce: 5,
    beamLength: 680,
    beamThickness: 16,
    beamLifeMs: 180,
    catalyst: 'precision_core',
    evolutions: [
      { id: 'white_prism_line', name: '白棱裁线', path: 'pierce', color: '#ffffff', summary: '光束穿透层数提升，适合直线清场。' },
      { id: 'spectrum_saw', name: '虹谱锯光', path: 'tempo', color: '#96fff0', summary: '更高频率切割，但单次伤害降低。' }
    ]
  },
  rune_codex: {
    id: 'rune_codex',
    name: '符文法典',
    rarity: 'rare',
    weaponClass: 'zone',
    damageType: 'magic',
    branchName: '符文系',
    branchColor: '#7dff9b',
    unlockHint: '支援敌人、时间污染关卡和第 15 关后 Boss 掉落。',
    lore: '翻页时会把一个符文阵钉在地上，敌人踏进去会被持续灼写。',
    baseDamage: 7,
    baseCooldownMs: 520,
    baseProjectileSpeed: 0,
    baseSize: 8,
    color: '#7dff9b',
    zoneRadius: 58,
    zoneDurationMs: 1800,
    zoneTickMs: 420,
    catalyst: 'magnet_core',
    evolutions: [
      { id: 'verdant_seal', name: '苍翠封印', path: 'control', color: '#42ffac', summary: '法阵范围和控制能力提升，适合封路。' },
      { id: 'ember_scripture', name: '余烬经文', path: 'burst', color: '#ff8a5c', summary: '法阵爆发更高，适合定点清屏。' }
    ]
  },
  spirit_bell: {
    id: 'spirit_bell',
    name: '灵契魔铃',
    rarity: 'legendary',
    weaponClass: 'summon',
    damageType: 'magic',
    branchName: '灵契系',
    branchColor: '#d9e2f1',
    unlockHint: '隐藏通道、遗物奖励和第 20 关后 Boss 武器池低概率出现。',
    lore: '铃声会召出绕身灵体，它们会自动寻找目标补枪。',
    baseDamage: 8,
    baseCooldownMs: 620,
    baseProjectileSpeed: 640,
    baseSize: 8,
    color: '#d9e2f1',
    summonCount: 2,
    summonOrbitRadius: 42,
    summonFireCooldownMs: 520,
    catalyst: 'magnet_core',
    evolutions: [
      { id: 'choir_of_echoes', name: '回声圣咏', path: 'tempo', color: '#f3f7ff', summary: '灵体开火频率提升，适合稳定补伤。' },
      { id: 'warden_chime', name: '守望钟灵', path: 'control', color: '#8d7cff', summary: '灵体弹带控制和回旋倾向。' }
    ]
  },
  corrosive_hex: {
    id: 'corrosive_hex',
    name: '腐蚀咒瓶',
    rarity: 'epic',
    weaponClass: 'curse',
    damageType: 'magic',
    branchName: '咒蚀系',
    branchColor: '#a8ff5a',
    unlockHint: '隐藏裂隙、危险敌人和稀有遗物奖励中概率出现。',
    lore: '咒瓶命中后不会立刻结束，它会让后续伤害咬得更深。',
    baseDamage: 6,
    baseCooldownMs: 340,
    baseProjectileSpeed: 760,
    baseSize: 6,
    color: '#a8ff5a',
    dotMs: 1600,
    dotDps: 8,
    curseMs: 1700,
    damageTakenMultiplier: 1.28,
    catalyst: 'attack_core',
    evolutions: [
      { id: 'plague_star', name: '瘟星咒核', path: 'burst', color: '#d4ff4a', summary: '咒蚀爆发更高，适合厚血目标。' },
      { id: 'green_malediction', name: '翠绿恶言', path: 'control', color: '#7dff9b', summary: '诅咒持续更久，适合叠后续伤害。' }
    ]
  }
};

const WEAPON_LEVEL_CURVES = {
  basic_knife: [
    {},
    { damageMultiplier: 1.3 },
    { damageMultiplier: 1.55, projectileCountBonus: 1 },
    { damageMultiplier: 1.85, cooldownMultiplier: 0.92, pierceBonus: 1 },
    { damageMultiplier: 2.2, cooldownMultiplier: 0.85, projectileCountBonus: 1, pierceBonus: 1 }
  ],
  combat_knife: [
    {},
    { damageMultiplier: 1.33, sizeMultiplier: 1.2 },
    { damageMultiplier: 1.67, sizeMultiplier: 1.5, pierceBonus: 1 },
    { damageMultiplier: 2, cooldownMultiplier: 0.9, sizeMultiplier: 1.75, pierceBonus: 1 },
    { damageMultiplier: 2, cooldownMultiplier: 0.8, sizeMultiplier: 2.1, pierceBonus: 2 }
  ],
  pierce_lance: [
    {},
    { damageMultiplier: 1.35, pierceBonus: 1 },
    { damageMultiplier: 1.7, sizeMultiplier: 1.15, pierceBonus: 2 },
    { damageMultiplier: 2.15, cooldownMultiplier: 0.94, pierceBonus: 2, blastRadiusBonus: 12 },
    { damageMultiplier: 2.7, cooldownMultiplier: 0.88, pierceBonus: 3, blastRadiusBonus: 24 }
  ],
  orbit_blade: [
    {},
    { damageMultiplier: 1.3, pierceBonus: 1 },
    { damageMultiplier: 1.6, cooldownMultiplier: 0.92, sizeMultiplier: 1.15, pierceBonus: 1 },
    { damageMultiplier: 2, cooldownMultiplier: 0.86, sizeMultiplier: 1.3, pierceBonus: 2 },
    { damageMultiplier: 2.45, cooldownMultiplier: 0.8, sizeMultiplier: 1.45, pierceBonus: 3 }
  ],
  scatter_fang: [
    {},
    { damageMultiplier: 1.2, projectileCountBonus: 1 },
    { damageMultiplier: 1.45, projectileCountBonus: 2 },
    { damageMultiplier: 1.7, cooldownMultiplier: 0.92, projectileCountBonus: 3 },
    { damageMultiplier: 2.07, cooldownMultiplier: 0.85, projectileCountBonus: 4 }
  ],
  pulse_rifle: [
    {},
    { damageMultiplier: 1.25, cooldownMultiplier: 0.9 },
    { damageMultiplier: 1.5, cooldownMultiplier: 0.8, projectileSpeedMultiplier: 1.15 },
    { damageMultiplier: 1.8, cooldownMultiplier: 0.72, pierceBonus: 1 },
    { damageMultiplier: 2.15, cooldownMultiplier: 0.64, projectileSpeedMultiplier: 1.3, pierceBonus: 1 }
  ],
  void_repeater: [
    {},
    { damageMultiplier: 1.25, slowMsBonus: 180 },
    { damageMultiplier: 1.5, cooldownMultiplier: 0.9, slowMsBonus: 360 },
    { damageMultiplier: 1.8, cooldownMultiplier: 0.82, slowMsBonus: 540, pierceBonus: 1 },
    { damageMultiplier: 2.1, cooldownMultiplier: 0.74, slowMsBonus: 720, pierceBonus: 2 }
  ],
  thunder_bow: [
    {},
    { damageMultiplier: 1.3, chainRadiusBonus: 16 },
    { damageMultiplier: 1.65, chainJumpsBonus: 1, chainRadiusBonus: 28 },
    { damageMultiplier: 2.05, cooldownMultiplier: 0.92, chainJumpsBonus: 1, chainRadiusBonus: 42 },
    { damageMultiplier: 2.5, cooldownMultiplier: 0.84, chainJumpsBonus: 2, chainRadiusBonus: 56 }
  ],
  chrono_cannon: [
    {},
    { damageMultiplier: 1.3, blastRadiusBonus: 10 },
    { damageMultiplier: 1.65, sizeMultiplier: 1.2, blastRadiusBonus: 22 },
    { damageMultiplier: 2.05, cooldownMultiplier: 0.94, blastRadiusBonus: 36 },
    { damageMultiplier: 2.5, cooldownMultiplier: 0.88, sizeMultiplier: 1.4, blastRadiusBonus: 54 }
  ],
  singularity_lotus: [
    {},
    { damageMultiplier: 1.3, pullRadiusBonus: 18, pullStrengthBonus: 4 },
    { damageMultiplier: 1.6, pullRadiusBonus: 36, pullStrengthBonus: 8 },
    { damageMultiplier: 1.95, cooldownMultiplier: 0.92, pullRadiusBonus: 54, pullStrengthBonus: 12 },
    { damageMultiplier: 2.35, cooldownMultiplier: 0.84, pullRadiusBonus: 72, pullStrengthBonus: 18, projectileCountBonus: 1 }
  ],
  starfall_staff: [
    {},
    { damageMultiplier: 1.3, homingStrengthBonus: 0.8, homingRangeBonus: 40 },
    { damageMultiplier: 1.6, homingStrengthBonus: 1.6, homingRangeBonus: 80, projectileCountBonus: 1 },
    { damageMultiplier: 1.95, cooldownMultiplier: 0.9, homingStrengthBonus: 2.4, homingRangeBonus: 120 },
    { damageMultiplier: 2.645, cooldownMultiplier: 0.82, homingStrengthBonus: 3.2, homingRangeBonus: 160, projectileCountBonus: 1 }
  ],
  prism_beam: [
    {},
    { damageMultiplier: 1.3, beamThicknessBonus: 3, beamLifeMsBonus: 30 },
    { damageMultiplier: 1.6, beamLengthBonus: 60, beamThicknessBonus: 5, beamLifeMsBonus: 60 },
    { damageMultiplier: 1.95, cooldownMultiplier: 0.92, beamLengthBonus: 110, beamThicknessBonus: 7, beamLifeMsBonus: 90, pierceBonus: 2 },
    { damageMultiplier: 2.35, cooldownMultiplier: 0.84, beamLengthBonus: 170, beamThicknessBonus: 10, beamLifeMsBonus: 130, pierceBonus: 4 }
  ],
  rune_codex: [
    {},
    { damageMultiplier: 1.25, zoneRadiusBonus: 12, zoneDurationMsBonus: 240 },
    { damageMultiplier: 1.5, zoneRadiusBonus: 24, zoneDurationMsBonus: 480, zoneTickMsMultiplier: 0.92 },
    { damageMultiplier: 1.8, cooldownMultiplier: 0.92, zoneRadiusBonus: 38, zoneDurationMsBonus: 720, zoneTickMsMultiplier: 0.82 },
    { damageMultiplier: 2.15, cooldownMultiplier: 0.84, zoneRadiusBonus: 54, zoneDurationMsBonus: 980, zoneTickMsMultiplier: 0.7 }
  ],
  spirit_bell: [
    {},
    { damageMultiplier: 1.2, summonFireCooldownMultiplier: 0.9 },
    { damageMultiplier: 1.45, summonCountBonus: 1, summonFireCooldownMultiplier: 0.82 },
    { damageMultiplier: 1.75, summonFireCooldownMultiplier: 0.72, projectileSpeedMultiplier: 1.15 },
    { damageMultiplier: 1.64, summonCountBonus: 2, summonFireCooldownMultiplier: 0.62, projectileSpeedMultiplier: 1.3 }
  ],
  corrosive_hex: [
    {},
    { damageMultiplier: 1.2, dotDpsBonus: 3, dotMsBonus: 200 },
    { damageMultiplier: 1.45, dotDpsBonus: 6, dotMsBonus: 400, curseMsBonus: 240 },
    { damageMultiplier: 1.7, cooldownMultiplier: 0.9, dotDpsBonus: 10, dotMsBonus: 650, curseMsBonus: 480, damageTakenMultiplierBonus: 0.08 },
    { damageMultiplier: 2, cooldownMultiplier: 0.82, dotDpsBonus: 15, dotMsBonus: 900, curseMsBonus: 760, damageTakenMultiplierBonus: 0.16 }
  ]
};

for (const [weaponId, levelCurve] of Object.entries(WEAPON_LEVEL_CURVES)) {
  WEAPONS[weaponId].levelCurve = levelCurve;
}

export const WEAPON_ORDER = [
  'basic_knife',
  'combat_knife',
  'pierce_lance',
  'orbit_blade',
  'scatter_fang',
  'pulse_rifle',
  'void_repeater',
  'thunder_bow',
  'chrono_cannon',
  'singularity_lotus',
  'starfall_staff',
  'prism_beam',
  'rune_codex',
  'spirit_bell',
  'corrosive_hex'
];

export const WEAPON_MASTERIES = [
  {
    id: 'overdrive',
    name: '极限过载',
    summary: '把进化路线推到极限：单次伤害和冲击范围更高，但释放间隔更长。',
    cost: 2
  },
  {
    id: 'stabilize',
    name: '稳态回路',
    summary: '压低峰值换取稳定循环：单次伤害较低，但释放更快并追加穿透。',
    cost: 2
  }
];

export function getWeaponStats(weaponId, level = 1, modifiers = {}) {
  const weapon = getWeapon(weaponId);
  const safeLevel = clamp(Math.floor(level), 1, 5);
  const evolution = getEvolution(weapon, modifiers.evolutionRouteId);
  const tradeoff = getEvolutionTradeoff(evolution?.path);
  const mastery = evolution ? getMasteryTradeoff(modifiers.masteryId) : getMasteryTradeoff(null);
  const masteryDefinition = WEAPON_MASTERIES.find((entry) => entry.id === modifiers.masteryId) ?? null;
  const growth = weapon.levelCurve[safeLevel - 1];
  const cooldownMultiplier = (modifiers.cooldownMultiplier ?? 1)
    * (growth.cooldownMultiplier ?? 1)
    * tradeoff.cooldownMultiplier
    * mastery.cooldownMultiplier;
  const damage = Math.max(1, Math.round(
    weapon.baseDamage
    * (growth.damageMultiplier ?? 1)
    * tradeoff.damageMultiplier
    * mastery.damageMultiplier
    * (modifiers.damageMultiplier ?? 1)
  ));
  const projectileCount = (weapon.baseProjectileCount ?? 1)
    + (growth.projectileCountBonus ?? 0)
    + tradeoff.projectileCountBonus
    + mastery.projectileCountBonus;
  const projectileSize = Math.max(2, Math.round(weapon.baseSize * (growth.sizeMultiplier ?? 1)))
    + tradeoff.sizeBonus
    + mastery.sizeBonus;
  const cooldownMs = Math.max(80, Math.round(weapon.baseCooldownMs * cooldownMultiplier));
  const projectileSpeed = Math.round(
    weapon.baseProjectileSpeed
    * (growth.projectileSpeedMultiplier ?? 1)
    * (modifiers.projectileSpeedMultiplier ?? 1)
  );

  return {
    id: weapon.id,
    name: weapon.name,
    rarity: weapon.rarity,
    branchName: weapon.branchName,
    branchColor: weapon.branchColor,
    unlockHint: weapon.unlockHint,
    weaponClass: weapon.weaponClass ?? 'projectile',
    damageType: weapon.damageType ?? 'physical',
    level: safeLevel,
    damage,
    cooldownMs,
    projectileSpeed,
    projectileSize,
    projectileCount,
    estimatedDps: Math.round(damage * projectileCount * 1000 / cooldownMs),
    color: evolution?.color ?? weapon.color,
    pierce: (weapon.pierce ?? 1) + (growth.pierceBonus ?? 0) + tradeoff.pierceBonus + mastery.pierceBonus,
    returns: Boolean(weapon.returns || tradeoff.returns),
    blastRadius: (weapon.blastRadius ?? 0) + (growth.blastRadiusBonus ?? 0) + tradeoff.blastRadiusBonus + mastery.blastRadiusBonus,
    slowMs: (weapon.slowMs ?? 0) + (growth.slowMsBonus ?? 0),
    slowMultiplier: weapon.slowMultiplier ?? 1,
    chainJumps: (weapon.chainJumps ?? 0) + (growth.chainJumpsBonus ?? 0),
    chainRadius: (weapon.chainRadius ?? 0) + (growth.chainRadiusBonus ?? 0),
    pullRadius: (weapon.pullRadius ?? 0) + (growth.pullRadiusBonus ?? 0),
    pullStrength: (weapon.pullStrength ?? 0) + (growth.pullStrengthBonus ?? 0),
    homingStrength: (weapon.homingStrength ?? 0) + (growth.homingStrengthBonus ?? 0),
    homingRange: (weapon.homingRange ?? 0) + (growth.homingRangeBonus ?? 0),
    beamLength: (weapon.beamLength ?? 0) + (growth.beamLengthBonus ?? 0),
    beamThickness: (weapon.beamThickness ?? 0) + (growth.beamThicknessBonus ?? 0),
    beamLifeMs: (weapon.beamLifeMs ?? 0) + (growth.beamLifeMsBonus ?? 0),
    zoneRadius: (weapon.zoneRadius ?? 0) + (growth.zoneRadiusBonus ?? 0),
    zoneDurationMs: (weapon.zoneDurationMs ?? 0) + (growth.zoneDurationMsBonus ?? 0),
    zoneTickMs: Math.round((weapon.zoneTickMs ?? 0) * (growth.zoneTickMsMultiplier ?? 1)),
    summonCount: (weapon.summonCount ?? 0) + (growth.summonCountBonus ?? 0),
    summonOrbitRadius: weapon.summonOrbitRadius ?? 0,
    summonFireCooldownMs: Math.round((weapon.summonFireCooldownMs ?? 0) * (growth.summonFireCooldownMultiplier ?? 1)),
    dotMs: (weapon.dotMs ?? 0) + (growth.dotMsBonus ?? 0),
    dotDps: (weapon.dotDps ?? 0) + (growth.dotDpsBonus ?? 0),
    curseMs: (weapon.curseMs ?? 0) + (growth.curseMsBonus ?? 0),
    damageTakenMultiplier: (weapon.damageTakenMultiplier ?? 1) + (growth.damageTakenMultiplierBonus ?? 0),
    pattern: weapon.pattern ?? 'standard',
    evolutionPath: evolution?.path ?? null,
    masteryId: masteryDefinition && evolution ? masteryDefinition.id : null,
    masteryName: masteryDefinition && evolution ? masteryDefinition.name : null,
    effectProfile: getWeaponEffectProfile(weapon.id)
  };
}

export function applyWeaponGemPickup(loadout, weaponId) {
  const weapon = getWeapon(weaponId);
  const currentId = loadout.activeWeaponId;
  const unlockedWeapons = Array.isArray(loadout.unlockedWeapons) ? loadout.unlockedWeapons : null;
  const wasUnlocked = weaponId === currentId || unlockedWeapons?.includes(weaponId);

  if (weaponId === currentId) {
    return {
      mode: 'convert',
      weaponId,
      level: clamp(Math.floor(loadout.weaponLevels[weaponId] ?? 1), 1, 5),
      reward: { ultimate: 1 },
      weapon
    };
  }

  const activeLevel = clamp(Math.floor(loadout.weaponLevels[currentId] ?? 1), 1, 5);
  const storedLevel = clamp(Math.floor(loadout.weaponLevels[weaponId] ?? 1), 1, 5);
  const switchedLevel = wasUnlocked ? storedLevel : Math.max(1, activeLevel - 1);
  if (unlockedWeapons && !wasUnlocked) {
    unlockedWeapons.push(weaponId);
  }
  loadout.activeWeaponId = weaponId;
  loadout.weaponLevels[weaponId] = switchedLevel;

  return {
    mode: wasUnlocked ? 'switch' : 'unlock',
    weaponId,
    previousWeaponId: currentId,
    level: switchedLevel,
    weapon
  };
}

export function createProjectiles(options) {
  const stats = getWeaponStats(options.weaponId, options.level, options.modifiers);
  const direction = normalize(options.direction ?? { x: 1, y: 0 });
  const projectileCount = options.release?.projectileCount ?? stats.projectileCount;
  const spread = getSpreadAngles({ ...stats, projectileCount });
  const origins = options.dualWield ? [-6, 6] : [0];
  const damageScale = options.damageScale ?? stats.effectProfile.baseDamageScale ?? 1;
  const attackOptions = { ...options, damageScale };

  if (stats.id === 'combat_knife') {
    return createCombatKnifeProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'pierce_lance') {
    return createPierceLanceProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'orbit_blade') {
    return createOrbitBladeProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'scatter_fang') {
    return createScatterProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'pulse_rifle') {
    return createPulseProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'void_repeater') {
    return createVoidRepeaterProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'thunder_bow') {
    return createThunderBowProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'chrono_cannon') {
    return createChronoCannonProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'singularity_lotus') {
    return createSingularityLotusProjectiles(stats, attackOptions, direction, origins);
  }
  if (stats.id === 'starfall_staff') {
    return createStarfallProjectiles(stats, attackOptions, origins);
  }
  if (stats.id === 'corrosive_hex') {
    return createCorrosiveHexProjectiles(stats, attackOptions, direction, origins);
  }

  if (stats.weaponClass === 'beam') {
    return createBeamProjectiles(stats, attackOptions, direction, origins);
  }

  if (stats.weaponClass === 'zone') {
    return createZoneProjectiles(stats, attackOptions, direction, origins);
  }

  if (stats.weaponClass === 'summon') {
    return createSummonProjectiles(stats, attackOptions, origins);
  }

  return origins.flatMap((originOffset) => {
    return spread.map((angle) => {
      const shotDirection = rotate(direction, angle);
      return {
        owner: attackOptions.owner ?? 'player',
        weaponId: stats.id,
        weaponClass: stats.weaponClass,
        damageType: stats.damageType,
        x: attackOptions.origin.x,
        y: attackOptions.origin.y + originOffset,
        width: stats.projectileSize,
        height: stats.projectileSize,
        radius: stats.projectileSize,
        vx: shotDirection.x * stats.projectileSpeed,
        vy: shotDirection.y * stats.projectileSpeed,
        direction: shotDirection,
        damage: scaleDamage(stats.damage * damageScale),
        color: stats.color,
        lifeMs: 3000,
        pierceLeft: stats.pierce,
        returns: stats.returns,
        blastRadius: stats.blastRadius,
        slowMs: stats.slowMs,
        slowMultiplier: stats.slowMultiplier,
        chainJumps: stats.chainJumps,
        chainRadius: stats.chainRadius,
        pullRadius: stats.pullRadius,
        pullStrength: stats.pullStrength,
        homingStrength: stats.homingStrength,
        homingRange: stats.homingRange,
        dotMs: stats.dotMs,
        dotDps: stats.dotDps,
        curseMs: stats.curseMs,
        damageTakenMultiplier: stats.damageTakenMultiplier,
        pattern: stats.pattern,
        evolutionPath: stats.evolutionPath,
        hitIntervalMs: Infinity,
        hitTimes: new Map(),
        ageMs: 0,
        ...createAttackMetadata(stats, attackOptions, 3000)
      };
    });
  });
}

function createBeamProjectiles(stats, options, direction, origins) {
  const length = stats.beamLength;
  const thickness = Math.max(8, stats.beamThickness);
  const lineWidth = thickness + 4;
  const lifeMs = stats.beamLifeMs || 180;
  const pierce = Math.max(stats.pierce, 4);
  return origins.map((originOffset) => {
    const normal = { x: -direction.y, y: direction.x };
    const startX = options.origin.x + normal.x * originOffset;
    const startY = options.origin.y + normal.y * originOffset;
    const endX = startX + direction.x * length;
    const endY = startY + direction.y * length;
    const halfWidth = lineWidth / 2;
    const x = Math.min(startX, endX) - halfWidth;
    const y = Math.min(startY, endY) - halfWidth;
    const width = Math.abs(endX - startX) + lineWidth;
    const height = Math.abs(endY - startY) + lineWidth;
    return {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x,
      y,
      width,
      height,
      radius: thickness / 2,
      vx: 0,
      vy: 0,
      damage: scaleDamage(stats.damage * (options.damageScale ?? 1)),
      color: stats.color,
      lifeMs,
      pierceLeft: pierce,
      beam: true,
      beamThickness: thickness,
      shape: 'line',
      startX,
      startY,
      endX,
      endY,
      lineWidth,
      deferRemovalOnDeplete: true,
      direction,
      blastRadius: stats.blastRadius,
      hitIntervalMs: Math.max(24, Math.floor(lifeMs / pierce)),
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      terminalEvent: {
        kind: 'prism_afterimage',
        weaponId: stats.id,
        attackId: options.attackId,
        x: (startX + endX) / 2,
        y: (startY + endY) / 2,
        damage: 0,
        durationMs: 120,
        lineLength: length,
        lineWidth: thickness,
        direction,
        layer: 'ground'
      },
      ageMs: 0,
      ...createAttackMetadata(stats, options, lifeMs)
    };
  });
}

function createZoneProjectiles(stats, options, direction, origins) {
  const radius = stats.zoneRadius + (stats.level - 1) * 4;
  const offset = 78;
  const lifeMs = stats.zoneDurationMs || 1600;
  const zoneTickMs = stats.zoneTickMs || 420;
  const targetPoint = options.targetPoint ?? {
    x: options.origin.x + direction.x * offset,
    y: options.origin.y + direction.y * offset
  };
  return origins.map((originOffset) => ({
    owner: options.owner ?? 'player',
    weaponId: stats.id,
    weaponClass: stats.weaponClass,
    damageType: stats.damageType,
    x: targetPoint.x - radius,
    y: targetPoint.y + originOffset - radius,
    width: radius * 2,
    height: radius * 2,
    radius,
    vx: 0,
    vy: 0,
    damage: scaleDamage(stats.damage * (options.damageScale ?? 1)),
    color: stats.color,
    lifeMs,
    pierceLeft: 999,
    zone: true,
    zoneRadius: radius,
    zoneTickMs,
    zonePulseLimit: Math.ceil(lifeMs / zoneTickMs),
    zonePulseCount: 0,
    zoneNodeIndex: 0,
    lastZonePulseAt: -Infinity,
    persistentType: 'rune_zone',
    blastRadius: stats.blastRadius,
    evolutionPath: stats.evolutionPath,
    terminalEvent: {
      kind: 'codex_collapse',
      weaponId: stats.id,
      attackId: options.attackId,
      x: targetPoint.x,
      y: targetPoint.y + originOffset,
      damage: scaleDamage(stats.damage * 0.8),
      radius,
      layer: 'combat'
    },
    ageMs: 0,
    ...createAttackMetadata(stats, options, lifeMs)
  }));
}

function createSummonProjectiles(stats, options, origins) {
  const count = Math.max(1, stats.summonCount + Math.floor((stats.level - 1) / 3));
  return origins.flatMap((originOffset) => {
    return Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2 + originOffset * 0.05;
      const radius = stats.summonOrbitRadius || 42;
      const x = options.origin.x + Math.cos(angle) * radius;
      const y = options.origin.y + Math.sin(angle) * radius;
      return {
        owner: options.owner ?? 'player',
        weaponId: stats.id,
        weaponClass: stats.weaponClass,
        damageType: stats.damageType,
        x,
        y,
        width: stats.projectileSize + 4,
        height: stats.projectileSize + 4,
        radius: stats.projectileSize + 2,
        vx: 0,
        vy: 0,
        damage: scaleDamage(stats.damage * 0.72 * (options.damageScale ?? 1)),
        color: stats.color,
        lifeMs: 5200,
        pierceLeft: 999,
        summon: true,
        collides: false,
        summonAngle: angle,
        summonOrbitRadius: radius,
        summonFireCooldownMs: Math.max(180, stats.summonFireCooldownMs - (stats.level - 1) * 24),
        summonCooldownMs: 0,
        summonedBoltSpeed: stats.projectileSpeed,
        evolutionPath: stats.evolutionPath,
        terminalEvent: {
          kind: 'spirit_return',
          weaponId: stats.id,
          attackId: options.attackId,
          x,
          y,
          damage: 0,
          durationMs: 360,
          layer: 'ground'
        },
        ageMs: 0,
        ...createAttackMetadata(stats, options, 5200)
      };
    });
  });
}

function createCombatKnifeProjectiles(stats, options, direction, origins) {
  const radius = 58 + stats.projectileSize * 2;
  const swingOffset = (options.attackOrdinal ?? 0) % 2 === 0 ? 0.16 : -0.16;
  const projectileCount = Math.max(1, stats.projectileCount ?? 1);
  const route = stats.evolutionPath;
  const arcWidth = (route === 'tempo' ? 150 : route === 'crit' ? 118 : 132) * Math.PI / 180;
  const parryDamageBonus = route === 'crit' ? 0.4 : route === 'tempo' ? 0.15 : 0.25;
  const parryDamageCap = route === 'crit' ? 1.2 : route === 'tempo' ? 0.45 : 0.75;
  const fanStep = projectileCount > 1 ? 0.32 : 0;
  return origins.flatMap((originOffset) => Array.from({ length: projectileCount }, (_, index) => {
    const fanOffset = (index - (projectileCount - 1) / 2) * fanStep;
    const angleOffset = swingOffset + fanOffset;
    const angle = Math.atan2(direction.y, direction.x) + angleOffset;
    const centerX = options.origin.x;
    const centerY = options.origin.y + originOffset;
    return {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: centerX - radius,
      y: centerY - radius,
      width: radius * 2,
      height: radius * 2,
      radius,
      vx: 0,
      vy: 0,
      direction,
      damage: scaleDamage(stats.damage * options.damageScale),
      color: stats.color,
      lifeMs: 90,
      pierceLeft: Math.max(1, stats.pierce),
      shape: 'arc',
      centerX,
      centerY,
      arcRadius: radius,
      arcWidth,
      angle,
      angleOffset,
      parriesProjectiles: true,
      parryDamageBonus,
      parryDamageCap,
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 90)
    };
  }));
}

function createPierceLanceProjectiles(stats, options, direction, origins) {
  const length = 150;
  const endpointRadius = stats.effectProfile.finisher.radius;
  return origins.flatMap((originOffset) => {
    const startX = options.origin.x;
    const startY = options.origin.y + originOffset;
    const endX = startX + direction.x * length;
    const endY = startY + direction.y * length;
    const line = {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: Math.min(startX, endX),
      y: Math.min(startY, endY),
      width: Math.max(stats.projectileSize, Math.abs(endX - startX)),
      height: Math.max(stats.projectileSize, Math.abs(endY - startY)),
      radius: stats.projectileSize,
      vx: 0,
      vy: 0,
      direction,
      damage: scaleDamage(stats.damage * options.damageScale),
      color: stats.color,
      lifeMs: 90,
      pierceLeft: Math.max(3, stats.pierce),
      shape: 'line',
      startX,
      startY,
      endX,
      endY,
      lineWidth: Math.max(8, stats.projectileSize * 1.6),
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 90)
    };
    const endpoint = {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: endX - endpointRadius,
      y: endY - endpointRadius,
      width: endpointRadius * 2,
      height: endpointRadius * 2,
      radius: endpointRadius,
      vx: 0,
      vy: 0,
      direction,
      damage: scaleDamage(stats.damage * stats.effectProfile.finisher.damageScale),
      color: stats.color,
      lifeMs: 90,
      pierceLeft: 999,
      shape: 'radius',
      zone: true,
      zoneRadius: endpointRadius,
      zoneTickMs: Infinity,
      zonePulseLimit: 1,
      zonePulseCount: 0,
      lastZonePulseAt: -Infinity,
      hitIntervalMs: Infinity,
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 90)
    };
    endpoint.impactVisual = 'sun_endpoint';
    endpoint.finisherType = null;
    return [line, endpoint];
  });
}

function createOrbitBladeProjectiles(stats, options, direction, origins) {
  const spread = getSpreadAngles(stats);
  return origins.flatMap((originOffset) => spread.map((angle) => {
    const shotDirection = rotate(direction, angle);
    return {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: options.origin.x,
      y: options.origin.y + originOffset,
      width: stats.projectileSize * 2,
      height: stats.projectileSize * 2,
      radius: stats.projectileSize,
      vx: shotDirection.x * stats.projectileSpeed,
      vy: shotDirection.y * stats.projectileSpeed,
      direction: shotDirection,
      damage: scaleDamage(stats.damage * options.damageScale),
      color: stats.color,
      lifeMs: 3000,
      pierceLeft: Math.max(2, stats.pierce * 2),
      returns: true,
      returnPhase: 'outbound',
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 3000)
    };
  }));
}

function createScatterProjectiles(stats, options, direction, origins) {
  const spread = getSpreadAngles(stats);
  const damage = scaleDamage(stats.damage * options.damageScale / spread.length);
  return origins.flatMap((originOffset) => spread.map((angle) => {
    const shotDirection = rotate(direction, angle);
    return {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: options.origin.x,
      y: options.origin.y + originOffset,
      width: stats.projectileSize,
      height: stats.projectileSize,
      radius: stats.projectileSize,
      vx: shotDirection.x * stats.projectileSpeed,
      vy: shotDirection.y * stats.projectileSpeed,
      direction: shotDirection,
      damage,
      color: stats.color,
      lifeMs: 1800,
      pierceLeft: Math.max(1, stats.pierce),
      expectedHitCount: spread.length,
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 1800)
    };
  }));
}

function createPulseProjectiles(stats, options, direction, origins) {
  return origins.map((originOffset) => ({
    owner: options.owner ?? 'player',
    weaponId: stats.id,
    weaponClass: stats.weaponClass,
    damageType: stats.damageType,
    x: options.origin.x,
    y: options.origin.y + originOffset,
    width: stats.projectileSize,
    height: stats.projectileSize,
    radius: stats.projectileSize,
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    direction,
    damage: scaleDamage(stats.damage * options.damageScale),
    color: stats.color,
    lifeMs: 1800,
    pierceLeft: Math.max(1, stats.pierce),
    visualScale: (options.sequenceIndex ?? 0) === 2 ? 1.35 : 1,
    hitIntervalMs: Infinity,
    hitTimes: new Map(),
    evolutionPath: stats.evolutionPath,
    ageMs: 0,
    ...createAttackMetadata(stats, options, 1800)
  }));
}

function createVoidRepeaterProjectiles(stats, options, direction, origins) {
  return origins.map((originOffset) => ({
    owner: options.owner ?? 'player',
    weaponId: stats.id,
    weaponClass: stats.weaponClass,
    damageType: stats.damageType,
    x: options.origin.x,
    y: options.origin.y + originOffset,
    width: stats.projectileSize,
    height: stats.projectileSize,
    radius: stats.projectileSize,
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    direction,
    damage: scaleDamage(stats.damage * options.damageScale),
    color: stats.color,
    lifeMs: 2200,
    pierceLeft: Math.max(1, stats.pierce),
    slowMs: 0,
    riftSlowMs: stats.slowMs,
    riftSlowMultiplier: stats.slowMultiplier,
    riftPullRadius: Math.max(72, stats.pullRadius),
    riftPullStrength: Math.max(16, stats.pullStrength),
    hitIntervalMs: Infinity,
    hitTimes: new Map(),
    evolutionPath: stats.evolutionPath,
    ageMs: 0,
    ...createAttackMetadata(stats, options, 2200)
  }));
}

function createThunderBowProjectiles(stats, options, direction, origins) {
  const requestedCount = options.release?.projectileCount ?? stats.projectileCount;
  const angles = requestedCount >= 5
    ? [-0.14, -0.07, 0, 0.07, 0.14]
    : requestedCount >= 3
      ? [-0.08, 0, 0.08]
      : [0];
  const chargeRatio = options.release?.chargeRatio ?? 0;
  const fullCharge = chargeRatio >= 0.999;

  return origins.flatMap((originOffset) => angles.map((angle, releaseIndex) => {
    const shotDirection = rotate(direction, angle);
    return {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: options.origin.x,
      y: options.origin.y + originOffset,
      width: stats.projectileSize,
      height: stats.projectileSize * 2.4,
      radius: stats.projectileSize,
      vx: shotDirection.x * stats.projectileSpeed,
      vy: shotDirection.y * stats.projectileSpeed,
      direction: shotDirection,
      damage: scaleDamage(stats.damage * options.damageScale),
      color: stats.color,
      lifeMs: 2400,
      pierceLeft: Math.max(2, stats.pierce),
      chainJumps: stats.chainJumps,
      chainRadius: stats.chainRadius,
      homingStrength: Math.max(2.2, stats.homingStrength),
      homingRange: Math.max(280, stats.homingRange),
      fullCharge,
      releaseIndex,
      releaseCount: angles.length,
      isFinalReleaseProjectile: releaseIndex === angles.length - 1,
      visualScale: 1 + chargeRatio * 0.2,
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 2400)
    };
  }));
}

function createChronoCannonProjectiles(stats, options, direction, origins) {
  const chargeRatio = options.release?.chargeRatio ?? 0;
  const sizeScale = 1 + chargeRatio * 0.8;
  const size = stats.projectileSize * sizeScale;

  return origins.map((originOffset) => ({
    owner: options.owner ?? 'player',
    weaponId: stats.id,
    weaponClass: stats.weaponClass,
    damageType: stats.damageType,
    x: options.origin.x,
    y: options.origin.y + originOffset,
    width: size,
    height: size,
    radius: size / 2,
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    direction,
    damage: scaleDamage(stats.damage * options.damageScale),
    color: stats.color,
    lifeMs: 2600,
    pierceLeft: Math.max(1, stats.pierce),
    blastRadius: stats.blastRadius,
    hitIntervalMs: Infinity,
    hitTimes: new Map(),
    evolutionPath: stats.evolutionPath,
    ageMs: 0,
    ...createAttackMetadata(stats, options, 2600)
  }));
}

function createSingularityLotusProjectiles(stats, options, direction, origins) {
  const petalCount = 4 + Math.max(0, stats.projectileCount - 1);
  const targetPoint = options.targetPoint ?? {
    x: options.origin.x + direction.x * 240,
    y: options.origin.y + direction.y * 240
  };
  const convergenceMs = 280;
  const fieldRadius = Math.max(48, stats.pullRadius);
  const petalDamage = scaleDamage(stats.damage * options.damageScale / petalCount);
  const fieldDamage = scaleDamage(stats.damage * stats.effectProfile.fieldDamageScale / 2);
  const results = origins.flatMap((originOffset) => Array.from({ length: petalCount }, (_, index) => {
    const spread = (index - (petalCount - 1) / 2) * 10;
    const startX = options.origin.x;
    const startY = options.origin.y + originOffset + spread;
    return {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: startX,
      y: startY,
      width: stats.projectileSize,
      height: stats.projectileSize * 1.5,
      radius: stats.projectileSize,
      vx: (targetPoint.x - startX) * 1000 / convergenceMs,
      vy: (targetPoint.y - startY) * 1000 / convergenceMs,
      direction,
      damage: petalDamage,
      color: stats.color,
      lifeMs: 320,
      pierceLeft: 1,
      spiralAmplitude: 28,
      spiralPhase: index / petalCount * Math.PI * 2,
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 320)
    };
  }));

  results.push({
    owner: options.owner ?? 'player',
    weaponId: stats.id,
    weaponClass: stats.weaponClass,
    damageType: stats.damageType,
    x: targetPoint.x - fieldRadius,
    y: targetPoint.y - fieldRadius,
    width: fieldRadius * 2,
    height: fieldRadius * 2,
    radius: fieldRadius,
    vx: 0,
    vy: 0,
    damage: fieldDamage,
    color: stats.color,
    lifeMs: 1180,
    pierceLeft: 999,
    zone: true,
    zoneRadius: fieldRadius,
    zoneTickMs: 450,
    zonePulseLimit: 2,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    activationDelayMs: convergenceMs,
    pullRadius: fieldRadius,
    pullStrength: stats.pullStrength,
    persistentType: 'singularity',
    visualType: 'singularity_field',
    hiddenProjectile: true,
    terminalEvent: {
      kind: 'lotus_collapse',
      weaponId: stats.id,
      attackId: options.attackId,
      x: targetPoint.x,
      y: targetPoint.y,
      damage: scaleDamage(stats.damage * 0.15),
      radius: fieldRadius,
      layer: 'combat'
    },
    ageMs: 0,
    ...createAttackMetadata(stats, options, 1180),
    visualType: 'singularity_field'
  });

  return results;
}

function createStarfallProjectiles(stats, options, origins) {
  const count = 3 + Math.max(0, stats.projectileCount - 1);
  const targetPoint = options.targetPoint ?? { x: options.origin.x + 220, y: options.origin.y };
  const damage = scaleDamage(stats.damage * (options.damageScale ?? 0.28) * 3 / count);

  return origins.flatMap((originOffset) => Array.from({ length: count }, (_, index) => {
    const startX = targetPoint.x + (index - (count - 1) / 2) * 38;
    const startY = -48 - index * 24;
    const destination = {
      x: targetPoint.x + (index - (count - 1) / 2) * 18,
      y: targetPoint.y + originOffset
    };
    const shotDirection = normalize({ x: destination.x - startX, y: destination.y - startY });
    return {
      owner: options.owner ?? 'player',
      weaponId: stats.id,
      weaponClass: stats.weaponClass,
      damageType: stats.damageType,
      x: startX,
      y: startY,
      width: stats.projectileSize * 1.4,
      height: stats.projectileSize * 1.8,
      radius: stats.projectileSize,
      vx: shotDirection.x * stats.projectileSpeed,
      vy: Math.abs(shotDirection.y * stats.projectileSpeed),
      direction: shotDirection,
      damage,
      color: stats.color,
      lifeMs: 1800,
      pierceLeft: Math.max(1, stats.pierce),
      homingStrength: stats.homingStrength,
      homingRange: stats.homingRange,
      allowOffscreenSpawn: true,
      isFinalMeteor: index === count - 1,
      releaseIndex: index,
      releaseCount: count,
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      evolutionPath: stats.evolutionPath,
      ageMs: 0,
      ...createAttackMetadata(stats, options, 1800)
    };
  }));
}

function createCorrosiveHexProjectiles(stats, options, direction, origins) {
  return origins.map((originOffset) => ({
    owner: options.owner ?? 'player',
    weaponId: stats.id,
    weaponClass: stats.weaponClass,
    damageType: stats.damageType,
    x: options.origin.x,
    y: options.origin.y + originOffset,
    width: stats.projectileSize * 1.2,
    height: stats.projectileSize * 1.5,
    radius: stats.projectileSize,
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    direction,
    damage: scaleDamage(stats.damage * options.damageScale),
    color: stats.color,
    lifeMs: 1800,
    pierceLeft: Math.max(1, stats.pierce),
    arcHeight: 86,
    groundShadow: true,
    dotMs: stats.dotMs,
    dotDps: stats.dotDps,
    curseMs: stats.curseMs,
    damageTakenMultiplier: stats.damageTakenMultiplier,
    hitIntervalMs: Infinity,
    hitTimes: new Map(),
    evolutionPath: stats.evolutionPath,
    terminalEvent: {
      kind: 'curse_shatter',
      weaponId: stats.id,
      attackId: options.attackId,
      x: options.origin.x,
      y: options.origin.y + originOffset,
      damage: 0,
      durationMs: 260,
      layer: 'ground'
    },
    ageMs: 0,
    ...createAttackMetadata(stats, options, 1800)
  }));
}

export function createFinisherProjectile(event) {
  const direction = normalize(event.direction ?? { x: 1, y: 0 });
  if (event.kind === 'void_rift') {
    const radius = event.radius ?? 72;
    const lifeMs = event.durationMs ?? 520;
    return {
      owner: 'player',
      weaponId: event.weaponId,
      attackId: event.attackId,
      x: event.x - radius,
      y: event.y - radius,
      width: radius * 2,
      height: radius * 2,
      radius,
      vx: 0,
      vy: 0,
      damage: event.damage,
      color: event.color ?? '#b56cff',
      lifeMs,
      maxLifeMs: lifeMs,
      pierceLeft: 999,
      shape: 'radius',
      zone: true,
      zoneRadius: radius,
      zoneTickMs: event.zoneTickMs ?? 260,
      zonePulseLimit: event.zonePulseLimit ?? 2,
      zonePulseCount: 0,
      lastZonePulseAt: -Infinity,
      slowMs: event.slowMs,
      slowMultiplier: event.slowMultiplier,
      pullRadius: event.pullRadius,
      pullStrength: event.pullStrength,
      persistentType: 'void_rift',
      visualType: event.kind,
      hiddenProjectile: true,
      triggered: true,
      ageMs: 0
    };
  }

  const lifeMs = 70;
  if ((event.lineLength ?? 0) > 0) {
    const halfLength = event.lineLength / 2;
    const startX = event.x - direction.x * halfLength;
    const startY = event.y - direction.y * halfLength;
    const endX = event.x + direction.x * halfLength;
    const endY = event.y + direction.y * halfLength;
    return {
      owner: 'player',
      weaponId: event.weaponId,
      attackId: event.attackId,
      x: Math.min(startX, endX),
      y: Math.min(startY, endY),
      width: Math.max(8, Math.abs(endX - startX)),
      height: Math.max(8, Math.abs(endY - startY)),
      vx: 0,
      vy: 0,
      damage: event.damage,
      color: event.color ?? '#f7fbff',
      lifeMs,
      maxLifeMs: lifeMs,
      pierceLeft: 99,
      shape: 'line',
      startX,
      startY,
      endX,
      endY,
      lineWidth: event.lineWidth ?? 12,
      direction,
      visualType: event.kind,
      hiddenProjectile: true,
      triggered: true,
      hitIntervalMs: Infinity,
      hitTimes: new Map(),
      ageMs: 0
    };
  }

  const radius = event.radius ?? 24;
  return {
    owner: 'player',
    weaponId: event.weaponId,
    attackId: event.attackId,
    x: event.x - radius,
    y: event.y - radius,
    width: radius * 2,
    height: radius * 2,
    radius,
    vx: 0,
    vy: 0,
    damage: event.damage,
    color: event.color ?? '#f7fbff',
    lifeMs,
    maxLifeMs: lifeMs,
    pierceLeft: 999,
    shape: 'radius',
    zone: true,
    zoneRadius: radius,
    zoneTickMs: Infinity,
    zonePulseLimit: 1,
    zonePulseCount: 0,
    lastZonePulseAt: -Infinity,
    visualType: event.kind,
    hiddenProjectile: true,
    triggered: true,
    targetOnly: event.targetOnly ?? null,
    ageMs: 0
  };
}

function createAttackMetadata(stats, options, maxLifeMs) {
  const profile = stats.effectProfile;
  return {
    attackId: options.attackId ?? `${stats.id}:preview`,
    attackOrdinal: options.attackOrdinal ?? 0,
    sequenceIndex: options.sequenceIndex ?? 0,
    baseAttackDamage: stats.damage,
    chargeRatio: options.release?.chargeRatio ?? 0,
    finisherDamageScale: options.release?.finisherDamageScale ?? 0,
    targetPoint: options.targetPoint ? { ...options.targetPoint } : null,
    visualType: profile.projectileVisual,
    trailType: profile.trailVisual.type,
    trailMaxSegments: profile.trailVisual.maxSegments,
    trail: [],
    impactVisual: profile.impactVisual,
    finisherType: profile.finisher.type,
    maxLifeMs
  };
}

function scaleDamage(value) {
  return Math.max(0.25, Number(value.toFixed(2)));
}

export function tryEvolveWeapon(weaponId, level, catalysts = [], routeId = null) {
  const weapon = getWeapon(weaponId);
  if (level < 5 || !weapon.catalyst || !catalysts.includes(weapon.catalyst)) {
    return null;
  }

  const evolutions = weapon.evolutions ?? [];
  if (routeId) {
    return evolutions.find((evolution) => evolution.id === routeId) ?? null;
  }

  return evolutions[0] ?? null;
}

export function getNextWeaponId(currentWeaponId) {
  const index = WEAPON_ORDER.indexOf(currentWeaponId);
  return WEAPON_ORDER[(index + 1) % WEAPON_ORDER.length];
}

function getWeapon(weaponId) {
  const weapon = WEAPONS[weaponId];
  if (!weapon) {
    throw new Error(`Unknown weapon: ${weaponId}`);
  }

  return weapon;
}

function getSpreadAngles(stats) {
  if (stats.pattern === 'wide_spread') {
    const count = Math.max(5, stats.projectileCount);
    const step = 0.16;
    return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * step);
  }

  const count = stats.projectileCount;
  if (count <= 1) return [0];
  if (count === 2) return [-0.1, 0.1];
  if (count === 3) return [-0.16, 0, 0.16];
  const step = 0.11;
  return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * step);
}

function getEvolution(weapon, routeId) {
  if (!routeId) {
    return null;
  }

  return weapon.evolutions?.find((evolution) => evolution.id === routeId) ?? null;
}

function getEvolutionTradeoff(path) {
  return {
    tempo: {
      damageMultiplier: 0.82,
      cooldownMultiplier: 0.68,
      projectileCountBonus: 1,
      sizeBonus: 0,
      pierceBonus: 0,
      blastRadiusBonus: 0,
      returns: false
    },
    burst: {
      damageMultiplier: 1.35,
      cooldownMultiplier: 1.25,
      projectileCountBonus: 0,
      sizeBonus: 2,
      pierceBonus: 0,
      blastRadiusBonus: 12,
      returns: false
    },
    crit: {
      damageMultiplier: 1.18,
      cooldownMultiplier: 1.08,
      projectileCountBonus: 0,
      sizeBonus: 1,
      pierceBonus: 0,
      blastRadiusBonus: 0,
      returns: false
    },
    control: {
      damageMultiplier: 0.92,
      cooldownMultiplier: 1.12,
      projectileCountBonus: 0,
      sizeBonus: 1,
      pierceBonus: 1,
      blastRadiusBonus: 6,
      returns: true
    },
    pierce: {
      damageMultiplier: 1.08,
      cooldownMultiplier: 1.14,
      projectileCountBonus: 0,
      sizeBonus: 0,
      pierceBonus: 3,
      blastRadiusBonus: 0,
      returns: false
    }
  }[path] ?? {
    damageMultiplier: 1,
    cooldownMultiplier: 1,
    projectileCountBonus: 0,
    sizeBonus: 0,
    pierceBonus: 0,
    blastRadiusBonus: 0,
    returns: false
  };
}

function getMasteryTradeoff(masteryId) {
  return {
    overdrive: {
      damageMultiplier: 1.28,
      cooldownMultiplier: 1.18,
      projectileCountBonus: 0,
      sizeBonus: 1,
      pierceBonus: 0,
      blastRadiusBonus: 8
    },
    stabilize: {
      damageMultiplier: 1.06,
      cooldownMultiplier: 0.82,
      projectileCountBonus: 0,
      sizeBonus: 0,
      pierceBonus: 1,
      blastRadiusBonus: 0
    }
  }[masteryId] ?? {
    damageMultiplier: 1,
    cooldownMultiplier: 1,
    projectileCountBonus: 0,
    sizeBonus: 0,
    pierceBonus: 0,
    blastRadiusBonus: 0
  };
}
