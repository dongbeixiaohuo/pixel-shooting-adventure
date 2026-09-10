import { buildEncounter, createEnemy } from './encounter-system.js';
import { createChallengeRandom } from './daily-challenge.js';

export const QUICK_PROGRESS_KEY = 'prism-era-quick-play-v1';
export const QUICK_STAGE_LEVELS = Object.freeze([1, 2, 3, 5]);
export const QUICK_WAVES = Object.freeze([
  Object.freeze({ type: 'thorn_hound', profileId: 'quick_dodge', packs: Object.freeze([1, 2, 3, 4]), hint: '实心冲刺不能挡：停下看线，再向侧面让开。' }),
  Object.freeze({ type: 'vine_duelist', profileId: 'quick_parry', packs: Object.freeze([1, 2, 3, 4]), hint: '空心弹可以挡：投刃迎击，也可以侧移躲开。' }),
  Object.freeze({ type: 'spore_chanter', profileId: 'quick_reposition', packs: Object.freeze([1, 1, 2, 2]), hint: '弹墙不能挡：先找到缺口，再穿过安全通道。' })
]);
export const QUICK_UPGRADES = Object.freeze([
  Object.freeze({ id: 'power', title: '刀光更狠', description: '投射刃伤害 +30%，更快击破单个敌人。' }),
  Object.freeze({ id: 'pierce', title: '一刃穿行', description: '穿透 +1、刀刃大小 +10%，清理成排敌人。' }),
  Object.freeze({ id: 'vitality', title: '多一点余裕', description: '生命上限 +30，并额外恢复 30 生命。' })
]);

export function createQuickRun(challenge = null) {
  return { stage: 1, pack: 0, activeMs: 0, awaitingChoice: false, choices: [], challenge };
}

export function buildQuickEncounter(stage, pack = 0, player = { x: 96, y: 290, width: 24, height: 24 }, challenge = null) {
  const level = QUICK_STAGE_LEVELS[stage - 1];
  if (!level) throw new RangeError('Unknown quick stage');
  const encounter = buildEncounter({ level, mode: 'normal' });
  const wave = QUICK_WAVES[stage - 1];
  if (wave && !Number.isInteger(wave.packs[pack])) throw new RangeError('Unknown quick pack');
  const random = challenge ? createChallengeRandom(challenge, stage, pack) : Math.random;
  const laneOffset = challenge ? Math.floor(random() * 6) : 0;
  encounter.enemies = wave ? Array.from({ length: wave.packs[pack] }, (_, index) => {
    const enemy = createEnemy(wave.type, { level, index, theme: encounter.theme, random });
    if (challenge) enemy.id = `${challenge.ruleVersion}:${challenge.day}:${stage}:${pack}:${index}`;
    // Rotate approach lanes between packs, but never spawn on top of a moving player.
    const anchors = [[64, 72], [700, 72], [700, 492], [64, 492], [370, 64], [370, 500]];
    const px = player.x + (player.width ?? 24) / 2;
    const py = player.y + (player.height ?? 24) / 2;
    const safe = anchors.filter(([x, y]) => Math.hypot(x + enemy.width / 2 - px, y + enemy.height / 2 - py) >= 250);
    const [x, y] = safe[(pack + index + laneOffset) % safe.length];
    enemy.x = x;
    enemy.y = y;
    enemy.attackProfileId = wave.profileId;
    enemy.attackInitialDelayMs = 800 + index * 500;
    enemy.familyAbilityEnabled = false;
    // The wall lesson has no healing support loop or unintroduced secondary attack.
    if (stage === 3) enemy.behaviorType = 'hazard';
    return enemy;
  }) : [];
  if (encounter.boss) {
    if (challenge) encounter.boss.id = `${challenge.ruleVersion}:${challenge.day}:boss`;
    encounter.boss.x = 650;
    encounter.boss.attackProfileId = 'quick_boss';
    encounter.boss.attackInitialDelayMs = 800;
  }
  return encounter;
}

export function getQuickStageProgress(run) {
  const wave = QUICK_WAVES[run.stage - 1];
  return {
    pack: run.pack + 1, totalPacks: wave?.packs.length ?? 1,
    hint: wave?.hint ?? '空心弹投刃挡；实心线侧移；弹墙找缺口。'
  };
}

export function applyQuickUpgrade(id, progression, player) {
  if (!QUICK_UPGRADES.some((choice) => choice.id === id)) return false;
  if (id === 'power') progression.bladeDamageMultiplier += 0.3;
  if (id === 'pierce') {
    progression.bladePierceBonus += 1;
    progression.bladeSizeMultiplier += 0.1;
  }
  if (id === 'vitality') {
    progression.maxHealth += 30;
    player.maxHealth = progression.maxHealth;
    player.health += 30;
  }
  player.health = Math.min(player.maxHealth, player.health + 20);
  progression.health = player.health;
  return true;
}

export function readQuickProgress(storage) {
  let raw;
  try { raw = JSON.parse(storage?.getItem(QUICK_PROGRESS_KEY) ?? 'null'); } catch { /* Storage is optional. */ }
  const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  return {
    bestScore: count(raw?.bestScore), runs: count(raw?.runs),
    completions: count(raw?.completions), tutorialComplete: raw?.tutorialComplete === true
  };
}

export function saveQuickProgress(storage, progress) {
  try {
    if (!storage?.setItem) return false;
    storage.setItem(QUICK_PROGRESS_KEY, JSON.stringify(progress));
    return true;
  } catch { return false; }
}
