// Paired input simulation, not a human playtest or a browser performance test.
// Each strategy uses the same starts, upgrades and enemy-avoidance rule.
import assert from 'node:assert/strict';
import { makeQuickEngine } from '../tests/helpers/quick-play-harness.mjs';
import { SHARDS, STOP_MS } from '../js/game/timebreak.js';

// Example: node scripts/quick-feel-sim.mjs --paths --fps=60
const fps = Number(process.argv.find(arg => arg.startsWith('--fps='))?.slice(6) ?? 20);
assert.ok(Number.isInteger(fps) && fps >= 20 && fps <= 240, 'Expected --fps=20 through --fps=240');
const stepMs = 1000 / fps;
const choices = ['power', 'pierce', 'vitality'];

function movement(engine, t) {
  const p = engine.player;
  let x = Math.cos(t * 0.5), y = Math.sin(t * 0.5);
  for (const enemy of engine.getCombatTargets()) {
    const dx = p.x - enemy.x, dy = p.y - enemy.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    if (d < 150) {
      x += 2 * dx / d;
      y += 2 * dy / d;
    }
  }
  if (p.x < 80) x += 3;
  if (p.x > 700) x -= 3;
  if (p.y < 70) y += 3;
  if (p.y > 510) y -= 3;
  return [x, y].map(axis => Math.abs(axis) > 0.25 ? Math.sign(axis) : 0);
}

function play(style, run, picks = choices) {
  let seed = 1234 + run * 21;
  // Some encounter factories use Math.random directly. Scope this to the CLI process.
  const original = Math.random;
  try {
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const { engine } = makeQuickEngine();
    engine.quickProgress.tutorialComplete = true;
    engine.quickProgress.runs = run;
    engine.start('quick');
    const { quickRun, input } = engine;
    const meter = quickRun.breaker;
    let frame = 0, bossFrames = 0, signature = false, phaseFrames = 0;
    while (engine.state === 'playing' && frame < 200 * fps) {
      if (quickRun.awaitingChoice) assert.ok(engine.chooseQuickUpgrade(picks[quickRun.stage - 1]));
      if (engine.boss) {
        bossFrames++;
        const { attackState, signature: move, phase } = engine.boss;
        if (phase === 2) phaseFrames++;
        if (attackState?.patternId === move && attackState.phase === 'recover') signature = true;
      }
      const stop = style === 'timebreak' && meter.charge >= SHARDS && meter.rest < STOP_MS;
      input.setVirtualButton('Space', !stop);
      input.setVirtualMovement(...(stop || style === 'stationary' ? [0, 0] : movement(engine, frame * stepMs / 1000)));
      engine.update(stepMs);
      input.endFrame();
      frame++;
    }
    assert.equal(engine.state, 'gameover', style + ' timed out on run ' + run);
    return { win: engine.runStage === 'quick_victory', seconds: Math.round(frame * stepMs / 1000),
      score: engine.score, hits: meter.hits, casts: meter.casts, signature,
      bossSeconds: bossFrames * stepMs / 1000, secondPhase: phaseFrames * stepMs / 1000 };
  } finally {
    Math.random = original;
  }
}

const results = ['stationary', 'moving', 'timebreak'].map(style => {
  const rows = Array.from({length: 12}, (_, i) => play(style, i + 1));
  const mean = key => Number((rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(2));
  return { style, runs: rows.length, victories: rows.filter(r => r.win).length, meanSeconds: mean('seconds'),
    meanScore: mean('score'), meanHits: mean('hits'), meanCasts: mean('casts') };
});
console.table(results);

// Every ordered pick sequence faces all three guardians with identical seeds.
if (process.argv.includes('--paths')) {
  const matrix = [];
  for (const first of choices) for (const second of choices) for (const third of choices) {
    const path = [first, second, third];
    const rows = [0, 1, 2].map(i => play('timebreak', i, path));
    matrix.push({ picks: path.join(' / '), victories: rows.filter(row => row.win).length,
      signatures: rows.filter(row => row.signature).length,
      minPhase2: Number(Math.min(...rows.map(row => row.secondPhase)).toFixed(2)),
      bossSeconds: rows.map(row => row.bossSeconds.toFixed(1)).join(' / '),
      totalSeconds: rows.map(row => row.seconds).join(' / ') });
  }
  console.table(matrix);
  console.log(JSON.stringify({ fps, paths: matrix.length, runs: 3 * matrix.length,
    victories: matrix.reduce((n, row) => n + row.victories, 0),
    fullSignatures: matrix.reduce((n, row) => n + row.signatures, 0) }));
}
