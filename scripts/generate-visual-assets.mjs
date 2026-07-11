import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PLAYER_WEAPON_POSES,
  WEAPON_PRESENTATION_ORDER,
  WEAPON_PRESENTATIONS
} from '../js/game/weapon-presentation-data.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FRAME = 32;
const ICON = 64;
const REVEAL = 256;
const DARK = '#071018';
const WHITE = '#f1fff8';
const SKIN = '#f0b889';

await mkdir(join(ROOT, 'assets', 'sprites'), { recursive: true });
await mkdir(join(ROOT, 'assets', 'reveals'), { recursive: true });

const playerAtlas = surface(FRAME * PLAYER_WEAPON_POSES.length, FRAME * WEAPON_PRESENTATION_ORDER.length);
const playerFrames = {};

for (const [weaponIndex, weaponId] of WEAPON_PRESENTATION_ORDER.entries()) {
  const presentation = WEAPON_PRESENTATIONS[weaponId];
  for (const [poseIndex, pose] of PLAYER_WEAPON_POSES.entries()) {
    const x = poseIndex * FRAME;
    const y = weaponIndex * FRAME;
    drawHunterFrame(playerAtlas, x, y, presentation, pose);
    playerFrames[`${weaponId}:${pose}`] = {
      x, y, w: FRAME, h: FRAME,
      grip: presentation.grip,
      muzzle: presentation.muzzle,
      recoil: presentation.recoil
    };
  }
}

await writePng(join(ROOT, 'assets', 'sprites', 'player-weapons.png'), playerAtlas);
await writeJson(join(ROOT, 'assets', 'sprites', 'player-weapons.json'), {
  image: 'player-weapons.png',
  frameWidth: FRAME,
  frameHeight: FRAME,
  frames: playerFrames
});

const iconAtlas = surface(ICON * 5, ICON * 3);
const iconFrames = {};
for (const [index, weaponId] of WEAPON_PRESENTATION_ORDER.entries()) {
  const col = index % 5;
  const row = Math.floor(index / 5);
  const x = col * ICON;
  const y = row * ICON;
  const presentation = WEAPON_PRESENTATIONS[weaponId];
  fillRect(iconAtlas, x + 2, y + 2, ICON - 4, ICON - 4, '#091827', 235);
  drawPixelBorder(iconAtlas, x + 4, y + 4, ICON - 8, ICON - 8, presentation.color);
  drawWeapon(iconAtlas, x + 16, y + 16, presentation, 'attack-a', 2);
  iconFrames[weaponId] = { x, y, w: ICON, h: ICON };
}

await writePng(join(ROOT, 'assets', 'sprites', 'weapon-icons.png'), iconAtlas);
await writeJson(join(ROOT, 'assets', 'sprites', 'weapon-icons.json'), {
  image: 'weapon-icons.png',
  frameWidth: ICON,
  frameHeight: ICON,
  frames: iconFrames
});

for (const weaponId of WEAPON_PRESENTATION_ORDER) {
  const presentation = WEAPON_PRESENTATIONS[weaponId];
  const reveal = surface(REVEAL, REVEAL);
  drawRevealBackground(reveal, presentation);
  const frame = surface(FRAME, FRAME);
  drawHunterFrame(frame, 0, 0, presentation, 'attack-a');
  blitNearest(frame, reveal, 0, 0, FRAME, FRAME, 32, 32, 192, 192);
  drawPixelBorder(reveal, 18, 18, 220, 220, presentation.color);
  await writePng(join(ROOT, 'assets', 'reveals', `${weaponId}.png`), reveal);
}

console.log(JSON.stringify({ playerFrames: 75, icons: 15, reveals: 15 }, null, 2));

function drawHunterFrame(target, ox, oy, presentation, pose) {
  const moving = pose.startsWith('move');
  const attacking = pose.startsWith('attack');
  const alt = pose.endsWith('b');
  const bob = moving && alt ? 1 : 0;
  const recoil = attacking && alt ? -presentation.recoil : 0;

  fillRect(target, ox + 8 + recoil, oy + 23 + bob, 5, 7 - bob, '#49a7ff');
  fillRect(target, ox + 19 + recoil, oy + 23, 5, 7, '#5ee7ff');
  fillRect(target, ox + 9 + recoil, oy + 28, 6, 2, WHITE);
  fillRect(target, ox + 18 + recoil, oy + 28, 7, 2, WHITE);
  fillRect(target, ox + 9 + recoil, oy + 12 + bob, 15, 13, DARK);
  fillRect(target, ox + 11 + recoil, oy + 13 + bob, 11, 10, '#dcefff');
  fillRect(target, ox + 13 + recoil, oy + 16 + bob, 7, 5, presentation.color);
  fillRect(target, ox + 12 + recoil, oy + 5 + bob, 10, 8, WHITE);
  fillRect(target, ox + 11 + recoil, oy + 7 + bob, 12, 5, DARK);
  fillRect(target, ox + 14 + recoil, oy + 8 + bob, 2, 2, '#5ee7ff');
  fillRect(target, ox + 19 + recoil, oy + 8 + bob, 2, 2, '#00ff88');
  fillRect(target, ox + 7 + recoil, oy + 14 + bob, 4, 8, '#8d7cff');
  fillRect(target, ox + 22 + recoil, oy + 14 + bob, attacking ? 7 : 4, 4, SKIN);
  drawWeapon(target, ox + recoil, oy + bob, presentation, pose, 1);
}

function drawWeapon(target, ox, oy, presentation, pose, scale) {
  const c = presentation.color;
  const a = presentation.accent;
  const attack = pose.startsWith('attack');
  const x = ox + (attack ? 1 : 0) * scale;
  const y = oy;
  const line = (x1, y1, x2, y2, color = c, width = 1) => drawLine(target, x + x1 * scale, y + y1 * scale, x + x2 * scale, y + y2 * scale, color, width * scale);
  const rect = (rx, ry, rw, rh, color = c) => fillRect(target, x + rx * scale, y + ry * scale, rw * scale, rh * scale, color);

  switch (presentation.silhouette) {
    case 'blade':
      line(19, 16, 29, 10, a, 2); rect(27, 9, 4, 2, c); break;
    case 'great-blade':
      line(17, 18, 29, 7, c, 4); line(19, 17, 30, 7, a, 1); rect(15, 17, 5, 2, DARK); break;
    case 'lance':
      line(12, 21, 30, 5, c, 2); line(28, 4, 31, 4, a, 2); line(30, 4, 29, 8, a, 1); break;
    case 'orbit-ring':
      drawCircle(target, x + 6 * scale, y + 12 * scale, 3 * scale, c); drawCircle(target, x + 27 * scale, y + 8 * scale, 3 * scale, a); drawCircle(target, x + 27 * scale, y + 23 * scale, 3 * scale, c); break;
    case 'knife-rack':
      for (let i = 0; i < 5; i += 1) line(20, 17, 28 + i % 2, 7 + i * 3, i % 2 ? a : c, 1); break;
    case 'rifle':
      rect(18, 13, 12, 5, c); rect(20, 12, 9, 2, a); rect(27, 14, 5, 2, WHITE); rect(17, 17, 4, 5, DARK); break;
    case 'dual-repeater':
      rect(20, 10, 10, 4, c); rect(23, 19, 8, 4, a); rect(28, 11, 4, 2, WHITE); rect(29, 20, 3, 2, WHITE); break;
    case 'longbow':
      line(29, 5, 31, 15, c, 1); line(31, 15, 28, 25, c, 1); line(29, 5, 24, 15, a, 1); line(24, 15, 28, 25, a, 1); line(18, 15, 31, 15, WHITE, 1); break;
    case 'shoulder-cannon':
      rect(14, 7, 15, 8, DARK); rect(17, 8, 13, 5, c); rect(28, 9, 4, 3, a); rect(13, 12, 5, 4, WHITE); break;
    case 'floating-lotus':
      drawCircle(target, x + 26 * scale, y + 8 * scale, 3 * scale, c); line(21, 10, 26, 5, a, 2); line(26, 5, 30, 10, a, 2); line(21, 10, 30, 10, c, 1); break;
    case 'prism-staff':
      line(19, 22, 25, 4, c, 2); rect(22, 1, 6, 6, a); rect(24, 2, 2, 4, WHITE); break;
    case 'beam-emitter':
      rect(16, 12, 14, 7, c); rect(18, 13, 11, 4, DARK); rect(27, 11, 5, 7, a); rect(30, 13, 2, 3, WHITE); break;
    case 'floating-codex':
      rect(22, 7, 9, 9, c); rect(23, 8, 3, 7, DARK); rect(27, 8, 3, 7, DARK); line(26, 8, 26, 15, a, 1); break;
    case 'spirit-bell':
      line(20, 10, 25, 5, a, 1); rect(23, 8, 7, 7, c); rect(22, 14, 9, 2, a); rect(26, 16, 2, 2, WHITE); break;
    case 'curse-sigil':
      drawCircle(target, x + 26 * scale, y + 8 * scale, 5 * scale, c); line(21, 8, 31, 8, a, 1); line(26, 3, 26, 13, a, 1); line(22, 4, 30, 12, c, 1); line(30, 4, 22, 12, c, 1); break;
  }
}

function drawRevealBackground(target, presentation) {
  fillRect(target, 0, 0, target.width, target.height, '#050b13');
  for (let y = 0; y < target.height; y += 16) {
    for (let x = (y / 16) % 2 ? 8 : 0; x < target.width; x += 16) {
      fillRect(target, x, y, 2, 2, presentation.color, 70);
    }
  }
  fillRect(target, 24, 24, 208, 208, '#091827', 220);
}

function surface(width, height) {
  return { width, height, pixels: new Uint8Array(width * height * 4) };
}

function fillRect(target, x, y, width, height, color, alpha = 255) {
  const [r, g, b] = rgb(color);
  for (let py = Math.max(0, Math.floor(y)); py < Math.min(target.height, Math.ceil(y + height)); py += 1) {
    for (let px = Math.max(0, Math.floor(x)); px < Math.min(target.width, Math.ceil(x + width)); px += 1) {
      setPixel(target, px, py, r, g, b, alpha);
    }
  }
}

function drawLine(target, x1, y1, x2, y2, color, width = 1) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    fillRect(target, Math.round(x1 + (x2 - x1) * t) - Math.floor(width / 2), Math.round(y1 + (y2 - y1) * t) - Math.floor(width / 2), width, width, color);
  }
}

function drawCircle(target, cx, cy, radius, color) {
  const [r, g, b] = rgb(color);
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      const distance = Math.sqrt(x * x + y * y);
      if (distance >= radius - 1.2 && distance <= radius + 0.4) setPixel(target, Math.round(cx + x), Math.round(cy + y), r, g, b, 255);
    }
  }
}

function drawPixelBorder(target, x, y, width, height, color) {
  fillRect(target, x, y, width, 2, color);
  fillRect(target, x, y + height - 2, width, 2, color);
  fillRect(target, x, y, 2, height, color);
  fillRect(target, x + width - 2, y, 2, height, color);
}

function blitNearest(source, target, sx, sy, sw, sh, dx, dy, dw, dh) {
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const sourceX = sx + Math.floor(x / dw * sw);
      const sourceY = sy + Math.floor(y / dh * sh);
      const sourceIndex = (sourceY * source.width + sourceX) * 4;
      setPixel(target, dx + x, dy + y, source.pixels[sourceIndex], source.pixels[sourceIndex + 1], source.pixels[sourceIndex + 2], source.pixels[sourceIndex + 3]);
    }
  }
}

function setPixel(target, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= target.width || y >= target.height) return;
  const index = (Math.floor(y) * target.width + Math.floor(x)) * 4;
  if (a < 255 && target.pixels[index + 3] > 0) return;
  target.pixels[index] = r;
  target.pixels[index + 1] = g;
  target.pixels[index + 2] = b;
  target.pixels[index + 3] = a;
}

function rgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

async function writePng(path, target) {
  const rowLength = target.width * 4 + 1;
  const raw = Buffer.alloc(rowLength * target.height);
  for (let y = 0; y < target.height; y += 1) {
    raw[y * rowLength] = 0;
    Buffer.from(target.pixels.buffer, y * target.width * 4, target.width * 4).copy(raw, y * rowLength + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(target.width, 0);
  ihdr.writeUInt32BE(target.height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
  await writeFile(path, png);
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])) >>> 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function writeJson(path, value) {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}
