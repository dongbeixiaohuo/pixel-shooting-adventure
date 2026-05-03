import { randomBetween } from '../core/math.js';

export class ParticleSystem {
  constructor() {
    this.particles = [];
    this.floaters = [];
    this.maxParticles = 240;
  }

  burst(x, y, color, count = 12, options = {}) {
    for (let i = 0; i < count; i += 1) {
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

  emit(particle) {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }

    this.particles.push({
      x: particle.x,
      y: particle.y,
      vx: particle.vx ?? 0,
      vy: particle.vy ?? 0,
      size: particle.size ?? 3,
      color: particle.color ?? '#ffffff',
      lifeMs: particle.lifeMs ?? 500,
      maxLifeMs: particle.lifeMs ?? 500
    });
  }

  text(x, y, value, color = '#ffffff') {
    this.floaters.push({
      x,
      y,
      value,
      color,
      lifeMs: 900,
      maxLifeMs: 900
    });
  }

  update(deltaMs) {
    for (const particle of this.particles) {
      particle.lifeMs -= deltaMs;
      particle.x += particle.vx * deltaMs / 1000;
      particle.y += particle.vy * deltaMs / 1000;
      particle.vy += 80 * deltaMs / 1000;
    }

    for (const floater of this.floaters) {
      floater.lifeMs -= deltaMs;
      floater.y -= 36 * deltaMs / 1000;
    }

    this.particles = this.particles.filter((particle) => particle.lifeMs > 0);
    this.floaters = this.floaters.filter((floater) => floater.lifeMs > 0);
  }
}
