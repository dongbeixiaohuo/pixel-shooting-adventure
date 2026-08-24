import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { ALL_HOSTILE_SOURCE_IDS, HOSTILE_ATTACK_PROFILES, getAttackFingerprint } from '../js/game/hostile-attack-data.js';
import { surface, fillRect, drawLine, drawCircle, drawPixelBorder, writePng } from './lib/png-surface.mjs';

const OUTPUTS = [
  { path: 'docs/assets/hostile-attack-gallery.png', width: 800, height: 600, columns: 11, rows: 4 },
  { path: 'docs/assets/hostile-attack-gallery-mobile-portrait.png', width: 390, height: 844, columns: 4, rows: 11 },
  { path: 'docs/assets/hostile-attack-gallery-mobile-landscape.png', width: 844, height: 390, columns: 11, rows: 4 }
];
const COUNTER_COLORS = { parry: '#7ffcff', dodge: '#ff6b45', reposition: '#b86cff' };
const CHAPTER_COLORS = ['#31d17f', '#62e78a', '#ffcd54', '#f0b14a', '#58d6ff', '#4fc3ff', '#aeb8ff', '#a7b0ff', '#ff654d', '#ff4b3e', '#f1fff8'];
const PRIMITIVE_GLYPHS = {
  aimed: 'line', spread: 'fan', radial: 'ring', curve: 'arc', return: 'boomerang',
  split: 'fork', homing: 'chevron', beam: 'beam', zone: 'grid', charge: 'arrow',
  attachment: 'diamond', wall: 'gate'
};

await mkdir('docs/assets', { recursive: true });
for (const output of OUTPUTS) {
  const target = renderGallery(output);
  await writePng(output.path, target);
  console.log(output.path);
}
console.log(JSON.stringify({ profiles: ALL_HOSTILE_SOURCE_IDS.length, ok: true }));

function renderGallery(output) {
  const target = surface(output.width, output.height);
  fillRect(target, 0, 0, output.width, output.height, '#07131d');
  const cellWidth = Math.floor(output.width / output.columns);
  const cellHeight = Math.floor(output.height / output.rows);
  ALL_HOSTILE_SOURCE_IDS.forEach((id, index) => {
    const x = index % output.columns * cellWidth;
    const y = Math.floor(index / output.columns) * cellHeight;
    drawProfileCell(target, HOSTILE_ATTACK_PROFILES[id], index, x, y, cellWidth, cellHeight);
  });
  return target;
}

function drawProfileCell(target, profile, index, x, y, width, height) {
  const border = CHAPTER_COLORS[Math.floor(index / 4)];
  fillRect(target, x + 2, y + 2, width - 4, height - 4, '#0d2432');
  drawPixelBorder(target, x + 2, y + 2, width - 4, height - 4, border);
  const actions = Object.values(profile.patterns).flatMap((entry) => entry.actions);
  const counters = [...new Set(actions.map((entry) => entry.counterKind))];
  counters.forEach((counter, counterIndex) => fillRect(target, x + 7 + counterIndex * 7, y + 7, 5, 5, COUNTER_COLORS[counter]));
  const telegraphKinds = [...new Set(Object.values(profile.patterns).map((entry) => entry.telegraph.kind))];
  telegraphKinds.forEach((kind, kindIndex) => drawTelegraphGlyph(target, kind, x + width * 0.28, y + 19 + kindIndex * 7, Math.max(10, width * 0.3), border));
  const primitives = [...new Set(actions.map((entry) => entry.primitive))];
  primitives.forEach((primitive, primitiveIndex) => {
    const columns = height < 80 ? primitives.length : Math.max(1, Math.min(4, primitives.length));
    const gx = x + 9 + primitiveIndex % columns * Math.max(12, (width - 18) / columns);
    const gy = y + Math.max(36, height * 0.48) + Math.floor(primitiveIndex / columns) * 17;
    drawPrimitiveGlyph(target, PRIMITIVE_GLYPHS[primitive], gx, gy, COUNTER_COLORS[actions.find((entry) => entry.primitive === primitive).counterKind]);
  });
  if (profile.boss) profile.phases.forEach((_phase, phaseIndex) => fillRect(target, x + width - 8, y + 7 + phaseIndex * 6, 3, 4, border));
  drawFingerprintStripe(target, getAttackFingerprint(profile), x + 6, y + height - 9, width - 12);
}

function drawTelegraphGlyph(target, kind, x, y, length, color) {
  if (kind === 'circle') return drawCircle(target, x, y, Math.max(4, Math.floor(length / 5)), color);
  if (kind === 'cone') {
    drawLine(target, x, y, x + length, y - 5, color, 1);
    drawLine(target, x, y, x + length, y + 5, color, 1);
    return;
  }
  if (kind === 'wall') {
    drawLine(target, x, y - 6, x + length * 0.42, y - 6, color, 2);
    drawLine(target, x + length * 0.62, y - 6, x + length, y - 6, color, 2);
    return;
  }
  if (kind === 'lane') {
    drawLine(target, x, y - 3, x + length, y - 3, color, 1);
    drawLine(target, x, y + 3, x + length, y + 3, color, 1);
    return;
  }
  if (kind === 'path') {
    drawLine(target, x, y, x + length * 0.45, y - 5, color, 1);
    drawLine(target, x + length * 0.45, y - 5, x + length, y + 3, color, 1);
    return;
  }
  drawLine(target, x, y, x + length, y, color, 1);
}

function drawPrimitiveGlyph(target, glyph, x, y, color) {
  if (glyph === 'ring') return drawCircle(target, x + 5, y + 5, 5, color);
  if (glyph === 'grid') {
    drawPixelBorder(target, x, y, 11, 11, color);
    drawLine(target, x + 5, y, x + 5, y + 10, color, 1);
    drawLine(target, x, y + 5, x + 10, y + 5, color, 1);
    return;
  }
  if (glyph === 'diamond') {
    drawLine(target, x + 5, y, x + 10, y + 5, color, 1);
    drawLine(target, x + 10, y + 5, x + 5, y + 10, color, 1);
    drawLine(target, x + 5, y + 10, x, y + 5, color, 1);
    drawLine(target, x, y + 5, x + 5, y, color, 1);
    return;
  }
  if (glyph === 'gate') {
    drawLine(target, x, y, x, y + 11, color, 2);
    drawLine(target, x + 10, y, x + 10, y + 11, color, 2);
    drawLine(target, x, y, x + 3, y, color, 2);
    drawLine(target, x + 7, y, x + 10, y, color, 2);
    return;
  }
  if (glyph === 'fan' || glyph === 'fork') {
    drawLine(target, x, y + 5, x + 10, y, color, 1);
    drawLine(target, x, y + 5, x + 10, y + 5, color, 1);
    drawLine(target, x, y + 5, x + 10, y + 10, color, 1);
    return;
  }
  if (glyph === 'arc' || glyph === 'boomerang') {
    drawLine(target, x, y + 9, x + 5, y + 2, color, 1);
    drawLine(target, x + 5, y + 2, x + 10, y + (glyph === 'boomerang' ? 9 : 5), color, 1);
    return;
  }
  if (glyph === 'chevron' || glyph === 'arrow') {
    drawLine(target, x, y + 5, x + 10, y + 5, color, glyph === 'arrow' ? 2 : 1);
    drawLine(target, x + 10, y + 5, x + 6, y + 1, color, 1);
    drawLine(target, x + 10, y + 5, x + 6, y + 9, color, 1);
    return;
  }
  drawLine(target, x, y + 5, x + 11, y + 5, color, glyph === 'beam' ? 3 : 1);
}

function drawFingerprintStripe(target, fingerprint, x, y, width) {
  const bytes = createHash('sha256').update(fingerprint).digest();
  const bitWidth = Math.max(1, Math.floor(width / 32));
  for (let bit = 0; bit < 32; bit += 1) {
    const enabled = (bytes[Math.floor(bit / 8)] >> (bit % 8)) & 1;
    fillRect(target, x + bit * bitWidth, y, bitWidth, 3, enabled ? '#f1fff8' : '#25485d');
  }
}
