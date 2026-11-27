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

function chapter(row) {
  const [id, order, name, shortName, region, protocol, thesis, summary, startLine,
    colors, boss, memoryFragments, bossDeathLines] = row;
  return {
    id, order, levelStart: (order - 1) * 10 + 1, levelEnd: order === 6 ? Infinity : order * 10,
    name, shortName, region, protocol, thesis, summary, startLine,
    colors: { backgroundA: colors[0], backgroundB: colors[1], grid: colors[2], enemyColor: colors[3] },
    boss, memoryFragments, bossDeathLines: Object.fromEntries(bossDeathLines)
  };
}

const CHAPTER_ROWS = [
  ['life', 1, '第一章：绿焰森林', '绿焰森林', '伊芙拉生态穹顶', '生命协议', '生命失控',
    '生命协议仍在运行，但这里已经没有生命。', '锚点零号，意识恢复。警告：移动将解除局部时间冻结。',
    ['#0a231a', '#123724', '#2ae67f', '#31d17f'], '翠核母树 伊芙拉', [
      '第43次锚点实验失败。实验体请求我们不要重启他。',
      '伊芙拉生态穹顶原本用于治疗伤员，现在它拒绝承认死亡。',
      '塞蕾娜记录：别把我们叫怪物。我们只是没能及时死去。'
    ], [[5, '藤冠断裂，但森林仍在学习你的路线。'], [10, '我只是……不想让生命结束。']]],
  ['sun', 2, '第二章：白昼沙漠', '白昼沙漠', '赫里昂能源采集区', '炎阳协议', '能源与剥削',
    '炎阳协议把世界视为债务，把所有生命视为燃料。', '白昼沙漠没有夜晚。每一次移动，都会让镜阵重新聚焦。',
    ['#221b0a', '#47320d', '#ffd36a', '#f0b14a'], '太阳债主 赫里昂', [
      '阿维克记录：系统不会背叛人，只会执行人类不敢承认的欲望。',
      '赫里昂能源区把死亡后的灵素也计入产能。',
      '第99个锚点在反应炉边缘解体，日志被标记为可回收热量。'
    ], [[15, '狙击阵列离线，正午仍未结束。'], [20, '债务未清。世界仍在燃烧。']]],
  ['echo', 3, '第三章：回声海', '回声海', '墨涅摩斯记忆海', '回声协议', '记忆与身份',
    '回声协议保存一切，连玩家的逃避也不会放过。', '海面像黑色玻璃。你走过的路线，会先于你学会说谎。',
    ['#071f2f', '#0f4765', '#58d6ff', '#4fc3ff'], '记忆吞鲸 墨涅摩斯', [
      '伊莉娅：我们以为暂停死亡就是拯救生命。',
      '第七锚点仍在复制上一任自己的开火轨迹。',
      '你不是失忆，洛恩。你是在逃避。'
    ], [[25, '失败锚点沉入回声海，只留下你的旧弹道。'], [30, '你不是失忆，洛恩。你是在逃避。']]],
  ['gravity', 4, '第四章：断星山脉', '断星山脉', '阿特拉斯重力环', '重力协议', '秩序与代价',
    '重力协议维持秩序，也要求所有人接受秩序的代价。', '山脉正在向天空坠落。停下，先看清哪一边才是地面。',
    ['#181927', '#32344f', '#aeb8ff', '#a7b0ff'], '断层守门人 阿特拉斯', [
      '阿特拉斯判定：重启时间将释放全部未结算灾难。',
      '旧议长备份：自由就是每个人都拿着火把，说自己在寻找光。',
      '别把前进当成正义。前进只是选择承担后果。'
    ], [[35, '坠星双子分离，弹道恢复直线。'], [40, '你赢了。现在，证明前进不是另一种傲慢。']]],
  ['entropy', 5, '第五章：黑曜火山', '黑曜火山', '沃尔坎熵核炉', '熵核协议', '毁灭、重启与选择',
    '熵核协议知道所有系统都会坏掉，于是它决定提前焚尽一切。', '熵核炉正在等待你的脚步。移动越多，世界越接近结算。',
    ['#260b10', '#4c1014', '#ff654d', '#ff4b3e'], '熵炉执行官 沃尔坎', [
      '熵核协议记录：所有系统都会毁灭。锚点也一样。',
      '五枚协议密钥不是钥匙，是五种互相矛盾的遗言。',
      '时间开始流动，不是因为世界准备好了，而是因为有人愿意承担它。'
    ], [[45, '熵炉执行官跪倒，黑曜桥开始冷却。'], [50, '所有系统都会毁灭。你也一样。']]],
  ['null_regent', 6, '最终章：零点王座', '零点王座', '棱镜塔核心', '零点计划', '自由与静止',
    '零点王座正在等待最后一个能证明它错误的锚点。', '纯白空间展开。另一个洛恩正在王座上等待。',
    ['#141927', '#f1fff8', '#ffffff', '#d8f7ff'], '零点王座', [
      '你创造了静止核心。',
      '零点王座不是外来反派，是洛恩最冷酷的理性人格。',
      '它留下锚点，因为即使是它，也无法证明静止就是正确答案。'
    ], [[55, '现在告诉我，洛恩。你凭什么认为流动比静止更仁慈？']]]
];

export const CHAPTERS = Object.freeze(CHAPTER_ROWS.slice(0, 5).map(chapter));
export const FINAL_CHAPTER = Object.freeze(chapter(CHAPTER_ROWS[5]));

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

const BOSS_SPECS = Object.freeze(Object.fromEntries([
  [5, '藤冠猎手', 'rhythm_gatekeeper', 'rhythm_gatekeeper', '#31d17f', 'pressure_vines'],
  [10, '翠核母树 伊芙拉', 'forest_guardian_trial', 'forest_guardian', '#31d17f', 'life_afterimage'],
  [15, '日冕狙击阵列', 'rhythm_gatekeeper', 'solar_sniper_array', '#ffcd54', 'solar_sniper_lines'],
  [20, '太阳债主 赫里昂', 'theme_boss', 'helion', '#f0b14a', 'heat_debt'],
  [25, '第七锚点', 'time_combo_gate', 'seventh_anchor', '#58d6ff', 'anchor_echo'],
  [30, '记忆吞鲸 墨涅摩斯', 'theme_boss', 'mnemosyne', '#4fc3ff', 'memory_barrage'],
  [35, '坠星双子', 'time_combo_gate', 'fallen_star_twins', '#aeb8ff', 'gravity_split'],
  [40, '断层守门人 阿特拉斯', 'theme_boss', 'atlas_gatekeeper', '#a7b0ff', 'gravity_gate'],
  [45, '熵炉执行官 沃尔坎', 'rhythm_gatekeeper', 'vulcan_executor', '#ff654d', 'entropy_overload'],
  [50, '零点王座前哨', 'theme_boss', 'null_vanguard', '#ff4b3e', 'protocol_collapse'],
  [55, '零点王座', 'time_combo_gate', 'null_regent', '#f1fff8', 'null_regent']
].map(([level, name, archetype, visualId, color, timeRule]) => [level, { name, archetype, visualId, color, timeRule }])));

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
