import { UPGRADE_DEFINITIONS } from '../core/progression.js';

export class UIController {
  constructor() {
    this.refs = {};
    this.cacheRefs();
  }

  cacheRefs() {
    const ids = [
      'menu',
      'pauseMenu',
      'gameOverMenu',
      'upgradePanel',
      'diagnostics',
      'timeBadge',
      'levelValue',
      'healthFill',
      'healthValue',
      'normalGems',
      'ultimateGems',
      'advancedGems',
      'shieldGems',
      'weaponValue',
      'comboValue',
      'threatValue',
      'threatFill',
      'messageLine',
      'finalStats',
      'upgradeOptions'
    ];

    for (const id of ids) {
      this.refs[id] = document.getElementById(id);
    }
  }

  bind(actions) {
    document.getElementById('startNormalBtn').addEventListener('click', () => actions.start('normal'));
    document.getElementById('startSurvivalBtn').addEventListener('click', () => actions.start('survival'));
    document.getElementById('resumeBtn').addEventListener('click', actions.resume);
    document.getElementById('restartBtn').addEventListener('click', actions.restart);
    document.getElementById('quitBtn').addEventListener('click', actions.quit);
    document.getElementById('gameOverRestartBtn').addEventListener('click', actions.restart);
    document.getElementById('closeUpgradeBtn').addEventListener('click', actions.closeUpgrade);
    document.getElementById('openUpgradeBtn').addEventListener('click', actions.openUpgrade);

    this.refs.upgradeOptions.addEventListener('click', (event) => {
      const button = event.target.closest('[data-upgrade]');
      if (button) {
        actions.upgrade(button.dataset.upgrade);
      }
    });
  }

  showMenu(visible) {
    this.refs.menu.classList.toggle('hidden', !visible);
  }

  showPause(visible) {
    this.refs.pauseMenu.classList.toggle('hidden', !visible);
  }

  showGameOver(visible, stats = '') {
    this.refs.gameOverMenu.classList.toggle('hidden', !visible);
    if (stats) this.refs.finalStats.textContent = stats;
  }

  showUpgrade(visible) {
    this.refs.upgradePanel.classList.toggle('hidden', !visible);
  }

  showDiagnostics(visible) {
    this.refs.diagnostics.classList.toggle('hidden', !visible);
  }

  updateHud(snapshot) {
    const healthRatio = Math.max(0, snapshot.player.health / snapshot.player.maxHealth);
    this.refs.levelValue.textContent = snapshot.level;
    this.refs.healthFill.style.width = `${Math.round(healthRatio * 100)}%`;
    this.refs.healthValue.textContent = `${Math.ceil(snapshot.player.health)}/${snapshot.player.maxHealth}`;
    this.refs.normalGems.textContent = snapshot.gems.normal;
    this.refs.ultimateGems.textContent = snapshot.gems.ultimate;
    this.refs.advancedGems.textContent = snapshot.gems.advanced;
    this.refs.shieldGems.textContent = snapshot.gems.shield;
    this.refs.weaponValue.textContent = `${snapshot.weapon.name} Lv.${snapshot.weapon.level}`;
    this.refs.comboValue.textContent = `${snapshot.combo.count}x`;
    this.refs.threatValue.textContent = `${snapshot.threat.label} ${snapshot.threat.score.toFixed(1)}`;
    this.refs.threatFill.style.width = `${snapshot.threat.score * 10}%`;

    this.refs.timeBadge.textContent = snapshot.time.label;
    this.refs.timeBadge.dataset.state = snapshot.time.tone;
    this.refs.timeBadge.dataset.pressure = snapshot.time.pressure > 0 ? 'active' : 'idle';

    if (snapshot.time.pressure > 0) {
      this.refs.messageLine.textContent = `静止压力 ${snapshot.time.pressure.toFixed(1)}：下一次移动会提高威胁。`;
    } else {
      this.refs.messageLine.textContent = snapshot.message;
    }
  }

  updateUpgradeOptions(gems, progression) {
    this.refs.upgradeOptions.innerHTML = Object.entries(UPGRADE_DEFINITIONS).map(([id, upgrade]) => {
      const affordable = (gems[upgrade.gemType] ?? 0) >= upgrade.cost;
      const value = getUpgradeValue(id, progression);
      return `
        <button class="upgrade-option" data-upgrade="${id}" ${affordable ? '' : 'disabled'}>
          <span>
            <strong>${upgrade.label}</strong>
            <small>${value}</small>
          </span>
          <span class="cost">${gemLabel(upgrade.gemType)} x${upgrade.cost}</span>
        </button>
      `;
    }).join('');
  }

  updateDiagnostics(snapshot, fps) {
    this.refs.diagnostics.textContent = [
      `FPS: ${fps.toFixed(0)}`,
      `WorldTime: ${(snapshot.worldTimeMs / 1000).toFixed(1)}s`,
      `Enemies: ${snapshot.enemies.length}`,
      `Player bullets: ${snapshot.playerProjectiles.length}`,
      `Enemy bullets: ${snapshot.enemyProjectiles.length}`,
      `Particles: ${snapshot.particles.length}`,
      `Mode: ${snapshot.mode}`
    ].join('\n');
  }
}

function gemLabel(type) {
  return {
    normal: '普通宝石',
    ultimate: '终极宝石',
    advanced: '高级宝石',
    shield: '护盾宝石'
  }[type] ?? type;
}

function getUpgradeValue(id, progression) {
  if (id === 'speed') return `当前 ${Math.round(progression.speed)} px/s`;
  if (id === 'bulletSize') return `加成 +${progression.bulletSizeBonus}`;
  if (id === 'weapon') return `当前 Lv.${progression.weaponLevel}`;
  if (id === 'shootingSpeed') return `间隔 ${progression.shootCooldownMs}ms`;
  if (id === 'health') return `上限 ${progression.maxHealth}`;
  if (id === 'shield') return `充能 ${progression.shieldCharges}`;
  return '';
}
