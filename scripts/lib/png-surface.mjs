import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

export function surface(width, height) {
  return { width, height, pixels: new Uint8Array(width * height * 4) };
}

export function fillRect(target, x, y, width, height, color, alpha = 255) {
  const [r, g, b] = rgb(color);
  for (let py = Math.max(0, Math.floor(y)); py < Math.min(target.height, Math.ceil(y + height)); py += 1) {
    for (let px = Math.max(0, Math.floor(x)); px < Math.min(target.width, Math.ceil(x + width)); px += 1) {
      setPixel(target, px, py, r, g, b, alpha);
    }
  }
}

export function drawLine(target, x1, y1, x2, y2, color, width = 1) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    fillRect(target, Math.round(x1 + (x2 - x1) * t) - Math.floor(width / 2), Math.round(y1 + (y2 - y1) * t) - Math.floor(width / 2), width, width, color);
  }
}

export function drawCircle(target, cx, cy, radius, color) {
  const [r, g, b] = rgb(color);
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      const distance = Math.sqrt(x * x + y * y);
      if (distance >= radius - 1.2 && distance <= radius + 0.4) setPixel(target, Math.round(cx + x), Math.round(cy + y), r, g, b, 255);
    }
  }
}

export function drawPixelBorder(target, x, y, width, height, color) {
  fillRect(target, x, y, width, 2, color);
  fillRect(target, x, y + height - 2, width, 2, color);
  fillRect(target, x, y, 2, height, color);
  fillRect(target, x + width - 2, y, 2, height, color);
}

export function blitNearest(source, target, sx, sy, sw, sh, dx, dy, dw, dh) {
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const sourceX = sx + Math.floor(x * sw / dw);
      const sourceY = sy + Math.floor(y * sh / dh);
      const sourceIndex = (sourceY * source.width + sourceX) * 4;
      setPixel(target, dx + x, dy + y, source.pixels[sourceIndex], source.pixels[sourceIndex + 1], source.pixels[sourceIndex + 2], source.pixels[sourceIndex + 3]);
    }
  }
}

export function setPixel(target, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= target.width || y >= target.height) return;
  const index = (Math.floor(y) * target.width + Math.floor(x)) * 4;
  if (a < 255 && target.pixels[index + 3] > 0) return;
  target.pixels[index] = r;
  target.pixels[index + 1] = g;
  target.pixels[index + 2] = b;
  target.pixels[index + 3] = a;
}

export function rgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export async function writePng(path, target) {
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
  await writeFileWithRetry(path, png);
}

async function writeFileWithRetry(path, bytes) {
  const retryableCodes = new Set(['UNKNOWN', 'EBUSY', 'EPERM']);
  for (let attempt = 0; ; attempt += 1) {
    try {
      await writeFile(path, bytes);
      return;
    } catch (error) {
      if (!retryableCodes.has(error?.code) || attempt >= 6) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(1600, 100 * 2 ** attempt)));
    }
  }
}

export function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])) >>> 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

export function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
