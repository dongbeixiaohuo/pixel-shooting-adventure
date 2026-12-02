import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

// Four quiet glints per row: 生命晶尘, 奥术晶核, 魂质碎片, 静滞棱片, 遗物密钥.
// Coordinates are whole pixels; frame zero is suitable as a stable/reduced-motion cel.
const target = new URL('../assets/sprites/loot-gems.png', import.meta.url);
const png = new PNG({ width: 128, height: 160 });
const palettes = [
  ['#112d28','#1b6549','#2ba86b','#58e89b','#a8f8c2','#e1ffdf'],
  ['#17243e','#244d83','#347fc0','#66b6e9','#b0e5fa','#ecffff'],
  ['#2c1c3b','#593d78','#8c5cac','#bd8ed3','#dfc2ee','#fff0ff'],
  ['#17343d','#286879','#409caf','#78d9e0','#baf5ed','#efffff'],
  ['#303042','#64677d','#9da8b4','#d6e2e2','#f2f5e8','#ffffff']
];
function art(row, frame) {
  const colors = palettes[row];
  function pixel(x, y, color) {
    if (x < 0 || y < 0 || x >= 32 || y >= 32) return;
    const offset = ((row * 32 + y) * png.width + frame * 32 + x) * 4;
    png.data[offset] = parseInt(color.slice(1, 3), 16);
    png.data[offset + 1] = parseInt(color.slice(3, 5), 16);
    png.data[offset + 2] = parseInt(color.slice(5, 7), 16);
    png.data[offset + 3] = 255;
  }
  function poly(points, c) {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi,yi] = points[i], [xj,yj] = points[j];
        if ((yi > y + .5) !== (yj > y + .5) && x + .5 < (xj-xi)*(y+.5-yi)/(yj-yi)+xi) inside = !inside;
      }
      if (inside) pixel(x,y,colors[c]);
    }
  }
  function line(points, c) {
    for (let i=1; i<points.length; i++) {
      const [x0,y0] = points[i-1], [x1,y1] = points[i];
      const n = Math.max(Math.abs(x1-x0),Math.abs(y1-y0));
      for (let k=0; k<=n; k++) pixel(Math.round(x0+(x1-x0)*k/n),Math.round(y0+(y1-y0)*k/n),colors[c]);
    }
  }
  const dot = (x,y,c) => pixel(x,y,colors[c]);
  if (row === 0) { // clustered verdant crystals: a tall central prism and two attached shards
    poly([[14,3],[19,6],[21,12],[24,10],[27,16],[25,22],[20,23],[16,28],[11,25],[6,24],[4,19],[7,13],[10,14],[10,9]],0);
    poly([[8,15],[11,16],[12,23],[9,24],[6,22],[6,19]],1);
    poly([[7,17],[9,15],[10,20],[8,22],[6,20]],3);
    poly([[21,13],[24,12],[25,16],[24,21],[20,22]],1);
    poly([[22,14],[24,13],[25,17],[22,20],[20,18]],3);
    poly([[14,5],[18,7],[20,15],[19,22],[15,26],[11,23],[10,15],[11,10]],1);
    poly([[14,6],[17,8],[17,15],[12,13],[12,10]],4);
    poly([[12,13],[17,15],[15,24],[12,21],[11,16]],2);
    poly([[17,8],[19,15],[18,21],[15,25],[17,15]],3);
    line([[11,14],[15,16],[15,23]],1); line([[18,10],[19,14]],4);
    dot(13,8,5); if (frame === 1 || frame === 2) dot(14,8,5);
    if (frame === 2 || frame === 3) dot(23,16,4);
  } else if (row === 1) { // asymmetrical arcane setting wrapping a luminous inset
    poly([[9,4],[20,3],[25,7],[27,12],[25,21],[21,26],[11,28],[6,23],[4,17],[6,9]],0);
    poly([[10,6],[20,5],[24,8],[25,12],[23,20],[20,24],[12,26],[8,22],[6,17],[8,10]],1);
    // Bevelled crescent frame, heavier on the left and below.
    poly([[9,7],[17,5],[13,8],[10,12],[9,17],[11,22],[16,24],[12,25],[8,22],[6,17],[8,10]],2);
    poly([[10,7],[17,5],[20,6],[17,8],[12,10],[10,13],[8,14],[8,10]],4);
    poly([[8,19],[11,22],[15,23],[21,21],[19,24],[12,26],[8,22]],3);
    poly([[21,7],[24,9],[25,12],[23,16],[22,13],[21,11]],3);
    poly([[14,9],[20,9],[23,13],[21,19],[17,22],[12,20],[10,16],[11,12]],0);
    poly([[14,10],[19,10],[21,13],[20,18],[17,20],[13,19],[11,16],[12,13]],2);
    poly([[14,10],[19,10],[21,13],[16,14],[12,13]],4);
    poly([[12,14],[16,14],[15,19],[13,18],[11,16]],3);
    poly([[16,14],[20,13],[20,17],[17,20],[15,19]],3);
    line([[14,11],[18,11]],5); dot(8,17,4); dot(22,20,4);
    if (frame === 1 || frame === 2) dot(15,11,5);
    if (frame === 2 || frame === 3) dot(18,16,4);
  } else if (row === 2) { // displaced twin shards around a lit fissure
    poly([[14,2],[19,8],[19,13],[22,12],[26,16],[25,21],[18,28],[15,26],[12,29],[8,24],[9,19],[5,16],[8,10]],0);
    poly([[14,4],[17,8],[17,14],[14,17],[11,16],[7,15],[10,10]],1);
    poly([[14,5],[16,8],[16,13],[13,12],[11,10]],4);
    poly([[11,11],[13,13],[15,16],[12,17],[8,15]],2);
    poly([[18,15],[21,14],[24,16],[23,20],[18,26],[16,24],[15,20]],1);
    poly([[19,16],[21,15],[23,17],[21,20],[17,23],[16,21]],3);
    poly([[10,19],[14,18],[15,22],[12,26],[10,24]],2);
    line([[15,16],[13,18],[16,19],[15,22]],5);
    line([[18,16],[18,20],[17,22]],2); dot(13,7,5);
    if (frame === 1 || frame === 2) dot(14,17,5);
    if (frame === 2 || frame === 3) dot(21,17,4);
  } else if (row === 3) { // layered shield: raised V-shaped ridges over a recessed center
    poly([[8,4],[24,4],[27,8],[26,18],[23,24],[16,29],[9,24],[6,18],[5,8]],0);
    poly([[9,6],[23,6],[25,9],[24,18],[21,22],[16,26],[11,22],[8,18],[7,9]],1);
    poly([[9,7],[23,7],[24,9],[21,11],[11,11],[8,9]],4);
    poly([[8,10],[11,12],[12,18],[16,22],[20,18],[21,12],[24,10],[23,18],[20,22],[16,25],[12,22],[9,18]],3);
    poly([[11,12],[16,14],[21,12],[20,18],[16,22],[12,18]],0);
    poly([[12,12],[16,14],[20,12],[19,17],[16,20],[13,17]],1);
    poly([[12,12],[16,14],[20,12],[19,14],[16,16],[13,14]],2);
    line([[9,12],[10,18],[13,21],[16,23],[19,21],[22,18]],4);
    line([[12,9],[20,9]],5); line([[14,17],[16,19],[18,17]],3);
    if (frame === 1 || frame === 2) dot(13,9,5);
    if (frame === 2 || frame === 3) dot(21,17,4);
  } else { // ivory bow with negative-space keyhole, antique gold stem and teeth
    poly([[10,3],[20,3],[25,7],[26,13],[23,18],[19,20],[19,23],[22,23],[22,26],[18,26],[18,29],[11,29],[11,26],[14,23],[14,20],[9,18],[6,14],[6,8]],0);
    poly([[11,5],[19,5],[23,8],[24,13],[21,17],[17,19],[17,24],[20,24],[20,25],[16,25],[16,27],[13,27],[13,26],[16,23],[16,18],[10,16],[8,13],[8,9]],1);
    poly([[11,6],[19,6],[22,8],[20,10],[11,10],[9,9]],4);
    poly([[9,10],[11,11],[11,15],[9,14],[8,12]],2);
    poly([[21,10],[23,9],[23,13],[20,16],[18,17],[19,14]],3);
    poly([[11,11],[20,11],[21,14],[18,17],[12,16],[10,14]],3);
    // Punch a genuine transparent keyhole through the bow.
    for (const [x,y] of [[15,11],[16,11],[14,12],[15,12],[16,12],[17,12],[15,13],[16,13],[15,14],[16,14],[14,15],[15,15],[16,15],[17,15]]) {
      const i = ((row * 32 + y) * png.width + frame * 32 + x) * 4;
      png.data.fill(0,i,i+4);
    }
    // Warm metal is deliberate, distinct from the cool ivory palette.
    const gold = (x,y,color) => pixel(x,y,color);
    for (const [x,y] of [[16,19],[16,20],[16,21],[16,22],[15,23],[15,24],[14,25],[14,26],[15,26],[16,24],[17,24],[18,24],[19,24],[16,25]]) gold(x,y,'#b88a48');
    for (const [x,y] of [[16,19],[16,20],[15,23],[14,25],[17,24],[18,24]]) gold(x,y,'#f1d590');
    line([[11,7],[18,7]],5); dot(10,10,5);
    if (frame === 1 || frame === 2) dot(12,7,5);
    if (frame === 2 || frame === 3) dot(21,12,4);
  }
}
for (let row = 0; row < palettes.length; row++) {
  for (let frame = 0; frame < 4; frame++) art(row, frame);
}
if (process.argv.includes('--check')) {
  const existing = PNG.sync.read(readFileSync(target));
  if (existing.width !== png.width || existing.height !== png.height || !existing.data.equals(png.data)) {
    throw new Error('loot-gems.png differs from generated output');
  }
  console.log('loot-gems.png matches generated output (128 x 160).');
} else {
  writeFileSync(target, PNG.sync.write(png));
  console.log('Wrote loot-gems.png (128 x 160).');
}
