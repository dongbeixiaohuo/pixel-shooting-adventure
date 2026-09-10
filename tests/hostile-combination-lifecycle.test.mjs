import test from 'node:test';
import assert from 'node:assert/strict';
import { HostileAttackDirector, HostileThreatBudget } from '../js/game/hostile-attack-system.js';
import { updateProjectiles } from '../js/game/motion-system.js';

test('Atlas naturally follows its advancing gate with both gap shots while the same-source gate remains live', () => {
  const source = { id:'atlas-live-owner', attackProfileId:'atlas_gatekeeper',
    x:580, y:240, width:48, height:48, health:50, maxHealth:100, damage:20 };
  const player = { x:200, y:300, width:20, height:20 };
  const director = new HostileAttackDirector();
  director.setBossMode(true);
  const frame = {sources:[source], player, projectiles:[], deltaMs:16,
    timeState:{playerAttackCount:1, actionPulseMs:1}};
  const observed = new Set();
  const gapEmissions = [];
  for (let elapsed = 0; elapsed < 12000; elapsed += 16) {
    director.update(frame);
    for (const entity of frame.projectiles) {
      if (observed.has(entity.visualKind)) continue;
      observed.add(entity.visualKind);
      if (entity.visualKind === 'atlas_gap_marker' || entity.visualKind === 'atlas_gap_laser') {
        const wall = frame.projectiles.find(candidate => candidate.visualKind === 'atlas_advancing_gate'
          && !candidate.expired && !candidate.removed && candidate.sourceId === entity.sourceId);
        gapEmissions.push({visual:entity.visualKind, withLiveOwnGate:Boolean(wall),
          threat:director.budget.reserved, limit:director.budget.limit});
      }
    }
    updateProjectiles(frame.projectiles, 16, player, {targets:frame.sources,
      onExpire:entity => director.onEntityRemoved(entity)});
    if (source.attackState.rotationIndex >= 2) break;
  }
  assert.deepEqual(gapEmissions.map(entry=>entry.visual), ['atlas_gap_marker','atlas_gap_laser']);
  assert.ok(gapEmissions.every(entry=>entry.withLiveOwnGate), 'the laser uses its advertised moving gate');
  assert.ok(gapEmissions.every(entry=>entry.threat <= entry.limit));
  director.clear(frame); director.clear(frame);
  assert.equal(director.budget.reserved,0);
  assert.equal(frame.projectiles.length,0);
});

test('a full-field cast permits only its owner to reserve a non-full-field follow-up, within the total limit', () => {
  const budget = new HostileThreatBudget();
  assert.equal(budget.reserve({castId:'gate',sourceId:'boss-a',cost:4,fullScreen:true}),true);
  assert.equal(budget.reserve({castId:'own-laser',sourceId:'boss-a',cost:3}),true);
  assert.equal(budget.reserve({castId:'other-laser',sourceId:'boss-b',cost:3}),false);
  assert.equal(budget.reserve({castId:'unknown-laser',cost:3}),false);
  assert.equal(budget.reserve({castId:'another-gate',sourceId:'boss-a',cost:4,fullScreen:true}),false);
  assert.equal(budget.reserve({castId:'other-light',sourceId:'boss-b',cost:1}),true);
  assert.equal(budget.reserve({castId:'own-heavy-1',sourceId:'boss-a',cost:4}),true);
  assert.equal(budget.reserve({castId:'own-heavy-2',sourceId:'boss-a',cost:4}),true);
  assert.equal(budget.reserved,16);
  assert.equal(budget.reserve({castId:'overflow',sourceId:'boss-a',cost:1}),false);
  budget.release('gate');
  assert.equal(budget.fullScreenCastId,null);
  assert.equal(budget.release('gate'),false);
  budget.reset();
  assert.equal(budget.reserved,0);
  assert.equal(budget.reserve({castId:'other-new-gate',sourceId:'boss-b',cost:4,fullScreen:true}),true);
  assert.equal(budget.reserve({castId:'old-owner',sourceId:'boss-a',cost:3}),false);
});

test('a full-field cast still waits for heavy work that was reserved before it, even from the same owner', () => {
  const budget = new HostileThreatBudget();
  assert.equal(budget.reserve({castId:'own-heavy',sourceId:'boss-a',cost:3}),true);
  assert.equal(budget.reserve({castId:'own-gate',sourceId:'boss-a',cost:4,fullScreen:true}),false);
  assert.equal(budget.reserve({castId:'other-gate',sourceId:'boss-b',cost:4,fullScreen:true}),false);
  assert.equal(budget.release('own-heavy'),true);
  assert.equal(budget.reserve({castId:'gate-with-invalid-owner',sourceId:'',cost:4,fullScreen:true}),true);
  assert.equal(budget.reserve({castId:'invalid-owner-follow-up',sourceId:'',cost:3}),false);
});
