import { fileURLToPath } from 'node:url';
import { surface, fillRect, drawLine, writePng } from './lib/png-surface.mjs';

// A small UI glyph, drawn on its final pixel grid. The original generated
// illustration remains untouched as favicon.png; it is not a runtime dependency.
const icon = surface(32, 32);
fillRect(icon, 0, 0, 32, 32, '#061017');
for (const y of [4, 26]) {
  fillRect(icon, 4, y, 24, 2, '#7ffcff');
  fillRect(icon, 7, y + 2, 18, 1, '#148a9b');
}
for (const [x1, y1, x2, y2] of [[7, 8, 7, 10], [7, 10, 24, 23],
  [24, 8, 24, 10], [24, 10, 7, 23], [7, 23, 7, 25], [24, 23, 24, 25]]) {
  drawLine(icon, x1, y1, x2, y2, '#48ddeb', 2);
}
for (const [x, y, width] of [[11, 10, 10], [13, 11, 6], [14, 12, 4],
  [15, 21, 2], [13, 22, 6], [11, 23, 10]]) fillRect(icon, x, y, width, 1, '#00e69c');
for (const y of [3, 25]) {
  fillRect(icon, 14, y, 4, 4, '#00e69c');
  fillRect(icon, 15, y - 1, 2, 6, '#7fffcc');
}
fillRect(icon, 15, 18, 2, 1, '#d8ffff');
await writePng(fileURLToPath(new URL('../assets/entry/favicon-32.png', import.meta.url)), icon);
console.log('assets/entry/favicon-32.png (32x32)');
