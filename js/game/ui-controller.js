import { getUpgradeQuote, REGULAR_UPGRADE_IDS } from '../core/progression.js';
import { renderUpgradeContent, regularUpgradePresentation, weaponActionState, weaponBenefitLines } from './upgrade-view.js';
import { WEAPON_PRESENTATION_ORDER } from './weapon-presentation-data.js';
import { VISUAL_SETTING_KEYS } from './visual-settings.js';
import { ModalFocus } from './modal-focus.js';
import { KEEPSAKES } from './keepsakes.js';
import { SHARDS } from './timebreak.js';
import { guardianSignatureActive, QUICK_GUARDIANS } from './quick-run-system.js';
import { saveQuickCard } from './quick-card.js';
import { parseRoll } from './quick-rush.js';
import { QuickReplay, bindInvitation, bindReplay } from './quick-replay.js';

const REALMS = ['月影林庭', '沉星水殿', '熔火工坊', '终时星台'];

export class UIController {
  constructor() {
    this.refs = Object.create(null);
    this.dismissedLootKeys = new Set();
    this.visibleLootKey = null;
    this.cacheRefs();
    this.touchScreen = globalThis.matchMedia?.('(any-pointer: coarse)');
    this.wideScreen = globalThis.matchMedia?.('(orientation: landscape) and (min-width: 480px) and (max-height: 560px)');
    this.modalFocus = new ModalFocus(this.refs.gameShell, this.refs.gameCanvas);
    this.modalDismiss = {};
    this.markupCache = new WeakMap();
    this.dailyShareSequence = 0;
    this.buildCodeCopySequence = 0;
    this.resultFormId = null;
    this.publicNameDraft = '';
    this.previewedBuildCode = null;
    this.upgradeSection = 'character';
    this.upgradeView = null;
    this.pendingMastery = null;
    this.upgradeAttempt = null;
  }

  cacheRefs() {
    for (const el of document.querySelectorAll('[id]')) this.refs[el.id] = el;
  }

  get wideTouch() {
    return this.turned || (this.touchScreen?.matches && this.wideScreen?.matches);
  }

  bind(actions) {
    // Phone rotation can be locked by the OS or the in-app browser.
    const buttons = this.touchScreen && this.refs.gameShell.querySelectorAll('.turn-screen');
    if (buttons?.length) {
      const turn = enabled => {
        this.turned = enabled;
        document.body.toggleAttribute('data-turned', enabled);
        for (const button of buttons) button.textContent = enabled ? '恢复竖屏' : '切换横屏';
      };
      for (const button of buttons) button.addEventListener('click', () => turn(!this.turned));
      globalThis.matchMedia('(orientation: landscape)').addEventListener('change', () => turn(false));
    }
    this.modalDismiss = {
      testConsole: actions.closeTestConsole,
      pauseMenu: actions.resume, upgradePanel: actions.closeUpgrade, armoryPanel: actions.closeArmory,
      gameOverMenu: actions.quit, finalePanel: actions.finishFinale,
      lootRevealPanel: () => { this.dismissLootReveal(); actions.dismissLootReveal?.(); }
    };
    this.refs.startQuickBtn?.addEventListener('click', () => this.requestStart('quick', actions.start));
    if (this.refs.playRoll && globalThis.location) {
      const refresh = () => { this.refs.playRoll.hidden = !parseRoll(location.hash); };
      refresh();
      globalThis.addEventListener?.('hashchange', refresh);
      this.refs.playRoll.onclick = () => this.requestStart('quick', (mode, name) => actions.start(mode, name, { roll: location.hash }));
    }
    for (const id of ['menuTestCodeBtn', 'pauseTestCodeBtn']) this.refs[id]?.addEventListener('click', actions.openTestConsole);
    this.refs.closeTestConsole?.addEventListener('click', actions.closeTestConsole);
    this.refs.testCodeInput?.addEventListener('compositionstart', () => { this.testCodeComposing = true; });
    this.refs.testCodeInput?.addEventListener('compositionend', () => { this.testCodeComposing = false; });
    this.refs.testCodeForm?.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.repeat || event.isComposing || this.testCodeComposing)) event.preventDefault();
    });
    this.refs.testCodeForm?.addEventListener('submit', async event => {
      event.preventDefault();
      if (this.testCodeComposing || this.refs.testCodeSubmit.disabled) return;
      const accepted = await actions.submitTestCode?.(this.refs.testCodeInput.value);
      if (accepted) this.refs.testCodeInput.value = '';
    });
    this.refs.keepsakeSelect?.addEventListener('change', event => actions.selectKeepsake?.(event.currentTarget.value));
    this.refs.retryKeepsakesBtn?.addEventListener('click', () => actions.retryKeepsakes?.());
    this.refs.experienceConsent?.addEventListener('change', event => actions.setExperienceConsent?.(event.currentTarget.checked));
    for (const id of ['experienceRetryBtn', 'experienceFeedbackRetry']) this.refs[id]?.addEventListener('click', () => actions.retryExperience?.());
    this.refs.experienceFeedbackForm?.addEventListener('submit', event => {
      event.preventDefault();
      const relaxed = this.refs.experienceRelaxed.value === '' ? null : Number(this.refs.experienceRelaxed.value);
      const understood = this.refs.experienceUnderstoodField.hidden || this.refs.experienceUnderstood.value === ''
        ? null : Number(this.refs.experienceUnderstood.value);
      if (relaxed === null && understood === null) {
        setText(this.refs.experienceFeedbackStatus, '可以任选一项回答，也可以直接再来一局。');
        return;
      }
      actions.sendExperienceFeedback?.({ relaxed, understood });
    });
    this.refs.startDailyBtn?.addEventListener('click', () => this.requestStart('quick', (_mode, name) => actions.startDaily?.(name)));
    this.refs.copyDailyLinkBtn?.addEventListener('click', () => this.shareDailyChallenge(actions.shareDaily, false));
    this.refs.resultShareDailyBtn?.addEventListener('click', () => this.shareDailyChallenge(actions.shareDaily, true));
    this.refs.previewBuildShareBtn?.addEventListener('click', () => {
      const result = actions.previewBuildShare?.(this.refs.buildShareInput.value) ?? { ok: false, error: '构筑导入不可用' };
      this.previewedBuildCode = result.ok ? this.refs.buildShareInput.value : null;
      this.refs.startImportedBuildBtn.disabled = !result.ok;
      this.refs.buildShareStatus.textContent = result.ok ? result.label : `无法导入：${result.error}`;
    });
    this.refs.buildShareInput?.addEventListener('input', () => {
      this.previewedBuildCode = null;
      this.refs.startImportedBuildBtn.disabled = true;
      this.refs.buildShareStatus.textContent = '内容已修改，请重新校验。';
    });
    this.refs.startImportedBuildBtn?.addEventListener('click', () => {
      if (this.previewedBuildCode === this.refs.buildShareInput.value) {
        actions.startImportedBuild?.(this.previewedBuildCode);
      }
    });
    this.refs.copyArmoryBuildShareBtn?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.refs.armoryBuildShareCode.value);
        this.refs.armoryBuildShareStatus.textContent = '构筑码已复制，可以发给朋友导入试玩。';
      } catch {
        this.refs.armoryBuildShareCode.focus();
        this.refs.armoryBuildShareCode.select();
        this.refs.armoryBuildShareStatus.textContent = '自动复制失败，已选中构筑码，请手动复制。';
      }
    });
    document.getElementById('replayTutorialBtn')?.addEventListener('click', actions.replayTutorial);
    document.getElementById('skipTutorialBtn')?.addEventListener('click', actions.skipTutorial);
    document.getElementById('quickChoiceQuitBtn')?.addEventListener('click', actions.quit);
    this.refs.quickChoices?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-quick-upgrade]');
      if (button) actions.chooseQuickUpgrade?.(button.dataset.quickUpgrade);
    });
    this.refs.timeRelicChoices?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-time-relic]');
      if (button) actions.chooseTimeRelic?.(button.dataset.timeRelic);
    });
    this.refs.menu?.addEventListener('pointerdown', (event) => {
      if (!event.target.closest?.('.entry-demo')) actions.activateAudio?.();
    }, { once: true });
    // Capture also receives <source> failures. A successful fallback source clears the notice.
    this.refs.entryDemo?.addEventListener('error', () => {
      setText(this.refs.entryDemoStatus, '演示暂时无法播放，仍可直接开始。停住观察，向侧面让开，再开火反击。');
    }, { capture: true });
    this.refs.entryDemo?.addEventListener('loadeddata', () => {
      setText(this.refs.entryDemoStatus, '实机画面 · 脚本操作 · 点击播放，无声音');
    });
    document.getElementById('startNormalBtn').addEventListener('click', () => this.requestStart('normal', actions.start));
    document.getElementById('startSurvivalBtn').addEventListener('click', () => this.requestStart('survival', actions.start));
    this.refs.continueCampaignBtn?.addEventListener('click', actions.continueCampaign);
    this.refs.retryCampaignSaveBtn?.addEventListener('click', actions.retryCampaignSave);
    this.refs.menuRetryCampaignSaveBtn?.addEventListener('click', actions.retryCampaignSave);
    document.getElementById('resumeBtn').addEventListener('click', actions.resume);
    this.refs.pauseUpgradeBtn?.addEventListener('click', actions.pauseUpgrade);
    this.refs.pauseArmoryBtn?.addEventListener('click', actions.pauseArmory);
    this.refs.pauseAdjustBtn?.addEventListener('click', () => {
      const expanded = this.refs.pauseAdjustBtn.getAttribute('aria-expanded') === 'true';
      this.refs.pauseAdjustBtn.setAttribute('aria-expanded', String(!expanded));
      setText(this.refs.pauseAdjustBtn, expanded ? '操作设置' : '本局详情');
    });
    document.getElementById('restartBtn').addEventListener('click', actions.restart);
    document.getElementById('quitBtn').addEventListener('click', actions.quit);
    document.getElementById('gameOverRestartBtn').addEventListener('click', actions.restart);
    this.refs.gameOverCampaignBtn?.addEventListener('click', () => this.requestStart('normal', actions.start));
    document.getElementById('gameOverQuitBtn')?.addEventListener('click', actions.quit);
    for (const prefix of ['result', 'menuResult']) {
      const form = this.refs[`${prefix}UploadForm`];
      form?.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!form.hidden) actions.confirmLeaderboardSubmission?.({ resultId: this.resultFormId, name: this.publicNameDraft });
      });
      this.refs[`${prefix}PublicName`]?.addEventListener('input', (event) => {
        this.publicNameDraft = event.currentTarget.value;
        for (const other of ['result', 'menuResult']) {
          const input = this.refs[`${other}PublicName`];
          if (input) setValue(input, 'value', this.publicNameDraft);
        }
      });
      this.refs[`${prefix}RetryUploadBtn`]?.addEventListener('click', () => actions.retryLeaderboardSubmission?.(this.resultFormId));
      this.refs[`${prefix}RetryLocalBtn`]?.addEventListener('click', actions.retryLocalResultSave);
    }
    document.getElementById('enterHiddenTrialBtn').addEventListener('click', actions.enterHiddenTrial);
    document.getElementById('finaleReturnBtn').addEventListener('click', actions.finishFinale);
    document.getElementById('closeUpgradeBtn').addEventListener('click', actions.closeUpgrade);
    this.refs.firstUpgradeContinueBtn?.addEventListener('click', actions.closeUpgrade);
    this.refs.returnToBattleBtn?.addEventListener('click', actions.closeUpgrade);
    for (const [index, id] of ['characterUpgradeTab', 'weaponUpgradeTab'].entries()) {
      this.refs[id]?.addEventListener('click', () => this.selectUpgradeSection(index ? 'weapon' : 'character'));
      this.refs[id]?.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const section = event.key === 'Home' ? 'character' : event.key === 'End' ? 'weapon' : index ? 'character' : 'weapon';
        this.selectUpgradeSection(section);
        this.refs[section === 'weapon' ? 'weaponUpgradeTab' : 'characterUpgradeTab']?.focus();
      });
    }
    document.getElementById('openUpgradeBtn').addEventListener('click', actions.openUpgrade);
    document.getElementById('closeArmoryBtn').addEventListener('click', actions.closeArmory);
    document.getElementById('openArmoryBtn').addEventListener('click', actions.openArmory);
    document.getElementById('toggleCinematicBtn').addEventListener('click', actions.toggleCinematic);
    for (const id of ['menuMusicToggle', 'pauseMusicToggle']) {
      document.getElementById(id)?.addEventListener('change', (event) => {
        actions.setMusicEnabled?.(event.currentTarget.checked);
      });
    }
    for (const id of ['menuOneHandToggle', 'pauseOneHandToggle']) {
      this.refs[id]?.addEventListener('change', (event) => actions.setOneHandEnabled?.(event.currentTarget.checked));
    }
    for (const prefix of ['menu', 'pause']) {
      for (const key of VISUAL_SETTING_KEYS) {
        this.refs[`${prefix}${key[0].toUpperCase()}${key.slice(1)}`]?.addEventListener('change', (event) => {
          actions.setVisualSetting?.(key, event.currentTarget.checked);
        });
      }
    }
    document.getElementById('closeLootRevealBtn').addEventListener('click', () => {
      this.dismissLootReveal();
      actions.dismissLootReveal?.();
    });

    this.refs.upgradeOptions.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.dataset.cancelMastery) {
        const id = button.dataset.cancelMastery;
        this.pendingMastery = null;
        this.renderUpgradeOptions();
        this.refs.upgradeOptions.querySelector(`[data-upgrade="mastery:${id}"]`)?.focus();
      } else if (button.dataset.confirmMastery) {
        this.confirmWeaponMastery(actions.upgrade);
      } else if (button.dataset.upgrade) {
        this.requestUpgrade(button.dataset.upgrade, actions.upgrade);
      }
    });

    this.refs.showLeaderboardTab?.addEventListener('click', () => this.showStartConsolePanel('leaderboard'));
    this.refs.showChallengesTab?.addEventListener('click', () => this.showStartConsolePanel('challenges'));
    this.refs.weeklyLeaderboardBtn?.addEventListener('click', () => actions.setLeaderboardBoard?.('weekly'));
    this.refs.allTimeLeaderboardBtn?.addEventListener('click', () => actions.setLeaderboardBoard?.('all_time'));
    this.refs.leaderboardMode?.addEventListener('change', (event) => actions.setLeaderboardSelection?.({ mode: event.currentTarget.value }));
    this.refs.leaderboardRuleVersion?.addEventListener('change', (event) => actions.setLeaderboardSelection?.({ ruleVersion: event.currentTarget.value }));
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
    // The native fieldset also gates settings and alternate modes while the
    // module downloads. Unlock only after every action has a listener.
    setValue(this.refs.entryControls, 'disabled', false);
    setValue(this.refs.startupStatus, 'hidden', true);
  }

  showMenu(visible) {
    if (!visible) {
      this.resetDailyShare(false);
      this.pauseMenuMedia();
    }
    if (this.refs.gameShell) {
      this.refs.gameShell.dataset.menu = visible ? 'true' : 'false';
    }
    if (visible) {
      this.updateStartGate();
    }
    this.modalFocus.setVisible(this.refs.menu, visible, this.refs.startQuickBtn ?? this.refs.startNormalBtn);
  }

  pauseMenuMedia() {
    this.refs.entryDemo?.pause?.();
  }

  showStartConsolePanel(panel) {
    const challenges = panel === 'challenges';
    this.refs.leaderboardPane?.classList.toggle('hidden', challenges);
    this.refs.longTermPane?.classList.toggle('hidden', !challenges);
    this.refs.showLeaderboardTab?.setAttribute('aria-selected', challenges ? 'false' : 'true');
    this.refs.showChallengesTab?.setAttribute('aria-selected', challenges ? 'true' : 'false');
  }

  focusGameplay() {
    this.refs.gameCanvas?.focus({ preventScroll: true });
  }

  showPause(visible) {
    if (visible && this.refs.pauseAdjustBtn) {
      this.refs.pauseAdjustBtn.setAttribute('aria-expanded', 'false');
      setText(this.refs.pauseAdjustBtn, '操作设置');
      setValue(this.refs.pauseMenu.firstElementChild, 'scrollTop', 0);
    }
    this.modalFocus.setVisible(this.refs.pauseMenu, visible, this.refs.resumeBtn, this.modalDismiss.pauseMenu);
  }

  showTestConsole(visible, view) {
    if (visible && this.refs.testConsole?.classList.contains('hidden')) {
      this.refs.testCodeInput.value = '';
      this.testCodeComposing = false;
      this.updateTestConsole(view, '');
    }
    this.modalFocus.setVisible(this.refs.testConsole, visible, this.refs.testCodeInput, this.modalDismiss.testConsole);
  }

  updateTestConsole(view = {}, message = '') {
    setText(this.refs.testConsoleModes, `无限生命：${view.god ? '开' : '关'}　终焉星冕：${view.crown ? '开' : '关'}`);
    setValue(this.refs.testCodeSubmit, 'disabled', Boolean(view.loading));
    setValue(this.refs.testCodeInput, 'readOnly', Boolean(view.loading));
    setText(this.refs.testCodeStatus, message);
    setText(this.refs.menuTestModeStatus, view.label ?? '');
  }

  updateCampaignSave(view) {
    const focused = this.modalFocus.doc.activeElement;
    const saved = view.status === 'ready';
    const failure = view.error === 'conflict'
      ? '另一页面已更改存档，本局停止覆盖。请返回菜单选择最新关口续玩。'
      : view.error ? `${view.completed ? '战役已完成，但关口清理失败' : '关口保存失败'}；${saved ? `上次可续玩第 ${view.level} 关` : '当前没有确认可用的续玩存档'}。请保留页面并重试。` : '';
    const status = saved ? `${view.playerName} · 第 ${view.level} 关关口已保存。续玩不参与本机或公网排名。`
      : view.status === 'invalid' ? '续玩存档损坏或版本不兼容，原数据已保留。开始新战役会先询问是否替换。'
        : view.status === 'unavailable' ? '本机存储无法读取，暂不能确认续玩存档；仍可开始游戏。'
          : '还没有战役续玩存档。';
    setText(this.refs.campaignSaveStatus, `${status}${view.active && failure ? ` ${failure}` : ''}`);
    setValue(this.refs.continueCampaignBtn, 'disabled', !saved);
    setText(this.refs.continueCampaignBtn, saved ? `继续第 ${view.level} 关 · 非排名` : '继续本机战役 · 非排名');
    setValue(this.refs.pauseCampaignSaveStatus, 'hidden', !view.active);
    setText(this.refs.pauseCampaignSaveStatus, view.testOnly ? '测试局不写入或清除正常战役存档；关口重试仍是测试局。' : failure || (view.completed
      ? '战役完成，旧关口已清除。隐藏试炼暂不支持关闭网页后续玩。'
      : `第 ${view.level} 关关口已保存。关内新拾取、伤害与战斗进度不保存；续玩从关口开始，不参与排名。`));
    for (const id of ['retryCampaignSaveBtn', 'menuRetryCampaignSaveBtn']) {
      setValue(this.refs[id], 'hidden', !view.canRetry);
      setText(this.refs[id], view.completed ? '重试清理已完成的关口' : '重试保存关口');
    }
    setText(this.refs.restartBtn, view.retryLevel ? `重试第 ${view.retryLevel} 关 · 转为非排名` : '重新开始');
    for (const [id, primary] of [['retryCampaignSaveBtn', 'resumeBtn'], ['menuRetryCampaignSaveBtn', 'startQuickBtn'], ['continueCampaignBtn', 'startQuickBtn']]) {
      if (focused === this.refs[id] && (this.refs[id]?.hidden || this.refs[id]?.disabled)) this.refs[primary]?.focus();
    }
  }

  captureHighlight(...args) {
    (this.reel ??= new QuickReplay()).capture(...args);
  }

  showGameOver(visible, stats = '', title = '游戏结束', feedback = {}) {
    setValue(this.refs.experienceFeedbackPanel, 'open', false);
    setValue(this.refs.experienceRelaxed, 'value', '');
    setValue(this.refs.experienceUnderstood, 'value', '');
    if (this.experienceView) this.updateExperience(this.experienceView);
    this.resetDailyShare(true);
    const challenge = visible && feedback.challenge;
    setValue(this.refs.resultChallengePanel, 'hidden', !challenge);
    setText(this.refs.resultChallengeLabel, challenge ? `${challenge.day} · ${challenge.ruleVersion} · 同条件，不带永久加成` : '');
    setText(this.refs.gameOverRestartBtn, challenge ? '重试同一挑战' : feedback.checkpointLevel
      ? `重试第 ${feedback.checkpointLevel} 关 · 非排名` : feedback.mode === 'quick' ? '再玩一局短局' : '再来一局');
    setValue(this.refs.gameOverCampaignBtn, 'hidden', !visible || feedback.mode !== 'quick');
    if (stats) this.refs.finalStats.textContent = stats;
    if (this.refs.gameOverTitle) this.refs.gameOverTitle.textContent = title;
    const run = feedback.arcade;
    const goal = run?.rush;
    if (!visible || !run?.rush) this.reel = null;
    bindInvitation(this, visible && run?.rush);
    bindReplay(this, run, this.reel);
    const card = this.refs.saveQuickCard;
    setValue(this.refs.quickTrophies, 'hidden', !visible || !run);
    if (card) {
      setText(card, '保存战报图');
      card.onclick = visible && run ? () => {
        try { saveQuickCard(run, this.refs.hunterBanner); }
        catch { setText(card, '生成失败，重试'); }
      } : null;
    }
    if (run && this.refs.quickSeals) {
      this.refs.quickSeals.innerHTML = (run.newSeal ? '新印记' : '守关印记') + ' ' + run.seals.length + '/3' +
        QUICK_GUARDIANS.map(({ visualId, name }) => {
          const earned = run.seals.includes(visualId);
          const label = name + (earned ? ' · 已击败' : ' · 等待挑战');
          return `<i data-guardian="${visualId}" data-owned="${earned}" role="img" title="${label}" aria-label="${label}"></i>`;
        }).join('');
    }
    const medals = this.refs.arcadeMedals;
    setValue(medals, 'hidden', !visible || !run);
    if (run && medals) {
      medals.dataset.clear = String(run.victory);
      const next = QUICK_GUARDIANS[run.next % QUICK_GUARDIANS.length];
      const medalsList = goal ? goal.complete.map((won, i) => [won, ['无伤', '60秒', '连破5', '格挡3'][i]]) :
        [[run.victory, '通关'], [run.casts >= 3, run.casts >= 3 ? '裂时斩 ×' + run.casts : '裂时斩 ' + run.casts + '/3'],
        [run.victory && !run.hits, run.hits ? '受伤 ' + run.hits + ' 次' : '无伤通关']];
      medals.innerHTML = `<b>${escapeHtml(run.score)} <small>${run.record ? '新纪录' : '分'}${goal && run.victory ? ' · ' + goal.grade : ''}</small></b>
        <em data-guardian="${next.visualId}">下一局守关<br>${escapeHtml(next.name)}</em><div>` +
        medalsList
        .map(([won, goal]) => `<span data-won="${won}">${won ? '★' : '☆'} ${escapeHtml(goal)}</span>`).join('') + '</div>';
    }
    setText(this.refs.resultRewardNotice, feedback.rewardNotice ?? '');
    setValue(this.refs.resultRewardNotice, 'hidden', !feedback.rewardNotice);
    setText(this.refs.resultKeepsake, feedback.keepsake ? `${feedback.keepsake.symbol} ${feedback.keepsake.title}` : '');
    setValue(this.refs.resultKeepsake, 'hidden', !feedback.keepsake);
    setValue(this.refs.resultKeepsake?.dataset, 'keepsake', feedback.keepsake?.id ?? '');
    const growth = goal
      ? `${goal.art || run.build} · 裂时斩 ${run.casts} · 连破 ${goal.peak} · 格挡 ${goal.parries}　${goal.won ? '★' : '☆'} ${goal.goal}`
      : feedback.growth;
    for (const [id, value] of [['deathCause', feedback.cause], ['deathHint', feedback.hint], ['runGrowth', growth]]) {
      setText(this.refs[id], value ?? '');
      setValue(this.refs[id], 'hidden', !value);
    }
    // A fresh Space for the next slash can land just after the boss falls.
    // Keep focus on restart and leave click, Enter and Tab immediately usable.
    this.modalFocus.setVisible(this.refs.gameOverMenu, visible, this.refs.gameOverRestartBtn,
      this.modalDismiss.gameOverMenu, goal ? 260 : 0);
  }

  updateKeepsakes(view) {
    for (const item of view.items) {
      const option = this.refs[`keepsake-${item.id}`];
      setValue(option, 'disabled', !item.unlocked);
      setText(option, `${item.symbol} ${item.title} · ${item.unlocked ? '已解锁' : item.requirement}`);
    }
    setValue(this.refs.keepsakeSelect, 'value', view.selected?.id ?? '');
    setText(this.refs.menuKeepsake, view.selected ? `${view.selected.symbol} ${view.selected.title}` : '暂未佩戴徽章');
    setValue(this.refs.menuKeepsake?.dataset, 'keepsake', view.selected?.id ?? '');
    setText(this.refs.keepsakeSaveStatus, view.saved ? '纪念与选择仅存本机，不上传。'
      : view.error === 'read' ? '纪念存档无法读取或不兼容，原数据已保留；当前纪念与选择仅本页有效，关闭后可能丢失。'
        : '纪念与选择尚未保存，仅本页有效；可重试，关闭后可能丢失。');
    if (view.saved && this.modalFocus.doc.activeElement === this.refs.retryKeepsakesBtn) this.refs.keepsakeSelect?.focus();
    setValue(this.refs.retryKeepsakesBtn, 'hidden', view.saved);
  }

  updateExperience(view) {
    // Native hidden/disabled changes can blur the active control immediately.
    const focused = this.modalFocus.doc.activeElement;
    this.experienceView = view;
    setValue(this.refs.experienceConsent, 'checked', view.consented || view.status === 'checking');
    const status = {
      off: '匿名统计关闭，正常游玩不受影响。',
      checking: '正在检查匿名统计是否可用，可以取消选择。',
      unavailable: '本站尚未开启匿名统计，没有发送行为数据。',
      pending: '已选择参与匿名统计，待发送数据仅保留在本页。',
      sent: '本页已发送的匿名数据已获确认；后续可随时关闭。',
      failed: view.consented ? '匿名统计发送失败，未确认的数据保留本页，可重试；不影响游戏。' : '暂时无法连接匿名统计，没有开启采集，可重新选择。',
      'storage-error': '统计设置无法读取、保存或版本不兼容；当前未开启采集，不覆盖原设置。',
      'withdrawal-unsaved': '本页已停止统计，但关闭设置未能保存。再次打开前请清除本网站统计设置。',
      'privacy-blocked': '浏览器的隐私偏好已阻止统计，未开启采集。',
      expired: '匿名统计同意已到期或被隐私偏好阻止；需要重新选择，当前不再发送。'
    }[view.status] ?? '匿名统计未开启。';
    const exclusion = { off: '本页使用过测试模式，不采集试玩行为；统计偏好未改变。',
      pending: '已停止本页试玩统计，正在发送测试排除标记；此前已发送数据尚不能确认排除。',
      confirmed: '测试排除标记已确认，本次访问不计入试玩汇总；此前已发送数据未被删除。',
      unconfirmed: '测试排除标记未获确认：此前已发送数据可能仍计入汇总，可重试。' }[view.testExclusion];
    setText(this.refs.experienceStatus, (exclusion ?? status) + (view.dropped ? ' 本页队列曾满，部分事件未记录，不能作为完整样本。' : ''));
    setValue(this.refs.experienceRetryBtn, 'hidden', view.status !== 'failed');
    setValue(this.refs.experienceFeedbackForm, 'hidden', !view.canFeedback);
    setValue(this.refs.experienceUnderstoodField, 'hidden', !view.death);
    setValue(this.refs.experienceFeedbackSubmit, 'disabled', view.feedbackStatus !== 'ready');
    setValue(this.refs.experienceRelaxed, 'disabled', view.feedbackStatus !== 'ready');
    setValue(this.refs.experienceUnderstood, 'disabled', view.feedbackStatus !== 'ready');
    setValue(this.refs.experienceFeedbackRetry, 'hidden', !(view.canFeedback && view.feedbackStatus === 'queued' && view.status === 'failed'));
    setText(this.refs.experienceFeedbackStatus, view.feedbackStatus === 'sent' ? '谢谢，匿名反馈已确认收到。'
      : view.feedbackStatus === 'queued' ? view.status === 'failed' ? '反馈尚未发送成功，可重试；也可以直接重开。' : '反馈待发送，仅保留本页；不影响重开。'
        : view.canFeedback ? '两项都可跳过，不弹窗、不奖励或扣分；每局最多发送一次。'
          : '如愿意提供反馈，可在菜单自主开启匿名试玩统计；不影响重开。');
    if (focused === this.refs.experienceFeedbackSubmit && view.feedbackStatus !== 'ready') this.refs.gameOverRestartBtn?.focus();
    if (focused === this.refs.experienceFeedbackRetry && this.refs.experienceFeedbackRetry.hidden) this.refs.gameOverRestartBtn?.focus();
    if (focused === this.refs.experienceRetryBtn && this.refs.experienceRetryBtn.hidden) this.refs.experienceConsent?.focus();
  }

  showQuickChoice(visible, choices = [], stage = 1) {
    if (!this.refs.quickChoicePanel) return;
    if (!visible) { this.modalFocus.setVisible(this.refs.quickChoicePanel, false); return; }
    setText(this.refs.nextRealm, `第 ${stage}/3 波完成${choices[0]?.tier ? '　→　' + REALMS[stage] : ''}`);
    this.refs.quickChoiceStatus.textContent = '免费三选一 · 恢复 20 生命' + (choices[0]?.relic ? ' · 附赠遗物' : '')
      + (choices[0]?.canAwaken && stage === 2 ? ' · 选满一系或集齐三系可觉醒' : '');
    this.refs.quickChoices.innerHTML = choices.map(({ id, title, description, tier, stat, relic, fusion, retained }) =>
      `<button type="button" data-quick-upgrade="${escapeHtml(id)}" ${fusion && (tier === 3 || fusion.art) ? 'class="awake"' : ''}>
        ${tier ? '<i class="path-icon" aria-hidden="true"></i>' : ''}
        <strong>${escapeHtml(title)}${tier ? '  ' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][tier - 1] : ''}</strong>
        ${stat ? '<b>' + escapeHtml(stat) + '</b>' : ''}
        <span>${escapeHtml(description)}</span>
        ${fusion ? `<span class="relic-bonus fusion"><b>${retained ? '保留' : tier === 3 || fusion.art ? '✦ 觉醒' : '✦ 激活'} · ${escapeHtml(fusion.art || fusion.name)}</b>${escapeHtml(fusion.detail)}</span>` : ''}
        ${relic ? `<span class="relic-bonus"><b>＋ ${escapeHtml(relic.name)}</b>${escapeHtml(relic.description)}</span>` : ''}
      </button>`).join('');
    // A final shot can land between Space presses. Don't arm the first upgrade on entry.
    this.modalFocus.setVisible(this.refs.quickChoicePanel, true, this.refs.quickChoicePanel);
  }

  showTimeRelicChoice(visible, relics = [], ownedCount = 0) {
    if (!this.refs.timeRelicChoicePanel) return;
    if (!visible) { this.modalFocus.setVisible(this.refs.timeRelicChoicePanel, false); return; }
    this.refs.timeRelicChoiceStatus.textContent = `已接入 ${ownedCount}/4 · 选择后立即生效，本局最多 4 枚。`;
    this.refs.timeRelicChoices.innerHTML = relics.map((relic) => `<button type="button" data-time-relic="${escapeHtml(relic.id)}"><small>${escapeHtml(relic.school)}</small><strong>${escapeHtml(relic.name)}</strong><span>${escapeHtml(relic.description)}</span></button>`).join('');
    this.modalFocus.setVisible(this.refs.timeRelicChoicePanel, true, this.refs.timeRelicChoicePanel);
  }

  updateTutorial(tutorial) {
    if (!this.refs.tutorialPanel) return;
    this.refs.tutorialPanel.classList.toggle('hidden', !tutorial);
    if (!tutorial) return;
    const shortHint = this.wideTouch
      ? { move: '① 拖动左侧摇杆移动', freeze: '② 松开摇杆和发射，时间静止', shoot: '③ 按住发射，时间流动',
          dodge: tutorial.projectile || tutorial.telegraph ? '④ 上下移动，避开练习弹' : '④ 松手停时，准备躲避' }[tutorial.step] : '';
    setText(this.refs.tutorialHint, shortHint || tutorial.hint);
  }

  updateQuickBest(progress, failed = false) {
    if (!this.refs.quickBest) return;
    this.refs.quickBest.textContent = failed ? `本机保存不可用 · 当前页面最佳 ${progress.bestScore}`
      : progress.runs > 0 ? `本机最佳 ${progress.bestScore} · 通关 ${progress.completions} 次 · 守关印记 ${progress.seals?.length ?? 0}/3` : '本机最佳 — · 还没有短局记录';
  }

  showFinale(visible, view = null) {
    if (!this.refs.finalePanel) return;
    if (!visible || !view) {
      this.modalFocus.setVisible(this.refs.finalePanel, visible, this.refs.finaleReturnBtn, this.modalDismiss.finalePanel);
      return;
    }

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
    this.modalFocus.setVisible(this.refs.finalePanel, true, this.refs.finaleReturnBtn, this.modalDismiss.finalePanel);
  }

  updateMusicEnabled(enabled) {
    for (const id of ['menuMusicToggle', 'pauseMusicToggle']) {
      setValue(this.refs[id], 'checked', Boolean(enabled));
    }
  }

  updateVisualSettings(settings = {}) {
    for (const key of VISUAL_SETTING_KEYS) {
      for (const prefix of ['menu', 'pause']) {
        setValue(this.refs[`${prefix}${key[0].toUpperCase()}${key.slice(1)}`], 'checked', settings[key] === true);
      }
      setValue(this.refs.gameShell.dataset, key, settings[key] ? 'true' : 'false');
    }
    const status = settings.settingsSaved === false ? '浏览器未能保存，选项仅在本次访问生效。' : '只调整画面，危险提示与判定不变。首次遵循系统减弱动态效果偏好。';
    setText(this.refs.visualSettingsStatus, status);
    setText(this.refs.pauseVisualSettingsStatus, status);
  }

  updateDailyChallenge(entry) {
    const challenge = entry.status === 'ready' ? entry.challenge : null;
    this.resetDailyShare(false);
    if (entry.fromLink) setValue(this.refs.dailyChallengeEntry, 'open', true);
    setText(this.refs.dailyChallengeLabel, challenge ? `${challenge.day} · ${challenge.ruleVersion}` : '无法打开这场挑战');
    setText(this.refs.dailyChallengeStatus, entry.message ?? '');
    const record = entry.best?.record;
    const best = entry.best?.available === false
      ? `本机读写不可用 · ${record ? `本页最佳 ${record.bestScore} · 本次结果未确认保存` : '暂无可读取的纪录'}`
      : record ? `本机最佳 ${record.bestScore} · ${record.completed ? '本挑战曾通关' : '尚未通关'}` : '还没有这场挑战的本机纪录';
    setText(this.refs.dailyBest, challenge ? best : '');
    setValue(this.refs.startDailyBtn, 'disabled', !challenge);
    setValue(this.refs.copyDailyLinkBtn, 'disabled', !challenge);
  }

  resetDailyShare(fromResult) {
    this.dailyShareSequence += 1;
    const prefix = fromResult ? 'result' : 'daily';
    setValue(this.refs[`${prefix}ShareLink`], 'hidden', true);
    setValue(this.refs[`${prefix}ShareLink`], 'value', '');
    setText(this.refs[`${prefix}ShareStatus`], '');
  }

  async shareDailyChallenge(share, fromResult) {
    const sequence = ++this.dailyShareSequence;
    const prefix = fromResult ? 'result' : 'daily';
    let result;
    try { result = await share?.(fromResult); } catch { /* Keep retry available. */ }
    if (sequence !== this.dailyShareSequence) return;
    if (!result?.url) {
      setText(this.refs[`${prefix}ShareStatus`], '暂时无法生成挑战链接，请重试。');
      return;
    }
    const field = this.refs[`${prefix}ShareLink`];
    setValue(field, 'value', result.url);
    setValue(field, 'hidden', false);
    let message = result.copied ? '链接已复制，好友将进入同一日期、同一规则的挑战。' : '浏览器未允许自动复制，请选中上面的链接手动复制。';
    if (/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?=[:/])/i.test(result.url)) message += '当前是本机预览地址，好友无法从其他设备打开。';
    setText(this.refs[`${prefix}ShareStatus`], message);
    if (!result.copied) { field?.focus(); field?.select?.(); }
  }

  updateControlSettings(settings = {}) {
    for (const id of ['menuOneHandToggle', 'pauseOneHandToggle']) {
      setValue(this.refs[id], 'checked', settings.oneHandEnabled === true);
    }
    let status = settings.oneHandEnabled
      ? '拖动摇杆移动并射击；回中或松手停止。未发出的蓄力会取消，保持拖动可蓄满自动发射。发射键仍可单独使用。'
      : '默认双手：左侧摇杆移动，右侧发射。开启后可用一只手移动并射击。';
    if (settings.oneHandEnabled && !settings.assistedFireEnabled) status += ' 操作练习期间仍需手动按发射，练习后启用辅助。';
    if (settings.settingsSaved === false) status += ' 浏览器未能保存，选项仅在本次访问生效。';
    setText(this.refs.controlSettingsStatus, status);
    setText(this.refs.pauseControlSettingsStatus, status);
  }

  showUpgrade(visible) {
    this.pendingMastery = null;
    if (visible) {
      const view = this.upgradeView;
      this.upgradeSection = view?.draft.firstGuide || (view?.draft.charges ?? 0) > 0
        ? 'character' : view && weaponActionState(view.gems, view.weapon).ready ? 'weapon' : 'character';
      this.renderUpgradeOptions();
      this.setUpgradeFeedback('战斗已暂停。选好强化后，随时返回战斗。', 'idle');
      if (this.refs.upgradeScroll) this.refs.upgradeScroll.scrollTop = 0;
    }
    this.modalFocus.setVisible(this.refs.upgradePanel, visible, this.refs.closeUpgradeBtn, this.modalDismiss.upgradePanel);
  }

  updateUpgradeReadiness({ draftCharges = 0, forgeReady = false } = {}) {
    if (!this.refs.openUpgradeBtn || !this.refs.upgradeReadyCount) return;
    const ready = draftCharges > 0 && forgeReady
      ? 'both'
      : draftCharges > 0
        ? 'draft'
        : forgeReady ? 'forge' : 'idle';
    setValue(this.refs.openUpgradeBtn.dataset, 'ready', ready);
    if (this.refs.touchPause && this.refs.touchPause.dataset.ready !== ready) {
      this.refs.touchPause.dataset.ready = ready;
      this.refs.touchPause.setAttribute('aria-label', ready === 'idle' ? '暂停游戏' : '暂停游戏，有可用强化');
    }
    setText(this.refs.pauseUpgradeBtn, ready === 'idle' ? '升级' : forgeReady ? '武器可升' : '强化 ×' + draftCharges);
    setText(this.refs.upgradeReadyCount, `强化 ${draftCharges}`);
    setValue(this.refs.weaponUpgradeReady, 'hidden', !forgeReady);
    setValue(this.refs.upgradeReadyCount, 'hidden', draftCharges <= 0);
    setValue(this.refs.openUpgradeBtn, 'title', forgeReady
      ? `协议强化 ${draftCharges} 次，当前武器可锻造`
      : `协议强化 ${draftCharges} 次`);
  }

  showArmory(visible) {
    if (visible) {
      this.refs.armoryPanel.scrollTop = 0;
    }
    this.modalFocus.setVisible(this.refs.armoryPanel, visible, this.refs.closeArmoryBtn, this.modalDismiss.armoryPanel);
  }

  requestStart(mode, start) {
    const playerName = this.getPlayerName() || '匿名猎手';
    const result = start(mode, playerName);
    if (result?.confirmReplacement && globalThis.confirm?.('开始新战役会替换已有的本机续玩存档，旧关口将无法恢复。确认替换并从第 1 关开始吗？')) {
      start(mode, playerName, { replaceCheckpoint: result.expectedRaw });
    }
  }

  getPlayerName() {
    return this.refs.playerNameInput?.value.replace(/\s+/g, ' ').trim().slice(0, 16) ?? '';
  }

  updateStartGate() {
    const hasName = this.getPlayerName().length > 0;
    for (const id of ['startNormalBtn', 'startSurvivalBtn']) {
      const button = document.getElementById(id);
      if (button) {
        button.disabled = false;
      }
    }
    if (this.refs.playerNameError) {
      this.refs.playerNameError.textContent = hasName ? '这是本机代号；结算后可改名并主动选择上传公网榜。' : '不填也能玩，将使用「匿名猎手」；公网上传由你在结算后选择。';
      this.refs.playerNameError.dataset.state = hasName ? 'ready' : 'idle';
    }
  }

  updateStartLeaderboard(entries = [], source = 'local', meta = null) {
    if (!this.refs.startLeaderboard) {
      return;
    }
    this.buildCodeCopySequence += 1;

    const partitionLabel = meta?.mode ? `${meta.mode === 'survival' ? '生存' : '战役'} · ${meta.ruleVersion === 'legacy-v1' ? '历史规则 v1' : '当前规则 v2'} · ` : '';
    if (this.refs.leaderboardMode && meta?.mode) setValue(this.refs.leaderboardMode, 'value', meta.mode);
    if (this.refs.leaderboardRuleVersion && meta?.ruleVersion) setValue(this.refs.leaderboardRuleVersion, 'value', meta.ruleVersion);
    if (this.refs.startLeaderboardTitle) {
      this.refs.startLeaderboardTitle.textContent = source !== 'shared'
        ? `${partitionLabel}${source === 'local' ? '本机' : '公网'} ${meta?.board === 'all_time' ? '总分' : '本周'} Top10`
        : partitionLabel + (meta?.board === 'weekly'
          ? `${meta.challenge?.title ?? '本周挑战'} Top10`
          : meta?.board === 'all_time' ? '总分 Top10' : '共享 Top10');
    }
    if (this.refs.startLeaderboardStatus) {
      this.refs.startLeaderboardStatus.textContent = source === 'shared' ? '公网在线' : source === 'loading' ? '连接中…' : '仅显示本机记录';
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
      : source === 'loading' ? '<p class="start-leaderboard-empty">正在读取所选榜单…</p>'
        : '<p class="start-leaderboard-empty">此模式和规则下暂无上榜记录。</p>';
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
    const sequence = ++this.buildCodeCopySequence;
    try {
      await globalThis.navigator?.clipboard?.writeText(buildCode);
      if (sequence !== this.buildCodeCopySequence) return;
      if (this.refs.startLeaderboardStatus) {
        this.refs.startLeaderboardStatus.textContent = `已复制 ${buildCode}`;
      }
    } catch {
      if (sequence !== this.buildCodeCopySequence) return;
      if (this.refs.startLeaderboardStatus) {
        this.refs.startLeaderboardStatus.textContent = buildCode;
      }
    }
  }

  setUpgradeFeedback(message, tone = 'info') {
    if (!this.refs.upgradeFeedback) {
      return;
    }

    this.refs.upgradeFeedback.textContent = tone === 'success' && this.upgradeAttempt
      ? `已获得：${this.upgradeAttempt}` : message;
    this.refs.upgradeFeedback.dataset.tone = tone;
  }

  showDiagnostics(visible) {
    this.refs.diagnostics.classList.toggle('hidden', !visible);
  }

  updateResultSave(result) {
    if (this.refs.lastResultPanel) setValue(this.refs.lastResultPanel, 'hidden', !result);
    const resultId = result?.id ?? null;
    if (this.resultFormId !== resultId || !result) {
      this.resultFormId = resultId;
      this.publicNameDraft = result?.publicName ?? '';
    }
    const localMessage = result?.localSaved ? '本局成绩已保存在本机。' : '本机保存失败，成绩仅在当前页面保留。';
    const uploadMessage = {
      idle: '尚未上传公网，可自愿确认公开；刷新或开始新局后结束本次上传机会。', submitting: '公网提交中…', submitted: '公网已保存。',
      failed: '公网提交未确认，可在本页重试；同一成绩不会重复记分。',
      unavailable: '本局未获得有效票据，不参与公网排名。',
      rejected: result?.errorStatus === 410 ? '本局票据已过期，无法继续上传。' : '公网未接受本局记录，不能重复上传。'
    }[result?.uploadStatus] ?? '';
    const publicNameMessage = result?.publicName && ['submitting', 'submitted', 'failed', 'rejected'].includes(result.uploadStatus)
      ? ` 本次公开代号：${result.publicName}。${result.uploadStatus === 'failed' ? '重试时名字和成绩保持不变。' : ''}` : '';
    for (const prefix of ['result', 'menuResult']) {
      const status = this.refs[`${prefix}SaveStatus`];
      const upload = this.refs[`${prefix}RetryUploadBtn`];
      const local = this.refs[`${prefix}RetryLocalBtn`];
      const form = this.refs[`${prefix}UploadForm`];
      const input = this.refs[`${prefix}PublicName`];
      const confirm = this.refs[`${prefix}ConfirmUploadBtn`];
      const focused = this.modalFocus.doc.activeElement;
      if (status) setText(status, result ? `${localMessage} ${uploadMessage}${publicNameMessage}` : '');
      if (form) setValue(form, 'hidden', !result?.canSubmit);
      if (input) setValue(input, 'value', this.publicNameDraft);
      if (upload) {
        setValue(upload, 'hidden', !result || (!result.canRetry && result.uploadStatus !== 'submitting'));
        setValue(upload, 'disabled', !result?.canRetry);
        setText(upload, result?.uploadStatus === 'submitting' ? '公网提交中…' : '重试公网提交');
      }
      if (local) setValue(local, 'hidden', !result || result.localSaved);
      if ((focused === upload && (upload?.hidden || upload?.disabled)) || (focused === local && local?.hidden)
        || ((focused === input || focused === confirm) && form?.hidden)) {
        this.refs[prefix === 'result' ? 'gameOverRestartBtn' : 'startQuickBtn']?.focus();
      }
    }
  }

  updateHud(snapshot) {
    const quick = Boolean(snapshot.quickRun);
    const testLabel = snapshot.testModes?.label ?? '';
    setValue(this.refs.testModeBadge, 'hidden', !testLabel || snapshot.state === 'menu');
    setText(this.refs.testModeBadge, testLabel);
    setText(this.refs.menuTestModeStatus, testLabel);
    setValue(this.refs.gameShell.dataset, 'mode', snapshot.mode);
    setText(this.refs.levelCaption, quick ? '进度' : '等级');
    const rift = snapshot.quickRun?.breaker;
    setValue(this.refs.riftMeter, 'hidden', !rift || snapshot.state !== 'playing');
    if (rift) {
      setText(this.refs.riftGems, '◆'.repeat(rift.charge) + '◇'.repeat(SHARDS - rift.charge));
      setValue(this.refs.riftMeter?.dataset, 'state', rift.armed ? 'armed' : rift.ready ? 'ready' : 'charging');
    }
    this.refs.quickProgress?.classList.toggle('hidden', !quick || snapshot.state !== 'playing');
    this.refs.rankedRunStatus?.classList.toggle('hidden', quick || snapshot.state !== 'playing');
    const rankMessage = {
      test: '测试局 · 不保存成绩与成长，不参与排名',
      checkpoint: '检查点续玩 · 不参与本机或公网排名',
      pending: '公网领票中 · 不影响游玩', ready: `已获得本局票据 · ${snapshot.mode === 'survival' ? '生存' : '战役'}榜 · 当前规则 v2`,
      local: '公网暂不可用 · 本局仅尝试保存在本机', submitting: '正在提交公网成绩…', submitted: '成绩已提交公网榜单'
    }[snapshot.leaderboardRunStatus] ?? '';
    if (this.refs.rankedRunStatus) setText(this.refs.rankedRunStatus, rankMessage);
    this.updateResultSave(snapshot.leaderboardResult);
    if (quick) setText(this.refs.quickProgress, snapshot.tutorial
      ? '操作练习 · 不扣血 · 不计分'
      : snapshot.quickRun.challenge
        ? `每日 ${snapshot.quickRun.challenge.day.slice(5)} · ${snapshot.quickRun.stage === 4 ? 'Boss' : `${snapshot.quickRun.stage}/3波 ${snapshot.quickRun.pack}/${snapshot.quickRun.totalPacks}组`} · ${snapshot.score}分\n${snapshot.quickRun.hint}`
        : `${REALMS[snapshot.quickRun.stage - 1]} · ${snapshot.quickRun.stage === 4 ? 'Boss ' + (snapshot.boss?.name ?? '') : `第 ${snapshot.quickRun.stage}/3 波 · ${snapshot.quickRun.pack}/${snapshot.quickRun.totalPacks} 组`} · 分数 ${snapshot.score}\n${guardianSignatureActive(snapshot.boss) ? snapshot.boss.moveName + ' · ' + snapshot.boss.advice : snapshot.boss?.shieldActive ? '金盾减伤，裂时斩或完美反击可以破盾。' : snapshot.quickRun.hint.replace('清场→威胁→收尾。', '')}`);
    this.updateTutorial(snapshot.tutorial);
    this.updateMusicEnabled(snapshot.audio?.musicEnabled !== false);
    this.updateVisualSettings(snapshot.presentation);
    this.updateControlSettings(snapshot.controls);
    const cinematic = Boolean(snapshot.presentation?.cinematic);
    setValue(this.refs.gameShell.dataset, 'cinematic', cinematic ? 'true' : 'false');
    setValue(this.refs.gameShell.dataset, 'mobileControls', snapshot.controls?.enabled ? 'true' : 'false');
    if (this.refs.toggleCinematicBtn) {
      setText(this.refs.toggleCinematicBtn, cinematic
        ? '关闭录屏净屏（Shift+C）'
        : '开启录屏净屏（Shift+C）');
    }
    const healthRatio = Math.max(0, snapshot.player.health / snapshot.player.maxHealth);
    setText(this.refs.levelValue, snapshot.levelLabel ?? snapshot.level);
    setValue(this.refs.healthFill.style, 'width', `${Math.round(healthRatio * 100)}%`);
    setText(this.refs.healthValue, snapshot.testModes?.god ? '∞' : `${Math.ceil(snapshot.player.health)}/${snapshot.player.maxHealth}`);
    setText(this.refs.normalGems, snapshot.gems.normal);
    setText(this.refs.ultimateGems, snapshot.gems.ultimate);
    setText(this.refs.advancedGems, snapshot.gems.advanced);
    setText(this.refs.shieldGems, snapshot.gems.shield);
    setText(this.refs.relicGems, snapshot.gems.relic ?? 0);
    setText(this.refs.chapterValue, snapshot.chapter.shortName);
    setText(this.refs.protocolValue, snapshot.chapter.protocol);
    setText(this.refs.weaponValue, rift?.fusion ?? rift?.loadout ?? `${snapshot.weapon.name} Lv.${snapshot.weapon.level}`);
    const skillAvailable = snapshot.controls?.availableCodes?.includes('KeyR') === true;
    const dualAvailable = snapshot.controls?.availableCodes?.includes('KeyE') === true;
    setValue(this.refs.skillStatus, 'hidden', !skillAvailable);
    setText(this.refs.skillStatus, snapshot.controls?.skillReady === false
      ? `技能 ${Math.ceil(snapshot.controls.skillCooldownMs / 1000)}s`
      : '技能 就绪');
    setValue(this.refs.dualWieldStatus, 'hidden', !dualAvailable || snapshot.controls?.dualWieldActive !== true);
    setText(this.refs.dualWieldStatus, `双持 ${Math.ceil((snapshot.controls?.dualWieldMs ?? 0) / 1000)}s`);
    setText(this.refs.comboValue, `${snapshot.combo.count}x`);
    this.updateUpgradeReadiness(snapshot.upgradeReadiness);
    setText(this.refs.threatValue, `${snapshot.threat.label} ${snapshot.threat.score.toFixed(1)}`);
    setValue(this.refs.threatFill.style, 'width', `${snapshot.threat.score * 10}%`);

    const wideTouch = this.wideTouch;
    const message = this.touchScreen?.matches ? snapshot.message?.replace('按 U', '点暂停菜单') : snapshot.message;
    setText(this.refs.timeBadge, wideTouch && snapshot.time.tone === 'flowing' ? '时间流动' : snapshot.time.label);
    setValue(this.refs.timeBadge.dataset, 'state', snapshot.time.tone);
    setValue(this.refs.timeBadge.dataset, 'pressure', snapshot.time.pressure > 0 ? 'active' : 'idle');
    const afterglow = snapshot.afterglow ?? { remainingMs: 0, capacityMs: 1 };
    const afterglowRatio = Math.max(0, Math.min(1, afterglow.remainingMs / Math.max(1, afterglow.capacityMs)));
    setText(this.refs.afterglowValue, `${Math.round(afterglowRatio * 100)}%`);
    setValue(this.refs.afterglowFill.style, 'width', `${afterglowRatio * 100}%`);
    this.refs.afterglowMeter?.setAttribute('aria-valuenow', String(Math.round(afterglow.remainingMs)));
    this.refs.afterglowMeter?.setAttribute('aria-valuemax', String(Math.round(afterglow.capacityMs)));
    setText(this.refs.timeRelicHud, snapshot.timeRelics?.length
      ? `时间遗物 ${snapshot.timeRelics.length}/4 · ${snapshot.timeRelics.map((relic) => relic.name).join(' · ')}`
      : '时间遗物 0/4');

    const rush = rift?.rush;
    if (rush?.art && rift.ready) {
      setText(this.refs.messageLine, rush.art + (rift.armed ? '　再动释放！' : '　松手停时，再动释放'));
    } else if (rift?.ready) {
      setText(this.refs.messageLine, rift.armed ? '金翼展开　移动或开火，释放裂时斩！' : '裂时斩已满　松开移动和射击，停住时间');
    } else if (rush?.hunt) {
      setText(this.refs.messageLine, '击破金冠，夺取星核 · ' + Math.ceil(rush.hunt / 1000) + ' 秒');
    } else if (rush && rift.casts && !snapshot.messagePriorityMs) {
      setText(this.refs.messageLine, '本局挑战 · ' + rush.goal + '　裂时斩 × ' + rift.casts);
    } else if (rift && !snapshot.messagePriorityMs) {
      setText(this.refs.messageLine, rift.casts ? `裂时斩 × ${rift.casts}　斩杀额外 +15 分` : '击破或格挡蓄能，完美闪避直接蓄满。');
    } else if (snapshot.messagePriorityMs > 0) {
      setText(this.refs.messageLine, message);
    } else if (snapshot.time.pressure > 0) {
      setText(this.refs.messageLine, `静止压力 ${snapshot.time.pressure.toFixed(1)}：移动会清除压力；继续停驻会提高威胁。`);
    } else {
      setText(this.refs.messageLine, message);
    }

    if (this.touchScreen?.matches && this.refs.edgeCues) {
      setValue(this.refs.gameShell.dataset, 'critical', healthRatio <= 0.25 ? 'true' : 'false');
      if (snapshot.paused) this.updatePauseDetails(snapshot);
      if (wideTouch && snapshot.state === 'playing') this.updateEdgeCues(snapshot, afterglowRatio);
      else this.lastEdgeWeapon = null;
    }
    this.updateLootReveal(snapshot.lootReveal);
  }

  updatePauseDetails(s) {
    const { normal, ultimate, advanced, shield, relic } = s.gems;
    setText(this.refs.pauseStage, s.quickRun ? this.refs.quickProgress.textContent.split('\n')[0]
      : `${s.chapter.shortName} · ${s.runStage === 'hidden_trial' ? s.levelLabel : '第 ' + s.level + ' 关'} · ${s.score} 分`);
    setText(this.refs.pauseGear, `${this.refs.weaponValue.textContent} · 连击 ${s.combo.count}× · ${s.threat.label}`);
    setText(this.refs.pauseResources, `晶尘 ${normal}　晶核 ${ultimate}　魂质 ${advanced}　棱片 ${shield}　密钥 ${relic ?? 0}`);
    setText(this.refs.pauseRelics, this.refs.timeRelicHud.textContent);
    setText(this.refs.pauseHint, s.quickRun ? s.quickRun.hint : this.refs.messageLine.textContent);
  }

  updateEdgeCues(s, glow) {
    const { edgeStage, edgeAlert, edgeEvent, gameShell } = this.refs;
    const quick = s.quickRun, rift = quick?.breaker;
    const stopped = quick && !quick.challenge && s.time.tone === 'frozen' && !s.presentation?.reduceFlashes;
    setValue(gameShell.dataset, 'stopped', stopped ? 'true' : 'false');
    setValue(gameShell.dataset, 'glow', glow < 1 && s.time.tone === 'frozen' ? 'true' : 'false');
    setText(edgeStage, s.tutorial ? '' : quick ? quick.stage === 4 ? '首领战'
      : `第 ${quick.stage}/3 波 · ${quick.pack}/${quick.totalPacks} 组` : '');
    const alert = rift?.armed ? '再动释放裂时斩' : rift?.ready ? '松手停时蓄势'
      : rift?.rush?.hunt ? `击破金冠 · ${Math.ceil(rift.rush.hunt / 1000)} 秒`
      : s.boss?.shieldActive ? '金盾 · 反击破盾'
      : s.threat.score >= 6.5 ? s.threat.label : '';
    setText(edgeAlert, alert);
    const weapon = this.refs.weaponValue.textContent;
    const now = performance.now();
    if (this.lastEdgeWeapon && this.lastEdgeWeapon !== weapon) {
      this.edgeFlash = weapon;
      this.edgeUntil = now + 1350;
    } else if (s.combo.count >= 3 && this.lastEdgeCombo !== s.combo.count && this.edgeUntil <= now) {
      this.edgeFlash = `连击 ×${s.combo.count}`;
      this.edgeUntil = now + 750;
    }
    if (!this.lastEdgeWeapon) this.edgeUntil = 0;
    this.lastEdgeWeapon = weapon;
    this.lastEdgeCombo = s.combo.count;
    const message = this.refs.messageLine.textContent;
    const brief = s.messagePriorityMs > 0 && !alert && message.length <= 18;
    setText(edgeEvent, s.tutorial ? '' : this.edgeUntil > now ? this.edgeFlash : brief ? message : '');
  }

  updateLootReveal(reveal) {
    if (!reveal || !this.refs.lootRevealPanel) {
      this.visibleLootKey = null;
      this.modalFocus.setVisible(this.refs.lootRevealPanel, false);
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
    this.modalFocus.setVisible(this.refs.lootRevealPanel, true, this.refs.closeLootRevealBtn, this.modalDismiss.lootRevealPanel);
  }

  dismissLootReveal() {
    if (this.visibleLootKey) {
      this.dismissedLootKeys.add(this.visibleLootKey);
    }
    this.visibleLootKey = null;
    this.modalFocus.setVisible(this.refs.lootRevealPanel, false);
  }

  updateUpgradeOptions(gems, progression, weaponUpgrade = null, draft = null) {
    this.upgradeView = {
      gems, progression, weapon: weaponUpgrade,
      draft: draft ?? { charges: 1, options: REGULAR_UPGRADE_IDS, firstGuide: false }
    };
    this.pendingMastery = null;
    if (draft?.firstGuide || !weaponUpgrade) this.upgradeSection = 'character';
    this.renderUpgradeOptions();
  }

  selectUpgradeSection(section) {
    if (!this.upgradeView || (section === 'weapon' && (!this.upgradeView.weapon || this.upgradeView.draft.firstGuide))) return;
    this.upgradeSection = section;
    this.pendingMastery = null;
    this.renderUpgradeOptions();
    if (this.refs.upgradeScroll) this.refs.upgradeScroll.scrollTop = 0;
  }

  renderUpgradeOptions() {
    if (!this.upgradeView) return;
    const { gems, weapon, draft } = this.upgradeView;
    const firstGuide = draft.firstGuide === true;
    const charges = draft.charges ?? 0;
    const state = weaponActionState(gems, weapon);
    setValue(this.refs.upgradeTabs, 'hidden', firstGuide || !weapon);
    setText(this.refs.upgradeCharacterCount, charges > 0 ? `可选 ${charges} 次` : '等待清关');
    setText(this.refs.upgradeWeaponState, state.label);
    for (const section of ['character', 'weapon']) {
      const tab = this.refs[section === 'character' ? 'characterUpgradeTab' : 'weaponUpgradeTab'];
      tab?.setAttribute?.('aria-selected', String(section === this.upgradeSection));
      setValue(tab, 'tabIndex', section === this.upgradeSection ? 0 : -1);
    }
    setText(this.refs.upgradeDraftStatus, firstGuide
      ? '安全强化 · 下一波暂停等你。'
      : this.upgradeSection === 'weapon' ? '武器成长只消耗材料，不占清关机会。'
      : charges > 0 ? `剩余 ${charges} 次清关机会 · 选择一次，消耗一次` : '清理下一关后获得新的强化机会。');
    setValue(this.refs.firstUpgradeContinueBtn, 'hidden', !firstGuide);
    setValue(this.refs.returnToBattleBtn, 'hidden', firstGuide);
    setText(this.refs.firstUpgradeContinueBtn, charges > 0 ? '稍后强化，继续第 2 关' : '带上强化，继续第 2 关');
    this.updateMarkup(this.refs.upgradeOptions, renderUpgradeContent({
      ...this.upgradeView, section: this.upgradeSection, pendingMastery: this.pendingMastery
    }), 'upgrade');
  }

  requestUpgrade(id, upgrade) {
    const view = this.upgradeView;
    if (!view) return;
    if (id.startsWith('mastery:')) {
      const item = view.weapon?.masteries.find(entry => `mastery:${entry.id}` === id);
      if (!item || view.weapon.masteryState !== 'ready' || (view.gems.advanced ?? 0) < item.cost) return;
      this.pendingMastery = item.id;
      this.renderUpgradeOptions();
      this.refs.upgradeOptions?.querySelector?.('[data-confirm-mastery]')?.focus();
      return;
    }
    let benefit = '';
    if (id.startsWith('weapon')) {
      const route = view.weapon?.routes.find(entry => `weapon:${entry.id}` === id);
      const next = route?.preview ?? view.weapon?.next;
      benefit = `${route?.name ?? view.weapon?.name} · ${weaponBenefitLines(view.weapon.current, next).join(' · ')}`;
    } else {
      const quote = getUpgradeQuote(view.progression, view.gems, id);
      if (quote) benefit = regularUpgradePresentation(quote, view.progression).benefit;
    }
    this.upgradeAttempt = benefit;
    try { upgrade(id); } finally { this.upgradeAttempt = null; }
  }

  confirmWeaponMastery(upgrade) {
    const view = this.upgradeView;
    const item = view?.weapon?.masteries.find(entry => entry.id === this.pendingMastery);
    if (!item || view.weapon.masteryState !== 'ready' || (view.gems.advanced ?? 0) < item.cost) return;
    this.pendingMastery = null;
    this.upgradeAttempt = `${item.name} · ${weaponBenefitLines(view.weapon.current, item.preview).join(' · ')}`;
    try { upgrade(`mastery:${item.id}`); } finally { this.upgradeAttempt = null; }
  }

  updateMarkup(container, markup, identityKey) {
    if (!container || this.markupCache.get(container) === markup) return;
    const active = this.modalFocus.doc.activeElement;
    const hadFocus = active && container.contains?.(active);
    const identity = hadFocus ? active.dataset?.[identityKey] : null;
    container.innerHTML = markup;
    // Cache authored markup: the browser normalizes boolean attributes on readback.
    this.markupCache.set(container, markup);
    if (!hadFocus) return;
    const replacement = identity == null ? null : [...container.querySelectorAll('button')]
      .find((button) => !button.disabled && button.dataset[identityKey] === identity);
    if (replacement) replacement.focus({ preventScroll: true });
    else this.modalFocus.focusInside();
  }

  updateArmory(armory) {
    if (!armory || !this.refs.armoryPanel || this.refs.armoryPanel.classList.contains('hidden')) {
      return;
    }

    this.updateMarkup(this.refs.armorySummary, `
      <span><strong>${armory.unlockedCount}/${armory.totalCount}</strong><small>已解锁</small></span>
      <span><strong>${armory.relics}</strong><small>遗物密钥</small></span>
      <span><strong>${armory.perfectDodges}</strong><small>完美闪避</small></span>
      <span><strong>${armory.buildHeat ?? 0}</strong><small>构筑热度</small></span>
      <span><strong>${armory.longTerm?.resonanceCores ?? 0}</strong><small>可分配共鸣核</small></span>
      <span><strong>${armory.rift.progress}/${armory.rift.requiredRelics}</strong><small>${escapeHtml(armory.rift.label)}</small></span>
    `);

    if (this.refs.armoryBuildShareCode && this.refs.armoryBuildShareCode.value !== armory.buildShareCode) {
      this.refs.armoryBuildShareCode.value = armory.buildShareCode ?? '';
    }
    this.updateMarkup(this.refs.armoryWeapons, armory.weapons.map(renderArmoryWeapon).join(''), 'resonanceWeapon');
    this.updateMarkup(this.refs.armoryLeaderboard, armory.leaderboard.map(renderLeaderboardEntry).join(''), 'buildCode');
    this.updateMarkup(this.refs.armoryDiscoveries, armory.discoveries.length
      ? armory.discoveries.slice(-4).reverse().map((entry) => `
        <p><strong>Lv.${entry.level}</strong>${escapeHtml(entry.discovery)}</p>
      `).join('')
      : '<p>暂无隐藏信号。</p>');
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
  const modeLabel = entry.mode === 'survival' ? '生存' : '战役';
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


function setValue(target, key, value) {
  if (target && target[key] !== value) target[key] = value;
}

function setText(target, value) {
  setValue(target, 'textContent', String(value));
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
