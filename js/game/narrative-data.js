export const GAME_TITLE = '棱镜纪元：时骸猎手';

export const PROLOGUE_LINES = Object.freeze([
  '世界曾经不会死亡。',
  '人们把生命写进水晶，把记忆沉入海洋，把火山改造成炉心，把山脉变成重力锚。',
  '最后，他们决定连时间也应该服从文明。',
  '现在，只有锚点零号能让时间流动。',
  '每一步，都会唤醒它们。'
]);

export const GEM_LABELS = Object.freeze({
  normal: '生命晶尘',
  ultimate: '奥术晶核',
  advanced: '魂质碎片',
  shield: '静滞棱片',
  relic: '遗物密钥',
  weapon: '武器棱核'
});

export const CHAPTERS = Object.freeze([
  {
    id: 'life',
    order: 1,
    levelStart: 1,
    levelEnd: 10,
    name: '第一章：绿焰森林',
    shortName: '绿焰森林',
    region: '伊芙拉生态穹顶',
    protocol: '生命协议',
    thesis: '生命失控',
    summary: '生命协议仍在运行，但这里已经没有生命。',
    startLine: '锚点零号，意识恢复。警告：移动将解除局部时间冻结。',
    colors: {
      backgroundA: '#0a231a',
      backgroundB: '#123724',
      grid: '#2ae67f',
      enemyColor: '#31d17f'
    },
    boss: '翠核母树 伊芙拉',
    memoryFragments: [
      '第43次锚点实验失败。实验体请求我们不要重启他。',
      '伊芙拉生态穹顶原本用于治疗伤员，现在它拒绝承认死亡。',
      '塞蕾娜记录：别把我们叫怪物。我们只是没能及时死去。'
    ],
    bossDeathLines: {
      5: '藤冠断裂，但森林仍在学习你的路线。',
      10: '我只是……不想让生命结束。'
    }
  },
  {
    id: 'sun',
    order: 2,
    levelStart: 11,
    levelEnd: 20,
    name: '第二章：白昼沙漠',
    shortName: '白昼沙漠',
    region: '赫里昂能源采集区',
    protocol: '炎阳协议',
    thesis: '能源与剥削',
    summary: '炎阳协议把世界视为债务，把所有生命视为燃料。',
    startLine: '白昼沙漠没有夜晚。每一次移动，都会让镜阵重新聚焦。',
    colors: {
      backgroundA: '#221b0a',
      backgroundB: '#47320d',
      grid: '#ffd36a',
      enemyColor: '#f0b14a'
    },
    boss: '太阳债主 赫里昂',
    memoryFragments: [
      '阿维克记录：系统不会背叛人，只会执行人类不敢承认的欲望。',
      '赫里昂能源区把死亡后的灵素也计入产能。',
      '第99个锚点在反应炉边缘解体，日志被标记为可回收热量。'
    ],
    bossDeathLines: {
      15: '狙击阵列离线，正午仍未结束。',
      20: '债务未清。世界仍在燃烧。'
    }
  },
  {
    id: 'echo',
    order: 3,
    levelStart: 21,
    levelEnd: 30,
    name: '第三章：回声海',
    shortName: '回声海',
    region: '墨涅摩斯记忆海',
    protocol: '回声协议',
    thesis: '记忆与身份',
    summary: '回声协议保存一切，连玩家的逃避也不会放过。',
    startLine: '海面像黑色玻璃。你走过的路线，会先于你学会说谎。',
    colors: {
      backgroundA: '#071f2f',
      backgroundB: '#0f4765',
      grid: '#58d6ff',
      enemyColor: '#4fc3ff'
    },
    boss: '记忆吞鲸 墨涅摩斯',
    memoryFragments: [
      '伊莉娅：我们以为暂停死亡就是拯救生命。',
      '第七锚点仍在复制上一任自己的开火轨迹。',
      '你不是失忆，洛恩。你是在逃避。'
    ],
    bossDeathLines: {
      25: '失败锚点沉入回声海，只留下你的旧弹道。',
      30: '你不是失忆，洛恩。你是在逃避。'
    }
  },
  {
    id: 'gravity',
    order: 4,
    levelStart: 31,
    levelEnd: 40,
    name: '第四章：断星山脉',
    shortName: '断星山脉',
    region: '阿特拉斯重力环',
    protocol: '重力协议',
    thesis: '秩序与代价',
    summary: '重力协议维持秩序，也要求所有人接受秩序的代价。',
    startLine: '山脉正在向天空坠落。停下，先看清哪一边才是地面。',
    colors: {
      backgroundA: '#181927',
      backgroundB: '#32344f',
      grid: '#aeb8ff',
      enemyColor: '#a7b0ff'
    },
    boss: '断层守门人 阿特拉斯',
    memoryFragments: [
      '阿特拉斯判定：重启时间将释放全部未结算灾难。',
      '旧议长备份：自由就是每个人都拿着火把，说自己在寻找光。',
      '别把前进当成正义。前进只是选择承担后果。'
    ],
    bossDeathLines: {
      35: '坠星双子分离，弹道恢复直线。',
      40: '你赢了。现在，证明前进不是另一种傲慢。'
    }
  },
  {
    id: 'entropy',
    order: 5,
    levelStart: 41,
    levelEnd: 50,
    name: '第五章：黑曜火山',
    shortName: '黑曜火山',
    region: '沃尔坎熵核炉',
    protocol: '熵核协议',
    thesis: '毁灭、重启与选择',
    summary: '熵核协议知道所有系统都会坏掉，于是它决定提前焚尽一切。',
    startLine: '熵核炉正在等待你的脚步。移动越多，世界越接近结算。',
    colors: {
      backgroundA: '#260b10',
      backgroundB: '#4c1014',
      grid: '#ff654d',
      enemyColor: '#ff4b3e'
    },
    boss: '熵炉执行官 沃尔坎',
    memoryFragments: [
      '熵核协议记录：所有系统都会毁灭。锚点也一样。',
      '五枚协议密钥不是钥匙，是五种互相矛盾的遗言。',
      '时间开始流动，不是因为世界准备好了，而是因为有人愿意承担它。'
    ],
    bossDeathLines: {
      45: '熵炉执行官跪倒，黑曜桥开始冷却。',
      50: '所有系统都会毁灭。你也一样。'
    }
  }
]);

export const FINAL_CHAPTER = Object.freeze({
  id: 'null_regent',
  order: 6,
  levelStart: 51,
  levelEnd: Infinity,
  name: '最终章：零点王座',
  shortName: '零点王座',
  region: '棱镜塔核心',
  protocol: '零点计划',
  thesis: '自由与静止',
  summary: '零点王座正在等待最后一个能证明它错误的锚点。',
  startLine: '纯白空间展开。另一个洛恩正在王座上等待。',
  colors: {
    backgroundA: '#141927',
    backgroundB: '#f1fff8',
    grid: '#ffffff',
    enemyColor: '#d8f7ff'
  },
  boss: '零点王座',
  memoryFragments: [
    '你创造了静止核心。',
    '零点王座不是外来反派，是洛恩最冷酷的理性人格。',
    '它留下锚点，因为即使是它，也无法证明静止就是正确答案。'
  ],
  bossDeathLines: {
    55: '现在告诉我，洛恩。你凭什么认为流动比静止更仁慈？'
  }
});

export const CAMPAIGN_ENDING = Object.freeze({
  kicker: '战役完成',
  title: '时间重新流动',
  lines: Object.freeze([
    '零点王座停止运算，棱镜塔第一次没有替世界作出决定。',
    '洛恩没有证明流动更仁慈。他只是把选择和后果一起还给仍然活着的人。',
    '森林开始衰老，沙漠迎来夜晚，回声海终于忘记了一部分名字。世界会再次受伤，也终于能够继续。'
  ]),
  returnLabel: '封存结局并返回榜单'
});

export const HIDDEN_TRIAL_ENDING = Object.freeze({
  kicker: '隐藏结局',
  title: '镜外仍有时间',
  lines: Object.freeze([
    '镜中锚点倒下时，裂隙没有闭合。它只是停止模仿你的脚步。',
    '洛恩看见了另一条答案：时间不是向前的命令，而是允许每个人改变下一步。',
    '零点计划最后一份隐藏记录被改写为一个空白坐标。那里没有王座，只有尚未发生的世界。'
  ]),
  returnLabel: '带着裂隙记录返回榜单'
});

const BOSS_SPECS = Object.freeze({
  5: { name: '藤冠猎手', archetype: 'rhythm_gatekeeper', visualId: 'rhythm_gatekeeper', color: '#31d17f', timeRule: 'pressure_vines' },
  10: { name: '翠核母树 伊芙拉', archetype: 'forest_guardian_trial', visualId: 'forest_guardian', color: '#31d17f', timeRule: 'life_afterimage' },
  15: { name: '日冕狙击阵列', archetype: 'rhythm_gatekeeper', visualId: 'solar_sniper_array', color: '#ffcd54', timeRule: 'solar_sniper_lines' },
  20: { name: '太阳债主 赫里昂', archetype: 'theme_boss', visualId: 'helion', color: '#f0b14a', timeRule: 'heat_debt' },
  25: { name: '第七锚点', archetype: 'time_combo_gate', visualId: 'seventh_anchor', color: '#58d6ff', timeRule: 'anchor_echo' },
  30: { name: '记忆吞鲸 墨涅摩斯', archetype: 'theme_boss', visualId: 'mnemosyne', color: '#4fc3ff', timeRule: 'memory_barrage' },
  35: { name: '坠星双子', archetype: 'time_combo_gate', visualId: 'fallen_star_twins', color: '#aeb8ff', timeRule: 'gravity_split' },
  40: { name: '断层守门人 阿特拉斯', archetype: 'theme_boss', visualId: 'atlas_gatekeeper', color: '#a7b0ff', timeRule: 'gravity_gate' },
  45: { name: '熵炉执行官 沃尔坎', archetype: 'rhythm_gatekeeper', visualId: 'vulcan_executor', color: '#ff654d', timeRule: 'entropy_overload' },
  50: { name: '零点王座前哨', archetype: 'theme_boss', visualId: 'null_vanguard', color: '#ff4b3e', timeRule: 'protocol_collapse' },
  55: { name: '零点王座', archetype: 'time_combo_gate', visualId: 'null_regent', color: '#f1fff8', timeRule: 'null_regent' }
});

export function getChapterForLevel(level) {
  return CHAPTERS.find((chapter) => level >= chapter.levelStart && level <= chapter.levelEnd) ?? FINAL_CHAPTER;
}

export function getChapterTheme(level) {
  const chapter = getChapterForLevel(level);
  return {
    name: chapter.shortName,
    chapterName: chapter.name,
    region: chapter.region,
    protocol: chapter.protocol,
    thesis: chapter.thesis,
    summary: chapter.summary,
    backgroundA: chapter.colors.backgroundA,
    backgroundB: chapter.colors.backgroundB,
    grid: chapter.colors.grid,
    enemyColor: chapter.colors.enemyColor,
    boss: chapter.boss
  };
}

export function getBossSpecForLevel(level, theme) {
  const spec = BOSS_SPECS[level];
  if (spec) {
    return spec;
  }

  return {
    name: theme.boss,
    archetype: 'theme_boss',
    color: theme.enemyColor,
    timeRule: 'phase_barrage'
  };
}

export function getLevelIntroLine(level) {
  const chapter = getChapterForLevel(level);
  if (level === 1) {
    return chapter.startLine;
  }

  if (level === chapter.levelStart) {
    return `${chapter.name}，${chapter.region}。${chapter.summary}`;
  }

  return null;
}

export function getMemoryFragment(level, index) {
  const chapter = getChapterForLevel(level);
  const fragments = chapter.memoryFragments.length > 0 ? chapter.memoryFragments : FINAL_CHAPTER.memoryFragments;
  return fragments[index % fragments.length];
}

export function getBossDeathLine(level, bossName) {
  const chapter = getChapterForLevel(level);
  return chapter.bossDeathLines[level] ?? `${bossName} 已沉入时骸残响。`;
}
