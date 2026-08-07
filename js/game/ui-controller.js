import { getUpgradeQuote, REGULAR_UPGRADE_IDS } from '../core/progression.js';
import { GEM_LABELS } from './narrative-data.js';
import { WEAPON_PRESENTATION_ORDER } from './weapon-presentation-data.js';

export class UIController {
  constructor() {
    this.refs = {};
    this.dismissedLootKeys = new Set();
    this.visibleLootKey = null;
    this.cacheRefs();
  }

  cacheRefs() {
    const ids = [
      'menu',
      'gameShell',
      'pauseMenu',
      'gameOverMenu',
      'finalePanel',
      'upgradePanel',
      'armoryPanel',
      'lootRevealPanel',
      'diagnostics',
      'timeBadge',
      'levelValue',
      'healthFill',
      'healthValue',
      'normalGems',
      'ultimateGems',
      'advancedGems',
      'shieldGems',
      'relicGems',
      'chapterValue',
      'protocolValue',
      'weaponValue',
      'comboValue',
      'openUpgradeBtn',
      'upgradeReadyCount',
      'threatValue',
      'threatFill',
      'messageLine',
      'finalStats',
      'finaleKicker',
      'finaleTitle',
      'finaleNarrative',
      'finaleStats',
      'finaleReward',
      'finaleTrialStatus',
      'enterHiddenTrialBtn',
      'finaleReturnBtn',
      'playerNameInput',
      'playerNameError',
      'menuMusicToggle',
      'pauseMusicToggle',
      'startLeaderboard',
      'startLeaderboardTitle',
      'startLeaderboardStatus',
      'leaderboardPane',
      'longTermPane',
      'showLeaderboardTab',
      'showChallengesTab',
      'weeklyLeaderboardBtn',
      'allTimeLeaderboardBtn',
      'longTermCoreCount',
      'longTermChallenges',
      'upgradeFeedback',
      'upgradeWallet',
      'upgradeDraftStatus',
      'upgradeOptions',
      'armorySummary',
      'armoryWeapons',
      'armoryLeaderboard',
      'armoryDiscoveries',
      'lootRevealRarity',
      'lootRevealTitle',
      'lootRevealBranch',
      'lootRevealLore',
      'lootRevealImage',
      'lootRevealArt',
      'lootRevealArtLabel'
    ];

    for (const id of ids) {
      this.refs[id] = document.getElementById(id);
    }
  }

  bind(actions) {
    this.refs.menu?.addEventListener('pointerdown', actions.activateAudio, { once: true });
    document.getElementById('startNormalBtn').addEventListener('click', () => this.requestStart('normal', actions.start));
    document.getElementById('startSurvivalBtn').addEventListener('click', () => this.requestStart('survival', actions.start));
    document.getElementById('resumeBtn').addEventListener('click', actions.resume);
    document.getElementById('restartBtn').addEventListener('click', actions.restart);
    document.getElementById('quitBtn').addEventListener('click', actions.quit);
    document.getElementById('gameOverRestartBtn').addEventListener('click', actions.quit);
    document.getElementById('enterHiddenTrialBtn').addEventListener('click', actions.enterHiddenTrial);
    document.getElementById('finaleReturnBtn').addEventListener('click', actions.finishFinale);
    document.getElementById('closeUpgradeBtn').addEventListener('click', actions.closeUpgrade);
    document.getElementById('openUpgradeBtn').addEventListener('click', actions.openUpgrade);
    document.getElementById('closeArmoryBtn').addEventListener('click', actions.closeArmory);
    document.getElementById('openArmoryBtn').addEventListener('click', actions.openArmory);
    document.getElementById('toggleCinematicBtn').addEventListener('click', actions.toggleCinematic);
    for (const id of ['menuMusicToggle', 'pauseMusicToggle']) {
      document.getElementById(id)?.addEventListener('change', (event) => {
        actions.setMusicEnabled?.(event.currentTarget.checked);
      });
    }
    document.getElementById('closeLootRevealBtn').addEventListener('click', () => {
      this.dismissLootReveal();
      actions.dismissLootReveal?.();
    });

    this.refs.upgradeOptions.addEventListener('click', (event) => {
      const button = event.target.closest('[data-upgrade]');
      if (button) {
        actions.upgrade(button.dataset.upgrade);
      }
    });

    this.refs.showLeaderboardTab?.addEventListener('click', () => this.showStartConsolePanel('leaderboard'));
    this.refs.showChallengesTab?.addEventListener('click', () => this.showStartConsolePanel('challenges'));
    this.refs.weeklyLeaderboardBtn?.addEventListener('click', () => actions.setLeaderboardBoard?.('weekly'));
    this.refs.allTimeLeaderboardBtn?.addEventListener('click', () => actions.setLeaderboardBoard?.('all_time'));
    this.refs.longTermChallenges?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-challenge-claim]');
      if (button) actions.claimLongTermChallenge?.(button.dataset.challengeClaim);
    });
    this.refs.armoryWeapons?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-resonance-weapon]');
      if (button) actions.investWeaponResonance?.(button.dataset.resonanceWeapon);
    });

    this.refs.playerNameInput?.addEventListener('input', () => this.updateStartGate());
    this.refs.playerNameInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.requestStart('normal', actions.start);
      }
    });
    for (const refName of ['startLeaderboard', 'armoryLeaderboard']) {
      this.refs[refName]?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-build-code]');
        if (button) {
          this.copyBuildCode(button.dataset.buildCode);
        }
      });
    }
    this.updateStartGate();
  }

  showMenu(visible) {
    this.refs.menu.classList.toggle('hidden', !visible);
    if (this.refs.gameShell) {
      this.refs.gameShell.dataset.menu = visible ? 'true' : 'false';
    }
    if (visible) {
      this.updateStartGate();
      this.refs.playerNameInput?.focus();
    }
  }

  showStartConsolePanel(panel) {
    const challenges = panel === 'challenges';
    this.refs.leaderboardPane?.classList.toggle('hidden', challenges);
    this.refs.longTermPane?.classList.toggle('hidden', !challenges);
    this.refs.showLeaderboardTab?.setAttribute('aria-selected', challenges ? 'false' : 'true');
    this.refs.showChallengesTab?.setAttribute('aria-selected', challenges ? 'true' : 'false');
  }

  showPause(visible) {
    this.refs.pauseMenu.classList.toggle('hidden', !visible);
  }

  showGameOver(visible, stats = '') {
    this.refs.gameOverMenu.classList.toggle('hidden', !visible);
    if (stats) this.refs.finalStats.textContent = stats;
  }

  showFinale(visible, view = null) {
    if (!this.refs.finalePanel) return;
    this.refs.finalePanel.classList.toggle('hidden', !visible);
    if (!visible || !view) return;

    this.refs.finalePanel.dataset.outcome = view.outcome ?? 'campaign';
    this.refs.finaleKicker.textContent = view.kicker ?? '战役完成';
    this.refs.finaleTitle.textContent = view.title ?? '时间重新流动';
    this.refs.finaleNarrative.textContent = (view.narrative ?? []).join('\n');
    this.refs.finaleStats.textContent = view.stats ?? '';
    this.refs.finaleReward.textContent = view.reward ?? '';
    this.refs.finaleTrialStatus.textContent = view.trial?.status ?? '';
    this.refs.enterHiddenTrialBtn.textContent = view.trial?.buttonLabel ?? '隐藏试炼未解锁';
    this.refs.enterHiddenTrialBtn.disabled = !view.trial?.available;
    this.refs.enterHiddenTrialBtn.hidden = view.outcome === 'hidden';
    this.refs.finaleReturnBtn.textContent = view.returnLabel ?? '返回榜单';
  }

  updateMusicEnabled(enabled) {
    for (const id of ['menuMusicToggle', 'pauseMusicToggle']) {
      if (this.refs[id]) this.refs[id].checked = Boolean(enabled);
    }
  }

  showUpgrade(visible) {
    this.refs.upgradePanel.classList.toggle('hidden', !visible);
    if (visible) {
      this.setUpgradeFeedback('选择一项强化，消耗对应晶体。', 'idle');
    }
  }

  updateUpgradeReadiness({ draftCharges = 0, forgeReady = false } = {}) {
    if (!this.refs.openUpgradeBtn || !this.refs.upgradeReadyCount) return;
    const ready = draftCharges > 0 && forgeReady
      ? 'both'
      : draftCharges > 0
        ? 'draft'
        : forgeReady ? 'forge' : 'idle';
    this.refs.openUpgradeBtn.dataset.ready = ready;
    this.refs.upgradeReadyCount.textContent = String(draftCharges);
    this.refs.upgradeReadyCount.hidden = draftCharges <= 0;
    this.refs.openUpgradeBtn.title = forgeReady
      ? `协议强化 ${draftCharges} 次，当前武器可锻造`
      : `协议强化 ${draftCharges} 次`;
  }

  showArmory(visible) {
    this.refs.armoryPanel.classList.toggle('hidden', !visible);
    if (visible) {
      this.refs.armoryPanel.scrollTop = 0;
    }
  }

  requestStart(mode, start) {
    const playerName = this.getPlayerName();
    if (!playerName) {
      this.refs.playerNameError.textContent = '输入名字后才能开始。';
      this.refs.playerNameError.dataset.state = 'error';
      this.refs.playerNameInput.focus();
      return;
    }

    this.refs.playerNameError.textContent = '登记完成，写入本地榜单。';
    this.refs.playerNameError.dataset.state = 'ready';
    start(mode, playerName);
  }

  getPlayerName() {
    return this.refs.playerNameInput?.value.replace(/\s+/g, ' ').trim().slice(0, 16) ?? '';
  }

  updateStartGate() {
    const hasName = this.getPlayerName().length > 0;
    for (const id of ['startNormalBtn', 'startSurvivalBtn']) {
      const button = document.getElementById(id);
      if (button) {
        button.disabled = !hasName;
      }
    }
    if (this.refs.playerNameError) {
      this.refs.playerNameError.textContent = hasName ? '名字会随本局成绩进入 Top10。' : '输入名字后才能开始。';
      this.refs.playerNameError.dataset.state = hasName ? 'ready' : 'idle';
    }
  }

  updateStartLeaderboard(entries = [], source = 'local', meta = null) {
    if (!this.refs.startLeaderboard) {
      return;
    }

    if (this.refs.startLeaderboardTitle) {
      this.refs.startLeaderboardTitle.textContent = source !== 'shared'
        ? '本地 Top10'
        : meta?.board === 'weekly'
          ? `${meta.challenge?.title ?? '本周挑战'} Top10`
          : meta?.board === 'all_time' ? '全球总榜 Top10' : '共享 Top10';
    }
    if (this.refs.startLeaderboardStatus) {
      this.refs.startLeaderboardStatus.textContent = source === 'shared' ? '公网在线' : '离线记录';
      this.refs.startLeaderboardStatus.dataset.source = source;
    }
    if (this.refs.weeklyLeaderboardBtn) {
      this.refs.weeklyLeaderboardBtn.setAttribute('aria-pressed', meta?.board === 'all_time' ? 'false' : 'true');
    }
    if (this.refs.allTimeLeaderboardBtn) {
      this.refs.allTimeLeaderboardBtn.setAttribute('aria-pressed', meta?.board === 'all_time' ? 'true' : 'false');
    }

    const topEntries = entries.slice(0, 10);
    this.refs.startLeaderboard.innerHTML = topEntries.length
      ? topEntries.map((entry, index) => renderStartLeaderboardEntry(entry, index, meta?.board)).join('')
      : '<p class="start-leaderboard-empty">暂无上榜记录。第一局会决定榜首。</p>';
  }

  updateLongTermChallenges(state) {
    if (!state || !this.refs.longTermChallenges) return;
    if (this.refs.longTermCoreCount) this.refs.longTermCoreCount.textContent = state.resonanceCores;
    this.refs.longTermChallenges.innerHTML = state.challenges.map(renderLongTermChallenge).join('');
  }

  async copyBuildCode(buildCode) {
    if (!buildCode) {
      return;
    }
    try {
      await globalThis.navigator?.clipboard?.writeText(buildCode);
      if (this.refs.startLeaderboardStatus) {
        this.refs.startLeaderboardStatus.textContent = `已复制 ${buildCode}`;
      }
    } catch {
      if (this.refs.startLeaderboardStatus) {
        this.refs.startLeaderboardStatus.textContent = buildCode;
      }
    }
  }

  setUpgradeFeedback(message, tone = 'info') {
    if (!this.refs.upgradeFeedback) {
      return;
    }

    this.refs.upgradeFeedback.textContent = message;
    this.refs.upgradeFeedback.dataset.tone = tone;
  }

  showDiagnostics(visible) {
    this.refs.diagnostics.classList.toggle('hidden', !visible);
  }

  updateHud(snapshot) {
    this.updateMusicEnabled(snapshot.audio?.musicEnabled !== false);
    const cinematic = Boolean(snapshot.presentation?.cinematic);
    this.refs.gameShell.dataset.cinematic = cinematic ? 'true' : 'false';
    this.refs.gameShell.dataset.mobileControls = snapshot.controls?.enabled ? 'true' : 'false';
    if (this.refs.toggleCinematicBtn) {
      this.refs.toggleCinematicBtn.textContent = cinematic
        ? '关闭录屏净屏（Shift+C）'
        : '开启录屏净屏（Shift+C）';
    }
    const healthRatio = Math.max(0, snapshot.player.health / snapshot.player.maxHealth);
    this.refs.levelValue.textContent = snapshot.levelLabel ?? snapshot.level;
    this.refs.healthFill.style.width = `${Math.round(healthRatio * 100)}%`;
    this.refs.healthValue.textContent = `${Math.ceil(snapshot.player.health)}/${snapshot.player.maxHealth}`;
    this.refs.normalGems.textContent = snapshot.gems.normal;
    this.refs.ultimateGems.textContent = snapshot.gems.ultimate;
    this.refs.advancedGems.textContent = snapshot.gems.advanced;
    this.refs.shieldGems.textContent = snapshot.gems.shield;
    this.refs.relicGems.textContent = snapshot.gems.relic ?? 0;
    this.refs.chapterValue.textContent = snapshot.chapter.shortName;
    this.refs.protocolValue.textContent = snapshot.chapter.protocol;
    this.refs.weaponValue.textContent = `${snapshot.weapon.name} Lv.${snapshot.weapon.level}`;
    this.refs.comboValue.textContent = `${snapshot.combo.count}x`;
    this.updateUpgradeReadiness(snapshot.upgradeReadiness);
    this.refs.threatValue.textContent = `${snapshot.threat.label} ${snapshot.threat.score.toFixed(1)}`;
    this.refs.threatFill.style.width = `${snapshot.threat.score * 10}%`;

    this.refs.timeBadge.textContent = snapshot.time.label;
    this.refs.timeBadge.dataset.state = snapshot.time.tone;
    this.refs.timeBadge.dataset.pressure = snapshot.time.pressure > 0 ? 'active' : 'idle';

    if (snapshot.messagePriorityMs > 0) {
      this.refs.messageLine.textContent = snapshot.message;
    } else if (snapshot.time.pressure > 0) {
      this.refs.messageLine.textContent = `静止压力 ${snapshot.time.pressure.toFixed(1)}：下一次移动会提高威胁。`;
    } else {
      this.refs.messageLine.textContent = snapshot.message;
    }

    this.updateLootReveal(snapshot.lootReveal);
  }

  updateLootReveal(reveal) {
    if (!reveal || !this.refs.lootRevealPanel) {
      return;
    }

    const key = `${reveal.weaponId}:${reveal.level}`;
    if (this.dismissedLootKeys.has(key) || this.visibleLootKey === key) {
      return;
    }

    this.visibleLootKey = key;
    this.refs.lootRevealPanel.style.setProperty('--branch-color', reveal.branchColor ?? '#5ee7ff');
    this.refs.lootRevealRarity.textContent = String(reveal.rarity ?? 'unknown').toUpperCase();
    this.refs.lootRevealTitle.textContent = reveal.title;
    this.refs.lootRevealBranch.textContent = `${reveal.branchName ?? '未知流派'} / 继承锻造等级 Lv.${reveal.level}`;
    this.refs.lootRevealLore.textContent = reveal.lore || reveal.unlockHint || '武器记录已写入图鉴。';
    if (this.refs.lootRevealImage) {
      this.refs.lootRevealImage.src = `assets/reveals/${reveal.weaponId}.png`;
      this.refs.lootRevealImage.hidden = false;
      this.refs.lootRevealImage.onerror = () => {
        this.refs.lootRevealImage.hidden = true;
        if (this.refs.lootRevealArt) this.refs.lootRevealArt.hidden = false;
      };
      if (this.refs.lootRevealArt) this.refs.lootRevealArt.hidden = true;
    }
    if (this.refs.lootRevealArt) {
      this.refs.lootRevealArt.dataset.art = reveal.artKey ?? 'unknown';
      this.refs.lootRevealArt.dataset.class = reveal.weaponClass ?? 'projectile';
    }
    if (this.refs.lootRevealArtLabel) {
      this.refs.lootRevealArtLabel.textContent = reveal.artLabel ?? reveal.branchName;
    }
    this.refs.lootRevealPanel.classList.remove('hidden');
  }

  dismissLootReveal() {
    if (this.visibleLootKey) {
      this.dismissedLootKeys.add(this.visibleLootKey);
    }
    this.visibleLootKey = null;
    this.refs.lootRevealPanel?.classList.add('hidden');
  }

  updateUpgradeOptions(gems, progression, weaponUpgrade = null, draft = null) {
    const draftOptions = draft?.options?.length ? draft.options : REGULAR_UPGRADE_IDS;
    const draftCharges = Number.isFinite(draft?.charges) ? draft.charges : 1;
    const quotes = draftOptions
      .map((upgradeId) => getUpgradeQuote(progression, gems, upgradeId))
      .filter(Boolean);
    const weaponCard = weaponUpgrade ? renderWeaponUpgradeCard(gems, weaponUpgrade) : '';
    const regularOptions = quotes.map((quote) => {
      const enabled = draftCharges > 0 && quote.affordable;
      const shortfall = draftCharges <= 0
        ? '<strong>等待清关机会</strong>'
        : quote.capped
          ? '<strong>已达上限</strong>'
          : quote.missing > 0
            ? `<strong>还差 ${quote.missing}</strong>`
            : '<strong>材料充足</strong>';
      return `
        <button class="upgrade-option" data-upgrade="${quote.id}" data-material-ready="${quote.affordable ? 'true' : 'false'}" data-affordable="${enabled ? 'true' : 'false'}" ${enabled ? '' : 'disabled'}>
          <span>
            <strong>${quote.label} · Lv.${quote.level}${quote.capped ? ' MAX' : ''}</strong>
            <small>${escapeHtml(quote.currentValue)}${quote.nextValue ? ` → ${escapeHtml(quote.nextValue)}` : ''}</small>
            <small class="source-hint">${escapeHtml(quote.sourceHint)}</small>
          </span>
          <span class="cost">
            <small>${gemLabel(quote.gemType)}</small>
            <b>${quote.held} / ${quote.cost}</b>
            ${shortfall}
          </span>
        </button>
      `;
    }).join('');

    if (this.refs.upgradeWallet) {
      this.refs.upgradeWallet.innerHTML = renderUpgradeWallet(quotes, weaponUpgrade?.forgeQuote);
    }
    if (this.refs.upgradeDraftStatus) {
      this.refs.upgradeDraftStatus.textContent = draftCharges > 0
        ? `协议强化机会 ${draftCharges} 次 · 本轮从三项中选择一项`
        : '协议强化机会 0 次 · 清理下一关后刷新三项选择';
    }
    this.refs.upgradeOptions.innerHTML = `${weaponCard}${regularOptions}`;
  }

  updateArmory(armory) {
    if (!armory || !this.refs.armoryPanel || this.refs.armoryPanel.classList.contains('hidden')) {
      return;
    }

    this.refs.armorySummary.innerHTML = `
      <span><strong>${armory.unlockedCount}/${armory.totalCount}</strong><small>已解锁</small></span>
      <span><strong>${armory.relics}</strong><small>遗物密钥</small></span>
      <span><strong>${armory.perfectDodges}</strong><small>完美闪避</small></span>
      <span><strong>${armory.buildHeat ?? 0}</strong><small>构筑热度</small></span>
      <span><strong>${armory.longTerm?.resonanceCores ?? 0}</strong><small>可分配共鸣核</small></span>
      <span><strong>${armory.rift.progress}/${armory.rift.requiredRelics}</strong><small>${escapeHtml(armory.rift.label)}</small></span>
    `;

    this.refs.armoryWeapons.innerHTML = armory.weapons.map(renderArmoryWeapon).join('');
    this.refs.armoryLeaderboard.innerHTML = armory.leaderboard.map(renderLeaderboardEntry).join('');
    this.refs.armoryDiscoveries.innerHTML = armory.discoveries.length
      ? armory.discoveries.slice(-4).reverse().map((entry) => `
        <p><strong>Lv.${entry.level}</strong>${escapeHtml(entry.discovery)}</p>
      `).join('')
      : '<p>暂无隐藏信号。</p>';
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
  return GEM_LABELS[type] ?? type;
}

function renderWeaponUpgradeCard(gems, weapon) {
  const nextLevel = weapon.next ? `Lv.${weapon.level} → Lv.${weapon.next.level}` : `Lv.${weapon.level}`;
  const evolutionLine = getEvolutionLine(weapon);
  const branchColor = escapeHtml(weapon.branchColor ?? '#49a7ff');
  const actionReady = isWeaponCardReady(gems, weapon);
  const actionLabel = weapon.masteryState === 'ready'
    ? actionReady ? '可选择终局专精' : '专精材料不足'
    : weapon.evolutionState === 'ready'
      ? actionReady ? '可进化' : '进化材料不足'
      : actionReady ? '可锻造' : '锻造准备中';

  return `
    <div class="weapon-upgrade-card weapon-branch-card" data-material-ready="${weapon.forgeQuote?.affordable ? 'true' : 'false'}" data-ready="${actionReady ? 'true' : 'false'}" style="--branch-color: ${branchColor}">
      <span class="weapon-upgrade-main">
        <small>当前流派：${escapeHtml(weapon.branchName ?? weapon.name)}</small>
        <strong>${escapeHtml(weapon.name)} ${nextLevel}</strong>
        <small>${getWeaponStatLine(weapon)}</small>
        <small>${getWeaponRoleLine(weapon.current)}</small>
        <small>${escapeHtml(evolutionLine)}</small>
      </span>
      <span class="weapon-upgrade-action">
        <span class="weapon-action-status" data-ready="${actionReady ? 'true' : 'false'}">${actionLabel}</span>
        <strong>${GEM_LABELS.ultimate} ${weapon.forgeQuote?.held ?? 0} / ${weapon.forgeQuote?.cost ?? 0}</strong>
        <span class="branch-rule">重复武器棱核转化为 1 枚${GEM_LABELS.ultimate}</span>
        <span class="branch-rule">${escapeHtml(getCatalystLine(weapon))}</span>
        ${renderWeaponRouteChoices(weapon, gems)}
      </span>
    </div>
  `;
}

function renderWeaponRouteChoices(weapon, gems) {
  if (weapon.evolutionState === 'active') {
    if (weapon.masteryState === 'active') {
      return `<span class="branch-rule">最终专精：${escapeHtml(weapon.mastery.name)} / 已锁定</span>`;
    }

    return `
      <span class="branch-rule mastery-warning">最终专精不可逆</span>
      ${weapon.masteries.map((mastery) => `
        <button class="weapon-route-button mastery-button" data-ready="${(gems.advanced ?? 0) >= mastery.cost ? 'true' : 'false'}" data-upgrade="mastery:${escapeHtml(mastery.id)}" ${(gems.advanced ?? 0) >= mastery.cost ? '' : 'disabled'}>
          <span>${escapeHtml(mastery.name)} · ${GEM_LABELS.advanced} ${gems.advanced ?? 0} / ${mastery.cost}</span>
          <small>${escapeHtml(mastery.tradeoff?.summary ?? mastery.summary)}</small>
        </button>
      `).join('')}
    `;
  }

  if (weapon.evolutionState === 'locked' && weapon.next?.level === weapon.maxLevel) {
    const quote = weapon.forgeQuote;
    const enabled = Boolean(quote?.affordable);
    return `
      <button class="weapon-route-button" data-ready="${enabled ? 'true' : 'false'}" data-upgrade="weapon" ${enabled ? '' : 'disabled'}>
        锻造至 Lv.${weapon.maxLevel} · ${GEM_LABELS.ultimate} ${quote?.held ?? 0} / ${quote?.cost ?? 0}
        <small>${quote?.missing ? `还差 ${quote.missing} · ` : ''}${escapeHtml(getCatalystLine(weapon))}</small>
      </button>
    `;
  }

  if (weapon.evolutionState === 'locked' && !weapon.next) {
    return `<span class="branch-rule">已满级，等待${escapeHtml(formatCatalyst(weapon.catalyst?.id))}后选择进化</span>`;
  }

  if (!weapon.next && weapon.evolutionState !== 'ready') {
    return `<span class="branch-rule">已满级</span>`;
  }

  if (weapon.next && (weapon.next.level < weapon.maxLevel || !weapon.routes?.length)) {
    const quote = weapon.forgeQuote;
    const enabled = quote?.affordable;
    return `
      <button class="weapon-route-button primary-forge-action" data-ready="${enabled ? 'true' : 'false'}" data-upgrade="weapon" ${enabled ? '' : 'disabled'}>
        ${enabled ? `立即锻造 Lv.${weapon.level} → Lv.${weapon.next.level}` : `锻造至 Lv.${weapon.next.level}`} · ${GEM_LABELS.ultimate} ${quote?.held ?? 0} / ${quote?.cost ?? 0}
        <small>${quote?.missing ? `还差 ${quote.missing} · ` : ''}${escapeHtml(quote?.sourceHint ?? '')}</small>
      </button>
    `;
  }

  const requiresLevelCost = weapon.level < weapon.maxLevel;
  const enabled = requiresLevelCost ? weapon.forgeQuote?.affordable : weapon.catalyst?.owned;
  return weapon.routes.map((route) => `
    <button class="weapon-route-button" data-ready="${enabled ? 'true' : 'false'}" data-upgrade="weapon:${escapeHtml(route.id)}" ${enabled ? '' : 'disabled'}>
      <span>${escapeHtml(route.name)}</span>
      <small>${escapeHtml(route.tradeoff?.summary ?? route.summary)}</small>
      <small>${requiresLevelCost
        ? `${GEM_LABELS.ultimate} ${weapon.forgeQuote?.held ?? 0} / ${weapon.forgeQuote?.cost ?? 0}`
        : `${getCatalystLine(weapon)} · 进化不重复收费`}</small>
    </button>
  `).join('');
}

function isWeaponCardReady(gems, weapon) {
  if (weapon.masteryState === 'ready') {
    return weapon.masteries.some((mastery) => (gems.advanced ?? 0) >= mastery.cost);
  }
  if (weapon.evolutionState === 'ready') {
    return weapon.level >= weapon.maxLevel || Boolean(weapon.forgeQuote?.affordable);
  }
  return Boolean(weapon.next && weapon.forgeQuote?.affordable);
}

function renderArmoryWeapon(weapon) {
  const routes = weapon.routes.map((route) => `
    <span class="route-chip" data-active="${route.active ? 'true' : 'false'}">
      ${escapeHtml(route.name)}<small>${escapeHtml(route.path)}</small>
    </span>
  `).join('');
  const mastery = weapon.masteryName
    ? `<span class="route-chip mastery-chip" data-active="true">${escapeHtml(weapon.masteryName)}<small>专精</small></span>`
    : '';

  const statLine = weapon.unlocked
    ? `伤害 ${weapon.damage} / 弹数 ${weapon.projectileCount} / 冷却 ${weapon.cooldownMs}ms / 输出 ${weapon.estimatedDps}/秒 / 贯穿 ${weapon.pierce}`
    : escapeHtml(weapon.unlockHint);
  const iconIndex = Math.max(0, WEAPON_PRESENTATION_ORDER.indexOf(weapon.id));
  const iconX = -(iconIndex % 5) * 64;
  const iconY = -Math.floor(iconIndex / 5) * 64;
  const resonance = weapon.resonanceInvestment;
  const resonanceAction = weapon.unlocked && resonance ? `
    <div class="weapon-resonance" data-maxed="${resonance.maxed ? 'true' : 'false'}">
      <span>
        <strong>共鸣 ${resonance.effectivePoints}/10</strong>
        <small>伤害 +${formatPercent(resonance.bonuses.damagePercent)}% / 冷却 -${formatPercent(resonance.bonuses.cooldownPercent)}%</small>
      </span>
      <button type="button" data-resonance-weapon="${escapeHtml(weapon.id)}" ${resonance.canInvest ? '' : 'disabled'}>
        ${resonance.maxed ? '已满共鸣' : `注入 · ${resonance.cost} 核`}
      </button>
    </div>
  ` : '';

  return `
    <article class="armory-weapon" data-unlocked="${weapon.unlocked ? 'true' : 'false'}" data-rarity="${escapeHtml(weapon.rarity)}" style="--branch-color: ${escapeHtml(weapon.branchColor)}">
      <div class="weapon-card-stage" aria-hidden="true">
        <div class="weapon-icon-sprite" style="--icon-x: ${iconX}px; --icon-y: ${iconY}px"></div>
        <small>${escapeHtml(weapon.artLabel)}</small>
      </div>
      <div class="armory-weapon-copy">
        <div class="armory-weapon-head">
          <span>
            <small>${escapeHtml(weapon.rarity.toUpperCase())} · ${escapeHtml(weapon.branchName)}</small>
            <strong>${escapeHtml(weapon.displayName)}${weapon.active ? ' / 装备中' : ''}</strong>
          </span>
          <b>Lv.${weapon.level}${weapon.unlocked ? ` · 共鸣 ${weapon.resonance}` : ''}</b>
        </div>
        <p>${statLine}</p>
        <p>${escapeHtml(weapon.lore)}</p>
        <div class="route-list">${routes}${mastery}</div>
        ${resonanceAction}
      </div>
    </article>
  `;
}

function renderLeaderboardEntry(entry, index) {
  const buildCode = entry.buildCode
    ? `<button class="build-code" type="button" data-build-code="${escapeHtml(entry.buildCode)}" title="复制构筑码">${escapeHtml(entry.buildCode)}</button>`
    : '';
  return `
    <div class="leaderboard-entry">
      <span>${index + 1}</span>
      <strong>${escapeHtml(entry.name)}</strong>
      <small>${escapeHtml(entry.build)}</small>
      <b>${entry.score}</b>
      ${buildCode}
    </div>
  `;
}

function renderStartLeaderboardEntry(entry, index, board = 'all_time') {
  const modeLabel = entry.mode === 'survival' ? '生存' : '普通';
  const displayScore = board === 'weekly' ? entry.rankScore ?? entry.score : entry.score;
  const buildCode = entry.buildCode
    ? `<button class="build-code" type="button" data-build-code="${escapeHtml(entry.buildCode)}" title="复制构筑码">${escapeHtml(entry.buildCode)}</button>`
    : '';
  return `
    <div class="start-rank-entry" data-rank="${index + 1}">
      <span>${index + 1}</span>
      <strong>${escapeHtml(entry.name)}</strong>
      <b>${displayScore}</b>
      <small>${board === 'weekly' ? `原始 ${entry.score} / ` : ''}Lv.${entry.level ?? 1} / ${entry.maxCombo ?? 0} 连击 / ${modeLabel}</small>
      <small class="rank-build">${escapeHtml(entry.build ?? '未记录构筑')}</small>
      ${buildCode}
    </div>
  `;
}

function renderLongTermChallenge(challenge) {
  const state = challenge.claimed ? 'claimed' : challenge.claimable ? 'claimable' : challenge.complete ? 'complete' : 'progress';
  const action = challenge.claimed
    ? '<span class="challenge-claimed">已领取</span>'
    : challenge.claimable
      ? `<button type="button" data-challenge-claim="${escapeHtml(challenge.id)}">领取 ${challenge.reward} 核</button>`
      : `<span>${challenge.current}/${challenge.target}</span>`;
  return `
    <article class="long-term-challenge" data-state="${state}">
      <div>
        <strong>${escapeHtml(challenge.name)}</strong>
        <small>${escapeHtml(challenge.summary)}</small>
      </div>
      <div class="challenge-progress" aria-label="进度 ${challenge.current}/${challenge.target}">
        <span style="--challenge-progress: ${Math.round(challenge.progress * 100)}%"></span>
      </div>
      ${action}
    </article>
  `;
}

function formatPercent(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function getWeaponStatLine(weapon) {
  if (!weapon.next) {
    return `伤害 ${weapon.current.damage} / 弹数 ${weapon.current.projectileCount} / 冷却 ${weapon.current.cooldownMs}ms / 理论输出 ${weapon.current.estimatedDps}/秒`;
  }

  return [
    `伤害 ${weapon.current.damage}→${weapon.next.damage}`,
    `弹数 ${weapon.current.projectileCount}→${weapon.next.projectileCount}`,
    `冷却 ${weapon.current.cooldownMs}→${weapon.next.cooldownMs}ms`,
    `理论输出 ${weapon.current.estimatedDps}→${weapon.next.estimatedDps}/秒`
  ].join(' / ');
}

function getWeaponRoleLine(stats) {
  return `刃幅 ${stats.projectileSize}px / 贯穿 ${stats.pierce} / 单轮总伤 ${stats.damage * stats.projectileCount}`;
}

function getCatalystLine(weapon) {
  if (!weapon.catalyst?.id) return '无需协议催化剂';
  return `${formatCatalyst(weapon.catalyst.id)}：${weapon.catalyst.owned ? '已获得' : '未获得，Boss 战后解锁'}`;
}

function formatCatalyst(id) {
  return {
    attack_core: '强攻协议密钥',
    speed_core: '迅捷协议密钥',
    precision_core: '精准协议密钥',
    magnet_core: '引力协议密钥'
  }[id] ?? id;
}

function renderUpgradeWallet(quotes, weaponQuote) {
  const grouped = new Map();
  for (const quote of [...quotes, weaponQuote].filter(Boolean)) {
    const current = grouped.get(quote.gemType);
    if (!current || quote.cost < current.cost) {
      grouped.set(quote.gemType, quote);
    }
  }

  return [...grouped.values()].map((quote) => `
    <span data-ready="${quote.affordable ? 'true' : 'false'}">
      <small>${gemLabel(quote.gemType)} · 最低需求</small>
      <strong>${quote.held} / ${quote.cost}</strong>
    </span>
  `).join('');
}

function getEvolutionLine(weapon) {
  if (!weapon.evolution) {
    return 'Lv.5 后根据协议密钥解锁形态';
  }

  if (weapon.evolutionState === 'active') {
    return weapon.mastery
      ? `已进化：${weapon.evolution.name} / 最终专精：${weapon.mastery.name}`
      : `已进化：${weapon.evolution.name} / 可选择最终专精`;
  }

  return `本次满级进化：${weapon.evolution.name}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}
