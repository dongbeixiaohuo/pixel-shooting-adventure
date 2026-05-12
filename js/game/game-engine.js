import { ComboTracker } from '../core/combo-tracker.js';
import { getActionTimeMs } from '../core/action-cost-table.js';
import { calculateThreat } from '../core/threat-system.js';
import { TimeController } from '../core/time-controller.js';
import { createPlayerProgression, applyUpgrade } from '../core/progression.js';
import { applyWeaponGemPickup, createProjectiles, getNextWeaponId, getWeaponStats, tryEvolveWeapon, WEAPON_ORDER } from '../core/weapon-system.js';
import { clamp, distance, normalize } from '../core/math.js';
import { resolveIncomingDamage, resolvePlayerProjectileHits } from './combat-system.js';
import { updateBoss as updateBossBehavior, updateEnemies as updateEnemyBehaviors } from './enemy-ai-system.js';
import { buildEncounter, getThemeForLevel } from './encounter-system.js';
import { InputManager } from './input-manager.js';
import { updateGems, updateProjectiles } from './motion-system.js';
import { GEM_LABELS, GAME_TITLE, getBossDeathLine, getChapterForLevel, getLevelIntroLine, getMemoryFragment } from './narrative-data.js';
import { ParticleSystem } from './particle-system.js';
import { Renderer } from './renderer.js';
import { addGems as addGemReward, collectGems, createGemDrop, createWeaponGemDrop, getBossGemDrops, getEnemyGemDrops, getGemName } from './resource-system.js';
import { WORLD } from './world-data.js';

export class GameEngine {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.ui = ui;
    this.input = new InputManager();
    this.particles = new ParticleSystem();
    this.fps = 0;
    this.lastFrameAt = 0;
    this.lastShotAt = -Infinity;
    this.skillReadyAt = 0;
    this.diagnosticsVisible = false;
    this.message = '选择模式开始。';
    this.messagePriorityMs = 0;
    this.state = 'menu';
    this.paused = false;
    this.upgradeOpen = false;
    this.resetRun('normal');
  }

  startLoop() {
    requestAnimationFrame((time) => this.frame(time));
  }

  frame(timestamp) {
    const deltaMs = this.lastFrameAt ? Math.min(50, timestamp - this.lastFrameAt) : 16.67;
    this.lastFrameAt = timestamp;
    this.fps = this.fps * 0.9 + (1000 / deltaMs) * 0.1;

    this.handleGlobalInput();

    if (this.state === 'playing' && !this.paused && !this.upgradeOpen) {
      this.update(deltaMs);
    }

    const snapshot = this.getSnapshot();
    this.renderer.render(snapshot);
    this.ui.updateHud(snapshot);
    this.ui.updateDiagnostics(snapshot, this.fps);
    this.input.endFrame();

    requestAnimationFrame((time) => this.frame(time));
  }

  start(mode = 'normal') {
    this.resetRun(mode);
    this.state = 'playing';
    this.paused = false;
    this.upgradeOpen = false;
    this.ui.showMenu(false);
    this.ui.showGameOver(false);
    this.ui.showPause(false);
    this.ui.showUpgrade(false);
    this.spawnLevel();
  }

  restart() {
    this.start(this.mode);
  }

  resume() {
    this.paused = false;
    this.ui.showPause(false);
  }

  quit() {
    this.state = 'menu';
    this.paused = false;
    this.upgradeOpen = false;
    this.ui.showMenu(true);
    this.ui.showPause(false);
    this.ui.showUpgrade(false);
  }

  closeUpgrade() {
    this.upgradeOpen = false;
    this.ui.showUpgrade(false);
  }

  openUpgrade() {
    if (this.state !== 'playing' || this.paused) {
      return;
    }

    this.upgradeOpen = true;
    this.refreshUpgradeOptions();
    this.ui.showUpgrade(true);
  }

  resetRun(mode) {
    this.mode = mode;
    this.level = 1;
    this.score = 0;
    this.worldTimeMs = 0;
    this.nextLevelDelayMs = 0;
    this.lastShotAt = -Infinity;
    this.skillReadyAt = 0;
    this.messagePriorityMs = 0;
    this.time = new TimeController();
    this.combo = new ComboTracker();
    this.progression = createPlayerProgression();
    this.gems = { normal: 0, ultimate: 0, advanced: 0, shield: 0 };
    this.weaponLevels = Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1]));
    this.weaponEvolutions = {};
    this.unlockedWeapons = [...WEAPON_ORDER];
    this.activeWeaponId = 'basic_knife';
    this.catalysts = ['attack_core'];
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.enemies = [];
    this.gemsOnMap = [];
    this.boss = null;
    this.memoryFragments = [];
    this.seenChapterIds = new Set();
    this.player = this.createPlayer();
    this.threat = calculateThreat({ level: 1, enemies: [], projectiles: [], boss: null, timePressure: 0 });
    this.timeState = this.time.getState();
    this.setMessage(mode === 'survival' ? '生存模式：波次会持续增强。' : '普通模式：每 5 关出现 Boss。');
  }

  createPlayer() {
    return {
      x: 96,
      y: 290,
      width: 20,
      height: 20,
      color: '#00ff88',
      health: 100,
      maxHealth: 100,
      shieldCharges: 0,
      invulnerableMs: 0,
      dualWield: false,
      dualWieldMs: 0,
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
      } else {
        this.paused = !this.paused;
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

    if (this.paused || this.upgradeOpen) {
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
    const movementDistance = this.movePlayer(deltaMs);
    this.messagePriorityMs = Math.max(0, this.messagePriorityMs - deltaMs);

    if (this.input.wantsShoot()) {
      this.tryShoot();
    }

    this.updatePlayerPose(deltaMs, movementDistance);

    this.timeState = this.time.update(deltaMs, {
      movementDistance,
      sprinting: this.input.isAnyDown(['ShiftLeft', 'ShiftRight'])
    });

    this.worldTimeMs = this.time.worldTimeMs;
    this.recalculateThreat();

    const worldDeltaMs = this.timeState.worldDeltaMs;
    if (worldDeltaMs <= 0) {
      return;
    }

    this.updateTimers(worldDeltaMs);
    updateProjectiles(this.playerProjectiles, worldDeltaMs, this.player);
    updateProjectiles(this.enemyProjectiles, worldDeltaMs, this.player);
    updateEnemyBehaviors({
      enemies: this.enemies,
      player: this.player,
      threat: this.threat,
      deltaMs: worldDeltaMs,
      enemyProjectiles: this.enemyProjectiles,
      onHealText: (enemy) => this.particles.text(enemy.x, enemy.y, '+12', '#7dff9b')
    });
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
      timeState: this.timeState
    });
    updateGems(this.gemsOnMap, worldDeltaMs, this.player);
    this.particles.update(worldDeltaMs);
    this.combo.update(this.worldTimeMs);
    this.handleCollisions();
    this.advanceLevelIfClear(worldDeltaMs);
  }

  movePlayer(deltaMs) {
    const movement = this.input.getMovementVector();
    const speed = this.progression.speed * this.threat.modifiers.playerSpeedMultiplier;
    const previous = { x: this.player.x, y: this.player.y };
    this.player.x = clamp(this.player.x + movement.x * speed * deltaMs / 1000, 0, WORLD.width - this.player.width);
    this.player.y = clamp(this.player.y + movement.y * speed * deltaMs / 1000, 0, WORLD.height - this.player.height);
    return distance(previous, this.player);
  }

  updateTimers(deltaMs) {
    this.player.invulnerableMs = Math.max(0, this.player.invulnerableMs - deltaMs);
    if (this.player.dualWield) {
      this.player.dualWieldMs -= deltaMs;
      if (this.player.dualWieldMs <= 0) {
        this.player.dualWield = false;
      }
    }
  }

  updatePlayerPose(deltaMs, movementDistance) {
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

  tryShoot() {
    const level = this.weaponLevels[this.activeWeaponId];
    const stats = getWeaponStats(this.activeWeaponId, level, {
      cooldownMultiplier: this.threat.modifiers.playerCooldownMultiplier * (this.progression.shootCooldownMs / 200)
    });

    if (this.worldTimeMs - this.lastShotAt < stats.cooldownMs) {
      return;
    }

    this.lastShotAt = this.worldTimeMs;
    this.player.pose = 'shoot';
    this.player.poseMs = 150;
    const origin = {
      x: this.player.x + this.player.width + 4,
      y: this.player.y + this.player.height / 2
    };
    const target = this.getNearestTarget(origin);
    const direction = target ? normalize({ x: target.x - origin.x, y: target.y - origin.y }) : { x: 1, y: 0 };
    const projectiles = createProjectiles({
      weaponId: this.activeWeaponId,
      level,
      origin,
      direction,
      owner: 'player',
      dualWield: this.player.dualWield,
      modifiers: {
        cooldownMultiplier: this.threat.modifiers.playerCooldownMultiplier
      }
    });

    for (const projectile of projectiles) {
      this.applyPlayerProjectileUpgrades(projectile);
      this.playerProjectiles.push(projectile);
    }

    this.particles.burst(origin.x, origin.y, stats.color, 4, { size: 2, lifeMs: 220 });
    this.queueAction('shoot');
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
        owner: 'player'
      });
      this.applyPlayerProjectileUpgrades(bullets[0]);
      this.playerProjectiles.push(bullets[0]);
    }

    this.particles.burst(center.x, center.y, '#ffffff', 28, { lifeMs: 500 });
    this.setMessage('武器技能释放。', 1200);
    this.queueAction('weaponSkill');
  }

  switchWeapon() {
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

  applyPlayerProjectileUpgrades(projectile) {
    const sizeBonus = this.progression.bulletSizeBonus;
    if (sizeBonus <= 0) {
      return projectile;
    }

    projectile.width += sizeBonus;
    projectile.height += sizeBonus;
    if (Number.isFinite(projectile.radius)) {
      projectile.radius += sizeBonus;
    }
    return projectile;
  }

  spawnLevel() {
    this.enemies = [];
    this.enemyProjectiles = [];
    this.playerProjectiles = [];
    this.boss = null;
    this.nextLevelDelayMs = 0;

    const encounter = buildEncounter({ level: this.level, mode: this.mode });
    const chapter = getChapterForLevel(this.level);
    this.enemies = encounter.enemies;
    this.boss = encounter.boss;
    this.setMessage(this.getLevelMessage(encounter, chapter), 2200);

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
    resolvePlayerProjectileHits({
      projectiles: this.playerProjectiles,
      enemies: this.enemies,
      boss: this.boss,
      onEnemyDefeated: (enemy) => this.defeatEnemy(enemy),
      onBossDefeated: () => this.defeatBoss(),
      onDamageText: (target, damage) => {
        this.particles.text(target.x + target.width / 2, target.y, `-${damage}`, '#fff2a8');
      }
    });
  }

  handleEnemyDamage() {
    const outcome = resolveIncomingDamage({
      player: this.player,
      progression: this.progression,
      enemies: this.enemies,
      enemyProjectiles: this.enemyProjectiles,
      boss: this.boss,
      onDamage: () => this.particles.burst(this.player.x, this.player.y, '#ff3d5a', 16),
      onShielded: () => {
        this.particles.burst(this.player.x, this.player.y, '#5ee7ff', 18);
        this.setMessage('护盾抵消伤害。', 1200);
      }
    });

    if (outcome.dead) {
      this.state = 'gameover';
      this.ui.showGameOver(true, `等级 ${this.level} / 分数 ${this.score} / 最大连击 ${this.combo.maxCombo}`);
    }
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
      }
      const action = getGemPickupAction(gem.type);
      if (action) {
        this.queueAction(action);
      }
    }
  }

  defeatEnemy(enemy) {
    this.score += enemy.rank === 'elite' ? 50 : enemy.rank === 'support' ? 35 : 20;
    this.particles.burst(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color, enemy.rank === 'elite' ? 18 : 10);

    const comboReward = this.combo.recordKill(this.worldTimeMs);
    if (comboReward) {
      this.addGems(comboReward);
      this.particles.text(enemy.x, enemy.y - 12, `${this.combo.count}连击奖励`, '#ffffff');
    }

    for (const type of getEnemyGemDrops(enemy)) {
      const x = type === 'shield' ? enemy.x + 14 : enemy.x;
      this.dropGem(x, enemy.y, type);
    }

    if (enemy.rank === 'elite' && Math.random() < 0.14) {
      this.dropGem(enemy.x + 22, enemy.y + 8, 'weapon', { weaponId: this.getWeaponGemDropId() });
    }
  }

  defeatBoss() {
    const boss = this.boss;
    this.score += 300 + this.level * 20;
    this.particles.burst(boss.x + boss.width / 2, boss.y + boss.height / 2, boss.color, 40, { lifeMs: 900 });
    for (const drop of getBossGemDrops(this.level)) {
      this.dropGem(boss.x + drop.offsetX, boss.y + drop.offsetY, drop.type, drop);
    }
    this.catalysts.push('speed_core', 'precision_core', 'magnet_core');
    this.boss = null;
    this.setMessage(`${boss.name}：${getBossDeathLine(this.level, boss.name)}`, 3600);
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

  applyWeaponGem(weaponId) {
    const result = applyWeaponGemPickup(this, weaponId);
    this.syncActiveWeaponProgression();
    const weapon = getWeaponStats(this.activeWeaponId, this.weaponLevels[this.activeWeaponId]);

    if (result.mode === 'reinforce') {
      this.setMessage(`${weapon.name} 强化至 Lv.${result.level}`, 1800);
      return;
    }

    if (result.mode === 'overflow') {
      this.addGems({ normal: 0, ultimate: 1, advanced: 0, shield: 0 });
      this.setMessage(`${weapon.name} 已满级，武器棱核转化为${GEM_LABELS.ultimate}。`, 1800);
      return;
    }

    this.setMessage(`切换武器：${weapon.name} Lv.${result.level}，异色宝石降 1 级。`, 1800);
    this.queueAction('switchWeapon');
  }

  getWeaponGemDropId() {
    const activeIndex = WEAPON_ORDER.indexOf(this.activeWeaponId);
    const nextIndex = (activeIndex + 1) % WEAPON_ORDER.length;
    return Math.random() < 0.72 ? this.activeWeaponId : WEAPON_ORDER[nextIndex];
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
    return fragment;
  }

  advanceLevelIfClear(deltaMs) {
    if (this.enemies.length > 0 || this.boss) {
      return;
    }

    if (this.nextLevelDelayMs === 0) {
      this.nextLevelDelayMs = this.mode === 'survival' ? 2400 : 1600;
      this.setMessage('区域清理完成，下一波准备中。', 1200);
    }

    this.nextLevelDelayMs -= deltaMs;
    if (this.nextLevelDelayMs <= 0) {
      this.level += 1;
      this.spawnLevel();
    }
  }

  performUpgrade(upgradeId) {
    this.syncActiveWeaponProgression();
    const result = applyUpgrade(this.progression, this.gems, upgradeId);
    if (!result.applied) {
      const feedback = result.reason === 'max-level' ? '当前武器已满级。' : '宝石不足，无法升级。';
      this.setMessage(feedback, 1200);
      this.refreshUpgradeOptions();
      this.ui.setUpgradeFeedback?.(feedback, 'error');
      return;
    }

    let feedback = '';

    if (upgradeId === 'weapon') {
      this.weaponLevels[this.activeWeaponId] = this.progression.weaponLevel;
      const evolution = tryEvolveWeapon(this.activeWeaponId, this.weaponLevels[this.activeWeaponId], this.catalysts);
      if (evolution) {
        this.weaponEvolutions[this.activeWeaponId] = evolution;
        feedback = `武器进化：${evolution.name}`;
        this.setMessage(feedback, 1800);
      } else {
        feedback = `${this.getWeaponDisplay().name} 升至 Lv.${this.weaponLevels[this.activeWeaponId]}`;
        this.setMessage(feedback, 1200);
      }
    } else {
      this.syncPlayerProgression(upgradeId);
      feedback = this.getUpgradeSuccessFeedback(upgradeId, result.upgrade);
      this.setMessage(feedback, 1200);
    }

    this.refreshUpgradeOptions();
    this.ui.setUpgradeFeedback?.(feedback, 'success');
  }

  refreshUpgradeOptions() {
    this.syncActiveWeaponProgression();
    this.ui.updateUpgradeOptions(this.gems, this.progression, this.getWeaponUpgradeState());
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
      return `${upgrade.label} 已升级：刀气命中范围 +${this.progression.bulletSizeBonus}px。`;
    }
    return `${upgrade.label} 已升级。`;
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

  getTheme() {
    return getThemeForLevel(this.level);
  }

  getWeaponDisplay() {
    const base = getWeaponStats(this.activeWeaponId, this.weaponLevels[this.activeWeaponId]);
    const evolution = this.weaponEvolutions[this.activeWeaponId];
    return evolution ? { ...base, name: evolution.name, color: evolution.color } : base;
  }

  getWeaponUpgradeState() {
    const currentLevel = this.weaponLevels[this.activeWeaponId];
    const nextLevel = Math.min(5, currentLevel + 1);
    const current = getWeaponStats(this.activeWeaponId, currentLevel);
    const next = currentLevel < 5 ? getWeaponStats(this.activeWeaponId, nextLevel) : null;
    const activeEvolution = this.weaponEvolutions[this.activeWeaponId] ?? null;
    const nextEvolution = !activeEvolution && next ? tryEvolveWeapon(this.activeWeaponId, next.level, this.catalysts) : null;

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
        projectileSpeed: current.projectileSpeed
      },
      next: next ? {
        level: next.level,
        damage: next.damage,
        projectileCount: next.projectileCount,
        cooldownMs: next.cooldownMs,
        projectileSpeed: next.projectileSpeed
      } : null,
      evolution: activeEvolution ?? nextEvolution,
      evolutionState: activeEvolution ? 'active' : nextEvolution ? 'ready' : 'locked'
    };
  }

  exportDiagnostics(download) {
    const snapshot = this.getSnapshot();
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

  getSnapshot() {
    return {
      mode: this.mode,
      state: this.state,
      level: this.level,
      score: this.score,
      theme: this.getTheme(),
      chapter: getChapterForLevel(this.level),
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
      gemsOnMap: this.gemsOnMap,
      boss: this.boss,
      particles: this.particles.particles,
      floaters: this.particles.floaters,
      message: this.message,
      messagePriorityMs: this.messagePriorityMs
    };
  }
}

export function getGemPickupAction(type) {
  return {
    ultimate: 'pickupUltimateGem',
    advanced: 'pickupAdvancedGem',
    shield: 'pickupShieldGem'
  }[type] ?? null;
}
