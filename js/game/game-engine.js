import { ComboTracker } from '../core/combo-tracker.js';
import { CombatFeedback, advanceHitReactions, bladeNotice, getStrikeStyle, impactDirection } from './combat-feedback.js';
import { getActionTimeMs } from '../core/action-cost-table.js';
import { AFTERGLOW_BASE_MS, advanceAfterglow, createAfterglowState } from './afterglow-system.js';
import { advanceTimeRelics, createTimeRelicDraft, createTimeRelicState, getTimeRelicEffects, TIME_RELICS, TIME_RELIC_LIMIT } from './time-relic-system.js';
import { calculateThreat } from '../core/threat-system.js';
import { TimeController } from '../core/time-controller.js';
import { applyUpgrade, createPlayerProgression, createUpgradeDraft, getUpgradeQuote, REGULAR_UPGRADE_IDS, UPGRADE_DEFINITIONS } from '../core/progression.js';
import { decodeBuildShare, encodeBuildShare } from '../shared/build-share.js';
import { applyWeaponGemPickup, createFinisherProjectile, createProjectiles, getNextWeaponId, getWeaponStats, tryEvolveWeapon, WEAPON_MASTERIES, WEAPON_ORDER, WEAPONS } from '../core/weapon-system.js';
import { getWeaponEffectProfile } from '../core/weapon-effect-profiles.js';
import { clamp, distance, normalize } from '../core/math.js';
import { projectileIntersectsTarget, resolveIncomingDamage, resolvePlayerProjectileHits, resolveProjectileParries } from './combat-system.js';
import { normalizeVisualSettings, VISUAL_SETTING_KEYS } from './visual-settings.js';
import { describeDeath } from './death-feedback.js';
import { RANKING_RULE_VERSION, LEGACY_RULE_VERSION, getWeeklyChallenge, calculateWeeklyRankScore, matchesLeaderboardSelection, normalizeLeaderboardSelection, sortLeaderboardEntries, trimLeaderboardArchive } from '../shared/leaderboard-rules.js';
import { advanceCharacterVisual, advanceDeathVisuals, createCharacterVisual, createDeathVisual, setCharacterVisualState } from './character-visual-system.js';
import { updateLiveBoss as updateBossBehavior, updateLiveEnemies as updateEnemyBehaviors } from './enemy-ai-system.js';
import { buildEncounter, getThemeForLevel } from './encounter-system.js';
import { getHostileAttackProfile } from './hostile-attack-data.js';
import { HostileAttackDirector } from './hostile-attack-system.js';
import { advanceHostileVisual, setHostileVisualState } from './hostile-visual-system.js';
import { InputManager } from './input-manager.js';
import { cancelPlayerAttack, createPlayerAttackState, updatePlayerAttack } from './player-attack-system.js';
import { applySupplyOffer, createSupplyAltars, isSupplyLevel } from './chapter-experience-data.js';
import { absorbIntoSingularities, guideRecalledBlades, recordSpearTrack, requestBladeRecall } from './signature-weapon-system.js';
import { updateGems, updateProjectiles } from './motion-system.js';
import { CAMPAIGN_ENDING, GEM_LABELS, GAME_TITLE, HIDDEN_TRIAL_ENDING, getBossDeathLine, getChapterForLevel, getLevelIntroLine, getMemoryFragment } from './narrative-data.js';
import { ParticleSystem } from './particle-system.js';
import { Renderer } from './renderer.js';
import { DodgeMovementWindow } from './dodge-movement.js';
import { addGems as addGemReward, collectGems, createGemDrop, createWeaponGemDrop, getBossGemDrops, getEnemyGemDrops, getGemName, getWeaponGemPickupPreview } from './resource-system.js';
import { WORLD } from './world-data.js';
import { AudioFeedback } from './audio-system.js';
import { getMusicKeyForScene } from './music-data.js';
import { WeaponEffectSystem } from './weapon-effect-system.js';
import { WeaponTriggerSystem } from './weapon-trigger-system.js';
import { applyQuickUpgrade, buildQuickEncounter, createQuickRun, getQuickStageProgress, QUICK_GUARDIANS, QUICK_STAGE_LEVELS, QUICK_UPGRADES, readQuickProgress, saveQuickProgress } from './quick-run-system.js';
import { advanceTimebreak, empowerBlade, gainShards, PATH_NAMES, SHARDS, shortRunOptions, timebreakView } from './timebreak.js';
import { fireSparks, fusionOf } from './quick-synergy.js';
import { loadFieldGuide } from '../core/field-guide.js';
import { castRush, createRush, enterRushRoom, perfectRush, reportRush, rollRandom, rushKill, tickRush, parseRoll } from './quick-rush.js';
import { getQuickAttackProfile } from './quick-attack-data.js';
import { createChallengeRandom, normalizeDailyChallenge } from './daily-challenge.js';
import { getDailyRecord, loadDailyRecords, saveDailyResult } from './daily-records.js';
import { getKeepsakesView, updateKeepsakes } from './keepsakes.js';
import { captureCampaignCheckpoint, normalizeCampaignCheckpoint, restoreCampaignCheckpoint } from './campaign-checkpoint.js';
import { readCampaignSave, writeCampaignSave } from './campaign-save.js';
import { ActivePlayClock } from './active-play-clock.js';
import { TestModes, parseTestCode, saveTestPreference } from './test-modes.js';
import { FinalCrownSystem } from './final-crown-system.js';
import { loadFinalCrownAssets } from './final-crown-presentation.js';
import { advanceTutorial, createTutorial, getTutorialView, skipTutorial, tutorialBlocksCombat } from './tutorial-system.js';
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
const SECONDARY_DAMAGE_SCALE = 0.65;
const DEFAULT_PLAYER_NAME = '匿名猎手';
const WEAPON_ART = Object.fromEntries([
  ['basic_knife', 'blade', '投射刃', 'projectile'],
  ['combat_knife', 'dagger', '棱面刃', 'projectile'],
  ['pierce_lance', 'lance', '穿透枪', 'pierce'],
  ['orbit_blade', 'orbit', '回旋刃', 'orbit'],
  ['scatter_fang', 'scatter', '散射牙', 'scatter'],
  ['pulse_rifle', 'rifle', '脉冲枪', 'rifle'],
  ['void_repeater', 'repeater', '虚空枪', 'control'],
  ['thunder_bow', 'bow', '雷弓', 'chain'],
  ['chrono_cannon', 'cannon', '重炮', 'blast'],
  ['singularity_lotus', 'lotus', '奇点莲', 'pull'],
  ['starfall_staff', 'staff', '星术杖', 'magic'],
  ['prism_beam', 'beam', '棱光束', 'beam'],
  ['rune_codex', 'codex', '符文书', 'zone'],
  ['spirit_bell', 'bell', '灵契铃', 'summon'],
  ['corrosive_hex', 'hex', '咒瓶', 'curse']
].map(([id, artKey, artLabel, weaponClass]) => [id, { artKey, artLabel, weaponClass }]));

export class GameEngine {
  constructor(canvas, ui, options = {}) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.ui = ui;
    this.storage = options.storage ?? getDefaultStorage();
    this.testModes = new TestModes();
    this.testConsoleOpen = false;
    this.loadCrownAssets = options.loadCrownAssets ?? loadFinalCrownAssets;
    this.leaderboardClient = options.leaderboardClient ?? null;
    this.experience = options.experienceClient ?? null;
    this.sharedLeaderboard = [];
    this.leaderboardSource = 'local';
    this.leaderboardBoard = 'weekly';
    this.leaderboardMode = 'normal';
    this.leaderboardRuleVersion = RANKING_RULE_VERSION;
    this.leaderboardLoadSequence = 0;
    this.leaderboardMeta = null;
    this.leaderboardRun = null;
    this.pendingLeaderboardRun = null;
    this.pendingLeaderboardSubmission = null;
    this.profile = readPersistentProfile(this.storage);
    this.savedLeaderboard = readSavedLeaderboard(this.storage);
    this.quickProgress = readQuickProgress(this.storage);
    this.dailyRecords = loadDailyRecords(this.storage);
    this.dailySaveFailed = !this.dailyRecords.readable;
    this.keepsakes = updateKeepsakes(this.storage, null, { quick: this.quickProgress, daily: this.dailyRecords });
    this.savedCampaign = readCampaignSave(this.storage);
    this.random = options.random ?? Math.random;
    this.hostileAttackDirector = new HostileAttackDirector({ random: this.random,
      profileLookup: (source) => getQuickAttackProfile(source) ?? getHostileAttackProfile(source)
    });
    this.audio = options.audio ?? new AudioFeedback();
    this.musicEnabled = this.profile.settings?.musicEnabled !== false;
    this.visualSettings = normalizeVisualSettings(this.profile.settings);
    this.visualSettingsSaveFailed = false;
    this.oneHandEnabled = this.profile.settings?.oneHandEnabled === true;
    this.controlSettingsSaveFailed = false;
    this.audio?.setMusicEnabled?.(this.musicEnabled);
    this.input = options.input ?? new InputManager(globalThis.window, {
      canCaptureKey: (code, event) => this.state === 'playing'
        && (code === 'Escape' || (event?.target === canvas && this.areGameplayControlsEnabled()))
    });
    this.particles = new ParticleSystem({ reducedMotion: this.visualSettings.reduceBackgroundMotion });
    this.fps = 0;
    this.lastFrameAt = 0;
    this.nowMonotonic = options.nowMonotonic ?? (() => performance.now());
    this.playClock = new ActivePlayClock();
    this.pageVisible = globalThis.document?.visibilityState !== 'hidden';
    this.frameTimestamp = null;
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

  openTestConsole() {
    if (this.state !== 'menu' && (this.state !== 'playing' || this.upgradeOpen || this.armoryOpen
      || this.lootRevealOpen || this.quickRun?.awaitingChoice || this.firstUpgradeGuideOpen)) return false;
    if (this.state === 'playing') this.setPaused(true);
    this.cancelAttack();
    this.mobileControls?.releaseAll();
    this.input.cancelAll?.();
    this.testConsoleOpen = true;
    this.ui.showTestConsole?.(true, this.testModes.getView());
    return true;
  }

  closeTestConsole() {
    this.testModes?.cancelActivation();
    this.testConsoleOpen = false;
    this.ui.showTestConsole?.(false);
    this.input?.cancelAll?.();
  }

  async submitTestCode(value) {
    if (!this.testConsoleOpen || this.testModes.loading) return false;
    const flag = parseTestCode(value);
    const report = message => this.ui.updateTestConsole?.(this.testModes.getView(), message);
    if (!flag) { report('口令无效，请重试。'); return false; }
    if (flag === 'crown' && !this.testModes.crown) {
      const generation = ++this.testModes.generation;
      this.testModes.loading = true;
      report('正在唤醒星冕…');
      try {
        const assets = await this.loadCrownAssets();
        if (generation !== this.testModes.generation || !this.testConsoleOpen) return false;
        this.crownAssets = assets;
      } catch {
        if (generation !== this.testModes.generation) return false;
        this.testModes.loading = false;
        report('星冕素材加载失败，原武器未改变；可再次输入口令重试。');
        return false;
      }
      this.testModes.loading = false;
    }
    this.testModes.toggle(flag);
    this.syncTestModes();
    report(`${flag === 'god' ? '无限生命' : '终焉星冕'}已${this.testModes[flag] ? '开启' : '关闭'}。${this.testModes.tainted ? '本局成绩与成长不保存。' : '设置仅用于下一局。'}`);
    return true;
  }

  syncTestModes() {
    if (this.testModes.tainted && this.quickRun?.breaker?.rush) {
      this.quickRun.breaker.rush = null;
      for (const enemy of this.enemies) enemy.crowned = false;
    }
    if (this.player) {
      if (this.testModes.crown !== Boolean(this.player.crownEquipped)) {
        this.cancelAttack();
        this.crownSystem?.clear(this.playerProjectiles);
        this.crownAssets?.stop?.(this.audio);
        if (this.testModes.crown) {
          this.crownOriginalWeapon = this.activeWeaponId;
          this.playerProjectiles.length = 0;
          this.weaponEffects.clear();
          this.weaponTriggers.clear();
        } else if (this.crownOriginalWeapon) {
          this.activeWeaponId = this.crownOriginalWeapon;
          this.progression.weaponLevel = this.weaponLevels[this.activeWeaponId];
        }
        this.player.crownEquipped = this.testModes.crown;
      }
      if (this.testModes.god && !this.player.godMode) this.player.health = this.player.maxHealth;
      this.player.godMode = this.testModes.god;
      if (!this.testModes.god) this.player.godFeedbackMs = 0;
      this.progression.health = this.player.health;
    }
    if (this.testModes.tainted) {
      this.leaderboardRun = this.pendingLeaderboardRun = null;
      this.leaderboardRunStatus = 'test';
      this.experience?.excludeTestVisit?.();
      this.ui.updateCampaignSave?.(this.getCampaignSaveView());
    }
  }

  reloadNormalProgress() {
    this.profile = readPersistentProfile(this.storage);
    this.unlockedWeapons = [...this.profile.unlockedWeapons];
    this.hiddenRift = { ...this.profile.hiddenRift };
    this.hiddenDiscoveries = this.profile.discoveries.map(entry => ({ ...entry }));
    this.memoryFragments = this.profile.memoryFragments.map(entry => ({ ...entry }));
    this.quickProgress = readQuickProgress(this.storage);
    this.dailyRecords = loadDailyRecords(this.storage);
    this.dailySaveFailed = !this.dailyRecords.readable;
    this.savedLeaderboard = readSavedLeaderboard(this.storage);
    this.resultKeepsakeIds = [];
    this.quickSaveFailed = false;
  }

  saveProfilePreference(key, value) {
    return this.testModes?.tainted
      ? saveTestPreference(this.storage, PROFILE_STORAGE_KEY, key, value, ['musicEnabled', 'oneHandEnabled', ...VISUAL_SETTING_KEYS])
      : writePersistentProfile(this.storage, this.getPersistentProfile());
  }

  frame(timestamp) {
    this.frameTimestamp = timestamp;
    try {
      this.runFrame(timestamp);
    } finally {
      this.frameTimestamp = null;
    }
  }

  syncQuickPlayTime(timestamp) {
    if (!this.quickRun && !this.experience?.enabled) return;
    const active = this.pageVisible && globalThis.document?.visibilityState !== 'hidden'
      && this.areGameplayControlsEnabled();
    const at = timestamp ?? this.frameTimestamp ?? this.nowMonotonic();
    this.experience?.sample(at, active, tutorialBlocksCombat(this.tutorial) ? 0 : this.quickRun?.stage ?? this.level);
    if (this.quickRun) this.quickRun.activeMs += this.playClock.sample(at, active);
  }

  setPageVisible(visible) {
    this.pageVisible = Boolean(visible);
    if (!this.pageVisible) this.crownAssets?.stop?.(this.audio);
    if (!this.pageVisible) this.hostileAttackDirector.observePlayerStop({ active: false });
    this.syncQuickPlayTime();
    this.lastFrameAt = 0;
  }

  runFrame(timestamp) {
    this.syncQuickPlayTime(timestamp);
    if (globalThis.document?.visibilityState === 'hidden') {
      this.hostileAttackDirector.observePlayerStop({ active: false });
      this.lastFrameAt = timestamp;
      requestAnimationFrame((time) => this.frame(time));
      return;
    }

    const deltaMs = this.lastFrameAt ? Math.min(50, timestamp - this.lastFrameAt) : 16.67;
    this.lastFrameAt = timestamp;
    this.fps = this.fps * 0.9 + (1000 / deltaMs) * 0.1;

    this.handleGlobalInput();
    this.syncQuickPlayTime(timestamp);

    if (!this.areGameplayControlsEnabled()) {
      this.hostileAttackDirector.observePlayerStop({ active: false });
      this.mobileControls?.releaseAll();
      this.input.releaseVirtualControls?.();
    }

    const playing = this.areGameplayControlsEnabled();
    if (playing) {
      const acted = this.update(deltaMs);
      if (this.experience?.enabled && acted) {
        this.experience.markFirstInput(this.nowMonotonic());
      }
    } else if (this.state === 'gameover') {
      advanceDeathVisuals(this.deathVisuals, deltaMs);
      const meter = this.quickRun?.breaker;
      if (meter?.finishMs > 0) {
        meter.finishMs -= deltaMs;
        if (meter.rush) tickRush(this, meter.rush, deltaMs, 0, 0);
        this.particles.update(deltaMs);
        this.updateScreenImpact(deltaMs);
        if (meter.echo && (meter.echo.left -= deltaMs) <= 0) meter.echo = null;
      }
    }
    this.syncQuickPlayTime(timestamp);

    const snapshot = this.getSnapshot({ armoryCacheMs: 250 });
    this.mobileControls?.updateState(snapshot.controls);
    this.renderer.render(snapshot);
    const rush = this.quickRun?.breaker?.rush;
    if (rush && (playing || (this.state === 'gameover' && this.quickRun.breaker.finishMs > 0))) {
      this.ui.captureHighlight?.(this.canvas, deltaMs, rush.highlight, this.timeState.tone === 'flowing' || this.state === 'gameover');
    }
    this.ui.updateHud(snapshot);
    this.ui.updateArmory?.(snapshot.armory);
    this.ui.updateDiagnostics(snapshot, this.fps);
    this.input.endFrame();

    requestAnimationFrame((time) => this.frame(time));
  }

  getBuildShareCode() {
    const weaponId = this.activeWeaponId ?? 'basic_knife';
    return encodeBuildShare({
      weaponId,
      weaponLevel: this.weaponLevels?.[weaponId] ?? 1,
      evolutionId: this.weaponEvolutions?.[weaponId]?.id ?? null,
      specializationId: this.weaponMasteries?.[weaponId]?.id ?? null,
      secondaryWeaponId: this.secondaryWeaponId ?? null,
      ...(this.secondaryWeaponId ? { secondaryWeaponLevel: this.weaponLevels?.[this.secondaryWeaponId] ?? 1 } : {}),
      upgrades: Object.fromEntries(REGULAR_UPGRADE_IDS.map((id) => [
        id,
        this.progression?.[UPGRADE_DEFINITIONS[id].levelKey] ?? 0
      ])),
      timeRelics: [...(this.timeRelicIds ?? [])]
    });
  }

  previewBuildShare(code) {
    try {
      const build = validateSharedBuildForGame(decodeBuildShare(code));
      const weapon = WEAPONS[build.weaponId];
      const evolution = weapon.evolutions.find((route) => route.id === build.evolutionId);
      return {
        ok: true,
        build,
        label: `${evolution?.name ?? weapon.name} Lv.${build.weaponLevel} · ${build.timeRelics.length} 枚时间遗物 · 非排名试玩`
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '构筑码无效' };
    }
  }

  startImportedBuild(code, playerName = this.currentPlayerName) {
    const preview = this.previewBuildShare(code);
    if (!preview.ok) return false;
    this.start('normal', playerName, { testOrigin: true, importedBuild: preview.build });
    return this.state === 'playing' && this.importedBuildActive;
  }

  applyImportedBuild(build) {
    this.importedBuildActive = true;
    this.unlockedWeapons = [...new Set(['basic_knife', build.weaponId, build.secondaryWeaponId].filter(Boolean))];
    this.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1]));
    this.weaponLevels[build.weaponId] = build.weaponLevel;
    if (build.secondaryWeaponId) this.weaponLevels[build.secondaryWeaponId] = build.secondaryWeaponLevel ?? build.weaponLevel;
    this.activeWeaponId = build.weaponId;
    this.secondaryWeaponId = build.secondaryWeaponId;
    this.player.weaponId = build.weaponId;
    this.weaponEvolutions = build.evolutionId ? {
      [build.weaponId]: { ...WEAPONS[build.weaponId].evolutions.find((route) => route.id === build.evolutionId) }
    } : {};
    this.weaponMasteries = build.specializationId ? {
      [build.weaponId]: {
        ...WEAPON_MASTERIES.find((mastery) => mastery.id === build.specializationId),
        evolutionRouteId: build.evolutionId
      }
    } : {};
    const materials = { normal: 1e9, ultimate: 1e9, advanced: 1e9, shield: 1e9, relic: 1e9 };
    for (const id of REGULAR_UPGRADE_IDS) {
      const targetLevel = build.upgrades[id] ?? 1;
      for (let level = 1; level < targetLevel; level += 1) applyUpgrade(this.progression, materials, id);
    }
    this.progression.weaponLevel = build.weaponLevel;
    this.player.maxHealth = this.progression.maxHealth;
    this.player.health = this.progression.maxHealth;
    this.progression.health = this.player.health;
    this.timeRelicIds = [...build.timeRelics];
    this.afterglowCapacityMs = AFTERGLOW_BASE_MS + (this.timeRelicIds.includes('afterglow_cell') ? 240 : 0);
    this.afterglow.remainingMs = this.afterglowCapacityMs;
  }

  start(mode = 'normal', playerName = this.currentPlayerName, options = {}) {
    this.testModes ??= new TestModes();
    const challenge = options.dailyChallenge ? normalizeDailyChallenge(options.dailyChallenge) : null;
    if (options.dailyChallenge && (!challenge || mode !== 'quick')) return false;
    const checkpoint = options.checkpoint ? normalizeCampaignCheckpoint(options.checkpoint) : null;
    if (options.checkpoint && (!checkpoint || mode !== 'normal')) return false;
    this.closeTestConsole();
    if (this.testModes.tainted) this.reloadNormalProgress();
    this.testModes.beginRun(checkpoint?.testOnly === true || options.testOrigin === true);
    this.mobileControls?.releaseAll();
    this.currentPlayerName = sanitizePlayerName(playerName);
    this.resetRun(mode, { ...options, dailyChallenge: challenge });
    if (mode !== 'quick') loadFieldGuide();
    if (checkpoint) restoreCampaignCheckpoint(this, checkpoint);
    if (options.importedBuild) this.applyImportedBuild(options.importedBuild);
    this.syncTestModes();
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
    this.ui.showQuickChoice?.(false);
    this.ui.showTimeRelicChoice?.(false);
    this.ui.updateLootReveal?.(null);
    this.input?.releaseAll?.();
    if (!tutorialBlocksCombat(this.tutorial)) this.spawnLevel();
    if (!this.testModes.tainted) this.experience?.startRun(checkpoint ? 'resumed' : challenge ? 'daily' : mode, this.nowMonotonic());
    this.beginLeaderboardRun(mode);
    this.ui.updateCampaignSave?.(this.getCampaignSaveView());
    this.ui.focusGameplay?.();
    this.syncQuickPlayTime();
  }

  startCampaign(playerName = this.currentPlayerName, options = {}) {
    this.refreshCampaignSave();
    const saved = this.savedCampaign;
    if (['ready', 'invalid'].includes(saved.status) && options.replaceCheckpoint !== saved.raw) {
      return { started: false, confirmReplacement: true, expectedRaw: saved.raw };
    }
    this.start('normal', playerName, { campaignSave: { expectedRaw: saved.raw } });
    return { started: true };
  }

  refreshCampaignSave() {
    this.savedCampaign = readCampaignSave(this.storage);
    if (this.campaignSave && !this.savedCampaign.error && this.savedCampaign.raw !== this.campaignSave.expectedRaw) {
      this.campaignSave.error = 'conflict';
    }
    this.ui.updateCampaignSave?.(this.getCampaignSaveView());
  }

  getCampaignSaveView() {
    const saved = this.savedCampaign;
    const error = this.campaignSave?.error ?? saved.error;
    const testOnly = this.testModes?.tainted === true;
    return {
      status: saved.status, level: saved.checkpoint?.level, playerName: saved.checkpoint?.playerName,
      active: Boolean(this.campaignSave), completed: this.campaignSave?.completed === true,
      retryLevel: this.campaignSave && !this.campaignSave.completed ? this.campaignCheckpoint?.level : null,
      testOnly, error, canRetry: Boolean(!testOnly && this.campaignSave && error && error !== 'conflict' && error !== 'invalid-checkpoint')
    };
  }

  resumeSavedCampaign() {
    this.refreshCampaignSave();
    if (!this.savedCampaign.checkpoint) return false;
    return this.resumeCampaignCheckpoint(this.savedCampaign.checkpoint, {
      campaignSave: { expectedRaw: this.savedCampaign.raw }
    });
  }

  retryCampaignSave() {
    if (this.testModes?.tainted) return false;
    if (!this.campaignSave) return false;
    const result = writeCampaignSave(this.storage,
      this.campaignSave.completed ? null : this.campaignCheckpoint, this.campaignSave.expectedRaw);
    this.savedCampaign = result;
    this.campaignSave.error = result.error;
    if (!result.error) this.campaignSave.expectedRaw = result.raw;
    this.ui.updateCampaignSave?.(this.getCampaignSaveView());
    return !result.error;
  }

  activateAudio() {
    const active = this.audio?.activate?.() ?? false;
    this.audio?.setMusicEnabled?.(this.musicEnabled);
    this.syncMusic({ fadeMs: 520 });
    return active;
  }

  restart() {
    if ((this.campaignSave || this.resumedCampaign) && this.campaignCheckpoint
      && this.mode === 'normal' && this.runStage === 'campaign') {
      const deathRetry = this.state === 'gameover' && this.player.health <= 0;
      const resumed = this.resumeCampaignCheckpoint(this.campaignCheckpoint, this.campaignSave
        ? { campaignSave: { expectedRaw: this.campaignSave.expectedRaw }, testOrigin: this.testModes.tainted }
        : { testOrigin: this.testModes.tainted });
      if (resumed && deathRetry) {
        // Apply only after the original entrance is restored/saved, so ordinary continuation stays exact.
        this.player.health = Math.max(this.player.health, this.player.maxHealth * 0.5);
        this.progression.health = this.player.health;
        this.setMessage('关口重试：至少恢复 50% 最大生命，不参与本机或公网排名。', 4000);
      }
      return resumed;
    }
    this.start(this.mode, this.currentPlayerName, { dailyChallenge: this.quickRun?.challenge });
  }

  resumeCampaignCheckpoint(input, options = {}) {
    const checkpoint = normalizeCampaignCheckpoint(input);
    if (!checkpoint) return false;
    this.start('normal', checkpoint.playerName, { ...options, checkpoint });
    this.setMessage('检查点续玩：从本关开头开始，不参与本机或公网排名。', 4000);
    return true;
  }

  saveQuickProgress() {
    if (this.testModes?.tainted) return;
    this.quickSaveFailed = !saveQuickProgress(this.storage, this.quickProgress);
    this.ui.updateQuickBest?.(this.quickProgress, this.quickSaveFailed);
  }

  getDailyBest(challenge) {
    return { record: getDailyRecord(this.dailyRecords, challenge), available: !this.dailySaveFailed };
  }

  updateTutorial(deltaMs, movementDistance) {
    if (!this.quickRun || !this.tutorial.active) return;
    const wasBlocked = tutorialBlocksCombat(this.tutorial);
    advanceTutorial(this.tutorial, {
      deltaMs, movementDistance, worldDeltaMs: this.timeState.worldDeltaMs,
      attackOrdinal: this.attackOrdinal, player: this.player,
      actionsReleased: !this.input.isMoving() && !this.input.wantsShoot()
    });
    if (wasBlocked && !tutorialBlocksCombat(this.tutorial)) {
      this.cancelAttack();
      this.input.releaseAll?.();
      this.player.x = 96;
      this.player.y = 290;
      this.player.invulnerableMs = 650;
      this.spawnLevel();
      this.setMessage('躲开了！练习完成，第一波开始。你行动，世界才行动。', 2600);
    }
    if (!this.tutorial.active) {
      this.quickProgress.tutorialComplete = true;
      this.saveQuickProgress();
    }
  }

  skipTutorial() {
    if (this.mode !== 'quick' || this.state !== 'playing' || !this.tutorial.active) return;
    const wasBlocked = tutorialBlocksCombat(this.tutorial);
    skipTutorial(this.tutorial);
    this.quickProgress.tutorialComplete = true;
    this.saveQuickProgress();
    if (wasBlocked) this.spawnLevel();
    this.ui.focusGameplay?.();
  }

  chooseQuickUpgrade(id) {
    if (this.state !== 'playing' || this.paused || !this.quickRun?.awaitingChoice) return false;
    if (!applyQuickUpgrade(id, this.progression, this.player)) return false;
    const meter = this.quickRun.breaker;
    if (meter) {
      const relic = this.quickRun.bonuses?.[QUICK_UPGRADES.findIndex(option => option.id === id)];
      if (relic) this.equipTimeRelic(relic.id);
      this.quickRun.bonuses = null;
      meter[id]++;
      meter.loadout = Object.keys(PATH_NAMES).filter(key => meter[key])
        .map(key => PATH_NAMES[key] + 'ⅠⅡⅢ'[meter[key] - 1]).join(' · ');
      if (id === 'power') meter.shots = 0;
      if (id === 'vitality') this.progression.shieldCharges = this.player.shieldCharges =
        (this.player.shieldCharges ?? 0) + meter.vitality;
    }
    this.quickRun.choices.push(id);
    this.quickRun.awaitingChoice = false;
    this.quickRun.stage += 1;
    this.quickRun.pack = 0;
    this.level = QUICK_STAGE_LEVELS[this.quickRun.stage - 1];
    this.ui.showQuickChoice?.(false);
    this.input.releaseAll?.();
    // Start each stage with room to read the next threat, never on an enemy spawn.
    this.player.x = 96;
    this.player.y = 290;
    this.player.invulnerableMs = 650;
    if (meter) {
      meter.echo = null;
      this.deathVisuals.length = 0;
      this.particles.clear();
    }
    this.spawnLevel();
    this.audio?.playUpgrade?.();
    this.ui.focusGameplay?.();
    this.syncQuickPlayTime();
    return true;
  }

  finishQuickRun(victory) {
    this.cancelAttack();
    this.clearCrownScene();
    this.runStage = victory ? 'quick_victory' : 'quick_failed';
    const meter = this.quickRun.breaker;
    if (meter) {
      meter.finishMs = 1100;
      meter.record = this.quickProgress.runs > 0 && this.score > this.quickProgress.bestScore;
    }
    this.state = 'gameover';
    this.quickRun.awaitingChoice = false;
    this.syncQuickPlayTime();
    this.ui.showQuickChoice?.(false);
    this.ui.updateTutorial?.(null);
    this.recordRunResult();
    this.syncMusic({ fadeMs: 520 });
    const feedback = this.getResultFeedback(victory);
    const seconds = feedback.arcade?.seconds ?? Math.floor(this.quickRun.activeMs / 1000);
    const duration = meter?.rush ? seconds + ' 秒' : `${Math.floor(seconds / 60)}分${seconds % 60}秒`;
    const challenge = this.quickRun.challenge;
    const dailyBest = this.dailyResult?.best;
    const storageNote = this.testModes?.tainted ? '测试局 · 本局成绩与成长不保存' : challenge ? this.dailyResult?.saved
      ? `本机最佳 ${dailyBest.bestScore} · 已保存${this.dailyResult.newBest ? ' · 刷新纪录' : ''} · ${dailyBest.completed ? '本挑战曾通关' : '尚未通关'}`
      : `本机保存失败${dailyBest ? ` · 本页最佳 ${dailyBest.bestScore}` : ''}，本次结果未确认保存`
      : this.quickSaveFailed ? '本机保存失败，本次成绩仅在当前页面保留' : `本机最佳 ${this.quickProgress.bestScore}`;
    const result = victory ? '短局通关' : `短局止步 ${this.quickRun.stage}/4`;
    const label = challenge ? `每日挑战 ${challenge.day} · ${challenge.ruleVersion} · ${result}` : result;
    const score = feedback.arcade ? '' : ` · 分数 ${this.score}`;
    this.ui.showGameOver(true, `${label}${score} · 游玩 ${duration} · 最大连击 ${this.combo.maxCombo} · ${storageNote}。短局不上公网榜。`,
      victory ? '漂亮！时间掌握在你手里' : '歇一口气，再来一局', feedback);
  }

  getResultFeedback(victory = false) {
    const meter = this.quickRun?.breaker;
    const choices = (this.quickRun?.choices ?? []).map((id) => meter?.[id]
      ? PATH_NAMES[id] : QUICK_UPGRADES.find((choice) => choice.id === id)?.title).filter(Boolean);
    const weapon = this.getWeaponDisplay();
    const growth = this.quickRun
      ? choices.length ? `本局成长：${choices.join(' → ')}` : '本局尚未选择强化'
      : `本局构筑：${weapon.name} Lv.${weapon.level} · ${this.resumedCampaign ? '检查点续玩，不参与排名' : `同规则本机最佳 ${this.getRunPersonalBest()}`}`;
    const keepsakes = this.getKeepsakesView();
    const rewards = keepsakes.items.filter(item => this.resultKeepsakeIds.includes(item.id)).map(item => item.title);
    const checkpointLevel = (this.campaignSave || this.resumedCampaign) && this.mode === 'normal'
      && this.runStage === 'campaign' ? this.campaignCheckpoint?.level : null;
    const retryHint = !victory && checkpointLevel && this.state === 'gameover' && this.player.health <= 0
      ? '关口重试至少恢复 50% 最大生命；普通续玩和主动重试仍按关口原血量。' : '';
    return { mode: this.mode, cause: '', ...(!victory && this.deathFeedback), growth: this.testModes?.tainted
      ? `${this.testModes.getView().label} · 本局成绩与成长不保存` : `${growth} · 完美闪避 ${this.perfectDodges} 次`,
      hint: [!victory && this.deathFeedback?.hint, retryHint].filter(Boolean).join(' '),
      keepsake: keepsakes.selected,
      rewardNotice: rewards.length ? `新纪念：${rewards.join('、')} · 仅外观，无属性加成。${keepsakes.saved ? '已存本机，可在菜单佩戴。' : '尚未保存，仅本页有效；可在菜单重试。'}` : '',
      checkpointLevel,
      arcade: meter && !this.testModes?.tainted ? { casts: meter.casts, hits: meter.hits, victory,
        rush: reportRush(this.quickRun, victory),
        build: fusionOf(meter)?.name ?? meter.loadout ?? '回旋双刃', path: choices.join(' → '),
        guardian: meter.finale?.name ?? this.boss?.name, stage: this.quickRun.stage,
        seals: [...this.quickProgress.seals], newSeal: meter.newSeal,
        combo: this.combo.maxCombo, seconds: (meter.rush ? Math.ceil : Math.floor)(this.quickRun.activeMs / 1000),
        score: this.score, record: meter.record && !this.quickSaveFailed, next: this.quickProgress.runs } : null,
      challenge: this.quickRun?.challenge ? { ...this.quickRun.challenge } : null };
  }

  getKeepsakesView() {
    return getKeepsakesView(this.keepsakes);
  }

  refreshKeepsakes(selection, announce = false) {
    if (this.testModes?.tainted) return;
    this.keepsakes = updateKeepsakes(this.storage, this.keepsakes, { quick: this.quickProgress, daily: this.dailyRecords }, selection);
    if (announce) this.resultKeepsakeIds = [...this.keepsakes.newlyUnlocked];
    this.ui.updateKeepsakes?.(this.getKeepsakesView());
  }

  selectKeepsake(id) {
    if (this.state !== 'menu' || (id !== '' && !this.keepsakes.unlocked.includes(id))) return false;
    this.refreshKeepsakes(id);
    return true;
  }

  setPaused(paused) {
    if (this.testConsoleOpen && !paused) return;
    this.paused = Boolean(paused);
    if (this.paused) this.crownAssets?.stop?.(this.audio);
    if (this.paused) this.hostileAttackDirector.observePlayerStop({ active: false });
    this.syncQuickPlayTime();
    if (this.paused) {
      this.mobileControls?.releaseAll();
      this.cancelAttack();
    }
    this.audio?.setMusicPaused?.(this.paused);
    this.ui.showPause(this.paused);
    if (!this.paused) this.ui.focusGameplay?.();
  }

  resume() {
    this.setPaused(false);
  }

  quit() {
    this.closeTestConsole();
    if (this.testModes.tainted) this.reloadNormalProgress();
    this.testModes.reset();
    this.syncTestModes();
    this.syncQuickPlayTime();
    this.experience?.endRun('quit', tutorialBlocksCombat(this.tutorial) ? 0 : this.quickRun?.stage ?? this.level, this.nowMonotonic());
    this.mobileControls?.releaseAll();
    this.cancelAttack();
    this.hostileAttackDirector?.clear?.({
      sources: this.boss ? [...this.enemies, this.boss] : this.enemies,
      projectiles: this.enemyProjectiles,
      reason: 'quit'
    });
    this.enemyProjectiles = [];
    this.playerProjectiles = [];
    this.weaponEffects.clear();
    this.weaponTriggers.clear();
    this.state = 'menu';
    this.syncQuickPlayTime();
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
    this.ui.showQuickChoice?.(false);
    this.ui.updateTutorial?.(null);
    this.ui.updateQuickBest?.(this.quickProgress, this.quickSaveFailed);
    this.refreshCampaignSave();
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    const profile = this.getPersistentProfile();
    profile.settings ??= {};
    profile.settings.musicEnabled = this.musicEnabled;
    this.saveProfilePreference('musicEnabled', this.musicEnabled);
    this.audio?.setMusicEnabled?.(this.musicEnabled);
    this.ui.updateMusicEnabled?.(this.musicEnabled);
    if (this.musicEnabled) this.syncMusic({ fadeMs: 260 });
    return this.musicEnabled;
  }

  setVisualSetting(key, enabled) {
    if (!VISUAL_SETTING_KEYS.includes(key) || typeof enabled !== 'boolean') return false;
    this.visualSettings = { ...this.visualSettings, [key]: enabled };
    if (key === 'reduceBackgroundMotion') this.particles.reducedMotion = enabled;
    const profile = this.getPersistentProfile();
    profile.settings = { ...profile.settings, ...this.visualSettings };
    this.visualSettingsSaveFailed = !this.saveProfilePreference(key, enabled);
    this.ui.updateVisualSettings?.({ ...this.visualSettings, settingsSaved: !this.visualSettingsSaveFailed });
    return true;
  }

  setOneHandEnabled(enabled) {
    if (typeof enabled !== 'boolean') return false;
    this.oneHandEnabled = enabled;
    this.mobileControls?.releaseAll();
    const profile = this.getPersistentProfile();
    profile.settings.oneHandEnabled = enabled;
    this.controlSettingsSaveFailed = !this.saveProfilePreference('oneHandEnabled', enabled);
    this.mobileControls?.updateState(this.getMobileControlState());
    this.ui.updateControlSettings?.(this.getMobileControlState());
    return true;
  }

  syncMusic(options = {}) {
    const key = getMusicKeyForScene({
      state: this.state,
      runStage: this.runStage,
      level: this.level,
      boss: this.boss
    });
    this.audio?.setMusic?.(key, options);
    return key;
  }

  closeUpgrade() {
    this.upgradeOpen = false;
    this.ui.showUpgrade(false);
    if (this.firstUpgradeGuideOpen) {
      this.firstUpgradeGuideOpen = false;
      if (this.state !== 'playing') return;
      this.input.releaseAll?.();
      this.level += 1;
      this.upgradeDraft = createUpgradeDraft(this.level, this.progression);
      this.spawnLevel();
      this.setMessage('之后可随时按 U 强化；清关获得新的选择机会。', 3000);
      this.ui.focusGameplay?.();
    }
  }

  openTimeRelicDraft() {
    const challenge = this.quickRun?.challenge;
    const random = challenge ? createChallengeRandom(challenge, this.quickRun.stage, 'time-relic') : this.random;
    const draft = createTimeRelicDraft(this.timeRelicIds, random);
    if (draft.length === 0 || this.timeRelicIds.length >= TIME_RELIC_LIMIT) return false;
    this.cancelAttack();
    this.input.releaseAll?.();
    this.timeRelicDraft = draft;
    this.timeRelicChoiceOpen = true;
    this.ui.showTimeRelicChoice?.(true,
      draft.map((id) => TIME_RELICS.find((relic) => relic.id === id)),
      this.timeRelicIds.length);
    return true;
  }

  equipTimeRelic(relicId) {
    this.timeRelicIds.push(relicId);
    if (relicId === 'afterglow_cell') {
      this.afterglow.remainingMs = Math.min(AFTERGLOW_BASE_MS + 240, this.afterglow.remainingMs + 240);
    }
  }

  chooseTimeRelic(relicId) {
    if (!this.timeRelicChoiceOpen || !this.timeRelicDraft.includes(relicId)
      || this.timeRelicIds.includes(relicId) || this.timeRelicIds.length >= TIME_RELIC_LIMIT) return false;
    this.equipTimeRelic(relicId);
    this.timeRelicDraft = [];
    this.timeRelicChoiceOpen = false;
    this.ui.showTimeRelicChoice?.(false);
    this.setMessage(`时间遗物已接入：${TIME_RELICS.find((relic) => relic.id === relicId).name}`, 1800);
    if (this.quickRun?.awaitingChoice) {
      this.showQuickUpgrades();
    } else {
      this.input.releaseAll?.();
      this.ui.focusGameplay?.();
    }
    return true;
  }

  openUpgrade(fromPause = false) {
    if (this.mode === 'quick' || this.state !== 'playing' || (this.paused && !fromPause) || this.armoryOpen) {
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

  openArmory(fromPause = false) {
    if (this.mode === 'quick' || this.state !== 'playing' || (this.paused && !fromPause) || this.upgradeOpen) {
      return;
    }

    this.cancelAttack();
    loadFieldGuide();
    this.armoryOpen = true;
    this.ui.updateArmory?.(this.getArmoryState());
    this.ui.showArmory?.(true);
  }

  resetRun(mode, options = {}) {
    this.testModes ??= new TestModes();
    this.crownAssets?.stop?.(this.audio);
    this.crownSystem = new FinalCrownSystem();
    this.hostileAttackDirector?.clear?.({
      sources: this.boss ? [...(this.enemies ?? []), this.boss] : (this.enemies ?? []),
      projectiles: this.enemyProjectiles ?? [],
      reason: 'run-reset'
    });
    this.mode = mode;
    this.resumedCampaign = false;
    this.importedBuildActive = false;
    this.campaignCheckpoint = null;
    this.campaignSave = mode === 'normal' && options.campaignSave
      ? { expectedRaw: options.campaignSave.expectedRaw, completed: false, error: null } : null;
    const roll = mode === 'quick' && !options.dailyChallenge && !options.tutorial && parseRoll(options.roll);
    this.quickRun = mode === 'quick' ? createQuickRun(options.dailyChallenge, {
      formation: roll?.formation ?? this.quickProgress?.runs ?? 0,
      combatPacing: Boolean(roll) || this.quickProgress?.tutorialComplete === true && !options.tutorial
    }) : null;
    if (this.quickRun?.combatPacing && !this.testModes.tainted) {
      this.quickRun.breaker.rush = createRush(roll?.seed ?? Math.floor(this.random() * 1e9));
    }
    this.playClock?.reset();
    this.dailyResult = null;
    this.resultKeepsakeIds = [];
    this.tutorial = createTutorial(mode === 'quick' && !roll && !this.quickRun.challenge && (options.tutorial || !this.quickProgress?.tutorialComplete));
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
    this.time = new TimeController(mode === 'quick' ? { maxPressure: 0 } : {});
    this.afterglow = createAfterglowState();
    this.afterglowCapacityMs = AFTERGLOW_BASE_MS;
    this.supplyAfterglowBonusMs = 0;
    this.afterglowActive = false;
    this.timeRelicIds = [];
    this.timeRelicState = createTimeRelicState();
    this.timeRelicDraft = [];
    this.timeRelicChoiceOpen = false;
    this.pendingTimeRelicReward = false;
    this.combo = new ComboTracker();
    this.progression = createPlayerProgression();
    this.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0, relic: 0 };
    this.upgradeDraft = [];
    this.upgradeDraftCharges = 0;
    this.upgradeDraftLevel = 1;
    this.firstUpgradeGuideOpen = false;
    this.firstUpgradeGuideShown = false;
    this.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1]));
    this.weaponEvolutions = {};
    this.weaponMasteries = {};
    this.profile ??= readPersistentProfile(this.storage);
    this.unlockedWeapons = mode === 'quick' ? ['basic_knife'] : [...this.profile.unlockedWeapons];
    this.hiddenRift = { ...this.profile.hiddenRift };
    this.hiddenDiscoveries = this.profile.discoveries.map((entry) => ({ ...entry }));
    this.buildHighlights = [];
    this.buildHeat = 0;
    this.lootReveals = [];
    this.lootRevealOpen = false;
    this.perfectDodges = 0;
    this.lastRelicPerfectDodges = 0;
    this.runRecorded = false;
    this.deathFeedback = null;
    this.leaderboardRunStatus = 'local';
    this.leaderboardRun = null;
    this.pendingLeaderboardRun = null;
    this.pendingLeaderboardSubmission = null;
    this.runStage = mode === 'quick' ? 'quick_play' : 'campaign';
    this.leaderboardResult = null;
    this.hiddenTrialRun = null;
    this.finalResult = null;
    this.lastMovementDistance = 0;
    this.dodgeMovementWindow = new DodgeMovementWindow();
    this.dodgeMovementDistance = 0;
    this.activeWeaponId = 'basic_knife';
    this.catalysts = ['attack_core'];
    this.playerProjectiles = [];
    this.weaponEffects = new WeaponEffectSystem();
    this.combatFeedback = new CombatFeedback();
    this.weaponTriggers = new WeaponTriggerSystem();
    this.enemyProjectiles = [];
    this.enemies = [];
    this.deathVisuals = [];
    this.gemsOnMap = [];
    this.boss = null;
    this.sceneAnchor = null;
    this.supplyAltars = [];
    this.pendingSupplyEncounter = null;
    this.pendingEnemyWaves = [];
    this.roomTransitionMs = 0;
    this.roomWave = 1;
    this.spearTracks = [];
    this.screenImpact = createScreenImpactState();
    this.lastScreenImpactAt = -Infinity;
    this.memoryFragments = this.profile.memoryFragments.map((entry) => ({ ...entry }));
    this.seenChapterIds = new Set();
    this.player = this.createPlayer();
    this.threat = calculateThreat({ level: 1, enemies: [], projectiles: [], boss: null, timePressure: 0 });
    this.timeState = this.time.getState();
    this.setMessage(mode === 'survival' ? '生存模式：波次会持续增强。' : '普通模式：每 5 关出现 Boss。');
    if (mode === 'quick') this.setMessage('轻松短局：三波敌人，一个 Boss。停下来思考没有额外压力。');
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
    if (this.testConsoleOpen) return;
    if (this.state !== 'playing') {
      return;
    }

    if (this.input.consume('Escape') && !this.quickRun?.awaitingChoice && !this.timeRelicChoiceOpen) {
      if (this.upgradeOpen) {
        this.closeUpgrade();
      } else if (this.armoryOpen) {
        this.closeArmory();
      } else {
        this.setPaused(!this.paused);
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

    if (this.paused || this.upgradeOpen || this.armoryOpen || this.timeRelicChoiceOpen) {
      return;
    }

    if (this.mode === 'quick') return;

    if (this.testModes?.crown && ['KeyQ', 'KeyE', 'KeyR'].some(code => this.input.consume(code))) {
      this.setMessage('星冕接管攻击中；关闭 IDKFA 后恢复切换、双持和武器技能。', 2000);
      return;
    }

    if (this.input.consume('KeyQ')) {
      this.switchWeapon();
    }

    if (this.input.consume('KeyE')) {
      const secondary = this.secondaryWeaponId && this.secondaryWeaponId !== this.activeWeaponId
        ? this.secondaryWeaponId
        : this.unlockedWeapons.find(id => id !== this.activeWeaponId);
      if (secondary) {
        this.secondaryWeaponId = secondary;
        this.player.dualWield = true;
        this.player.dualWieldMs = 3600;
        this.setMessage(`双持启动：${this.getWeaponDisplay().name} + ${WEAPONS[secondary].name}（副武器 65% 伤害）。`, 1500);
      } else {
        this.setMessage('需要先拾取第二把武器，才能启动双持。', 1400);
      }
    }

    if (this.input.consume('KeyR')) {
      if (this.input.isAnyDown(['ShiftLeft', 'ShiftRight'])) {
        this.restart();
      } else {
        this.useWeaponSkill();
      }
    }

    if (this.input.consume('Backquote')) {
      this.diagnosticsVisible = !this.diagnosticsVisible;
      this.ui.showDiagnostics(this.diagnosticsVisible);
    }

    if (this.input.consume('KeyL')) {
      this.exportDiagnostics(this.input.isAnyDown(['ShiftLeft', 'ShiftRight']));
    }
  }

  update(deltaMs) {
    const attackOrdinal = this.attackOrdinal;
    this.fireClockMs += deltaMs;
    this.updateScreenImpact(deltaMs);
    this.particles.update(deltaMs);
    advanceDeathVisuals(this.deathVisuals, deltaMs);
    advanceHitReactions(this.boss ? [...this.enemies, this.boss] : this.enemies, deltaMs);
    const movementDistance = this.movePlayer(deltaMs);
    this.lastMovementDistance = movementDistance;
    this.hostileAttackDirector.observePlayerStop({
      player: this.player,
      movementDistance,
      active: this.areGameplayControlsEnabled()
        && this.pageVisible
        && globalThis.document?.visibilityState !== 'hidden'
    });
    this.messagePriorityMs = Math.max(0, this.messagePriorityMs - deltaMs);

    this.attackTimeActive = false;
    this.processAttackInput();
    const acted = movementDistance > 0 || this.attackOrdinal > attackOrdinal;
    if (this.experience?.enabled && acted) this.experience.recordGameplayAction();

    this.updatePlayerPose(deltaMs, movementDistance);

    const previousTimeTone = this.timeState?.tone;
    const rush = this.quickRun?.breaker?.rush;
    this.timeState = this.time.update(deltaMs, {
      pace: rush?.slow > 0 ? 0.32 : 1,
      movementDistance,
      sprinting: this.input.isAnyDown(['ShiftLeft', 'ShiftRight']),
      actionActive: this.attackTimeActive
    });
    if (this.state === 'playing' && !this.paused
      && ['frozen', 'flowing'].includes(previousTimeTone)
      && ['frozen', 'flowing'].includes(this.timeState.tone)
      && previousTimeTone !== this.timeState.tone) {
      this.audio?.playTimeTransition?.(this.timeState.tone);
    }

    this.worldTimeMs = this.time.worldTimeMs;
    this.updateTutorial(deltaMs, movementDistance);
    this.recalculateThreat();

    const worldDeltaMs = this.timeState.worldDeltaMs;
    const meter = this.quickRun?.breaker;
    if (meter && !this.tutorial?.active && !this.testModes?.crown) {
      const stopped = worldDeltaMs === 0 && !this.input.wantsShoot() && !this.input.isMoving();
      const cuts = advanceTimebreak(meter, deltaMs, stopped, acted, this.player, this.enemies, this.boss);
      if (cuts) {
        this.pushPlayerProjectiles(cuts);
        if (rush) castRush(this, rush, cuts);
        if (meter.vitality > 1) this.player.invulnerableMs = Math.max(this.player.invulnerableMs, meter.vitality * 400);
        fireSparks(this, 'mirror');
        this.triggerScreenImpact(5, 135, '#67ecfa');
        this.audio?.playTimebreak?.();
      }
      if (worldDeltaMs > 0 && meter.vitality && meter.power) fireSparks(this, 'sun');
    }
    const perfectDodgeCount = this.perfectDodges - this.lastRelicPerfectDodges;
    this.lastRelicPerfectDodges = this.perfectDodges;
    const relicEvents = advanceTimeRelics(this.timeRelicState, {
      relicIds: this.timeRelicIds,
      realDeltaMs: deltaMs,
      worldDeltaMs,
      movementDistance,
      attacking: this.attackTimeActive,
      hasEnemies: this.enemies.length > 0 || Boolean(this.boss),
      perfectDodgeCount,
      player: this.player,
      worldTimeMs: this.worldTimeMs
    });
    this.weaponEffects.update({ realDeltaMs: deltaMs, worldDeltaMs });
    const relicEffects = getTimeRelicEffects(this.timeRelicState, this.timeRelicIds);
    const afterglow = advanceAfterglow(this.afterglow, {
      worldDeltaMs,
      realDeltaMs: deltaMs,
      hasPlayerProjectiles: this.playerProjectiles.length > 0 || Boolean(rush?.queue.length || rush?.treasure),
      capacityBonusMs: relicEffects.afterglowCapacityBonusMs + this.supplyAfterglowBonusMs,
      rechargeMultiplier: relicEffects.afterglowRechargeMultiplier
    });
    this.afterglowCapacityMs = afterglow.capacityMs;
    this.afterglowActive = afterglow.afterglowActive;
    this.handleTimeRelicEvents(relicEvents);
    const playerProjectileDeltaMs = rush?.slow && worldDeltaMs > 0 ? deltaMs : afterglow.projectileDeltaMs;
    if (rush) tickRush(this, rush, deltaMs, worldDeltaMs, playerProjectileDeltaMs);
    if (this.testModes?.crown) this.crownSystem.update(playerProjectileDeltaMs, {
      player: this.player, targets: this.getCombatTargets(), projectiles: this.playerProjectiles,
      onCue: (kind, index) => this.crownAssets?.play?.(this.audio, kind, index)
    });
    guideRecalledBlades(this.playerProjectiles, this.player);
    updateProjectiles(this.playerProjectiles, playerProjectileDeltaMs, this.player, {
      shouldUpdate: projectile => !projectile.crown,
      targets: this.getCombatTargets(),
      onExpire: (projectile) => this.handlePlayerProjectileExpire(projectile)
    });
    if (worldDeltaMs <= 0) {
      this.handlePlayerProjectiles();
      this.advanceLevelIfClear(0);
      return acted;
    }

    advanceCharacterVisual(this.player, worldDeltaMs);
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
      hasHostileAttackProfile: (source) => Boolean(this.hostileAttackDirector.profileLookup(source)),
      onHealText: (enemy) => this.particles.text(enemy.x, enemy.y, '+12', '#7dff9b'),
      onStatusTick: (enemy, kind) => this.handleStatusTick(enemy, kind),
      onCurseExpire: (enemy) => this.handleCurseExpire(enemy)
    });
    this.cleanupDefeatedByStatus();
    const oldPhase = this.boss?.phase;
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
      hasHostileAttackProfile: (source) => Boolean(this.hostileAttackDirector.profileLookup(source)),
      onStatusTick: (boss, kind) => this.handleStatusTick(boss, kind),
      onCurseExpire: (boss) => this.handleCurseExpire(boss)
    });
    if (this.boss?.trial != null && oldPhase === 1 && this.boss.phase === 2 && this.boss.health > 0) {
      this.audio?.playAccent?.('awaken', 800, [185, 330, 247][this.boss.trial], 0.48, 0.08);
      this.particles.shatter(this.boss.x + 36, this.boss.y + 36, this.boss.color, 20);
    }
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
    this.combo.update(this.worldTimeMs);
    this.handleCollisions();
    this.advanceLevelIfClear(worldDeltaMs);
    return acted;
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
    this.dodgeMovementWindow ??= new DodgeMovementWindow();
    this.dodgeMovementDistance = this.dodgeMovementWindow.record(this.player.x - previous.x, this.player.y - previous.y, deltaMs);
    return distance(previous, this.player);
  }

  handleTimeRelicEvents(events) {
    for (const event of events) {
      if (event.skillCooldownReductionMs) {
        this.skillReadyAt = Math.max(this.worldTimeMs, this.skillReadyAt - event.skillCooldownReductionMs);
      }
      if (event.afterglowRestoreMs) {
        this.afterglow.remainingMs = Math.min(
          this.afterglowCapacityMs,
          this.afterglow.remainingMs + event.afterglowRestoreMs
        );
      }
      if (event.damage > 0) this.applyTimeRelicBlast(event);
    }
  }

  applyTimeRelicBlast(event) {
    this.particles.shockwave?.(event.x, event.y, '#72f1d0', {
      radius: event.radius,
      lifeMs: 360,
      width: 4
    });
    const targets = this.boss ? [...this.enemies, this.boss] : [...this.enemies];
    for (const target of targets) {
      if (target.health <= 0 || distance(
        { x: event.x, y: event.y },
        { x: target.x + target.width / 2, y: target.y + target.height / 2 }
      ) > event.radius + Math.max(target.width, target.height) / 2) continue;
      target.health -= event.damage;
      setHostileVisualState(target, 'hurt');
      this.particles.text(target.x, target.y, `-${Math.round(event.damage)}`, '#72f1d0');
      if (target.health > 0) continue;
      if (target === this.boss) this.defeatBoss();
      else {
        this.enemies.splice(this.enemies.indexOf(target), 1);
        this.defeatEnemy(target);
      }
    }
  }

  updateTimers(deltaMs) {
    this.player.godFeedbackMs = Math.max(0, (this.player.godFeedbackMs ?? 0) - deltaMs);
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
      && !this.testConsoleOpen
      && !this.paused
      && !this.upgradeOpen
      && !this.armoryOpen
      && !this.lootRevealOpen
      && !this.quickRun?.awaitingChoice
      && !this.timeRelicChoiceOpen
      && this.renderer.isSceneReady?.(this) !== false;
  }

  getMobileControlState() {
    const availableCodes = ['Escape', 'Space'];
    if (this.mode !== 'quick') {
      availableCodes.push('KeyR', 'KeyI');
      if (this.unlockedWeapons.length > 1) availableCodes.push('KeyE', 'KeyQ');
      const readiness = this.getUpgradeReadiness();
      if (readiness.draftCharges > 0 || readiness.forgeReady) availableCodes.push('KeyU');
    }
    const skillCooldownMs = Math.max(0, this.skillReadyAt - this.worldTimeMs);
    const dualWieldMs = Math.max(0, this.player.dualWieldMs ?? 0);
    return {
      enabled: this.areGameplayControlsEnabled(), availableCodes: this.testModes?.crown
        ? availableCodes.filter(code => !['KeyQ', 'KeyE', 'KeyR'].includes(code)) : availableCodes,
      oneHandEnabled: this.oneHandEnabled,
      assistedFireEnabled: this.oneHandEnabled && !tutorialBlocksCombat(this.tutorial),
      skillCooldownMs,
      skillReady: skillCooldownMs === 0,
      dualWieldMs,
      dualWieldActive: this.player.dualWield === true && dualWieldMs > 0,
      settingsSaved: !this.controlSettingsSaveFailed
    };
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
    return getResonanceBonuses(this.mode === 'quick' || this.importedBuildActive ? 0 : this.profile?.resonance?.[weaponId] ?? 0).modifiers;
  }

  processAttackInput() {
    if (this.input.consumeAttackCancellation?.()) this.cancelAttack();
    if (this.testModes?.crown) {
      const shoot = this.input.getShootSignal();
      this.attackTimeActive = shoot.down || shoot.pressed;
      if (this.attackTimeActive) this.fireFinalCrown(shoot.pressed);
      return;
    }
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

  releaseAttack(command, stats) {
    if (this.testModes?.crown) return;
    const level = this.weaponLevels[this.activeWeaponId];

    const shotClockMs = this.fireClockMs ?? this.worldTimeMs;
    if (command.startsCycle) {
      this.lastShotAt = shotClockMs;
      this.attackOrdinal = (this.attackOrdinal ?? 0) + 1;
      this.time.queueActionTime(getActionTimeMs('shoot') * (stats.actionCostMultiplier ?? 1));
    }

    if (command.pressed && this.activeWeaponId === 'basic_knife' && requestBladeRecall(this.playerProjectiles) > 0) {
      this.audio?.playWeaponSpecial?.('basic_knife');
      bladeNotice(this, this.player.x, this.player.y - 24, '回旋召回 · 返程强化', '#9cf7ff');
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
    const attacks = [{ weaponId: this.activeWeaponId, origin, secondary: false }];
    const secondaryId = this.secondaryWeaponId;
    if (this.player.dualWield && secondaryId && secondaryId !== this.activeWeaponId && this.unlockedWeapons.includes(secondaryId)) {
      attacks.push({ weaponId: secondaryId, origin: { x: origin.x, y: origin.y + 12 }, secondary: true });
    }
    let spearVolley = null;
    if (this.activeWeaponId === 'prism_beam') {
      this.spearTracks = recordSpearTrack(this.spearTracks, {
        x1: origin.x, y1: origin.y,
        x2: origin.x + direction.x * stats.beamLength,
        y2: origin.y + direction.y * stats.beamLength,
        direction
      });
      if (this.spearTracks.length === 3) {
        spearVolley = this.spearTracks;
        this.spearTracks = [];
      }
    }
    const projectiles = attacks.flatMap(attack => {
      const tracks = attack.weaponId === 'prism_beam' && !attack.secondary ? spearVolley ?? [] : [null];
      return tracks.flatMap((track, trackIndex) => createProjectiles({
        weaponId: attack.weaponId,
        level: this.weaponLevels[attack.weaponId] ?? level,
        origin: track ? { x: track.x1, y: track.y1 } : attack.origin,
        direction: track?.direction ?? direction,
        targetPoint: track ? { x: track.x2, y: track.y2 } : targetPoint,
        owner: 'player',
        attackId: `${command.attackToken}${attack.secondary ? ':secondary' : ''}:${trackIndex}`,
        attackOrdinal: this.attackOrdinal,
        sequenceIndex: command.sequenceIndex,
        damageScale: command.damageScale,
        release: command.release,
        modifiers: {
          cooldownMultiplier: this.threat.modifiers.playerCooldownMultiplier,
          evolutionRouteId: this.weaponEvolutions[attack.weaponId]?.id,
          masteryId: this.weaponMasteries?.[attack.weaponId]?.id
        }
      }).map(projectile => {
        if (this.supplyAltars?.length) projectile.supplyChoice = command.pressed === true;
        if (attack.secondary) {
          projectile.secondaryWeapon = true;
          projectile.damage *= SECONDARY_DAMAGE_SCALE;
          projectile.baseAttackDamage *= SECONDARY_DAMAGE_SCALE;
        }
        return projectile;
      }));
    });

    for (const projectile of projectiles) {
      this.applyPlayerProjectileUpgrades(projectile);
      this.applyCounterWindow(projectile);
      if (this.quickRun && !this.quickRun.challenge && projectile.weaponId === 'basic_knife') {
        // The short-run hollow-shot lesson uses the starter blade. Its deflection
        // does not grant the combat knife's stacking damage bonus.
        projectile.parriesProjectiles = true;
        projectile.parryDamageCap = 0;
        if (this.quickRun.breaker) empowerBlade(this.quickRun.breaker, projectile);
        if (projectile.flare && projectile.chainJumps) fireSparks(this, 'twin');
      }
      this.pushPlayerProjectiles([projectile]);
    }

    const counterWeaponId = projectiles.find(projectile => projectile.countered)?.weaponId;
    for (const attack of attacks) {
      const shots = attacks.length === 1 ? projectiles : projectiles.filter(p => p.weaponId === attack.weaponId);
      if (shots.length) this.emitWeaponReleaseEffect(attack.weaponId, {
        origin: attack.origin, targetPoint, direction, projectiles: shots, command,
        countered: attack.weaponId === counterWeaponId
      });
    }

    if (this.activeWeaponId === 'prism_beam' && !spearVolley) {
      this.particles.text(origin.x, origin.y - 22, `时缝刻轨 ${this.spearTracks.length}/3`, '#9cf7ff');
      this.audio?.playWeaponSpecial?.('prism_beam');
      return;
    }

    if (this.activeWeaponId === 'pulse_rifle' && this.audio?.playBurstLayer) {
      this.audio.playBurstLayer(this.activeWeaponId, command.sequenceIndex ?? 0);
    } else {
      this.audio?.playShot?.(stats);
    }
  }

  emitWeaponReleaseEffect(weaponId, { origin, targetPoint, direction, projectiles, command,
    countered = projectiles.some(projectile => projectile.countered) }) {
    const profile = getWeaponEffectProfile(weaponId);
    const visibleProjectile = projectiles.find((projectile) => !projectile.hiddenProjectile) ?? projectiles[0];
    if (countered) {
      this.weaponEffects?.emit({ kind: 'counter_release', style: 'counter', x: origin.x, y: origin.y,
        direction, radius: 38, color: '#fff4ba', lifeMs: 220, timeDomain: 'real', layer: 'combat' });
      this.audio?.playCounterRelease?.();
    }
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
      effect = { kind: 'chrono_hitstop', x: origin.x, y: origin.y, radius: 34, lifeMs: 140, timeDomain: 'real', layer: 'combat' };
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
      }, summon.supplyChoice && this.supplyAltars?.length ? this.supplyAltars : undefined);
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
        supplyChoice: summon.supplyChoice,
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
        slowMs: summon.summonedBoltSlowMs ?? 0,
        slowMultiplier: summon.summonedBoltSlowMs ? 0.65 : 1,
        returns: summon.summonedBoltReturns === true,
        hitIntervalMs: Infinity,
        hitTimes: new Map(),
        visualType: 'spirit_bolt',
        trailType: 'spirit_tail',
        trailMaxSegments: 6,
        trail: [],
        impactVisual: 'spirit_spark',
        attackId: summon.attackId,
        evolutionId: summon.evolutionId,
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
      // Apply after absorption, so the flat bonus per captured shot scales too.
      if (projectile.secondaryWeapon) event.damage *= SECONDARY_DAMAGE_SCALE;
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
    if (this.testModes?.crown) return false;
    if (this.worldTimeMs < this.skillReadyAt) {
      return;
    }

    this.skillReadyAt = this.worldTimeMs + 6500 * this.getResonanceModifiers(this.activeWeaponId).cooldownMultiplier;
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
    if (this.testModes?.crown) return false;
    this.cancelAttack();
    let next = getNextWeaponId(this.activeWeaponId);
    while (!this.unlockedWeapons.includes(next)) {
      next = getNextWeaponId(next);
    }
    const previous = this.activeWeaponId;
    this.activeWeaponId = next;
    this.secondaryWeaponId = previous;
    this.progression.weaponLevel = this.weaponLevels[this.activeWeaponId];
    this.setMessage(`切换武器：${this.getWeaponDisplay().name}`, 1200);
    this.queueAction('switchWeapon');
  }

  queueAction(action) {
    this.time.queueActionTime(getActionTimeMs(action));
  }

  fireFinalCrown(pressed = true) {
    if (!this.crownSystem.fire({ player: this.player, targets: this.getCombatTargets(), projectiles: this.playerProjectiles,
      supplyChoice: pressed && this.supplyAltars?.length > 0 })) return false;
    this.attackOrdinal++;
    this.queueAction('shoot');
    this.player.pose = 'shoot';
    this.player.poseMs = 180;
    setCharacterVisualState(this.player, 'attack', 280, { restart: true });
    if (this.crownSystem.aim.x) this.player.facingX = this.player.visual.facingX = Math.sign(this.crownSystem.aim.x);
    if (this.crownSystem.charge) this.crownAssets?.play?.(this.audio, 'charge');
    return true;
  }

  clearCrownScene() {
    this.crownSystem?.clear(this.playerProjectiles, { preserveOrdinal: true });
    this.crownAssets?.stop?.(this.audio);
  }

  pushPlayerProjectiles(entries) {
    const cappedPersistentTypes = new Set(['void_rift', 'singularity', 'rune_zone', 'corrosive_pool']);
    for (const entry of entries.filter(Boolean)) {
      if (cappedPersistentTypes.has(entry.persistentType)) {
        while (this.playerProjectiles.filter((projectile) => projectile.persistentType === entry.persistentType).length >= 3) {
          const oldestIndex = this.playerProjectiles.findIndex((projectile) => projectile.persistentType === entry.persistentType);
          const [oldest] = this.playerProjectiles.splice(oldestIndex, 1);
          if (oldest.persistentType === 'singularity') this.handlePlayerProjectileExpire?.(oldest);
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
    const resonance = this.getResonanceModifiers(projectile.weaponId ?? this.activeWeaponId);
    const relicDamageMultiplier = getTimeRelicEffects(this.timeRelicState, this.timeRelicIds).attackDamageMultiplier ?? 1;
    if (sizeMultiplier <= 1 && damageMultiplier <= 1 && pierceBonus <= 0
      && resonance.damageMultiplier <= 1 && relicDamageMultiplier <= 1
      && resonance.projectileSpeedMultiplier <= 1) {
      return projectile;
    }

    projectile.width = Math.round(projectile.width * sizeMultiplier);
    projectile.height = Math.round(projectile.height * sizeMultiplier);
    if (Number.isFinite(projectile.radius)) {
      projectile.radius = Math.round(projectile.radius * sizeMultiplier);
    }
    if (damageMultiplier > 1) {
      projectile.damage = Math.max(1, Math.round(projectile.damage * damageMultiplier));
    }
    projectile.pierceLeft = Math.max(1, (projectile.pierceLeft ?? 1) + pierceBonus);
    projectile.damage = Math.max(1, projectile.damage * resonance.damageMultiplier * relicDamageMultiplier);
    projectile.vx *= resonance.projectileSpeedMultiplier;
    projectile.vy *= resonance.projectileSpeedMultiplier;
    if (Number.isFinite(projectile.summonedBoltSpeed)) {
      projectile.summonedBoltSpeed *= resonance.projectileSpeedMultiplier;
    }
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
    this.clearCrownScene();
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
    this.sceneAnchor = this.mode === 'normal' && this.runStage === 'campaign' && this.level % 5 === 4
      ? { id: `anchor-${this.level}`, x: 376, y: 86, width: 48, height: 48, active: true }
      : null;
    this.nextLevelDelayMs = 0;
    this.spearTracks = [];
    this.supplyAltars = this.mode === 'normal' && this.runStage === 'campaign' && isSupplyLevel(this.level)
      ? createSupplyAltars() : [];
    this.pendingSupplyEncounter = null;
    this.pendingEnemyWaves = [];
    this.roomTransitionMs = 0;
    this.roomWave = 1;

    const encounter = this.quickRun ? buildQuickEncounter(this.quickRun.stage, this.quickRun.pack, this.player, this.quickRun.challenge, this.quickRun) : buildEncounter({ level: this.level, mode: this.mode });
    const chapter = getChapterForLevel(this.level);
    let firstWave = encounter.enemies;
    if (this.mode === 'normal' && this.runStage === 'campaign' && this.level >= 6
      && !encounter.boss && encounter.enemies.length >= 4) {
      const split = Math.ceil(encounter.enemies.length / 2);
      firstWave = encounter.enemies.slice(0, split);
      this.pendingEnemyWaves = [encounter.enemies.slice(split)];
    }
    if (this.supplyAltars.length) {
      this.cancelAttack();
      this.pendingSupplyEncounter = { ...encounter, enemies: firstWave };
      this.enemies = [];
      this.boss = null;
      this.setMessage('时骸补给：射击一座祭坛，选择后继续战斗。', 3200);
    } else {
      this.enemies = firstWave;
      this.boss = encounter.boss;
      this.setMessage(this.getLevelMessage(encounter, chapter), 2200);
    }
    this.syncMusic({ fadeMs: this.boss ? 460 : 680 });
    if (this.boss) this.audio?.playBossEnter?.();
    if (this.quickRun) this.setMessage(this.quickRun.breaker
      ? '集满五格，松手停时，再行动释放裂时斩。'
      : getQuickStageProgress(this.quickRun).hint, 2600);
    if (this.quickRun?.breaker && this.quickRun.pack === 0) {
      const fusion = fusionOf(this.quickRun.breaker);
      if (fusion) this.setMessage(fusion.name + '　' + fusion.detail, 2600);
    }
    if (this.quickRun?.breaker?.rush) enterRushRoom(this, this.quickRun.breaker.rush);

    if (this.level === 1) {
      this.dropGem(210, this.player.y + 2, 'weapon', { weaponId: this.activeWeaponId });
    }
    this.campaignCheckpoint = captureCampaignCheckpoint(this);
    if (this.campaignSave && this.campaignCheckpoint) this.retryCampaignSave();
  }

  handleCollisions() {
    this.handlePlayerProjectiles();
    if (this.quickRun?.breaker?.finale) return;
    this.handleEnemyDamage();
    this.handleGemCollection();
  }

  handleSceneAnchor() {
    const anchor = this.sceneAnchor;
    if (!anchor?.active) return;
    const shot = this.playerProjectiles.find(projectile => projectile.collides !== false
      && projectileIntersectsTarget(projectile, anchor));
    if (!shot) return;
    anchor.active = false;
    if (!shot.zone) this.playerProjectiles.splice(this.playerProjectiles.indexOf(shot), 1);
    const x = anchor.x + anchor.width / 2;
    const y = anchor.y + anchor.height / 2;
    let erased = 0;
    for (let index = this.enemyProjectiles.length - 1; index >= 0; index -= 1) {
      const projectile = this.enemyProjectiles[index];
      if (Math.hypot((projectile.x ?? 0) + (projectile.width ?? 0) / 2 - x,
        (projectile.y ?? 0) + (projectile.height ?? 0) / 2 - y) > 170) continue;
      projectile.removed = true;
      this.hostileAttackDirector.onEntityRemoved(projectile, 'time-anchor');
      this.enemyProjectiles.splice(index, 1);
      erased += 1;
    }
    this.afterglow.remainingMs = Math.min(this.afterglowCapacityMs, this.afterglow.remainingMs + 180);
    this.particles.shockwave?.(x, y, '#5ee7ff', { radius: 170, lifeMs: 520, width: 5 });
    this.particles.text(x, y - 32, `静滞锚点 · 消弹 ${erased}`, '#9cf7ff');
    this.setMessage(`静滞锚点释放：消除 ${erased} 枚近处敌弹，恢复 180ms 余辉。`, 1800);
    this.audio?.playWeaponSpecial?.('prism_beam');
  }

  handleSupplyAltars() {
    if (!this.supplyAltars?.length) return;
    let selected = null;
    let shot = null;
    for (const altar of this.supplyAltars) {
      shot = this.playerProjectiles.find(projectile => projectile.collides !== false
        && projectile.supplyChoice === true && !projectile.hiddenProjectile
        && projectileIntersectsTarget(projectile, altar));
      if (shot) { selected = altar; break; }
    }
    if (!selected) return;
    const result = applySupplyOffer(selected, this);
    if (!result) return;
    if (result.afterglowCapacityMs) {
      this.supplyAfterglowBonusMs += 60;
      this.afterglowCapacityMs = result.afterglowCapacityMs;
    }
    this.supplyAltars = [];
    if (!shot.zone) this.playerProjectiles.splice(this.playerProjectiles.indexOf(shot), 1);
    const encounter = this.pendingSupplyEncounter;
    this.pendingSupplyEncounter = null;
    if (encounter) {
      this.enemies = encounter.enemies;
      this.boss = encounter.boss;
      this.syncMusic({ fadeMs: 460 });
    }
    this.particles.text(this.player.x, this.player.y - 28, selected.name, selected.color);
    this.setMessage(`${result.message} 敌袭开始。`, 2200);
    this.audio?.playWeaponSpecial?.('prism_beam');
  }

  handleSingularityAbsorption() {
    const absorbed = absorbIntoSingularities(this.playerProjectiles, this.enemyProjectiles);
    if (!absorbed.length) return;
    for (const entity of absorbed) {
      this.hostileAttackDirector.onEntityRemoved(entity, 'singularity');
      const index = this.enemyProjectiles.indexOf(entity);
      if (index >= 0) this.enemyProjectiles.splice(index, 1);
      this.particles.burst(entity.x, entity.y, '#d69cff', 3, { size: 2, lifeMs: 180 });
    }
    this.audio?.playWeaponSpecial?.('singularity_lotus');
  }

  handlePlayerProjectiles() {
    this.handleSupplyAltars();
    this.handleSceneAnchor();
    this.handleSingularityAbsorption();
    const parry = resolveProjectileParries({
      playerProjectiles: this.playerProjectiles,
      enemyProjectiles: this.enemyProjectiles,
      onHostileRemoved: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),
      onParry: ({ hostileProjectile, blade }) => {
        const x = hostileProjectile.x + (hostileProjectile.width ?? 0) / 2;
        const y = hostileProjectile.y + (hostileProjectile.height ?? 0) / 2;
        if (this.quickRun && !this.quickRun.challenge) {
          this.weaponEffects?.emit({ kind: 'combat_strike', style: 'split_shell', x, y,
            direction: impactDirection({ vx: blade.vx, vy: blade.vy }), radius: 21,
            lifeMs: 190, timeDomain: 'real', layer: 'combat' });
        } else {
          this.particles?.burst?.(x, y, blade.color ?? '#f7fbff', 7, { size: 2, lifeMs: 260 });
        }
      }
    });
    if (parry.parriedCount > 0) {
      const rush = this.quickRun?.breaker?.rush;
      if (rush) rush.parries += parry.parriedCount;
      fireSparks(this, 'mirror');
      this.chargeTimebreak(parry.parriedCount);
      const x = this.player.x + this.player.width / 2;
      const y = this.player.y + this.player.height / 2;
      this.particles?.shockwave?.(x, y, '#f7fbff', { radius: 72, lifeMs: 220, width: 3 });
      bladeNotice(this, x, y - 22, `折射反击 x${parry.parriedCount}`, '#fff2a8');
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
        if (projectile?.timebreak) return;
        (this.combatFeedback ??= new CombatFeedback()).damageText(this.particles, target, damage, projectile);
      },
      onImpactEffect: (effect) => this.renderImpactEffect(effect),
      onHostileAttachmentDestroyed: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),
      onWeaponHit: ({ projectile, target, damage }) => {
        const meter = this.quickRun?.breaker;
        if (meter && target === this.boss && target.shieldActive && (projectile.timebreak || projectile.countered)) {
          target.shieldActive = false;
          this.particles.shatter(target.x + target.width / 2, target.y + target.height / 2, '#ffd574', 18);
          this.particles.text(target.x, target.y - 16, '破盾', '#ffe697');
        }
        if (meter && !projectile.timebreak && !projectile.spark && target === this.boss && ++meter.bossHits % 2 === 0) {
          this.chargeTimebreak();
        }
        if (projectile.cooldownRefundMs) {
          this.nullstormHitStreak = (this.nullstormHitStreak ?? 0) + 1;
          if (this.nullstormHitStreak >= 3) {
            this.lastShotAt -= projectile.cooldownRefundMs;
            this.nullstormHitStreak = 0;
            this.particles.text(target.x, target.y - 12, '零点回授', '#d9e2f1');
          }
        }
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
    // Show a single wheel at the actual blast origin, even against a lone boss.
    if (effect.projectile?.flare) {
      if (effect.kind === 'blast') return;
      if (effect.kind === 'weapon_hit') this.weaponEffects.emit({
        kind: 'flare', x: target.x + target.width / 2, y: target.y + target.height / 2,
        radius: effect.projectile.blastRadius, timeDomain: 'real', lifeMs: 280
      });
    }
    const strike = (this.combatFeedback ??= new CombatFeedback()).impact(effect, this.weaponEffects,
      this.fireClockMs ?? 0);
    if (strike) {
      if (!strike.repeated) {
        if (strike.intensity > 0) this.triggerScreenImpact(strike.intensity, 150, strike.color);
        this.audio?.playWeaponImpact?.(effect.projectile.weaponId);
      }
      return;
    }
    if (effect.projectile?.crown) {
      this.crownSystem.impact(target, effect.projectile.beam);
      this.crownAssets?.play?.(this.audio, 'impact');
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
      chain: { color: this.quickRun?.breaker ? '#bb86ff' : '#ffd95a', count: 4, radius: 44 },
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
        weaponId: effect.projectile?.weaponId,
        direction: impactDirection(effect.projectile),
        timeDomain: effect.kind === 'weapon_hit' ? 'real' : 'world',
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
    if (nowMs - (this.lastScreenImpactAt ?? -Infinity) < 80 && intensity <= this.screenImpact.intensity) {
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
      movementDistance: this.dodgeMovementDistance ?? this.lastMovementDistance,
      nowMs: this.worldTimeMs,
      onHostileRemoved: (entity) => this.hostileAttackDirector.onEntityRemoved(entity),
      onDamage: (_player, damageOutcome, source) => {
        if (this.quickRun?.breaker) this.quickRun.breaker.hits++;
        const x = this.player.x + this.player.width / 2;
        const y = this.player.y + this.player.height / 2;
        this.particles.burst(x, y, '#ff3d5a', 16);
        this.particles.text(x, y - 12, `-${Math.round(source.entity.damage)}`, '#ffb0bd');
        this.particles.shockwave(x, y, '#ff5d78', { radius: 52, startRadius: 14, lifeMs: 280, width: 4 });
        this.audio?.playPlayerHit?.();
        if (damageOutcome.result === 'dead') {
          this.deathFeedback ??= describeDeath(source);
          this.queuePlayerDeathVisual();
        } else {
          setCharacterVisualState(this.player, 'hurt', 160, { restart: true });
        }
      },
      onShielded: () => {
        fireSparks(this, 'mirror');
        this.particles.burst(this.player.x, this.player.y, '#5ee7ff', 18);
        this.setMessage('护盾抵消伤害。', 1200);
        this.audio?.playShieldHit?.();
      },
      onPerfectDodge: ({ player, projectile }) => {
        perfectRush(this.quickRun?.breaker?.rush);
        this.chargeTimebreak(SHARDS);
        this.perfectDodges += 1;
        const x = player.x + player.width / 2;
        const y = player.y + player.height / 2;
        this.particles.burst(x, y, '#f7fbff', 18, { size: 2, lifeMs: 360 });
        if (!this.quickRun?.breaker) this.particles.text(projectile.x, projectile.y, '完美闪避', '#f7fbff');
        this.setMessage('完美闪避：反杀窗口开启，下一轮刀光更狠。', 1100);
        this.audio?.playPerfectDodge?.();
      },
      onContactAttack: ({ source }) => {
        setHostileVisualState(source, 'attack');
      }
    });

    if (outcome.dead) {
      this.cancelAttack();
      this.clearCrownScene();
      if (this.runStage === 'hidden_trial') {
        this.runStage = 'hidden_trial_failed';
      }
      this.state = 'gameover';
      if (this.quickRun) {
        this.finishQuickRun(false);
        return;
      }
      this.syncMusic({ fadeMs: 820 });
      this.recordRunResult();
      const outcomeLabel = this.runStage === 'hidden_trial_failed'
        ? `隐藏试炼第 ${this.hiddenTrialRun?.stage ?? 1} 阶段失败`
        : `等级 ${this.level}`;
      this.ui.showGameOver(true, `${this.currentPlayerName} / ${outcomeLabel} / 分数 ${this.score} / 最大连击 ${this.combo.maxCombo}`, '游戏结束', this.getResultFeedback());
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

  chargeTimebreak(count) {
    if (gainShards(this.quickRun?.breaker, count)) this.audio?.playAccent?.('rift:ready', 300, 1250, 0.14, 0.045);
  }

  showQuickUpgrades() {
    const run = this.quickRun;
    this.ui.showQuickChoice?.(true, shortRunOptions(QUICK_UPGRADES, run.breaker, run.bonuses), run.stage);
  }

  defeatEnemy(enemy, projectile = null) {
    if (this.quickRun?.breaker?.rush) rushKill(this, this.quickRun.breaker.rush, enemy, projectile);
    if (!projectile?.timebreak) this.chargeTimebreak();
    else this.score += 15;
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
    if (projectile?.killBloom) {
      this.pushPlayerProjectiles([createFinisherProjectile({
        kind: 'razor_bloom', weaponId: 'basic_knife', attackId: `${projectile.attackId}:bloom`,
        x: enemy.x + enemy.width / 2, y: enemy.y + enemy.height / 2,
        damage: Math.max(1, projectile.baseAttackDamage * 0.45), radius: 64, color: '#7dff9b'
      })]);
    }
    this.score += enemy.rank === 'elite' ? 50 : enemy.rank === 'support' ? 35 : 20;
    this.particles.burst(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color, enemy.rank === 'elite' ? 18 : 10);
    this.particles.shatter?.(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color, enemy.rank === 'elite' ? 28 : 16,
      getStrikeStyle(projectile ?? {}) ? impactDirection(projectile) : null);
    this.particles.shockwave?.(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color, {
      radius: enemy.rank === 'elite' ? 66 : 42,
      lifeMs: 320,
      width: enemy.rank === 'elite' ? 5 : 3
    });
    this.triggerScreenImpact(projectile?.countered ? 7 : enemy.rank === 'elite' ? 6 : 2.5, enemy.rank === 'elite' ? 190 : 110, enemy.color);
    this.audio?.playEnemyKill?.({ elite: enemy.rank === 'elite', countered: projectile?.countered === true });

    const comboReward = this.combo.recordKill(this.worldTimeMs);
    this.recordBuildHighlight(enemy, projectile);
    if (comboReward && this.quickRun?.breaker) {
      this.score += this.combo.count;
    } else if (comboReward) {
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
    if (this.quickRun?.breaker) {
      this.quickRun.breaker.finale = { x: boss.x + boss.width / 2, y: boss.y + boss.height / 2,
        name: boss.name, color: boss.color, seal: QUICK_GUARDIANS[boss.trial]?.visualId };
    }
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
    if (!boss.hiddenTrial && this.mode !== 'quick' && this.timeRelicIds.length < TIME_RELIC_LIMIT) {
      this.pendingTimeRelicReward = true;
    }
    this.boss = null;
    if (boss.trial != null) return this.setMessage(`${boss.name} 已击败`, 3600);
    this.setMessage(boss.hiddenTrial
      ? `${boss.name}：这一次，下一步不再由镜像决定。`
      : `${boss.name}：${getBossDeathLine(this.level, boss.name)}`, 3600);
  }

  dropGem(x, y, type, options = {}) {
    if (this.quickRun) return;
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
    if (!this.testModes?.tainted) writePersistentProfile(this.storage, profile);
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
    if (result.previousWeaponId && result.previousWeaponId !== weaponId) {
      this.secondaryWeaponId = result.previousWeaponId;
    }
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
    if (this.supplyAltars?.length || this.pendingSupplyEncounter) return;
    if (this.pendingEnemyWaves?.length) {
      if (this.roomTransitionMs === 0) {
        this.roomTransitionMs = 700;
        this.hostileAttackDirector.clear({ sources: [], projectiles: this.enemyProjectiles, reason: 'room-clear' });
        this.enemyProjectiles = [];
        this.afterglow.remainingMs = Math.min(this.afterglowCapacityMs, this.afterglow.remainingMs + 90);
        this.audio?.playClear?.(false);
        this.setMessage(`第 ${this.roomWave} 波清空 · 余辉恢复 90ms，下一波正在接入。`, 900);
      }
      this.roomTransitionMs -= deltaMs;
      if (this.roomTransitionMs <= 0) {
        this.enemies = this.pendingEnemyWaves.shift();
        this.roomWave += 1;
        this.roomTransitionMs = 0;
        this.setMessage(`第 ${this.roomWave} 波：敌群改变了攻击组合。`, 1300);
      }
      return;
    }

    if (this.quickRun) {
      if (tutorialBlocksCombat(this.tutorial) || this.quickRun.awaitingChoice) return;
      if (this.quickRun.pack + 1 < getQuickStageProgress(this.quickRun).totalPacks) {
        this.cancelAttack();
        this.quickRun.pack += 1;
        this.spawnLevel();
        return;
      }
      this.cancelAttack();
      this.hostileAttackDirector.clear({ sources: [], projectiles: this.enemyProjectiles, reason: 'quick-clear' });
      this.clearCrownScene();
      this.enemyProjectiles = [];
      this.playerProjectiles = [];
      this.weaponEffects.clear();
      this.weaponTriggers.clear();
      if (this.quickRun.stage === QUICK_STAGE_LEVELS.length) {
        this.finishQuickRun(true);
      } else {
        this.quickRun.awaitingChoice = true;
        this.syncQuickPlayTime();
        this.input.releaseAll?.();
        this.audio?.playClear?.(false);
        if (this.quickRun.stage === 1 && !this.quickRun.relicRewarded) {
          this.quickRun.relicRewarded = true;
          if (this.quickRun.combatPacing) {
            const rush = this.quickRun.breaker?.rush;
            this.quickRun.bonuses = createTimeRelicDraft(this.timeRelicIds, rush ? rollRandom(rush, 1, 'relic') : this.random)
              .map(id => TIME_RELICS.find(relic => relic.id === id));
            this.showQuickUpgrades();
          } else this.openTimeRelicDraft();
        } else {
          this.showQuickUpgrades();
        }
      }
      return;
    }

    if (this.firstUpgradeGuideOpen) return;
    if (this.pendingTimeRelicReward) {
      this.pendingTimeRelicReward = false;
      if (this.openTimeRelicDraft()) return;
    }
    if (this.level === 1 && !this.firstUpgradeGuideShown) {
      this.firstUpgradeGuideShown = true;
      this.firstUpgradeGuideOpen = true;
      this.cancelAttack();
      this.input.releaseAll?.();
      this.time.pendingActionTimeMs = 0;
      this.hostileAttackDirector.clear({ sources: [], projectiles: this.enemyProjectiles, reason: 'first-upgrade' });
      this.clearCrownScene();
      this.enemyProjectiles = [];
      this.playerProjectiles = [];
      this.weaponEffects.clear();
      this.weaponTriggers.clear();
      // Gather earned normal drops, then guarantee one affordable opening choice. Leave rare pickups alone.
      this.gemsOnMap = this.gemsOnMap.filter((gem) => {
        if (gem.type !== 'normal') return true;
        this.gems.normal += 1;
        return false;
      });
      this.gems.normal = Math.max(3, this.gems.normal);
      this.grantUpgradeDraft(2);
      this.upgradeDraft = ['speed', 'bulletSize'];
      this.openUpgrade();
      this.ui.setUpgradeFeedback?.('已清场，下一波尚未开始。常规晶体已收集，首次清场保底 3 枚：选一项变强，或稍后再选。', 'idle');
      this.audio?.playUpgradeReady?.();
      return;
    }

    const campaignFinalClear = this.mode === 'normal'
      && this.runStage === 'campaign'
      && this.level >= CAMPAIGN_FINAL_LEVEL;
    const chapterClear = this.mode === 'normal' && this.runStage === 'campaign'
      && this.level % 5 === 0 && !campaignFinalClear;
    const hiddenTrialClear = this.runStage === 'hidden_trial';
    if (this.nextLevelDelayMs === 0) {
      this.nextLevelDelayMs = campaignFinalClear ? 2600 : chapterClear ? 2400 : hiddenTrialClear ? 1900 : this.mode === 'survival' ? 2400 : 1600;
      if (chapterClear) {
        this.player.health = Math.min(this.player.maxHealth, this.player.health + this.player.maxHealth * 0.12);
        this.progression.health = this.player.health;
      }
      const centerX = this.player.x + this.player.width / 2;
      const centerY = this.player.y + this.player.height / 2;
      const clearColor = this.getTheme().grid ?? '#5ee7ff';
      this.particles.burst(centerX, centerY, clearColor, 36, { size: 4, lifeMs: 720 });
      this.particles.shockwave?.(centerX, centerY, clearColor, { radius: 220, lifeMs: 680, width: 6 });
      this.triggerScreenImpact(5, 240, clearColor);
      this.audio?.playClear?.(false);
      this.setMessage(campaignFinalClear
        ? '零点王座停止运算。时间正在重新接入世界。'
        : chapterClear
          ? `${this.getChapter().name} 收束：锚点稳定，恢复 12% 生命。下一片生态正在接入。`
          : hiddenTrialClear
            ? `隐藏试炼 ${this.hiddenTrialRun?.stage ?? 1}/${HIDDEN_TRIAL_STAGE_COUNT} 已突破。`
            : '区域清理完成，下一波准备中。', chapterClear ? 2200 : 1400);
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
      this.grantUpgradeDraft(this.level);
      this.spawnLevel();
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
    this.clearCrownScene();
    this.score += CAMPAIGN_COMPLETION_SCORE_BONUS;
    this.runStage = 'campaign_victory';
    this.state = 'finale';
    if (this.campaignSave) {
      this.campaignSave.completed = true;
      this.retryCampaignSave();
    }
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
    this.clearCrownScene();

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
    this.clearCrownScene();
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
    this.setMessage(this.testModes?.tainted ? '测试局隐藏试炼完成：仅本局体验，档案不保存。' : '隐藏试炼完成：镜外坐标已写入档案。', 4000);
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
      stats: `${this.testModes?.tainted ? '测试局 / ' : ''}${this.currentPlayerName} / 等级 ${this.level} / 分数 ${this.score} / 最大连击 ${this.combo.maxCombo}`,
      reward: this.testModes?.tainted ? '测试局 · 奖励仅供本局体验，永久成长与档案不保存。' : this.finalResult?.reward?.label ?? '永久档案已更新',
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
      firstGuide: this.firstUpgradeGuideOpen === true,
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
        if (!this.firstUpgradeGuideOpen) this.upgradeDraft = createUpgradeDraft(this.level + 1, this.progression);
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
    if (this.quickRun) return;
    this.syncActiveWeaponProgression();
    const weaponUpgrade = this.getWeaponUpgradeState();
    this.ui.updateUpgradeOptions(
      this.gems,
      this.progression,
      this.firstUpgradeGuideOpen ? null : weaponUpgrade,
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

  getNearestEntityTarget(origin, targets = this.getCombatTargets()) {
    let nearest = null;
    let shortest = Infinity;
    for (const target of targets) {
      const range = Math.hypot(target.x + target.width / 2 - origin.x, target.y + target.height / 2 - origin.y);
      if (range < shortest) {
        nearest = target;
        shortest = range;
      }
    }
    return nearest;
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
    if (this.testModes?.crown) return { id: 'final_crown', name: '终焉星冕', level: 1, color: '#a0f8ff', rarity: 'mythic' };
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

  getUpgradeReadiness(weaponUpgrade) {
    if (this.quickRun) return { draftCharges: 0, forgeReady: false };
    let forgeReady;
    if (weaponUpgrade !== undefined) {
      forgeReady = isWeaponActionReady(weaponUpgrade, this.gems ?? {});
    } else {
      // The HUD needs eligibility, not weapon statistics, route copy or mastery cards.
      const id = this.activeWeaponId;
      const level = this.weaponLevels[id];
      const evolution = this.weaponEvolutions[id];
      const mastery = this.weaponMasteries?.[id];
      const definition = UPGRADE_DEFINITIONS.weapon;
      const canForge = level < definition.maxLevel && (this.gems.ultimate ?? 0) >= definition.costs[level - 1];
      if (evolution && !mastery) {
        forgeReady = WEAPON_MASTERIES.some((item) => (this.gems.advanced ?? 0) >= item.cost);
      } else {
        const canEvolve = !evolution && tryEvolveWeapon(id, Math.min(level + 1, definition.maxLevel), this.catalysts);
        forgeReady = Boolean(canForge || (canEvolve && level >= definition.maxLevel));
      }
    }
    return {
      draftCharges: this.upgradeDraftCharges ?? 0,
      forgeReady
    };
  }

  getWeaponUpgradeState() {
    const currentLevel = this.weaponLevels[this.activeWeaponId];
    const nextLevel = Math.min(5, currentLevel + 1);
    const activeEvolution = this.weaponEvolutions[this.activeWeaponId] ?? null;
    const activeMastery = this.weaponMasteries?.[this.activeWeaponId] ?? null;
    const resonance = this.getResonanceModifiers(this.activeWeaponId);
    const previewProgression = this.progression ?? createPlayerProgression();
    const previewOptions = {
      damageMultiplier: resonance.damageMultiplier,
      projectileSpeedMultiplier: resonance.projectileSpeedMultiplier,
      cooldownMultiplier: resonance.cooldownMultiplier * ((previewProgression.shootCooldownMs ?? 200) / 200)
    };
    const current = getFixedWeaponPreview(this.activeWeaponId, currentLevel, previewProgression, {
      ...previewOptions,
      evolutionRouteId: activeEvolution?.id,
      masteryId: activeMastery?.id
    });
    const next = currentLevel < 5 ? getFixedWeaponPreview(this.activeWeaponId, nextLevel, previewProgression, {
      ...previewOptions,
      evolutionRouteId: activeEvolution?.id
    }) : null;
    const evolutionLevel = next?.level ?? currentLevel;
    const nextEvolution = !activeEvolution
      ? tryEvolveWeapon(this.activeWeaponId, evolutionLevel, this.catalysts)
      : null;
    const catalystId = WEAPONS[this.activeWeaponId].catalyst;
    const quoteProgression = { ...previewProgression };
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
      artKey: WEAPON_ART[this.activeWeaponId]?.artKey ?? 'blade',
      level: currentLevel,
      maxLevel: 5,
      current,
      next,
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
        preview: getFixedWeaponPreview(this.activeWeaponId, 5, previewProgression, {
          ...previewOptions,
          evolutionRouteId: route.id
        }),
        active: activeEvolution?.id === route.id
      })),
      mastery: activeMastery,
      masteryState: activeMastery ? 'active' : activeEvolution ? 'ready' : 'locked',
      masteries: WEAPON_MASTERIES.map((mastery) => ({
        ...mastery,
        tradeoff: describeMasteryTradeoff(this.activeWeaponId, activeEvolution?.id, mastery.id),
        preview: activeEvolution ? getFixedWeaponPreview(this.activeWeaponId, 5, previewProgression, {
          ...previewOptions,
          evolutionRouteId: activeEvolution.id,
          masteryId: mastery.id
        }) : null,
        active: activeMastery?.id === mastery.id
      }))
    };
  }

  getArmoryState(cacheMs = 0) {
    const now = cacheMs > 0 ? this.nowMonotonic() : 0;
    if (this.armoryStateCache && now >= this.armoryStateCacheAt
      && now - this.armoryStateCacheAt < cacheMs) return this.armoryStateCache;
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
    const state = {
      totalCount: weapons.length,
      unlockedCount: weapons.filter((weapon) => weapon.unlocked).length,
      relics: this.gems.relic ?? 0,
      perfectDodges: this.perfectDodges,
      buildHeat: this.buildHeat ?? 0,
      buildHighlights: [...(this.buildHighlights ?? [])],
      buildShareCode: this.getBuildShareCode(),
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
    if (cacheMs > 0) {
      this.armoryStateCache = state;
      this.armoryStateCacheAt = now;
    }
    return state;
  }

  recordRunResult() {
    if (this.runRecorded) {
      return null;
    }
    if (this.testModes?.tainted) {
      this.runRecorded = true;
      return { mode: this.mode, score: this.score, ranked: false, testOnly: true, outcome: this.runStage };
    }

    this.syncQuickPlayTime();
    this.experience?.endRun(['quick_victory', 'campaign_victory', 'hidden_victory'].includes(this.runStage) ? 'victory' : 'death',
      tutorialBlocksCombat(this.tutorial) ? 0 : this.quickRun?.stage ?? this.level, this.nowMonotonic());
    if (this.quickRun) {
      this.runRecorded = true;
      if (this.quickRun.challenge) {
        this.dailyResult = saveDailyResult(this.storage, this.dailyRecords, this.quickRun.challenge,
          { score: this.score, completed: this.runStage === 'quick_victory' });
        this.dailyRecords = this.dailyResult.state;
        this.dailySaveFailed = !this.dailyResult.saved;
        this.refreshKeepsakes(undefined, true);
        return { mode: 'quick', challenge: { ...this.quickRun.challenge }, score: this.score, outcome: this.runStage };
      }
      this.quickProgress.bestScore = Math.max(this.quickProgress.bestScore, this.score);
      this.quickProgress.runs += 1;
      if (this.runStage === 'quick_victory') {
        this.quickProgress.completions += 1;
        const meter = this.quickRun.breaker;
        const seal = meter?.finale?.seal;
        if (seal && !this.quickProgress.seals.includes(seal)) {
          this.quickProgress.seals.push(seal);
          meter.newSeal = true;
        }
      }
      this.saveQuickProgress();
      this.refreshKeepsakes(undefined, true);
      return { mode: 'quick', score: this.score, outcome: this.runStage };
    }

    if (this.resumedCampaign) {
      this.runRecorded = true;
      this.persistCollectionProfile();
      return { mode: 'normal', score: this.score, ranked: false, outcome: this.runStage };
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
      createdAt: Date.now(),
      ruleVersion: RANKING_RULE_VERSION
    };
    const profile = this.getPersistentProfile();
    recordLongTermRun(profile, entry);
    this.persistCollectionProfile();
    this.ui?.updateLongTermChallenges?.(this.getLongTermState());
    const entries = trimLeaderboardArchive([entry, ...this.getSavedLeaderboard()], PLAYER_LEADERBOARD_LIMIT);
    this.savedLeaderboard = entries;
    const ticket = this.leaderboardRun ?? (this.leaderboardRunStatus === 'pending' ? this.pendingLeaderboardRun : null);
    this.resultSequence = (this.resultSequence ?? 0) + 1;
    this.leaderboardResult = {
      id: this.resultSequence,
      entry: Object.freeze({ ...entry }),
      ticket,
      uploadEntry: null,
      payload: null,
      localSaved: writeSavedLeaderboard(this.storage, entries, entry),
      uploadStatus: this.leaderboardClient?.submit && (!this.leaderboardClient.startRun || ticket) ? 'idle' : 'unavailable'
    };
    if (this.leaderboardSource !== 'shared') this.showLocalLeaderboard();
    this.runRecorded = true;
    return entry;
  }

  retryLocalResultSave() {
    if (!this.leaderboardResult) return false;
    this.leaderboardResult.localSaved = writeSavedLeaderboard(this.storage, this.getSavedLeaderboard(), this.leaderboardResult.entry);
    return this.leaderboardResult.localSaved;
  }

  confirmLeaderboardSubmission({ name, resultId } = {}) {
    const run = this.leaderboardResult;
    if (!run || run.id !== resultId) return null;
    if (run.uploadStatus === 'submitting') return this.pendingLeaderboardSubmission;
    if (run.uploadStatus !== 'idle' || run.uploadEntry) return null;
    // Capture the chosen public name before waiting for a ticket or response.
    // The local record remains unchanged, and uncertain retries reuse this entry.
    run.uploadEntry = Object.freeze({ ...run.entry, name: sanitizePlayerName(name) });
    return this.retryLeaderboardSubmission(resultId);
  }

  retryLeaderboardSubmission(resultId = this.leaderboardResult?.id) {
    const run = this.leaderboardResult;
    if (!run || run.id !== resultId || !run.uploadEntry || !['idle', 'failed', 'submitting'].includes(run.uploadStatus)) return null;
    if (run.uploadStatus === 'submitting') return this.pendingLeaderboardSubmission;
    run.uploadStatus = 'submitting';
    this.leaderboardRunStatus = 'submitting';
    // Capture this run before any await. Restarting must never change its ticket,
    // score or build, and retries must not award progression a second time.
    const submission = this.submitLeaderboardEntry(run)
      .then((result) => {
        if (this.leaderboardResult !== run) return result;
        run.uploadStatus = 'submitted';
        this.leaderboardRunStatus = 'submitted';
        if (matchesLeaderboardSelection(run.entry, this.getLeaderboardSelection())) {
          if (this.leaderboardBoard !== 'all_time') {
            this.leaderboardLoadSequence += 1;
            this.sharedLeaderboard = Array.isArray(result.entries) ? result.entries : [];
            this.leaderboardSource = 'shared';
            this.leaderboardMeta = { ...result, board: 'weekly', ...this.getLeaderboardSelection() };
            this.ui?.updateStartLeaderboard?.(this.sharedLeaderboard, 'shared', this.leaderboardMeta);
          } else if (this.leaderboardClient.load) this.refreshLeaderboard();
        }
        return result;
      })
      .catch((error) => {
        if (this.leaderboardResult !== run) return null;
        run.uploadStatus = error.code === 'NO_RUN_TICKET' ? 'unavailable'
          : [400, 403, 409, 410, 422].includes(error.statusCode) ? 'rejected' : 'failed';
        run.errorStatus = error.statusCode ?? null;
        this.leaderboardRunStatus = 'local';
        return null;
      });
    this.pendingLeaderboardSubmission = submission;
    return submission;
  }

  beginLeaderboardRun(mode = this.mode) {
    if (this.testModes?.tainted) {
      this.leaderboardRun = this.pendingLeaderboardRun = null;
      this.leaderboardRunStatus = 'test';
      return null;
    }
    if (this.resumedCampaign || mode === 'quick' || !this.leaderboardClient?.startRun) {
      this.leaderboardRun = null;
      this.pendingLeaderboardRun = null;
      this.leaderboardRunStatus = this.resumedCampaign ? 'checkpoint' : 'local';
      return null;
    }
    const profile = this.getPersistentProfile();
    profile.deviceId ||= createDeviceId();
    writePersistentProfile(this.storage, profile);
    this.leaderboardRunStatus = 'pending';
    const request = this.leaderboardClient.startRun({
      mode,
      ruleVersion: RANKING_RULE_VERSION,
      deviceId: profile.deviceId
    }).then((ticket) => {
      if (this.pendingLeaderboardRun === request) {
        this.leaderboardRun = ticket;
        if (!this.runRecorded) this.leaderboardRunStatus = 'ready';
        settleLeaderboardResultTicket(this.leaderboardResult, request, ticket);
      }
      return ticket;
    }).catch((error) => {
      if (error?.statusCode === 429) this.experience?.rateLimited(mode);
      if (this.pendingLeaderboardRun === request) {
        this.leaderboardRun = null;
        if (!this.runRecorded) this.leaderboardRunStatus = 'local';
        settleLeaderboardResultTicket(this.leaderboardResult, request, null);
      }
      return null;
    });
    this.pendingLeaderboardRun = request;
    return this.pendingLeaderboardRun;
  }

  async submitLeaderboardEntry(run) {
    if (!run?.uploadEntry) {
      throw Object.assign(new Error('Leaderboard upload not confirmed'), { code: 'UPLOAD_NOT_CONFIRMED' });
    }
    if (!run.payload) {
      const ticket = await run.ticket;
      if (this.leaderboardClient.startRun && (!ticket?.runId || !ticket?.challengeId)) {
        throw Object.assign(new Error('Leaderboard run ticket unavailable'), { code: 'NO_RUN_TICKET' });
      }
      run.payload = Object.freeze({
        ...run.uploadEntry,
        ...(ticket ? { runId: ticket.runId, challengeId: ticket.challengeId } : {})
      });
    }
    return this.leaderboardClient.submit(run.payload);
  }

  async refreshLeaderboard() {
    const sequence = ++this.leaderboardLoadSequence;
    const selection = this.getLeaderboardSelection();
    const board = this.leaderboardBoard;
    if (!this.leaderboardClient?.load) return this.showLocalLeaderboard();
    const sameBoard = this.leaderboardMeta?.board === board
      && matchesLeaderboardSelection(this.leaderboardMeta, selection);
    if (!sameBoard) this.sharedLeaderboard = [];
    this.leaderboardSource = 'loading';
    this.leaderboardMeta = { board, ...selection };
    this.ui?.updateStartLeaderboard?.(this.sharedLeaderboard, 'loading', this.leaderboardMeta);

    try {
      const result = await this.leaderboardClient.load(board, selection);
      if (sequence !== this.leaderboardLoadSequence) return [];
      this.sharedLeaderboard = Array.isArray(result) ? result : result.entries;
      this.leaderboardSource = 'shared';
      this.leaderboardMeta = { ...(!Array.isArray(result) && result), board, ...selection };
      this.ui?.updateStartLeaderboard?.(this.sharedLeaderboard, 'shared', this.leaderboardMeta);
      this.ui?.updateLongTermChallenges?.(this.getLongTermState());
      return this.sharedLeaderboard;
    } catch {
      if (sequence !== this.leaderboardLoadSequence) return [];
      return this.showLocalLeaderboard();
    }
  }

  setLeaderboardBoard(board) {
    this.leaderboardBoard = board === 'all_time' ? 'all_time' : 'weekly';
    return this.refreshLeaderboard();
  }

  getLeaderboardSelection() {
    return { mode: this.leaderboardMode ?? 'normal', ruleVersion: this.leaderboardRuleVersion ?? RANKING_RULE_VERSION };
  }

  setLeaderboardSelection(selection) {
    const normalized = normalizeLeaderboardSelection({ ...this.getLeaderboardSelection(), ...selection });
    this.leaderboardMode = normalized.mode;
    this.leaderboardRuleVersion = normalized.ruleVersion;
    return this.refreshLeaderboard();
  }

  getLocalBoardEntries() {
    const entries = this.getSavedLeaderboard().map((entry) => ({
      ...entry,
      challengeId: getWeeklyChallenge(entry.createdAt).id,
      rankScore: calculateWeeklyRankScore(entry)
    }));
    return sortLeaderboardEntries(entries, this.leaderboardBoard, getWeeklyChallenge().id, this.getLeaderboardSelection());
  }

  showLocalLeaderboard() {
    this.leaderboardLoadSequence += 1;
    this.leaderboardSource = 'local';
    this.leaderboardMeta = { board: this.leaderboardBoard, ...this.getLeaderboardSelection() };
    const entries = this.getLocalBoardEntries();
    this.ui?.updateStartLeaderboard?.(entries, 'local', this.leaderboardMeta);
    return entries;
  }

  getRunPersonalBest() {
    return this.getSavedLeaderboard().filter((entry) => matchesLeaderboardSelection(entry, { mode: this.mode, ruleVersion: RANKING_RULE_VERSION }))
      .reduce((best, entry) => Math.max(best, entry.score), 0);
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
    return this.leaderboardSource === 'shared' ? this.sharedLeaderboard : this.getLocalBoardEntries();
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
      testModes: this.testModes?.getView(),
      crown: this.testModes?.crown ? { system: this.crownSystem, assets: this.crownAssets } : null,
      mode: this.mode,
      state: this.state,
      runStage: this.runStage,
      quickRun: this.quickRun ? { stage: this.quickRun.stage, totalStages: 4, score: this.score,
        breaker: this.tutorial?.active || this.testModes?.crown ? null : timebreakView(this.quickRun.breaker),
        challenge: this.quickRun.challenge ? { ...this.quickRun.challenge } : null, ...getQuickStageProgress(this.quickRun) } : null,
      leaderboardRunStatus: this.quickRun ? null : this.leaderboardRunStatus,
      leaderboardResult: this.leaderboardResult ? {
        id: this.leaderboardResult.id,
        publicName: this.leaderboardResult.uploadEntry?.name ?? this.leaderboardResult.entry.name,
        canSubmit: this.leaderboardResult.uploadStatus === 'idle' && !this.leaderboardResult.uploadEntry,
        localSaved: this.leaderboardResult.localSaved,
        uploadStatus: this.leaderboardResult.uploadStatus,
        errorStatus: this.leaderboardResult.errorStatus,
        canRetry: this.leaderboardResult.uploadStatus === 'failed'
      } : null,
      nextSceneLevel: this.quickRun ? QUICK_STAGE_LEVELS[this.quickRun.stage] ?? this.level : this.level + 1,
      tutorial: this.areGameplayControlsEnabled() ? getTutorialView(this.tutorial) : null,
      level: this.level,
      levelLabel: this.quickRun ? `${this.quickRun.stage}/4` : this.runStage === 'hidden_trial'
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
      afterglow: {
        remainingMs: this.afterglow.remainingMs,
        capacityMs: this.afterglowCapacityMs,
        active: this.afterglowActive
      },
      timeRelics: this.timeRelicIds.map((id) => TIME_RELICS.find((relic) => relic.id === id)),
      timeRelicState: {
        stillnessChargeMs: this.timeRelicState.stillnessChargeMs,
        attackHeatMs: this.timeRelicState.attackHeatMs
      },
      worldTimeMs: this.worldTimeMs,
      playerProjectiles: this.playerProjectiles,
      enemyProjectiles: this.enemyProjectiles,
      enemies: this.enemies,
      sceneAnchor: this.sceneAnchor,
      supplyAltars: this.supplyAltars,
      spearTracks: this.spearTracks,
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
      armory: (options.includeArmory || this.armoryOpen)
        ? this.getArmoryState(options.armoryCacheMs ?? 0)
        : null,
      presentation: {
        ...this.visualSettings,
        settingsSaved: !this.visualSettingsSaveFailed,
        cinematic: this.presentationMode,
        compactHud: this.presentationMode,
        focusLabel: this.presentationMode ? 'CLIP' : 'PLAY'
      },
      audio: {
        musicEnabled: this.musicEnabled
      },
      paused: this.paused,
      controls: this.getMobileControlState(),
      lootReveal: this.lootReveals.at(-1) ?? null,
      hiddenTrial: this.hiddenTrialRun ? { ...this.hiddenTrialRun } : null,
      upgradeReadiness: this.getUpgradeReadiness(),
      message: this.message,
      messagePriorityMs: this.messagePriorityMs
    };
  }
}

// Diagnostic helpers stay available to source tests without shipping dead production API.
if (import.meta.env?.DEV !== false) {
  GameEngine.prototype.getCampaignCheckpoint = function () {
    if (this.mode !== 'normal' || this.runStage !== 'campaign' || this.state !== 'playing') return null;
    return normalizeCampaignCheckpoint(this.campaignCheckpoint);
  };
  GameEngine.prototype.tryShoot = function () {
    if (this.testModes?.crown) return this.fireFinalCrown();
    const stats = this.getActiveWeaponStats();
    const shotClockMs = this.fireClockMs ?? this.worldTimeMs;
    if (shotClockMs - this.lastShotAt < stats.cooldownMs) return;
    this.releaseAttack({
      type: 'fire', startsCycle: true, endsCycle: true, pressed: true,
      attackToken: `${this.activeWeaponId}:${shotClockMs}`, sequenceIndex: 0,
      damageScale: stats.effectProfile.baseDamageScale ?? 1,
      release: {
        projectileCount: stats.effectProfile.projectileCount ?? stats.projectileCount,
        chargeRatio: 0, finisherDamageScale: 0
      }
    }, stats);
  };
}

function validateSharedBuildForGame(build) {
  if (!WEAPONS[build.weaponId]) throw new Error('构筑包含未知武器');
  if (build.secondaryWeaponId && !WEAPONS[build.secondaryWeaponId]) throw new Error('构筑包含未知副武器');
  const evolution = WEAPONS[build.weaponId].evolutions.find((route) => route.id === build.evolutionId);
  if (build.evolutionId && !evolution) throw new Error('武器进化路线不匹配');
  if (build.specializationId && (!evolution || !WEAPON_MASTERIES.some((mastery) => mastery.id === build.specializationId))) {
    throw new Error('武器专精与进化路线不匹配');
  }
  for (const [id, level] of Object.entries(build.upgrades)) {
    if (!REGULAR_UPGRADE_IDS.includes(id) || !Number.isInteger(level) || level < 1 || level > UPGRADE_DEFINITIONS[id].maxLevel) {
      throw new Error('构筑包含未知或越级强化');
    }
  }
  if (build.timeRelics.length > TIME_RELIC_LIMIT || build.timeRelics.some((id) => !TIME_RELICS.some((relic) => relic.id === id))) {
    throw new Error('构筑包含未知或过多时间遗物');
  }
  return build;
}

function settleLeaderboardResultTicket(result, request, ticket) {
  if (result?.ticket !== request || result.uploadStatus !== 'idle') return;
  result.ticket = ticket;
  if (!ticket?.runId || !ticket?.challengeId) result.uploadStatus = 'unavailable';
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
      musicEnabled: true,
      oneHandEnabled: false,
      ...normalizeVisualSettings()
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

function getFixedWeaponPreview(weaponId, level, progression, modifiers = {}) {
  const stats = getWeaponStats(weaponId, level, modifiers);
  const sizeMultiplier = progression.bladeSizeMultiplier ?? 1;
  const damageMultiplier = progression.bladeDamageMultiplier ?? 1;
  const pierceBonus = progression.bladePierceBonus ?? 0;
  const hasProjectileUpgrade = sizeMultiplier > 1 || damageMultiplier > 1 || pierceBonus > 0;
  const damage = hasProjectileUpgrade
    ? Math.max(1, Math.round(stats.damage * damageMultiplier))
    : stats.damage;
  const projectileSize = hasProjectileUpgrade
    ? Math.round(stats.projectileSize * sizeMultiplier)
    : stats.projectileSize;
  const pierce = hasProjectileUpgrade
    ? Math.max(1, stats.pierce + pierceBonus)
    : stats.pierce;

  return {
    scope: 'fixed',
    id: stats.id,
    name: stats.name,
    branchName: stats.branchName,
    branchColor: stats.branchColor,
    level: stats.level,
    damage,
    projectileCount: stats.projectileCount,
    cooldownMs: stats.cooldownMs,
    projectileSpeed: stats.projectileSpeed,
    projectileSize,
    pierce,
    estimatedDps: Math.round(damage * stats.projectileCount * 1000 / stats.cooldownMs),
    blastRadius: stats.blastRadius,
    returns: stats.returns,
    slowMs: stats.slowMs,
    slowMultiplier: stats.slowMultiplier,
    chainJumps: stats.chainJumps,
    chainRadius: stats.chainRadius,
    pullRadius: stats.pullRadius,
    pullStrength: stats.pullStrength,
    homingStrength: stats.homingStrength,
    homingRange: stats.homingRange,
    beamLength: stats.beamLength,
    beamThickness: stats.beamThickness,
    beamLifeMs: stats.beamLifeMs,
    zoneRadius: stats.zoneRadius,
    zoneDurationMs: stats.zoneDurationMs,
    zoneTickMs: stats.zoneTickMs,
    summonCount: stats.summonCount,
    summonOrbitRadius: stats.summonOrbitRadius,
    summonFireCooldownMs: stats.summonFireCooldownMs,
    dotMs: stats.dotMs,
    dotDps: stats.dotDps,
    curseMs: stats.curseMs,
    damageTakenMultiplier: stats.damageTakenMultiplier
  };
}

const ROUTE_DELTAS = [['伤害', 'damage', true], ['弹数', 'projectileCount', true],
  ['冷却', 'cooldownMs', false, 'ms'], ['穿透', 'pierce', true], ['爆炸半径', 'blastRadius', true]];
const MASTERY_DELTAS = [ROUTE_DELTAS[0], ROUTE_DELTAS[2], ROUTE_DELTAS[3], ROUTE_DELTAS[4]];

function buildTradeoff(baseline, modified, rows, stablePro, stableCon, addReturn = false) {
  const pros = [], cons = [];
  for (const [label, key, higher, suffix] of rows) {
    addDeltaLine(pros, cons, label, modified[key] - baseline[key], higher, suffix);
  }
  if (addReturn) pros.push('回旋弹道');
  const gains = pros.length ? pros : [stablePro], costs = cons.length ? cons : [stableCon];
  return { pros: gains, cons: costs, summary: `收益：${gains.join('，')} / 代价：${costs.join('，')}` };
}

function describeRouteTradeoff(weaponId, routeId) {
  const baseline = getWeaponStats(weaponId, 5);
  const routed = getWeaponStats(weaponId, 5, { evolutionRouteId: routeId });
  return buildTradeoff(baseline, routed, ROUTE_DELTAS, '形态特性稳定', '无明显数值代价',
    routed.returns && !baseline.returns);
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
  return buildTradeoff(baseline, mastered, MASTERY_DELTAS, '循环稳定', '路线锁定');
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
    profile.settings.oneHandEnabled = parsed.settings?.oneHandEnabled === true;
    Object.assign(profile.settings, normalizeVisualSettings(parsed.settings));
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
    return false;
  }

  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    // 浏览器隐私模式下保留本局状态，持久收藏退化为内存数据。
    return false;
  }
}

function readSavedLeaderboard(storage) {
  if (!storage?.getItem) {
    return [];
  }

  try {
    const stored = JSON.parse(storage.getItem(LOCAL_LEADERBOARD_KEY) ?? '[]');
    const parsed = Array.isArray(stored) ? stored : stored?.entries;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const entries = parsed
      .filter((entry) => Number.isFinite(entry?.score))
      .map((entry) => ({
        name: sanitizePlayerName(entry.name),
        build: typeof entry.build === 'string' && entry.build.trim() ? entry.build : '未记录构筑',
        score: Math.round(entry.score),
        level: Number.isFinite(entry.level) ? entry.level : 1,
        mode: entry.mode === 'survival' ? 'survival' : 'normal',
        ruleVersion: entry.ruleVersion ?? LEGACY_RULE_VERSION,
        maxCombo: Number.isFinite(entry.maxCombo) ? entry.maxCombo : 0,
        perfectDodges: Number.isFinite(entry.perfectDodges) ? entry.perfectDodges : 0,
        createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : 0
      }));
    return trimLeaderboardArchive(entries, PLAYER_LEADERBOARD_LIMIT);
  } catch {
    return [];
  }
}

function writeSavedLeaderboard(storage, entries, lastEntry) {
  if (!storage?.setItem) {
    return false;
  }

  try {
    storage.setItem(LOCAL_LEADERBOARD_KEY, JSON.stringify({ version: 2, entries, lastEntry }));
    return true;
  } catch {
    // 浏览器隐私模式或嵌入环境可能禁止 localStorage，榜单退化为本局展示。
    return false;
  }
}

function sanitizePlayerName(value) {
  const name = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return name || DEFAULT_PLAYER_NAME;
}
