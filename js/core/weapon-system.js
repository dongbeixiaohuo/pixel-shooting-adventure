import { clamp, normalize, rotate } from './math.js';
import { ATTACK_SIGNATURE_ORDER, getWeaponEffectProfile } from './weapon-effect-profiles.js';

function weapon(id, name, rarity, branchName, branchColor, unlockHint, lore,
  baseDamage, baseCooldownMs, baseProjectileSpeed, baseSize, color, catalyst, evolutions, options = {}) {
  return {
    id, name, rarity, branchName, branchColor, unlockHint, lore,
    baseDamage, baseCooldownMs, baseProjectileSpeed, baseSize, color, ...options, catalyst,
    evolutions: evolutions.map(([id, name, path, color, summary]) => ({ id, name, path, color, summary }))
  };
}

export const WEAPONS = Object.fromEntries([
  weapon('basic_knife', '回旋双刃', 'common', '生命系', '#5ee7ff',
    '初始武器。重复武器棱核会转化为奥术晶核。',
    '按住稳定连射；再次点按召回空中刃，返程伤害提高并能再次命中。',
    5, 200, 800, 4, '#f7d84a', 'attack_core', [
      ['wind_blade_array', '绿焰刀阵', 'tempo', '#96fff0', '高射速刀阵，适合持续压制。'],
      ['vital_razor_bloom', '生息刃花', 'burst', '#7dff9b', '击杀后扩散刃花，适合连击清屏。']
    ]),
  weapon('combat_knife', '棱镜战斗刃', 'uncommon', '奥术系', '#ffcd54',
    '精英或第 5 关 Boss 有概率掉落。',
    '前方弧斩会切碎敌弹；每折射一枚弹体，本次近战伤害都会提高。',
    7.68, 180, 1000, 5, '#d9e2f1', 'speed_core', [
      ['silver_tempest', '棱镜风暴', 'tempo', '#f3f7ff', '双重宽弧高速清弹，覆盖更广但单刃威力降低。'],
      ['mirror_executioner', '镜刑刃', 'crit', '#ffd95a', '弧面收窄，每枚折射敌弹提供更高处决增幅。']
    ]),
  weapon('pierce_lance', '炎阳断刃', 'rare', '炎阳系', '#ff8a5c',
    '第 10 关 Boss 或炎阳主题精英掉落。',
    '把热量压进一条线，专门撕开盾卫和高血量目标。',
    12, 320, 900, 5, '#ff8a5c', 'precision_core', [
      ['void_lance', '裂空长枪', 'pierce', '#ff5caa', '穿透层数提升，适合直线清场。'],
      ['sunfall_javelin', '坠日标枪', 'burst', '#ffb84a', '首个命中目标爆裂，适合破盾。']
    ], { pierce: 3 }),
  weapon('orbit_blade', '回声轮刃', 'rare', '回声系', '#8d7cff',
    '回声复制体、时间扭曲者和第 15 关 Boss 概率掉落。',
    '投出后回旋归来，适合边退边把敌人拉进同一条轨迹。',
    13.91, 420, 500, 7, '#67ff7a', 'magnet_core', [
      ['permanent_orbit', '永续回声环', 'control', '#42ffac', '回旋时间更长，适合区域封锁。'],
      ['echo_saw_crown', '回声锯冠', 'pierce', '#b56cff', '回程造成更高伤害，适合贴边反杀。']
    ], { returns: true }),
  weapon('scatter_fang', '裂齿散射枪', 'uncommon', '裂齿系', '#ff6f5c',
    '普通敌群和连击奖励中低概率掉落。',
    '用宽角度弹幕换取贴脸爆发，清理小怪时反馈最直接。',
    4.6, 260, 760, 4, '#ff6f5c', 'attack_core', [
      ['bloodspark_fan', '血火扇面', 'burst', '#ff3d5a', '提高散射数量，适合近距清屏。'],
      ['shatter_maw', '碎星颚', 'crit', '#ffd166', '命中低血量敌人时造成处决。']
    ], { pattern: 'wide_spread' }),
  weapon('pulse_rifle', '脉冲步枪', 'rare', '脉冲系', '#49a7ff',
    '狙击手、时间扭曲者或第 10 关后精英掉落。',
    '稳定高速的中距离武器，适合在移动窗口中精确收割。',
    9, 176, 1120, 4, '#49a7ff', 'precision_core', [
      ['phase_rifle', '相位步枪', 'tempo', '#5ee7ff', '降低射击行动成本，适合高速循环。'],
      ['deadeye_pulse', '死眼脉冲', 'crit', '#f7fbff', '远距命中提升伤害，适合点杀精英。']
    ]),
  weapon('void_repeater', '虚空连发器', 'epic', '虚空系', '#b56cff',
    '隐藏裂隙、时间扭曲者和 Boss 掉落池。',
    '连续射击会拉开空间裂缝，让敌人在碎裂前先被拖慢。',
    6, 110, 980, 4, '#b56cff', 'magnet_core', [
      ['event_horizon_repeater', '视界连发器', 'control', '#8d7cff', '命中会短暂牵引敌人。'],
      ['nullstorm_chain', '零点链暴', 'tempo', '#d9e2f1', '连续命中会缩短下一轮冷却。']
    ], { slowMs: 900, slowMultiplier: 0.45 }),
  weapon('thunder_bow', '雷相弓', 'epic', '雷相系', '#ffd95a',
    '高连击奖励和第 15 关后 Boss 掉落。',
    '每次蓄势都像把下一秒拧紧，适合等预警出现后精准反击。',
    15, 360, 1280, 5, '#ffd95a', 'precision_core', [
      ['stormverdict_bow', '雷裁弓', 'crit', '#fff2a8', '反杀窗口首箭必定重击。'],
      ['chainlight_arc', '链光弧', 'control', '#5ee7ff', '命中后向邻近目标跳转电弧。']
    ], { pierce: 2, chainJumps: 1, chainRadius: 72 }),
  weapon('chrono_cannon', '逆秒重炮', 'legendary', '逆秒系', '#f05c8a',
    '稀有遗物累计 3 个后进入隐藏掉落池。',
    '开火会让屏幕像停顿一拍，随后把压缩的时间一次轰出去。',
    28, 720, 700, 9, '#f05c8a', 'attack_core', [
      ['doomsday_second', '末秒炮', 'burst', '#ff3d5a', '重炮命中后产生大范围碎裂。'],
      ['rewind_mortar', '回溯迫击', 'control', '#ffb84a', '炮弹回卷并二次命中。']
    ], { pierce: 4, blastRadius: 42 }),
  weapon('singularity_lotus', '奇点莲', 'mythic', '奇点系', '#f7fbff',
    '隐藏通道和 Boss 武器池极低概率出现。',
    '花瓣汇成静滞奇点，吸收敌弹强化最终坍缩，并把敌人拖向中心。',
    18, 480, 860, 7, '#f7fbff', 'magnet_core', [
      ['whitehole_lotus', '白洞莲', 'control', '#ffffff', '花瓣回旋时排斥敌弹。'],
      ['blackstar_blossom', '黑星绽放', 'burst', '#b56cff', '坍缩点结束时产生高伤爆发。']
    ], { pierce: 2, returns: true, pullRadius: 90, pullStrength: 18 }),
  weapon('starfall_staff', '星陨法杖', 'rare', '星术系', '#9cf7ff',
    '奥术系武器棱核、支援敌人和第 10 关后精英概率掉落。',
    '法杖会把附近敌人的时间残影标成星点，魔弹会自己修正轨迹追过去。',
    10, 260, 720, 6, '#9cf7ff', 'precision_core', [
      ['meteor_covenant', '陨星契约', 'burst', '#ffb84a', '魔弹坠落时带爆裂火花，适合点燃密集敌群。'],
      ['astral_guidance', '星轨导引', 'control', '#f7fbff', '追踪更稳定，适合边走位边收割。']
    ], { weaponClass: 'magic', damageType: 'magic', homingStrength: 4.2, homingRange: 260 }),
  weapon('prism_beam', '时缝长矛', 'epic', '棱光系', '#f7fbff',
    '隐藏通道开启后，Boss 武器池和高连击奖励中概率出现。',
    '前两次攻击记录瞄准轨迹，第三次让三条时缝同步齐射。',
    4.352, 410, 0, 6, '#f7fbff', 'precision_core', [
      ['white_prism_line', '白棱裁线', 'pierce', '#ffffff', '光束穿透层数提升，适合直线清场。'],
      ['spectrum_saw', '虹谱锯光', 'tempo', '#96fff0', '更高频率切割，但单次伤害降低。']
    ], { weaponClass: 'beam', damageType: 'magic', pierce: 5, beamLength: 680, beamThickness: 16, beamLifeMs: 180 }),
  weapon('rune_codex', '符文法典', 'rare', '符文系', '#7dff9b',
    '支援敌人、时间污染关卡和第 15 关后 Boss 掉落。',
    '翻页时会把一个符文阵钉在地上，敌人踏进去会被持续灼写。',
    7, 520, 0, 8, '#7dff9b', 'magnet_core', [
      ['verdant_seal', '苍翠封印', 'control', '#42ffac', '法阵范围和控制能力提升，适合封路。'],
      ['ember_scripture', '余烬经文', 'burst', '#ff8a5c', '法阵爆发更高，适合定点清屏。']
    ], { weaponClass: 'zone', damageType: 'magic', zoneRadius: 58, zoneDurationMs: 1800, zoneTickMs: 420 }),
  weapon('spirit_bell', '灵契魔铃', 'legendary', '灵契系', '#d9e2f1',
    '隐藏通道、遗物奖励和第 20 关后 Boss 武器池低概率出现。',
    '铃声会召出绕身灵体，它们会自动寻找目标补枪。',
    8, 620, 640, 8, '#d9e2f1', 'magnet_core', [
      ['choir_of_echoes', '回声圣咏', 'tempo', '#f3f7ff', '灵体开火频率提升，适合稳定补伤。'],
      ['warden_chime', '守望钟灵', 'control', '#8d7cff', '灵体弹带控制和回旋倾向。']
    ], { weaponClass: 'summon', damageType: 'magic', summonCount: 2, summonOrbitRadius: 42, summonFireCooldownMs: 520 }),
  weapon('corrosive_hex', '腐蚀咒瓶', 'epic', '咒蚀系', '#a8ff5a',
    '隐藏裂隙、危险敌人和稀有遗物奖励中概率出现。',
    '咒瓶命中后不会立刻结束，它会让后续伤害咬得更深。',
    6, 340, 760, 6, '#a8ff5a', 'attack_core', [
      ['plague_star', '瘟星咒核', 'burst', '#d4ff4a', '咒蚀爆发更高，适合厚血目标。'],
      ['green_malediction', '翠绿恶言', 'control', '#7dff9b', '诅咒持续更久，适合叠后续伤害。']
    ], { weaponClass: 'curse', damageType: 'magic', dotMs: 1600, dotDps: 8, curseMs: 1700, damageTakenMultiplier: 1.28 })
].map((entry) => [entry.id, entry]));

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

export const WEAPON_ORDER = ATTACK_SIGNATURE_ORDER;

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

  const stats = {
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
    evolutionId: evolution?.id ?? null,
    evolutionPath: evolution?.path ?? null,
    masteryId: masteryDefinition && evolution ? masteryDefinition.id : null,
    masteryName: masteryDefinition && evolution ? masteryDefinition.name : null,
    effectProfile: getWeaponEffectProfile(weapon.id)
  };

  switch (stats.evolutionId) {
    case 'vital_razor_bloom': stats.killBloom = true; break;
    case 'permanent_orbit': stats.orbitLifeMs = 4800; break;
    case 'echo_saw_crown': stats.returnDamageMultiplier = 1.65; break;
    case 'bloodspark_fan': stats.projectileCount += 2; break;
    case 'shatter_maw': stats.executeThreshold = 0.3; break;
    case 'phase_rifle': stats.actionCostMultiplier = 0.65; break;
    case 'deadeye_pulse':
      stats.farDamageStart = 260;
      stats.farDamageMultiplier = 1.6;
      break;
    case 'nullstorm_chain': stats.cooldownRefundMs = 180; break;
    case 'choir_of_echoes': stats.summonFireCooldownMs = Math.round(stats.summonFireCooldownMs * 0.65); break;
    case 'warden_chime':
      stats.summonedBoltSlowMs = 650;
      stats.summonedBoltReturns = true;
      break;
    case 'green_malediction':
      stats.curseMs += 1200;
      stats.damageTakenMultiplier += 0.08;
      break;
    case 'whitehole_lotus':
      stats.pullRadius += 45;
      stats.pullStrength += 8;
      break;
    case 'astral_guidance':
      stats.homingStrength += 3;
      stats.homingRange += 100;
      break;
    case 'verdant_seal':
      stats.zoneRadius += 24;
      stats.zoneDurationMs += 600;
      break;
  }
  return stats;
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

function makeProjectile(stats, options, lifeMs, direction, originOffset, fields) {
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
    vx: 0,
    vy: 0,
    ...(direction ? { direction } : {}),
    damage: scaleDamage(stats.damage * options.damageScale),
    color: stats.color,
    lifeMs,
    pierceLeft: Math.max(1, stats.pierce),
    hitIntervalMs: Infinity,
    hitTimes: new Map(),
    evolutionPath: stats.evolutionPath,
    ageMs: 0,
    ...fields,
    ...createAttackMetadata(stats, options, lifeMs)
  };
}

const PROJECTILE_BUILDERS = {
  combat_knife: createCombatKnifeProjectiles,
  pierce_lance: createPierceLanceProjectiles,
  orbit_blade: createOrbitBladeProjectiles,
  scatter_fang: createScatterProjectiles,
  pulse_rifle: createPulseProjectiles,
  void_repeater: createVoidRepeaterProjectiles,
  thunder_bow: createThunderBowProjectiles,
  chrono_cannon: createChronoCannonProjectiles,
  singularity_lotus: createSingularityLotusProjectiles,
  starfall_staff: createStarfallProjectiles,
  corrosive_hex: createCorrosiveHexProjectiles
};

export function createProjectiles(options) {
  const stats = getWeaponStats(options.weaponId, options.level, options.modifiers);
  const direction = normalize(options.direction ?? { x: 1, y: 0 });
  const projectileCount = options.release?.projectileCount ?? stats.projectileCount;
  const spread = getSpreadAngles({ ...stats, projectileCount });
  const origins = options.dualWield ? [-6, 6] : [0];
  const damageScale = options.damageScale ?? stats.effectProfile.baseDamageScale ?? 1;
  const attackOptions = { ...options, damageScale };

  const builder = PROJECTILE_BUILDERS[stats.id];
  if (builder) return builder(stats, attackOptions, direction, origins);

  if (stats.weaponClass === 'beam') {
    return createBeamProjectiles(stats, attackOptions, direction, origins);
  }

  if (stats.weaponClass === 'zone') {
    return createZoneProjectiles(stats, attackOptions, direction, origins);
  }

  if (stats.weaponClass === 'summon') {
    return createSummonProjectiles(stats, attackOptions, origins);
  }

  return origins.flatMap((originOffset) => spread.map((angle) => {
    const shotDirection = rotate(direction, angle);
    return makeProjectile(stats, attackOptions, 3000, shotDirection, originOffset, {
      vx: shotDirection.x * stats.projectileSpeed,
      vy: shotDirection.y * stats.projectileSpeed,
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
      pattern: stats.pattern
    });
  }));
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
    return makeProjectile(stats, options, lifeMs, direction, 0, {
      x,
      y,
      width,
      height,
      radius: thickness / 2,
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
      blastRadius: stats.blastRadius,
      hitIntervalMs: Math.max(24, Math.floor(lifeMs / pierce)),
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
      }
    });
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
      damage: scaleDamage(stats.damage * (stats.evolutionId === 'ember_scripture' ? 1.4 : 0.8)),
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
    return makeProjectile(stats, options, 90, direction, 0, {
      x: centerX - radius,
      y: centerY - radius,
      width: radius * 2,
      height: radius * 2,
      radius,
      shape: 'arc',
      centerX,
      centerY,
      arcRadius: radius,
      arcWidth,
      angle,
      angleOffset,
      parriesProjectiles: true,
      parryDamageBonus,
      parryDamageCap
    });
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
    const line = makeProjectile(stats, options, 90, direction, 0, {
      x: Math.min(startX, endX),
      y: Math.min(startY, endY),
      width: Math.max(stats.projectileSize, Math.abs(endX - startX)),
      height: Math.max(stats.projectileSize, Math.abs(endY - startY)),
      blastRadius: stats.evolutionId === 'sunfall_javelin' ? Math.max(40, stats.blastRadius) : 0,
      pierceLeft: Math.max(3, stats.pierce),
      shape: 'line',
      startX,
      startY,
      endX,
      endY,
      lineWidth: Math.max(8, stats.projectileSize * 1.6)
    });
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
  const lifeMs = stats.orbitLifeMs ?? 3000;
  return origins.flatMap((originOffset) => spread.map((angle) => {
    const shotDirection = rotate(direction, angle);
    return makeProjectile(stats, options, lifeMs, shotDirection, originOffset, {
      width: stats.projectileSize * 2,
      height: stats.projectileSize * 2,
      vx: shotDirection.x * stats.projectileSpeed,
      vy: shotDirection.y * stats.projectileSpeed,
      pierceLeft: Math.max(2, stats.pierce * 2),
      returns: true,
      returnPhase: 'outbound',
      returnDamageMultiplier: stats.returnDamageMultiplier ?? 1
    });
  }));
}

function createScatterProjectiles(stats, options, direction, origins) {
  const spread = getSpreadAngles(stats);
  const damage = scaleDamage(stats.damage * options.damageScale / spread.length);
  return origins.flatMap((originOffset) => spread.map((angle) => {
    const shotDirection = rotate(direction, angle);
    return makeProjectile(stats, options, 1800, shotDirection, originOffset, {
      vx: shotDirection.x * stats.projectileSpeed,
      vy: shotDirection.y * stats.projectileSpeed,
      damage,
      expectedHitCount: spread.length
    });
  }));
}

function createPulseProjectiles(stats, options, direction, origins) {
  return origins.map((originOffset) => makeProjectile(stats, options, 1800, direction, originOffset, {
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    visualScale: (options.sequenceIndex ?? 0) === 2 ? 1.35 : 1
  }));
}

function createVoidRepeaterProjectiles(stats, options, direction, origins) {
  return origins.map((originOffset) => makeProjectile(stats, options, 2200, direction, originOffset, {
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    slowMs: 0,
    riftSlowMs: stats.slowMs,
    riftSlowMultiplier: stats.slowMultiplier,
    riftPullRadius: Math.max(72, stats.pullRadius),
    riftPullStrength: Math.max(16, stats.pullStrength)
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
    return makeProjectile(stats, options, 2400, shotDirection, originOffset, {
      height: stats.projectileSize * 2.4,
      vx: shotDirection.x * stats.projectileSpeed,
      vy: shotDirection.y * stats.projectileSpeed,
      pierceLeft: Math.max(2, stats.pierce),
      chainJumps: stats.chainJumps,
      chainRadius: stats.chainRadius,
      homingStrength: Math.max(2.2, stats.homingStrength),
      homingRange: Math.max(280, stats.homingRange),
      fullCharge,
      releaseIndex,
      releaseCount: angles.length,
      isFinalReleaseProjectile: releaseIndex === angles.length - 1,
      visualScale: 1 + chargeRatio * 0.2
    });
  }));
}

function createChronoCannonProjectiles(stats, options, direction, origins) {
  const chargeRatio = options.release?.chargeRatio ?? 0;
  const sizeScale = 1 + chargeRatio * 0.8;
  const size = stats.projectileSize * sizeScale;

  return origins.map((originOffset) => makeProjectile(stats, options, 2600, direction, originOffset, {
    width: size,
    height: size,
    radius: size / 2,
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    blastRadius: stats.blastRadius,
    returns: stats.returns,
    hitIntervalMs: stats.returns ? 450 : Infinity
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
    return makeProjectile(stats, options, 320, direction, 0, {
      x: startX,
      y: startY,
      height: stats.projectileSize * 1.5,
      vx: (targetPoint.x - startX) * 1000 / convergenceMs,
      vy: (targetPoint.y - startY) * 1000 / convergenceMs,
      damage: petalDamage,
      pierceLeft: 1,
      spiralAmplitude: 28,
      spiralPhase: index / petalCount * Math.PI * 2
    });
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
    hiddenProjectile: true,
    terminalEvent: {
      kind: 'lotus_collapse',
      weaponId: stats.id,
      attackId: options.attackId,
      x: targetPoint.x,
      y: targetPoint.y,
      damage: scaleDamage(stats.damage * (stats.evolutionId === 'blackstar_blossom' ? 1.1 : 0.15)),
      radius: fieldRadius,
      layer: 'combat'
    },
    ageMs: 0,
    ...createAttackMetadata(stats, options, 1180),
    visualType: 'singularity_field'
  });

  return results;
}

function createStarfallProjectiles(stats, options, direction, origins) {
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
    return makeProjectile(stats, options, 1800, shotDirection, 0, {
      x: startX,
      y: startY,
      width: stats.projectileSize * 1.4,
      height: stats.projectileSize * 1.8,
      vx: shotDirection.x * stats.projectileSpeed,
      vy: Math.abs(shotDirection.y * stats.projectileSpeed),
      damage,
      homingStrength: stats.homingStrength,
      homingRange: stats.homingRange,
      allowOffscreenSpawn: true,
      isFinalMeteor: index === count - 1,
      releaseIndex: index,
      releaseCount: count
    });
  }));
}

function createCorrosiveHexProjectiles(stats, options, direction, origins) {
  return origins.map((originOffset) => makeProjectile(stats, options, 1800, direction, originOffset, {
    width: stats.projectileSize * 1.2,
    height: stats.projectileSize * 1.5,
    vx: direction.x * stats.projectileSpeed,
    vy: direction.y * stats.projectileSpeed,
    arcHeight: 86,
    groundShadow: true,
    dotMs: stats.dotMs,
    dotDps: stats.dotDps,
    curseMs: stats.curseMs,
    damageTakenMultiplier: stats.damageTakenMultiplier,
    terminalEvent: {
      kind: 'curse_shatter',
      weaponId: stats.id,
      attackId: options.attackId,
      x: options.origin.x,
      y: options.origin.y + originOffset,
      damage: 0,
      durationMs: 260,
      layer: 'ground'
    }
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
    evolutionId: stats.evolutionId,
    killBloom: stats.killBloom,
    executeThreshold: stats.executeThreshold,
    farDamageStart: stats.farDamageStart,
    farDamageMultiplier: stats.farDamageMultiplier,
    cooldownRefundMs: stats.cooldownRefundMs,
    summonedBoltSlowMs: stats.summonedBoltSlowMs,
    summonedBoltReturns: stats.summonedBoltReturns,
    baseAttackDamage: stats.damage,
    chargeRatio: options.release?.chargeRatio ?? 0,
    finisherDamageScale: options.release?.finisherDamageScale ?? 0,
    targetPoint: options.targetPoint ? { ...options.targetPoint } : null,
    shotOriginX: options.origin?.x,
    shotOriginY: options.origin?.y,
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
  const damage = Number(value);
  return Number.isFinite(damage) ? Math.max(0.25, Number(damage.toFixed(2))) : 0.25;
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

const DEFAULT_EVOLUTION_TRADEOFF = Object.freeze({
  damageMultiplier: 1,
  cooldownMultiplier: 1,
  projectileCountBonus: 0,
  sizeBonus: 0,
  pierceBonus: 0,
  blastRadiusBonus: 0,
  returns: false
});
const EVOLUTION_TRADEOFFS = Object.freeze({
  tempo: Object.freeze({ ...DEFAULT_EVOLUTION_TRADEOFF, damageMultiplier: 0.82, cooldownMultiplier: 0.68, projectileCountBonus: 1 }),
  burst: Object.freeze({ ...DEFAULT_EVOLUTION_TRADEOFF, damageMultiplier: 1.35, cooldownMultiplier: 1.25, sizeBonus: 2, blastRadiusBonus: 12 }),
  crit: Object.freeze({ ...DEFAULT_EVOLUTION_TRADEOFF, damageMultiplier: 1.18, cooldownMultiplier: 1.08, sizeBonus: 1 }),
  control: Object.freeze({ ...DEFAULT_EVOLUTION_TRADEOFF, damageMultiplier: 0.92, cooldownMultiplier: 1.12, sizeBonus: 1, pierceBonus: 1, blastRadiusBonus: 6, returns: true }),
  pierce: Object.freeze({ ...DEFAULT_EVOLUTION_TRADEOFF, damageMultiplier: 1.08, cooldownMultiplier: 1.14, pierceBonus: 3 })
});

const DEFAULT_MASTERY_TRADEOFF = Object.freeze({
  damageMultiplier: 1,
  cooldownMultiplier: 1,
  projectileCountBonus: 0,
  sizeBonus: 0,
  pierceBonus: 0,
  blastRadiusBonus: 0
});
const MASTERY_TRADEOFFS = Object.freeze({
  overdrive: Object.freeze({ ...DEFAULT_MASTERY_TRADEOFF, damageMultiplier: 1.28, cooldownMultiplier: 1.18, sizeBonus: 1, blastRadiusBonus: 8 }),
  stabilize: Object.freeze({ ...DEFAULT_MASTERY_TRADEOFF, damageMultiplier: 1.06, cooldownMultiplier: 0.82, pierceBonus: 1 })
});

function getEvolutionTradeoff(path) {
  return EVOLUTION_TRADEOFFS[path] ?? DEFAULT_EVOLUTION_TRADEOFF;
}

function getMasteryTradeoff(masteryId) {
  return MASTERY_TRADEOFFS[masteryId] ?? DEFAULT_MASTERY_TRADEOFF;
}
