import { clamp } from '../core/math.js';
import { ATTACK_SIGNATURE_ORDER } from '../core/weapon-effect-profiles.js';
import { drawCombatStrike } from './combat-feedback.js';

const WHITE = '#f7fbff';
const INK = '#071018';

export const PROJECTILE_DRAWERS = new Map([
  ['rune_blade', drawRecallBlade],
  ['prism_crescent', drawPrismCrescent],
  ['sun_lance', drawSunLance],
  ['echo_saw', drawFlyingSprite],
  ['fang_pellet', drawFlyingSprite],
  ['pulse_bolt', drawFlyingSprite],
  ['void_shard', drawFlyingSprite],
  ['thunder_arrow', drawFlyingSprite],
  ['chrono_shell', drawFlyingSprite],
  ['lotus_petal', drawFlyingSprite],
  ['meteor', drawFlyingSprite],
  ['prism_beam', drawPrismBeam],
  ['rune_zone', drawRuneZone],
  ['spirit', drawFlyingSprite],
  ['spirit_bolt', drawSpiritBolt],
  ['hex_bottle', drawFlyingSprite]
]);

const EFFECT_DRAWERS = new Map([
  ['combat_strike', drawCombatStrike],
  ['counter_release', drawCombatStrike],
  ['weapon_hit', drawWeaponHit],
  ['slow', (ctx, effect) => drawRing(ctx, effect.x, effect.y, effect.radius ?? 24, '#b56cff', 2, 0.7)],
  ['pull', drawSingularity],
  ['blast', (ctx, effect) => drawRadialBurst(ctx, effect, '#f05c8a', 12)],
  ['flare', drawFlare],
  ['zone', (ctx, effect) => drawGlyphRing(ctx, effect, effect.color ?? '#7dff9b')],
  ['curse', drawCurseSigil],
  ['charge_ring', drawChargeRing],
  ['charge_threshold', drawChargeThreshold],
  ['windup_marker', drawWindupMarker],
  ['release_signature', drawReleaseSignature],
  ['rune_cross', (ctx, effect) => drawCrossBurst(ctx, effect, '#5ee7ff')],
  ['mirror_slash', drawMirrorSlash],
  ['sun_endpoint', (ctx, effect) => drawRadialBurst(ctx, effect, '#ffb84a', 10)],
  ['echo_cut', drawEchoCut],
  ['bite', drawBite],
  ['cross_pulse', (ctx, effect) => drawCrossBurst(ctx, effect, '#49a7ff')],
  ['void_rift', drawVoidRift],
  ['chain', drawChain],
  ['lightning_mark', drawLightningMark],
  ['chrono_hitstop', drawChronoHitstop],
  ['rewind_echo', drawRewindEcho],
  ['singularity', drawSingularity],
  ['lotus_collapse', (ctx, effect) => drawRadialBurst(ctx, effect, WHITE, 12)],
  ['star_marker', drawStarMarker],
  ['starburst', (ctx, effect) => drawRadialBurst(ctx, effect, '#9cf7ff', 8)],
  ['prism_afterimage', drawPrismAfterimage],
  ['codex_pages', drawCodexPages],
  ['codex_collapse', (ctx, effect) => drawGlyphRing(ctx, effect, '#7dff9b')],
  ['bell_wave', drawBellWave],
  ['spirit_muzzle', (ctx, effect) => drawRadialBurst(ctx, effect, '#d9e2f1', 5)],
  ['spirit_return', drawSpiritReturn],
  ['corrosive_pool', drawCorrosivePool],
  ['curse_sigil', drawCurseSigil],
  ['curse_shatter', (ctx, effect) => drawRadialBurst(ctx, effect, '#a8ff5a', 6)],
  ['toxic_drip', drawToxicDrip],
  ['corrosive_mist', drawCorrosiveMist]
]);

export function drawWeaponProjectile(ctx, projectile, options = {}) {
  if (projectile.hiddenProjectile) {
    return true;
  }

  const drawer = PROJECTILE_DRAWERS.get(projectile.visualType);
  if (!drawer) {
    if (options.strict) {
      throw new Error(`Unknown projectile visual: ${projectile.visualType}`);
    }
    drawDiagnosticProjectile(ctx, projectile);
    return false;
  }

  drawProjectileTrail(ctx, projectile, projectile.recalling === true, options.reducedEffects);
  drawer(ctx, projectile, options);
  return true;
}

const QUICK_BLADE = [[-3,-3],[-6,-10],[-4,-17],[2,-22],[11,-23],[7,-20],[5,-20],[5,-18],[2,-18],[-1,-13],[0,-8],[4,-2]];
const QUICK_EDGE = [[-5,-12],[-3,-17],[2,-21],[7,-22],[2,-19],[-2,-12]];
const QUICK_SPINE = [[-4,-5],[-5,-10],[0,-17],[-1,-11],[4,-3]];

function drawRecallBlade(ctx, projectile, options = {}) {
  withProjectileTransform(ctx, projectile, () => {
    const size = Math.max(17, (projectile.width ?? 8) * 4.3) * (projectile.visualScale ?? 1) * (1 + (options.boost || 0) * 0.36);
    const returning = projectile.recalling === true;
    ctx.rotate((projectile.ageMs ?? 0) / (returning ? -65 : 95));
    if (options.reducedEffects && flightFrame(ctx, projectile, options, size * 2)) return;
    ctx.scale(size / 24, size / 24);
    const accent = projectile.flare ? '#ff843b' : projectile.chainJumps ? '#c09cff' : '#62ffec';
    if (!options.reducedEffects) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2; i++) {
        ctx.rotate(Math.PI);
        ctx.strokeStyle = accent;
        for (let j = 0; j < 3; j++) {
          ctx.lineWidth = 4 - j;
          ctx.globalAlpha = [0.1, 0.28, 0.89][j];
          ctx.beginPath();
          ctx.arc(0, 0, 21 + j, -3.6 + j * 0.45, -1.22);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.lineJoin = 'miter';
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#172830';
    for (let blade = 0; blade < 2; blade += 1) {
      if (blade) ctx.scale(-1.12, -0.95);
      ctx.fillStyle = projectile.flare || projectile.chainJumps ? accent : '#d5c7a4';
      polygon(ctx, QUICK_BLADE);
      ctx.fillStyle = '#fff2d0';
      polygon(ctx, QUICK_EDGE, true, false);
      ctx.fillStyle = '#967047';
      polygon(ctx, QUICK_SPINE, true, false);
    }
    ctx.scale(-1 / 1.12, -1 / 0.95);
    ctx.fillStyle = '#241d1a';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.fillStyle = returning ? '#b5fff0' : accent;
    ctx.fillRect(-3, -3, 6, 6);
    ctx.fillStyle = '#ecfff5';
    ctx.fillRect(-1,-2,2,2);
  });
}

export function drawWeaponProjectileLinks(ctx, projectiles = []) {
  const groups = new Map();
  for (const projectile of projectiles) {
    if (projectile.weaponId !== 'thunder_bow' || !projectile.fullCharge || !projectile.attackId) {
      continue;
    }
    const group = groups.get(projectile.attackId) ?? [];
    group.push(projectile);
    groups.set(projectile.attackId, group);
  }

  ctx.save();
  ctx.strokeStyle = '#fff2a8';
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.28;
  for (const group of groups.values()) {
    group.sort((left, right) => left.releaseIndex - right.releaseIndex);
    for (let index = 1; index < group.length; index += 1) {
      const start = projectileCenter(group[index - 1]);
      const end = projectileCenter(group[index]);
      drawZigzag(ctx, start.x, start.y, end.x, end.y, 3, 3);
    }
  }
  ctx.restore();
}

export function drawWeaponEffects(ctx, effects = [], layer = 'combat', options = {}) {
  const visible = effects.filter((effect) => (effect.layer ?? 'combat') === layer);
  const kinds = new Set(visible.map((effect) => effect.kind));
  const chromaticCrowding = (
    [...kinds].some((kind) => ['chain', 'lightning_mark'].includes(kind))
    && [...kinds].some((kind) => ['prism_afterimage', 'rewind_echo'].includes(kind))
    && [...kinds].some((kind) => ['corrosive_mist', 'curse_sigil'].includes(kind))
  );

  for (const effect of visible) {
    const drawer = EFFECT_DRAWERS.get(effect.kind);
    if (!drawer) continue;
    ctx.save();
    const lifeRatio = clamp((effect.lifeMs ?? 1) / Math.max(1, effect.maxLifeMs ?? effect.lifeMs ?? 1), 0, 1);
    ctx.globalAlpha = lifeRatio * (chromaticCrowding ? 0.75 : 1);
    const view = { ...effect, renderLayer: layer, lifeRatio };
    const release = effect.kind === 'release_signature';
    const contact = effect.kind === 'weapon_hit' || effect.kind === 'combat_strike'
      || (effect.kind === 'zone' && effect.weaponId === 'rune_codex');
    const stamped = (release || contact) && drawContactFrame(ctx, view, release, options);
    if (!stamped || effect.kind === 'zone' || effect.style === 'counter' || effect.style === 'riposte') {
      drawer(ctx, view, options);
    }
    ctx.restore();
  }
}

function setProjectileShadow(ctx, blur, color, options) {
  ctx.shadowBlur = options.reducedEffects ? 0 : blur;
  ctx.shadowColor = color;
}

function drawProjectileTrail(ctx, projectile, returning, reduced) {
  const maxSegments = projectile.trailMaxSegments ?? 0;
  const samples = projectile.trail;
  if (!samples || maxSegments <= 0 || samples.length < 2) return;
  const first = Math.max(0, samples.length - (reduced ? Math.min(3, maxSegments) : maxSegments));

  ctx.save();
  ctx.lineCap = returning ? 'butt' : 'round';
  for (let index = first + 1; index < samples.length; index += 1) {
    const ratio = (index - first) / (samples.length - first - 1);
    ctx.globalAlpha = returning ? 0.12 + ratio * 0.48 : 0.08 + ratio * 0.34;
    ctx.strokeStyle = returning ? '#73f6eb' : trailColor(projectile.trailType, projectile.color);
    ctx.lineWidth = returning ? 2 + ratio * 3 : 1 + ratio * Math.max(1, (projectile.radius ?? 3) * 0.65);
    ctx.beginPath();
    ctx.moveTo(samples[index - 1].x, samples[index - 1].y);
    ctx.lineTo(samples[index].x, samples[index].y);
    ctx.stroke();
    if (returning && !reduced && index % 2 === 0) {
      ctx.fillStyle = '#d8fff3';
      ctx.fillRect(samples[index].x - 2, samples[index].y - 2, 4, 4);
    }
  }
  ctx.restore();
}

const rows = new Map(ATTACK_SIGNATURE_ORDER.map((id, index) => [id, index]));

function drawAtlasFrame(ctx, atlas, weaponId, column, size) {
  const row = rows.get(weaponId);
  if (row === undefined || !atlas?.complete || !atlas.naturalWidth) return false;
  ctx.drawImage(atlas, column * 64, row * 64, 64, 64, -size / 2, -size / 2, size, size);
  return true;
}

function flightFrame(ctx, projectile, options, size) {
  const column = options.reducedEffects ? 0 : Math.floor((projectile.ageMs ?? 0) / 70) % 4;
  return drawAtlasFrame(ctx, options.art?.flight, projectile.weaponId, column, size);
}

function drawFlyingSprite(ctx, projectile, options = {}) {
  const size = clamp(16 + Math.max(projectile.width ?? 8, projectile.height ?? 8) * 1.8, 20, 60)
    * (projectile.visualScale ?? 1) * (1 + (options.boost || 0) * 0.36);
  withProjectileTransform(ctx, projectile, () => {
    if (projectile.returns) ctx.rotate((projectile.ageMs ?? 0) / 85 * (projectile.returnPhase === 'inbound' ? -1 : 1));
    if (projectile.evolutionId) {
      ctx.fillStyle = projectile.color;
      ctx.fillRect(-size * 0.48, -2, size * 0.25, 4);
    }
    if (flightFrame(ctx, projectile, options, size)) return;
    // Keep the shot visible during loading or an unavailable art request.
    ctx.fillStyle = projectile.color ?? WHITE;
    ctx.strokeStyle = INK;
    polygon(ctx, [[size * 0.4, 0], [-size * 0.24, -4], [-size * 0.14, 0], [-size * 0.24, 4]]);
  });
}

function drawContactFrame(ctx, effect, release, options) {
  if (!options.art?.contact || !effect.weaponId) return false;
  const phase = Math.min(3, Math.floor((1 - effect.lifeRatio) * 4));
  const column = (release ? 0 : 4) + (options.reducedEffects ? 1 : phase);
  const size = (release ? 36 + 12 * (effect.chargeRatio ?? 0) : 34 + Math.min(effect.radius ?? 16, 38) * 0.55)
    * (options.reducedEffects ? 0.8 : 1);
  ctx.save();
  ctx.translate(effect.x, effect.y);
  ctx.rotate(projectileAngle(effect));
  // The atlas already fades its last two frames. Preserve the authored highlights.
  if (!options.reducedEffects && effect.lifeRatio > 0) ctx.globalAlpha /= effect.lifeRatio;
  const drawn = drawAtlasFrame(ctx, options.art.contact, effect.weaponId, column, size);
  ctx.restore();
  return drawn;
}

function drawPrismCrescent(ctx, projectile, options = {}) {
  const center = projectile.shape === 'arc'
    ? { x: projectile.centerX, y: projectile.centerY }
    : projectileCenter(projectile);
  const angle = projectile.angle ?? projectileAngle(projectile);
  const radius = projectile.arcRadius ?? Math.max(24, projectile.width / 2);
  const width = projectile.arcWidth ?? 110 * Math.PI / 180;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angle);
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = '#f05c8a';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(-4, 2, radius - 2, -width / 2, width / 2);
  ctx.stroke();
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = projectile.color;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(0, 0, radius, -width / 2, width / 2);
  ctx.stroke();
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 5, -width / 2, width / 2);
  ctx.stroke();
  ctx.translate(radius, 0);
  flightFrame(ctx, projectile, options, 28);
  ctx.restore();
}

function drawSunLance(ctx, projectile, options = {}) {
  if (projectile.shape === 'radius') {
    drawRadialBurst(ctx, { ...projectileCenter(projectile), radius: projectile.radius, lifeRatio: 1 }, '#ffb84a', 8);
    return;
  }
  const start = projectile.startX === undefined ? projectileCenter(projectile) : { x: projectile.startX, y: projectile.startY };
  const end = projectile.endX === undefined
    ? { x: start.x + Math.cos(projectileAngle(projectile)) * 72, y: start.y + Math.sin(projectileAngle(projectile)) * 72 }
    : { x: projectile.endX, y: projectile.endY };
  ctx.save();
  ctx.lineCap = 'round';
  setProjectileShadow(ctx, 16, '#ffb84a', options);
  ctx.strokeStyle = '#ff8a3d';
  ctx.lineWidth = 9;
  drawLine(ctx, start.x, start.y, end.x, end.y);
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 3;
  drawLine(ctx, start.x, start.y, end.x, end.y);
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  ctx.translate(end.x, end.y);
  ctx.rotate(angle);
  ctx.fillStyle = '#fff2a8';
  if (!flightFrame(ctx, projectile, options, 32)) polygon(ctx, [[12, 0], [-6, -7], [-3, 0], [-6, 7]]);
  ctx.restore();
}

function drawPrismBeam(ctx, projectile, options = {}) {
  const direction = projectile.direction ?? { x: 1, y: 0 };
  const directionLength = Math.hypot(direction.x, direction.y) || 1;
  const unit = { x: direction.x / directionLength, y: direction.y / directionLength };
  const normal = { x: -unit.y, y: unit.x };
  const center = projectileCenter(projectile);
  const fallbackHalfLength = Math.max(10, projectile.width ?? 20) / 2;
  const startX = Number.isFinite(projectile.startX) ? projectile.startX : center.x - unit.x * fallbackHalfLength;
  const startY = Number.isFinite(projectile.startY) ? projectile.startY : center.y - unit.y * fallbackHalfLength;
  const endX = Number.isFinite(projectile.endX) ? projectile.endX : center.x + unit.x * fallbackHalfLength;
  const endY = Number.isFinite(projectile.endY) ? projectile.endY : center.y + unit.y * fallbackHalfLength;
  const thickness = Math.max(6, projectile.beamThickness ?? projectile.lineWidth ?? projectile.height ?? 6);
  const pulse = 0.84 + Math.sin((projectile.ageMs ?? 0) / 22) * 0.16;
  const edgeOffset = Math.max(3, thickness * 0.34);
  ctx.save();
  ctx.lineCap = 'butt';
  setProjectileShadow(ctx, 24, '#96fff0', options);
  ctx.globalAlpha = 0.26 * pulse;
  ctx.strokeStyle = '#96fff0';
  ctx.lineWidth = thickness * 1.65;
  drawLine(ctx, startX, startY, endX, endY);
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = '#5ee7ff';
  ctx.lineWidth = Math.max(3, thickness * 0.28);
  drawLine(ctx, startX + normal.x * edgeOffset, startY + normal.y * edgeOffset, endX + normal.x * edgeOffset, endY + normal.y * edgeOffset);
  ctx.strokeStyle = '#f05c8a';
  drawLine(ctx, startX - normal.x * edgeOffset, startY - normal.y * edgeOffset, endX - normal.x * edgeOffset, endY - normal.y * edgeOffset);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = Math.max(4, thickness * 0.5 * pulse);
  drawLine(ctx, startX, startY, endX, endY);
  drawPrismNode(ctx, startX, startY, Math.max(5, thickness * 0.42));
  ctx.translate(endX, endY);
  ctx.rotate(Math.atan2(unit.y, unit.x));
  if (!flightFrame(ctx, projectile, options, 28)) drawPrismNode(ctx, 0, 0, Math.max(4, thickness * 0.3));
  ctx.restore();
}

function drawPrismNode(ctx, x, y, radius) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = WHITE;
  ctx.fillRect(-radius / 2, -radius / 2, radius, radius);
  ctx.strokeStyle = '#5ee7ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawRuneZone(ctx, projectile, options = {}) {
  const center = projectileCenter(projectile);
  const radius = projectile.zoneRadius ?? projectile.width / 2;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = projectile.color;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.82;
  ctx.strokeStyle = projectile.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  for (let index = 0; index < 4; index += 1) {
    const angle = index * Math.PI / 2;
    ctx.fillStyle = index === projectile.zoneNodeIndex ? WHITE : projectile.color;
    ctx.fillRect(Math.cos(angle) * radius * 0.72 - 3, Math.sin(angle) * radius * 0.72 - 3, 6, 6);
  }
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.5;
  if (!flightFrame(ctx, projectile, options, Math.min(38, radius))) drawRuneGlyph(ctx, radius * 0.34);
  ctx.restore();
}

function drawSpiritBolt(ctx, projectile) {
  withProjectileTransform(ctx, projectile, () => {
    if (projectile.spark) {
      ctx.fillStyle = projectile.color;
      ctx.strokeStyle = '#0f1834';
      ctx.lineWidth = 1.5;
      const edge = projectile.spark === 'mirror' ? 15 : 10;
      polygon(ctx, [[edge,0],[-4,-6],[-2,-3],[-13,-4],[-7,0],[-13,4],[-2,3],[-4,6]]);
      ctx.fillStyle = WHITE;
      polygon(ctx, [[edge-3,0],[-3,-2],[-6,0],[-3,2]], true, false);
      return;
    }
    const size = Math.max(6, projectile.width * 1.25);
    ctx.fillStyle = WHITE;
    polygon(ctx, [[size, 0], [-size * 0.45, -size * 0.55], [-size, 0], [-size * 0.45, size * 0.55]]);
    ctx.strokeStyle = projectile.color;
    ctx.lineWidth = 2;
    drawLine(ctx, -size * 1.6, 0, -size * 0.5, 0);
  });
}

function drawChargeRing(ctx, effect) {
  const radius = 24 + clamp((effect.ageMs ?? 0) / Math.max(1, effect.maxChargeMs ?? 900), 0, 1) * 22;
  drawRing(ctx, effect.x, effect.y, radius, effect.color ?? '#ffd95a', 3, 0.72);
}

function drawChargeThreshold(ctx, effect) {
  drawRadialBurst(ctx, { ...effect, radius: 22 + (effect.threshold ?? 0) * 18 }, effect.color ?? '#ffd95a', 6);
}

function drawWindupMarker(ctx, effect) {
  const radius = 20 + (1 - effect.lifeRatio) * 14;
  ctx.strokeStyle = effect.color ?? '#9cf7ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  drawLine(ctx, effect.x - 7, effect.y, effect.x + 7, effect.y);
  drawLine(ctx, effect.x, effect.y - 7, effect.x, effect.y + 7);
}

function drawReleaseSignature(ctx, effect) {
  ctx.translate(effect.x, effect.y);
  ctx.rotate(projectileAngle(effect));
  ctx.strokeStyle = effect.color ?? WHITE;
  ctx.lineWidth = 2;
  drawLine(ctx, 2, 0, 10 + effect.lifeRatio * 6, 0);
}

function drawWeaponHit(ctx, effect) {
  const visual = effect.impactVisual ?? effect.projectile?.impactVisual;
  if (visual === 'prism_contact') {
    drawPrismContact(ctx, effect);
    return;
  }
  if (['prism_cut', 'sun_spark', 'saw_spark'].includes(visual)) {
    drawSlash(ctx, { ...effect, lineLength: visual === 'sun_spark' ? 42 : 30 }, effect.color ?? WHITE, visual === 'sun_spark' ? 4 : 3);
    return;
  }
  if (['lightning_hit', 'chrono_impact'].includes(visual)) {
    if (visual === 'lightning_hit') drawLightningMark(ctx, { ...effect, targetX: effect.x, targetY: effect.y, radius: 18 });
    else drawChronoHitstop(ctx, { ...effect, radius: 24 });
    return;
  }
  const spokes = {
    rune_chip: 4,
    fang_chip: 5,
    pulse_dot: 4,
    void_notch: 6,
    gravity_tick: 7,
    meteor_hit: 8,
    prism_shard: 6,
    rune_pulse: 4,
    spirit_spark: 5,
    corrosive_break: 6
  }[visual] ?? 4;
  drawRadialBurst(ctx, { ...effect, radius: effect.radius ?? 16 }, effect.color ?? WHITE, spokes);
}

function drawPrismContact(ctx, effect) {
  const radius = effect.radius ?? 28;
  const pulse = 0.82 + (effect.lifeRatio ?? 1) * 0.18;
  ctx.save();
  ctx.translate(effect.x, effect.y);
  ctx.rotate(Math.PI / 4 + (effect.ageMs ?? 0) / 360);
  ctx.shadowBlur = 18;
  ctx.shadowColor = '#96fff0';
  ctx.strokeStyle = '#5ee7ff';
  ctx.lineWidth = 4;
  ctx.strokeRect(-radius * 0.54 * pulse, -radius * 0.54 * pulse, radius * 1.08 * pulse, radius * 1.08 * pulse);
  ctx.rotate(-(effect.ageMs ?? 0) / 180);
  ctx.strokeStyle = '#f05c8a';
  ctx.lineWidth = 2;
  ctx.strokeRect(-radius * 0.34, -radius * 0.34, radius * 0.68, radius * 0.68);
  ctx.fillStyle = WHITE;
  ctx.fillRect(-4, -4, 8, 8);
  ctx.restore();

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  drawLine(ctx, effect.x - radius, effect.y, effect.x - radius * 0.48, effect.y);
  drawLine(ctx, effect.x + radius * 0.48, effect.y, effect.x + radius, effect.y);
  drawLine(ctx, effect.x, effect.y - radius, effect.x, effect.y - radius * 0.48);
  drawLine(ctx, effect.x, effect.y + radius * 0.48, effect.x, effect.y + radius);
}

function drawMirrorSlash(ctx, effect) {
  drawSlash(ctx, effect, effect.color ?? '#f05c8a', 10);
  ctx.globalAlpha *= 0.35;
  drawSlash(ctx, { ...effect, x: effect.x - 6, y: effect.y + 5 }, '#5ee7ff', 6);
}

function drawEchoCut(ctx, effect) {
  drawSlash(ctx, effect, '#8d7cff', 8);
  ctx.globalAlpha *= 0.4;
  drawSlash(ctx, { ...effect, x: effect.x + 7, y: effect.y - 4 }, WHITE, 3);
}

function drawBite(ctx, effect) {
  const radius = effect.radius ?? 28;
  ctx.fillStyle = effect.color ?? '#f7fbff';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(effect.x, effect.y + side * 3);
    ctx.scale(1, side);
    polygon(ctx, [[-radius, -radius * 0.3], [-radius * 0.2, -radius * 0.62], [0, 0], [radius * 0.2, -radius * 0.62], [radius, -radius * 0.3]], true, false);
    ctx.restore();
  }
}

function drawVoidRift(ctx, effect) {
  const radius = effect.radius ?? 72;
  ctx.globalAlpha = Math.min(ctx.globalAlpha, effect.renderLayer === 'ground' ? 0.24 : 0.72);
  ctx.fillStyle = '#371653';
  ctx.beginPath();
  ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = effect.color ?? '#b56cff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(effect.x, effect.y, radius * (0.78 + 0.12 * Math.sin((effect.ageMs ?? 0) / 80)), 0, Math.PI * 2);
  ctx.stroke();
  drawZigzag(ctx, effect.x - radius * 0.55, effect.y, effect.x + radius * 0.55, effect.y, 7, 8);
}

function drawFlare(ctx, effect, { reducedEffects }) {
  const t = 1 - effect.lifeRatio;
  const r = effect.radius * (0.28 + 0.72 * Math.sqrt(t));
  ctx.translate(effect.x, effect.y);
  ctx.rotate(t * 1.4);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.fillStyle = '#fa502b';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.quadraticCurveTo(r, -r * 0.55, r * 0.38, -r * 0.73);
    ctx.quadraticCurveTo(r * 0.96, -r * 0.32, r * 0.72, r * 0.1);
    ctx.fill();
    if (reducedEffects) continue;
    ctx.fillStyle = '#ffcb61';
    ctx.fillRect(r - 8, -6, 6, 7);
    ctx.fillRect(r + 5, -16, 3, 3);
  }
}

function drawChain(ctx, effect) {
  if (effect.weaponId === 'basic_knife') {
    ctx.strokeStyle = effect.color;
    ctx.lineWidth = 5;
    drawZigzag(ctx, effect.sourceX, effect.sourceY, effect.targetX, effect.targetY, 7, 5);
    ctx.strokeStyle = '#f9ecff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    return;
  }
  ctx.strokeStyle = '#ffd95a';
  ctx.lineWidth = 3;
  ctx.shadowBlur = 10;
  ctx.shadowColor = '#fff2a8';
  drawZigzag(ctx, effect.sourceX, effect.sourceY, effect.targetX, effect.targetY, 6, 5);
}

function drawLightningMark(ctx, effect) {
  const x = effect.targetX ?? effect.x;
  const y = effect.targetY ?? effect.y;
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 20);
  ctx.lineTo(x + 2, y - 4);
  ctx.lineTo(x - 3, y - 4);
  ctx.lineTo(x + 8, y + 20);
  ctx.stroke();
  drawRing(ctx, x, y, effect.radius ?? 24, '#ffd95a', 2, 0.7);
}

function drawChronoHitstop(ctx, effect) {
  const radius = effect.radius ?? 46;
  ctx.strokeStyle = '#f05c8a';
  ctx.lineWidth = 3;
  for (let index = 0; index < 3; index += 1) {
    ctx.strokeRect(effect.x - radius + index * 7, effect.y - radius + index * 7, radius * 2 - index * 14, radius * 2 - index * 14);
  }
}

function drawRewindEcho(ctx, effect) {
  drawRing(ctx, effect.x, effect.y, effect.radius ?? 42, '#f05c8a', 4, 0.72);
  ctx.strokeStyle = '#ffb84a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(effect.x, effect.y, (effect.radius ?? 42) * 0.62, Math.PI * 0.2, Math.PI * 1.55, true);
  ctx.stroke();
}

function drawSingularity(ctx, effect) {
  const radius = effect.radius ?? 90;
  ctx.globalAlpha = Math.min(ctx.globalAlpha, 0.24);
  ctx.fillStyle = '#160d24';
  ctx.beginPath();
  ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d6a8ff';
  ctx.lineWidth = 2;
  for (let index = 0; index < 3; index += 1) {
    ctx.beginPath();
    ctx.ellipse(effect.x, effect.y, radius * (0.42 + index * 0.2), radius * 0.22, index * Math.PI / 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawStarMarker(ctx, effect) {
  ctx.strokeStyle = '#9cf7ff';
  ctx.lineWidth = 2;
  polygonAt(ctx, effect.x, effect.y, starPoints(18, 8, 5), false, true);
  drawRing(ctx, effect.x, effect.y, 26, WHITE, 1, 0.45);
}

function drawPrismAfterimage(ctx, effect) {
  const direction = effect.direction ?? { x: 1, y: 0 };
  const half = (effect.lineLength ?? 180) / 2;
  const x1 = effect.x - direction.x * half;
  const y1 = effect.y - direction.y * half;
  const x2 = effect.x + direction.x * half;
  const y2 = effect.y + direction.y * half;
  ctx.globalAlpha *= 0.42;
  ctx.strokeStyle = '#5ee7ff';
  ctx.lineWidth = 3;
  drawLine(ctx, x1, y1 - 2, x2, y2 - 2);
  ctx.strokeStyle = '#f05c8a';
  drawLine(ctx, x1, y1 + 2, x2, y2 + 2);
}

function drawCodexPages(ctx, effect) {
  ctx.strokeStyle = '#7dff9b';
  ctx.fillStyle = INK;
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(effect.x + side * 10 * effect.lifeRatio, effect.y);
    ctx.rotate(side * 0.3);
    ctx.fillRect(-8, -12, 16, 24);
    ctx.strokeRect(-8, -12, 16, 24);
    drawLine(ctx, -4, -5, 4, -5);
    drawLine(ctx, -4, 1, 4, 1);
    ctx.restore();
  }
}

function drawBellWave(ctx, effect) {
  const radius = 16 + (1 - effect.lifeRatio) * 66;
  drawRing(ctx, effect.x, effect.y, radius, '#d9e2f1', 2, Math.min(0.24, effect.lifeRatio));
  drawRing(ctx, effect.x, effect.y, radius * 0.62, '#8d7cff', 1, Math.min(0.2, effect.lifeRatio));
}

function drawSpiritReturn(ctx, effect) {
  const radius = 18 + (1 - effect.lifeRatio) * 26;
  ctx.strokeStyle = '#d9e2f1';
  ctx.lineWidth = 2;
  for (let index = 0; index < 3; index += 1) {
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, radius + index * 6, Math.PI * (0.1 + index * 0.2), Math.PI * (1.1 + index * 0.2));
    ctx.stroke();
  }
}

function drawCorrosivePool(ctx, effect) {
  const radius = effect.radius ?? 34;
  ctx.globalAlpha = Math.min(ctx.globalAlpha, 0.22);
  ctx.fillStyle = '#7dff9b';
  ctx.beginPath();
  ctx.ellipse(effect.x, effect.y, radius, radius * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d4ff4a';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawCurseSigil(ctx, effect) {
  drawGlyphRing(ctx, { ...effect, radius: effect.radius ?? 24 }, '#a8ff5a');
  ctx.strokeStyle = '#d4ff4a';
  drawLine(ctx, effect.x - 9, effect.y - 9, effect.x + 9, effect.y + 9);
  drawLine(ctx, effect.x + 9, effect.y - 9, effect.x - 9, effect.y + 9);
}

function drawToxicDrip(ctx, effect) {
  ctx.fillStyle = '#a8ff5a';
  ctx.beginPath();
  ctx.moveTo(effect.x, effect.y - 8);
  ctx.quadraticCurveTo(effect.x + 7, effect.y + 2, effect.x, effect.y + 9);
  ctx.quadraticCurveTo(effect.x - 7, effect.y + 2, effect.x, effect.y - 8);
  ctx.fill();
}

function drawCorrosiveMist(ctx, effect) {
  ctx.globalAlpha = Math.min(ctx.globalAlpha, 0.22);
  ctx.fillStyle = '#a8ff5a';
  for (let index = 0; index < 7; index += 1) {
    const angle = index * Math.PI * 2 / 7;
    const radius = 10 + index * 2.2;
    ctx.beginPath();
    ctx.arc(effect.x + Math.cos(angle) * radius, effect.y + Math.sin(angle) * radius * 0.55, 8 + index % 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCrossBurst(ctx, effect, color) {
  const radius = effect.radius ?? 28;
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  drawLine(ctx, effect.x - radius, effect.y, effect.x + radius, effect.y);
  drawLine(ctx, effect.x, effect.y - radius, effect.x, effect.y + radius);
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.5;
  drawRing(ctx, effect.x, effect.y, radius * 0.58, WHITE, 1.5, 0.82);
}

function drawRadialBurst(ctx, effect, color, spokes) {
  const radius = effect.radius ?? 28;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  for (let index = 0; index < spokes; index += 1) {
    const angle = index * Math.PI * 2 / spokes;
    drawLine(
      ctx,
      effect.x + Math.cos(angle) * radius * 0.25,
      effect.y + Math.sin(angle) * radius * 0.25,
      effect.x + Math.cos(angle) * radius,
      effect.y + Math.sin(angle) * radius
    );
  }
  drawRing(ctx, effect.x, effect.y, radius * 0.48, WHITE, 1.5, 0.72);
}

function drawGlyphRing(ctx, effect, color) {
  const radius = effect.radius ?? 30;
  drawRing(ctx, effect.x, effect.y, radius, color, 2, 0.7);
  ctx.save();
  ctx.translate(effect.x, effect.y);
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.5;
  drawRuneGlyph(ctx, radius * 0.48);
  ctx.restore();
}

function drawSlash(ctx, effect, color, width) {
  const direction = effect.direction ?? { x: 1, y: 0 };
  const length = effect.lineLength ?? 80;
  const half = length / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  drawLine(
    ctx,
    effect.x - direction.x * half,
    effect.y - direction.y * half,
    effect.x + direction.x * half,
    effect.y + direction.y * half
  );
}

function withProjectileTransform(ctx, projectile, draw) {
  const center = projectileCenter(projectile);
  ctx.save();
  ctx.translate(center.x + (projectile.visualOffsetX ?? 0), center.y + (projectile.visualOffsetY ?? 0));
  ctx.rotate(projectileAngle(projectile));
  draw();
  ctx.restore();
}

function projectileCenter(projectile) {
  return {
    x: projectile.x + (projectile.width ?? 0) / 2,
    y: projectile.y + (projectile.height ?? 0) / 2
  };
}

function projectileAngle(projectile) {
  if (projectile.vx || projectile.vy) return Math.atan2(projectile.vy ?? 0, projectile.vx ?? 0);
  return Math.atan2(projectile.direction?.y ?? 0, projectile.direction?.x ?? 1);
}

function drawDiagnosticProjectile(ctx, projectile) {
  const center = projectileCenter(projectile);
  ctx.save();
  ctx.fillStyle = WHITE;
  ctx.fillRect(center.x - 3, center.y - 3, 6, 6);
  ctx.restore();
}

function drawRuneGlyph(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.7, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.7, 0);
  ctx.closePath();
  ctx.stroke();
  drawLine(ctx, -size * 0.35, 0, size * 0.35, 0);
  drawLine(ctx, 0, -size * 0.45, 0, size * 0.45);
}

function polygon(ctx, points, fill = true, stroke = true) {
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

function polygonAt(ctx, x, y, points, fill = true, stroke = true) {
  ctx.save();
  ctx.translate(x, y);
  polygon(ctx, points, fill, stroke);
  ctx.restore();
}

function starPoints(outer, inner, arms) {
  return Array.from({ length: arms * 2 }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / arms;
    const radius = index % 2 === 0 ? outer : inner;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
}

function drawRing(ctx, x, y, radius, color, width, alpha) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawLine(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawZigzag(ctx, x1, y1, x2, y2, segments, amplitude) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let index = 1; index < segments; index += 1) {
    const ratio = index / segments;
    const offset = (index % 2 === 0 ? -1 : 1) * amplitude;
    ctx.lineTo(x1 + dx * ratio + nx * offset, y1 + dy * ratio + ny * offset);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function trailColor(type, fallback) {
  return {
    electric_thread: '#fff2a8',
    time_blocks: '#f05c8a',
    chromatic_edge: '#96fff0',
    toxic_drops: '#a8ff5a',
    spirit_tail: '#d9e2f1',
    meteor_sparks: '#ffb84a'
  }[type] ?? fallback ?? WHITE;
}
