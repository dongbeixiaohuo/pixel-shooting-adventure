import { GameEngine } from './game/game-engine.js';
import { LeaderboardClient } from './game/leaderboard-client.js';
import { MobileControls } from './game/mobile-controls.js';
import { UIController } from './game/ui-controller.js';
import { createDailyChallengeActions } from './game/daily-challenge.js';
import { CAMPAIGN_SAVE_KEY } from './game/campaign-save.js';
import { KEEPSAKES_KEY } from './game/keepsakes.js';
import { ExperienceClient, EXPERIENCE_KEY } from './game/experience-client.js';

const canvas = document.getElementById('gameCanvas');
const ui = new UIController();
const coarse = matchMedia('(any-pointer: coarse)').matches;
const fine = matchMedia('(any-pointer: fine)').matches;
const navigation = performance.getEntriesByType('navigation')[0];
const experience = new ExperienceClient({
  onChange: view => ui.updateExperience(view),
  context: {
    device: coarse && fine ? 'mixed' : coarse ? 'touch' : fine ? 'pointer' : 'unknown',
    network: navigator.onLine === false ? 'offline' : ['slow-2g', '2g', '3g'].includes(navigator.connection?.effectiveType)
      ? 'slow' : navigator.connection?.effectiveType === '4g' ? 'fast' : 'unknown',
    cache: navigation?.decodedBodySize > 0 ? navigation.transferSize === 0 ? 'cached' : 'network' : 'unknown'
  }
});
const game = new GameEngine(canvas, ui, {
  leaderboardClient: new LeaderboardClient(),
  experienceClient: experience
});
game.mobileControls = new MobileControls(document.getElementById('mobileControls'), game.input, {
  getState: () => game.getMobileControlState(),
  onCancel: () => game.cancelAttack()
});
const dailyChallenge = createDailyChallengeActions({ game, ui });
window.addEventListener('keydown', event => {
  if (event.code === 'F8' && !event.repeat && !event.isComposing
    && !event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) {
    event.preventDefault(); game.openTestConsole();
  }
});

ui.bind({
  openTestConsole: () => game.openTestConsole(),
  closeTestConsole: () => game.closeTestConsole(),
  submitTestCode: value => game.submitTestCode(value),
  activateAudio: () => game.activateAudio(),
  start: (mode, playerName, options) => mode === 'normal' ? game.startCampaign(playerName, options) : game.start(mode, playerName, options),
  continueCampaign: () => game.resumeSavedCampaign(),
  retryCampaignSave: () => game.retryCampaignSave(),
  startDaily: (playerName) => dailyChallenge.start(playerName),
  previewBuildShare: (code) => game.previewBuildShare(code),
  startImportedBuild: (code) => game.startImportedBuild(code, ui.getPlayerName()),
  shareDaily: (fromResult) => dailyChallenge.share(fromResult),
  replayTutorial: () => game.start('quick', ui.getPlayerName(), { tutorial: true }),
  skipTutorial: () => game.skipTutorial(),
  chooseQuickUpgrade: (id) => game.chooseQuickUpgrade(id),
  chooseTimeRelic: (id) => game.chooseTimeRelic(id),
  resume: () => game.resume(),
  pauseUpgrade: () => game.openUpgrade(true),
  pauseArmory: () => game.openArmory(true),
  restart: () => game.restart(),
  confirmLeaderboardSubmission: (choice) => game.confirmLeaderboardSubmission(choice),
  retryLeaderboardSubmission: (resultId) => game.retryLeaderboardSubmission(resultId),
  retryLocalResultSave: () => game.retryLocalResultSave(),
  quit: () => { game.quit(); dailyChallenge.refresh(); },
  enterHiddenTrial: () => game.enterHiddenTrial(),
  finishFinale: () => { game.finishFinale(); dailyChallenge.refresh(); },
  openUpgrade: () => game.openUpgrade(),
  closeUpgrade: () => game.closeUpgrade(),
  openArmory: () => game.openArmory(),
  closeArmory: () => game.closeArmory(),
  dismissLootReveal: () => game.dismissLootReveal(),
  toggleCinematic: () => game.toggleCinematic(),
  setMusicEnabled: (enabled) => game.setMusicEnabled(enabled),
  setVisualSetting: (key, enabled) => game.setVisualSetting(key, enabled),
  setOneHandEnabled: (enabled) => game.setOneHandEnabled(enabled),
  selectKeepsake: (id) => game.selectKeepsake(id),
  retryKeepsakes: () => { if (game.state === 'menu') game.refreshKeepsakes(); },
  setExperienceConsent: enabled => experience.setConsent(enabled),
  retryExperience: () => experience.enabled ? experience.flush() : experience.setConsent(true),
  sendExperienceFeedback: choice => experience.feedback(choice),
  setLeaderboardBoard: (board) => game.setLeaderboardBoard(board),
  setLeaderboardSelection: (selection) => game.setLeaderboardSelection(selection),
  claimLongTermChallenge: (challengeId) => game.claimLongTermChallenge(challengeId),
  investWeaponResonance: (weaponId) => game.investWeaponResonance(weaponId),
  upgrade: (upgradeId) => game.performUpgrade(upgradeId)
});

ui.updateUpgradeOptions(game.gems, game.progression, game.getWeaponUpgradeState());
game.refreshLeaderboard();
ui.updateLongTermChallenges(game.getLongTermState());
ui.updateQuickBest(game.quickProgress, game.quickSaveFailed);
ui.updateKeepsakes(game.getKeepsakesView());
dailyChallenge.refresh();
game.refreshCampaignSave();
document.addEventListener('visibilitychange', () => {
  game.setPageVisible(document.visibilityState !== 'hidden');
  if (document.hidden) ui.pauseMenuMedia();
  if (!document.hidden && game.state === 'menu') { dailyChallenge.refresh(); game.refreshCampaignSave(); }
  if (document.hidden) void experience.flush({ keepalive: true });
});
window.addEventListener('pagehide', () => { void experience.flush({ keepalive: true }); });
window.addEventListener('storage', (event) => {
  if (event.key === CAMPAIGN_SAVE_KEY || event.key === null) game.refreshCampaignSave();
  if (game.state === 'menu' && (event.key === KEEPSAKES_KEY || event.key === null)) game.refreshKeepsakes();
  if (event.key === EXPERIENCE_KEY || event.key === null) experience.syncPreference();
});
ui.showMenu(true);
game.startLoop();
requestAnimationFrame(() => experience.markReady(performance.now()));
void experience.initialize();

window.pixelShootingAdventure = game;
