import { evolutions, fusionOf } from './quick-synergy.js';
import { createChallengeRandom } from './daily-challenge.js';

// Run-local choices use independent streams. A shared roll reproduces the room,
// relics and encounter, even when two players take different actions.
export function parseRoll(hash) {
  const match = /^#rift1=([0-9a-z]{1,10})\.([0-9a-z]{1,6})$/.exec(hash);
  return match && { formation: parseInt(match[1], 36), seed: parseInt(match[2], 36) };
}

export function rollRandom(rush, stage, pack) {
  return createChallengeRandom({ ruleVersion: 'rift1', day: rush.seed }, stage, pack);
}

export function createRush(seed) {
  const r = { seed, streak: 0, peak: 0, windowMs: 0, slow: 0, parries: 0, surge: 0, art: -1,
    trial: -1, effects: [], queue: [], highlight: null, title: '', titleMs: 0 };
  const draw = rollRandom(r, 0, 0);
  r.room = 2 + Math.floor(draw() * 2);
  r.pack = 1 + Math.floor(draw() * 2);
  r.reward = Math.floor(draw() * 3);
  r.goal = Math.floor(draw() * 4);
  return r;
}

const goals = ['无伤通关', '60 秒通关', '连破 5 敌', '格挡 3 次'];

export function reportRush(run, victory) {
  const m = run.breaker, r = m.rush;
  if (!r) return;
  const complete = [victory && m.hits === 0, victory && run.activeMs <= 60000, r.peak >= 5, r.parries >= 3];
  const stars = complete.filter(Boolean).length;
  return { grade: victory ? ['B', 'A', 'S', 'SS', 'SSS'][stars] : '未通关', complete,
    goal: goals[r.goal], won: complete[r.goal], peak: r.peak, parries: r.parries,
    clip: r.highlight?.title, art: r.art >= 0 ? artName(r.art) : '',
    hash: '#rift1=' + run.formation.toString(36) + '.' + r.seed.toString(36) };
}

const artName = id => evolutions[id].art ?? evolutions[id].name;

export function rushView(r) {
  if (!r) return null;
  const art = Math.max(r.art, r.trial);
  return { slow: r.slow, art: art >= 0 ? artName(art) : '', goal: goals[r.goal], surge: r.surge,
    treasure: r.treasure && { ...r.treasure }, effects: r.effects.map(e => ({ ...e })),
    title: r.titleMs > 0 ? r.title : '', titleMs: r.titleMs, hunt: r.hunt };
}

function announce(r, title, priority = 0) {
  r.title = title;
  r.titleMs = 930;
  if (priority > (r.highlight?.priority ?? 0)) r.highlight = { title, priority };
}

const center = t => ({ x: t.x + t.width / 2, y: t.y + t.height / 2 });

export function enterRushRoom(game, r) {
  const run = game.quickRun;
  // When the initial cut clears a pack, show the star's impact where it landed.
  // Damage and chain targets must never cross over into the next formation.
  for (const q of r.queue) {
    if (!q.hop && q.target) showImpact(r, q, center(q.target));
  }
  r.queue.length = 0;
  r.hunt = 0;
  r.windowMs = 0;
  if (!run.pack) {
    r.effects.length = 0;
    r.slow = r.titleMs = 0;
    r.art = evolutions.indexOf(fusionOf(run.breaker));
    if (!game.boss) announce(r, '挑战 · ' + goals[r.goal]);
    else if (r.art >= 0) {
      r.trial = -1;
      r.treasure = null;
      game.chargeTimebreak(5);
      announce(r, '觉醒 · ' + artName(r.art));
    }
  }
  if (run.stage === r.room && run.pack === r.pack) {
    const enemy = game.enemies.at(-1);
    enemy.crowned = true;
    enemy.maxHealth = enemy.health = Math.ceil(enemy.health * 1.25);
    r.hunt = 4100;
    announce(r, '击破金冠 · 夺取星核');
  }
}

export function perfectRush(r) {
  if (!r || r.slow > 0) return;
  r.slow = 950;
  announce(r, '完美闪避 · 超时空', 6);
}

export function castRush(game, r, cuts) {
  const art = Math.max(r.art, r.trial);
  if (art < 0) return;
  r.trial = -1;
  // Part of the ordinary strike lands in the delayed impacts. The boss can
  // still finish a pattern while the hunter gets the first evolution for free.
  for (const cut of cuts) if (cut.targetOnly === game.boss) cut.damage -= 10;
  const start = center(game.player);
  const target = cuts[0].targetOnly;
  const styles = [[0], [1, 1, 1], [2, 2], [2, 1, 0]][art];
  for (const [i, style] of styles.entries()) {
    r.queue.push({ ...start, target, style, delay: 95 + 120 * i, side: i ? 1 : -1,
      damage: art === 3 ? 5 : [18, 6, 9][style] });
  }
  // Prefer the player's build to a borrowed strike or seven quick kills.
  // A full eight-enemy streak (priority 9) remains the standout moment.
  announce(r, artName(art), r.art >= 0 ? 8.5 : 7);
  game.audio?.playAccent?.('ascend', 280, [146, 880, 554, 392][art], 0.36, 0.065);
}

export function rushKill(game, r, enemy, projectile) {
  const at = center(enemy);
  if (r.hunt && enemy.crowned) {
    r.hunt = 0;
    r.treasure = { ...at, left: 380 };
    game.audio?.playAccent?.('treasure', 400, 1175, 0.38, 0.06);
  }
  r.streak = r.windowMs > 0 ? r.streak + 1 : 1;
  r.peak = Math.max(r.peak, r.streak);
  r.windowMs = 580;
  if (r.streak >= 3) {
    r.surge = 440;
    announce(r, (projectile?.timebreak ? '裂时斩' : '星爆') + ' · ' + r.streak + ' 连破', r.streak + 1);
    game.audio?.playAccent?.('cascade', 60, 330 * 2 ** (Math.min(9, r.streak) / 6), 0.19, 0.045);
  }
  // One front per pack. Pending attacks are consumed only in projectile time,
  // never inside a death callback while the collision loop owns the arrays.
  const hop = projectile?.hop ?? 0;
  if (hop < 3 && (projectile?.timebreak || projectile?.countered || projectile?.flare || r.streak >= 3)
    && !r.queue.some(q => q.hop)) {
    r.queue.push({ ...at, style: 3, delay: 82, damage: 9, hop: hop + 1 });
  }
}

function showImpact(r, q, { x, y }) {
  r.effects.push({ style: q.style, x, y, sx: q.x, sy: q.y, side: q.side, left: 440 });
}

export function tickRush(game, r, elapsed, moving, projectileMs) {
  r.surge = Math.max(0, r.surge - elapsed);
  r.titleMs = Math.max(0, r.titleMs - elapsed);
  r.windowMs = Math.max(0, r.windowMs - elapsed);
  if (r.effects.length) r.effects = r.effects.filter(e => (e.left -= elapsed) > 0);
  if (game.state !== 'playing') return;
  if (moving) r.slow = Math.max(0, r.slow - elapsed);
  if (r.hunt && (r.hunt = Math.max(0, r.hunt - moving)) === 0) {
    for (const e of game.enemies) e.crowned = false;
  }
  // The dropped star homes to the hunter. Stopping mid-flight preserves it.
  if (r.treasure && (r.treasure.left -= projectileMs) <= 0) {
    r.treasure = null;
    r.trial = r.reward;
    game.chargeTimebreak(5);
    announce(r, '下一斩 · ' + artName(r.trial), 3);
  }
  if (projectileMs <= 0) return;
  for (let i = r.queue.length - 1; i >= 0; i--) {
    const q = r.queue[i];
    if ((q.delay -= projectileMs) > 0) continue;
    r.queue.splice(i, 1);
    const target = q.target?.health > 0 ? q.target : game.getNearestEntityTarget(q);
    if (!target || target.health <= 0) continue;
    const { x, y } = center(target);
    if (q.hop && Math.hypot(x - q.x, y - q.y) > 220) continue;
    const { style, hop, damage } = q;
    const radius = style === 0 ? 145 : 0;
    const color = ['#ff923d', '#b895ff', '#42ffcf', '#58dbff'][style];
    showImpact(r, q, { x, y });
    game.pushPlayerProjectiles([{ owner: 'player', weaponId: 'basic_knife', triggered: true,
      x: x - 12, y: y - 12, width: 24, height: 24, vx: 0, vy: 0, lifeMs: 100, ageMs: 0,
      timebreak: true, hiddenProjectile: true, targetOnly: target, color, damage, hop, pierceLeft: 1,
      chainJumps: style === 1 ? 4 : 0, chainRadius: 640, blastRadius: radius }]);
    game.particles.shatter?.(x, y, color, radius ? 26 : 10);
    game.audio?.playAccent?.('burst', 70, [110, 660, 440, 784][style], 0.16, 0.046);
  }
}
