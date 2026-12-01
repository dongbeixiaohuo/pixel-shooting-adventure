import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';

const CELL = 64;
const FRAME_COUNT = 4;
const PIVOT = CELL / 2;
const TURN = 2 * Math.PI;
const INK = '#18212d';
const motion = [0, 1, 0.35, -1];
const output = new URL('../assets/sprites/weapon-flight.png', import.meta.url);

// Each cel uses coordinates relative to its center, with positive x facing travel.
function brush(image, left, top) {
  const colors = new Map();
  const pixel = (x, y, color) => {
    const px = x + PIVOT;
    const py = y + PIVOT;
    if (px < 0 || py < 0 || px >= CELL || py >= CELL) return;
    if (!colors.has(color)) {
      const hex = color.slice(1);
      colors.set(color, [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)));
    }
    const offset = ((top + py) * image.width + left + px) * 4;
    image.data.set(colors.get(color), offset);
    image.data[offset + 3] = 255;
  };

  function polygon(points, color) {
    const minY = Math.ceil(Math.min(...points.map(([, y]) => y)) - 0.5);
    const maxY = Math.ceil(Math.max(...points.map(([, y]) => y)) - 0.5);
    for (let y = minY; y < maxY; y += 1) {
      const scan = y + 0.5;
      const crossings = [];
      points.forEach(([ax, ay], index) => {
        const [bx, by] = points[(index + 1) % points.length];
        if ((ay > scan) !== (by > scan)) crossings.push(ax + (scan - ay) * (bx - ax) / (by - ay));
      });
      crossings.sort((a, b) => a - b);
      for (let edge = 0; edge < crossings.length; edge += 2) {
        for (let x = Math.ceil(crossings[edge] - 0.5); x < crossings[edge + 1] - 0.5; x += 1) {
          pixel(x, y, color);
        }
      }
    }
  }

  function line(points, color, width = 2) {
    for (let index = 1; index < points.length; index += 1) {
      const [ax, ay] = points[index - 1];
      const [bx, by] = points[index];
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
      for (let step = 0; step <= steps; step += 1) {
        const x = Math.round(ax + step * (bx - ax) / steps - width / 2);
        const y = Math.round(ay + step * (by - ay) / steps - width / 2);
        for (let dy = 0; dy < width; dy += 1) {
          for (let dx = 0; dx < width; dx += 1) pixel(x + dx, y + dy, color);
        }
      }
    }
  }

  const shape = (points, color, outline = INK) => {
    line([...points, points[0]], outline, 4);
    polygon(points, color);
  };
  const box = (x, y, w, h, color) => polygon([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], color);
  const gem = (x, y, w, h, color) => polygon([[x, y - h], [x + w, y], [x, y + h], [x - w, y]], color);
  return { polygon, line, shape, box, gem };
}

function rotated(points, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return points.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]);
}

function regular(sides, radius, angle = 0) {
  return Array.from({ length: sides }, (_, index) => {
    const step = angle + index * TURN / sides;
    return [radius * Math.cos(step), radius * Math.sin(step)];
  });
}

function basicKnife(art, frame) {
  const angle = frame * Math.PI / FRAME_COUNT;
  const brass = [[-3,-3],[-7,-10],[-5,-18],[2,-24],[12,-25],[8,-21],[5,-21],[5,-18],[2,-18],[-1,-12],[1,-7],[5,-2]];
  const edge = [[-6,-12],[-4,-18],[2,-23],[9,-24],[2,-19],[-2,-13]];
  const spine = [[-5,-7],[-6,-11],[0,-18],[-1,-10],[4,-4]];
  for (const turn of [angle, angle + Math.PI]) {
    art.shape(rotated(brass, turn), '#c5a875');
    art.polygon(rotated(edge, turn), '#efe0b6');
    art.polygon(rotated(spine, turn), '#8e623e');
  }
  art.shape(regular(4, 8, angle), '#745040');
  art.gem(0, 0, 5, 5, '#53b8ae');
  art.box(-2, -3, 3, 3, '#d6f5e5');
}

function combatKnife(art, frame) {
  const angle = motion[frame] * 0.12;
  const blade = (points) => rotated(points, angle).map(([x, y]) => [x - 9, y]);
  const paint = (points, color) => art.polygon(blade(points), color);
  art.shape(blade([[-15,-24],[1,-21],[13,-13],[19,-3],[19,7],[10,17],[-4,23],[-16,24],[-6,17],[1,9],[4,1],[0,-8],[-5,-14]]), '#7a83a6');
  paint([[-15,-24],[0,-20],[12,-13],[18,-3],[17,2],[9,-5],[3,-12],[-4,-17]], '#dcdae3');
  paint([[17,2],[18,7],[9,16],[-4,22],[-15,24],[-6,17],[1,10],[6,5]], '#b9cbd9');
  paint([[3,-11],[13,-11],[18,-3],[13,0],[8,-3]], '#a0d0db');
  paint([[4,4],[10,3],[18,5],[9,14],[1,15]], '#755d8c');
  paint([[1,9],[7,6],[13,7],[8,11],[1,14]], '#ca91bd');
  art.line(blade([[2,-18],[11,-12],[16,-4]]), '#f0f0dc');
  art.line(blade([[14,10],[5,17],[-3,20]]), '#d8e8e5');
}

function pierceLance(art, frame) {
  const flare = 2 * motion[frame];
  art.shape([[-26,-3],[-12,-5],[-5,-12],[9,-8],[27,0],[9,8],[-5,12],[-12,5],[-26,3]], '#88442c');
  art.polygon([[-24,-2],[-6,-5],[6,-5],[20,0],[1,2],[-19,1]], '#e78b43');
  art.polygon([[-6,-10],[10,-6],[25,0],[2,-1],[-6,-4],[-13,0]], '#e5ac61');
  art.polygon([[-6,10],[9,7],[24,1],[3,3],[-6,7],[-11,4]], '#b96d43');
  art.polygon([[-6,-3],[5,-4],[25,0],[5,3],[-10,1]], '#f1d090');
  art.line([[-10,0],[4,0],[16 + flare,0]], '#ffedd3', 3);
  art.box(-20 + flare, -3, 4, 6, '#c26336');
}

function orbitBlade(art, frame) {
  const angle = frame * Math.PI / 8;
  const teeth = [[11,-7],[17,-9],[23,-6],[20,-1],[16,3],[13,3]];
  art.shape(regular(12, 17, angle), '#574986');
  for (let index = 0; index < 6; index += 1) {
    const turn = angle + index * TURN / 6;
    art.shape(rotated(teeth, turn), '#819d9a');
    art.polygon(rotated([[14,-6],[18,-8],[23,-6],[19,-3],[15,-3]], turn), '#c3ded1');
    art.polygon(rotated([[13,-2],[20,-3],[18,1],[14,4]], turn), '#65828a');
  }
  art.polygon(regular(10, 13, angle), '#a99ecf');
  art.polygon(regular(10, 10, angle), '#302e58');
  art.polygon(regular(6, 6, angle), '#6d88aa');
  art.polygon(regular(4, 4, angle), '#8fe3c5');
  art.box(-1, -2, 2, 2, '#eaf3e0');
}

function scatterFang(art, frame) {
  const angle = motion[frame] * 0.18;
  art.shape(rotated([[-20,-11],[-9,-10],[0,-13],[11,-7],[18,1],[7,13],[-4,10],[-16,16],[-10,4]], angle), '#914a42');
  art.polygon(rotated([[-19,-10],[-8,-7],[0,-12],[11,-7],[17,1],[5,0],[-6,2]], angle), '#d78362');
  art.polygon(rotated([[17,1],[4,0],[-1,7],[-15,14],[-5,10],[6,12]], angle), '#6e3c3d');
  art.polygon(rotated([[-5,-6],[1,-9],[10,-5],[15,0],[7,-1]], angle), '#efb695');
  art.polygon(rotated([[12,2],[6,5],[0,5],[-8,2],[0,0]], angle), '#432b38');
}

function pulseRifle(art, frame) {
  const tail = [0, 4, 7, 3][frame];
  art.shape([[-20,-5],[-10,-5],[-10,-9],[12,-9],[12,-6],[21,-6],[25,-2],[25,2],[21,6],[12,6],[12,9],[-10,9],[-10,5],[-20,5]], '#385c9a');
  art.box(-24 - tail / 2, -2, 5 + tail / 2, 4, '#477fbe');
  art.box(-12, -6, 25, 12, '#628bc0');
  art.polygon([[-6,-5],[18,-5],[23,-2],[23,2],[18,5],[-6,5]], '#91cbdc');
  art.box(0, -3, 17, 6, frame === 2 ? '#e3f5ed' : '#c5e4e7');
  art.box(-14 + tail, -8, 4, 16, '#699cca');
  art.box(-15 + tail, -3, 3, 6, '#bacbdf');
  art.box(14, -1, 8, 2, '#edf4ec');
}

function voidRepeater(art, frame) {
  const slip = motion[frame] * 3;
  art.polygon([[-25,4 + slip],[-9,-14],[-12,-5],[-19,4],[-10,15],[-15,17]], '#553b73');
  art.polygon([[5,-16],[20,-9 + slip],[23,2],[15,-3],[11,-6]], '#875db1');
  art.shape([[-17,-1],[-5,-12],[3,-14],[18,-3],[13,4],[16,8],[1,15],[-9,8]], '#75568f');
  art.polygon([[-15,-1],[-4,-10],[3,-12],[16,-3],[7,-3],[-2,-5]], '#b991cf');
  art.polygon([[-10,1],[-5,-3],[0,-2],[3,3],[9,-3],[14,-2],[9,3],[12,7],[0,12],[-6,7]], '#352e4c');
  art.line([[-11,1],[-4,-1],[0,5],[6,3],[12,-3]], '#b8a3dd', 2);
  art.box(17, 5 + slip, 4, 4, '#a882c5');
}

function thunderBow(art, frame) {
  const bend = motion[frame] * 2;
  art.shape([[-26,-8],[-16,-5],[-13,-3],[10,-3],[8,-9],[26,0],[8,9],[10,3],[-13,3],[-17,6],[-26,8],[-21,0]], '#b98447');
  art.polygon([[-25,-7],[-15,-3],[-11,0],[-22,0]], '#e2b97b');
  art.polygon([[-23,6],[-14,2],[-22,1]], '#856743');
  art.polygon([[9,-8],[24,0],[12,0],[10,-3]], '#efdaa0');
  art.polygon([[24,1],[11,7],[13,2]], '#af7c47');
  art.line([[-18,0],[16,0]], '#f7e3b1', 3);
  art.line([[-13,-1],[-7,-8 + bend],[-1,6],[5,-4 + bend],[10,-2]], '#e7bf65', 2);
  art.line([[-8,-6 + bend],[-3,3]], '#9fbfc1', 2);
}

function chronoCannon(art, frame) {
  const shift = motion[frame] * 3;
  art.shape([[-24,-10],[-17,-15],[12,-15],[20,-11],[25,-5],[25,5],[20,11],[12,15],[-16,15],[-24,10]], '#675069');
  art.polygon([[-22,-9],[-15,-13],[12,-13],[20,-9],[23,-4],[13,-5],[-20,-5]], '#a27a85');
  art.polygon([[-21,9],[-13,13],[13,13],[21,8],[20,3],[9,6],[-21,5]], '#403445');
  art.polygon([[-12,-6],[15,-6],[20,-2],[20,3],[14,8],[-12,8],[-16,4],[-16,-3]], '#ad5574');
  art.polygon([[-10,-3],[13,-3],[16,0],[13,4],[-10,4],[-13,1]], '#e79193');
  art.box(3 + shift, -4, 6, 8, '#f8caaa');
  art.line([[-14,-13],[-17,-7],[-17,7],[-13,13]], '#d3a995', 3);
  art.line([[14,-12],[17,-7],[17,7],[13,12]], '#d3a995', 3);
  art.box(-26 - motion[frame], -4, 5, 7, '#c07f5a');
}

function singularityLotus(art, frame) {
  const curl = motion[frame] * 4;
  art.shape([[-19,9],[-13,-1],[-14,-11 - curl],[-5,-16 - curl],[7,-15 - curl],[16,-9],[25,-4],[17,5],[12,13],[4,16],[-7,16],[-15,13]], '#84759f');
  art.polygon([[-13,-11 - curl],[-5,-15 - curl],[7,-14 - curl],[15,-8],[24,-4],[12,-5],[-1,-5],[-7,-2]], '#d1bdde');
  art.polygon([[-18,9],[-7,6],[5,5],[17,4],[11,12],[4,15],[-8,15]], '#9c80af');
  art.polygon([[-16,8],[-6,0],[7,-4],[24,-4],[15,3],[5,8],[-7,11]], '#e0d8df');
  art.polygon([[-11,8],[-5,3 + curl],[4,1],[16,-3],[8,3],[-1,6],[-8,9]], '#69547e');
  art.line([[-7,6],[-3,2 + curl],[5,0],[17,-3]], '#f5ece6', 2);
}

function starfallStaff(art, frame) {
  const flicker = motion[frame] * 3;
  art.polygon([[-28 + flicker,-4],[-12,-10],[-8,-1],[-13,6],[-24 - flicker,8],[-17,1]], '#8b584f');
  art.polygon([[-26 + flicker,-3],[-11,-7],[-8,0],[-15,3],[-21,5],[-18,0]], '#c8845b');
  art.shape([[-13,-8],[-7,-12],[-4,-19],[3,-15],[9,-15],[13,-7],[20,0],[10,8],[7,15],[-3,14],[-7,19],[-9,9],[-15,4]], '#a47068');
  art.polygon([[-13,-7],[-6,-11],[-4,-17],[4,-13],[8,-13],[12,-6],[19,0],[5,-3],[-5,-4]], '#d19d79');
  art.polygon([[-8,0],[-3,-10],[5,-10],[13,0],[4,9],[-3,10]], '#80c1c4');
  art.gem(2, 0, 9, 7, '#bddddd');
  art.gem(2, 0, 5, 4, '#eef1dc');
  art.box(-24 + flicker, 8, 4, 3, '#d3a077');
}

function prismBeam(art, frame) {
  const wave = motion[frame] * 2;
  art.shape([[-21,0],[-8,-14],[0,-21],[10,-11],[21,0],[10,11],[0,21],[-9,12]], '#5a6582');
  art.polygon([[-20,0],[0,-20],[1,-7],[-5,2]], '#b37da7');
  art.polygon([[0,-20],[20,0],[8,-2],[1,-7]], '#cca8c4');
  art.polygon([[-20,0],[-5,2],[0,20],[-9,11]], '#5c95ae');
  art.polygon([[0,20],[8,-2],[20,0],[9,10]], '#9ccbd3');
  art.gem(0, 0, 10 + wave, 12 + wave, '#d6e5e1');
  art.gem(0, 0, 6, 7, '#f4f1e5');
  art.box(-24 - wave, -2, 4, 4, '#a681aa');
  art.box(20 + wave, -2, 4, 4, '#7cabb5');
}

function runeCodex(art, frame) {
  const fold = motion[frame] * 3;
  art.shape([[-21,-10],[-11,-13 - fold],[-1,-8],[9,-14 + fold],[21,-11],[19,10],[10,12],[0,16],[-10,12],[-19,10]], '#3c6460');
  art.polygon([[-18,-8],[-10,-11 - fold],[-1,-6],[-1,12],[-9,8],[-16,8]], '#81aa92');
  art.polygon([[0,-6],[9,-12 + fold],[18,-9],[16,8],[8,9],[1,13]], '#a8c2a6');
  art.line([[-1,-6],[0,1],[0,12]], '#d1dcc2', 2);
  art.line([[-14,-5],[-8,-6],[-8,3],[-11,2],[-12,6]], '#416b6c', 3);
  art.line([[5,-4],[11,-6],[13,-2],[8,0],[10,5],[14,4]], '#4a7972', 3);
  art.gem(0, -10 + fold, 4, 5, '#d7ebc9');
  art.box(-21, 12, 4, 3, '#557f76');
  art.box(17, 12, 4, 3, '#7c9e85');
}

function spiritBell(art, frame) {
  const swish = motion[frame] * 4;
  art.shape([[-24,7 + swish],[-19,0],[-21,-5 + swish],[-9,-3],[-3,-9],[6,-15],[15,-13],[21,-7],[23,1],[19,9],[12,13],[3,12],[-6,8],[-17,11 + swish]], '#6d8398');
  art.polygon([[-23,7 + swish],[-13,3],[-19,-4 + swish],[-9,-1],[0,-6],[6,-12],[7,8],[-3,7],[-16,9 + swish]], '#77a6b0');
  art.polygon([[0,-7],[6,-12],[14,-11],[19,-6],[20,2],[16,8],[11,11],[4,9],[1,5]], '#cadddd');
  art.polygon([[6,-10],[14,-10],[19,-5],[19,-1],[10,-3],[3,0]], '#eef1df');
  art.box(7, -5, 3, 4, '#3a475a');
  art.box(8, 3, 3, 4, '#3a475a');
  art.box(14, -1, 2, 3, '#5d6577');
}

function corrosiveHex(art, frame) {
  const tilt = 0.25 + motion[frame] * 0.16;
  const paint = (points, color) => art.polygon(rotated(points, tilt), color);
  art.shape(rotated([[-7,-16],[6,-16],[7,-9],[14,-3],[16,5],[13,15],[8,19],[-9,19],[-14,13],[-16,3],[-12,-5],[-7,-9]], tilt), '#56755b');
  paint([[-12,-3],[-7,-9],[-4,-14],[4,-13],[6,-8],[12,-2],[13,3],[-10,5]], '#7a9774');
  paint([[-13,5],[-5,2],[2,5],[13,4],[11,13],[7,16],[-8,16],[-11,11]], '#a9bf5c');
  paint([[-12,6],[-5,3],[2,6],[13,5],[11,9],[3,10],[-4,7],[-11,9]], '#d3db8a');
  paint([[-10,-3],[-6,-7],[-6,1],[-10,7],[-11,3]], '#d0d9ae');
  paint([[8,-3],[12,1],[12,11],[9,13],[8,6]], '#698454');
  art.shape(rotated([[-8,-19],[7,-19],[7,-13],[-8,-13]], tilt), '#887251');
  paint([[-7,-18],[6,-18],[6,-16],[-7,-16]], '#c4ad75');
  art.gem(-3 + motion[frame] * 2, 10, 3, 3, '#e1e0a4');
}

const artwork = {
  basic_knife: basicKnife,
  combat_knife: combatKnife,
  pierce_lance: pierceLance,
  orbit_blade: orbitBlade,
  scatter_fang: scatterFang,
  pulse_rifle: pulseRifle,
  void_repeater: voidRepeater,
  thunder_bow: thunderBow,
  chrono_cannon: chronoCannon,
  singularity_lotus: singularityLotus,
  starfall_staff: starfallStaff,
  prism_beam: prismBeam,
  rune_codex: runeCodex,
  spirit_bell: spiritBell,
  corrosive_hex: corrosiveHex
};

const atlas = new PNG({ width: FRAME_COUNT * CELL, height: WEAPON_ORDER.length * CELL });
WEAPON_ORDER.forEach((id, row) => {
  for (let frame = 0; frame < FRAME_COUNT; frame += 1) {
    artwork[id](brush(atlas, frame * CELL, row * CELL), frame);
  }
});

// Flat pixel colors compress better as unfiltered scanlines with normal deflate.
const data = PNG.sync.write(atlas, { filterType: 0, deflateStrategy: 0 });
if (process.argv.includes('--check')) {
  if (!data.equals(readFileSync(output))) throw new Error('Weapon flight atlas needs to be rebuilt');
} else {
  writeFileSync(output, data);
}
