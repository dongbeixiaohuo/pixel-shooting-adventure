export const CHAPTER_BEATS = Object.freeze(['encounter', 'crossfire', 'supply', 'elite', 'boss']);

export const SUPPLY_OFFERS = Object.freeze([
  Object.freeze({ id: 'repair', name: '生命织补', detail: '恢复 35% 最大生命', color: '#72f1d0', x: 238 }),
  Object.freeze({ id: 'capacitor', name: '余辉扩容', detail: '余辉上限 +60ms 并充满', color: '#9cf7ff', x: 376 }),
  Object.freeze({ id: 'guard', name: '棱镜护盾', detail: '获得 1 层护盾', color: '#fff2a8', x: 514 })
]);

export function chapterBeat(level) {
  return Number.isInteger(level) && level >= 1 && level <= 55
    ? CHAPTER_BEATS[(level - 1) % 5]
    : null;
}

export function isSupplyLevel(level) {
  return chapterBeat(level) === 'supply';
}

export function createSupplyAltars() {
  return SUPPLY_OFFERS.map(offer => ({ ...offer, y: 230, width: 88, height: 96, active: true }));
}

export function applySupplyOffer(offer, state) {
  if (!offer) return null;
  const { player, progression, afterglow } = state;
  if (offer.id === 'repair') {
    const amount = Math.min(player.maxHealth - player.health, player.maxHealth * 0.35);
    player.health += amount;
    return { message: `生命织补：恢复 ${Math.round(amount)} 点生命。` };
  }
  if (offer.id === 'capacitor') {
    const capacity = state.afterglowCapacityMs + 60;
    afterglow.capacityMs = capacity;
    afterglow.remainingMs = capacity;
    return { afterglowCapacityMs: capacity, message: '余辉扩容：上限增加 60ms，并已充满。' };
  }
  if (offer.id === 'guard') {
    player.shieldCharges += 1;
    progression.shieldCharges = player.shieldCharges;
    return { message: '棱镜护盾：获得 1 层伤害抵消。' };
  }
  return null;
}
