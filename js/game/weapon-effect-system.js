const FIELD_CAPS = Object.freeze({
  void_rift: 3,
  corrosive_pool: 3,
  singularity: 3,
  rune_zone: 3
});

export class WeaponEffectSystem {
  constructor(maxEffects = 96) {
    this.maxEffects = maxEffects;
    this.items = [];
    this.nextId = 1;
  }

  emit(effect) {
    const cap = FIELD_CAPS[effect.kind];
    if (cap) {
      while (this.items.filter((entry) => entry.kind === effect.kind).length >= cap) {
        const oldestIndex = this.items.findIndex((entry) => entry.kind === effect.kind);
        this.items.splice(oldestIndex, 1);
      }
    }

    while (this.items.length >= this.maxEffects) {
      this.items.shift();
    }

    const lifeMs = effect.lifeMs ?? 240;
    const item = {
      id: this.nextId,
      layer: effect.layer ?? 'combat',
      timeDomain: effect.timeDomain ?? 'world',
      ageMs: 0,
      maxLifeMs: lifeMs,
      ...effect,
      lifeMs
    };
    this.nextId += 1;
    this.items.push(item);
    return item;
  }

  update({ realDeltaMs, worldDeltaMs }) {
    for (const effect of this.items) {
      const deltaMs = effect.timeDomain === 'real' ? realDeltaMs : worldDeltaMs;
      effect.ageMs += deltaMs;
      effect.lifeMs -= deltaMs;
      if (effect.target?.health > 0) {
        effect.x = effect.target.x + effect.target.width / 2;
        effect.y = effect.target.y;
      } else if (effect.target) {
        effect.lifeMs = 0;
      }
    }
    this.items = this.items.filter((effect) => effect.lifeMs > 0);
  }

  removeWhere(predicate) {
    this.items = this.items.filter((effect) => !predicate(effect));
  }

  clear() {
    this.items.length = 0;
  }

  snapshot() {
    return this.items.map(({ target, ...effect }) => ({ ...effect }));
  }
}
