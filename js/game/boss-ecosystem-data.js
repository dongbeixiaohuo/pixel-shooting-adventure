const ECOSYSTEM_DEFINITIONS = [
  {
    id: 'thorn_court',
    name: '藤冠狩庭',
    bossLevel: 5,
    bossVisualId: 'rhythm_gatekeeper',
    mechanic: 'pressure_vines',
    motif: 'thorns',
    accent: '#31d17f',
    secondary: '#ffcd54',
    thesis: '静止会让藤脉锁定位置，短促改线才能打断围猎。',
    minions: [
      minion('thorn_hound', '棘脉猎犬', 'charger', 'assault', '贴身逼迫短距移动', 0.92, 1.14, 0.92),
      minion('vine_duelist', '藤影舞刃', 'dodger', 'control', '沿藤线侧切玩家退路', 0.88, 1.08, 0.9),
      minion('spore_chanter', '孢光咏者', 'support', 'support', '为围猎群体维持续航', 0.94, 1, 0.82)
    ]
  },
  {
    id: 'verdant_core',
    name: '翠核眷族',
    bossLevel: 10,
    bossVisualId: 'forest_guardian',
    mechanic: 'life_afterimage',
    motif: 'crown',
    accent: '#7dff9b',
    secondary: '#d9e7b0',
    thesis: '生命残像会复写旧位置，重复路线会同时承受现在与过去的攻击。',
    minions: [
      minion('bark_colossus', '年轮壁兽', 'tank', 'assault', '以重甲压缩安全空间', 0.96, 0.96, 0.94),
      minion('rebirth_pod', '复生种荚', 'splitter', 'control', '死亡后让旧阵地再次生长', 0.9, 1.02, 0.88),
      minion('sap_caretaker', '树液侍者', 'support', 'support', '修复受伤的翠核眷族', 0.95, 0.98, 0.8)
    ]
  },
  {
    id: 'solar_array',
    name: '日冕阵列',
    bossLevel: 15,
    bossVisualId: 'solar_sniper_array',
    mechanic: 'solar_sniper_lines',
    motif: 'solar_fins',
    accent: '#ffcd54',
    secondary: '#fff1b8',
    thesis: '交叉日线先预告再封路，观察亮线比盲目移动更重要。',
    minions: [
      minion('sunline_acolyte', '日线侍从', 'sniper', 'assault', '绘制高速直射日线', 0.9, 1.02, 0.96),
      minion('heliostat_wisp', '追光棱灵', 'dodger', 'control', '折射位移并扰乱瞄准', 0.84, 1.12, 0.84),
      minion('flare_bloom', '爆辉花囊', 'hazard', 'support', '用慢速光团封锁空隙', 0.92, 0.98, 0.9)
    ]
  },
  {
    id: 'heat_ledger',
    name: '热债账庭',
    bossLevel: 20,
    bossVisualId: 'helion',
    mechanic: 'heat_debt',
    motif: 'furnace',
    accent: '#ff654d',
    secondary: '#ffbf3f',
    thesis: '移动和攻击都会积累热债，连续贪行动会提前触发清算。',
    minions: [
      minion('cinder_debtor', '烬债奔徒', 'charger', 'assault', '追随热债突然加速', 0.9, 1.16, 0.9),
      minion('furnace_guard', '熔炉账卫', 'shield_guard', 'control', '展开炉盾掩护清算者', 0.96, 0.94, 0.92),
      minion('heat_auditor', '热税刻师', 'time_warper', 'support', '把累积热债转成环形火线', 0.92, 0.96, 0.9)
    ]
  },
  {
    id: 'seventh_anchor',
    name: '第七锚群',
    bossLevel: 25,
    bossVisualId: 'seventh_anchor',
    mechanic: 'anchor_echo',
    motif: 'anchor',
    accent: '#58d6ff',
    secondary: '#a5efff',
    thesis: '每次主攻击都带一枚迟到回声，过早返回原路线会被二次命中。',
    minions: [
      minion('anchor_skater', '锚潮滑猎', 'dodger', 'assault', '沿锚轨横切玩家', 0.86, 1.12, 0.88),
      minion('echo_lancer', '回声长矛手', 'sniper', 'control', '发射快慢两段锚矛', 0.92, 1, 0.94),
      minion('mooring_warden', '系泊盾卫', 'shield_guard', 'support', '固定阵线保护回声射手', 0.98, 0.94, 0.9)
    ]
  },
  {
    id: 'memory_tide',
    name: '忆潮鲸群',
    bossLevel: 30,
    bossVisualId: 'mnemosyne',
    mechanic: 'memory_barrage',
    motif: 'memory_fins',
    accent: '#35aee8',
    secondary: '#806dff',
    thesis: '敌群记录玩家旧位置并向记忆开火，安全点会随历史路径失效。',
    minions: [
      minion('memory_fry', '忆潮幼鳐', 'speedster', 'assault', '逼迫玩家留下更多路径记忆', 0.86, 1, 0.86),
      minion('recall_scribe', '追忆抄写员', 'time_warper', 'control', '向较早的停留点发射回忆弹', 0.92, 0.96, 0.9),
      minion('archive_maw', '档案吞口', 'hazard', 'support', '用记忆弹幕封存旧路线', 0.96, 0.94, 0.92)
    ]
  },
  {
    id: 'fallen_poles',
    name: '坠星双极',
    bossLevel: 35,
    bossVisualId: 'fallen_star_twins',
    mechanic: 'gravity_split',
    motif: 'twin_poles',
    accent: '#aeb8ff',
    secondary: '#c9ecff',
    thesis: '南北双极把威胁分向两侧，中线只在短暂交替时安全。',
    minions: [
      minion('northstar_raider', '北极坠袭者', 'charger', 'assault', '从上极切入中心', 0.92, 1.08, 0.94),
      minion('southstar_dancer', '南极漂刃', 'dodger', 'control', '从下极反向扫过', 0.86, 1.1, 0.88),
      minion('binary_shard', '双生裂晶', 'splitter', 'support', '分裂为南北两枚残片', 0.94, 1, 0.9)
    ]
  },
  {
    id: 'atlas_gate',
    name: '断层门阵',
    bossLevel: 40,
    bossVisualId: 'atlas_gatekeeper',
    mechanic: 'gravity_gate',
    motif: 'gate_plates',
    accent: '#a7b0ff',
    secondary: '#dbe0ff',
    thesis: '重装单位结成横向门阵，玩家必须跟随移动缺口穿行。',
    minions: [
      minion('fault_ram', '断层撞城兽', 'tank', 'assault', '用质量推近整条门阵', 0.98, 0.94, 0.98),
      minion('gate_bastion', '栅门壁卫', 'shield_guard', 'control', '锁定重力车道形成墙体', 1, 0.92, 0.94),
      minion('lattice_marksman', '格栅测距者', 'sniper', 'support', '穿过门缝封锁远端路线', 0.92, 0.98, 0.94)
    ]
  },
  {
    id: 'entropy_forge',
    name: '熵炉余烬',
    bossLevel: 45,
    bossVisualId: 'vulcan_executor',
    mechanic: 'entropy_overload',
    motif: 'entropy_spikes',
    accent: '#ff4b2b',
    secondary: '#ffbf3f',
    thesis: '受伤会让熵炉单位过载提速，拖延收尾会制造更密集的火潮。',
    minions: [
      minion('slag_runner', '炉渣疾行体', 'speedster', 'assault', '低血量时进入过载冲刺', 0.84, 1.16, 0.88),
      minion('entropy_bladder', '熵泡母囊', 'hazard', 'control', '过载后喷出环形炉渣', 0.94, 0.98, 0.92),
      minion('furnace_mender', '熔核修补师', 'support', 'support', '延长同伴的过载窗口', 0.9, 1, 0.82)
    ]
  },
  {
    id: 'collapse_protocol',
    name: '崩解协议军',
    bossLevel: 50,
    bossVisualId: 'null_vanguard',
    mechanic: 'protocol_collapse',
    motif: 'protocol_mask',
    accent: '#ff4b3e',
    secondary: '#58d6ff',
    thesis: '敌群在瞄准、守御和扭曲协议间轮换，职责会在战斗中重新排列。',
    minions: [
      minion('protocol_warden', '协议执盾者', 'shield_guard', 'assault', '轮换守御协议压近阵线', 0.98, 0.96, 0.94),
      minion('protocol_seer', '协议观测者', 'sniper', 'control', '在瞄准协议中锁定路径', 0.92, 1, 0.94),
      minion('protocol_rewriter', '协议改写师', 'time_warper', 'support', '周期性改写全队攻击方式', 0.94, 0.96, 0.9)
    ]
  },
  {
    id: 'null_court',
    name: '零点王庭',
    bossLevel: 55,
    bossVisualId: 'null_regent',
    mechanic: 'null_regent',
    motif: 'null_crown',
    accent: '#f1fff8',
    secondary: '#58d6ff',
    thesis: '零点军势同时复现重力、回声和时间压迫，是此前体系的最终复合考试。',
    minions: [
      minion('null_knight', '零式重骑', 'tank', 'assault', '沿零点轴线持续推进', 1, 0.98, 1),
      minion('zero_cantor', '零声唱者', 'support', 'control', '用静默脉冲收窄行动窗口', 0.96, 1, 0.88),
      minion('whiteout_mimic', '白噪复制体', 'splitter', 'support', '复制此前协议的残余攻击', 0.98, 1.02, 0.94)
    ]
  }
];

export const BOSS_ECOSYSTEMS = Object.freeze(ECOSYSTEM_DEFINITIONS.map(defineEcosystem));

export const BOSS_ECOSYSTEM_BY_ID = Object.freeze(Object.fromEntries(
  BOSS_ECOSYSTEMS.map((ecosystem) => [ecosystem.id, ecosystem])
));

export const BOSS_MINION_DEFINITIONS = Object.freeze(BOSS_ECOSYSTEMS.flatMap(
  (ecosystem) => ecosystem.minions
));

export function getBossEcosystemForLevel(level) {
  const normalizedLevel = Math.max(1, Math.floor(Number(level) || 1));
  const index = Math.min(BOSS_ECOSYSTEMS.length - 1, Math.floor((normalizedLevel - 1) / 5));
  return BOSS_ECOSYSTEMS[index];
}

export function getEcosystemStage(level) {
  const normalizedLevel = Math.max(1, Math.floor(Number(level) || 1));
  return ((normalizedLevel - 1) % 5) + 1;
}

function minion(id, name, baseType, role, lesson, healthMultiplier, speedMultiplier, damageMultiplier) {
  return { id, name, baseType, role, lesson, healthMultiplier, speedMultiplier, damageMultiplier };
}

function defineEcosystem(definition) {
  const minions = definition.minions.map((entry, slot) => Object.freeze({
    ...entry,
    slot,
    ecosystemId: definition.id,
    familyMechanic: definition.mechanic,
    visualId: entry.id
  }));
  const [assault, control, support] = minions.map((entry) => entry.id);

  return Object.freeze({
    ...definition,
    levelStart: definition.bossLevel - 4,
    levelEnd: definition.bossLevel,
    minions: Object.freeze(minions),
    stagePatterns: Object.freeze([
      Object.freeze([assault]),
      Object.freeze([assault, assault, control]),
      Object.freeze([assault, control, support, control, assault]),
      Object.freeze([support, control, assault, support, assault, control]),
      Object.freeze([assault, control, support])
    ])
  });
}
