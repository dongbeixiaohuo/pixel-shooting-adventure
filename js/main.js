import { GameEngine } from './game/game-engine.js';
import { LeaderboardClient } from './game/leaderboard-client.js';
import { MobileControls } from './game/mobile-controls.js';
import { UIController } from './game/ui-controller.js';

const canvas = document.getElementById('gameCanvas');
const ui = new UIController();
const game = new GameEngine(canvas, ui, {
  leaderboardClient: new LeaderboardClient()
});
const mobileControls = new MobileControls(document.getElementById('mobileControls'), game.input);

ui.bind({
  activateAudio: () => game.activateAudio(),
  start: (mode, playerName) => game.start(mode, playerName),
  resume: () => game.resume(),
  restart: () => game.restart(),
  quit: () => game.quit(),
  enterHiddenTrial: () => game.enterHiddenTrial(),
  finishFinale: () => game.finishFinale(),
  openUpgrade: () => game.openUpgrade(),
  closeUpgrade: () => game.closeUpgrade(),
  openArmory: () => game.openArmory(),
  closeArmory: () => game.closeArmory(),
  dismissLootReveal: () => game.dismissLootReveal(),
  toggleCinematic: () => game.toggleCinematic(),
  setMusicEnabled: (enabled) => game.setMusicEnabled(enabled),
  setLeaderboardBoard: (board) => game.setLeaderboardBoard(board),
  claimLongTermChallenge: (challengeId) => game.claimLongTermChallenge(challengeId),
  investWeaponResonance: (weaponId) => game.investWeaponResonance(weaponId),
  upgrade: (upgradeId) => game.performUpgrade(upgradeId)
});

ui.updateUpgradeOptions(game.gems, game.progression, game.getWeaponUpgradeState());
game.refreshLeaderboard();
ui.updateLongTermChallenges(game.getLongTermState());
ui.showMenu(true);
game.startLoop();

window.pixelShootingAdventure = game;
window.pixelShootingAdventure.mobileControls = mobileControls;
