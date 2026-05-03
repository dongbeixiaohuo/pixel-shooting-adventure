import { clamp } from '../core/math.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.width = canvas.width;
    this.height = canvas.height;
  }

  render(state) {
    const { ctx } = this;
    const shake = state.threat.visuals.shake;
    const offsetX = shake ? (Math.random() - 0.5) * shake : 0;
    const offsetY = shake ? (Math.random() - 0.5) * shake : 0;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    this.drawBackground(state);
    this.drawGems(state.gemsOnMap);
    this.drawProjectiles(state.enemyProjectiles);
    this.drawEnemies(state.enemies);
    if (state.boss) this.drawBoss(state.boss);
    this.drawProjectiles(state.playerProjectiles);
    this.drawPlayer(state.player);
    this.drawParticles(state.particles, state.floaters);
    ctx.restore();
  }

  drawBackground(state) {
    const { ctx, width, height } = this;
    const theme = state.theme;

    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, theme.backgroundA);
    gradient.addColorStop(0.58, '#12152c');
    gradient.addColorStop(1, theme.backgroundB);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    const gridSize = 32;
    const offset = Math.floor((state.worldTimeMs / 60) % gridSize);
    for (let x = -gridSize + offset; x < width + gridSize; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = -gridSize + offset; y < height + gridSize; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (state.threat.visuals.dangerAlpha > 0.12) {
      ctx.fillStyle = `rgba(255, 50, 60, ${state.threat.visuals.dangerAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  drawPlayer(player) {
    const { ctx } = this;
    ctx.save();
    ctx.shadowBlur = 18;
    ctx.shadowColor = player.color;
    ctx.fillStyle = player.color;
    ctx.fillRect(player.x, player.y, player.width, player.height);

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#e8fff8';
    ctx.strokeRect(player.x - 2, player.y - 2, player.width + 4, player.height + 4);

    if (player.shieldCharges > 0) {
      ctx.strokeStyle = '#5ee7ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x + player.width / 2, player.y + player.height / 2, 20, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (player.dualWield) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(player.x - 4, player.y + 3, 2, player.height - 6);
      ctx.fillRect(player.x + player.width + 2, player.y + 3, 2, player.height - 6);
    }
    ctx.restore();
  }

  drawProjectiles(projectiles) {
    const { ctx } = this;
    for (const projectile of projectiles) {
      ctx.save();
      ctx.shadowBlur = 10;
      ctx.shadowColor = projectile.color;
      ctx.fillStyle = projectile.color;
      ctx.fillRect(projectile.x, projectile.y, projectile.width, projectile.height);
      ctx.restore();
    }
  }

  drawEnemies(enemies) {
    const { ctx } = this;
    for (const enemy of enemies) {
      ctx.save();
      ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
      ctx.shadowBlur = enemy.rank === 'elite' ? 18 : 8;
      ctx.shadowColor = enemy.color;
      ctx.fillStyle = enemy.color;
      ctx.strokeStyle = enemy.outline ?? '#ffffff';
      ctx.lineWidth = enemy.rank === 'elite' ? 3 : 1;

      if (enemy.shape === 'diamond') {
        drawDiamond(ctx, enemy.width);
      } else if (enemy.shape === 'triangle') {
        drawTriangle(ctx, enemy.width);
      } else if (enemy.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, enemy.width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (enemy.shape === 'cross') {
        drawCross(ctx, enemy.width);
      } else {
        ctx.fillRect(-enemy.width / 2, -enemy.height / 2, enemy.width, enemy.height);
        ctx.strokeRect(-enemy.width / 2, -enemy.height / 2, enemy.width, enemy.height);
      }

      ctx.shadowBlur = 0;
      drawHealthBar(ctx, -enemy.width / 2, -enemy.height / 2 - 8, enemy.width, enemy.health / enemy.maxHealth);
      ctx.restore();
    }
  }

  drawBoss(boss) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(boss.x + boss.width / 2, boss.y + boss.height / 2);
    ctx.rotate(boss.rotation);
    ctx.shadowBlur = 26;
    ctx.shadowColor = boss.color;
    ctx.fillStyle = boss.color;
    ctx.strokeStyle = '#fff1c2';
    ctx.lineWidth = 4;
    drawDiamond(ctx, boss.width);
    ctx.shadowBlur = 0;
    ctx.restore();

    drawHealthBar(ctx, 170, 22, 460, boss.health / boss.maxHealth, '#ff3d5a');
  }

  drawGems(gems) {
    const { ctx } = this;
    for (const gem of gems) {
      ctx.save();
      ctx.translate(gem.x + gem.width / 2, gem.y + gem.height / 2);
      ctx.rotate(gem.rotation);
      ctx.shadowBlur = 16;
      ctx.shadowColor = gem.color;
      ctx.fillStyle = gem.color;
      drawDiamond(ctx, gem.width);
      ctx.restore();
    }
  }

  drawParticles(particles, floaters) {
    const { ctx } = this;
    for (const particle of particles) {
      const alpha = clamp(particle.lifeMs / particle.maxLifeMs, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    ctx.globalAlpha = 1;

    ctx.font = '700 14px "Courier New", monospace';
    ctx.textAlign = 'center';
    for (const floater of floaters) {
      const alpha = clamp(floater.lifeMs / floater.maxLifeMs, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = floater.color;
      ctx.fillText(floater.value, floater.x, floater.y);
    }
    ctx.globalAlpha = 1;
  }
}

function drawDiamond(ctx, size) {
  const half = size / 2;
  ctx.beginPath();
  ctx.moveTo(0, -half);
  ctx.lineTo(half, 0);
  ctx.lineTo(0, half);
  ctx.lineTo(-half, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawTriangle(ctx, size) {
  const half = size / 2;
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(-half, -half);
  ctx.lineTo(-half, half);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawCross(ctx, size) {
  const arm = size / 5;
  const half = size / 2;
  ctx.fillRect(-arm, -half, arm * 2, size);
  ctx.fillRect(-half, -arm, size, arm * 2);
  ctx.strokeRect(-arm, -half, arm * 2, size);
  ctx.strokeRect(-half, -arm, size, arm * 2);
}

function drawHealthBar(ctx, x, y, width, ratio, color = '#00ff88') {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillRect(x, y, width, 4);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * clamp(ratio, 0, 1), 4);
  ctx.restore();
}
