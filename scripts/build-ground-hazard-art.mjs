import { blitNearest, drawLine, fillRect, surface, writePng } from './lib/png-surface.mjs';

const TILE = 32;
const STALK = 24;

function brush(target) {
  function stroke(points, color, width = 1) {
    for (let index = 1; index < points.length; index += 1) {
      drawLine(target, ...points[index - 1], ...points[index], color, width);
    }
  }

  function facet(points, color) {
    const top = Math.min(...points.map(([, y]) => y));
    const bottom = Math.max(...points.map(([, y]) => y));
    for (let y = top; y < bottom; y += 1) {
      const scan = y + 0.5;
      const cuts = [];
      for (let index = 0; index < points.length; index += 1) {
        const [ax, ay] = points[index];
        const [bx, by] = points[(index + 1) % points.length];
        if ((ay > scan) !== (by > scan)) cuts.push(ax + (scan - ay) * (bx - ax) / (by - ay));
      }
      cuts.sort((a, b) => a - b);
      for (let index = 0; index < cuts.length; index += 2) {
        const left = Math.ceil(cuts[index] - 0.5);
        fillRect(target, left, y, Math.ceil(cuts[index + 1] - 0.5) - left, 1, color);
      }
    }
  }

  return {
    stroke,
    facet,
    chip: (x, y, color, size = 1) => fillRect(target, x, y, size, size, color),
  };
}

const ground = [
  {
    palette: ['#26382d', '#526334', '#96a453', '#cad580'],
    fissure: [[0, 22], [5, 19], [10, 20], [15, 15], [22, 14], [25, 8], [31, 6]],
    branch: [[15, 15], [15, 10], [11, 7], [10, 3]],
    flecks: [[4, 7], [15, 24], [22, 22], [28, 28]],
  },
  {
    palette: ['#411a22', '#8f3e24', '#da6e35', '#ffd16b'],
    fissure: [[0, 14], [5, 15], [9, 11], [11, 6], [18, 9], [23, 8], [24, 13], [31, 14]],
    branch: [[17, 9], [17, 14], [14, 18], [15, 23], [10, 28]],
    flecks: [[5, 4], [4, 24], [20, 26], [25, 22]],
  },
  {
    palette: ['#152a42', '#315576', '#5089ad', '#9fe6e7'],
    fissure: [[0, 25], [7, 25], [11, 20], [15, 20], [12, 14], [19, 14], [23, 7], [31, 7]],
    branch: [[19, 14], [23, 16], [22, 21], [28, 24]],
    flecks: [[5, 7], [9, 15], [20, 29], [26, 16]],
  },
  {
    palette: ['#241d38', '#48395b', '#796094', '#bd99d1'],
    fissure: [[0, 10], [6, 10], [7, 16], [13, 20], [17, 19], [22, 24], [31, 24]],
    branch: [[13, 20], [12, 24], [16, 29]],
    flecks: [[7, 8], [17, 12], [23, 7], [26, 21]],
  },
];

function makeMaterial({ palette, fissure, branch, flecks }, column) {
  const tile = surface(TILE, TILE);
  const { stroke, facet, chip } = brush(tile);
  const [shadow, base, lit, tip] = palette;
  stroke(fissure, shadow, 4);
  stroke(branch, shadow, 3);
  stroke(fissure, base, 2);
  stroke(branch, base);
  stroke(fissure.slice(1, 6), lit);
  flecks.forEach(([x, y], index) => {
    if (column === 0 || column === 3) {
      facet([[x - 2, y + 2], [x - 2, y - 1], [x + 1, y - 3], [x + 3, y], [x + 2, y + 2]], shadow);
      facet([[x - 1, y + 1], [x - 1, y - 1], [x + 1, y - 2], [x + 2, y + 1]], base);
    }
    chip(x, y, index % 2 ? lit : tip);
    chip(x + 2, y + 3, base);
  });
  return tile;
}

function makeRoots(active) {
  const tile = surface(STALK, TILE);
  const { stroke, facet, chip } = brush(tile);
  const roots = [[1, 26], [5, 24], [8, 25], [13, 21], [17, 23], [22, 22]];
  stroke(roots, '#251c1b', 3);
  stroke(roots, '#976243');
  stroke([[12, 23], [14, 27], [19, 28]], '#382123', 2);
  stroke([[7, 25], [5, 28], [3, 28]], '#382123', 2);
  chip(3, 23, '#bb8854');
  chip(16, 26, '#bf8757');
  chip(20, 24, '#bb8854');

  if (active) {
    facet([[10, 25], [5, 17], [3, 12], [8, 14], [8, 8], [11, 12], [14, 5],
      [21, 1], [18, 9], [22, 8], [17, 13], [16, 18], [21, 16], [18, 23],
      [16, 27], [12, 28]], '#201f1b');
    facet([[11, 24], [6, 17], [5, 14], [10, 17], [9, 11], [12, 14], [15, 6],
      [19, 4], [16, 12], [15, 21], [19, 18], [17, 23], [14, 26]], '#4c582d');
    facet([[11, 24], [11, 19], [13, 14], [15, 7], [19, 4], [16, 11],
      [14, 20], [14, 23]], '#86a247');
    stroke([[12, 22], [13, 18], [14, 14], [16, 8], [18, 5]], '#c5d26b');
    facet([[7, 18], [3, 12], [9, 16], [10, 19]], '#c58452');
    facet([[16, 13], [22, 8], [18, 14]], '#dc9e68');
    facet([[15, 22], [21, 16], [18, 22]], '#c58452');
    chip(20, 3, '#f6bd75');
  } else {
    stroke([[12, 24], [12, 19], [15, 16]], '#273026', 3);
    stroke([[12, 23], [12, 20], [15, 16]], '#79a855');
    facet([[12, 21], [8, 20], [6, 17], [6, 15], [10, 16], [13, 19]], '#202d24');
    facet([[11, 20], [8, 19], [7, 16], [10, 17]], '#92bc5b');
    facet([[12, 19], [12, 16], [16, 13], [19, 12], [17, 16], [14, 19]], '#293827');
    facet([[13, 18], [15, 15], [18, 13], [16, 16]], '#b1db74');
    chip(16, 14, '#d4e7a2');
  }

  return tile;
}

const atlas = surface(ground.length * TILE + STALK * 2, TILE);
ground.forEach((material, column) => {
  blitNearest(makeMaterial(material, column), atlas, 0, 0, TILE, TILE, column * TILE, 0, TILE, TILE);
});
for (const active of [false, true]) {
  blitNearest(makeRoots(active), atlas, 0, 0, STALK, TILE,
    ground.length * TILE + Number(active) * STALK, 0, STALK, TILE);
}
await writePng(new URL('../assets/sprites/ground-hazards.png', import.meta.url), atlas);
