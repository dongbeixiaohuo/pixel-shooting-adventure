import { ComboTracker } from '../core/combo-tracker.js';
import { getActionTimeMs } from '../core/action-cost-table.js';
import { calculateThreat } from '../core/threat-system.js';
import { TimeController } from '../core/time-controller.js';
import { applyUpgrade, createPlayerProgression, createUpgradeDraft, getUpgradeQuote } from '../core/progression.js';
import { applyWeaponGemPickup, createFinisherProjectile, createProjectiles, getNextWeaponId, getWeaponStats, tryEvolveWeapon, WEAPON_MASTERIES, WEAPON_ORDER, WEAPONS } from '../core/weapon-system.js';
import { getWeaponEffectProfile } from '../core/weapon-effect-profiles.js';
import { clamp, distance, normalize } from '../core/math.js';
import { resolveIncomingDamage, resolvePlayerProjectileHits, resolveProjectileParries } from './combat-system.js';
import { advanceCharacterVisual, advanceDeathVisuals, createCharacterVisual, createDeathVisual, setCharacterVisualState } from './character-visual-system.js';
import { updateBoss as updateBossBehavior, updateEnemies as updateEnemyBehaviors } from './enemy-ai-system.js';
import { buildEncounter, getThemeForLevel } from './encounter-system.js';
import { getHostileAttackProfile } from './hostile-attack-data.js';
import { HostileAttackDirector } from './hostile-attack-system.js';
import { advanceHostileVisual, setHostileVisualState } from './hostile-visual-system.js';
import { InputManager } from './input-manager.js';
import { cancelPlayerAttack, createPlayerAttackState, updatePlayerAttack } from './player-attack-system.js';
import { updateGems, updateProjectiles } from './motion-system.js';
import { CAMPAIGN_ENDING, GEM_LABELS, GAME_TITLE, HIDDEN_TRIAL_ENDING, getBossDeathLine, getChapterForLevel, getLevelIntroLine, getMemoryFragment } from './narrative-data.js';
import { ParticleSystem } from './particle-system.js';
import { Renderer } from './renderer.js';
import { addGems as addGemReward, collectGems, createGemDrop, createWeaponGemDrop, getBossGemDrops, getEnemyGemDrops, getGemName, getWeaponGemPickupPreview } from './resource-system.js';
import { WORLD } from './world-data.js';
import { AudioFeedback } from './audio-system.js';
import { getMusicKeyForScene } from './music-data.js';
import { WeaponEffectSystem } from './weapon-effect-system.js';
import { WeaponTriggerSystem } from './weapon-trigger-system.js';
import {
  CAMPAIGN_COMPLETION_SCORE_BONUS,
  CAMPAIGN_FINAL_LEVEL,
  HIDDEN_TRIAL_CHAPTER,
  HIDDEN_TRIAL_RARE_REWARD_IDS,
  HIDDEN_TRIAL_SCORE_BONUS,
  HIDDEN_TRIAL_STAGE_COUNT,
  HIDDEN_TRIAL_THEME,
  buildHiddenTrialStage,
  calculateHiddenTrialStake
} from './hidden-trial-system.js';
import {
  claimLongTermChallenge as claimChallengeReward,
  createLongTermProgress,
  getLongTermChallengeState,
  getResonanceBonuses,
  getResonanceInvestment,
  investResonance,
  recordLongTermRun
} from './long-term-challenge-system.js';

const LOCAL_LEADERBOARD_KEY = 'prism-era-build-leaderboard-v1';
const PROFILE_STORAGE_KEY = 'prism-era-collection-profile-v1';
const PLAYER_LEADERBOARD_LIMIT = 10;
const DEFAULT_PLAYER_NAME = '匿名猎手';
const WEAPON_ART = {
  basic_knife: { artKey: 'blade', artLabel: '投射刃', weaponClass: 'projectile' },
  combat_knife: { artKey: 'dagger', artLabel: '棱面刃', weaponClass: 'projectile' },
  pierce_lance: { artKey: 'lance', artLabel: '穿透枪', weaponClass: 'pierce' },
  orbit_blade: { artKey: 'orbit', artLabel: '回旋刃', weaponClass: 'orbit' },
  scatter_fang: { artKey: 'scatter', artLabel: '散射牙', weaponClass: 'scatter' },
  pulse_rifle: { artKey: 'rifle', artLabel: '脉冲枪', weaponClass: 'rifle' },
  void_repeater: { artKey: 'repeater', artLabel: '虚空枪', weaponClass: 'control' },
  thunder_bow: { artKey: 'bow', artLabel: '雷弓', weaponClass: 'chain' },
  chrono_cannon: { artKey: 'cannon', artLabel: '重炮', weaponClass: 'blast' },
  singularity_lotus: { artKey: 'lotus', artLabel: '奇点莲', weaponClass: 'pull' },
  starfall_staff: { artKey: 'staff', artLabel: '星术杖', weaponClass: 'magic' },
  prism_beam: { artKey: 'beam', artLabel: '棱光束', weaponClass: 'beam' },
  rune_codex: { artKey: 'codex', artLabel: '符文书', weaponClass: 'zone' },
  spirit_bell: { artKey: 'bell', artLabel: '灵契铃', weaponClass: 'summon' },
  corrosive_hex: { artKey: 'hex', artLabel: '咒瓶', weaponClass: 'curse' }
};

export class GameEngine {
  constructor(canvas, ui, options = {}) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.ui = ui;
    this.storage = options.storage ?? getDefaultStorage();
    this.leaderboardClient = options.leaderboardClient ?? null;
    this.sharedLeaderboard = [];
    this.leaderboardSource = 'local';
    this.leaderboardBoard = 'weekly';
    this.leaderboardMeta = null;
    this.leaderboardRun = null;
    this.pendingLeaderboardRun = null;
    this.pendingLeaderboardSubmission = null;
    this.profile = readPersistentProfile(this.storage);
    this.savedLeaderboard = readSavedLeaderboard(this.storage);
    this.random = options.random ?? Math.random;
    this.hostileAttackDirector = new HostileAttackDirector({ random: this.random });
    this.audio = options.audio ?? new AudioFeedback();
    this.musicEnabled = this.profile.settings?.musicEnabled !== false;
    this.audio?.setMusicEnabled?.(this.musicEnabled);
    this.input = options.input ?? new InputManager();
    this.particles = new ParticleSystem();
    this.fps = 0;
    this.lastFrameAt = 0;
    this.lastShotAt = -Infinity;
    this.skillReadyAt = 0;
    this.lastForgeReady = false;
    this.diagnosticsVisible = false;
    this.message = '选择模式开始。';
    this.messagePriorityMs = 0;
    this.state = 'menu';
    this.paused = false;
    this.upgradeOpen = false;
    this.armoryOpen = false;
    this.presentationMode = false;
    this.currentPlayerName = DEFAULT_PLAYER_NAME;
    this.resetRun('normal');
  }

  startLoop() {
    requestAnimationFrame((time) => this.frame(time));
  }

  frame(timestamp) {
    if (globalThis.document?.visibilityState === 'hidden') {
      this.lastFrameAt = timestamp;
      requestAnimationFrame((time) => this.frame(time));
      return;
    }

    const deltaMs = this.lastFrameAt ? Math.min(50, timestamp - this.lastFrameAt) : 16.67;
    this.lastFrameAt = timestamp;
    this.fps = this.fps * 0.9 + (1000 / deltaMs) * 0.1;

    this.handleGlobalInput();

    if (!this.areGameplayControlsEnabled()) {
      this.input.releaseVirtualControls?.();
    }

    if (this.areGameplayControlsEnabled()) {
      this.update(deltaMs);
    } else if (this.state === 'gameover') {
      advanceDeathVisuals(this.deathVisuals, deltaMs);
    }

    const snapshot = this.getSnapshot();
    this.renderer.render(snapshot);
    this.ui.updateHud(snapshot);
    this.ui.updateArmory?.(snapshot.armory);
    this.ui.updateDiagnostics(snapshot, this.fps);
    this.input.endFrame();

    requestAnimationFrame((time) => this.frame(time));
  }

  start(mode = 'normal', playerName = this.currentPlayerName) {
    this.currentPlayerName = sanitizePlayerName(playerName);
    this.resetRun(mode);
    this.state = 'playing';
    this.activateAudio();
    this.paused = false;
    this.upgradeOpen = false;
    this.armoryOpen = false;
    this.ui.showMenu(false);
    this.ui.showGameOver(false);
    this.ui.showPause(false);
    this.ui.showUpgrade(false);
    this.ui.showArmory?.(false);
    this.ui.showFinale?.(false);
    this.spawnLevel();
    this.beginLeaderboardRun(mode);
  }

  activateAudio() {
    const active = this.audio?.activate?.() ?? false;
    this.audio?.setMusicEnabled?.(this.musicEnabled);
    this.syncMusic({ fadeMs: 520 });
    return active;
  }

  restart() {
    this.start(this.mode);
  }

  resume() {
    this.paused = false;
    this.audio?.setMusicPaused?.(false);
    this.ui.showPause(false);
  }

  quit() {
    this.cancelAttack();
    this.state = 'menu';
    this.paused = false;
    this.audio?.setMusicPaused?.(false);
    this.syncMusic({ fadeMs: 700 });
    this.upgradeOpen = false;
    this.armoryOpen = false;
    this.ui.updateStartLeaderboard?.(
      this.getLeaderboardEntries(),
      this.leaderboardSource,
      this.leaderboardMeta
    );
    this.ui.showMenu(true);
    this.ui.showPause(false);
    this.ui.showGameOver(false);
    this.ui.showUpgrade(false);
    this.ui.showArmory?.(false);
    this.ui.showFinale?.(false);
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    const profile = this.getPersistentProfile();
    profile.settings ??= {};
    profile.settings.musicEnabled = this.musicEnabled;
    writePersistentProfile(this.storage, profile);
    this.audio?.setMusicEnabled?.(this.musicEnabled);
    this.ui.updateMusicEnabled?.(this.musicEnabled);
    if (this.musicEnabled) this.syncMusic({ fadeMs: 260 });
    return this.musicEnabled;
  }

  syncMusic(options = {}) {
    const key = getMusicKeyForScene({
      state: this.state,
      level: this.level,
      boss: this.boss
    });
    this.audio?.setMusic?.(key, options);
    return key;
  }

  closeUpgrade() {
    this.upgradeOpen = false;
    this.ui.showUpgrade(false);
  }

  openUpgrade() {
    if (this.state !== 'playing' || this.paused || this.armoryOpen) {
      return;
    }

    this.cancelAttack();
    this.upgradeOpen = true;
    this.refreshUpgradeOptions();
    this.ui.showUpgrade(true);
  }

  closeArmory() {
    this.armoryOpen = false;
    this.ui.showArmory?.(false);
  }

  toggleCinematic() {
    this.presentationMode = !this.presentationMode;
    this.setMessage(this.presentationMode ? '传播模式：隐藏资源噪音，保留战斗高光。' : '传播模式关闭。', 1200);
  }

  openArmory() {
    if (this.state !== 'playing' || this.paused || this.upgradeOpen) {
      return;
    }

    this.cancelAttack();
    this.armoryOpen = true;
    this.ui.updateArmory?.(this.getArmoryState());
    this.ui.showArmory?.(true);
  }

  resetRun(mode) {
    this.hostileAttackDirector?.clear?.({
      sources: this.boss ? [...(this.enemies ?? []), this.boss] : (this.enemies ?? []),
      projectiles: this.enemyProjectiles ?? [],
      reason: 'run-reset'
    });
    this.mode = mode;
    this.level = 1;
    this.score = 0;
    this.worldTimeMs = 0;
    this.fireClockMs = 0;
    this.nextLevelDelayMs = 0;
    this.lastShotAt = -Infinity;
    this.attackState = createPlayerAttackState();
    this.attackOrdinal = 0;
    this.lastHostileAttackOrdinal = 0;
    this.skillReadyAt = 0;
    this.lastForgeReady = false;
    this.messagePriorityMs = 0;
    this.time = new TimeController();
    this.combo = new ComboTracker();
    this.progression = createPlayerProgression();
    this.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
    this.upgradeDraft = [];
    this.upgradeDraftCharges = 0;
    this.upgradeDraftLevel = 1;
    this.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1]));
    this.weaponEvolutions = {};
    this.weaponMasteries = {};
    this.profile ??= readPersistentProfile(this.storage);
    this.unlockedWeapons = [...this.profile.unlockedWeapons];
    this.hiddenRift = { ...this.profile.hiddenRift };
    this.hiddenDiscoveries = this.profile.discoveries.map((entry) => ({ ...entry }));
    this.buildHighlights = [];
    this.buildHeat = 0;
    this.lootReveals = [];
    this.lootRevealOpen = false;
    this.perfectDodges = 0;
    this.runRecorded = false;
    this.leaderboardRun = null;
    this.pendingLeaderboardRun = null;
    this.pendingLeaderboardSubmission = null;
    this.runStage = 'campaign';
    this.hiddenTrialRun = null;
    this.finalResult = null;
    this.lastMovementDistance = 0;
    this.activeWeaponId = 'basic_knife';
    this.catalysts = ['attack_core'];
    this.playerProjectiles = [];
    this.weaponEffects = new WeaponEffectSystem();
    this.weaponTriggers = new WeaponTriggerSystem();
    this.enemyProjectiles = [];
    this.enemies = [];
    this.deathVisuals = [];
    this.gemsOnMap = [];
    this.boss = null;
    this.screenImpact = createScreenImpactState();
    this.lastScreenImpactAt = -Infinity;
    this.memoryFragments = this.profile.memoryFragments.map((entry) => ({ ...entry }));
    this.seenChapterIds = new Set();
    this.player = this.createPlayer();
    this.threat = calculateThreat({ level: 1, enemies: [], projectiles: [], boss: null, timePressure: 0 });
    this.timeState = this.time.getState();
    this.setMessage(mode === 'survival' ? '生存模式：波次会持续增强。' : '普通模式：每 5 关出现 Boss。');
  }

  createPlayer() {
    const x = 96;
    const y = 290;
    return {
      x,
      y,
      width: 20,
      height: 20,
      visualScale: 1.65,
      hidden: false,
      visual: createCharacterVisual('idle', x, y),
      color: '#00ff88',
      health: 100,
      maxHealth: 100,
      shieldCharges: 0,
      invulnerableMs: 0,
      dualWield: false,
      dualWieldMs: 0,
      weaponId: this.activeWeaponId,
      facingX: 1,
      moveFrame: 0,
      pose: 'idle',
      poseMs: 0
    };
  }

  handleGlobalInput() {
    if (this.state !== 'playing') {
      return;
    }

    if (this.input.consume('Escape')) {
      if (this.upgradeOpen) {
        this.closeUpgrade();
      } else if (this.armoryOpen) {
        this.closeArmory();
      } else {
        this.paused = !this.paused;
        if (this.paused) this.cancelAttack();
        this.audio?.setMusicPaused?.(this.paused);
        this.ui.showPause(this.paused);
      }
    }

    if (this.input.consume('KeyU')) {
      if (this.upgradeOpen) {
        this.closeUpgrade();
      } else if (!this.paused) {
        this.openUpgrade();
      }
      return;
    }

    if (this.input.consume('KeyI')) {
      if (this.armoryOpen) {
        this.closeArmory();
      } else if (!this.paused && !this.upgradeOpen) {
        this.openArmory();
      }
      return;
    }

    if (this.input.consume('KeyC')) {
      if (this.input.isAnyDown(['ShiftLeft', 'ShiftRight'])) {
        this.toggleCinematic();
      }
      return;
    }

    if (this.paused || this.upgradeOpen || this.armoryOpen) {
      return;
    }

    if (this.input.consume('KeyQ')) {
      this.switchWeapon();
    }

    if (this.input.consume('KeyE')) {
      this.player.dualWield = true;
      this.player.dualWieldMs = 3600;
      this.setMessage('双持启动。', 1200);
    }

    if (this.input.consume('KeyR')) {
      if (this.input.isAnyDown(['ShiftLeft', 'ShiftRight'])) {
        this.restart();
      } else {
        this.useWeaponSkill();
      }
    }

    if (this.input.consume('Tab')) {
      this.diagnosticsVisible = !this.diagnosticsVisible;
      this.ui.showDiagnostics(this.diagnosticsVisible);
    }

    if (this.input.consume('KeyL')) {
      this.exportDiagnostics(this.input.isAnyDown(['ShiftLeft', 'ShiftRight']));
    }
  }

  update(deltaMs) {
    this.fireClockMs += deltaMs;
    this.updateScreenImpact(deltaMs);
    const movementDistance = this.movePlayer(deltaMs);
    this.lastMovementDistance = movementDistance;
    this.messagePriorityMs = Math.max(0, this.messagePriorityMs - deltaMs);

    this.attackTimeActive = false;
    this.processAttackInput();

    this.updatePlayerPose(deltaMs, movementDistance);

    this.timeState = this.time.update(deltaMs, {
      movementDistance,
      sprinting: this.input.isAnyDown(['ShiftLeft', 'ShiftRight']),
      actionActive: this.attackTimeActive
    });

    this.worldTimeMs = this.time.worldTimeMs;
    this.recalculateThreat();

    const worldDeltaMs = this.timeState.worldDeltaMs;
    this.weaponEffects.update({ realDeltaMs: deltaMs, worldDeltaMs });
    const playerProjectileDeltaMs = worldDeltaMs > 0 ? worldDeltaMs : deltaMs;
    updateProjectiles(this.playerProjectiles, playerProjectileDeltaMs, this.player, {
      targets: this.getCombatTargets(),
      onExpire: (projectile) => this.handlePlayerProjectileExpire(projectile)
    });
    if (worldDeltaMs <= 0) {
      this.handlePlayerProjectiles();
      return;
    }

    advanceCharacterVisual(this.player, worldDeltaMs);
    advanceDeathVisuals(this.deathVisuals, worldDeltaMs);
    for (const enemy of this.enemies) advanceHostileVisual(enemy, worldDeltaMs);
    if (this.boss) advanceHostileVisual(this.boss, worldDeltaMs);
    this.updateTimers(worldDeltaMs);
    this.updateSummons(worldDeltaMs);
    const existingEnemyProjectileCount = this.enemyProjectiles.length;
    updateEnemyBehaviors({
      enemies: this.enemies,
      player: this.player,
      threat: this.threat,
      deltaMs: worldDeltaMs,
      enemyProjectiles: this.enemyProjectiles,
      timeState: this.timeState,
      hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)),
      onHealText: (enemy) => this.particles.text(enemy.x, enemy.y, '+12', '#7dff9b'),
      onStatusTick: (enemy, kind) => this.handleStatusTick(enemy, kind),
      onCurseExpire: (enemy) => this.handleCurseExpire(enemy)
    });
    this.cleanupDefeatedByStatus();
    updateBossBehavior({
      boss: this.boss,
      enemies: this.enemies,
      enemyProjectiles: this.enemyProjectiles,
      player: this.player,
      threat: this.threat,
      deltaMs: worldDeltaMs,
      worldTimeMs: this.worldTimeMs,
      level: this.level,
      theme: this.getTheme(),
      timeState: this.timeState,
      hasHostileAttackProfile: (source) => Boolean(getHostileAttackProfile(source)),
      onStatusTick: (boss, kind) => this.handleStatusTick(boss, kind),
      onCurseExpire: (boss) => this.handleCurseExpire(boss)
    });
    if (this.boss?.health <= 0) {
      this.defeatBoss();
    }
    this.hostileAttackDirector.setBossMode(Boolean(this.boss));
    const hostileSources = this.boss ? [...this.enemies, this.boss] : this.enemies;
    const hostileTimeState = this.getHostileTimeState();
    this.hostileAttackDirector.update({
      sources: hostileSources,
      projectiles: this.enemyProjectiles,
      player: this.player,
      deltaMs: worldDeltaMs,
      worldTimeMs: this.worldTimeMs,
      timeState: hostileTimeState,
      onCue: (cue) => this.audio?.playHostileCue?.(cue.counterKind, cue.stage)
    });
    updateProjectiles(this.enemyProjectiles, worldDeltaMs, this.player, {
      targets: hostileSources,
      timeState: hostileTimeState,
      shouldUpdate: (projectile, index) => projectile.hostileAttack === true || index < existingEnemyProjectileCount,
      onExpire: (entity) => this.hostileAttackDirector.onEntityRemoved(entity)
    });
    this.lastHostileAttackOrdinal = this.attackOrdinal;
    updateGems(this.gemsOnMap, worldDeltaMs, this.player);
    this.particles.update(worldDeltaMs);
    this.combo.update(this.worldTimeMs);
    this.handleCollisions();
    this.advanceLevelIfClear(worldDeltaMs);
  }

  getHostileTimeState() {
    return {
      ...this.timeState,
      playerAttackCount: Math.max(0, (this.attackOrdinal ?? 0) - (this.lastHostileAttackOrdinal ?? 0))
    };
  }

  movePlayer(deltaMs) {
    const movement = this.input.getMovementVector();
    const chargePenalty = this.attackState?.phase === 'charging'
      ? (getWeaponEffectProfile(this.attackState.weaponId).charge?.movePenalty ?? 0)
      : 0;
    const speed = this.progression.speed * this.threat.modifiers.playerSpeedMultiplier * (1 - chargePenalty);
    const previous = { x: this.player.x, y: this.player.y };
    this.player.x = clamp(this.player.x + movement.x * speed * deltaMs / 1000, 0, WORLD.width - this.player.width);
    this.player.y = clamp(this.player.y + movement.y * speed * deltaMs / 1000, 0, WORLD.height - this.player.height);
    return distance(previous, this.player);
  }

  updateTimers(deltaMs) {
    this.player.invulnerableMs = Math.max(0, this.player.invulnerableMs - deltaMs);
    this.player.counterWindowMs = Math.max(0, (this.player.counterWindowMs ?? 0) - deltaMs);
    if (this.player.dualWield) {
      this.player.dualWieldMs -= deltaMs;
      if (this.player.dualWieldMs <= 0) {
        this.player.dualWield = false;
      }
    }
  }

  areGameplayControlsEnabled() {
    return this.state === 'playing'
      && !this.paused
      && !this.upgradeOpen
      && !this.armoryOpen
      && !this.lootRevealOpen;
  }

  updatePlayerPose(deltaMs, movementDistance) {
    this.player.weaponId = this.activeWeaponId;
    this.player.moveFrame = Math.floor((this.fireClockMs ?? 0) / 140) % 2;
    this.player.poseMs = Math.max(0, this.player.poseMs - deltaMs);
    if (this.player.poseMs > 0) {
      return;
    }

    this.player.pose = movementDistance > 0.01 ? 'move' : 'idle';
  }

  recalculateThreat() {
    this.threat = calculateThreat({
      level: this.level,
      enemies: this.enemies,
      projectiles: this.enemyProjectiles,
      boss: this.boss,
      timePressure: this.time.pressure
    });
  }

  getActiveWeaponStats() {
    const resonance = this.getResonanceModifiers(this.activeWeaponId);
    return getWeaponStats(this.activeWeaponId, this.weaponLevels[this.activeWeaponId], {
      damageMultiplier: resonance.damageMultiplier,
      projectileSpeedMultiplier: resonance.projectileSpeedMultiplier,
      cooldownMultiplier: resonance.cooldownMultiplier
        * this.threat.modifiers.playerCooldownMultiplier
        * (this.progression.shootCooldownMs / 200),
      evolutionRouteId: this.weaponEvolutions[this.activeWeaponId]?.id,
      masteryId: this.weaponMasteries?.[this.activeWeaponId]?.id
    });
  }

  getResonanceModifiers(weaponId) {
    return getResonanceBonuses(this.profile?.resonance?.[weaponId] ?? 0).modifiers;
  }

  processAttackInput() {
    const stats = this.getActiveWeaponStats();
    const shoot = this.input.getShootSignal();
    const previousPhase = this.attackState?.phase;
    const result = updatePlayerAttack(this.attackState, {
      profile: stats.effectProfile,
      weaponId: this.activeWeaponId,
      nowMs: this.fireClockMs,
      cooldownReady: this.fireClockMs - this.lastShotAt >= stats.cooldownMs,
      shoot
    });
    this.attackState = result.state;
    this.attackTimeActive = Boolean(
      shoot.down
      || shoot.pressed
      || shoot.released
      || previousPhase !== 'idle'
      || result.state.phase !== 'idle'
    );
    for (const command of result.commands) {
      this.handleAttackCommand(command, stats);
    }
  }

  handleAttackCommand(command, stats) {
    if (command.type === 'charge-start') {
      this.weaponEffects?.emit({
        kind: 'charge_ring',
        attackToken: command.attackToken,
        target: this.player,
        color: stats.color,
        timeDomain: 'real',
        layer: 'player',
        maxChargeMs: stats.effectProfile.charge.maxMs,
        lifeMs: stats.effectProfile.charge.maxMs + stats.effectProfile.charge.autoReleaseDelayMs
      });
      return;
    }
    if (command.type === 'charge-threshold') {
      this.weaponEffects?.emit({
        kind: 'charge_threshold',
        attackToken: command.attackToken,
        target: this.player,
        color: stats.color,
        threshold: command.threshold,
        timeDomain: 'real',
        layer: 'player',
        lifeMs: 120
      });
      this.audio?.playChargeThreshold?.(this.activeWeaponId, command.threshold);
      return;
    }
    if (command.type === 'windup-start') {
      setCharacterVisualState(this.player, 'windup', command.durationMs, { restart: true });
      const target = this.getNearestTarget(this.player);
      this.weaponEffects?.emit({
        kind: 'windup_marker',
        attackToken: command.attackToken,
        x: target?.x ?? this.player.x + 180,
        y: target?.y ?? this.player.y + this.player.height / 2,
        color: stats.color,
        timeDomain: 'real',
        layer: 'ground',
        lifeMs: command.durationMs
      });
      return;
    }
    if (command.type === 'fire') {
      this.weaponEffects?.removeWhere((effect) => (
        effect.attackToken === command.attackToken
        && (effect.kind === 'charge_ring' || effect.kind === 'windup_marker')
      ));
      this.releaseAttack(command, stats);
    }
  }

  cancelAttack() {
    const attackToken = this.attackState?.attackToken;
    if (attackToken) {
      this.weaponEffects?.removeWhere((effect) => effect.attackToken === attackToken);
    }
    this.attackState = cancelPlayerAttack(this.attackState);
  }

  tryShoot() {
    const stats = this.getActiveWeaponStats();
    const shotClockMs = this.fireClockMs ?? this.worldTimeMs;
    if (shotClockMs - this.lastShotAt < stats.cooldownMs) {
      return;
    }

    this.releaseAttack({
      type: 'fire',
      startsCycle: true,
      endsCycle: true,
      attackToken: `${this.activeWeaponId}:${shotClockMs}`,
      sequenceIndex: 0,
      damageScale: stats.effectProfile.baseDamageScale ?? 1,
      release: {
        projectileCount: stats.effectProfile.projectileCount ?? stats.projectileCount,
        chargeRatio: 0,
        finisherDamageScale: 0
      }
    }, stats);
  }

  releaseAttack(command, stats) {
    const level = this.weaponLevels[this.activeWeaponId];

    const shotClockMs = this.fireClockMs ?? this.worldTimeMs;
    if (command.startsCycle) {
      this.lastShotAt = shotClockMs;
      this.attackOrdinal = (this.attackOrdinal ?? 0) + 1;
      this.queueAction('shoot');
    }

    this.player.pose = 'shoot';
    this.player.poseMs = 150;
    setCharacterVisualState(this.player, 'attack', 280, { restart: true });
    const origin = {
      x: this.player.x + this.player.width + 4,
      y: this.player.y + this.player.height / 2
    };
    const target = this.getNearestTarget(origin);
    const targetPoint = target
      ? { x: target.x, y: target.y }
      : { x: origin.x + 220, y: origin.y };
    const direction = normalize({ x: targetPoint.x - origin.x, y: targetPoint.y - origin.y });
    if (direction.x !== 0) {
      const facingX = Math.sign(direction.x);
      this.player.facingX = facingX;
      this.player.visual.facingX = facingX;
    }
    const projectiles = createProjectiles({
      weaponId: this.activeWeaponId,
      level,
      origin,
      direction,
      targetPoint,
      owner: 'player',
      dualWield: this.player.dualWield,
      attackId: command.attackToken,
      attackOrdinal: this.attackOrdinal,
      sequenceIndex: command.sequenceIndex,
      damageScale: command.damageScale,
      release: command.release,
      modifiers: {
        cooldownMultiplier: this.threat.modifiers.playerCooldownMultiplier,
        evolutionRouteId: this.weaponEvolutions[this.activeWeaponId]?.id,
        masteryId: this.weaponMasteries?.[this.activeWeaponId]?.id
      }
    });

    for (const projectile of projectiles) {
      this.applyPlayerProjectileUpgrades(projectile);
      this.applyCounterWindow(projectile);
      this.pushPlayerProjectiles([projectile]);
    }

    this.emitWeaponReleaseEffect(this.activeWeaponId, { origin, targetPoint, direction, projectiles, command });

    if (this.activeWeaponId === 'pulse_rifle' && this.audio?.playBurstLayer) {
      this.audio.playBurstLayer(this.activeWeaponId, command.sequenceIndex ?? 0);
    } else {
      this.audio?.playShot?.(stats);
    }
  }

  emitWeaponReleaseEffect(weaponId, { origin, targetPoint, direction, projectiles, command }) {
    const profile = getWeaponEffectProfile(weaponId);
    const visibleProjectile = projectiles.find((projectile) => !projectile.hiddenProjectile) ?? projectiles[0];
    this.weaponEffects?.emit({
      kind: 'release_signature',
      weaponId,
      visualType: profile.projectileVisual,
      x: origin.x,
      y: origin.y,
      width: clamp(visibleProjectile?.width ?? 8, 6, 18),
      height: clamp(visibleProjectile?.height ?? 8, 6, 18),
      radius: clamp(visibleProjectile?.radius ?? 5, 4, 12),
      direction,
      color: visibleProjectile?.color ?? '#f7fbff',
      sequenceIndex: command.sequenceIndex ?? 0,
      chargeRatio: command.release?.chargeRatio ?? 0,
      lifeMs: 140,
      timeDomain: 'real',
      layer: 'combat'
    });

    let effect = null;
    if (weaponId === 'singularity_lotus') {
      const field = projectiles.find((projectile) => projectile.persistentType === 'singularity');
      if (field) {
        effect = {
          kind: 'singularity',
          x: field.x + field.width / 2,
          y: field.y + field.height / 2,
          radius: field.zoneRadius,
          activationDelayMs: field.activationDelayMs,
          lifeMs: field.maxLifeMs,
          layer: 'ground'
        };
      }
    } else if (weaponId === 'starfall_staff') {
      effect = { kind: 'star_marker', x: targetPoint.x, y: targetPoint.y, lifeMs: 320, layer: 'ground' };
    } else if (weaponId === 'rune_codex') {
      effect = { kind: 'codex_pages', x: targetPoint.x, y: targetPoint.y, lifeMs: 220, layer: 'combat' };
    } else if (weaponId === 'spirit_bell') {
      effect = { kind: 'bell_wave', x: origin.x, y: origin.y, lifeMs: 420, layer: 'ground' };
    } else if (weaponId === 'chrono_cannon') {
      effect = { kind: 'chrono_hitstop', x: origin.x, y: origin.y, radius: 34, lifeMs: 140, layer: 'combat' };
    }
    if (effect) {
      this.weaponEffects?.emit(effect);
    }
  }

  updateSummons(deltaMs) {
    const summons = this.playerProjectiles.filter((projectile) => projectile.summon);
    if (summons.length === 0) {
      return;
    }

    const playerCenter = {
      x: this.player.x + this.player.width / 2,
      y: this.player.y + this.player.height / 2
    };

    for (const summon of summons) {
      summon.summonAngle = (summon.summonAngle ?? 0) + deltaMs / 620;
      const orbitRadius = summon.summonOrbitRadius ?? 42;
      summon.x = playerCenter.x + Math.cos(summon.summonAngle) * orbitRadius - summon.width / 2;
      summon.y = playerCenter.y + Math.sin(summon.summonAngle) * orbitRadius - summon.height / 2;

      summon.summonCooldownMs = Math.max(0, (summon.summonCooldownMs ?? 0) - deltaMs);
      if (summon.summonCooldownMs > 0) {
        continue;
      }

      const target = this.getNearestEntityTarget({
        x: summon.x + summon.width / 2,
        y: summon.y + summon.height / 2
      });
      if (!target) {
        continue;
      }

      const direction = normalize({
        x: target.x + target.width / 2 - (summon.x + summon.width / 2),
        y: target.y + target.height / 2 - (summon.y + summon.height / 2)
      });
      const speed = summon.summonedBoltSpeed ?? 640;
      this.pushPlayerProjectiles([{
        owner: 'player',
        weaponId: summon.weaponId,
        weaponClass: 'summon',
        damageType: 'magic',
        summonedBolt: true,
        x: summon.x + summon.width / 2,
        y: summon.y + summon.height / 2,
        width: Math.max(5, Math.floor(summon.width * 0.62)),
        height: Math.max(5, Math.floor(summon.height * 0.62)),
        radius: Math.max(4, summon.radius * 0.58),
        vx: direction.x * speed,
        vy: direction.y * speed,
        damage: summon.damage,
        color: summon.color,
        lifeMs: 1600,
        pierceLeft: 1,
        homingStrength: 1.8,
        homingRange: 180,
        visualType: 'spirit_bolt',
        trailType: 'spirit_tail',
        trailMaxSegments: 6,
        trail: [],
        impactVisual: 'spirit_spark',
        attackId: summon.attackId,
        evolutionPath: summon.evolutionPath,
        ageMs: 0
      }]);
      summon.summonCooldownMs = summon.summonFireCooldownMs ?? 520;
      this.weaponEffects?.emit({
        kind: 'spirit_muzzle',
        x: summon.x + summon.width / 2,
        y: summon.y + summon.height / 2,
        lifeMs: 160,
        layer: 'combat'
      });
      this.particles?.burst?.(summon.x + summon.width / 2, summon.y + summon.height / 2, summon.color, 4, { size: 2, lifeMs: 180 });
    }
  }

  handlePlayerProjectileExpire(projectile) {
    const terminal = projectile.terminalEvent;
    if (!terminal) {
      return;
    }

    const event = {
      weaponId: projectile.weaponId,
      attackId: projectile.attackId,
      ...terminal
    };
    if ((event.damage ?? 0) > 0) {
      this.pushPlayerProjectiles([createFinisherProjectile(event)]);
    }
    this.weaponEffects?.emit({
      ...event,
      lifeMs: event.durationMs ?? 260,
      layer: event.layer ?? 'combat'
    });
    if (!['prism_afterimage', 'spirit_return', 'curse_shatter'].includes(event.kind)) {
      this.audio?.playWeaponSpecial?.(projectile.weaponId);
    }
  }

  handleStatusTick(target, kind) {
    if (kind !== 'toxic_drip') {
      return;
    }
    setHostileVisualState(target, 'hurt');
    this.weaponEffects?.emit({
      kind,
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
      damage: 0,
      lifeMs: 220,
      layer: 'ground'
    });
  }

  handleCurseExpire(target) {
    if (target.curseSourceWeaponId !== 'corrosive_hex') {
      return;
    }
    this.weaponEffects?.emit({
      kind: 'curse_shatter',
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
      damage: 0,
      lifeMs: 260,
      layer: 'ground'
    });
  }

  emitCorrosiveMist(target) {
    if (target?.curseSourceWeaponId !== 'corrosive_hex') {
      return;
    }
    this.weaponEffects?.emit({
      kind: 'corrosive_mist',
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
      damage: 0,
      lifeMs: 360,
      layer: 'ground'
    });
    target.curseSourceWeaponId = null;
  }

  useWeaponSkill() {
    if (this.worldTimeMs < this.skillReadyAt) {
      return;
    }

    this.skillReadyAt = this.worldTimeMs + 6500;
    const center = {
      x: this.player.x + this.player.width / 2,
      y: this.player.y + this.player.height / 2
    };

    for (let i = 0; i < 12; i += 1) {
      const angle = i / 12 * Math.PI * 2;
      const bullets = createProjectiles({
        weaponId: this.activeWeaponId,
        level: Math.max(this.weaponLevels[this.activeWeaponId], 3),
        origin: center,
        direction: { x: Math.cos(angle), y: Math.sin(angle) },
        owner: 'player',
        modifiers: {
          evolutionRouteId: this.weaponEvolutions[this.activeWeaponId]?.id,
          masteryId: this.weaponMasteries?.[this.activeWeaponId]?.id
        }
      });
      this.applyPlayerProjectileUpgrades(bullets[0]);
      this.pushPlayerProjectiles([bullets[0]]);
    }

    this.particles.burst(center.x, center.y, '#ffffff', 28, { lifeMs: 500 });
    this.particles.shockwave?.(center.x, center.y, '#ffffff', { radius: 96, lifeMs: 520, width: 5 });
    if (this.audio?.playWeaponSpecial) {
      this.audio.playWeaponSpecial(this.activeWeaponId);
    } else {
      this.audio?.playHighlight?.();
    }
    this.setMessage('武器技能释放。', 1200);
    this.queueAction('weaponSkill');
  }

  switchWeapon() {
    this.cancelAttack();
    let next = getNextWeaponId(this.activeWeaponId);
    while (!this.unlockedWeapons.includes(next)) {
      next = getNextWeaponId(next);
    }
    this.activeWeaponId = next;
    this.progression.weaponLevel = this.weaponLevels[this.activeWeaponId];
    this.setMessage(`切换武器：${this.getWeaponDisplay().name}`, 1200);
    this.queueAction('switchWeapon');
  }

  queueAction(action) {
    this.time.queueActionTime(getActionTimeMs(action));
  }

  pushPlayerProjectiles(entries) {
    const cappedPersistentTypes = new Set(['void_rift', 'singularity', 'rune_zone', 'corrosive_pool']);
    for (const entry of entries.filter(Boolean)) {
      if (cappedPersistentTypes.has(entry.persistentType)) {
        while (this.playerProjectiles.filter((projectile) => projectile.persistentType === entry.persistentType).length >= 3) {
          const oldestIndex = this.playerProjectiles.findIndex((projectile) => projectile.persistentType === entry.persistentType);
          this.playerProjectiles.splice(oldestIndex, 1);
        }
      }
      while (this.playerProjectiles.length >= 220) {
        this.playerProjectiles.shift();
      }
      this.playerProjectiles.push(entry);
    }
  }

  applyPlayerProjectileUpgrades(projectile) {
    const sizeMultiplier = this.progression.bladeSizeMultiplier ?? 1;
    const damageMultiplier = this.progression.bladeDamageMultiplier ?? 1;
    const pierceBonus = this.progression.bladePierceBonus ?? 0;
    if (sizeMultiplier <= 1 && damageMultiplier <= 1 && pierceBonus <= 0) {
      return projectile;
    }

    projectile.width = Math.round(projectile.width * sizeMultiplier);
    projectile.height = Math.round(projectile.height * sizeMultiplier);
    if (Number.isFinite(projectile.radius)) {
      projectile.radius = Math.round(projectile.radius * sizeMultiplier);
    }
    projectile.damage = Math.max(1, Math.round(projectile.damage * damageMultiplier));
    projectile.pierceLeft = Math.max(1, (projectile.pierceLeft ?? 1) + pierceBonus);
    return projectile;
  }

  applyCounterWindow(projectile) {
    if ((this.player.counterWindowMs ?? 0) <= 0) {
      return projectile;
    }

    projectile.countered = true;
    projectile.damage = Math.ceil(projectile.damage * 2.4);
    projectile.width += 4;
    projectile.height += 4;
    projectile.radius = Number.isFinite(projectile.radius) ? projectile.radius + 4 : projectile.radius;
    projectile.pierceLeft += 1;
    projectile.color = '#f7fbff';
    this.player.counterWindowMs = Math.max(0, this.player.counterWindowMs - 420);
    return projectile;
  }

  spawnLevel() {
    this.hostileAttackDirector?.clear?.({
      sources: this.boss ? [...this.enemies, this.boss] : this.enemies,
      projectiles: this.enemyProjectiles,
      reason: 'level-reset'
    });
    this.enemies = [];
    this.enemyProjectiles = [];
    this.playerProjectiles = [];
    this.weaponEffects.clear();
    this.weaponTriggers.clear();
    this.boss = null;
    this.nextLevelDelayMs = 0;

    const encounter = buildEncounter({ level: this.level, mode: this.mode });
    const chapter = getChapterForLevel(this.level);
    this.enemies = encounter.enemies;
    this.boss = encounter.boss;
    this.setMessage(this.getLevelMessage(encounter, chapter), 2200);
    this.syncMusic({ fadeMs: this.boss ? 460 : 680 });
    if (this.boss) this.audio?.playBossEnter?.();

    if (this.level === 1) {
      this.dropGem(210, this.player.y + 2, 'weapon', { weaponId: this.activeWeaponId });
    }
  }

  handleCollisions() {
    this.handlePlayerProjectiles();
    this.handleEnemyDamage();
    this.handleGemCollection();
  }

  handlePlayerProjectiles() {
    const parry = resolveProjectileParries({
      playerProjectiles: this.playerProjectiles,
      enemyProjectiles: this.enemyProjectiles,
      onHostileRemoved: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),
      onParry: ({ hostileProjectile, blade }) => {
        const x = hostileProjectile.x + (hostileProjectile.width ?? 0) / 2;
        const y = hostileProjectile.y + (hostileProjectile.height ?? 0) / 2;
        this.particles?.burst?.(x, y, blade.color ?? '#f7fbff', 7, { size: 2, lifeMs: 260 });
      }
    });
    if (parry.parriedCount > 0) {
      const x = this.player.x + this.player.width / 2;
      const y = this.player.y + this.player.height / 2;
      this.particles?.shockwave?.(x, y, '#f7fbff', { radius: 72, lifeMs: 220, width: 3 });
      this.particles?.text?.(x, y - 22, `折射反击 x${parry.parriedCount}`, '#fff2a8');
      this.audio?.playWeaponSpecial?.('combat_knife');
      this.triggerScreenImpact?.(3, 100, '#f7fbff');
    }

    resolvePlayerProjectileHits({
      projectiles: this.playerProjectiles,
      enemyProjectiles: this.enemyProjectiles,
      enemies: this.enemies,
      boss: this.boss,
      onEnemyDefeated: (enemy, projectile) => this.defeatEnemy(enemy, projectile),
      onBossDefeated: () => this.defeatBoss(),
      onDamageText: (target, damage, projectile) => {
        setHostileVisualState(target, 'hurt');
        const color = projectile?.weaponId === 'prism_beam' ? '#9cf7ff' : '#fff2a8';
        this.particles.text(target.x + target.width / 2, target.y, `-${Math.max(1, Math.round(damage))}`, color);
      },
      onImpactEffect: (effect) => this.renderImpactEffect(effect),
      onHostileAttachmentDestroyed: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),
      onWeaponHit: ({ projectile, target, damage }) => {
        this.weaponTriggers?.recordHit({ projectile, target, nowMs: this.worldTimeMs });
        this.hostileAttackDirector.recordSourceHit({
          source: target,
          damage,
          absorbedByShield: Boolean(target.shieldActive && damage < projectile.damage)
        });
      }
    });
    this.flushWeaponTriggers();
  }

  flushWeaponTriggers() {
    if (!this.weaponTriggers) {
      return;
    }
    for (const event of this.weaponTriggers.drain(this.worldTimeMs)) {
      if ((event.damage ?? 0) > 0) {
        this.pushPlayerProjectiles([createFinisherProjectile(event)]);
      }
      this.weaponEffects?.emit({
        ...event,
        target: undefined,
        layer: event.kind === 'void_rift' ? 'ground' : 'combat',
        lifeMs: event.durationMs ?? 240
      });
      this.audio?.playWeaponSpecial?.(event.weaponId);
    }
  }

  renderImpactEffect(effect) {
    const target = effect.target;
    if (!target) {
      return;
    }

    const x = target.x + target.width / 2;
    const y = target.y + target.height / 2;
    if (effect.kind === 'curse' && effect.projectile?.weaponId === 'corrosive_hex') {
      this.weaponEffects?.emit({
        kind: 'corrosive_pool',
        x,
        y,
        radius: 34,
        damage: 0,
        lifeMs: 700,
        layer: 'ground'
      });
      this.weaponEffects?.emit({
        kind: 'curse_sigil',
        target,
        x,
        y,
        damage: 0,
        lifeMs: effect.projectile.curseMs,
        layer: 'ground'
      });
      this.weaponEffects?.emit({
        kind: 'curse_shatter',
        x,
        y,
        damage: 0,
        lifeMs: 260,
        layer: 'ground'
      });
    }

    const prismBeamHit = effect.kind === 'weapon_hit' && effect.projectile?.weaponId === 'prism_beam';
    const meta = prismBeamHit ? {
      color: '#9cf7ff', count: 5, radius: 28
    } : {
      weapon_hit: { color: effect.projectile?.color ?? '#f7fbff', count: 3, radius: 16 },
      slow: { color: '#b56cff', count: 3, radius: 30 },
      chain: { color: '#ffd95a', count: 4, radius: 44 },
      lightning_mark: { color: '#fff2a8', count: 5, radius: 52 },
      pull: { color: '#f7fbff', count: 4, radius: 52 },
      blast: { color: '#f05c8a', count: 5, radius: 64 },
      zone: { color: effect.projectile?.color ?? '#7dff9b', count: 2, radius: effect.projectile?.zoneRadius ?? 48 },
      curse: { color: '#a8ff5a', count: 3, radius: 36 }
    }[effect.kind];
    if (!meta) {
      return;
    }

    let visualX = x;
    let visualY = y;
    if (effect.kind === 'zone' && effect.projectile) {
      const pulse = effect.projectile?.zonePulseCount ?? 0;
      if (effect.projectile?.lastRenderedZonePulse === pulse) {
        return;
      }
      effect.projectile.lastRenderedZonePulse = pulse;
      visualX = effect.projectile.x + effect.projectile.width / 2;
      visualY = effect.projectile.y + effect.projectile.height / 2;
    }

    if (!(effect.kind === 'curse' && effect.projectile?.weaponId === 'corrosive_hex')) {
      this.weaponEffects?.emit({
        ...effect,
        target: undefined,
        source: undefined,
        projectile: undefined,
        x: visualX,
        y: visualY,
        color: meta.color,
        radius: meta.radius,
        impactVisual: effect.projectile?.impactVisual,
        layer: 'combat',
        lifeMs: prismBeamHit ? 190 : effect.kind === 'weapon_hit' ? 150 : 240
      });
    }
    this.particles.burst(visualX, visualY, meta.color, clamp(meta.count, 2, 5), { size: 2, lifeMs: 180 });

    const weaponId = effect.projectile?.weaponId ?? this.activeWeaponId;
    const authoredImpact = effect.projectile?.weaponId
      ? getWeaponEffectProfile(effect.projectile.weaponId).screenImpact.intensity
      : 4;
    const intensity = prismBeamHit
      ? Math.max(5, authoredImpact)
      : effect.kind === 'blast'
        ? Math.max(7, authoredImpact)
        : effect.kind === 'chain'
          ? Math.max(5, authoredImpact)
          : authoredImpact;
    this.triggerScreenImpact(intensity, 140, meta.color);
    if (this.audio?.playWeaponImpact) {
      this.audio.playWeaponImpact(weaponId);
    } else {
      this.audio?.playImpact?.(effect.kind);
    }
  }

  triggerScreenImpact(intensity = 4, durationMs = 140, color = '#ffffff') {
    this.screenImpact ??= createScreenImpactState();
    const nowMs = this.fireClockMs ?? this.worldTimeMs ?? 0;
    if (nowMs - (this.lastScreenImpactAt ?? -Infinity) < 80) {
      return false;
    }
    if (intensity >= this.screenImpact.intensity || this.screenImpact.remainingMs <= 0) {
      this.screenImpact.intensity = intensity;
      this.screenImpact.durationMs = durationMs;
      this.screenImpact.remainingMs = durationMs;
      this.screenImpact.color = color;
      this.lastScreenImpactAt = nowMs;
      return true;
    }
    return false;
  }

  updateScreenImpact(deltaMs) {
    this.screenImpact ??= createScreenImpactState();
    this.screenImpact.remainingMs = Math.max(0, this.screenImpact.remainingMs - deltaMs);
    if (this.screenImpact.remainingMs === 0) {
      this.screenImpact.intensity = 0;
    }
  }

  handleEnemyDamage() {
    const outcome = resolveIncomingDamage({
      player: this.player,
      progression: this.progression,
      enemies: this.enemies,
      enemyProjectiles: this.enemyProjectiles,
      boss: this.boss,
      movementDistance: this.lastMovementDistance,
      nowMs: this.worldTimeMs,
      onHostileRemoved: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),
      onDamage: (_player, damageOutcome) => {
        this.particles.burst(this.player.x, this.player.y, '#ff3d5a', 16);
        this.audio?.playPlayerHit?.();
        if (damageOutcome.result === 'dead') {
          this.queuePlayerDeathVisual();
        } else {
          setCharacterVisualState(this.player, 'hurt', 160, { restart: true });
        }
      },
      onShielded: () => {
        this.particles.burst(this.player.x, this.player.y, '#5ee7ff', 18);
        this.setMessage('护盾抵消伤害。', 1200);
        this.audio?.playShieldHit?.();
      },
      onPerfectDodge: ({ player, projectile }) => {
        this.perfectDodges += 1;
        const x = player.x + player.width / 2;
        const y = player.y + player.height / 2;
        this.particles.burst(x, y, '#f7fbff', 18, { size: 2, lifeMs: 360 });
        this.particles.text(projectile.x, projectile.y, '完美闪避', '#f7fbff');
        this.setMessage('完美闪避：反杀窗口开启，下一轮刀光更狠。', 1100);
        this.audio?.playPerfectDodge?.();
      },
      onContactAttack: ({ source }) => {
        setHostileVisualState(source, 'attack');
      }
    });

    if (outcome.dead) {
      this.cancelAttack();
      if (this.runStage === 'hidden_trial') {
        this.runStage = 'hidden_trial_failed';
      }
      this.state = 'gameover';
      this.syncMusic({ fadeMs: 820 });
      this.recordRunResult();
      const outcomeLabel = this.runStage === 'hidden_trial_failed'
        ? `隐藏试炼第 ${this.hiddenTrialRun?.stage ?? 1} 阶段失败`
        : `等级 ${this.level}`;
      this.ui.showGameOver(true, `${this.currentPlayerName} / ${outcomeLabel} / 分数 ${this.score} / 最大连击 ${this.combo.maxCombo}`);
    }
  }

  queuePlayerDeathVisual() {
    if (this.player.hidden) return false;

    const deathVisual = createDeathVisual(this.player, {
      kind: 'player',
      id: 'hunter',
      weaponId: this.activeWeaponId
    });
    if (!deathVisual) return false;

    this.deathVisuals.push(deathVisual);
    this.player.hidden = true;
    return true;
  }

  handleGemCollection() {
    const collected = collectGems({
      player: this.player,
      gemsOnMap: this.gemsOnMap,
      gems: this.gems
    });

    for (const gem of collected) {
      if (gem.type === 'weapon') {
        this.applyWeaponGem(gem.weaponId);
        const weapon = getWeaponStats(gem.weaponId, this.weaponLevels[gem.weaponId] ?? 1);
        this.particles.burst(gem.x, gem.y, gem.color, 12, { lifeMs: 420 });
        this.particles.text(gem.x, gem.y, `${weapon.name}宝石`, gem.color);
        continue;
      }

      this.particles.burst(gem.x, gem.y, gem.color, 8, { lifeMs: 360 });
      this.particles.text(gem.x, gem.y, `+1 ${getGemName(gem.type)}`, gem.color);
      if (gem.type === 'advanced') {
        this.setMessage(`魂质碎片：${this.unlockMemoryFragment()}`, 3200);
      } else if (gem.type === 'relic') {
        const discovery = this.recordRelicSignal();
        this.setMessage(`遗物密钥入手：${discovery}。`, 2600);
      }
      const action = getGemPickupAction(gem.type);
      if (action) {
        this.queueAction(action);
      }
    }

    if (collected.length > 0) {
      const readiness = this.getUpgradeReadiness?.();
      if (readiness?.forgeReady && !this.lastForgeReady) this.audio?.playForgeReady?.();
      this.lastForgeReady = readiness?.forgeReady ?? this.lastForgeReady;
      this.ui?.updateUpgradeReadiness?.(readiness);
    }
  }

  defeatEnemy(enemy, projectile = null) {
    this.hostileAttackDirector?.onSourceDefeated?.({
      source: enemy,
      projectiles: this.enemyProjectiles,
      sources: this.boss ? [...this.enemies, this.boss] : this.enemies
    });
    const deathVisual = createDeathVisual(enemy, {
      kind: 'enemy',
      id: enemy.visualId ?? enemy.type,
      scale: enemy.visualScale
    });
    if (deathVisual) (this.deathVisuals ??= []).push(deathVisual);

    this.emitCorrosiveMist(enemy);
    this.score += enemy.rank === 'elite' ? 50 : enemy.rank === 'support' ? 35 : 20;
    this.particles.burst(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color, enemy.rank === 'elite' ? 18 : 10);
    this.particles.shatter?.(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color, enemy.rank === 'elite' ? 28 : 16);
    this.particles.shockwave?.(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color, {
      radius: enemy.rank === 'elite' ? 66 : 42,
      lifeMs: 320,
      width: enemy.rank === 'elite' ? 5 : 3
    });
    this.triggerScreenImpact(enemy.rank === 'elite' ? 6 : 2.5, enemy.rank === 'elite' ? 190 : 110, enemy.color);
    this.audio?.playEnemyKill?.();

    const comboReward = this.combo.recordKill(this.worldTimeMs);
    this.recordBuildHighlight(enemy, projectile);
    if (comboReward) {
      this.addGems(comboReward);
      this.particles.text(enemy.x, enemy.y - 12, `${this.combo.count}连击奖励`, '#ffffff');
    }

    for (const type of getEnemyGemDrops(enemy)) {
      const x = type === 'shield' ? enemy.x + 14 : enemy.x;
      this.dropGem(x, enemy.y, type);
    }

    const random = this.random ?? Math.random;
    if (enemy.rank === 'elite' && random() < 0.14) {
      this.dropGem(enemy.x + 22, enemy.y + 8, 'weapon', { weaponId: this.getWeaponGemDropId() });
    }
  }

  recordBuildHighlight(enemy, projectile = null) {
    const highlight = this.getBuildHighlightCandidate(projectile);
    if (!highlight) {
      return null;
    }

    this.buildHighlights ??= [];
    if (this.buildHighlights.some((entry) => entry.id === highlight.id)) {
      return null;
    }

    const entry = {
      ...highlight,
      level: this.level,
      combo: this.combo.count,
      weaponName: this.getWeaponDisplay().name
    };
    this.buildHighlights.push(entry);
    this.buildHeat = (this.buildHeat ?? 0) + highlight.heat;
    this.score += highlight.scoreBonus;
    this.hiddenDiscoveries ??= [];
    this.hiddenDiscoveries.push({
      level: this.level,
      discovery: `构筑高光：${highlight.name} / ${highlight.summary}`
    });
    this.persistCollectionProfile();
    this.particles.text(enemy.x, enemy.y - 24, highlight.name, '#ffd95a');
    this.particles.burst(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, '#ffd95a', 20, { lifeMs: 520 });
    this.setMessage(`${highlight.name}：${highlight.summary}`, 1800);
    this.audio?.playHighlight?.();
    return entry;
  }

  getBuildHighlightCandidate(projectile) {
    const route = this.weaponEvolutions?.[this.activeWeaponId];
    const comboCount = this.combo?.count ?? 0;
    if (!route || comboCount < 10 || !projectile) {
      return null;
    }

    if (this.hiddenRift?.opened && route.path === 'burst' && (projectile.blastRadius ?? 0) > 0 && projectile.countered) {
      return {
        id: 'hidden_burst_chain',
        name: '隐藏裂变链',
        heat: 42,
        scoreBonus: 180,
        summary: '隐藏通道 + 爆裂进化 + 擦弹反杀接成清屏链'
      };
    }

    if (projectile.countered) {
      return {
        id: 'counter_route_chain',
        name: '擦弹处决流',
        heat: 28,
        scoreBonus: 120,
        summary: `${route.name} 在完美闪避后接上 ${comboCount} 连击`
      };
    }

    if (route.path === 'tempo' && comboCount >= 12) {
      return {
        id: 'tempo_overdrive',
        name: '零帧节拍流',
        heat: 24,
        scoreBonus: 100,
        summary: `${route.name} 用高速射击维持 ${comboCount} 连击`
      };
    }

    if (route.path === 'control' && projectile.returns) {
      return {
        id: 'return_lockdown',
        name: '回旋封锁流',
        heat: 24,
        scoreBonus: 100,
        summary: `${route.name} 用回旋弹道封住战场`
      };
    }

    return null;
  }

  defeatBoss() {
    const boss = this.boss;
    this.hostileAttackDirector?.onSourceDefeated?.({
      source: boss,
      projectiles: this.enemyProjectiles,
      sources: [...this.enemies, boss]
    });
    const deathVisual = createDeathVisual(boss, {
      kind: 'boss',
      id: boss.visualId ?? boss.archetype
    });
    if (deathVisual) (this.deathVisuals ??= []).push(deathVisual);

    this.emitCorrosiveMist(boss);
    this.score += 300 + this.level * 20;
    this.particles.burst(boss.x + boss.width / 2, boss.y + boss.height / 2, boss.color, 40, { lifeMs: 900 });
    this.particles.shatter?.(boss.x + boss.width / 2, boss.y + boss.height / 2, boss.color, 72);
    this.particles.shockwave?.(boss.x + boss.width / 2, boss.y + boss.height / 2, '#ffffff', { radius: 180, lifeMs: 780, width: 8 });
    this.triggerScreenImpact(12, 420, boss.color);
    this.audio?.playClear?.(true);
    if (!boss.hiddenTrial) {
      for (const drop of getBossGemDrops(this.level)) {
        this.dropGem(boss.x + drop.offsetX, boss.y + drop.offsetY, drop.type, drop);
      }
      this.catalysts.push('speed_core', 'precision_core', 'magnet_core');
    }
    this.boss = null;
    this.setMessage(boss.hiddenTrial
      ? `${boss.name}：这一次，下一步不再由镜像决定。`
      : `${boss.name}：${getBossDeathLine(this.level, boss.name)}`, 3600);
  }

  dropGem(x, y, type, options = {}) {
    if (type === 'weapon') {
      this.gemsOnMap.push(createWeaponGemDrop(x, y, options.weaponId ?? this.activeWeaponId));
      return;
    }

    this.gemsOnMap.push(createGemDrop(x, y, type));
  }

  addGems(reward) {
    addGemReward(this.gems, reward);
  }

  setMessage(message, priorityMs = 0) {
    this.message = message;
    this.messagePriorityMs = Math.max(this.messagePriorityMs, priorityMs);
  }

  getPersistentProfile() {
    this.profile ??= readPersistentProfile(this.storage);
    return this.profile;
  }

  persistCollectionProfile() {
    const profile = this.getPersistentProfile();
    if (Array.isArray(this.unlockedWeapons)) {
      profile.unlockedWeapons = [...new Set(['basic_knife', ...this.unlockedWeapons])]
        .filter((weaponId) => WEAPONS[weaponId]);
    }
    if (this.hiddenRift) {
      profile.hiddenRift = { ...this.hiddenRift };
    }
    if (Array.isArray(this.hiddenDiscoveries)) {
      profile.discoveries = this.hiddenDiscoveries.slice(-60).map((entry) => ({ ...entry }));
    }
    if (Array.isArray(this.memoryFragments)) {
      profile.memoryFragments = this.memoryFragments.slice(-60).map((entry) => ({ ...entry }));
    }
    writePersistentProfile(this.storage, profile);
  }

  applyWeaponGem(weaponId) {
    const pickupPreview = getWeaponGemPickupPreview({
      weaponId,
      activeWeaponId: this.activeWeaponId,
      weaponLevels: this.weaponLevels,
      unlockedWeapons: this.unlockedWeapons
    });
    const wasUnlocked = this.unlockedWeapons.includes(weaponId);
    const result = applyWeaponGemPickup(this, weaponId);
    this.cancelAttack();
    const profile = this.getPersistentProfile();

    if (!profile.unlockedWeapons.includes(weaponId)) {
      profile.unlockedWeapons.push(weaponId);
    } else if (wasUnlocked) {
      profile.resonance[weaponId] = (profile.resonance[weaponId] ?? 0) + 1;
    }

    this.persistCollectionProfile();
    this.syncActiveWeaponProgression();
    const weapon = this.getWeaponDisplay();

    if (!wasUnlocked) {
      this.queueWeaponReveal(result.weapon, result.level);
    }

    if (result.mode === 'convert') {
      this.addGems({ normal: 0, ultimate: result.reward?.ultimate ?? 1, advanced: 0, shield: 0 });
      this.setMessage(`${weapon.name} 重复棱核转化为${GEM_LABELS.ultimate}，武器等级保持 Lv.${result.level}。`, 1800);
      return;
    }

    const levelWarning = pickupPreview.levelDrop > 0
      ? `（由 Lv.${pickupPreview.currentLevel} 下降 ${pickupPreview.levelDrop} 级）`
      : '';
    this.setMessage(result.mode === 'unlock'
      ? `新武器：${weapon.name}，继承锻造等级 Lv.${result.level}${levelWarning}。`
      : `切换武器：${weapon.name} Lv.${result.level}${levelWarning}，已保存原有锻造等级。`, 2200);
    this.queueAction('switchWeapon');
  }

  queueWeaponReveal(weapon, level) {
    this.cancelAttack();
    const art = WEAPON_ART[weapon.id] ?? { artKey: 'unknown', artLabel: weapon.name, weaponClass: weapon.weaponClass ?? 'projectile' };
    this.lootReveals.push({
      weaponId: weapon.id,
      title: `新武器入手：${weapon.name}`,
      rarity: weapon.rarity,
      branchName: weapon.branchName,
      branchColor: weapon.branchColor,
      level,
      artKey: art.artKey,
      artLabel: art.artLabel,
      weaponClass: weapon.weaponClass ?? art.weaponClass,
      unlockHint: weapon.unlockHint,
      lore: weapon.lore
    });
    this.lootRevealOpen = true;
    this.audio?.playReveal?.({ ...weapon, weaponClass: weapon.weaponClass ?? art.weaponClass });
  }

  dismissLootReveal() {
    this.lootRevealOpen = false;
  }

  recordRelicSignal() {
    if (!this.hiddenRift) {
      this.hiddenRift = createHiddenRiftState();
    }

    const rift = this.hiddenRift;
    rift.progress = Math.min((rift.progress ?? 0) + 1, rift.requiredRelics);
    let discovery = `隐藏通道信号 ${rift.progress}/${rift.requiredRelics}`;

    if (!rift.opened && rift.progress >= rift.requiredRelics) {
      rift.opened = true;
      rift.openedAtLevel = this.level;
      rift.pity = 0;
      discovery = '隐藏通道开启：稀有武器池接入，4 次武器棱核内保底；击破零点王座后可进入镜外试炼';
      this.dropGem?.((this.player?.x ?? 140) + 34, (this.player?.y ?? 240) + 6, 'weapon', { weaponId: 'void_repeater' });
    } else if (rift.opened) {
      const remaining = Math.max(0, rift.rarePityLimit - rift.pity);
      discovery = `隐藏通道已开启：距离稀有武器保底 ${remaining} 次`;
    }

    this.hiddenDiscoveries ??= [];
    this.hiddenDiscoveries.push({ level: this.level, discovery });
    this.persistCollectionProfile();
    return discovery;
  }

  getWeaponGemDropId(random = this.random ?? Math.random) {
    const rarePool = ['void_repeater', 'thunder_bow', 'chrono_cannon', 'singularity_lotus', 'prism_beam', 'spirit_bell', 'corrosive_hex'];
    if (!this.hiddenRift) {
      this.hiddenRift = createHiddenRiftState();
    }

    const hiddenPoolActive = this.hiddenRift.opened || (this.gems.relic ?? 0) >= this.hiddenRift.requiredRelics;
    if (hiddenPoolActive) {
      this.hiddenRift.opened = true;
      this.hiddenRift.progress = this.hiddenRift.requiredRelics;
      this.hiddenRift.pity += 1;

      const guaranteed = this.hiddenRift.pity >= this.hiddenRift.rarePityLimit;
      if (guaranteed || random() < 0.24) {
        this.hiddenRift.pity = 0;
        const weaponId = rarePool[Math.floor(random() * rarePool.length)];
        this.persistCollectionProfile();
        return weaponId;
      }

      this.persistCollectionProfile();
    }

    if ((this.gems.relic ?? 0) >= 3 && random() < 0.12) {
      return rarePool[Math.floor(random() * rarePool.length)];
    }

    const activeIndex = WEAPON_ORDER.indexOf(this.activeWeaponId);
    const nextIndex = (activeIndex + 1) % WEAPON_ORDER.length;
    return random() < 0.72 ? this.activeWeaponId : WEAPON_ORDER[nextIndex];
  }

  getLevelMessage(encounter, chapter) {
    const intro = getLevelIntroLine(this.level);
    if (intro) {
      this.seenChapterIds.add(chapter.id);
      return intro;
    }

    if (!this.seenChapterIds.has(chapter.id)) {
      this.seenChapterIds.add(chapter.id);
      return `${chapter.name}，${chapter.region}。${chapter.summary}`;
    }

    return encounter.message;
  }

  unlockMemoryFragment() {
    const fragment = getMemoryFragment(this.level, this.memoryFragments.length);
    this.memoryFragments.push({
      level: this.level,
      fragment
    });
    this.persistCollectionProfile();
    return fragment;
  }

  advanceLevelIfClear(deltaMs) {
    if ((this.state && this.state !== 'playing') || this.enemies.length > 0 || this.boss) {
      return;
    }

    const campaignFinalClear = this.mode === 'normal'
      && this.runStage === 'campaign'
      && this.level >= CAMPAIGN_FINAL_LEVEL;
    const hiddenTrialClear = this.runStage === 'hidden_trial';
    if (this.nextLevelDelayMs === 0) {
      this.nextLevelDelayMs = campaignFinalClear ? 2600 : hiddenTrialClear ? 1900 : this.mode === 'survival' ? 2400 : 1600;
      const centerX = this.player.x + this.player.width / 2;
      const centerY = this.player.y + this.player.height / 2;
      const clearColor = this.getTheme().grid ?? '#5ee7ff';
      this.particles.burst(centerX, centerY, clearColor, 36, { size: 4, lifeMs: 720 });
      this.particles.shockwave?.(centerX, centerY, clearColor, { radius: 220, lifeMs: 680, width: 6 });
      this.triggerScreenImpact(5, 240, clearColor);
      this.audio?.playClear?.(false);
      this.setMessage(campaignFinalClear
        ? '零点王座停止运算。时间正在重新接入世界。'
        : hiddenTrialClear
          ? `隐藏试炼 ${this.hiddenTrialRun?.stage ?? 1}/${HIDDEN_TRIAL_STAGE_COUNT} 已突破。`
          : '区域清理完成，下一波准备中。', 1400);
    }

    this.nextLevelDelayMs -= deltaMs;
    if (this.nextLevelDelayMs <= 0) {
      if (campaignFinalClear) {
        this.completeCampaign();
        return;
      }
      if (hiddenTrialClear) {
        this.advanceHiddenTrial();
        return;
      }
      this.level += 1;
      this.spawnLevel();
      this.grantUpgradeDraft(this.level);
      this.setMessage('协议强化已就绪，按 U 选择。', 1600);
      this.audio?.playUpgradeReady?.();
      this.refreshUpgradeOptions();
    }
  }

  completeCampaign() {
    if (this.state !== 'playing'
      || this.mode !== 'normal'
      || this.runStage !== 'campaign'
      || this.level < CAMPAIGN_FINAL_LEVEL) {
      return false;
    }

    this.cancelAttack();
    this.score += CAMPAIGN_COMPLETION_SCORE_BONUS;
    this.runStage = 'campaign_victory';
    this.state = 'finale';
    this.nextLevelDelayMs = 0;
    const profile = this.getPersistentProfile();
    profile.campaign.completions += 1;
    profile.campaign.bestScore = Math.max(profile.campaign.bestScore, this.score);
    profile.campaign.completedAt = Date.now();
    const reward = this.grantPermanentReward('campaign');
    this.hiddenDiscoveries.push({
      level: this.level,
      discovery: `战役结局：时间重新流动 / ${reward.label}`
    });
    this.finalResult = {
      outcome: 'campaign',
      reward
    };
    this.persistCollectionProfile();
    this.syncMusic({ fadeMs: 900 });
    this.audio?.playHighlight?.();
    this.setMessage('战役完成：世界重新获得下一秒。', 4000);
    this.ui.showFinale?.(true, this.getFinaleView());
    return true;
  }

  enterHiddenTrial() {
    if (this.state !== 'finale'
      || this.runStage !== 'campaign_victory'
      || !this.isHiddenTrialUnlocked()) {
      return false;
    }

    const stake = calculateHiddenTrialStake(this.score);
    this.cancelAttack();
    this.score = Math.max(0, this.score - stake);
    this.runStage = 'hidden_trial';
    this.state = 'playing';
    this.hiddenTrialRun = {
      stage: 1,
      stageCount: HIDDEN_TRIAL_STAGE_COUNT,
      stake,
      completed: false
    };
    this.player.health = Math.min(
      this.player.maxHealth,
      Math.max(this.player.health, Math.ceil(this.player.maxHealth * 0.65))
    );
    this.player.shieldCharges = Math.max(1, this.player.shieldCharges ?? 0);
    this.player.hidden = false;
    this.deathVisuals = [];
    const profile = this.getPersistentProfile();
    profile.hiddenTrial.attempts += 1;
    this.persistCollectionProfile();
    this.ui.showFinale?.(false);
    this.spawnHiddenTrialStage();
    return true;
  }

  spawnHiddenTrialStage() {
    if (this.runStage !== 'hidden_trial' || !this.hiddenTrialRun) {
      return false;
    }

    this.hostileAttackDirector?.clear?.({
      sources: this.boss ? [...this.enemies, this.boss] : this.enemies,
      projectiles: this.enemyProjectiles,
      reason: 'level-reset'
    });
    const encounter = buildHiddenTrialStage(this.hiddenTrialRun.stage);
    this.enemies = encounter.enemies;
    this.boss = encounter.boss;
    this.enemyProjectiles = [];
    this.playerProjectiles = [];
    this.gemsOnMap = [];
    this.weaponEffects.clear();
    this.weaponTriggers.clear();
    this.nextLevelDelayMs = 0;
    this.setMessage(`${encounter.title}。${encounter.message}`, 3600);
    this.recalculateThreat();
    this.syncMusic({ fadeMs: encounter.boss ? 420 : 620 });
    if (encounter.boss) this.audio?.playBossEnter?.();
    return true;
  }

  advanceHiddenTrial() {
    if (this.runStage !== 'hidden_trial' || !this.hiddenTrialRun) {
      return false;
    }

    if (this.hiddenTrialRun.stage >= HIDDEN_TRIAL_STAGE_COUNT) {
      return this.completeHiddenTrial();
    }

    this.hiddenTrialRun.stage += 1;
    return this.spawnHiddenTrialStage();
  }

  completeHiddenTrial() {
    if (this.state !== 'playing'
      || this.runStage !== 'hidden_trial'
      || !this.hiddenTrialRun
      || this.hiddenTrialRun.stage < HIDDEN_TRIAL_STAGE_COUNT) {
      return false;
    }

    this.cancelAttack();
    this.score += this.hiddenTrialRun.stake + HIDDEN_TRIAL_SCORE_BONUS;
    this.hiddenTrialRun.completed = true;
    this.runStage = 'hidden_victory';
    this.state = 'finale';
    this.nextLevelDelayMs = 0;
    const profile = this.getPersistentProfile();
    profile.hiddenTrial.clears += 1;
    profile.hiddenTrial.bestScore = Math.max(profile.hiddenTrial.bestScore, this.score);
    profile.hiddenTrial.firstClearAt ??= Date.now();
    const reward = this.grantPermanentReward('hidden_trial');
    this.hiddenDiscoveries.push({
      level: this.level,
      discovery: `隐藏试炼通关 ${profile.hiddenTrial.clears} 次 / ${reward.label}`
    });
    this.finalResult = {
      outcome: 'hidden',
      reward
    };
    this.persistCollectionProfile();
    this.syncMusic({ fadeMs: 900 });
    this.audio?.playHighlight?.();
    this.setMessage('隐藏试炼完成：镜外坐标已写入档案。', 4000);
    this.ui.showFinale?.(true, this.getFinaleView());
    return true;
  }

  finishFinale() {
    if (this.state !== 'finale') {
      return false;
    }

    this.recordRunResult();
    this.quit();
    return true;
  }

  isHiddenTrialUnlocked() {
    const rift = this.hiddenRift ?? createHiddenRiftState();
    return Boolean(rift.opened || (rift.progress ?? 0) >= rift.requiredRelics);
  }

  grantPermanentReward(source) {
    const profile = this.getPersistentProfile();
    const weaponId = HIDDEN_TRIAL_RARE_REWARD_IDS.find((id) => !profile.unlockedWeapons.includes(id));
    if (weaponId) {
      profile.unlockedWeapons.push(weaponId);
      if (!this.unlockedWeapons.includes(weaponId)) this.unlockedWeapons.push(weaponId);
      return {
        type: 'weapon',
        weaponId,
        label: `永久武器记录：${WEAPONS[weaponId].name}`
      };
    }

    const resonanceWeaponId = WEAPONS[this.activeWeaponId] ? this.activeWeaponId : 'basic_knife';
    const resonanceGain = source === 'hidden_trial' ? 2 : 1;
    profile.resonance[resonanceWeaponId] = (profile.resonance[resonanceWeaponId] ?? 0) + resonanceGain;
    return {
      type: 'resonance',
      weaponId: resonanceWeaponId,
      label: `${WEAPONS[resonanceWeaponId].name}永久共鸣 +${resonanceGain}`
    };
  }

  getFinaleView() {
    const hiddenVictory = this.runStage === 'hidden_victory';
    const ending = hiddenVictory ? HIDDEN_TRIAL_ENDING : CAMPAIGN_ENDING;
    const rift = getRiftView(this.hiddenRift, this.gems.relic ?? 0);
    const trialAvailable = !hiddenVictory && this.isHiddenTrialUnlocked();
    const stake = calculateHiddenTrialStake(this.score);
    return {
      outcome: hiddenVictory ? 'hidden' : 'campaign',
      kicker: ending.kicker,
      title: ending.title,
      narrative: [...ending.lines],
      stats: `${this.currentPlayerName} / 等级 ${this.level} / 分数 ${this.score} / 最大连击 ${this.combo.maxCombo}`,
      reward: this.finalResult?.reward?.label ?? '永久档案已更新',
      returnLabel: ending.returnLabel,
      trial: {
        available: trialAvailable,
        status: hiddenVictory
          ? `隐藏试炼已完成 ${this.profile.hiddenTrial.clears} 次。`
          : trialAvailable
            ? `三阶段连续试炼：押注 ${stake} 分；失败扣除，胜利返还并追加 ${HIDDEN_TRIAL_SCORE_BONUS} 分。进入时生命至少恢复至 65%，并获得 1 层护盾。`
            : `${rift.label}。集齐 ${rift.requiredRelics} 个遗物信号后，战役结局将出现试炼入口。`,
        buttonLabel: trialAvailable
          ? `进入隐藏试炼 · 押注 ${stake}`
          : hiddenVictory ? '隐藏试炼已完成' : '隐藏试炼未解锁'
      }
    };
  }

  grantUpgradeDraft(level = this.level) {
    this.upgradeDraftLevel = level;
    this.upgradeDraftCharges = Math.min(3, (this.upgradeDraftCharges ?? 0) + 1);
    this.upgradeDraft = createUpgradeDraft(level, this.progression);
    return this.getUpgradeDraftState();
  }

  getUpgradeDraftState() {
    return {
      charges: this.upgradeDraftCharges ?? 0,
      level: this.upgradeDraftLevel ?? this.level,
      options: [...(this.upgradeDraft ?? [])]
    };
  }

  performUpgrade(upgradeId) {
    const request = parseUpgradeRequest(upgradeId);
    this.syncActiveWeaponProgression();
    if (request.upgradeId === 'mastery') {
      this.performWeaponMastery(request.masteryId);
      return;
    }

    if (request.upgradeId === 'weapon'
      && request.evolutionRouteId
      && this.weaponLevels[this.activeWeaponId] >= 5) {
      const evolution = tryEvolveWeapon(
        this.activeWeaponId,
        this.weaponLevels[this.activeWeaponId],
        this.catalysts,
        request.evolutionRouteId
      );
      if (!evolution) {
        const feedback = '缺少对应协议催化剂，暂时无法进化。';
        this.setMessage(feedback, 1200);
        this.refreshUpgradeOptions();
        this.ui.setUpgradeFeedback?.(feedback, 'error');
        this.audio?.playDenied?.();
        return;
      }

      this.weaponEvolutions[this.activeWeaponId] = evolution;
      const feedback = `武器进化：${evolution.name}`;
      this.setMessage(feedback, 1800);
      this.refreshUpgradeOptions();
      this.ui.setUpgradeFeedback?.(feedback, 'success');
      this.audio?.playEvolve?.();
      return;
    }

    const isRegularChoice = request.upgradeId !== 'weapon';
    if (isRegularChoice
      && Number.isFinite(this.upgradeDraftCharges)
      && (this.upgradeDraftCharges <= 0 || !this.upgradeDraft?.includes(request.upgradeId))) {
      const feedback = this.upgradeDraftCharges <= 0
        ? '清理下一关后获得新的协议强化机会。'
        : '本轮只能从三项协议中选择一项。';
      this.setMessage(feedback, 1200);
      this.refreshUpgradeOptions();
      this.ui.setUpgradeFeedback?.(feedback, 'error');
      this.audio?.playDenied?.();
      return;
    }

    const result = applyUpgrade(this.progression, this.gems, request.upgradeId);
    if (!result.applied) {
      const required = result.required;
      const feedback = result.reason === 'max-level'
        ? `${required?.label ?? '该强化'}已达上限。`
        : `需要 ${required.cost} 枚${GEM_LABELS[required.gemType]}，当前 ${required.held}，还差 ${required.missing}。${required.sourceHint}`;
      this.setMessage(feedback, 1200);
      this.refreshUpgradeOptions();
      this.ui.setUpgradeFeedback?.(feedback, 'error');
      this.audio?.playDenied?.();
      return;
    }

    let feedback = '';

    if (request.upgradeId === 'weapon') {
      this.weaponLevels[this.activeWeaponId] = this.progression.weaponLevel;
      const evolution = tryEvolveWeapon(
        this.activeWeaponId,
        this.weaponLevels[this.activeWeaponId],
        this.catalysts,
        request.evolutionRouteId
      );
      if (evolution) {
        this.weaponEvolutions[this.activeWeaponId] = evolution;
        feedback = `武器进化：${evolution.name}`;
        this.setMessage(feedback, 1800);
        this.audio?.playEvolve?.();
      } else {
        feedback = `${this.getWeaponDisplay().name} 升至 Lv.${this.weaponLevels[this.activeWeaponId]}`;
        this.setMessage(feedback, 1200);
        this.audio?.playForge?.();
      }
    } else {
      this.syncPlayerProgression(request.upgradeId);
      feedback = this.getUpgradeSuccessFeedback(request.upgradeId, result.upgrade);
      this.setMessage(feedback, 1200);
      if (Number.isFinite(this.upgradeDraftCharges)) {
        this.upgradeDraftCharges = Math.max(0, this.upgradeDraftCharges - 1);
        this.upgradeDraft = createUpgradeDraft(this.level + 1, this.progression);
      }
      this.audio?.playUpgrade?.();
    }

    this.refreshUpgradeOptions();
    this.ui.setUpgradeFeedback?.(feedback, 'success');
  }

  performWeaponMastery(masteryId) {
    const definition = WEAPON_MASTERIES.find((entry) => entry.id === masteryId);
    const evolution = this.weaponEvolutions[this.activeWeaponId];
    const currentMastery = this.weaponMasteries?.[this.activeWeaponId];
    let feedback = '';

    if (!definition || !evolution || this.weaponLevels[this.activeWeaponId] < 5) {
      feedback = '需要先完成武器进化。';
    } else if (currentMastery) {
      feedback = `专精已锁定为${currentMastery.name}。`;
    } else if ((this.gems.advanced ?? 0) < definition.cost) {
      feedback = `需要 ${definition.cost} 枚${GEM_LABELS.advanced}。`;
    } else {
      this.gems.advanced -= definition.cost;
      this.weaponMasteries ??= {};
      this.weaponMasteries[this.activeWeaponId] = {
        ...definition,
        evolutionRouteId: evolution.id
      };
      const discoveryId = `${this.activeWeaponId}:${evolution.id}:${definition.id}`;
      const profile = this.getPersistentProfile();
      if (!profile.discoveredMasteries.includes(discoveryId)) {
        profile.discoveredMasteries.push(discoveryId);
      }
      this.persistCollectionProfile();
      feedback = `专精锁定：${definition.name}`;
      this.setMessage(feedback, 1800);
      this.refreshUpgradeOptions();
      this.ui.setUpgradeFeedback?.(feedback, 'success');
      this.audio?.playEvolve?.();
      return;
    }

    this.setMessage(feedback, 1200);
    this.refreshUpgradeOptions();
    this.ui.setUpgradeFeedback?.(feedback, 'error');
    this.audio?.playDenied?.();
  }

  refreshUpgradeOptions() {
    this.syncActiveWeaponProgression();
    const weaponUpgrade = this.getWeaponUpgradeState();
    this.ui.updateUpgradeOptions(
      this.gems,
      this.progression,
      weaponUpgrade,
      this.getUpgradeDraftState()
    );
    const readiness = this.getUpgradeReadiness(weaponUpgrade);
    if (readiness.forgeReady && !this.lastForgeReady) this.audio?.playForgeReady?.();
    this.lastForgeReady = readiness.forgeReady;
    this.ui.updateUpgradeReadiness?.(readiness);
  }

  syncActiveWeaponProgression() {
    this.progression.weaponLevel = this.weaponLevels[this.activeWeaponId];
  }

  syncPlayerProgression(upgradeId) {
    this.player.maxHealth = this.progression.maxHealth;
    if (upgradeId === 'health') {
      this.player.health = Math.min(this.player.maxHealth, this.player.health + 20);
    }
    if (upgradeId === 'shield') {
      this.player.shieldCharges = this.progression.shieldCharges;
    }
  }

  getUpgradeSuccessFeedback(upgradeId, upgrade) {
    if (upgradeId === 'bulletSize') {
      return `${upgrade.label} 已升级：${upgrade.currentValue} → ${upgrade.nextValue}。`;
    }
    return `${upgrade.label} 已升级：${upgrade.currentValue} → ${upgrade.nextValue}。`;
  }

  getNearestTarget(origin) {
    const targets = [
      ...this.enemies.map((enemy) => ({
        x: enemy.x + enemy.width / 2,
        y: enemy.y + enemy.height / 2
      })),
      ...(this.boss ? [{ x: this.boss.x + this.boss.width / 2, y: this.boss.y + this.boss.height / 2 }] : [])
    ];

    targets.sort((a, b) => distance(origin, a) - distance(origin, b));
    return targets[0] ?? null;
  }

  getCombatTargets() {
    return [
      ...this.enemies,
      ...(this.boss ? [this.boss] : [])
    ];
  }

  getNearestEntityTarget(origin) {
    return this.getCombatTargets()
      .sort((a, b) => distance(origin, {
        x: a.x + a.width / 2,
        y: a.y + a.height / 2
      }) - distance(origin, {
        x: b.x + b.width / 2,
        y: b.y + b.height / 2
      }))[0] ?? null;
  }

  cleanupDefeatedByStatus() {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      if (enemy.health > 0) {
        continue;
      }

      this.defeatEnemy(enemy, {
        weaponId: this.activeWeaponId,
        evolutionPath: this.weaponEvolutions[this.activeWeaponId]?.path
      });
      const index = this.enemies.indexOf(enemy);
      if (index >= 0) {
        this.enemies.splice(index, 1);
      }
    }
  }

  getTheme() {
    return this.runStage?.startsWith('hidden_') ? HIDDEN_TRIAL_THEME : getThemeForLevel(this.level);
  }

  getChapter() {
    return this.runStage?.startsWith('hidden_') ? HIDDEN_TRIAL_CHAPTER : getChapterForLevel(this.level);
  }

  getWeaponDisplay() {
    const evolution = this.weaponEvolutions[this.activeWeaponId];
    const mastery = this.weaponMasteries?.[this.activeWeaponId];
    const resonance = this.getResonanceModifiers(this.activeWeaponId);
    const base = getWeaponStats(this.activeWeaponId, this.weaponLevels[this.activeWeaponId], {
      ...resonance,
      evolutionRouteId: evolution?.id,
      masteryId: mastery?.id
    });
    return evolution ? { ...base, name: evolution.name, color: evolution.color } : base;
  }

  getUpgradeReadiness(weaponUpgrade = this.getWeaponUpgradeState()) {
    return {
      draftCharges: this.upgradeDraftCharges ?? 0,
      forgeReady: isWeaponActionReady(weaponUpgrade, this.gems ?? {})
    };
  }

  getWeaponUpgradeState() {
    const currentLevel = this.weaponLevels[this.activeWeaponId];
    const nextLevel = Math.min(5, currentLevel + 1);
    const activeEvolution = this.weaponEvolutions[this.activeWeaponId] ?? null;
    const activeMastery = this.weaponMasteries?.[this.activeWeaponId] ?? null;
    const resonance = this.getResonanceModifiers(this.activeWeaponId);
    const current = getWeaponStats(this.activeWeaponId, currentLevel, {
      ...resonance,
      evolutionRouteId: activeEvolution?.id,
      masteryId: activeMastery?.id
    });
    const next = currentLevel < 5 ? getWeaponStats(this.activeWeaponId, nextLevel, {
      ...resonance,
      evolutionRouteId: activeEvolution?.id
    }) : null;
    const evolutionLevel = next?.level ?? currentLevel;
    const nextEvolution = !activeEvolution
      ? tryEvolveWeapon(this.activeWeaponId, evolutionLevel, this.catalysts)
      : null;
    const catalystId = WEAPONS[this.activeWeaponId].catalyst;
    const quoteProgression = this.progression ?? { ...createPlayerProgression(), weaponLevel: currentLevel };
    quoteProgression.weaponLevel = currentLevel;
    const forgeQuote = getUpgradeQuote(
      quoteProgression,
      this.gems ?? { ultimate: 0 },
      'weapon'
    );

    return {
      id: this.activeWeaponId,
      name: current.name,
      branchName: current.branchName,
      branchColor: current.branchColor,
      level: currentLevel,
      maxLevel: 5,
      current: {
        damage: current.damage,
        projectileCount: current.projectileCount,
        cooldownMs: current.cooldownMs,
        projectileSpeed: current.projectileSpeed,
        projectileSize: current.projectileSize,
        pierce: current.pierce,
        estimatedDps: current.estimatedDps
      },
      next: next ? {
        level: next.level,
        damage: next.damage,
        projectileCount: next.projectileCount,
        cooldownMs: next.cooldownMs,
        projectileSpeed: next.projectileSpeed,
        projectileSize: next.projectileSize,
        pierce: next.pierce,
        estimatedDps: next.estimatedDps
      } : null,
      forgeQuote,
      catalyst: {
        id: catalystId,
        owned: (this.catalysts ?? []).includes(catalystId)
      },
      evolution: activeEvolution ?? nextEvolution,
      evolutionState: activeEvolution ? 'active' : nextEvolution ? 'ready' : 'locked',
      routes: WEAPONS[this.activeWeaponId].evolutions.map((route) => ({
        id: route.id,
        name: route.name,
        path: route.path,
        summary: route.summary,
        tradeoff: describeRouteTradeoff(this.activeWeaponId, route.id),
        active: activeEvolution?.id === route.id
      })),
      mastery: activeMastery,
      masteryState: activeMastery ? 'active' : activeEvolution ? 'ready' : 'locked',
      masteries: WEAPON_MASTERIES.map((mastery) => ({
        ...mastery,
        tradeoff: describeMasteryTradeoff(this.activeWeaponId, activeEvolution?.id, mastery.id),
        active: activeMastery?.id === mastery.id
      }))
    };
  }

  getArmoryState() {
    const weapons = WEAPON_ORDER.map((weaponId) => {
      const weapon = WEAPONS[weaponId];
      const unlocked = this.unlockedWeapons.includes(weaponId);
      const level = this.weaponLevels[weaponId] ?? 1;
      const evolution = this.weaponEvolutions[weaponId] ?? null;
      const mastery = this.weaponMasteries?.[weaponId] ?? null;
      const stats = getWeaponStats(weaponId, level, {
        ...this.getResonanceModifiers(weaponId),
        evolutionRouteId: evolution?.id,
        masteryId: mastery?.id
      });
      const art = WEAPON_ART[weaponId] ?? { artKey: 'unknown', artLabel: '未知', weaponClass: stats.weaponClass ?? 'projectile' };

      return {
        id: weaponId,
        unlocked,
        active: weaponId === this.activeWeaponId,
        artKey: art.artKey,
        artLabel: art.artLabel,
        weaponClass: weapon.weaponClass ?? art.weaponClass,
        displayName: unlocked ? weapon.name : '未解锁武器',
        realName: weapon.name,
        rarity: weapon.rarity,
        branchName: weapon.branchName,
        branchColor: weapon.branchColor,
        resonance: this.profile?.resonance?.[weaponId] ?? 0,
        resonanceInvestment: getResonanceInvestment(this.profile, weaponId),
        level: unlocked ? level : 0,
        damage: unlocked ? stats.damage : null,
        cooldownMs: unlocked ? stats.cooldownMs : null,
        projectileCount: unlocked ? stats.projectileCount : null,
        estimatedDps: unlocked ? stats.estimatedDps : null,
        projectileSize: unlocked ? stats.projectileSize : null,
        pierce: unlocked ? stats.pierce : null,
        unlockHint: weapon.unlockHint,
        lore: unlocked ? weapon.lore : '图鉴记录仍是灰色。下一枚武器棱核、遗物密钥或隐藏通道可能会改写它。',
        routes: weapon.evolutions.map((route) => ({
          id: route.id,
          name: route.name,
          path: route.path,
          summary: route.summary,
          tradeoff: describeRouteTradeoff(weaponId, route.id),
          active: evolution?.id === route.id
        })),
        evolutionName: evolution?.name ?? null,
        masteryName: mastery?.name ?? null
      };
    });

    const activeWeapon = weapons.find((weapon) => weapon.active);
    return {
      totalCount: weapons.length,
      unlockedCount: weapons.filter((weapon) => weapon.unlocked).length,
      relics: this.gems.relic ?? 0,
      perfectDodges: this.perfectDodges,
      buildHeat: this.buildHeat ?? 0,
      buildHighlights: [...(this.buildHighlights ?? [])],
      longTerm: this.getLongTermState(),
      rift: getRiftView(this.hiddenRift, this.gems.relic ?? 0),
      discoveries: [...(this.hiddenDiscoveries ?? [])],
      weapons,
      leaderboard: buildLeaderboard({
        activeWeaponName: activeWeapon?.evolutionName ?? activeWeapon?.displayName ?? '符文投射刃',
        activeBuild: this.getLeaderboardBuildLabel(),
        score: this.score,
        maxCombo: this.combo.maxCombo,
        perfectDodges: this.perfectDodges,
        savedEntries: this.getLeaderboardEntries()
      })
    };
  }

  recordRunResult() {
    if (this.runRecorded) {
      return null;
    }

    const entry = {
      name: sanitizePlayerName(this.currentPlayerName),
      build: this.getLeaderboardBuildLabel(),
      score: this.score,
      level: this.level,
      mode: this.mode,
      maxCombo: this.combo.maxCombo,
      perfectDodges: this.perfectDodges,
      outcome: this.runStage === 'hidden_victory'
        ? 'hidden_victory'
        : this.runStage === 'campaign_victory'
          ? 'campaign_victory'
          : this.runStage === 'hidden_trial_failed' ? 'hidden_trial_failed' : 'gameover',
      createdAt: Date.now()
    };
    const profile = this.getPersistentProfile();
    recordLongTermRun(profile, entry);
    this.persistCollectionProfile();
    this.ui?.updateLongTermChallenges?.(this.getLongTermState());
    const entries = [entry, ...this.getSavedLeaderboard()]
      .sort((a, b) => b.score - a.score)
      .slice(0, PLAYER_LEADERBOARD_LIMIT);
    this.savedLeaderboard = entries;
    writeSavedLeaderboard(this.storage, entries);
    this.ui?.updateStartLeaderboard?.(entries, 'local');
    if (this.leaderboardClient) {
      this.pendingLeaderboardSubmission = this.submitLeaderboardEntry(entry)
        .then((result) => {
          this.sharedLeaderboard = Array.isArray(result.entries) ? result.entries : [];
          this.leaderboardSource = 'shared';
          this.leaderboardMeta = result;
          this.ui?.updateStartLeaderboard?.(this.sharedLeaderboard, 'shared', result);
          return result;
        })
        .catch(() => {
          this.leaderboardSource = 'local';
          this.leaderboardMeta = null;
          this.ui?.updateStartLeaderboard?.(entries, 'local');
          return null;
        });
    }
    this.runRecorded = true;
    return entry;
  }

  beginLeaderboardRun(mode = this.mode) {
    if (!this.leaderboardClient?.startRun) {
      this.leaderboardRun = null;
      this.pendingLeaderboardRun = null;
      return null;
    }
    const profile = this.getPersistentProfile();
    profile.deviceId ||= createDeviceId();
    writePersistentProfile(this.storage, profile);
    this.pendingLeaderboardRun = this.leaderboardClient.startRun({
      mode,
      deviceId: profile.deviceId
    }).then((ticket) => {
      this.leaderboardRun = ticket;
      return ticket;
    }).catch(() => {
      this.leaderboardRun = null;
      return null;
    });
    return this.pendingLeaderboardRun;
  }

  async submitLeaderboardEntry(entry) {
    if (!this.leaderboardClient?.submit) return null;
    if (!this.leaderboardClient.startRun) return this.leaderboardClient.submit(entry);
    const ticket = this.leaderboardRun ?? await this.pendingLeaderboardRun;
    if (!ticket?.runId || !ticket?.challengeId) {
      throw new Error('Leaderboard run ticket unavailable');
    }
    return this.leaderboardClient.submit({
      ...entry,
      runId: ticket.runId,
      challengeId: ticket.challengeId
    });
  }

  async refreshLeaderboard() {
    if (!this.leaderboardClient) {
      const localEntries = this.getSavedLeaderboard();
      this.ui?.updateStartLeaderboard?.(localEntries, 'local');
      return localEntries;
    }

    try {
      const result = await this.leaderboardClient.load(this.leaderboardBoard);
      this.sharedLeaderboard = Array.isArray(result) ? result : result.entries;
      this.leaderboardSource = 'shared';
      this.leaderboardMeta = Array.isArray(result) ? null : result;
      this.ui?.updateStartLeaderboard?.(this.sharedLeaderboard, 'shared', this.leaderboardMeta);
      this.ui?.updateLongTermChallenges?.(this.getLongTermState());
      return this.sharedLeaderboard;
    } catch {
      this.leaderboardSource = 'local';
      this.leaderboardMeta = null;
      const localEntries = this.getSavedLeaderboard();
      this.ui?.updateStartLeaderboard?.(localEntries, 'local');
      return localEntries;
    }
  }

  setLeaderboardBoard(board) {
    this.leaderboardBoard = board === 'all_time' ? 'all_time' : 'weekly';
    return this.refreshLeaderboard();
  }

  getLongTermState() {
    return getLongTermChallengeState(this.getPersistentProfile());
  }

  claimLongTermChallenge(challengeId) {
    const result = claimChallengeReward(this.getPersistentProfile(), challengeId);
    if (result.ok) {
      this.persistCollectionProfile();
      this.setMessage(`长期挑战完成：共鸣核 +${result.reward}`, 1800);
      this.audio?.playHighlight?.();
    }
    this.ui?.updateLongTermChallenges?.(this.getLongTermState());
    return result;
  }

  investWeaponResonance(weaponId) {
    const result = investResonance(this.getPersistentProfile(), weaponId);
    if (result.ok) {
      this.persistCollectionProfile();
      this.setMessage(`${WEAPONS[weaponId].name} 共鸣提升至 ${result.points}`, 1800);
      this.audio?.playUpgrade?.();
    }
    return result;
  }

  getLeaderboardEntries() {
    return this.sharedLeaderboard?.length ? this.sharedLeaderboard : this.getSavedLeaderboard();
  }

  getSavedLeaderboard() {
    this.savedLeaderboard ??= readSavedLeaderboard(this.storage);
    return this.savedLeaderboard.map((entry) => ({ ...entry }));
  }

  getLeaderboardBuildLabel() {
    const weapon = this.getWeaponDisplay();
    const level = this.weaponLevels[this.activeWeaponId] ?? weapon.level ?? 1;
    const mastery = this.weaponMasteries?.[this.activeWeaponId];
    const masteryLabel = mastery ? ` / ${mastery.name}` : '';
    const highlight = this.buildHighlights?.at(-1)?.name;
    const highlightLabel = highlight ? ` / ${highlight}` : '';
    const finaleLabel = this.runStage === 'hidden_victory'
      ? ' / 隐藏试炼通关'
      : this.runStage === 'hidden_trial_failed' ? ' / 隐藏试炼失败' : this.runStage === 'campaign_victory' ? ' / 战役通关' : '';
    return `${weapon.name} Lv.${level}${masteryLabel} / ${this.combo.maxCombo} 连击 / ${this.perfectDodges} 次完美闪避${highlightLabel}${finaleLabel}`;
  }

  exportDiagnostics(download) {
    const snapshot = this.getSnapshot({ includeArmory: true });
    if (!download) {
      console.log(`${GAME_TITLE} diagnostics`, snapshot);
      this.setMessage('诊断数据已输出到控制台。', 1200);
      return;
    }

    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pixel-shooting-diagnostics-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  getSnapshot(options = {}) {
    return {
      mode: this.mode,
      state: this.state,
      runStage: this.runStage,
      level: this.level,
      levelLabel: this.runStage === 'hidden_trial'
        ? `试炼 ${this.hiddenTrialRun?.stage ?? 1}/${HIDDEN_TRIAL_STAGE_COUNT}`
        : String(this.level),
      score: this.score,
      theme: this.getTheme(),
      chapter: this.getChapter(),
      latestMemory: this.memoryFragments.at(-1) ?? null,
      player: this.player,
      progression: this.progression,
      gems: this.gems,
      weapon: this.getWeaponDisplay(),
      combo: this.combo,
      threat: this.threat,
      time: this.timeState,
      worldTimeMs: this.worldTimeMs,
      playerProjectiles: this.playerProjectiles,
      enemyProjectiles: this.enemyProjectiles,
      enemies: this.enemies,
      gemsOnMap: this.gemsOnMap.map((gem) => gem.type === 'weapon'
        ? {
            ...gem,
            pickupPreview: getWeaponGemPickupPreview({
              weaponId: gem.weaponId,
              activeWeaponId: this.activeWeaponId,
              weaponLevels: this.weaponLevels,
              unlockedWeapons: this.unlockedWeapons
            })
          }
        : gem),
      boss: this.boss,
      deathVisuals: this.deathVisuals,
      particles: this.particles.particles,
      floaters: this.particles.floaters,
      rings: this.particles.rings,
      weaponEffects: this.weaponEffects.snapshot(),
      impact: { ...this.screenImpact },
      armory: (options.includeArmory || this.armoryOpen) ? this.getArmoryState() : null,
      presentation: {
        cinematic: this.presentationMode,
        compactHud: this.presentationMode,
        focusLabel: this.presentationMode ? 'CLIP' : 'PLAY'
      },
      audio: {
        musicEnabled: this.musicEnabled
      },
      controls: {
        enabled: this.areGameplayControlsEnabled()
      },
      lootReveal: this.lootReveals.at(-1) ?? null,
      hiddenTrial: this.hiddenTrialRun ? { ...this.hiddenTrialRun } : null,
      upgradeReadiness: this.getUpgradeReadiness(),
      message: this.message,
      messagePriorityMs: this.messagePriorityMs
    };
  }
}

function isWeaponActionReady(weapon, gems) {
  if (!weapon) return false;
  if (weapon.masteryState === 'ready') {
    return weapon.masteries.some((mastery) => (gems.advanced ?? 0) >= mastery.cost);
  }
  if (weapon.evolutionState === 'ready') {
    return weapon.level >= weapon.maxLevel || Boolean(weapon.forgeQuote?.affordable);
  }
  return Boolean(weapon.next && weapon.forgeQuote?.affordable);
}

export function getGemPickupAction(type) {
  return {
    ultimate: 'pickupUltimateGem',
    advanced: 'pickupAdvancedGem',
    shield: 'pickupShieldGem',
    relic: 'pickupRelic'
  }[type] ?? null;
}

function parseUpgradeRequest(upgradeId) {
  const [baseId, choiceId = null] = String(upgradeId).split(':');
  return {
    upgradeId: baseId,
    evolutionRouteId: baseId === 'weapon' ? choiceId : null,
    masteryId: baseId === 'mastery' ? choiceId : null
  };
}

function createHiddenRiftState() {
  return {
    opened: false,
    progress: 0,
    requiredRelics: 3,
    pity: 0,
    rarePityLimit: 4,
    openedAtLevel: null
  };
}

function createScreenImpactState() {
  return {
    intensity: 0,
    remainingMs: 0,
    durationMs: 1,
    color: '#ffffff'
  };
}

function createPersistentProfile() {
  return {
    version: 4,
    deviceId: null,
    unlockedWeapons: ['basic_knife'],
    resonance: {},
    hiddenRift: createHiddenRiftState(),
    campaign: {
      completions: 0,
      bestScore: 0,
      completedAt: null
    },
    hiddenTrial: {
      attempts: 0,
      clears: 0,
      bestScore: 0,
      firstClearAt: null
    },
    longTerm: createLongTermProgress(),
    discoveries: [],
    memoryFragments: [],
    discoveredMasteries: [],
    settings: {
      musicEnabled: true
    }
  };
}

function getRiftView(hiddenRift, relics) {
  const rift = hiddenRift ?? createHiddenRiftState();
  const progress = Math.min(Math.max(rift.progress ?? 0, relics ?? 0), rift.requiredRelics);
  const opened = Boolean(rift.opened || progress >= rift.requiredRelics);

  return {
    opened,
    progress,
    requiredRelics: rift.requiredRelics,
    nextRareIn: opened ? Math.max(0, rift.rarePityLimit - rift.pity) : null,
    label: opened
      ? `隐藏试炼已解锁，稀有保底还差 ${Math.max(0, rift.rarePityLimit - rift.pity)} 次`
      : `隐藏通道信号 ${progress}/${rift.requiredRelics}`
  };
}

function describeRouteTradeoff(weaponId, routeId) {
  const baseline = getWeaponStats(weaponId, 5);
  const routed = getWeaponStats(weaponId, 5, { evolutionRouteId: routeId });
  const pros = [];
  const cons = [];

  addDeltaLine(pros, cons, '伤害', routed.damage - baseline.damage, true);
  addDeltaLine(pros, cons, '弹数', routed.projectileCount - baseline.projectileCount, true);
  addDeltaLine(pros, cons, '冷却', routed.cooldownMs - baseline.cooldownMs, false, 'ms');
  addDeltaLine(pros, cons, '穿透', routed.pierce - baseline.pierce, true);
  addDeltaLine(pros, cons, '爆炸半径', routed.blastRadius - baseline.blastRadius, true);

  if (routed.returns && !baseline.returns) {
    pros.push('回旋弹道');
  }

  return {
    pros: pros.length ? pros : ['形态特性稳定'],
    cons: cons.length ? cons : ['无明显数值代价'],
    summary: `收益：${(pros.length ? pros : ['形态特性稳定']).join('，')} / 代价：${(cons.length ? cons : ['无明显数值代价']).join('，')}`
  };
}

function describeMasteryTradeoff(weaponId, routeId, masteryId) {
  if (!routeId) {
    return {
      pros: ['进化后解锁'],
      cons: ['当前路线未定'],
      summary: '先在 Lv.5 选择进化路线，再锁定最终专精。'
    };
  }

  const baseline = getWeaponStats(weaponId, 5, { evolutionRouteId: routeId });
  const mastered = getWeaponStats(weaponId, 5, { evolutionRouteId: routeId, masteryId });
  const pros = [];
  const cons = [];

  addDeltaLine(pros, cons, '伤害', mastered.damage - baseline.damage, true);
  addDeltaLine(pros, cons, '冷却', mastered.cooldownMs - baseline.cooldownMs, false, 'ms');
  addDeltaLine(pros, cons, '穿透', mastered.pierce - baseline.pierce, true);
  addDeltaLine(pros, cons, '爆炸半径', mastered.blastRadius - baseline.blastRadius, true);

  return {
    pros: pros.length ? pros : ['循环稳定'],
    cons: cons.length ? cons : ['路线锁定'],
    summary: `收益：${(pros.length ? pros : ['循环稳定']).join('，')} / 代价：${(cons.length ? cons : ['路线锁定']).join('，')}`
  };
}

function addDeltaLine(pros, cons, label, delta, higherIsBetter, suffix = '') {
  if (delta === 0) {
    return;
  }

  const signed = `${delta > 0 ? '+' : ''}${delta}${suffix}`;
  const good = higherIsBetter ? delta > 0 : delta < 0;
  (good ? pros : cons).push(`${label} ${signed}`);
}

function buildLeaderboard({ activeWeaponName, activeBuild = null, score, maxCombo, perfectDodges, savedEntries = [] }) {
  const current = {
    name: '本局',
    build: activeBuild ?? `${activeWeaponName} / ${maxCombo} 连击 / ${perfectDodges} 次完美闪避`,
    score
  };
  const saved = savedEntries.map((entry, index) => ({
    name: index === 0 ? `${entry.name} / 历史最佳` : entry.name,
    build: entry.build,
    score: entry.score
  }));
  return [
    current,
    ...saved.sort((a, b) => b.score - a.score).slice(0, 4)
  ];
}

function getDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readPersistentProfile(storage) {
  const profile = createPersistentProfile();
  if (!storage?.getItem) {
    return profile;
  }

  try {
    const parsed = JSON.parse(storage.getItem(PROFILE_STORAGE_KEY) ?? 'null');
    if (!parsed || typeof parsed !== 'object') {
      return profile;
    }

    const unlockedWeapons = Array.isArray(parsed.unlockedWeapons)
      ? parsed.unlockedWeapons.filter((weaponId) => WEAPONS[weaponId])
      : [];
    profile.unlockedWeapons = [...new Set(['basic_knife', ...unlockedWeapons])];
    profile.deviceId = typeof parsed.deviceId === 'string' && /^device-[a-z0-9-]{8,}$/i.test(parsed.deviceId)
      ? parsed.deviceId
      : null;
    profile.resonance = Object.fromEntries(
      Object.entries(parsed.resonance ?? {})
        .filter(([weaponId, value]) => WEAPONS[weaponId] && Number.isFinite(value))
        .map(([weaponId, value]) => [weaponId, Math.max(0, Math.floor(value))])
    );
    profile.hiddenRift = normalizeHiddenRiftState(parsed.hiddenRift);
    profile.campaign = {
      completions: normalizeProfileCount(parsed.campaign?.completions),
      bestScore: normalizeProfileCount(parsed.campaign?.bestScore),
      completedAt: Number.isFinite(parsed.campaign?.completedAt) ? parsed.campaign.completedAt : null
    };
    profile.hiddenTrial = {
      attempts: normalizeProfileCount(parsed.hiddenTrial?.attempts),
      clears: normalizeProfileCount(parsed.hiddenTrial?.clears),
      bestScore: normalizeProfileCount(parsed.hiddenTrial?.bestScore),
      firstClearAt: Number.isFinite(parsed.hiddenTrial?.firstClearAt) ? parsed.hiddenTrial.firstClearAt : null
    };
    profile.longTerm = createLongTermProgress(parsed.longTerm);
    profile.discoveries = Array.isArray(parsed.discoveries) ? parsed.discoveries.slice(-60) : [];
    profile.memoryFragments = Array.isArray(parsed.memoryFragments) ? parsed.memoryFragments.slice(-60) : [];
    profile.discoveredMasteries = Array.isArray(parsed.discoveredMasteries)
      ? [...new Set(parsed.discoveredMasteries.filter((entry) => typeof entry === 'string'))]
      : [];
    profile.settings.musicEnabled = parsed.settings?.musicEnabled !== false;
    return profile;
  } catch {
    return profile;
  }
}

function normalizeProfileCount(value) {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function normalizeHiddenRiftState(value) {
  const state = createHiddenRiftState();
  if (!value || typeof value !== 'object') return state;

  state.opened = value.opened === true;
  state.progress = Math.min(state.requiredRelics, normalizeProfileCount(value.progress));
  state.pity = Math.min(state.rarePityLimit, normalizeProfileCount(value.pity));
  state.openedAtLevel = Number.isFinite(value.openedAtLevel) && value.openedAtLevel >= 1
    ? Math.floor(value.openedAtLevel)
    : null;
  return state;
}

function createDeviceId() {
  const id = globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `device-${id.toLowerCase()}`;
}

function writePersistentProfile(storage, profile) {
  if (!storage?.setItem) {
    return;
  }

  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // 浏览器隐私模式下保留本局状态，持久收藏退化为内存数据。
  }
}

function readSavedLeaderboard(storage) {
  if (!storage?.getItem) {
    return [];
  }

  try {
    const parsed = JSON.parse(storage.getItem(LOCAL_LEADERBOARD_KEY) ?? '[]');
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((entry) => Number.isFinite(entry?.score))
      .map((entry) => ({
        name: sanitizePlayerName(entry.name),
        build: typeof entry.build === 'string' && entry.build.trim() ? entry.build : '未记录构筑',
        score: Math.round(entry.score),
        level: Number.isFinite(entry.level) ? entry.level : 1,
        mode: entry.mode === 'survival' ? 'survival' : 'normal',
        maxCombo: Number.isFinite(entry.maxCombo) ? entry.maxCombo : 0,
        perfectDodges: Number.isFinite(entry.perfectDodges) ? entry.perfectDodges : 0,
        createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : 0
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, PLAYER_LEADERBOARD_LIMIT);
  } catch {
    return [];
  }
}

function writeSavedLeaderboard(storage, entries) {
  if (!storage?.setItem) {
    return;
  }

  try {
    storage.setItem(LOCAL_LEADERBOARD_KEY, JSON.stringify(entries));
  } catch {
    // 浏览器隐私模式或嵌入环境可能禁止 localStorage，榜单退化为本局展示。
  }
}

function sanitizePlayerName(value) {
  const name = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return name || DEFAULT_PLAYER_NAME;
}
