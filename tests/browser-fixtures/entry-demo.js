import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';
import { QUICK_PROGRESS_KEY } from '/js/game/quick-run-system.js';

// Record a real returning-player run. No score, enemies, health, cooldowns or
// charges are injected. Keep rendering randomness out of the input replay.
const page = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html');
document.body.append(document.importNode(page.getElementById('gameShell'), true));
const ui = new UIController();
let seed = 72;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const game = new GameEngine(ui.refs.gameCanvas, ui, {
  storage: { getItem: key => key === QUICK_PROGRESS_KEY ? '{"tutorialComplete":true}' : null, setItem() {} },
  random, audio: {}, leaderboardClient: null
});
game.start('quick', '演示');
const canvas = ui.refs.gameCanvas;
const ctx = canvas.getContext('2d');
const dt = 1000 / 30, leadIn = 431;

function play(frame) {
  const i = frame - leadIn;
  const angle = frame * dt * 1.25 / 1000 + 1.12;
  const stop = i >= 33 && i < 105;
  const slide = i >= 105 && i < 132;
  game.input.setVirtualButton('Space', !stop && !slide);
  game.input.setVirtualMovement(...(stop ? [0, 0] : slide ? [Math.cos(3.925), Math.sin(3.925)]
    : [Math.cos(angle), Math.sin(angle)]));
  game.update(dt);
  game.input.endFrame();
}

async function ready() {
  while (!game.areGameplayControlsEnabled()) await new Promise(requestAnimationFrame);
}

await ready();
for (let i = 0; i < leadIn; i++) play(i);
await ready();

globalThis.entryDemoCapture = {
  async checkArt() {
    const { battlefieldBackgrounds, characterSprites, weaponArt } = game.renderer;
    const images = [battlefieldBackgrounds.realms, ...characterSprites.images.values(), weaponArt.flight, weaponArt.contact];
    await Promise.all(images.map(image => image.decode()));
    return images.map(image => new URL(image.src).pathname);
  },
  next(i) {
    play(i + leadIn);
    const phase = i < 33 ? '击破蓄能，留意扑击' : i < 105 ? '松开控制，停住观察'
      : i < 132 ? '金翼展开，侧移释放裂时斩' : '继续开火，收下连击';
    game.renderer.render(game.getSnapshot());
    ctx.save();
    ctx.font = 'bold 24px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(3, 12, 25, 0.9)';
    ctx.fillRect(16, 16, ctx.measureText(phase).width + 36, 50);
    ctx.fillStyle = i < 105 ? '#8ffff6' : '#ffe595';
    ctx.fillRect(16, 16, 4, 50);
    ctx.fillText(phase, 34, 49);
    ctx.restore();
    return { png: canvas.toDataURL().split(',')[1], state: {
      phase, worldTimeMs: game.worldTimeMs, health: game.player.health,
      score: game.score, casts: game.quickRun.breaker.casts, armed: game.getSnapshot().quickRun.breaker.armed,
      threats: game.enemyProjectiles.map(p => [p.x, p.y, p.primitive])
    } };
  }
};
