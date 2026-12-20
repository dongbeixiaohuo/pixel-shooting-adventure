import { clamp, distance } from '../core/math.js';
import { drawCounterReady, hitRenderOffset } from './combat-feedback.js';
import { LandscapeScene } from './landscape-scene.js';
import { BattlefieldBackgroundRenderer } from './battlefield-background-renderer.js';
import { CharacterSpriteRenderer } from './character-sprite-renderer.js';
import { HostileProjectileRenderer, drawCastSpark } from './hostile-projectile-renderer.js';
import { WarningOverlayLayout } from './warning-overlay-layout.js';
import { getBossSprite, getEnemySprite, getPlayerSprite } from './sprite-assets.js';
import { drawWeaponEffects, drawWeaponProjectile, drawWeaponProjectileLinks } from './weapon-effect-renderer.js';
import { resolvePlayerWeaponFrame } from './weapon-presentation-data.js';
import { drawLootPickup } from './loot-renderer.js';
import { drawSupplyAltars } from './chapter-scene-renderer.js';
import { drawSignatureWeaponState } from './signature-weapon-renderer.js';
import { drawHunterLight, drawTimebreak, drawAwakening, drawShatteredCore } from './timebreak-renderer.js';
import { drawCrown, drawRush, drawRushImpacts, drawRushSky } from './quick-rush-renderer.js';
import { guardianSignatureActive } from './quick-run-system.js';

const REDUCED_EFFECT_ENTITY_THRESHOLD = 48;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.landscape = new LandscapeScene(canvas);
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.width = canvas.width;
    this.height = canvas.height;
    this.battlefieldBackgrounds = new BattlefieldBackgroundRenderer();
    this.characterSprites = new CharacterSpriteRenderer();
    this.hostileProjectileRenderer = new HostileProjectileRenderer(this.ctx);
    this.warningOverlayLayout = new WarningOverlayLayout(canvas);
    this.playerWeaponAtlas = createImage('assets/sprites/player-weapons.png');
    this.backgroundGradients = new Map();
    this.focusGradient = null;
    this.reducedEffects = false;
  }

  isSceneReady(state) {
    if (state.state === 'playing' && !this.weaponArt) {
      this.lootArt = {
        gems: createImage('assets/sprites/loot-gems.png'),
        weapons: createImage('assets/sprites/loot-weapons.png')
      };
      this.hostileProjectileRenderer.groundAtlas = createImage('assets/sprites/ground-hazards.png');
      this.weaponArt = {
        flight: createImage('assets/sprites/weapon-flight.png'),
        contact: createImage('assets/sprites/weapon-contact.png')
      };
    }
    let ready = this.battlefieldBackgrounds.prepare?.(state) ?? this.battlefieldBackgrounds.isReady(state.level);
    ready = this.characterSprites.isReady({ kind: 'player', id: 'hunter',
      weaponId: state.player?.weaponId }) && ready;
    for (const enemy of state.enemies ?? []) {
      ready = this.characterSprites.isReady({ kind: 'enemy', id: enemy.visualId ?? enemy.type }) && ready;
    }
    if (state.boss) ready = this.characterSprites.isReady({ kind: 'boss',
      id: state.boss.visualId ?? state.boss.archetype }) && ready;
    return ready;
  }

  render(state) {
    const { ctx } = this;
    if (this.battlefieldBackgrounds && this.characterSprites && !this.isSceneReady(state)) {
      ctx.save();
      ctx.fillStyle = '#071018';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.fillStyle = '#b1f7ff';
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('正在加载当前时空…', this.width / 2, this.height / 2);
      ctx.restore();
      return;
    }
    const enemyProjectiles = Array.isArray(state.enemyProjectiles) ? state.enemyProjectiles : [];
    const playerProjectiles = Array.isArray(state.playerProjectiles) ? state.playerProjectiles : [];
    const enemies = Array.isArray(state.enemies) ? state.enemies : [];
    const gemsOnMap = Array.isArray(state.gemsOnMap) ? state.gemsOnMap : [];
    const weaponEffects = Array.isArray(state.weaponEffects) ? state.weaponEffects : [];
    const deathVisuals = Array.isArray(state.deathVisuals) ? state.deathVisuals : [];
    const particles = Array.isArray(state.particles) ? state.particles : [];
    const floaters = Array.isArray(state.floaters) ? state.floaters : [];
    const rings = Array.isArray(state.rings) ? state.rings : [];
    this.reducedEffects = state.presentation?.reduceFlashes === true || (
      enemyProjectiles.length
      + playerProjectiles.length
      + enemies.length
      + gemsOnMap.length
    ) >= REDUCED_EFFECT_ENTITY_THRESHOLD;
    const impactRatio = state.impact?.remainingMs > 0
      ? clamp(state.impact.remainingMs / Math.max(1, state.impact.durationMs), 0, 1)
      : 0;
    const shake = state.presentation?.reduceShake ? 0
      : Math.max(state.threat.visuals.shake, (state.impact?.intensity ?? 0) * impactRatio);
    const offsetX = shake ? (Math.random() - 0.5) * shake : 0;
    const offsetY = shake ? (Math.random() - 0.5) * shake : 0;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    this.drawBackground(state);
    const weaponOptions = { art: this.weaponArt, reducedEffects: this.reducedEffects, boost: this.boost };
    const rush = state.quickRun?.breaker?.rush;
    const calm = this.reducedEffects || state.presentation?.reduceBackgroundMotion;
    if (rush) drawRushSky(ctx, state, rush, calm);
    this.drawFocusField(state);
    if (rush) drawRushImpacts(this, rush, state.player, calm);
    drawWeaponEffects(ctx, weaponEffects, 'ground', weaponOptions);
    this.drawTelegraphs(state);
    if (state.tutorial?.projectile) this.drawEnemyProjectile(state.tutorial.projectile);
    this.drawGems(gemsOnMap, state.player);
    if (state.sceneAnchor?.active) this.drawSceneAnchor(state.sceneAnchor, state.worldTimeMs);
    drawSupplyAltars(ctx, state.supplyAltars, state.worldTimeMs, this.reducedEffects);
    this.drawProjectiles(enemyProjectiles);
    this.drawEnemies(enemies, rush?.hunt);
    const casualQuick = Boolean(state.quickRun && !state.quickRun.challenge);
    if (state.boss) this.drawBoss(state.boss, casualQuick);
    this.drawDeathVisuals(deathVisuals);
    drawWeaponProjectileLinks(ctx, playerProjectiles);
    this.drawProjectiles(playerProjectiles, weaponOptions);
    drawSignatureWeaponState(ctx, state.spearTracks, playerProjectiles, this.reducedEffects);
    drawWeaponEffects(ctx, weaponEffects, 'combat', weaponOptions);
    state.crown?.assets?.draw?.(ctx, state, 'wings');
    if (!state.player.hidden && !state.crown) drawHunterLight(ctx, state, this.reducedEffects);
    this.drawPlayer(state.player, casualQuick);
    const meter = state.quickRun?.breaker;
    if (meter && !state.player.hidden) drawTimebreak(ctx, state.player, meter, this.reducedEffects);
    drawCounterReady(ctx, state.player, meter);
    state.crown?.assets?.draw?.(ctx, state, 'combat');
    drawWeaponEffects(ctx, weaponEffects, 'player', weaponOptions);
    this.drawParticles(particles, floaters, rings, state.boss?.trial != null);
    if (rush && !state.player.hidden) drawRush(this, rush, state.player, calm, state.boss);
    if (meter?.finale && !this.reducedEffects && !state.presentation?.reduceBackgroundMotion) {
      drawShatteredCore(ctx, meter.finale);
    }
    this.drawHostileEdgeIndicators(enemyProjectiles);
    ctx.restore();
    if (!state.presentation?.reduceFlashes) this.drawScreenImpact(state.impact);
  }

  drawScreenImpact(impact) {
    if (!impact || impact.remainingMs <= 0) {
      return;
    }

    const ratio = clamp(impact.remainingMs / Math.max(1, impact.durationMs), 0, 1);
    this.ctx.save();
    this.ctx.globalAlpha = Math.min(0.22, ratio * 0.16);
    this.ctx.fillStyle = impact.color;
    this.ctx.fillRect(0, 0, this.width, this.height);
    this.ctx.restore();
  }

  drawBackground(state) {
    const { ctx, width, height } = this;
    const theme = state.theme;
    const backgroundTime = state.presentation?.reduceBackgroundMotion ? 0 : state.worldTimeMs;
    const authoredBackground = this.battlefieldBackgrounds?.draw(ctx, state, width, height, this.landscape) ?? false;

    if (!authoredBackground) {
      const gradientKey = `${width}:${height}:${theme.backgroundA}:${theme.backgroundB}`;
      this.backgroundGradients ??= new Map();
      let gradient = this.backgroundGradients.get(gradientKey);
      if (!gradient) {
        gradient = ctx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, theme.backgroundA);
        gradient.addColorStop(0.58, '#12152c');
        gradient.addColorStop(1, theme.backgroundB);
        this.backgroundGradients.set(gradientKey, gradient);
      }
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      const gridSize = 32;
      const offset = Math.floor((backgroundTime / 60) % gridSize);
      for (let x = -gridSize + offset; x < width + gridSize; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = -gridSize + offset; y < height + gridSize; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = theme.enemyColor ?? theme.grid;
      ctx.lineWidth = 2;
      const drift = (backgroundTime / 7) % 180;
      for (let index = -1; index < 7; index += 1) {
        const y = index * 96 + drift;
        ctx.beginPath();
        ctx.moveTo(width, y - 80);
        ctx.lineTo(width - 180, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    const danger = state.quickRun && !state.quickRun.challenge
      ? 1 - state.player.health / state.player.maxHealth * 2.5
      : clamp(state.threat.visuals.dangerAlpha, 0, 1);
    if (danger > 0.12 && !this.landscape?.active) {
      const inset = 5 + danger * 6;
      ctx.save();
      ctx.globalAlpha = 0.18 + danger * 0.24;
      ctx.strokeStyle = '#ff3d5a';
      ctx.lineWidth = 6 + danger * 10;
      ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
      ctx.restore();
    }
  }

  drawFocusField(state) {
    const { ctx, width, height } = this;
    const player = state.player;
    const frozen = state.time?.tone === 'frozen';
    const x = player.x + player.width / 2;
    const y = player.y + player.height / 2;

    ctx.save();
    // Keep the time cue under the character; a wide ring reads like a hazard radius.
    ctx.globalAlpha = frozen ? 0.62 : 0.34;
    ctx.strokeStyle = frozen ? '#5ee7ff' : '#ffd95a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, player.y + player.height, player.width * 0.74, 4, 0, 0, Math.PI);
    ctx.stroke();

    // In landscape the vignette spans the scenery as well as the arena.
    if (this.landscape?.active) {
      ctx.restore();
      return;
    }
    const cinematic = Boolean(state.presentation?.cinematic);
    const stopped = frozen && state.quickRun && !state.quickRun.challenge && !state.presentation?.reduceFlashes;
    const gradientKey = `${x}:${y}:${width}:${height}:${cinematic}:${!!stopped}`;
    let vignette = this.focusGradient?.key === gradientKey ? this.focusGradient.value : null;
    if (!vignette) {
      vignette = ctx.createRadialGradient(x, y, 80, x, y, Math.max(width, height) * 0.72);
      vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
      if (stopped) vignette.addColorStop(0.55, '#0951934a');
      vignette.addColorStop(1, stopped ? '#0b165bba' : cinematic ? 'rgba(0, 0, 0, 0.42)' : 'rgba(0, 0, 0, 0.22)');
      this.focusGradient = { key: gradientKey, value: vignette };
    }
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  get boost() {
    return this.landscape?.boost || 0;
  }

  // Scale only the render descriptor. Keep the feet near the actual contact
  // point and use the same sizing for the live sprite and its death animation.
  sizeActor(subject) {
    const boost = this.boost;
    if (!boost) return subject;
    if (subject.kind === 'player') {
      subject.scale = Math.max(1 + boost, subject.scale ?? 1);
      subject.offsetY = Math.round(18 * subject.scale - 12);
    } else {
      subject.scale = (subject.scale ?? 1) * (1 + boost * (subject.kind === 'boss' ? 0.22 : 0.65));
      subject.offsetY = (subject.offsetY ?? 0) + Math.round(boost * 12);
    }
    return subject;
  }

  drawPlayer(player, casualQuick = false) {
    if (player.hidden) return;

    const { ctx } = this;
    const authored = this.characterSprites.draw(ctx, player, this.sizeActor({
      kind: 'player',
      id: 'hunter',
      scale: casualQuick ? 1.28 : 1,
      offsetY: casualQuick ? 12 : 0,
      weaponId: player.weaponId
    }));
    const sprite = getPlayerSprite(player.pose ?? 'idle');
    const visualSize = (Math.max(player.width, player.height) + 8) * (player.visualScale ?? 1);
    const frame = resolvePlayerWeaponFrame(player.weaponId, player.pose, player.moveFrame);
    const atlasReady = this.playerWeaponAtlas?.complete && this.playerWeaponAtlas.naturalWidth > 0;

    ctx.save();
    ctx.translate(player.x + player.width / 2, player.y + player.height / 2);
    ctx.scale(player.facingX < 0 ? -1 : 1, 1);
    ctx.shadowBlur = 24;
    ctx.shadowColor = player.color;
    if (!authored) {
      if (atlasReady) {
        ctx.drawImage(
          this.playerWeaponAtlas,
          frame.x,
          frame.y,
          frame.w,
          frame.h,
          -visualSize / 2,
          -visualSize / 2,
          visualSize,
          visualSize
        );
      } else {
        drawPixelSprite(ctx, sprite, visualSize);
      }
    }

    if (!authored && !atlasReady && player.pose === 'shoot') {
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#ffcd54';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(visualSize * 0.18, -visualSize * 0.16);
      ctx.lineTo(visualSize * 0.68, -visualSize * 0.04);
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    if (player.shieldCharges > 0) {
      ctx.strokeStyle = '#5ee7ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 20 * (1 + this.boost), 0, Math.PI * 2);
      ctx.stroke();
    }

    if (player.dualWield) {
      ctx.strokeStyle = '#f7fbff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-player.width / 2 - 7, -player.height / 2 + 4);
      ctx.lineTo(-player.width / 2 - 1, -player.height / 2 - 4);
      ctx.moveTo(player.width / 2 + 1, player.height / 2 - 2);
      ctx.lineTo(player.width / 2 + 8, player.height / 2 + 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawTelegraphs(state = {}) {
    const enemies = Array.isArray(state?.enemies) ? state.enemies : [];
    const bossTelegraphs = Array.isArray(state?.boss?.telegraphs) ? state.boss.telegraphs : [];
    const bossAttackTelegraphs = Array.isArray(state?.boss?.attackTelegraphs)
      ? state.boss.attackTelegraphs
      : [];
    const telegraphs = [
      ...enemies.map((enemy) => enemy?.telegraph).filter(Boolean),
      ...enemies.flatMap((enemy) => Array.isArray(enemy?.familyTelegraphs) ? enemy.familyTelegraphs : []),
      ...bossTelegraphs
    ];
    const legacyTelegraphs = new Set(telegraphs);
    const hostileTelegraphs = [...new Set([
      ...enemies.flatMap((enemy) => Array.isArray(enemy?.attackTelegraphs) ? enemy.attackTelegraphs : []),
      ...bossAttackTelegraphs,
      ...(Array.isArray(state.enemyProjectiles) ? state.enemyProjectiles : [])
        .filter(entity => entity?.hostileAttack && !entity.expired && !entity.removed
          && entity.fadeMs === undefined && !entity.damageExhausted && entity.remainingHits > 0)
        .map(entity => entity.attackTelegraph),
      state.tutorial?.telegraph
    ])].filter((telegraph) => telegraph && !legacyTelegraphs.has(telegraph));

    for (const telegraph of telegraphs) {
      if (telegraph.type !== 'line') continue;
      const progress = clamp(telegraph.ageMs / telegraph.chargeMs, 0, 1);

      this.ctx.save();
      this.ctx.globalAlpha = 0.35 + progress * 0.5;
      this.ctx.strokeStyle = telegraph.color;
      this.ctx.lineWidth = telegraph.width + progress * 2;
      drawCastSpark(this.ctx, telegraph.x1, telegraph.y1, telegraph.x2, telegraph.y2, progress);
      this.ctx.restore();
    }

    const warningOcclusions = hostileTelegraphs.some(w => w.entryCue?.paths?.length)
      ? this.warningOverlayLayout?.read() : undefined;
    const warningOptions = { reducedEffects: this.reducedEffects };
    if (warningOcclusions) warningOptions.warningOcclusions = warningOcclusions;
    for (const telegraph of hostileTelegraphs)
      this.hostileProjectileRenderer.drawTelegraph(telegraph, warningOptions);
  }

  drawProjectiles(projectiles = [], options) {
    if (!Array.isArray(projectiles)) return;
    for (const projectile of projectiles) {
      if (projectile.owner === 'enemy') {
        this.drawEnemyProjectile(projectile);
      } else {
        this.drawPlayerProjectile(projectile, options);
      }
    }
  }

  drawPlayerProjectile(projectile, options = { art: this.weaponArt, reducedEffects: this.reducedEffects }) {
    if (projectile.crown) return;
    drawWeaponProjectile(this.ctx, projectile, options);
  }

  drawEnemyProjectile(projectile) {
    if (projectile.hostileAttack === true) {
      return this.hostileProjectileRenderer.drawAttack(projectile, {
        boost: this.boost, reducedEffects: this.reducedEffects
      });
    }

    const { ctx } = this;
    const radius = Math.max(projectile.width, projectile.height) / 2 + 4 + this.boost * 3;
    const angle = Math.atan2(projectile.vy, projectile.vx);
    const coreColor = projectile.timeWarp ? '#ffd166' : '#ff2d4f';
    const accentColor = projectile.timeWarp ? '#5ee7ff' : '#ffb84a';

    ctx.save();
    ctx.translate(projectile.x + projectile.width / 2, projectile.y + projectile.height / 2);
    ctx.rotate(angle);

    ctx.shadowBlur = this.reducedEffects ? 0 : 14;
    ctx.shadowColor = coreColor;
    ctx.fillStyle = '#21040a';
    ctx.strokeStyle = '#fff1d6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(3, radius - 4), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = accentColor;
    ctx.fillRect(-2, -radius + 3, 4, Math.max(4, radius - 2));
    ctx.fillStyle = '#21040a';
    ctx.fillRect(-radius - 2, -1, radius * 2 + 4, 2);
    ctx.restore();
  }

  drawHostileEdgeIndicators(projectiles = []) {
    if (!Array.isArray(projectiles)) return;
    const viewport = { x: 0, y: 0, width: this.width, height: this.height };
    for (const projectile of projectiles) {
      if (projectile?.hostileAttack !== true) continue;
      this.hostileProjectileRenderer.drawEdgeIndicator(projectile, viewport);
    }
  }

  drawEnemies(enemies, hunt) {
    const { ctx } = this;
    for (const enemy of enemies) {
      const sprite = getEnemySprite(enemy.behaviorType ?? enemy.type);
      const subject = this.sizeActor({
        kind: 'enemy',
        id: enemy.visualId ?? enemy.type,
        scale: enemy.visualScale
      });
      const metrics = this.characterSprites.measure(subject);
      const hitOffset = hitRenderOffset(enemy, this.reducedEffects);
      const authored = this.characterSprites.draw(ctx, { ...enemy, x: enemy.x + hitOffset.x, y: enemy.y + hitOffset.y }, subject);
      const layout = resolveCharacterLayout(enemy, metrics, subject.offsetY);

      ctx.save();
      ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
      if (!authored) {
        ctx.shadowBlur = this.reducedEffects ? 0 : enemy.rank === 'elite' ? 18 : 8;
        ctx.shadowColor = sprite.glow ?? enemy.color;
        ctx.save();
        ctx.translate(hitOffset.x, layout.centerY + hitOffset.y);
        drawPixelSprite(ctx, sprite, Math.max(layout.width, layout.height));
        ctx.restore();
      }

      ctx.shadowBlur = 0;
      if (enemy.shieldActive) {
        const shieldRadius = Math.max(
          enemy.width / 2 + 3,
          Math.round(Math.max(layout.width, layout.height) * 0.4)
        );
        ctx.strokeStyle = enemy.familySecondary ?? '#eafff8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, layout.centerY, shieldRadius + 4, -Math.PI * 0.78, Math.PI * 0.78);
        ctx.stroke();
        ctx.strokeStyle = enemy.familyAccent ?? '#5ee7ff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, layout.centerY, shieldRadius, -Math.PI * 0.68, Math.PI * 0.68);
        ctx.stroke();
      }
      const measuredBarWidth = Math.max(enemy.width, Math.round(layout.width * 0.72));
      if (hunt && enemy.crowned) drawCrown(ctx, Math.max(Math.round(layout.top) - 13, 19 - enemy.y - enemy.height / 2), hunt / 4100);
      const healthBarWidth = measuredBarWidth + measuredBarWidth % 2;
      if (!enemy.quickFodder || enemy.health < enemy.maxHealth) drawHealthBar(
        ctx,
        -healthBarWidth / 2,
        Math.round(layout.top + this.boost * layout.height * 0.16) - 8,
        healthBarWidth,
        enemy.health / enemy.maxHealth,
        enemy.quickFodder === false ? '#ffb959' : '#69f3b4'
      );
      ctx.restore();
    }
  }

  drawBoss(boss, casualQuick = false) {
    const { ctx } = this;
    const sprite = getBossSprite(boss.archetype);
    const hitOffset = hitRenderOffset(boss, this.reducedEffects);
    const guardian = boss.trial != null;
    if (guardian && boss.phase === 2) drawAwakening(ctx, boss, this.reducedEffects);
    if (guardian && boss.shieldActive) drawCrownGuard(ctx, boss, this.reducedEffects);
    if (casualQuick && boss.attackProfileId === 'quick_boss') drawNeedleCrown(ctx, boss);
    const authored = this.characterSprites.draw(ctx, { ...boss, x: boss.x + hitOffset.x, y: boss.y + hitOffset.y }, this.sizeActor({
      kind: 'boss',
      scale: guardian ? 0.96 : casualQuick ? 1.22 : 1,
      offsetY: guardian ? 16 : 0,
      id: boss.visualId ?? boss.archetype
    }));

    if (!authored) {
      ctx.save();
      ctx.translate(boss.x + boss.width / 2, boss.y + boss.height / 2);
      ctx.rotate(boss.rotation);
      ctx.shadowBlur = 26;
      ctx.shadowColor = sprite.glow ?? boss.color;
      drawPixelSprite(ctx, sprite, Math.max(boss.width, boss.height) + 10);
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    drawHealthBar(ctx, 170, 22, 460, boss.health / boss.maxHealth,
      guardian && boss.shieldActive ? '#ffd56e' : guardian && boss.phase === 2 ? boss.color : '#ff586c');
    if (this.landscape?.active && !guardian && boss.name) {
      ctx.save();
      ctx.font = 'bold 21px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff1ba';
      ctx.fillText(boss.name, 400, 51, 440);
      ctx.restore();
    }
    if (guardian) {
      ctx.save();
      ctx.fillStyle = '#fff1ba';
      ctx.fillRect(169 + 460 * boss.awakenAt, 19, 2, 10);
      ctx.font = this.landscape?.active ? 'bold 21px sans-serif' : 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText((boss.phase === 2 ? 'Ⅱ  ' : 'Ⅰ  ') + (guardianSignatureActive(boss) ? boss.moveName : boss.name), 400, 47);
      ctx.restore();
    }
  }

  drawDeathVisuals(visuals) {
    for (const visual of visuals) {
      this.characterSprites.draw(this.ctx, visual, this.sizeActor({
        kind: visual.kind,
        id: visual.id,
        weaponId: visual.weaponId,
        ...(visual.scale ? { scale: visual.scale } : {})
      }));
    }
  }

  drawSceneAnchor(anchor, worldTimeMs) {
    const { ctx } = this;
    const x = anchor.x + anchor.width / 2;
    const y = anchor.y + anchor.height / 2;
    const pulse = 1 + Math.sin(worldTimeMs / 240) * 0.08;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = '#5ee7ff';
    ctx.fillStyle = '#0b2430';
    ctx.lineWidth = 3;
    ctx.fillRect(-18, -18, 36, 36);
    ctx.strokeRect(-18, -18, 36, 36);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#f7fbff';
    ctx.strokeRect(-9, -9, 18, 18);
    ctx.fillStyle = '#5ee7ff';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
    ctx.fillStyle = '#d8fbff';
    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('射击 · 静滞锚点', x, y + 38);
  }

  drawGems(gems, player) {
    if (!gems.length) return;
    this.ctx.save();
    for (const gem of gems) {
      drawLootPickup(this.ctx, gem, this.lootArt, this.reducedEffects, 1 + this.boost * 0.76);
      if (gem.type === 'weapon') {
        this.drawWeaponGemLabel(gem, player);
      }
    }
    this.ctx.restore();
  }

  drawWeaponGemLabel(gem, player) {
    const { ctx } = this;
    const preview = gem.pickupPreview ?? {};
    const name = gem.label ?? `${gem.weaponName ?? gem.weaponId}宝石`;
    const detail = preview.detail ?? '拾取后切换武器';
    const toneColor = {
      danger: '#ff5a6f',
      safe: '#72f1a5',
      gain: '#74d7ff'
    }[preview.tone] ?? '#d8e7f5';
    const centerX = gem.x + gem.width / 2;
    // Show the comparison before the 110-unit magnet starts pulling the drop.
    const showDetail = preview.tone === 'danger' || !player || distance(gem, player) < 160;

    ctx.save();
    const zoom = this.boost ? 1.08 * (1 + this.boost) : 1;
    if (zoom !== 1) ctx.scale(zoom, zoom);
    ctx.font = '12px Consolas, monospace';
    const width = Math.ceil(Math.max(ctx.measureText(name).width, showDetail ? ctx.measureText(detail).width : 0) + 14);
    const height = showDetail ? 33 : 19;
    const left = Math.round(clamp(centerX / zoom - width / 2, 4, this.width / zoom - width - 4));
    const below = (gem.y + gem.height) / zoom + 7;
    const desiredTop = below + height <= this.height / zoom - 4 ? below : gem.y / zoom - height - 14;
    const top = Math.round(clamp(desiredTop, 4, this.height / zoom - height - 4));

    ctx.globalAlpha = showDetail ? 0.9 : 0.76;
    ctx.fillStyle = '#050a12';
    ctx.fillRect(left, top, width, height);
    ctx.globalAlpha = 1;
    ctx.fillStyle = preview.tone === 'danger' ? toneColor : gem.color;
    ctx.fillRect(left, top + 2, 2, height - 4);
    ctx.fillStyle = '#f7fbff';
    ctx.fillText(name, left + 7, top + 14);
    if (showDetail) {
      ctx.fillStyle = toneColor;
      ctx.fillText(detail, left + 7, top + 27);
    }
    ctx.restore();
  }

  drawParticles(particles, floaters, rings = [], guardian = false) {
    const { ctx } = this;
    for (const ring of rings) {
      const progress = 1 - clamp(ring.lifeMs / ring.maxLifeMs, 0, 1);
      const alpha = clamp(ring.lifeMs / ring.maxLifeMs, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(1, ring.lineWidth * alpha);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.startRadius + (ring.radius - ring.startRadius) * progress, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const particle of particles) {
      const alpha = clamp(particle.lifeMs / particle.maxLifeMs, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    ctx.globalAlpha = 1;

    ctx.font = `700 ${Math.round(14 + 10 * this.boost)}px "Courier New", monospace`;
    ctx.textAlign = 'center';
    for (const floater of floaters) {
      const y = guardian && floater.x > 110 && floater.x < 690 ? Math.max(66, floater.y) : floater.y;
      const alpha = clamp(1.6 * floater.lifeMs / floater.maxLifeMs, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#07121e';
      ctx.fillText(floater.value, floater.x + 1, y + 2);
      ctx.fillStyle = floater.color;
      ctx.fillText(floater.value, floater.x, y);
    }
    ctx.globalAlpha = 1;
  }
}

function createImage(src) {
  if (!globalThis.Image) return null;
  const image = new Image();
  image.src = src;
  return image;
}

function drawPixelSprite(ctx, sprite, visualSize) {
  const pixelSize = Math.max(1, Math.floor(visualSize / Math.max(sprite.width, sprite.height)));
  const width = sprite.width * pixelSize;
  const height = sprite.height * pixelSize;
  const originX = Math.round(-width / 2);
  const originY = Math.round(-height / 2);

  for (let y = 0; y < sprite.pixels.length; y += 1) {
    const row = sprite.pixels[y];
    for (let x = 0; x < row.length; x += 1) {
      const key = row[x];
      if (key === '.') continue;
      ctx.fillStyle = sprite.palette[key];
      ctx.fillRect(originX + x * pixelSize, originY + y * pixelSize, pixelSize, pixelSize);
    }
  }
}

function drawTriangle(ctx, size) {
  const half = size / 2;
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(-half, -half);
  ctx.lineTo(-half, half);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawCrownGuard(ctx, boss, reduced) {
  ctx.save();
  ctx.translate(boss.x + boss.width / 2, boss.y + boss.height / 2);
  if (!reduced) ctx.rotate(boss.rotation * 0.58);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.fillStyle = '#d578224d';
    ctx.beginPath();
    ctx.moveTo(-28, -58);
    ctx.lineTo(0, -70);
    ctx.lineTo(28, -58);
    ctx.lineTo(0, -44);
    ctx.fill();
    ctx.strokeStyle = '#ffd474';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-22, -61);
    ctx.lineTo(0, -70);
    ctx.lineTo(22, -61);
    ctx.stroke();
    ctx.fillStyle = '#fff4ab';
    ctx.fillRect(-2, -73, 4, 10);
    ctx.fillRect(-5, -70, 10, 4);
  }
  ctx.restore();
}

function drawNeedleCrown(ctx, boss) {
  const cast = boss.attackState;
  const warning = boss.attackTelegraphs?.[0];
  if (cast?.phase !== 'telegraph' || !warning?.chargeMs
    || !['needle_rain', 'crossfire'].includes(cast.patternId)) return;
  const open = Math.min(1, cast.elapsedMs / warning.chargeMs);
  const spread = 0.11 + open * 0.38;
  ctx.save();
  ctx.translate(boss.x + boss.width / 2, boss.y + boss.height * 0.23);
  ctx.rotate(-2 * spread);
  ctx.fillStyle = '#fff4c9';
  ctx.strokeStyle = '#79452d';
  ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(-4, -8); ctx.lineTo(1, -32 - open * 13); ctx.lineTo(4, -10);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.rotate(spread);
  }
  ctx.restore();
}

function drawHealthBar(ctx, x, y, width, ratio, color = '#00ff88') {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillRect(x, y, width, 4);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * clamp(ratio, 0, 1), 4);
  ctx.restore();
}

function resolveCharacterLayout(entity, metrics, offsetY = 0) {
  if (!metrics) {
    const size = Math.max(entity.width, entity.height) + 8;
    return { width: size, height: size, top: -size / 2, centerY: 0 };
  }

  const top = entity.height / 2 - metrics.anchorY + offsetY;
  return {
    width: metrics.drawWidth,
    height: metrics.drawHeight,
    top,
    centerY: Math.round(top + metrics.drawHeight / 2)
  };
}
