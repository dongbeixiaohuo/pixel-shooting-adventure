import { createBoss, createEnemy } from './encounter-system.js';
import { getBossEcosystemForLevel } from './boss-ecosystem-data.js';

export const CAMPAIGN_FINAL_LEVEL = 55;
export const CAMPAIGN_COMPLETION_SCORE_BONUS = 2500;
export const HIDDEN_TRIAL_STAGE_COUNT = 3;
export const HIDDEN_TRIAL_SCORE_BONUS = 5000;

export const HIDDEN_TRIAL_RARE_REWARD_IDS = Object.freeze([
  'void_repeater',
  'thunder_bow',
  'chrono_cannon',
  'singularity_lotus',
  'prism_beam',
  'spirit_bell',
  'corrosive_hex'
]);

export const HIDDEN_TRIAL_THEME = Object.freeze({
  name: '镜外裂隙',
  chapterName: '隐藏试炼：镜外裂隙',
  region: '零点王座背面',
  protocol: '镜像协议',
  thesis: '用自己的路径审判自己',
  summary: '裂隙会复写玩家走过的位置，并把此前的协议重新组合。',
  backgroundA: '#090b16',
  backgroundB: '#241335',
  grid: '#f07cff',
  enemyColor: '#e2b5ff',
  boss: '裂隙锚点 洛恩'
});

export const HIDDEN_TRIAL_CHAPTER = Object.freeze({
  id: 'hidden_trial',
  order: 7,
  levelStart: CAMPAIGN_FINAL_LEVEL,
  levelEnd: CAMPAIGN_FINAL_LEVEL,
  name: HIDDEN_TRIAL_THEME.chapterName,
  shortName: HIDDEN_TRIAL_THEME.name,
  region: HIDDEN_TRIAL_THEME.region,
  protocol: HIDDEN_TRIAL_THEME.protocol,
  thesis: HIDDEN_TRIAL_THEME.thesis,
  summary: HIDDEN_TRIAL_THEME.summary,
  boss: HIDDEN_TRIAL_THEME.boss,
  colors: {
    backgroundA: HIDDEN_TRIAL_THEME.backgroundA,
    backgroundB: HIDDEN_TRIAL_THEME.backgroundB,
    grid: HIDDEN_TRIAL_THEME.grid,
    enemyColor: HIDDEN_TRIAL_THEME.enemyColor
  }
});

const HIDDEN_TRIAL_STAGES = Object.freeze([
  Object.freeze({
    id: 'echo-gauntlet',
    title: '第一试炼：旧路回声',
    message: '裂隙正在复写五大协议。不要返回刚才的安全点。',
    enemyHealthMultiplier: 1.08,
    enemyDamageMultiplier: 1.06,
    enemies: Object.freeze([
      'vine_duelist',
      'sunline_acolyte',
      'anchor_skater',
      'northstar_raider',
      'slag_runner',
      'protocol_seer'
    ])
  }),
  Object.freeze({
    id: 'protocol-crossfire',
    title: '第二试炼：协议合围',
    message: '守御、回声与熵流同时上线。先拆掉支援，再穿过火线。',
    enemyHealthMultiplier: 1.14,
    enemyDamageMultiplier: 1.1,
    enemies: Object.freeze([
      'bark_colossus',
      'heat_auditor',
      'echo_lancer',
      'archive_maw',
      'gate_bastion',
      'furnace_mender',
      'protocol_warden',
      'protocol_rewriter',
      'whiteout_mimic'
    ])
  }),
  Object.freeze({
    id: 'mirror-anchor',
    title: '最终试炼：镜中锚点',
    message: '另一个洛恩接管时间。它会向你现在和曾经停留的位置同时开火。',
    enemyHealthMultiplier: 1.1,
    enemyDamageMultiplier: 1.08,
    enemies: Object.freeze([
      'zero_cantor',
      'whiteout_mimic',
      'null_knight'
    ]),
    boss: true
  })
]);

export function calculateHiddenTrialStake(score) {
  const normalizedScore = Math.max(0, Math.floor(Number(score) || 0));
  return Math.min(2000, Math.floor(normalizedScore * 0.1));
}

export function buildHiddenTrialStage(stage) {
  const normalizedStage = Math.min(
    HIDDEN_TRIAL_STAGE_COUNT,
    Math.max(1, Math.floor(Number(stage) || 1))
  );
  const spec = HIDDEN_TRIAL_STAGES[normalizedStage - 1];
  const enemies = spec.enemies.map((typeId, index) => {
    const enemy = createEnemy(typeId, {
      level: CAMPAIGN_FINAL_LEVEL,
      index,
      theme: HIDDEN_TRIAL_THEME,
      encounterRule: 'null_pressure'
    });
    const maxHealth = Math.round(enemy.maxHealth * spec.enemyHealthMultiplier);
    enemy.health = maxHealth;
    enemy.maxHealth = maxHealth;
    enemy.damage = Math.max(1, Math.round(enemy.damage * spec.enemyDamageMultiplier));
    enemy.rank = index % 3 === 0 ? 'elite' : enemy.rank;
    enemy.familyAbilityEnabled = true;
    enemy.hiddenTrial = true;
    enemy.trialStage = normalizedStage;
    return enemy;
  });

  return {
    id: spec.id,
    stage: normalizedStage,
    stageCount: HIDDEN_TRIAL_STAGE_COUNT,
    title: spec.title,
    message: spec.message,
    theme: HIDDEN_TRIAL_THEME,
    enemies,
    boss: spec.boss ? createHiddenTrialBoss() : null
  };
}

function createHiddenTrialBoss() {
  const boss = createBoss({
    level: CAMPAIGN_FINAL_LEVEL,
    theme: HIDDEN_TRIAL_THEME,
    ecosystem: getBossEcosystemForLevel(CAMPAIGN_FINAL_LEVEL),
    spec: {
      name: '裂隙锚点 洛恩',
      archetype: 'time_combo_gate',
      visualId: 'seventh_anchor',
      color: '#f07cff',
      timeRule: 'rift_trial'
    }
  });
  boss.health = 2800;
  boss.maxHealth = 2800;
  boss.damage = 32;
  boss.fireCooldownMs = 780;
  boss.summonCooldownMs = Infinity;
  boss.hiddenTrial = true;
  boss.attackProfileId = 'rift_trial_anchor';
  boss.trialStage = HIDDEN_TRIAL_STAGE_COUNT;
  return boss;
}
