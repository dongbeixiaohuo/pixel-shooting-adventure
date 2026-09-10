const ATTACK_LABELS = Object.freeze({
  aimed: '瞄准弹', spread: '散射弹', radial: '环形弹', curve: '弧线弹',
  return: '回返弹', split: '分裂弹', homing: '追踪弹', beam: '光束',
  zone: '区域攻击', charge: '冲锋攻击', attachment: '附着攻击', wall: '弹墙'
});

const COUNTER_HINTS = Object.freeze({
  parry: '用可弹反的刀刃迎击这类弹体，或侧移躲开；停下可先看清轨迹。',
  dodge: '停下观察轨迹，再向侧面让开；这类攻击不能弹反。',
  reposition: '先离开标记的危险区域，再寻找反击位置；不要在原地连续开火。'
});

// Only call for the hit that actually killed the player. Keep values, never live entities.
export function describeDeath({ kind, entity } = {}) {
  if (kind === 'enemy' || kind === 'boss') {
    const name = displayName(entity?.name) || (kind === 'boss' ? 'Boss' : '敌人');
    return Object.freeze({
      cause: `致死伤害：${name}的接触伤害。`,
      hint: '先停下确认身边的空隙，再拉开距离；不要与敌人身体重叠。'
    });
  }
  if (kind === 'projectile' && entity?.hostileAttack) {
    const name = displayName(entity.sourceName) || '敌人';
    const attack = ATTACK_LABELS[entity.primitive] ?? '攻击';
    return Object.freeze({
      cause: `致死伤害：${name}的${attack}。`,
      hint: COUNTER_HINTS[entity.counterKind] ?? '停下观察危险的方向，找到空隙后再行动。'
    });
  }
  return Object.freeze({
    cause: kind === 'projectile' ? '致死伤害：敌方弹体。' : '致死伤害：未能识别来源的攻击。',
    hint: '停下观察弹体方向，再侧移寻找空隙；不要持续朝危险处前进。'
  });
}

function displayName(value) {
  return typeof value === 'string' ? value.trim().slice(0, 64) : '';
}
