import { clamp } from '../core/math.js';
import { getChargeReleasePlan } from '../core/weapon-effect-profiles.js';

export function createPlayerAttackState() {
  return {
    phase: 'idle',
    weaponId: null,
    attackToken: null,
    startedByPress: false,
    startedAtMs: 0,
    releaseAtMs: 0,
    queue: [],
    thresholdIndex: 0
  };
}

export function cancelPlayerAttack() {
  return createPlayerAttackState();
}

export function updatePlayerAttack(current, input) {
  const weaponChanged = current.weaponId && current.weaponId !== input.weaponId;
  const state = weaponChanged ? createPlayerAttackState() : cloneState(current);
  state.weaponId = input.weaponId;

  const queuedCommands = drainDueQueue(state, input.nowMs);
  if (queuedCommands.length > 0 || state.queue.length > 0) {
    state.phase = state.queue.length > 0 ? 'releasing' : 'idle';
    return { state, commands: queuedCommands };
  }

  switch (input.profile.attackMode) {
    case 'automatic':
      return updateAutomatic(state, input);
    case 'burst':
      return updateBurst(state, input);
    case 'windup':
      return updateWindup(state, input);
    case 'charge':
      return updateCharge(state, input);
    default:
      throw new Error(`Unknown attack mode: ${input.profile.attackMode}`);
  }
}

function updateAutomatic(state, input) {
  if (!isShootRequested(input.shoot) || !input.cooldownReady) {
    return { state, commands: [] };
  }

  const attackToken = createAttackToken(input);
  return {
    state,
    commands: [fireCommand(input, attackToken, 0, input.profile.baseDamageScale ?? 1, true)]
  };
}

function updateBurst(state, input) {
  if (!isShootRequested(input.shoot) || !input.cooldownReady || state.phase !== 'idle') {
    return { state, commands: [] };
  }

  const attackToken = createAttackToken(input);
  state.queue = input.profile.burstOffsetsMs.map((offsetMs, sequenceIndex) => ({
    releaseAtMs: input.nowMs + offsetMs,
    sequenceIndex,
    damageScale: input.profile.baseDamageScale,
    release: { projectileCount: 1, chargeRatio: 0, finisherDamageScale: 0 },
    attackToken,
    pressed: Boolean(input.shoot.pressed),
    startsCycle: sequenceIndex === 0,
    endsCycle: sequenceIndex === input.profile.burstOffsetsMs.length - 1
  }));

  const commands = drainDueQueue(state, input.nowMs);
  state.phase = state.queue.length > 0 ? 'releasing' : 'idle';
  return { state, commands };
}

function updateWindup(state, input) {
  if (state.phase === 'idle' && isShootRequested(input.shoot) && input.cooldownReady) {
    state.phase = 'windup';
    state.startedByPress = Boolean(input.shoot.pressed);
    state.attackToken = createAttackToken(input);
    state.startedAtMs = input.nowMs;
    state.releaseAtMs = input.nowMs + input.profile.windupMs;
    return {
      state,
      commands: [{
        type: 'windup-start',
        durationMs: input.profile.windupMs,
        attackToken: state.attackToken
      }]
    };
  }

  if (state.phase === 'windup' && input.nowMs >= state.releaseAtMs) {
    state.phase = 'idle';
    const command = fireCommand(input, state.attackToken, 0, input.profile.baseDamageScale ?? 1, true);
    command.pressed = state.startedByPress;
    state.attackToken = null;
    return { state, commands: [command] };
  }

  return { state, commands: [] };
}

function updateCharge(state, input) {
  const commands = [];
  if (state.phase === 'idle' && isShootRequested(input.shoot) && input.cooldownReady) {
    state.phase = 'charging';
    state.startedByPress = Boolean(input.shoot.pressed);
    state.attackToken = createAttackToken(input);
    state.startedAtMs = input.nowMs;
    state.thresholdIndex = 0;
    commands.push({ type: 'charge-start', attackToken: state.attackToken });
  }

  if (state.phase !== 'charging') {
    return { state, commands };
  }

  const elapsedMs = Math.max(0, input.nowMs - state.startedAtMs);
  const rawRatio = clamp(elapsedMs / input.profile.charge.maxMs, 0, 1);
  while (
    state.thresholdIndex < input.profile.charge.thresholds.length
    && rawRatio >= input.profile.charge.thresholds[state.thresholdIndex]
  ) {
    commands.push({
      type: 'charge-threshold',
      attackToken: state.attackToken,
      threshold: input.profile.charge.thresholds[state.thresholdIndex]
    });
    state.thresholdIndex += 1;
  }

  const autoRelease = elapsedMs >= input.profile.charge.maxMs + input.profile.charge.autoReleaseDelayMs;
  if (input.shoot.released || autoRelease) {
    const release = getChargeReleasePlan(input.profile, rawRatio);
    commands.push({
      type: 'fire',
      startsCycle: true,
      endsCycle: true,
      attackToken: state.attackToken,
      sequenceIndex: 0,
      pressed: state.startedByPress,
      damageScale: release.projectileDamageScale,
      release
    });
    state.phase = 'idle';
    state.attackToken = null;
  }

  return { state, commands };
}

function fireCommand(input, attackToken, sequenceIndex, damageScale, endsCycle) {
  return {
    type: 'fire',
    startsCycle: true,
    endsCycle,
    pressed: Boolean(input.shoot.pressed),
    attackToken,
    sequenceIndex,
    damageScale,
    release: {
      projectileCount: input.profile.projectileCount ?? 1,
      chargeRatio: 0,
      finisherDamageScale: 0
    }
  };
}

function drainDueQueue(state, nowMs) {
  const commands = [];
  while (state.queue.length > 0 && state.queue[0].releaseAtMs <= nowMs) {
    commands.push({ type: 'fire', ...state.queue.shift() });
  }
  return commands;
}

function isShootRequested(shoot) {
  return Boolean(shoot.down || shoot.pressed);
}

function createAttackToken(input) {
  return `${input.weaponId}:${input.nowMs}`;
}

function cloneState(state) {
  return {
    ...state,
    queue: state.queue.map((entry) => ({
      ...entry,
      release: entry.release ? { ...entry.release } : undefined
    }))
  };
}
