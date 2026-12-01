import { readFile, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { WEAPON_ORDER } from '../js/core/weapon-system.js';
import { drawLine, fillRect, surface } from './lib/png-surface.mjs';

const CELL = 64;
const FRAMES = 4;
const CENTER = CELL / 2;
const TAU = Math.PI * 2;

const palettes = {
  basic_knife: ['#3a282b', '#915936', '#ebb279', '#fff0be'],
  combat_knife: ['#253147', '#7689af', '#b7e9ef', '#f4e8eb'],
  pierce_lance: ['#512833', '#bd523e', '#ff9d55', '#ffe7ad'],
  orbit_blade: ['#212c39', '#526e91', '#73d49c', '#caffb4'],
  scatter_fang: ['#4b252d', '#ad483b', '#ef9760', '#ffe0a4'],
  pulse_rifle: ['#21345b', '#346fc0', '#69b9fa', '#d4f9f3'],
  void_repeater: ['#281b43', '#614296', '#b17aec', '#efcaff'],
  thunder_bow: ['#3e3344', '#96764d', '#fbcb63', '#fff2ba'],
  chrono_cannon: ['#382441', '#a24677', '#e87a9c', '#ffc7cb'],
  singularity_lotus: ['#241b38', '#61527c', '#ae95dc', '#e9ceff'],
  starfall_staff: ['#20324f', '#4d75a0', '#8dd3e8', '#e6f5bc'],
  prism_beam: ['#223647', '#5f789f', '#8cdbc8', '#eaf7ef'],
  rune_codex: ['#1b3b3b', '#42826c', '#78d59b', '#cff5b3'],
  spirit_bell: ['#222940', '#525b91', '#a9ade0', '#e8f0ed'],
  corrosive_hex: ['#29372a', '#5d7f3e', '#a9df62', '#ebff9d'],
};

const MIRROR = '#c4a2e8';
const VOLT = '#7edce8';
const GLASS = '#7fcaa4';
const PETAL = '#d08bad';

function makeFrame(weaponId, frame, impact) {
  const target = surface(CELL, CELL);
  const scaling = (impact ? [0.79, 1, 1.02, 0.91] : [0.76, 1, 0.98, 0.92])[frame];
  const opacity = [255, 255, 158, 86][frame];
  const [shade, dark, mid, light] = palettes[weaponId];
  const position = (value) => Math.round(CENTER + value * scaling);
  const point = (x, y, size, color) => {
    fillRect(target, position(x) - Math.floor(size / 2), position(y) - Math.floor(size / 2),
      size, size, color);
  };
  const stroke = (points, color, width = 2) => {
    for (let i = 1; i < points.length; i += 1) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      drawLine(target, position(x0), position(y0), position(x1), position(y1), color, width);
    }
  };
  const polygon = (points, fill, edge) => {
    const vertices = points.map(([x, y]) => [position(x), position(y)]);
    const ys = vertices.map(([, y]) => y);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      const crossings = [];
      for (let i = 0; i < vertices.length; i += 1) {
        const [ax, ay] = vertices[i];
        const [bx, by] = vertices[(i + 1) % vertices.length];
        if ((ay > y) !== (by > y)) crossings.push(ax + (y - ay) * (bx - ax) / (by - ay));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i < crossings.length; i += 2) {
        const left = Math.ceil(crossings[i]);
        fillRect(target, left, y, Math.floor(crossings[i + 1]) - left + 1, 1, fill);
      }
    }
    if (edge) stroke([...points, points[0]], edge);
  };
  const arc = (x, y, width, height, from, to, color, thickness = 2) => {
    const points = Array.from({ length: 17 }, (_, i) => {
      const angle = from + (to - from) * i / 16;
      return [x + Math.cos(angle) * width, y + Math.sin(angle) * height];
    });
    stroke(points, color, thickness);
  };
  const shard = (x, y, dx, dy, size = 3, color = mid) => {
    polygon([[x, y], [x + dx * size, y + dy * size], [x - dy * 2, y + dx * 2]], color);
  };
  const diamond = (x, y, width, height, fill = dark, edge = mid) => {
    polygon([[x - width, y], [x, y - height], [x + width, y], [x, y + height]], fill, edge);
  };
  const star = (x, y, size, color = mid) => {
    const waist = size * 0.36;
    polygon([[x - size, y], [x - waist, y - waist], [x, y - size],
      [x + waist, y - waist], [x + size, y], [x + waist, y + waist],
      [x, y + size], [x - waist, y + waist]], color);
  };

  const art = {
    point, stroke, polygon, arc, shard, diamond, star, shade, dark, mid, light, frame,
    // The central silhouette breaks on the third frame. At the end only moving debris remains.
    body: frame < 3,
    core: frame < 2
  };
  artwork[weaponId][impact ? 'hit' : 'release'](art);
  if (opacity < 255) {
    for (let offset = 3; offset < target.pixels.length; offset += 4) {
      if (target.pixels[offset]) target.pixels[offset] = opacity;
    }
  }
  return target;
}

const artwork = {
  basic_knife: {
    release({ polygon, stroke, shard, shade, dark, mid, light, frame, body, core }) {
      const advance = frame * 4;
      if (body) for (const side of [-1, 1]) {
        polygon([[-9 + advance, 5 * side], [3 + advance, 4 * side], [20 + advance, 10 * side],
          [10 + advance, 13 * side], [-2 + advance, 11 * side]], shade, dark);
        stroke([[-5 + advance, 10 * side], [8 + advance, 11 * side], [20 + advance, 10 * side]], mid, 3);
      }
      if (core) stroke([[-19, 4], [-10, 4], [2, -2]], light, 3);
      shard(-12 - frame, -7, -1, -0.5, 5, mid);
      shard(14 + frame * 3, 3 + frame * 2, 1, 1, 4, dark);
    },
    hit({ polygon, stroke, shard, shade, mid, dark, light, frame, body, core }) {
      const gap = 3 + frame * 4;
      for (const side of [-1, 1]) {
        const drift = side * frame * 2;
        if (body) {
          polygon([[drift - 6, side * gap], [drift + 10, side * (gap + 2)],
            [drift + 5, side * (gap + 7)], [drift - 2, side * (gap + 6)]], shade, mid);
        } else {
          shard(drift, side * (gap + 3), side, side * 0.6, 6, mid);
        }
        shard(12 + frame * 3, side * (4 + frame * 4), 1, side, 5 - frame, dark);
      }
      if (core) stroke([[-19, 6], [-6, 3], [5, -2], [21, -6]], light, 3);
      shard(-9 - frame * 3, -5 - frame * 4, -1, -1, 4, mid);
    }
  },
  combat_knife: {
    release({ polygon, stroke, shard, dark, mid, light, frame, body, core }) {
      if (body) {
        const advance = frame * 3;
        polygon([[-4 + advance, -20], [9 + advance, -16], [20 + advance, -5],
          [21 + advance, 5], [15 + advance, 16], [2 + advance, 23], [9 + advance, 12],
          [11 + advance, 2], [8 + advance, -9]], dark, mid);
        stroke([[9 + advance, -15], [20 + advance, -5], [21 + advance, 5],
          [15 + advance, 15], [4 + advance, 21]], core ? light : mid, 3);
      }
      shard(4 + frame * 5, -15 - frame * 3, 1, -0.5, 5, MIRROR);
      shard(-8 + frame * 5, 13 + frame * 3, 1, -0.6, 6, mid);
    },
    hit({ polygon, stroke, diamond, dark, mid, light, frame, body, core }) {
      const gap = frame * 5;
      if (body) {
        polygon([[-9, -1 - gap], [11, -20 - gap / 3], [17, -18 - gap / 3],
          [6, -7 - gap], [1, -4 - gap]], dark, mid);
        polygon([[-19 + gap / 3, 19 + gap / 4], [-13, 7 + gap], [9, 0 + gap],
          [1, 9 + gap], [-6, 16 + gap / 3]], dark, MIRROR);
      }
      if (core) stroke([[-20, 13], [-9, 7], [9, -7], [21, -13]], light, 3);
      diamond(16 + gap / 2, 6 + frame * 4, 3, 5, mid, mid);
      diamond(-11 - frame * 3, -8 - frame * 4, 2, 4, MIRROR, MIRROR);
    }
  },
  pierce_lance: {
    release({ polygon, stroke, shard, shade, dark, mid, light, frame, body, core }) {
      if (body) {
        polygon([[-12, -13], [4 + frame * 3, -4], [24 + frame, 0], [3 + frame * 3, 6],
          [-11, 15], [-5, 5], [-5, -5]], shade, dark);
        stroke([[-5, -7], [5, -3], [23 + frame, 0], [6, 3], [-4, 9]], mid, 3);
      }
      if (core) stroke([[-17, 0], [18, 0]], light, 3);
      shard(-8 - frame * 4, -9 - frame * 3, -1, -0.4, 6, mid);
      shard(2 + frame * 4, 8 + frame * 4, -1, 0.8, 5, dark);
    },
    hit({ polygon, stroke, shard, shade, mid, light, frame, body, core }) {
      const gap = frame * 3;
      for (const side of [-1, 1]) {
        if (body) {
          polygon([[-9 - gap, side * (6 + gap)], [0, side * (3 + gap)], [13 + gap, side * (10 + gap)],
            [5, side * (12 + gap)]], shade, mid);
        }
        shard(7 + frame * 5, side * (5 + frame * 3), 1, side * 0.25, 8 - frame, light);
      }
      if (body) stroke([[-20, 0], [23 + frame, 0]], core ? light : mid, core ? 4 : 2);
      shard(-16 - frame * 3, 7 + frame * 2, -1, 0.4, 5, mid);
    }
  },
  orbit_blade: {
    release({ arc, polygon, stroke, shard, dark, mid, light, frame, body }) {
      const cx = 4 + frame * 3;
      const twist = frame * 0.5;
      if (body) {
        arc(cx - 5, 1, 19, 13, 1.0 + twist, 4.7 + twist, dark, 3);
        arc(cx, 0, 14, 12, twist, 5.7 + twist, mid, 4);
        for (let i = 0; i < 6; i += 1) {
          const a = i * TAU / 6 + twist;
          const x = cx + Math.cos(a) * 13;
          const y = Math.sin(a) * 11;
          polygon([[x, y], [x + Math.cos(a) * 5, y + Math.sin(a) * 5],
            [x + Math.sin(a) * 6, y - Math.cos(a) * 6]], light);
        }
      }
      stroke([[-19, 6 + frame * 3], [-15, 10 + frame * 3], [-9 + frame * 4, 13 + frame * 3]], mid, 2);
      shard(5 + frame * 6, -10 - frame * 2, 1, -1, 5, light);
    },
    hit({ arc, polygon, shard, dark, mid, light, frame, body, core }) {
      const gap = 2 + frame * 4;
      for (const side of [-1, 1]) {
        const cx = side * gap;
        const cy = side * gap * 0.65;
        if (body) {
          arc(cx, cy, 12, 10, side > 0 ? -0.7 : 2.4, side > 0 ? 1.8 : 4.9, dark, 5);
          arc(cx, cy, 14, 11, side > 0 ? -0.6 : 2.5, side > 0 ? 1.5 : 4.7, mid, 3);
        }
        polygon([[cx + side * 11, cy], [cx + side * 17, cy - side * 3], [cx + side * 11, cy - side * 6]], mid);
      }
      if (core) shard(-10, 4, 1, -0.45, 26, light);
      shard(8 + frame * 4, -9 - frame * 3, 1, -1, 4, mid);
      shard(-3 - frame * 4, 10 + frame * 3, -1, 1, 5, mid);
    }
  },
  scatter_fang: {
    release({ polygon, stroke, shard, point, shade, dark, mid, light, frame, body, core }) {
      if (body) {
        for (const side of [-1, 1]) {
          const spread = 2 + frame * 4;
          polygon([[-11, side * 3], [3, side * (5 + spread)], [18 + frame * 2, side * (8 + spread)],
            [9, side * (13 + spread)], [0, side * (9 + spread)], [-2, side * (8 + spread)]], shade, mid);
          shard(6 + frame * 3, side * (10 + spread), 1, side * 0.5, 10, dark);
        }
      }
      if (core) stroke([[-11, 0], [0, 0], [11, 0]], light, 5);
      point(17 + frame * 3, 1, 4 - frame, mid);
      shard(12 + frame * 4, -13 - frame * 3, 1, -0.5, 4, light);
      shard(9 + frame * 4, 13 + frame * 3, 1, 0.5, 5, mid);
    },
    hit({ polygon, shard, point, shade, dark, mid, light, frame, body, core }) {
      const gap = [4, 1, 7, 13][frame];
      for (const side of [-1, 1]) {
        if (body) {
          polygon([[-16, side * (gap + 5)], [-6, side * (gap + 8)], [13 + frame, side * (gap + 7)],
            [18 + frame, side * (gap + 1)], [5, side * (gap + 3)], [1, side * gap], [-2, side * (gap + 4)],
            [-8, side * (gap + 1)], [-12, side * (gap + 5)]], shade, mid);
        }
        shard(10 + frame * 3, side * (gap + 5), 1, side * 0.5, 7, body ? dark : mid);
        point(-10 - frame * 4, side * (gap + 2), 4 - frame, mid);
      }
      if (core) point(1, 0, 5, light);
    }
  },
  pulse_rifle: {
    release({ polygon, stroke, point, dark, mid, light, frame, body, core }) {
      const offset = frame * 4;
      if (body) {
        polygon([[-8 + offset, -5], [12 + offset, -5], [18 + offset, 0], [12 + offset, 5],
          [-8 + offset, 5], [-3 + offset, 0]], dark, mid);
        stroke([[-1 + offset, 0], [15 + offset, 0]], core ? light : mid, 3);
      }
      for (let i = 0; i < 3; i += 1) {
        const x = -18 + i * 6 + frame * 3;
        point(x, i % 2 === 0 ? -8 - frame : 8 + frame, 4, i === 1 ? mid : dark);
      }
      point(13 + offset, 0, 4 - frame, mid);
    },
    hit({ diamond, stroke, point, dark, mid, light, frame, body, core }) {
      const gap = 5 + frame * 4;
      if (body) diamond(0, 0, 8, 8, dark, mid);
      if (core) {
        stroke([[-12, 0], [12, 0]], light, 3);
        stroke([[0, -12], [0, 12]], light, 3);
      }
      for (const side of [-1, 1]) {
        point(5 + frame * 5, side * gap, 5 - frame, mid);
        point(-3 - frame * 3, side * (gap + 3), 4 - frame, dark);
      }
      point(13 + frame * 3, 0, 5 - frame, mid);
    }
  },
  void_repeater: {
    release({ polygon, stroke, shard, shade, dark, mid, light, frame, body }) {
      const offset = frame * 5;
      if (body) {
        polygon([[-7 + offset, -9], [9 + offset, -6], [17 + offset, -1], [7 + offset, 8],
          [-3 + offset, 11], [0 + offset, 1]], shade, mid);
        stroke([[-3 + offset, -7], [4 + offset, -2], [1 + offset, 4], [12 + offset, 0]], light, 3);
      }
      shard(-16 + frame * 3, -8 - frame * 2, -1, 1, 6, dark);
      shard(-14 + frame * 4, 7 + frame * 3, 1, -0.6, 7, mid);
      shard(5 + offset, 11 + frame * 2, 0.7, 1, 4, dark);
    },
    hit({ polygon, stroke, shard, shade, dark, mid, light, frame, body, core }) {
      const gap = frame * 4;
      if (body) {
        polygon([[-11 - gap, -19], [6, -12 - gap], [-gap, -5], [4 - gap, 3],
          [-11 - gap, 15], [-7 - gap, 4], [-14 - gap, -4]], shade, mid);
        polygon([[7 + gap, -12], [11 + gap, -4], [5 + gap, 4], [17 + gap, 12],
          [11 + gap, 18], [1 + gap, 11], [gap, 4]], shade, dark);
      }
      if (core) stroke([[6, -12], [-1, -5], [3, 2], [-6, 10]], light, 3);
      shard(-12 - frame * 3, 12 + frame * 3, -0.4, 1, 5, mid);
      shard(12 + frame * 3, -12 - frame * 3, 0.7, -1, 6, mid);
    }
  },
  thunder_bow: {
    release({ polygon, stroke, shard, dark, mid, light, frame, body, core }) {
      const offset = frame * 3;
      if (body) {
        stroke([[-14, -17], [-4, -12], [-1, -6], [5, -3], [3, 3], [-5, 7], [-8, 14], [-17, 17]], VOLT, 3);
        polygon([[9 + offset, -8], [23 + offset, 0], [9 + offset, 8], [13 + offset, 0]], dark, mid);
        stroke([[-16 + offset, 0], [18 + offset, 0]], core ? light : mid, 3);
      }
      shard(-11 - frame * 3, -10 - frame * 4, -1, -0.4, 6, mid);
      shard(7 + frame * 4, 10 + frame * 3, 1, 0.4, 5, VOLT);
    },
    hit({ stroke, diamond, shard, dark, mid, light, frame, body, core }) {
      const gap = frame * 3;
      stroke([[-17 - gap, -13], [-7 - gap, -10], [-10 - gap, -4], [-2 - gap, 0],
        [-5 - gap, 6], [3 - gap, 11]], mid, 3);
      stroke([[17 + gap, -15], [9 + gap, -9], [14 + gap, -4], [4 + gap, 2],
        [11 + gap, 7], [14 + gap, 14]], VOLT, 3);
      if (body) diamond(0, 0, 7, 5, dark, mid);
      if (core) stroke([[-11, 0], [8, 0], [14, -6]], light, 3);
      shard(13 + gap, 10 + gap, 1, 0.3, 5, mid);
    }
  },
  chrono_cannon: {
    release({ arc, stroke, diamond, point, dark, mid, light, frame, body, core }) {
      const offset = frame * 4;
      if (body) {
        for (const [x, height] of [[-12, 17], [-3, 12], [5, 8]]) {
          arc(x + offset, 0, 4, height, -Math.PI / 2, 3 * Math.PI / 2, x < 0 ? dark : mid, 3);
        }
        diamond(12 + offset, 0, 8, 6, dark, mid);
      }
      if (core) stroke([[0, 0], [15 + offset, 0]], light, 3);
      point(-12 - frame * 3, 19 + frame, 5 - frame, VOLT);
      point(-3 + frame * 2, -17 - frame, 5 - frame, mid);
      point(12 + frame * 3, 5 + frame * 3, 4, mid);
    },
    hit({ arc, stroke, point, dark, mid, light, frame, core }) {
      const radius = 11 + frame * 3;
      for (let i = 0; i < 4; i += 1) {
        const angle = i * TAU / 4;
        arc(0, 0, radius, radius, angle + 0.12 + frame * 0.08, angle + 1.24, dark, 4);
        stroke([[Math.cos(angle) * (radius - 5), Math.sin(angle) * (radius - 5)],
          [Math.cos(angle) * (radius + 3), Math.sin(angle) * (radius + 3)]], i % 2 === 0 ? mid : VOLT, 3);
      }
      if (core) stroke([[0, -8], [0, 0], [7, 5]], light, 4);
      point(-6 - frame * 4, -4 - frame * 4, 4, mid);
      point(6 + frame * 4, 5 + frame * 4, 4, VOLT);
    }
  },
  singularity_lotus: {
    release({ arc, polygon, diamond, shard, shade, dark, mid, light, frame, body }) {
      const offset = frame * 4;
      if (body) {
        arc(offset - 6, 0, 14, 12, 1.4, 5.4, dark, 4);
        for (const side of [-1, 1]) {
          polygon([[offset - 6, 0], [offset - 2, side * 11], [offset + 9, side * 17],
            [offset + 8, side * 8]], dark, mid);
        }
        diamond(offset + 5, 0, 12, 6, shade, light);
      }
      shard(-11 + frame * 2, 13 + frame * 2, -1, -0.6, 6, PETAL);
      shard(6 + frame * 5, -13 - frame * 2, 1, -1, 5, mid);
    },
    hit({ polygon, arc, shard, diamond, shade, dark, mid, light, frame, body, core }) {
      const radius = [14, 19, 20, 10][frame];
      for (let i = 0; i < 5; i += 1) {
        const a = i * TAU / 5 + frame * 0.2;
        const from = (r, turn) => [Math.cos(a + turn) * r, Math.sin(a + turn) * r];
        const arm = [from(radius * 0.44, -0.3), from(radius, -0.14),
          from(radius + 4, 0.46), from(radius * 0.66, 0.67)];
        polygon(arm, dark, i % 2 ? PETAL : mid);
      }
      if (body) diamond(0, 0, 7 - frame, 7 - frame, shade, core ? light : mid);
      if (core) arc(0, 0, 10, 10, 0.5, 2.3, light, 2);
      shard(-10 - frame * 3, -12 - frame * 3, -1, -0.5, 4, PETAL);
    }
  },
  starfall_staff: {
    release({ stroke, star, shard, dark, mid, light, frame, body, core }) {
      const x = 5 + frame * 5;
      if (body) {
        stroke([[-19, -13], [-8 + frame * 2, -10], [x, -1]], dark, 4);
        stroke([[-10, -17], [0 + frame * 2, -11], [x, -1]], mid, 3);
        star(x, 0, 9, core ? light : mid);
      }
      star(-10 + frame * 4, -13 - frame * 2, 5, mid);
      star(2 + frame * 4, 11 + frame * 2, 4, dark);
      shard(13 + frame * 3, 4 + frame * 3, 1, 1, 5, mid);
    },
    hit({ star, stroke, shard, dark, mid, light, frame, body, core }) {
      const gap = frame * 4;
      if (body) star(0, 0, 13 - frame * 3, core ? light : mid);
      stroke([[-19, -7 - gap], [-7, -4 - gap], [-1, -1 - gap]], dark, 3);
      stroke([[3, 3 + gap], [10, 8 + gap], [21, 11 + gap]], mid, 3);
      star(-10 - gap, 8 + gap, 5, mid);
      star(8 + gap, -10 - gap, 6 - frame * 0.5, light);
      shard(9 + gap, 3 - frame, 1, 0, 7, mid);
    }
  },
  prism_beam: {
    release({ polygon, stroke, diamond, shard, shade, dark, mid, light, frame, body, core }) {
      if (body) {
        diamond(-5 + frame * 2, 0, 11, 15, shade, mid);
        stroke([[-5 + frame * 2, -14], [-5 + frame * 2, 0], [-5 + frame * 2, 14]], dark, 3);
        polygon([[-5, -3], [15, -2], [24 + frame, 0], [15, 3], [-5, 3]], core ? light : mid);
        stroke([[2, -6], [13, -10], [22 + frame, -11]], VOLT, 3);
        stroke([[2, 6], [13, 10], [22 + frame, 11]], MIRROR, 3);
      }
      shard(13 + frame * 3, -9 - frame * 3, 1, -1, 5, VOLT);
      shard(13 + frame * 3, 9 + frame * 3, 1, 1, 5, MIRROR);
    },
    hit({ stroke, polygon, shard, shade, dark, mid, light, frame, core }) {
      const gap = frame * 4;
      polygon([[-6, -3 - gap], [5, -16 - gap], [10, -12 - gap], [6, -4 - gap]], shade, VOLT);
      polygon([[-4, 5 + gap], [8, 2 + gap], [12, 9 + gap], [3, 15 + gap]], dark, MIRROR);
      if (core) stroke([[-21, 0], [0, 0], [21, 0]], light, 3);
      stroke([[7 + frame * 3, -3 - gap], [18 + frame * 2, -7 - gap]], mid, 3);
      shard(12 + frame * 3, 3 + gap, 1, 1, 6, MIRROR);
      shard(-12 - frame * 2, 2 + gap, -1, 0.7, 5, VOLT);
    }
  },
  rune_codex: {
    release({ polygon, stroke, point, shade, dark, mid, light, frame, body, core }) {
      const offset = frame * 2;
      if (body) {
        for (const side of [-1, 1]) {
          polygon([[-10 + offset, 0], [-15 + offset, side * 13], [-1 + offset, side * 11],
            [9 + offset, side * 5], [13 + offset, 0]], shade, mid);
          stroke([[-9 + offset, side * 7], [-2 + offset, side * 6], [3 + offset, side * 3]], core ? light : dark, 2);
        }
        stroke([[-14 + offset, 0], [12 + offset, 0]], mid, 3);
      }
      point(11 + frame * 4, -11 - frame, 4, light);
      point(17 + frame * 3, 9 + frame * 2, 4, mid);
      point(-8 + frame * 4, -17 - frame, 3, dark);
    },
    hit({ stroke, diamond, point, dark, mid, light, frame, body, core }) {
      const radius = 11 + frame * 4;
      const sign = frame % 2 === 0 ? 1 : -1;
      if (body) {
        diamond(0, 0, radius, radius * 0.82, dark, mid);
        stroke([[-5, 5], [-5, -5], [4, 0], [4, -6]], core ? light : mid, 3);
      }
      for (const side of [-1, 1]) {
        stroke([[side * radius, -6 * sign], [side * radius, 2 * sign],
          [side * (radius + 4), 2 * sign]], mid, 3);
        point(side * 4, side * radius, 4, light);
        point(side * (radius - 5), side * (radius - 5), 4, dark);
      }
    }
  },
  spirit_bell: {
    release({ arc, polygon, stroke, point, dark, mid, light, frame, body, core }) {
      const offset = frame * 4;
      if (body) {
        polygon([[-10 + offset, 7], [-6 + offset, 2], [-6 + offset, -6], [-2 + offset, -11],
          [5 + offset, -11], [9 + offset, -6], [9 + offset, 2], [14 + offset, 7]], dark, mid);
        stroke([[-9 + offset, 7], [13 + offset, 7]], core ? light : mid, 3);
      }
      arc(1 + offset, 10 + frame, 8 + frame * 2, 5, 0.18, 2.9, mid, 3);
      arc(1 + offset, 14 + frame * 2, 12 + frame * 2, 5, 0.3, 2.8, dark, 2);
      point(12 + frame * 4, -13 - frame * 3, 4, light);
    },
    hit({ arc, polygon, point, dark, mid, light, frame, body, core }) {
      const offset = frame * 3;
      for (const side of [-1, 1]) {
        const cy = side * (4 + offset);
        const cx = side * (offset - 1);
        if (body) {
          polygon([[cx - 12, cy + side * 6], [cx - 4, cy - side * 1], [cx + 1, cy - side * 7],
            [cx + 9, cy - side * 7], [cx + 13, cy - side * 3], [cx + 9, cy + side * 2],
            [cx + 3, cy + side * 4]], dark, mid);
          if (core) point(cx + 8, cy - side * 4, 3, light);
        }
        arc(cx - 8, cy + side * 5, 5 + frame, 4, side > 0 ? 0.5 : 3.5,
          side > 0 ? 2.7 : 5.8, mid, 2);
        point(cx + 12, cy + side * 6, 4 - frame, light);
      }
    }
  },
  corrosive_hex: {
    release({ polygon, stroke, diamond, point, shade, dark, mid, light, frame, body }) {
      const offset = frame * 4;
      if (body) {
        polygon([[-10 + offset, 3], [-6 + offset, -5], [3 + offset, -7], [9 + offset, -6],
          [15 + offset, -10], [19 + offset, -5], [13 + offset, 0], [11 + offset, 7],
          [4 + offset, 12], [-5 + offset, 11]], shade, GLASS);
        polygon([[-7 + offset, 5], [-1 + offset, 1], [2 + offset, 3], [9 + offset, 0],
          [8 + offset, 7], [3 + offset, 10], [-4 + offset, 9]], mid);
        stroke([[14 + offset, -10], [18 + offset, -6]], light, 3);
      }
      diamond(-12 + frame * 3, 9 + frame * 3, 3, 4, dark, mid);
      point(-6 + frame * 4, -11 - frame * 3, 4, light);
    },
    hit({ polygon, stroke, diamond, shard, dark, mid, light, frame, body }) {
      const gap = 3 + frame * 4;
      if (body) {
        polygon([[-16, 6], [-11, 2], [-5, 4], [-6, -6], [-1, -3], [2, -10],
          [7, -3], [11, -4], [8, 3], [20, 8], [13, 11], [-11, 11]], dark, mid);
        stroke([[-9, 7], [-4, 5], [0, 7], [6, 4], [12, 8]], light, 3);
      }
      diamond(9 + frame * 3, gap + 8, 3, 5, dark, mid);
      diamond(-7 - frame * 3, gap + 6, 3, 4, dark, mid);
      shard(8 + frame * 3, -gap, 0.4, -1, 6, GLASS);
      shard(-8 - frame * 3, -gap + 1, -1, -0.6, 6, GLASS);
      shard(-2, -gap - 3, -0.3, -1, 4, mid);
    }
  }
};

const atlas = new PNG({ width: CELL * FRAMES * 2, height: CELL * WEAPON_ORDER.length });
for (const [row, weaponId] of WEAPON_ORDER.entries()) {
  for (let col = 0; col < FRAMES * 2; col += 1) {
    const sprite = makeFrame(weaponId, col % FRAMES, col >= FRAMES);
    for (let y = 0; y < CELL; y += 1) {
      const offset = ((row * CELL + y) * atlas.width + col * CELL) * 4;
      atlas.data.set(sprite.pixels.subarray(y * CELL * 4, (y + 1) * CELL * 4), offset);
    }
  }
}
const output = new URL('../assets/sprites/weapon-contact.png', import.meta.url);
const data = PNG.sync.write(atlas);
if (process.argv.includes('--check')) {
  const current = await readFile(output);
  if (!data.equals(current)) throw new Error('Weapon contact atlas is stale; run node scripts/build-weapon-contact-art.mjs');
} else {
  await writeFile(output, data);
}
