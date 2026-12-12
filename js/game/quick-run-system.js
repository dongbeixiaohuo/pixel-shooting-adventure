import { buildEncounter, createEnemy } from './encounter-system.js';
import { createChallengeRandom } from './daily-challenge.js';
import { QUICK_THORN_HOUND_VISUAL_ID } from './character-animation-data.js';
import { createTimebreak } from './timebreak.js';
import { rollRandom } from './quick-rush.js';

export const QUICK_PROGRESS_KEY = 'prism-era-quick-play-v1';
export const QUICK_STAGE_LEVELS = Object.freeze([1, 2, 3, 5]);
export const AWAKEN_AT = 0.75;
export const QUICK_GUARDIANS = [
  { visualId: 'null_regent', name: '星庭执政官', color: '#b799ff',
    signature: 'memory_tide_final', moveName: '逆时星潮', advice: '离开刚才的停步点，留意折返弹。' },
  { visualId: 'solar_sniper_array', name: '日冕之眼', color: '#ffba58',
    signature: 'rotating_grid', moveName: '日冕回旋', advice: '避开扫光，移入扇形缺口。' },
  { visualId: 'seventh_anchor', name: '潮汐星锚', color: '#30e5ed',
    signature: 'delayed_replay', moveName: '双重浪涌', advice: '投刃挡第一波，再侧移躲第二波。' }
];
export const QUICK_WAVES = Object.freeze([
  Object.freeze({ type: 'thorn_hound', profileId: 'quick_dodge', packs: Object.freeze([1, 2, 3, 4]), hint: '猎犬压低身子时留意它的朝向，向侧面让开扑击。' }),
  Object.freeze({ type: 'vine_duelist', profileId: 'quick_parry', packs: Object.freeze([1, 2, 3, 4]), hint: '空心弹可以挡：投刃迎击，也可以侧移躲开。' }),
  Object.freeze({ type: 'spore_chanter', profileId: 'quick_reposition', packs: Object.freeze([1, 1, 2, 2]), hint: '弹墙不能挡：先找到缺口，再穿过安全通道。' })
]);
export const QUICK_UPGRADES = Object.freeze([
  Object.freeze({ id: 'power', title: '刀光更狠', description: '投射刃伤害 +30%，更快击破单个敌人。' }),
  Object.freeze({ id: 'pierce', title: '一刃穿行', description: '穿透 +1、刀刃大小 +10%，清理成排敌人。' }),
  Object.freeze({ id: 'vitality', title: '多一点余裕', description: '生命上限 +30，并额外恢复 30 生命。' })
]);

export function guardianSignatureActive(boss) {
  return boss?.trial != null && boss.phase === 2 && (boss.attackState?.phaseTransitionMs > 0
    || boss.attackState?.patternId === boss.signature);
}

export function createQuickRun(challenge = null, options = {}) {
  return { stage: 1, pack: 0, activeMs: 0, awaitingChoice: false, choices: [], challenge,
    combatPacing: !challenge && options.combatPacing === true,
    formation: options.formation ?? 0, breaker: challenge ? null : createTimebreak() };
}

// Pick the closest unused safe anchor for each point of a fan, pincer or spiral.
// The regular spacing keeps the silhouettes separate even if the player hugs a corner.
function getCombatFormation(player, count, pack, stage, variation = 0) {
  const px = player.x + (player.width ?? 24) / 2;
  const py = player.y + (player.height ?? 24) / 2;
  const safe = [];
  for (let y = 84; y <= 516; y += 72) {
    for (let x = 70; x <= 730; x += 66) {
      if (Math.hypot(x - px, y - py) >= 250) safe.push([x, y]);
    }
  }
  const turn = (stage + variation) % 2 ? 1 : -1;
  const facing = Math.atan2(300 - py, 400 - px) + Math.sin(variation + stage * pack) * 0.6;
  return Array.from({ length: count }, (_, i) => {
    const angle = facing + turn * [i * 0.32 - 0.48, i % 2 * 2.6 + Math.floor(i / 2) * 0.26 - 1.5,
      i * 1.95, Math.floor(i / 2) * 1.57 + i % 2 * 0.26][pack];
    const radius = (i % 3 === 1 ? 370 : 285) + stage * 8;
    const x = px + Math.cos(angle) * radius, y = py + Math.sin(angle) * radius;
    const cost = ([ax, ay]) => (ax - x) ** 2 + (ay - y) ** 2;
    const anchor = safe.reduce((a, b) => cost(a) <= cost(b) ? a : b);
    return safe.splice(safe.indexOf(anchor), 1)[0];
  });
}

export function buildQuickEncounter(stage, pack = 0, player = { x: 96, y: 290, width: 24, height: 24 }, challenge = null, options = {}) {
  const level = QUICK_STAGE_LEVELS[stage - 1];
  if (!level) throw new RangeError('Unknown quick stage');
  const encounter = buildEncounter({ level, mode: 'normal' });
  const wave = QUICK_WAVES[stage - 1];
  if (wave && !Number.isInteger(wave.packs[pack])) throw new RangeError('Unknown quick pack');
  const random = challenge ? createChallengeRandom(challenge, stage, pack)
    : options.breaker?.rush ? rollRandom(options.breaker.rush, stage, pack) : Math.random;
  const laneOffset = challenge ? Math.floor(random() * 6) : 0;
  const combatPacing = !challenge && options.combatPacing === true;
  const count = combatPacing ? [4, 6, 7, 8][pack] : wave?.packs[pack];
  const threatCount = pack < 2 ? 1 : 2;
  const formation = wave && !challenge ? getCombatFormation(player, count, pack, stage, options.formation) : null;
  encounter.enemies = wave ? Array.from({ length: count }, (_, index) => {
    const enemy = createEnemy(wave.type, { level, index, theme: encounter.theme, random });
    if (!challenge && stage === 1) enemy.visualId = QUICK_THORN_HOUND_VISUAL_ID;
    if (challenge) {
      // Keep the versioned daily lanes and seeded selection stable.
      enemy.id = `${challenge.ruleVersion}:${challenge.day}:${stage}:${pack}:${index}`;
      const anchors = [[64, 72], [700, 72], [700, 492], [64, 492], [370, 64], [370, 500]];
      const px = player.x + (player.width ?? 24) / 2;
      const py = player.y + (player.height ?? 24) / 2;
      const safe = anchors.filter(([x, y]) => Math.hypot(x + enemy.width / 2 - px, y + enemy.height / 2 - py) >= 250);
      [enemy.x, enemy.y] = safe[(pack + index + laneOffset) % safe.length];
    }
    if (combatPacing) {
      enemy.quickFodder = index < count - threatCount;
      if (enemy.quickFodder) {
        if (stage === 1) enemy.visualScale = 0.65;
        enemy.health = enemy.maxHealth = Math.max(1, Math.floor(enemy.maxHealth * 0.35));
        enemy.width = Math.round(enemy.width * 0.8);
        enemy.height = Math.round(enemy.height * 0.8);
      }
    }
    if (formation) {
      const [cx, cy] = formation[index];
      enemy.x = cx - enemy.width / 2;
      enemy.y = cy - enemy.height / 2;
    }
    enemy.attackProfileId = wave.profileId;
    const grace = stage === 1 && pack < 2 ? 520 : 0;
    enemy.attackInitialDelayMs = !combatPacing ? 800 + index * 500
      : grace + (enemy.quickFodder ? 950 + index * 390 : 240 + (index + threatCount - count) * 680);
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
    if (!challenge && !combatPacing) {
      encounter.boss.attackInitialDelayMs = 180;
      encounter.boss.intro = true;
    }
    if (combatPacing) {
      const trial = (options.formation ?? 0) % QUICK_GUARDIANS.length;
      Object.assign(encounter.boss, QUICK_GUARDIANS[trial], { trial, awakenAt: AWAKEN_AT, attackInitialDelayMs: 100,
        shieldActive: true, shieldDamageReduction: 0.62 });
    }
  }
  return encounter;
}

export function getQuickStageProgress(run) {
  const wave = QUICK_WAVES[run.stage - 1];
  const hint = wave?.hint ?? '空心弹投刃挡；实心线侧移；弹墙找缺口。';
  return {
    pack: run.pack + 1, totalPacks: wave?.packs.length ?? 1,
    hint: wave && !run.challenge && run.combatPacing === true ? `清场→威胁→收尾。${hint}` : hint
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
    completions: count(raw?.completions), tutorialComplete: raw?.tutorialComplete === true,
    seals: QUICK_GUARDIANS.map(g => g.visualId).filter(id => Array.isArray(raw?.seals) && raw.seals.includes(id))
  };
}

export function saveQuickProgress(storage, progress) {
  try {
    if (!storage?.setItem) return false;
    storage.setItem(QUICK_PROGRESS_KEY, JSON.stringify(progress));
    return true;
  } catch { return false; }
}
