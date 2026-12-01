import { hostileAttackIntersectsRect } from './hostile-attack-system.js';
import { WORLD } from './world-data.js';

const PRACTICE_WARNING_MS = 750;
const PRACTICE_BOLT_SPEED = 140;
const PRACTICE_BOLT_SIZE = 12;
const OBSERVE_MS = 250;

export const TUTORIAL_HINTS = Object.freeze({
  move: '① 移动一小段：WASD / 方向键，手机拖动左侧摇杆。',
  freeze: '② 松开移动和开火，观察「时间静止」。你可以放心思考。',
  shoot: '③ 空格 / 点击战场，手机按「发射」。开火也会推进时间。',
  dodge: '④ 松开移动和发射，先停住观察。接下来是一次不扣血的躲避练习。'
});

export function createTutorial(enabled = false) {
  return { active: Boolean(enabled), step: 'move', distance: 0, stillMs: 0, shotBaseline: 0, practice: null };
}

export function advanceTutorial(tutorial, input = {}) {
  if (!tutorial.active) return;
  if (tutorial.step === 'move') {
    tutorial.distance += input.movementDistance ?? 0;
    if (tutorial.distance >= 24) tutorial.step = 'freeze';
  } else if (tutorial.step === 'freeze') {
    tutorial.stillMs = input.worldDeltaMs === 0 && input.actionsReleased !== false
      ? tutorial.stillMs + (input.deltaMs ?? 0) : 0;
    if (tutorial.stillMs >= 250) {
      tutorial.step = 'shoot';
      tutorial.shotBaseline = input.attackOrdinal ?? 0;
    }
  } else if (tutorial.step === 'shoot') {
    if ((input.attackOrdinal ?? 0) > tutorial.shotBaseline) {
      tutorial.step = 'dodge';
      tutorial.practice = { phase: 'observe', stillMs: 0, telegraph: null, projectile: null };
    }
  } else if (tutorial.step === 'dodge' && input.player) {
    advanceDodgePractice(tutorial, input);
  }
}

export function tutorialBlocksCombat(tutorial) {
  return tutorial?.active === true;
}

export function skipTutorial(tutorial) {
  tutorial.active = false;
  tutorial.practice = null;
}

// Practice stays outside combat collections: firing cannot erase it, and touching it
// cannot consume shields, deal damage, award a dodge or affect a ranked run.
function advanceDodgePractice(tutorial, { player, worldDeltaMs = 0, deltaMs = 0, actionsReleased = true }) {
  const practice = tutorial.practice;
  if (!practice) return;
  if (practice.phase === 'observe' || practice.phase === 'retry') {
    practice.stillMs = worldDeltaMs === 0 && actionsReleased ? practice.stillMs + deltaMs : 0;
    if (practice.stillMs >= OBSERVE_MS) tutorial.practice = createDodgePractice(player);
    return;
  }
  if (worldDeltaMs <= 0) return;

  practice.offLane = Math.abs(player.y + player.height / 2 - practice.target.y)
    > player.height / 2 + PRACTICE_BOLT_SIZE / 2 + 4;
  if (practice.phase === 'warning') {
    practice.telegraph.ageMs = Math.min(PRACTICE_WARNING_MS, practice.telegraph.ageMs + worldDeltaMs);
    if (practice.telegraph.ageMs >= PRACTICE_WARNING_MS) {
      practice.phase = 'flight';
      practice.projectile = {
        owner: 'enemy', hostileAttack: true, primitive: 'aimed', counterKind: 'dodge',
        visualKind: 'tutorial-dodge', x: practice.telegraph.x1 - PRACTICE_BOLT_SIZE / 2,
        y: practice.target.y - PRACTICE_BOLT_SIZE / 2,
        width: PRACTICE_BOLT_SIZE, height: PRACTICE_BOLT_SIZE,
        vx: practice.direction * PRACTICE_BOLT_SPEED, vy: 0
      };
    }
    practice.previousPlayer = { x: player.x, y: player.y };
    // The first flight position is visible for a frame, including after an action pulse.
    return;
  }

  const bolt = practice.projectile;
  const previousX = bolt.x + bolt.width / 2;
  bolt.x += bolt.vx * worldDeltaMs / 1000;
  // Sweep relative to player movement, so an action pulse cannot tunnel through them.
  const sweptPath = {
    collisionShapes: [{ type: 'line',
      x1: previousX + player.x - practice.previousPlayer.x,
      y1: practice.target.y + player.y - practice.previousPlayer.y,
      x2: bolt.x + bolt.width / 2, y2: practice.target.y, width: PRACTICE_BOLT_SIZE }]
  };
  practice.previousPlayer = { x: player.x, y: player.y };
  if (hostileAttackIntersectsRect(sweptPath, player)) {
    retryDodgePractice(practice, '碰到了练习弹，不扣血。松开操作再试：看弹丸从哪边飞来，向上或向下避开。');
    return;
  }
  const passedTarget = (bolt.x + bolt.width / 2 - practice.target.x) * practice.direction > 40;
  if (passedTarget) {
    // Use the same safe-lane condition as the "already clear" hint, without a hidden distance gate.
    if (practice.offLane) skipTutorial(tutorial);
    else retryDodgePractice(practice, '练习不扣血。松开操作，再试一次看弹丸从哪边飞来，向上或向下避开。');
  }
}

function createDodgePractice(player) {
  const target = { x: player.x + player.width / 2, y: player.y + player.height / 2 };
  const direction = target.x <= WORLD.width / 2 ? -1 : 1;
  return {
    phase: 'warning', target, direction, offLane: false,
    previousPlayer: { x: player.x, y: player.y }, projectile: null,
    telegraph: {
      kind: 'line', counterKind: 'dodge', width: 2, ageMs: 0, chargeMs: PRACTICE_WARNING_MS,
      x1: target.x - direction * 220, y1: target.y,
      x2: target.x + direction * 50, y2: target.y
    }
  };
}

function retryDodgePractice(practice, hint) {
  practice.phase = 'retry';
  practice.stillMs = 0;
  practice.hint = hint;
  practice.telegraph = null;
  practice.projectile = null;
}

export function getTutorialView(tutorial) {
  if (!tutorial?.active) return null;
  const practice = tutorial.practice;
  let hint = TUTORIAL_HINTS[tutorial.step];
  if (practice?.phase === 'retry') hint = `④ ${practice.hint}`;
  else if (practice?.phase === 'warning' || practice?.phase === 'flight') {
    hint = practice.offLane
      ? '④ 已让开！保持错开的位置，继续移动或发射，让练习弹越过原位。停下仍可冻住它。'
      : '④ 留意发亮的弹头，向上或向下移动躲开练习弹。停下随时能冻住它，碰到不扣血。';
  }
  return { step: tutorial.step, hint,
    telegraph: practice?.phase === 'warning' && practice.telegraph ? { ...practice.telegraph } : null,
    projectile: practice?.projectile ? { ...practice.projectile } : null };
}
