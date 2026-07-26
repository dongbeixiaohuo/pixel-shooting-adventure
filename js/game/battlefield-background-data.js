import { getBossEcosystemForLevel, getEcosystemStage } from './boss-ecosystem-data.js';

const THORN_COURT_STAGES = Object.freeze([
  defineStage(1, 'hunting_threshold', 'assets/backgrounds/thorn-court-stage-1.png', {
    ambientCount: 5,
    sapIntensity: 0.12,
    accent: '#4ccf8a'
  }),
  defineStage(2, 'thorn_fence', 'assets/backgrounds/thorn-court-stage-2.png', {
    ambientCount: 7,
    sapIntensity: 0.2,
    accent: '#65e7a0'
  }),
  defineStage(3, 'spore_nursery', 'assets/backgrounds/thorn-court-stage-3.png', {
    ambientCount: 9,
    sapIntensity: 0.34,
    accent: '#7dff9b'
  }),
  defineStage(4, 'crown_approach', 'assets/backgrounds/thorn-court-stage-4.png', {
    ambientCount: 11,
    sapIntensity: 0.48,
    accent: '#ffcd54'
  }),
  defineStage(5, 'crown_hunting_ring', 'assets/backgrounds/thorn-court-stage-5.png', {
    ambientCount: 12,
    sapIntensity: 0.6,
    accent: '#ffcd54',
    bossArena: true
  })
]);

export const BATTLEFIELD_BACKGROUND_KITS = Object.freeze({
  thorn_court: Object.freeze({
    ecosystemId: 'thorn_court',
    name: '藤冠狩庭',
    stages: THORN_COURT_STAGES
  })
});

export function getBattlefieldBackground(level) {
  const ecosystem = getBossEcosystemForLevel(level);
  const kit = BATTLEFIELD_BACKGROUND_KITS[ecosystem.id];
  if (!kit) return null;
  return kit.stages[getEcosystemStage(level) - 1] ?? null;
}

export function getBackgroundAnimation(scene, worldTimeMs, bossPhase = 1) {
  const time = Math.max(0, Number(worldTimeMs) || 0);
  const pulse = 0.78 + Math.sin(time / 420) * 0.22;
  const animation = {
    sporeOffsetX: Math.round(Math.sin(time / 760) * 5),
    sporeOffsetY: Math.floor((time / 72) % 48),
    vineSway: Number(Math.sin(time / 540).toFixed(4)),
    sapPulse: Number((scene.sapIntensity * pulse).toFixed(4)),
    leafFrame: Math.floor(time / 180) % 6,
    arenaInfluence: 0
  };

  if (scene.bossArena) {
    const phase = Math.max(1, Math.min(3, Math.floor(Number(bossPhase) || 1)));
    animation.arenaInfluence = Number(((0.26 + phase * 0.16) * pulse).toFixed(4));
  }

  return Object.freeze(animation);
}

function defineStage(stage, id, asset, options) {
  return Object.freeze({
    ecosystemId: 'thorn_court',
    stage,
    id,
    asset,
    ambientCount: options.ambientCount,
    sapIntensity: options.sapIntensity,
    accent: options.accent,
    bossArena: options.bossArena ?? false
  });
}
