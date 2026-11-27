import { GameEngine } from '/js/game/game-engine.js';
import { UIController } from '/js/game/ui-controller.js';

// Authored capture of real engine behavior. No profile storage, ranked ticket or score upload.
const page = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html');
document.body.append(page.getElementById('gameShell'));
const ui = new UIController();
const game = new GameEngine(ui.refs.gameCanvas, ui, {
  storage: { getItem: () => null, setItem() {} }, audio: {}, leaderboardClient: null
});
const canvas = ui.refs.gameCanvas;
const context = canvas.getContext('2d');
const frameMs = 1000 / 30;
const phases = [
  { until: 1100, text: '行动时，危险也在靠近', move: [0, 0], fire: false },
  { until: 3500, text: '松开控制，停住观察', move: [0, 0], fire: false },
  { until: 4400, text: '看清路线，向侧面让开', move: [0, 1], fire: false },
  { until: 7700, text: '开火反击，也会推进时间', move: [-1, 0], fire: true }
];
let elapsed = 0;
let finishAt = 7700;
let capturing = false;
let lastTick = 0;
const readback = [];
game.start('quick', '演示', { dailyChallenge: { day: '2026-09-06', ruleVersion: 'daily-v2' } });
game.skipTutorial();
game.player.x = 310;
game.player.y = 300;
const enemy = game.enemies[0];
enemy.x = 530;
enemy.y = 300;
enemy.attackInitialDelayMs = 0;
game.hostileAttackDirector.updateSource(enemy, { player: game.player, projectiles: game.enemyProjectiles, deltaMs: 0, worldTimeMs: 0 });
// Start the authored scene at readiness, retaining the full real warning and attack.
enemy.attackState.cooldownMs = 0;

function paint() {
  game.renderer.render(game.getSnapshot());
  context.save();
  context.fillStyle = 'rgba(3, 12, 18, 0.94)';
  context.fillRect(0, 0, 800, 66);
  context.fillStyle = '#e9fff8';
  context.font = 'bold 26px "Microsoft YaHei", sans-serif';
  context.fillText(phases.find(phase => elapsed < phase.until)?.text ?? '你行动，世界才行动', 24, 42);
  context.fillStyle = '#bdd6cd';
  context.font = '15px "Microsoft YaHei", sans-serif';
  context.fillText('实机画面 · 脚本操作 · 不计分演示', 24, 580);
  context.restore();
}

function frame(timestamp = 0) {
  if (capturing && elapsed < finishAt && timestamp - lastTick >= frameMs - 1) {
    lastTick = timestamp;
    const phase = phases.find(item => elapsed < item.until);
    const movement = elapsed < 1100 ? [Math.cos(elapsed / 100), Math.sin(elapsed / 100)] : phase.move;
    game.input.setVirtualMovement(...movement);
    game.input.setVirtualButton('Space', phase.fire);
    game.update(frameMs);
    game.input.endFrame();
    if (!game.enemies.some(item => item.id === enemy.id)) finishAt = Math.min(finishAt, elapsed + 600);
    readback.push({
      elapsed, phase: phase.text, worldTimeMs: game.worldTimeMs, health: game.player.health,
      player: { x: game.player.x, y: game.player.y },
      enemy: game.enemies.find(item => item.id === enemy.id)?.health ?? 0,
      threats: game.enemyProjectiles.map(item => ({ x: item.x, y: item.y, type: item.primitive })),
      attack: enemy.attackState?.phase, kills: game.score
    });
    elapsed += frameMs;
  }
  paint();
  requestAnimationFrame(frame);
}
frame();

globalThis.entryDemoCapture = {
  game,
  async record() {
    const mimeType = 'video/webm;codecs=vp9';
    if (!MediaRecorder.isTypeSupported(mimeType)) throw new Error('VP9 capture is not supported');
    const stream = canvas.captureStream(30);
    const chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1200000 });
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const done = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    lastTick = performance.now();
    capturing = true;
    await new Promise(resolve => {
      const check = () => elapsed >= finishAt ? resolve() : requestAnimationFrame(check);
      check();
    });
    capturing = false;
    game.input.cancelAll();
    recorder.stop();
    await done;
    for (const track of stream.getTracks()) track.stop();
    return { bytes: Array.from(new Uint8Array(await new Blob(chunks, { type: mimeType }).arrayBuffer())), readback };
  }
};
