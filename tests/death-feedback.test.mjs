import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuickEngine } from './helpers/quick-play-harness.mjs';
import { resolveIncomingDamage } from '../js/game/combat-system.js';

function lethalScene(mode = 'quick') {
  const result = makeQuickEngine();
  result.engine.start(mode);
  result.engine.player.health = 1;
  result.engine.player.shieldCharges = 0;
  result.engine.player.invulnerableMs = 0;
  result.engine.enemies = [];
  result.engine.boss = null;
  return result;
}

function shot(player, overrides = {}) {
  return { owner: 'enemy', x: player.x, y: player.y, width: 8, height: 8, damage: 20, ...overrides };
}

test('incoming damage reports the actual collider, not an adjacent enemy or later ignored hit', () => {
  const { engine } = lethalScene();
  const firstChecked = shot(engine.player, { sourceId: 'actual' });
  const others = shot(engine.player, { sourceId: 'ignored' });
  const events = [];
  const outcome = resolveIncomingDamage({ player: engine.player, progression: engine.progression,
    enemies: [], boss: null, enemyProjectiles: [others, firstChecked],
    onDamage: (_player, damage, source) => events.push({ damage, source }) });
  assert.equal(outcome.dead, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].source?.kind, 'projectile');
  assert.equal(events[0].source?.entity, firstChecked);
});

test('lethal hostile attack gives a copied cause and the authored counter hint even after its source is gone', () => {
  const { engine, ui } = lethalScene();
  const projectile = shot(engine.player, { hostileAttack: true, primitive: 'beam', counterKind: 'reposition', sourceId: 'boss-1', sourceName: '回响守卫', profileId: 'missing-old-profile' });
  engine.enemyProjectiles.push(projectile);
  engine.quickRun.choices = ['power', 'pierce'];
  engine.handleEnemyDamage();
  assert.equal(engine.state, 'gameover');
  const feedback = ui.last.showGameOver[3];
  assert.match(feedback?.cause ?? '', /回响守卫.*光束/);
  assert.match(feedback.hint, /离开.*危险区域/);
  assert.match(feedback.growth, /刀光更狠.*一刃穿行/);
  projectile.sourceName = '后续改名';
  projectile.counterKind = 'parry';
  assert.doesNotMatch(feedback.cause, /后续改名/);
  assert.match(feedback.hint, /离开/);
  engine.restart();
  engine.finishQuickRun(true);
  assert.equal(ui.last.showGameOver[3]?.cause, '');
  assert.doesNotMatch(ui.last.showGameOver[3]?.growth ?? '', /刀光更狠/);
});

test('shield absorption and invulnerability do not create death feedback', () => {
  for (const protection of ['shieldCharges', 'invulnerableMs']) {
    const { engine } = lethalScene();
    engine.player[protection] = 1;
    engine.enemyProjectiles.push(shot(engine.player));
    engine.handleEnemyDamage();
    assert.equal(engine.state, 'playing');
    assert.equal(engine.deathFeedback, null);
  }
});

test('enemy and boss contact deaths identify contact rather than inventing a projectile', () => {
  for (const mode of ['normal', 'survival', 'quick']) {
    for (const kind of ['enemy', 'boss']) {
      const { engine, ui } = lethalScene(mode);
      const source = { id: kind, name: kind === 'boss' ? '守门者' : '棘跃兽', ...shot(engine.player), width: 32, height: 32 };
      if (kind === 'boss') engine.boss = source;
      else engine.enemies.push(source);
      engine.handleEnemyDamage();
      const feedback = ui.last.showGameOver[3];
      assert.match(feedback?.cause ?? '', new RegExp(`${source.name}.*接触`));
      assert.match(feedback.hint, /拉开距离/);
    }
  }
});

test('legacy projectiles honestly use generic damage information without guessing source identity', () => {
  const { engine, ui } = lethalScene();
  engine.enemyProjectiles.push(shot(engine.player));
  engine.enemies.push({ id: 'nearby', name: '不相关的敌人', x: 700, y: 400, width: 20, height: 20 });
  engine.handleEnemyDamage();
  const feedback = ui.last.showGameOver[3];
  assert.match(feedback?.cause ?? '', /敌方弹体/);
  assert.doesNotMatch(feedback.cause, /不相关的敌人/);
  assert.doesNotMatch(feedback.hint, /可以弹反|不能弹反/);
});
