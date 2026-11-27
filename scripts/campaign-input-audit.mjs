import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeQuickEngine } from '../tests/helpers/quick-play-harness.mjs';
import { getUpgradeQuote } from '../js/core/progression.js';
import { readCampaignSave } from '../js/game/campaign-save.js';
import { hostileAttackIntersectsRect } from '../js/game/hostile-attack-system.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const FRAME_MS = 1000 / 60;
const center = (entity) => ({ x: entity.x + (entity.width ?? 0) / 2, y: entity.y + (entity.height ?? 0) / 2 });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rounded = (value) => Math.round(value * 100) / 100;

// This is an input policy, not a solver or a substitute for a human playtest.
// It reads live positions and chooses the same bounded controls as the touch UI.
function chooseMovement(engine) {
  const origin = center(engine.player);
  const altar = engine.supplyAltars?.[2];
  if (altar) {
    const target = { x: altar.x - 50, y: altar.y + 38 };
    const gap = distance(origin, target);
    return gap < 5 ? { x: 0, y: 0 } : { x: (target.x - origin.x) / gap, y: (target.y - origin.y) / gap };
  }
  const foes = engine.getCombatTargets();
  const nearest = foes.reduce((best, foe) => !best || distance(origin, center(foe)) < distance(origin, center(best)) ? foe : best, null);
  const gem = engine.gemsOnMap.reduce((best, drop) => !best || distance(origin, center(drop)) < distance(origin, center(best)) ? drop : best, null);
  let best = { score: Infinity, x: 0, y: 0 };
  for (let direction = 0; direction < 16; direction += 1) {
    const x = Math.cos(direction * Math.PI / 8);
    const y = Math.sin(direction * Math.PI / 8);
    const next = { x: origin.x + x * engine.progression.speed * 0.25, y: origin.y + y * engine.progression.speed * 0.25 };
    if (next.x < 24 || next.x > 776 || next.y < 24 || next.y > 576) continue;
    let score = nearest ? Math.abs(distance(next, center(nearest)) - 210) * 0.4 : distance(next, { x: 400, y: 300 }) * 0.05;
    if (gem) score += distance(next, center(gem)) * 0.8;
    for (const foe of foes) score += Math.max(0, 140 - distance(next, center(foe))) ** 2 * 0.8;
    for (const projectile of engine.enemyProjectiles) {
      if (projectile.expired || projectile.removed || projectile.damageExhausted) continue;
      // Read actual live hazard geometry rather than treating a large zone as a point.
      // This oracle-assisted policy is explicitly not a human readability test.
      for (const fraction of [0.4, 1]) {
        const target = { x: origin.x + (next.x - origin.x) * fraction - engine.player.width / 2 - 4,
          y: origin.y + (next.y - origin.y) * fraction - engine.player.height / 2 - 4,
          width: engine.player.width + 8, height: engine.player.height + 8 };
        if (hostileAttackIntersectsRect(projectile, target)) score += 10000;
      }
      if (!Number.isFinite(projectile.x) || !Number.isFinite(projectile.y)) continue;
      const point = center(projectile);
      point.x += (projectile.vx ?? 0) * 0.15;
      point.y += (projectile.vy ?? 0) * 0.15;
      score += Math.max(0, 45 - distance(next, point)) ** 2 * 1.5;
    }
    if (score < best.score) best = { x, y, score };
  }
  return best;
}

function snapshot(engine, elapsedMs) {
  return {
    elapsedSeconds: rounded(elapsedMs / 1000), worldSeconds: rounded(engine.worldTimeMs / 1000),
    level: engine.level, runStage: engine.runStage, state: engine.state,
    hiddenStage: engine.hiddenTrialRun?.stage ?? null,
    health: rounded(engine.player.health), maxHealth: engine.player.maxHealth,
    position: { x: rounded(engine.player.x), y: rounded(engine.player.y) },
    shieldCharges: engine.player.shieldCharges, score: engine.score,
    enemies: engine.enemies.length, boss: engine.boss ? { name: engine.boss.name, health: rounded(engine.boss.health) } : null,
    weapon: engine.activeWeaponId, weaponLevel: engine.weaponLevels[engine.activeWeaponId],
    gems: { ...engine.gems }, upgradeDraft: engine.getUpgradeDraftState(),
    upgrades: Object.fromEntries(['speedLevel', 'bulletSizeLevel', 'shootingSpeedLevel', 'healthLevel', 'shieldLevel'].map((key) => [key, engine.progression[key]])),
    hiddenRift: { ...engine.hiddenRift }, death: engine.deathFeedback ?? null,
    checkpoint: engine.getCampaignSaveView(), attacks: engine.attackOrdinal
  };
}

function buyAvailableUpgrades(engine, events, elapsedMs) {
  const choices = ['weapon', 'health', 'shield', 'bulletSize', 'speed', 'shootingSpeed'];
  for (let purchase = 0; purchase < 12; purchase += 1) {
    const id = choices.find((candidate) => (candidate === 'weapon' || engine.upgradeDraftCharges > 0 && engine.upgradeDraft.includes(candidate))
      && getUpgradeQuote(engine.progression, engine.gems, candidate)?.affordable);
    if (!id) break;
    const quote = getUpgradeQuote(engine.progression, engine.gems, id);
    engine.performUpgrade(id);
    events.push({ type: 'upgrade', id, cost: quote.cost, currency: quote.gemType, fromLevel: quote.level, ...snapshot(engine, elapsedMs) });
  }
}

export function runCampaignInputAudit({ seed = 3501, maxSeconds = 1800, maxRetries = 3, onEvent = () => {} } = {}) {
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) throw new Error('seed must be a nonzero uint32');
  if (!Number.isFinite(maxSeconds) || maxSeconds <= 0 || maxSeconds > 14400) throw new Error('maxSeconds must be in (0, 14400]');
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 20) throw new Error('maxRetries must be in [0, 20]');
  let rng = seed >>> 0;
  const random = () => {
    rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5;
    return (rng >>> 0) / 0x100000000;
  };
  const previousRandom = Math.random;
  const previousRaf = globalThis.requestAnimationFrame;
  const previousFetch = globalThis.fetch;
  const unexpectedRequests = [];
  let elapsedMs = 0;
  let harness;
  Math.random = random;
  // Only presentation, network and frame scheduling are isolated; runFrame/update,
  // input, AI, attacks, damage, drops, growth, time and transitions stay real.
  globalThis.requestAnimationFrame = () => 0;
  globalThis.fetch = (...args) => {
    unexpectedRequests.push(String(args[0]));
    throw new Error('Network is forbidden in the campaign input audit');
  };
  try {
    harness = makeQuickEngine({ random, nowMonotonic: () => elapsedMs });
    const { engine, storage } = harness;
    engine.renderer.render = () => {};
    const events = [];
    const issues = [];
    const record = (type) => {
      const event = { type, ...snapshot(engine, elapsedMs) };
      events.push(event);
      onEvent(event);
    };
    engine.startCampaign('本机连续输入验收');
    record('start');
    let levelKey = `${engine.runStage}:${engine.level}:0`;
    let lastUpgradeAt = -Infinity;
    let movement = { x: 0, y: 0 };
    let terminal = 'time_limit';
    let retries = 0;
    const enteredLevels = [engine.level];
    for (let frame = 1; frame <= Math.ceil(maxSeconds * 1000 / FRAME_MS); frame += 1) {
      elapsedMs = frame * FRAME_MS;
      if (engine.state === 'gameover') {
        record('death');
        if (retries >= maxRetries || engine.runStage !== 'campaign') { terminal = 'death'; break; }
        const saved = readCampaignSave(storage).checkpoint;
        if (!saved || engine.restart() !== true) { issues.push('Could not retry the earned campaign checkpoint'); terminal = 'flow_error'; break; }
        retries += 1;
        const maxHealth = 100 + (saved.upgradeLevels.health - 1) * 20;
        const retryHealth = Math.max(saved.health, maxHealth * 0.5);
        if (engine.level !== saved.level || engine.player.maxHealth !== maxHealth
          || engine.player.health !== retryHealth || engine.progression.health !== retryHealth
          || readCampaignSave(storage).checkpoint?.health !== saved.health || engine.score !== saved.score
          || engine.activeWeaponId !== saved.activeWeaponId || JSON.stringify(engine.gems) !== JSON.stringify(saved.gems)
          || engine.leaderboardRunStatus !== 'checkpoint') {
          issues.push('Checkpoint retry did not preserve the earned entrance with death-only recovery or remained ranked'); terminal = 'flow_error'; break;
        }
        record('checkpoint_retry');
      }
      if (engine.state === 'finale') {
        record('finale');
        if (engine.runStage === 'campaign_victory' && engine.isHiddenTrialUnlocked()) {
          if (!engine.enterHiddenTrial()) { issues.push('Unlocked hidden trial could not start'); terminal = 'flow_error'; break; }
        } else { terminal = engine.runStage; break; }
      }
      if (engine.lootRevealOpen) { record('loot_reveal'); engine.dismissLootReveal(); }
      if (engine.timeRelicChoiceOpen) {
        if (!engine.chooseTimeRelic(engine.timeRelicDraft[0])) {
          issues.push('Time relic draft could not be confirmed'); terminal = 'flow_error'; break;
        }
        record('time_relic');
      }
      if (engine.firstUpgradeGuideOpen || elapsedMs - lastUpgradeAt >= 1000
        && ['weapon', ...(engine.upgradeDraftCharges > 0 ? engine.upgradeDraft : [])].some((id) => getUpgradeQuote(engine.progression, engine.gems, id)?.affordable)) {
        const wasGuide = engine.firstUpgradeGuideOpen;
        engine.openUpgrade();
        buyAvailableUpgrades(engine, events, elapsedMs);
        engine.closeUpgrade();
        if (wasGuide) record('first_upgrade_confirmed');
        lastUpgradeAt = elapsedMs;
      }
      if (frame % 6 === 1) movement = chooseMovement(engine);
      engine.input.setVirtualMovement(movement.x, movement.y);
      // Use the real cycle button to keep this ranged policy on its original weapon.
      // The pickup, unlock, reveal and saved weapon levels are still left intact.
      engine.input.setVirtualButton('KeyQ', engine.activeWeaponId !== 'basic_knife' && !engine.input.isDown('KeyQ'));
      engine.input.setVirtualButton('KeyE', !engine.player.dualWield && !engine.input.isDown('KeyE'));
      engine.input.setVirtualButton('KeyR', engine.getCombatTargets().some((foe) => distance(center(engine.player), center(foe)) < 380)
        && engine.worldTimeMs >= engine.skillReadyAt && !engine.input.isDown('KeyR'));
      const supplyAltar = engine.supplyAltars?.[2];
      const choosingSupply = Boolean(supplyAltar);
      const supplyAligned = supplyAltar && distance(center(engine.player), { x: supplyAltar.x - 50, y: supplyAltar.y + 38 }) < 12;
      engine.input.setVirtualButton('Space', supplyAltar ? supplyAligned && frame % 15 === 0 : true);
      engine.runFrame(elapsedMs);
      if (choosingSupply && engine.supplyAltars.length === 0) record('supply_choice');
      const key = `${engine.runStage}:${engine.level}:${engine.hiddenTrialRun?.stage ?? 0}`;
      if (key !== levelKey) {
        if (engine.runStage === 'campaign') {
          if (engine.level !== enteredLevels.at(-1) + 1) issues.push(`Skipped campaign level: ${enteredLevels.at(-1)} -> ${engine.level}`);
          enteredLevels.push(engine.level);
          const saved = readCampaignSave(storage);
          if (saved.error || saved.checkpoint?.level !== engine.level) issues.push(`Checkpoint missing at level ${engine.level}`);
        }
        record('transition'); levelKey = key;
      }
      if (![engine.player.x, engine.player.y, engine.player.health, engine.score, engine.worldTimeMs].every(Number.isFinite)) issues.push('Non-finite runtime state');
      if (engine.player.x < 0 || engine.player.y < 0 || engine.player.x + engine.player.width > 800 || engine.player.y + engine.player.height > 600) issues.push('Player outside world');
      if (Object.values(engine.gems).some((amount) => !Number.isFinite(amount) || amount < 0)) issues.push('Invalid gem balance');
      if (issues.length > 0) { terminal = 'invariant_failure'; record('invariant_failure'); break; }
    }
    return {
      schemaVersion: 1, kind: 'headless-input-diagnostic', seed, frameMs: FRAME_MS, maxSeconds, maxRetries, retries,
      policy: 'oracle-assisted bounded movement reading live collision geometry; hold fire in combat; move to and deliberately tap the guard altar in supply rooms; Q returns to the initial ranged weapon; E renews expired dual wield; R uses the real skill cooldown with nearby enemies; buy affordable upgrades; confirm reveals and enter an unlocked hidden trial',
      boundary: 'Fresh in-memory profile; real runFrame and combat. No injected level, health, invulnerability, currency, unlocks, enemy removal, direct damage, cooldowns or time scaling. Death may retry the actual earned checkpoint through restart, including the built-in death-only 50% maximum-health floor and brief entrance protection; the saved entrance health is unchanged. Rendering/audio/network are isolated; clock and controls are scripted. Not a browser/human test, difficulty benchmark or an uninterrupted run; a death/time limit never proves full campaign completion.',
      terminal, enteredLevels, completedCampaign: engine.profile.campaign.completions > 0,
      completedHiddenTrial: engine.profile.hiddenTrial.clears > 0,
      final: snapshot(engine, elapsedMs), savedCheckpoint: readCampaignSave(storage).checkpoint,
      issues, unexpectedRequests, events
    };
  } finally {
    harness?.engine.input.destroy();
    Math.random = previousRandom;
    if (previousRaf === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = previousRaf;
    globalThis.fetch = previousFetch;
  }
}

async function hashRuntime(directory = resolve(ROOT, 'js')) {
  const hash = createHash('sha256');
  const files = [];
  async function visit(path) {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = resolve(path, entry.name);
      if (entry.isDirectory()) await visit(child);
      else if (entry.name.endsWith('.js')) files.push(child);
    }
  }
  await visit(directory);
  for (const path of files) hash.update(path.slice(directory.length).replaceAll('\\', '/')).update('\0').update(await readFile(path)).update('\0');
  return { algorithm: 'sha256-path-and-content', files: files.length, digest: hash.digest('hex') };
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log('node scripts/campaign-input-audit.mjs [--seed 3501] [--max-seconds 1800] [--max-retries 3] [--output output/campaign-input/report.json]\nLocal diagnostic only. Death/time-limit is INCOMPLETE, not a pass or proof of unfairness. Retries use only the actual earned checkpoint.');
    return;
  }
  const argument = (name, fallback) => {
    const index = process.argv.indexOf(name);
    return index === -1 ? fallback : process.argv[index + 1];
  };
  const output = resolve(ROOT, argument('--output', 'output/campaign-input/report.json'));
  const result = runCampaignInputAudit({ seed: Number(argument('--seed', 3501)), maxSeconds: Number(argument('--max-seconds', 1800)), maxRetries: Number(argument('--max-retries', 3)),
    onEvent: (event) => console.log(JSON.stringify({ event: event.type, level: event.level, hiddenStage: event.hiddenStage, seconds: event.elapsedSeconds, health: event.health, score: event.score })) });
  result.runtime = await hashRuntime();
  result.auditSha256 = createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ output, terminal: result.terminal, completedCampaign: result.completedCampaign, completedHiddenTrial: result.completedHiddenTrial, issues: result.issues, unexpectedRequests: result.unexpectedRequests }));
  process.exitCode = result.issues.length || result.unexpectedRequests.length ? 1 : result.completedCampaign && result.completedHiddenTrial ? 0 : 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
