import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ATTACK_SIGNATURE_ORDER, getWeaponEffectProfile } from '../js/core/weapon-effect-profiles.js';
import { getWeaponStats } from '../js/core/weapon-system.js';
import {
  drawCircle,
  drawLine,
  drawPixelBorder,
  fillRect,
  rgb,
  setPixel,
  surface,
  writePng
} from './lib/png-surface.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SHEET_WIDTH = 1200;
const SHEET_HEIGHT = 540;
const CELL_WIDTH = 240;
const CELL_HEIGHT = 180;
const BACKGROUND = '#071018';
const WHITE = '#f7fbff';
const PANEL = '#0c1b2a';
const ACCENTS = ['#5ee7ff', '#ffcd54', '#f05c8a', '#7dff9b', '#d6a8ff'];

export function createWeaponSignatureSheet() {
  const target = surface(SHEET_WIDTH, SHEET_HEIGHT);
  fillRect(target, 0, 0, SHEET_WIDTH, SHEET_HEIGHT, BACKGROUND);

  for (const [index, weaponId] of ATTACK_SIGNATURE_ORDER.entries()) {
    const col = index % 5;
    const row = Math.floor(index / 5);
    drawSignatureCell(target, col * CELL_WIDTH, row * CELL_HEIGHT, weaponId, index);
  }

  return target;
}

export function getCellMetrics(sheet) {
  const background = rgb(BACKGROUND);
  return ATTACK_SIGNATURE_ORDER.map((weaponId, index) => {
    const cellX = (index % 5) * CELL_WIDTH;
    const cellY = Math.floor(index / 5) * CELL_HEIGHT;
    let inkPixels = 0;
    let minX = CELL_WIDTH;
    let minY = CELL_HEIGHT;
    let maxX = -1;
    let maxY = -1;
    const colors = new Set();
    let hash = 0x811c9dc5;

    for (let y = 0; y < CELL_HEIGHT; y += 1) {
      for (let x = 0; x < CELL_WIDTH; x += 1) {
        const offset = ((cellY + y) * sheet.width + cellX + x) * 4;
        const r = sheet.pixels[offset];
        const g = sheet.pixels[offset + 1];
        const b = sheet.pixels[offset + 2];
        const a = sheet.pixels[offset + 3];
        for (const value of [r, g, b, a]) {
          hash ^= value;
          hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        if (r === background[0] && g === background[1] && b === background[2]) continue;
        inkPixels += 1;
        colors.add(`${r},${g},${b}`);
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }

    return {
      weaponId,
      inkPixels,
      uniqueColors: colors.size,
      hash: hash.toString(16).padStart(8, '0'),
      bounds: inkPixels === 0
        ? { x: 0, y: 0, right: 0, bottom: 0 }
        : { x: minX, y: minY, right: maxX + 1, bottom: maxY + 1 }
    };
  });
}

function drawSignatureCell(target, ox, oy, weaponId, index) {
  const profile = getWeaponEffectProfile(weaponId);
  const stats = getWeaponStats(weaponId, 1);
  const color = stats.color;
  const accent = ACCENTS[index % ACCENTS.length];

  fillRect(target, ox + 4, oy + 4, CELL_WIDTH - 8, CELL_HEIGHT - 8, '#091522');
  drawPixelBorder(target, ox + 4, oy + 4, CELL_WIDTH - 8, CELL_HEIGHT - 8, color);
  fillRect(target, ox + 8, oy + 8, CELL_WIDTH - 16, 10, PANEL);
  fillRect(target, ox + 10 + index * 3 % 150, oy + 11, 34 + index * 4, 3, accent);

  const panels = [
    { x: ox + 8, y: oy + 24, width: 56, height: 132 },
    { x: ox + 68, y: oy + 24, width: 72, height: 132 },
    { x: ox + 144, y: oy + 24, width: 72, height: 132 }
  ];
  for (const [stage, panel] of panels.entries()) {
    fillRect(target, panel.x, panel.y, panel.width, panel.height, stage === 1 ? '#0a1a28' : PANEL);
    drawPixelBorder(target, panel.x, panel.y, panel.width, panel.height, stage === 0 ? accent : color);
    fillRect(target, panel.x + 5, panel.y + 6, 8 + stage * 5, 3, stage === 2 ? WHITE : accent);
  }

  drawAnticipation(target, panels[0], profile, color, accent, index);
  drawTravel(target, panels[1], profile.projectileVisual, color, accent, index);
  drawImpact(target, panels[2], profile.impactVisual, color, accent, index);

  fillRect(target, ox + 14, oy + 162, 14 + index * 2, 3, color);
  for (let bit = 0; bit < 4; bit += 1) {
    if ((index >> bit) & 1) fillRect(target, ox + 180 + bit * 9, oy + 161, 6, 6, ACCENTS[bit]);
  }
}

function drawAnticipation(target, panel, profile, color, accent, index) {
  const cx = panel.x + panel.width / 2;
  const cy = panel.y + panel.height / 2 + 4;
  if (profile.attackMode === 'charge') {
    for (let ring = 0; ring < 3; ring += 1) drawCircle(target, cx, cy, 12 + ring * 8, ring === 2 ? WHITE : color);
    drawLightning(target, cx - 10, cy - 22, cx + 10, cy + 20, accent, 3);
  } else if (profile.attackMode === 'windup') {
    drawCircle(target, cx, cy, 24, color);
    drawCircle(target, cx, cy, 10, WHITE);
    drawLine(target, cx - 28, cy, cx + 28, cy, accent, 2);
    drawLine(target, cx, cy - 30, cx, cy + 30, accent, 2);
  } else if (profile.attackMode === 'burst') {
    for (let step = 0; step < 3; step += 1) {
      fillRect(target, cx - 20 + step * 13, cy - 20 + step * 12, 11, 11, step === 2 ? WHITE : color);
      drawPixelBorder(target, cx - 20 + step * 13, cy - 20 + step * 12, 11, 11, accent);
    }
  } else {
    drawCircle(target, cx, cy, 20 + index % 4 * 2, color);
    drawRadial(target, cx, cy, 7 + index % 5, 8 + index % 4, 30, accent, 2);
    fillCircle(target, cx, cy, 5, WHITE);
  }
  for (let marker = 0; marker < 3; marker += 1) {
    fillRect(target, panel.x + 9 + marker * 14, panel.y + panel.height - 14, 8, 3 + ((index + marker) % 3), marker === index % 3 ? WHITE : color);
  }
}

function drawTravel(target, panel, visualType, color, accent, index) {
  const cx = panel.x + panel.width / 2;
  const cy = panel.y + panel.height / 2 + 2;
  for (let trail = 0; trail < 4; trail += 1) {
    const x = panel.x + 8 + trail * 10;
    fillRect(target, x, cy + (trail % 2 ? 4 : -3), 5 + trail, 2, trail < 2 ? accent : color);
  }

  switch (visualType) {
    case 'rune_blade':
      drawDiamondBlade(target, cx + 12, cy, 24, color, accent); break;
    case 'prism_crescent':
      drawArc(target, cx + 8, cy, 27, -1.1, 1.1, color, 6);
      drawArc(target, cx + 4, cy, 21, -1.05, 1.05, WHITE, 2); break;
    case 'sun_lance':
      drawLine(target, panel.x + 12, cy + 12, panel.x + panel.width - 9, cy - 18, '#ff8a3d', 7);
      drawLine(target, panel.x + 13, cy + 11, panel.x + panel.width - 10, cy - 17, WHITE, 2);
      drawTriangle(target, panel.x + panel.width - 10, cy - 17, 10, accent); break;
    case 'echo_saw':
      drawGear(target, cx + 8, cy, 23, 8, color);
      drawCircle(target, cx + 8, cy, 11, WHITE); break;
    case 'fang_pellet':
      for (let fang = -1; fang <= 1; fang += 1) drawTriangle(target, cx + 10, cy + fang * 17, 11 + fang + 1, fang === 0 ? WHITE : color); break;
    case 'pulse_bolt':
      fillRect(target, cx - 8, cy - 13, 20, 20, color);
      fillRect(target, cx + 8, cy - 8, 22, 10, WHITE);
      fillRect(target, cx - 20, cy - 2, 14, 4, accent); break;
    case 'void_shard':
      fillPolygon(target, [[cx + 28, cy], [cx + 6, cy - 21], [cx - 20, cy - 5], [cx, cy + 22]], '#251033');
      strokePolygon(target, [[cx + 28, cy], [cx + 6, cy - 21], [cx - 20, cy - 5], [cx, cy + 22]], color, 3);
      drawLine(target, cx - 18, cy + 4, cx + 24, cy - 4, accent, 2); break;
    case 'thunder_arrow':
      drawLine(target, panel.x + 9, cy, panel.x + panel.width - 13, cy, WHITE, 3);
      drawTriangle(target, panel.x + panel.width - 12, cy, 12, color);
      drawLightning(target, cx - 12, cy - 17, cx + 16, cy + 16, accent, 2); break;
    case 'chrono_shell':
      fillRect(target, cx - 22, cy - 14, 43, 28, '#231221');
      drawPixelBorder(target, cx - 22, cy - 14, 43, 28, color);
      for (let ring = 0; ring < 3; ring += 1) drawCircle(target, cx - 4 + ring * 5, cy, 5 + ring * 3, ring === 1 ? WHITE : accent); break;
    case 'lotus_petal':
      for (let petal = 0; petal < 4; petal += 1) {
        const angle = petal * Math.PI / 2;
        drawPetal(target, cx + Math.cos(angle) * 14, cy + Math.sin(angle) * 14, angle, color, petal % 2 ? accent : WHITE);
      }
      break;
    case 'meteor':
      for (let meteor = 0; meteor < 3; meteor += 1) {
        const x = cx - 18 + meteor * 18;
        const y = cy - 22 + meteor * 18;
        drawLine(target, x - 17, y - 22, x, y, '#ff8a5c', 3);
        drawDiamondBlade(target, x, y, 9, meteor === 2 ? WHITE : color, accent);
      }
      break;
    case 'prism_beam':
      fillRect(target, panel.x + 7, cy - 8, panel.width - 14, 3, '#5ee7ff');
      fillRect(target, panel.x + 7, cy - 3, panel.width - 14, 7, WHITE);
      fillRect(target, panel.x + 7, cy + 6, panel.width - 14, 3, '#f05c8a'); break;
    case 'rune_zone':
      drawCircle(target, cx, cy, 28, color);
      drawCircle(target, cx, cy, 18, accent);
      drawRune(target, cx, cy, 12, WHITE); break;
    case 'spirit':
      fillCircle(target, cx + 8, cy - 4, 17, color);
      drawTriangle(target, cx - 12, cy + 5, 13, accent);
      fillRect(target, cx + 12, cy - 9, 3, 3, '#071018');
      fillRect(target, cx + 12, cy + 2, 3, 3, '#071018'); break;
    case 'hex_bottle':
      drawArc(target, cx - 4, cy + 18, 28, Math.PI, Math.PI * 2, accent, 2);
      fillRect(target, cx - 12, cy - 17, 24, 34, '#17321d');
      drawPixelBorder(target, cx - 12, cy - 17, 24, 34, WHITE);
      fillRect(target, cx - 9, cy + 2, 18, 11, color);
      fillRect(target, cx - 5, cy - 25, 10, 9, accent); break;
  }

  fillRect(target, panel.x + 6, panel.y + panel.height - 10, 12 + index * 2, 3, ACCENTS[(index + 2) % ACCENTS.length]);
}

function drawImpact(target, panel, impactVisual, color, accent, index) {
  const cx = panel.x + panel.width / 2;
  const cy = panel.y + panel.height / 2 + 2;
  const radius = 24 + index % 4 * 3;

  if (impactVisual === 'lightning_hit') {
    drawLightning(target, cx - 20, cy - 35, cx + 18, cy + 32, WHITE, 4);
    drawCircle(target, cx, cy, radius, color);
  } else if (impactVisual === 'chrono_impact') {
    for (let frame = 0; frame < 3; frame += 1) drawPixelBorder(target, cx - 28 + frame * 6, cy - 28 + frame * 6, 56 - frame * 12, 56 - frame * 12, frame === 1 ? WHITE : color);
  } else if (impactVisual === 'gravity_tick') {
    for (let ring = 0; ring < 3; ring += 1) {
      drawEllipse(target, cx, cy, 28 - ring * 6, 10 + ring * 3, ring === 1 ? WHITE : color);
    }
  } else if (impactVisual === 'prism_shard') {
    drawLine(target, panel.x + 8, cy - 5, panel.x + panel.width - 8, cy - 5, '#5ee7ff', 3);
    drawLine(target, panel.x + 8, cy, panel.x + panel.width - 8, cy, WHITE, 5);
    drawLine(target, panel.x + 8, cy + 6, panel.x + panel.width - 8, cy + 6, '#f05c8a', 3);
  } else if (impactVisual === 'corrosive_break') {
    drawEllipse(target, cx, cy + 18, 29, 10, color);
    drawRadial(target, cx, cy, 7, 8, 32, accent, 3);
  } else {
    drawRadial(target, cx, cy, 4 + index % 8, 8, radius, color, 3);
    drawCircle(target, cx, cy, radius * 0.55, WHITE);
    fillCircle(target, cx, cy, 4 + index % 5, accent);
  }

  for (let shard = 0; shard < 4; shard += 1) {
    const angle = (shard + 0.5) * Math.PI / 2 + index * 0.08;
    fillRect(target, cx + Math.cos(angle) * 37, cy + Math.sin(angle) * 37, 4 + shard % 2, 4, ACCENTS[(index + shard) % ACCENTS.length]);
  }
}

function drawDiamondBlade(target, cx, cy, size, color, accent) {
  fillPolygon(target, [[cx + size, cy], [cx, cy - size * 0.55], [cx - size, cy], [cx, cy + size * 0.55]], color);
  strokePolygon(target, [[cx + size, cy], [cx, cy - size * 0.55], [cx - size, cy], [cx, cy + size * 0.55]], WHITE, 2);
  fillRect(target, cx - 3, cy - 3, 6, 6, accent);
}

function drawTriangle(target, cx, cy, size, color) {
  fillPolygon(target, [[cx + size, cy], [cx - size * 0.7, cy - size * 0.7], [cx - size * 0.35, cy], [cx - size * 0.7, cy + size * 0.7]], color);
}

function drawGear(target, cx, cy, radius, teeth, color) {
  const points = [];
  for (let index = 0; index < teeth * 2; index += 1) {
    const angle = index * Math.PI / teeth;
    const pointRadius = index % 2 === 0 ? radius + 5 : radius;
    points.push([cx + Math.cos(angle) * pointRadius, cy + Math.sin(angle) * pointRadius]);
  }
  fillPolygon(target, points, '#102130');
  strokePolygon(target, points, color, 2);
}

function drawPetal(target, cx, cy, angle, color, accent) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const px = -dy;
  const py = dx;
  fillPolygon(target, [
    [cx + dx * 18, cy + dy * 18],
    [cx + px * 7, cy + py * 7],
    [cx - dx * 8, cy - dy * 8],
    [cx - px * 7, cy - py * 7]
  ], color);
  drawLine(target, cx - dx * 5, cy - dy * 5, cx + dx * 13, cy + dy * 13, accent, 2);
}

function drawRune(target, cx, cy, size, color) {
  strokePolygon(target, [[cx, cy - size], [cx + size * 0.7, cy], [cx, cy + size], [cx - size * 0.7, cy]], color, 2);
  drawLine(target, cx - size * 0.4, cy, cx + size * 0.4, cy, color, 2);
  drawLine(target, cx, cy - size * 0.4, cx, cy + size * 0.4, color, 2);
}

function drawRadial(target, cx, cy, spokes, innerRadius, outerRadius, color, width) {
  for (let index = 0; index < spokes; index += 1) {
    const angle = index * Math.PI * 2 / spokes;
    drawLine(
      target,
      cx + Math.cos(angle) * innerRadius,
      cy + Math.sin(angle) * innerRadius,
      cx + Math.cos(angle) * outerRadius,
      cy + Math.sin(angle) * outerRadius,
      color,
      width
    );
  }
}

function drawLightning(target, x1, y1, x2, y2, color, width) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  let previous = [x1, y1];
  for (let index = 1; index <= 6; index += 1) {
    const ratio = index / 6;
    const offset = index === 6 ? 0 : (index % 2 ? 6 : -6);
    const next = [x1 + dx * ratio + nx * offset, y1 + dy * ratio + ny * offset];
    drawLine(target, previous[0], previous[1], next[0], next[1], color, width);
    previous = next;
  }
}

function drawArc(target, cx, cy, radius, start, end, color, width) {
  let previous = null;
  const steps = Math.max(12, Math.ceil(radius * Math.abs(end - start) / 3));
  for (let index = 0; index <= steps; index += 1) {
    const angle = start + (end - start) * index / steps;
    const point = [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
    if (previous) drawLine(target, previous[0], previous[1], point[0], point[1], color, width);
    previous = point;
  }
}

function drawEllipse(target, cx, cy, radiusX, radiusY, color) {
  let previous = null;
  for (let index = 0; index <= 48; index += 1) {
    const angle = index * Math.PI * 2 / 48;
    const point = [cx + Math.cos(angle) * radiusX, cy + Math.sin(angle) * radiusY];
    if (previous) drawLine(target, previous[0], previous[1], point[0], point[1], color, 2);
    previous = point;
  }
}

function fillCircle(target, cx, cy, radius, color) {
  const [r, g, b] = rgb(color);
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      if (x * x + y * y <= radius * radius) setPixel(target, cx + x, cy + y, r, g, b, 255);
    }
  }
}

function fillPolygon(target, points, color) {
  const minY = Math.floor(Math.min(...points.map((point) => point[1])));
  const maxY = Math.ceil(Math.max(...points.map((point) => point[1])));
  const [r, g, b] = rgb(color);
  for (let y = minY; y <= maxY; y += 1) {
    const intersections = [];
    for (let index = 0; index < points.length; index += 1) {
      const current = points[index];
      const next = points[(index + 1) % points.length];
      if ((current[1] <= y && next[1] > y) || (next[1] <= y && current[1] > y)) {
        intersections.push(current[0] + (y - current[1]) * (next[0] - current[0]) / (next[1] - current[1]));
      }
    }
    intersections.sort((left, right) => left - right);
    for (let index = 0; index < intersections.length; index += 2) {
      for (let x = Math.ceil(intersections[index]); x <= Math.floor(intersections[index + 1]); x += 1) {
        setPixel(target, x, y, r, g, b, 255);
      }
    }
  }
}

function strokePolygon(target, points, color, width) {
  for (let index = 0; index < points.length; index += 1) {
    const next = (index + 1) % points.length;
    drawLine(target, points[index][0], points[index][1], points[next][0], points[next][1], color, width);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = resolve(ROOT, 'docs/assets/weapon-attack-signatures.png');
  await mkdir(dirname(output), { recursive: true });
  await writePng(output, createWeaponSignatureSheet());
  console.log(output);
}
