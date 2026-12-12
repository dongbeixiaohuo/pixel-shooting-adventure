import { randomBetween } from '../core/math.js';

export class ParticleSystem {
  constructor(options = {}) {
    this.particles = [];
    this.floaters = [];
    this.rings = [];
    this.maxParticles = 240;
    this.particleCursor = 0;
    this.reducedMotion = options.reducedMotion === true;
  }

  clear() {
    this.particles.length = this.rings.length = this.floaters.length = this.particleCursor = 0;
  }

  burst(x, y, color, count = 12, options = {}) {
    const emitCount = this.reducedMotion ? Math.ceil(count / 3) : count;
    for (let i = 0; i < emitCount; i += 1) {
      this.emit({
        x,
        y,
        color,
        size: options.size ?? randomBetween(2, 5),
        vx: randomBetween(-120, 120),
        vy: randomBetween(-120, 120),
        lifeMs: options.lifeMs ?? randomBetween(320, 720)
      });
    }
  }

  shatter(x, y, color, count = 18, direction = null) {
    const emitCount = this.reducedMotion ? Math.ceil(count / 3) : count;
    for (let i = 0; i < emitCount; i += 1) {
      const angle = i / Math.max(1, emitCount) * Math.PI * 2 + randomBetween(-0.16, 0.16);
      const speed = randomBetween(120, 360);
      this.emit({
        x,
        y,
        color: i % 3 === 0 ? '#f7fbff' : color,
        size: randomBetween(2, 6),
        vx: Math.cos(angle) * speed * (direction ? 0.5 : 1) + (direction?.x ?? 0) * 170,
        vy: Math.sin(angle) * speed * (direction ? 0.5 : 1) + (direction?.y ?? 0) * 170,
        lifeMs: randomBetween(260, 620)
      });
    }
  }

  shockwave(x, y, color = '#ffffff', options = {}) {
    this.rings.push({
      x,
      y,
      color,
      radius: options.radius ?? 48,
      startRadius: options.startRadius ?? 8,
      lineWidth: options.width ?? 3,
      lifeMs: options.lifeMs ?? 360,
      maxLifeMs: options.lifeMs ?? 360
    });
  }

  emit(particle) {
    const motionScale = this.reducedMotion ? 0.25 : 1;
    const nextParticle = {
      x: particle.x,
      y: particle.y,
      vx: (particle.vx ?? 0) * motionScale,
      vy: (particle.vy ?? 0) * motionScale,
      size: particle.size ?? 3,
      color: particle.color ?? '#ffffff',
      lifeMs: particle.lifeMs ?? 500,
      maxLifeMs: particle.lifeMs ?? 500
    };
    if (this.particles.length >= this.maxParticles) {
      this.particles[this.particleCursor] = nextParticle;
      this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
      return;
    }

    this.particles.push(nextParticle);
  }

  text(x, y, value, color = '#ffffff') {
    const floater = {
      x,
      y,
      value,
      color,
      lifeMs: 900,
      maxLifeMs: 900
    };
    if (this.floaters.length >= 64) this.floaters.shift();
    this.floaters.push(floater);
    return floater;
  }

  update(deltaMs) {
    for (const particle of this.particles) {
      particle.lifeMs -= deltaMs;
      particle.x += particle.vx * deltaMs / 1000;
      particle.y += particle.vy * deltaMs / 1000;
      particle.vy += (this.reducedMotion ? 0 : 80) * deltaMs / 1000;
    }

    for (const floater of this.floaters) {
      floater.lifeMs -= deltaMs;
      floater.y -= 36 * deltaMs / 1000;
    }

    for (const ring of this.rings) {
      ring.lifeMs -= deltaMs;
    }

    this.particles = this.particles.filter((particle) => particle.lifeMs > 0);
    if (this.particles.length < this.maxParticles) this.particleCursor = 0;
    this.floaters = this.floaters.filter((floater) => floater.lifeMs > 0);
    this.rings = this.rings.filter((ring) => ring.lifeMs > 0);
  }
}
