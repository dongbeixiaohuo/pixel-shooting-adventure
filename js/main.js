import { GameEngine } from './game/game-engine.js';
import { UIController } from './game/ui-controller.js';

const canvas = document.getElementById('gameCanvas');
const ui = new UIController();
const game = new GameEngine(canvas, ui);

ui.bind({
  start: (mode, playerName) => game.start(mode, playerName),
  resume: () => game.resume(),
  restart: () => game.restart(),
  quit: () => game.quit(),
  openUpgrade: () => game.openUpgrade(),
  closeUpgrade: () => game.closeUpgrade(),
  openArmory: () => game.openArmory(),
  closeArmory: () => game.closeArmory(),
  toggleCinematic: () => game.toggleCinematic(),
  upgrade: (upgradeId) => game.performUpgrade(upgradeId)
});

ui.updateUpgradeOptions(game.gems, game.progression, game.getWeaponUpgradeState());
ui.updateStartLeaderboard(game.getSavedLeaderboard());
ui.showMenu(true);
game.startLoop();

window.pixelShootingAdventure = game;
