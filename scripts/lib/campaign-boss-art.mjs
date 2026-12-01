import { PNG } from 'pngjs';

// The rigs use coordinates on a 128-pixel drawing board. The packed Thorn Court
// sheet is sampled back onto its original 96-pixel cells, with its poses intact.
const BOARD = 128;

export function renderCampaignBossAtlas(job, baseAtlas) {
  const rig = CAMPAIGN_BOSS_RIGS[job.spec.id];
  if (!rig) return baseAtlas;

  const { spec } = job;
  const result = new PNG({ width: baseAtlas.width, height: baseAtlas.height });
  const rest = readMaterialFrame(baseAtlas, spec, 'idle', 0, rig);
  const assembled = newFrame(spec);
  paintPose(assembled, rest, rig, motion('idle', 0));

  for (const [name, state] of Object.entries(spec.states)) {
    state.frames.forEach((column, index) => {
      let cell;
      if (rig.packed && (name === 'idle' || name === 'move' || name === 'hurt' || name === 'death')) {
        cell = readMaterialFrame(baseAtlas, spec, name, column, rig);
      } else {
        cell = newFrame(spec);
        if (name === 'death') paintBreakup(cell, assembled, rig, index);
        else paintPose(cell, rest, rig, motion(name, index));
      }
      for (let y = 0; y < cell.height; y += 1) {
        const target = ((state.row * cell.height + y) * result.width + column * cell.width) * 4;
        cell.data.copy(result.data, target, y * cell.width * 4, (y + 1) * cell.width * 4);
      }
    });
  }

  return result;
}

function newFrame(spec) {
  return new PNG({ width: spec.frameWidth, height: spec.frameHeight });
}

function readMaterialFrame(atlas, spec, name, column, rig) {
  const cell = newFrame(spec);
  const row = spec.states[name].row;
  const left = column * cell.width;
  const top = row * cell.height;
  const luminance = new Float32Array(cell.width * cell.height);
  const ramp = rig.ramp.map(rgb);
  const lowerRamp = rig.lowerRamp?.map(rgb);
  const emissive = rig.light.map(rgb);

  for (let y = 0; y < cell.height; y += 1) {
    for (let x = 0; x < cell.width; x += 1) {
      const offset = ((top + y) * atlas.width + left + x) * 4;
      const [r, g, b, a] = atlas.data.subarray(offset, offset + 4);
      luminance[y * cell.width + x] = a ? (r * 0.23 + g * 0.67 + b * 0.10) : -1;
    }
  }

  for (let y = 0; y < cell.height; y += 1) {
    for (let x = 0; x < cell.width; x += 1) {
      const value = luminance[y * cell.width + x];
      if (value < 0) continue;
      const offset = ((top + y) * atlas.width + left + x) * 4;
      const [r, g, b] = atlas.data.subarray(offset, offset + 3);
      let sum = value * 2;
      let weight = 2;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if ((dx === 0 && dy === 0) || x + dx < 0 || x + dx >= cell.width || y + dy < 0 || y + dy >= cell.height) continue;
          const neighbor = luminance[(y + dy) * cell.width + x + dx];
          if (neighbor < 0) continue;
          sum += neighbor;
          weight += 1;
        }
      }
      const materialValue = sum / weight;
      const shade = Math.min(6, Math.floor((materialValue + (rig.shadeBias ?? 11)) / 32));
      const glow = rig.emits(r, g, b) && value > 48 && materialValue >= (rig.glowThreshold ?? 0);
      const body = lowerRamp && y > 66 ? lowerRamp : ramp;
      const color = glow ? emissive[value > 211 ? 2 : value > 126 ? 1 : 0] : body[shade];
      writePixel(cell, x, y, color);
    }
  }
  return cell;
}

function motion(name, index) {
  return {
    name,
    index,
    breath: name === 'idle' ? [0, 0.68, 1, 0.38][index] : 0,
    stride: name === 'move' ? [0.35, 1, -0.35, -1][index] : 0,
    ready: name === 'windup' ? [0.25, 0.63, 1][index] : 0,
    strike: name === 'attack' ? [1, 0.87, 0.63, 0.39, 0.2, 0.06][index] : 0,
    recoil: name === 'hurt' ? [1, 0.32][index] : 0,
    awaken: name === 'phase' ? [0.25, 0.55, 0.9, 1, 0.68, 0.3][index] : 0
  };
}

function paintPose(frame, rest, rig, pose) {
  const draw = brush(frame);
  const warp = rig.warp(pose);
  const tint = pose.recoil ? rgb(rig.light[1]) : null;
  rig.behind?.(draw, pose);

  for (let y = 1; y < frame.height - 1; y += 1) {
    for (let x = 1; x < frame.width - 1; x += 1) {
      const px = x * BOARD / frame.width;
      const py = y * BOARD / frame.height;
      let sx = px;
      let sy = py;
      for (let solve = 0; solve < 3; solve += 1) {
        const [dx, dy] = warp(sx, sy);
        sx = px - dx;
        sy = py - dy;
      }
      if (rig.cut?.(sx, sy)) continue;
      const tx = Math.round(sx * frame.width / BOARD);
      const ty = Math.round(sy * frame.height / BOARD);
      if (tx < 0 || tx >= rest.width || ty < 0 || ty >= rest.height) continue;
      const offset = (ty * rest.width + tx) * 4;
      if (!rest.data[offset + 3]) continue;
      const source = rest.data.subarray(offset, offset + 3);
      const color = tint ? mix(source, tint, pose.recoil * 0.16) : source;
      writePixel(frame, x, y, color);
    }
  }

  const pin = (x, y) => {
    const [dx, dy] = warp(x, y);
    return [x + dx, y + dy];
  };
  rig.front(draw, pose, pin);
}

function paintBreakup(frame, assembled, rig, index) {
  const dark = rgb(rig.ramp[0]);
  const fragments = rig.pieces.map(([x, y, dx, dy, turn, delay]) => {
    const t = clamp((index + 0.7 - delay) / (7.7 - delay));
    return { x, y, dx: dx * t, dy: dy * t, t, cos: Math.cos(t * turn), sin: Math.sin(t * turn) };
  });
  for (let y = 1; y < assembled.height - 1; y += 1) {
    for (let x = 1; x < assembled.width - 1; x += 1) {
      const offset = (y * assembled.width + x) * 4;
      if (assembled.data[offset + 3] === 0) continue;
      const piece = fragments[rig.segment(x, y)];
      if (piece.t >= 0.9) continue;
      const scale = 1 - piece.t * piece.t * 0.72;
      const localX = (x - piece.x) * scale;
      const localY = (y - piece.y) * scale;
      const tx = piece.x + piece.dx + localX * piece.cos - localY * piece.sin;
      const ty = piece.y + piece.dy + localX * piece.sin + localY * piece.cos;
      writePixel(frame, tx, ty, mix(assembled.data.subarray(offset, offset + 3), dark, piece.t * 0.72));
    }
  }
  rig.remnant(brush(frame), index);
}

function brush(frame) {
  const scale = frame.width / BOARD;
  const dot = (x, y, color, size = 1) => {
    const span = Math.max(1, Math.round(size * scale));
    const left = Math.round(x * scale) - Math.floor(span / 2);
    const top = Math.round(y * scale) - Math.floor(span / 2);
    const value = rgb(color);
    for (let py = top; py < top + span; py += 1) {
      for (let px = left; px < left + span; px += 1) writePixel(frame, px, py, value);
    }
  };
  const line = (color, size, ...points) => {
    for (let i = 1; i < points.length; i += 1) {
      const [x1, y1] = points[i - 1];
      const [x2, y2] = points[i];
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))));
      for (let s = 0; s <= steps; s += 1) dot(x1 + (x2 - x1) * s / steps, y1 + (y2 - y1) * s / steps, color, size);
    }
  };
  const poly = (color, ...points) => {
    const vertices = points.map(([x, y]) => [x * scale, y * scale]);
    const value = rgb(color);
    const minY = Math.max(1, Math.floor(Math.min(...vertices.map(([, y]) => y))));
    const maxY = Math.min(frame.height - 2, Math.ceil(Math.max(...vertices.map(([, y]) => y))));
    for (let y = minY; y <= maxY; y += 1) {
      const scanline = y + 0.5;
      const crossings = [];
      for (let i = 0; i < vertices.length; i += 1) {
        const [x1, y1] = vertices[i];
        const [x2, y2] = vertices[(i + 1) % vertices.length];
        if ((y1 > scanline) !== (y2 > scanline)) crossings.push(x1 + (x2 - x1) * (scanline - y1) / (y2 - y1));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i < crossings.length; i += 2) {
        for (let x = Math.ceil(crossings[i] - 0.5); x < crossings[i + 1] - 0.5; x += 1) writePixel(frame, x, y, value);
      }
    }
  };
  return { dot, line, poly };
}

function writePixel(frame, x, y, color) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 1 || x >= frame.width - 1 || y < 1 || y >= frame.height - 1) return;
  const offset = (y * frame.width + x) * 4;
  frame.data[offset] = color[0];
  frame.data[offset + 1] = color[1];
  frame.data[offset + 2] = color[2];
  frame.data[offset + 3] = 255;
}

function rgb(value) {
  const n = Number.parseInt(value, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  return [Math.round(a[0] * (1 - t) + b[0] * t), Math.round(a[1] * (1 - t) + b[1] * t), Math.round(a[2] * (1 - t) + b[2] * t)];
}

function clamp(n) {
  return Math.min(1, Math.max(0, n));
}

function lever(value, pivot, length) {
  return clamp((value - pivot) / length);
}

function fracture(value) {
  return Math.abs((value % 18) - 9) - 4;
}

function rib(draw, start, end, width, shadow, face, edge) {
  const [x1, y1] = start;
  const [x2, y2] = end;
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (y2 - y1) / length * width;
  const ny = (x1 - x2) / length * width;
  const upper = [x1 + nx, y1 + ny];
  const lower = [x1 - nx, y1 - ny];
  const ridge = [x1 + (x2 - x1) * 0.38 + nx * 0.73, y1 + (y2 - y1) * 0.38 + ny * 0.73];
  draw.poly(shadow, upper, end, lower);
  draw.poly(face, upper, ridge, end, start);
  draw.line(edge, 1, ridge, end);
}

const THORN = {
  packed: true,
  ramp: ['0b1615', '142b23', '244939', '386747', '609457', '9bc176', 'd0d397'],
  light: ['bc543d', 'ff9a5b', 'ffefb2'],
  emits: (r, g, b) => r > g * 1.1 && g > b * 1.16,
  warp: ({ ready, strike, awaken }) => (x, y) => [
    (11 * ready - 9 * strike) * lever(95 - y, 0, 72) + (x - 64) * 0.15 * awaken,
    8 * ready * lever(112 - y, 0, 100) - 7 * awaken * lever(85 - y, 0, 55)
  ],
  front(draw, { ready, strike, awaken }, pin) {
    const socket = pin(45, 69);
    const knot = [32 + 19 * ready - 10 * strike, 76 - 22 * ready - 6 * strike];
    const tip = [24 + 27 * ready - 19 * strike, 84 - 47 * ready - 28 * strike];
    draw.line('0b1615', 8, socket, knot, tip);
    draw.line('31533e', 5, socket, knot, tip);
    draw.line('86aa65', 2, socket, [knot[0] - 2, knot[1] - 2], [tip[0], tip[1] - 2]);
    rib(draw, knot, [knot[0] - 11, knot[1] - 9], 4, '201c1a', 'b77752', 'ffd98d');
    rib(draw, tip, [tip[0] - 6, tip[1] - 8], 3, '193828', 'bd955e', 'ffdc8c');
    if (strike > 0.3) {
      rib(draw, [tip[0] + 6, tip[1] + 2], [3, tip[1] - 11 * strike], 3.5, '437448', 'a5df7b', 'ffe4a0');
      draw.line('b77f50', 2, [knot[0], knot[1] + 3], [11, 82], [4, 78]);
    }
    if (awaken > 0.3) {
      for (const [x, y, tipX, tipY] of [[39, 47, 20, 13], [72, 48, 89, 8], [84, 62, 115, 29]]) {
        const root = pin(x, y);
        const out = [x + (tipX - x) * awaken, y + (tipY - y) * awaken];
        rib(draw, root, out, 5, '15251d', '527942', '9aaf64');
        draw.dot(out[0], out[1], 'ffd182', 3);
      }
    }
  }
};

const GUARDIAN = {
  ramp: ['182019', '2f382a', '4e5035', '69704a', '8d8859', 'ad9a68', 'd5c491'],
  light: ['4b9a61', '8feb9e', 'eeffc0'],
  glowThreshold: 82,
  shadeBias: 22,
  emits: (r, g, b) => g > r * 1.35 && g > b * 1.05,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const top = lever(117 - y, 0, 95);
    const shoulder = lever(73 - y, 0, 38);
    const roots = lever(y, 82, 26);
    return [
      top * (10 * ready - 17 * strike + 7 * recoil) + (x < 63 ? 7 : -7) * roots * stride + (x - 68) * awaken * shoulder * 0.18,
      top * (14 * ready + 6 * strike + 2 * recoil - breath - 6 * awaken) - 6 * roots * Math.max(0, x < 63 ? stride : -stride)
    ];
  },
  behind(draw, { awaken }) {
    if (awaken < 0.35) return;
    for (const [x, y, tipX, tipY] of [[64, 36, 22, 23], [73, 31, 54, 4], [83, 48, 114, 24], [85, 54, 119, 46]]) {
      const tip = [x + (tipX - x) * awaken, y + (tipY - y) * awaken];
      rib(draw, [x, y], tip, 8, '263729', '5d935c', 'a9d279');
    }
  },
  front(draw, { ready, strike, awaken, recoil }, pin) {
    const shoulder = pin(52, 58);
    const elbow = [shoulder[0] - 14 + 3 * ready, shoulder[1] + 13 - 14 * ready];
    const wrist = [Math.max(18 + strike * 8, elbow[0] - 13 + 7 * ready - 9 * strike), elbow[1] + 9 + 17 * ready - 17 * strike];
    draw.line('273225', 11, shoulder, elbow, wrist);
    rib(draw, [shoulder[0] + 4, shoulder[1] - 2], elbow, 9, '303827', '656849', '8d8255');
    rib(draw, [elbow[0] + 3, elbow[1] - 1], wrist, 7, '3b4430', '7d8052', 'aca16b');
    draw.line('aa9e68', 2, [shoulder[0] - 3, shoulder[1] - 3], [elbow[0] - 4, elbow[1] - 4], [wrist[0], wrist[1] - 3]);
    draw.line('3e4a32', 2, [shoulder[0] + 2, shoulder[1]], [elbow[0], elbow[1] + 2], [wrist[0] + 2, wrist[1] + 3]);
    draw.line('556542', 3, [elbow[0] + 3, elbow[1] + 3], [elbow[0] - 1, elbow[1] + 9]);
    const trunk = pin(73, 80);
    const foot = pin(83, 106);
    rib(draw, [trunk[0] - 4, trunk[1] - 6], [foot[0] + 3, foot[1] + 2], 9, '313a2a', '555a3d', '8f8857');
    draw.line('727b4b', 2, trunk, [foot[0] - 7, foot[1] - 2], [foot[0] - 14, foot[1] + 5]);
    const reach = 10 + 13 * strike;
    rib(draw, wrist, [wrist[0] - reach, wrist[1] - 6 - 6 * ready], 5 + 4 * ready, '254632', strike > 0.3 ? '6bb779' : '4d8251', 'aed38a');
    rib(draw, wrist, [wrist[0] - 8 - 10 * strike, wrist[1] + 8], 3, '394833', '819354', 'd2d18a');
    draw.line('3b4934', 1.5, [wrist[0] + 3, wrist[1] - 4], [wrist[0] - 1, wrist[1] - 1], [wrist[0] - 1, wrist[1] + 3]);
    draw.line('b2a76c', 1, [elbow[0] - 4, elbow[1] - 1], [elbow[0] - 6, elbow[1] + 2]);
    draw.line('718951', 2, [elbow[0] + 2, elbow[1] - 1], [elbow[0] - 1, elbow[1] - 4]);
    if (ready || awaken) {
      const [x, y] = pin(52, 56);
      draw.poly('336048', [x - 6, y], [x, y - 9], [x + 7, y - 2], [x + 3, y + 9]);
      draw.line('b2f6a4', 2 + ready, [x - 3, y + 5], [x + 1, y - 3], [x + 3, y - 3]);
    }
    if (recoil > 0.5) draw.line('e8cc95', 2, shoulder, [shoulder[0] + 3, shoulder[1] - 10]);
  },
  segment: (x, y) => y < 40 + fracture(x) ? 0 : y > 91 + fracture(x + 4) ? 2 : 1,
  pieces: [[62, 39, -34, 63, -1.2, 0], [64, 70, -3, 38, -0.7, 1], [61, 103, 4, 7, 0.12, 3]],
  remnant(draw, index) {
    if (index < 3) return;
    draw.poly('3d4f32', [44, 112], [56, 108], [70, 109], [81, 115], [55, 116]);
    draw.line('8e8451', 2, [43, 113], [56, 110], [67, 113], [79, 114]);
    if (index < 7) rib(draw, [61, 111], [59, 103], 3, '233e2a', '488852', '80bd77');
  }
};

const SOLAR = {
  ramp: ['211611', '3d2a1d', '694929', '946229', 'c08b3b', 'e6bd6b', 'fff1b7'],
  light: ['d59146', 'ffd57d', 'fff8db'],
  emits: (r, g, b) => r > 240 && g > 182 && b < 167,
  cut: (x, y) => x < 59 && y > 55 && y < 79,
  warp: ({ breath, stride, ready, strike, awaken, recoil }) => (x, y) => {
    const vane = lever(x, 76, 36);
    return [stride * 3 + strike * 7 + recoil * 7 - ready * 5 + vane * awaken * 7,
      -breath * 2 + stride * 1.4 - (y - 67) * vane * (0.36 * ready - 0.24 * awaken) + (y - 67) * awaken * (x - 84) / 190];
  },
  front(draw, { ready, strike, awaken, index }, pin) {
    const [cx, cy] = pin(82, 68);
    const mount = cx - 19;
    const muzzle = Math.max(9, mount - 47 + 17 * ready - 14 * strike);
    const spread = 2 + 5 * strike + 1.5 * awaken;
    draw.poly('38251b', [muzzle - 3, cy - 5], [mount - 14, cy - 9], [mount + 11, cy - 17], [mount + 18, cy + 5], [mount, cy + 13], [muzzle - 3, cy + 5]);
    draw.poly('aa7432', [muzzle, cy - 5], [mount + 10, cy - 12], [mount + 5, cy], [muzzle, cy + 3]);
    draw.poly('704a22', [muzzle + 5, cy + 3], [mount + 2, cy], [mount + 9, cy + 5], [mount - 7, cy + 8]);
    draw.line('f4ce7d', 2, [muzzle, cy - 5], [mount - 6, cy - 8], [mount + 10, cy - 12]);
    draw.line('d3a254', 2, [mount - 3, cy - 2], [mount + 4, cy - 7], [mount + 8, cy - 7]);
    for (const side of [-1, 1]) {
      const y = cy + side * spread;
      draw.line('583b22', 4, [mount + 1, cy + side * 6], [muzzle, y + side]);
      draw.line(ready > 0.6 || strike ? 'ffeaa5' : 'bd8d46', 2, [mount - 3, cy + side * 6], [muzzle, y]);
    }
    draw.line('150f0f', 3, [mount - 4, cy], [muzzle, cy]);
    for (const x of [muzzle + 8, mount - 11, mount + 5]) draw.line('b8823a', 2, [x, cy + 3], [x + 4, cy + 5]);
    draw.dot(muzzle - (strike ? 2 : 0), cy, strike > 0.5 || ready > 0.7 ? 'fff9de' : 'ffcb65', 3 + ready * 3 + strike * 4);
    if (strike > 0.3) {
      for (const side of [-1, 0, 1]) {
        const y = cy + spread * side;
        draw.poly('ffcb5d', [2, y + side * 2], [muzzle - 1, y - 2], [muzzle + 5, y], [muzzle - 1, y + 2]);
        draw.line('fff7cb', 1, [Math.max(2, muzzle - 9), y + side], [muzzle + 3, y]);
      }
    }
    if (awaken > 0.5) {
      for (const sign of [-1, 1]) {
        rib(draw, [cx + 4, cy + sign * 13], [cx + 10 + index, cy + sign * (29 + 20 * awaken)], 7, '7c501f', 'd5a64d', 'f4d688');
      }
    }
  },
  segment: (x, y) => x < 60 + fracture(y) ? 0 : y < 45 + fracture(x) ? 1 : y > 84 + fracture(x + 6) ? 2 : 3,
  pieces: [[51, 67, -28, 24, -0.9, 1], [82, 45, 24, -24, 0.65, 0], [86, 83, 29, 24, -0.7, 0], [85, 66, 3, 12, 0.25, 2]],
  remnant(draw, index) {
    if (index < 3) return;
    const y = 70 + index * 3;
    draw.poly('483524', [83, y], [89, y - 5], [97, y - 1], [99, y + 4], [92, y + 8], [85, y + 6]);
    draw.line(index < 6 ? 'ffbf65' : '6e5438', 2, [87, y + 3], [90, y - 2], [95, y]);
  }
};

const HELION = {
  ramp: ['24171a', '4e2c28', '743d2d', '9f5332', 'c98345', 'e6b76d', 'fbe7b4'],
  light: ['d45d37', 'ff9b45', 'fff1bb'],
  glowThreshold: 103,
  emits: (r, g, b) => r > 215 && g > b * 1.6,
  cut: (x, y) => x < 42 && y > 45 && y < 70,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const cloak = lever(y, 51, 60) * lever(x, 59, 45);
    const chest = lever(103 - y, 0, 70);
    return [chest * (4 * ready - 7 * strike + 6 * recoil) + cloak * (stride * 9 + 16 * awaken),
      -2 * breath - Math.abs(stride) * 3 + chest * (7 * ready - 5 * strike - 12 * awaken) - cloak * 9 * awaken];
  },
  behind(draw, { awaken, strike }) {
    const bloom = Math.max(awaken, strike * 0.76);
    if (bloom < 0.3) return;
    for (const [x, y, dx, dy] of [[59, 44, -13, -34], [74, 38, 5, -30], [79, 50, 30, -29], [79, 72, 40, -14]]) {
      draw.poly('783327', [x - 4, y + 5], [x - 4 + dx * bloom, y + dy * bloom], [x + 2, y - 11], [x + 9, y + 5]);
      draw.line('ed8d46', 2, [x - 4 + dx * bloom, y + dy * bloom], [x + 2, y - 7], [x + 6, y + 2]);
    }
  },
  front(draw, { ready, strike, awaken }, pin) {
    const mount = pin(53, 53);
    const hand = [31 + ready * 14 - 10 * strike, 57 - ready * 19 - 6 * strike - 5 * awaken];
    draw.line('422e28', 12, mount, [mount[0] - 7, mount[1] + 10], hand);
    const elbow = [mount[0] - 8, mount[1] + 8];
    rib(draw, [mount[0] + 1, mount[1] - 2], elbow, 7, '582f28', 'a66b42', 'e3ab65');
    rib(draw, elbow, hand, 6, '704330', 'b0774d', 'ddaf6d');
    draw.line('d99e58', 2, [elbow[0] - 3, elbow[1] + 2], [hand[0] + 2, hand[1] - 1]);
    draw.dot(elbow[0], elbow[1] + 1, '5b3529', 3);
    const [x, y] = hand;
    const gape = 7 + strike * 10 - ready * 4;
    const center = [x - 6, y - 4];
    draw.poly('5f3028', [x - 11, y + 1], [x - 8, y - 9], [x + 3, y - 10], [x + 7, y + 2], [x + 3, y + 7], [x - 8, y + 6]);
    draw.poly('9f603c', [x - 10, y], [x + 4, y - 4], [x + 5, y], [x + 1, y + 5], [x - 6, y + 5]);
    draw.poly(ready > 0.55 || strike > 0.25 ? 'ffd879' : 'a8633c', [x - 10, y - 3], [x - 5, y - 9], [x, y - 4], [x - 4, y + 2]);
    for (const side of [-1, 1]) {
      const point = [Math.max(2, x - 12 - strike * 10), y + side * gape - 3];
      rib(draw, [x + 2, y + side * 4], point, 4, '713c2d', 'cb874b', 'f5d985');
      draw.line('875039', 1.7, [x - 4, y + side * 5], [x - 8, (y + point[1]) / 2 + side * 3]);
    }
    draw.dot(x + 1, y + 2, 'd79850', 2);
    if (strike > 0.2) {
      draw.poly('bb442e', [2, y - 10 * strike], [x - 10, y - 5 - 4 * strike], [x + 1, y], [x - 10, y + 7], [4, y + 13 * strike], [8, y + 1]);
      draw.line('ffb65f', 2.5, [2, y - 6 * strike], center, [x - 14, y + 8 * strike]);
      draw.dot(center[0], center[1], 'fff1bb', 4);
    }
  },
  segment: (x, y) => y < 32 + fracture(x) ? 0 : x < 46 + fracture(y) ? 1 : x > 71 + fracture(y + 1) && y > 50 ? 2 : 3,
  pieces: [[64, 35, 24, 63, 1.05, 0], [45, 53, -20, 52, -0.8, 0], [75, 67, 22, 40, 0.7, 1], [63, 78, -3, 34, 0.5, 2]],
  remnant(draw, index) {
    if (index < 3) return;
    draw.poly('593b2b', [55, 112], [64, 104 + index], [72, 109], [83, 115], [64, 118]);
    draw.line(index < 7 ? 'ec7742' : '93492e', 2, [61, 114], [67, 111], [71, 114], [77, 113]);
    if (index < 6) draw.line('f6be72', 2, [70, 101], [68, 97], [70, 93]);
  }
};

const ANCHOR = {
  ramp: ['131d22', '20323a', '34515a', '497a80', '66a6a5', '8bc8be', 'c9e4d3'],
  light: ['218cad', '64d6e4', 'e4ffff'],
  emits: (r, g, b) => g > r * 1.28 && b > r * 1.32,
  cut: (x, y) => x < 62,
  warp: ({ breath, stride, recoil, ready, strike, awaken }) => (x, y) => {
    const fluke = lever(Math.abs(y - 62), 15, 38);
    return [7 * strike + 5 * recoil - 3 * ready + fluke * (12 * awaken - 4 * stride),
      -breath * 2 + stride * 3 + Math.sign(y - 62) * fluke * (8 * awaken - 6 * ready)];
  },
  front(draw, { ready, strike, awaken, index }, pin) {
    for (const branch of [-1, 1, 0]) {
      const mount = pin(69 + Math.abs(branch) * 2, 59 + branch * 14);
      const [x, y] = mount;
      const recoilDelay = branch === 0 ? strike : (index === 1 && strike ? 1 : strike * 0.72);
      const muzzle = Math.max(9, x - 52 + 20 * ready - 17 * recoilDelay + Math.abs(branch) * 5);
      const fin = y + branch * (1 + 9 * awaken + 4 * strike);
      draw.poly('15252d', [muzzle - 7, fin], [muzzle + 5, fin - 6], [x - 14, y - 5], [x + 5, y - 8], [x + 6, y + 6], [muzzle + 5, fin + 6]);
      draw.poly('438a94', [muzzle - 6, fin], [muzzle + 5, fin - 4], [x - 12, y - 3], [x, y], [muzzle + 7, fin + 2]);
      draw.poly('275569', [muzzle + 8, fin + 2], [x - 12, y + 1], [x + 2, y + 4], [muzzle + 5, fin + 4]);
      draw.line(ready > 0.65 ? 'eaffef' : 'b9ede2', 2, [muzzle, fin - 1], [x - 15, y - 1], [x, y - 3]);
      draw.line('bab579', branch === 0 ? 3 : 2, [x - 20, y - 4], [x - 18, y + 4]);
      draw.line('325261', 2, [x - 15, y - 4], [x - 13, y + 3]);
      draw.dot(muzzle + 9, fin + 2, '6ab1b6', 2);
      if (recoilDelay > 0.36) {
        const outlet = Math.max(2, muzzle - 15 - recoilDelay * 9);
        draw.poly(branch === 0 ? '3f9db7' : 'a98551', [outlet, fin], [muzzle - 6, fin - 3], [muzzle, fin], [muzzle - 6, fin + 3]);
        draw.line(branch === 0 ? 'c4ffff' : 'f6df9a', 1, [outlet, fin], [muzzle - 5, fin]);
      }
    }
    if (awaken > 0.35) {
      for (const side of [-1, 1]) {
        const root = pin(75, 62 + side * 26);
        const end = [root[0] - 7 - awaken * 12, root[1] + side * (8 + awaken * 5)];
        draw.line('244649', 6, root, end, [end[0] - 7, end[1] - side * 8]);
        draw.line('a6d7cc', 2, [root[0] - 1, root[1]], end, [end[0] - 7, end[1] - side * 8]);
      }
    }
  },
  segment: (x, y) => x < 59 + fracture(y) ? y < 59 ? 0 : 1 : y < 44 + fracture(x) ? 2 : y > 75 + fracture(x) ? 3 : 4,
  pieces: [[52, 47, -30, 37, -0.65, 0], [50, 67, -20, 46, -0.85, 0], [77, 39, 18, 62, 0.7, 1], [76, 80, 24, 31, -1, 1], [76, 59, 5, 40, 0.18, 2]],
  remnant(draw, index) {
    if (index < 3) return;
    const y = 89 + index * 3;
    draw.line('2a4651', 7, [70, y - 1], [78, y + 6], [90, y + 6], [94, y]);
    draw.line(index < 6 ? '64c5ca' : '5a8b87', 2, [69, y - 1], [76, y + 4], [90, y + 5]);
  }
};

const WHALE = {
  ramp: ['12192f', '222b49', '30385d', '45517b', '586ba7', '7290c1', 'a8b8d8'],
  light: ['418dbd', '74d8ee', 'e3f8f7'],
  emits: (r, g, b) => b > 140 && g > r * 1.28 && b > g * 1.05,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const mouth = lever(73 - x, 0, 61);
    const lower = lever(y, 72, 15);
    const tail = lever(x, 88, 36);
    const dorsal = lever(55 - y, 0, 33) * lever(x, 46, 29);
    return [7 * recoil - 8 * strike * mouth + 5 * ready * mouth - 9 * awaken * dorsal,
      -breath * 2 + stride * (3 - 15 * tail) + mouth * (lower * (18 * strike - 21 * ready) - 5 * strike) - 13 * awaken * dorsal];
  },
  behind(draw, { awaken }) {
    if (awaken < 0.3) return;
    for (const [x, y, destX, destY] of [[55, 53, 43, 25], [68, 48, 72, 13], [80, 53, 105, 26]]) {
      const tip = [x + (destX - x) * awaken, y + (destY - y) * awaken];
      rib(draw, [x, y], tip, 8, '222649', '45477f', '9ba3eb');
    }
  },
  front(draw, { ready, strike, awaken }, pin) {
    const throat = pin(47, 79);
    const lipTop = pin(13, 65);
    const lipBottom = pin(13, 90);
    const cusp = [throat[0] + 8, throat[1] - 4];
    draw.poly('141a30', lipTop, [throat[0] - 8, lipTop[1] + 6], cusp, [throat[0] - 7, throat[1] + 7], lipBottom, [lipBottom[0] + 5, lipBottom[1] - 7]);
    draw.line('5875ac', 2, lipTop, [throat[0] - 7, lipTop[1] + 7], cusp);
    draw.line('6f8dbe', 2, lipBottom, [throat[0] - 7, throat[1] + 6], cusp);
    for (let i = 0; i < 4; i += 1) {
      const x = lipTop[0] + 5 + i * 6;
      const top = lipTop[1] + i * 1.6;
      const bottom = lipBottom[1] + (throat[1] + 4 - lipBottom[1]) * i / 4;
      draw.poly('c2e6e9', [x, top], [x + 4, top + 2], [x + 2, top + 6]);
      draw.poly('85b5cd', [x, bottom], [x + 4, bottom - 1], [x + 2, bottom - 5]);
    }
    const [x, y] = pin(39, 55);
    draw.line('283658', 5, [x - 3, y + 1], [x + 4, y - 1]);
    draw.line(ready > 0.6 || awaken > 0.6 ? 'ecffff' : '90c4e0', 2, [x - 4, y], [x + 2, y - 1]);
    if (strike > 0.25) {
      const end = Math.max(2, lipTop[0] - 7);
      const center = (lipTop[1] + lipBottom[1]) / 2;
      draw.poly('3d5489', [end + 2, center + 3], [end + 11, center - 5], [throat[0] - 3, throat[1] - 7], [throat[0] + 3, throat[1]], [throat[0] - 10, throat[1] + 4]);
      draw.line('6eadd2', 2, [end + 4, center + 3], [end + 12, center - 3], [throat[0] - 2, throat[1] - 2]);
      draw.line('c0eefa', 2, [end + 2, center], [end + 9, center], [throat[0] - 2, throat[1] - 1]);
      draw.line('7ea4d2', 1, [end + 4, center - 7], [end + 10, center - 6]);
      draw.dot(throat[0] - 6, throat[1] - 1, 'ede8ff', 4);
    }
  },
  segment: (x, y) => x > 87 + fracture(y) ? 0 : y > 88 + fracture(x) ? 1 : y < 55 + fracture(x + 5) ? 2 : 3,
  pieces: [[101, 81, 17, 27, -0.7, 0], [60, 85, 8, 25, 0.6, 1], [60, 51, 9, 43, 0.24, 2], [56, 72, -6, 34, -0.28, 2]],
  remnant(draw, index) {
    if (index < 3) return;
    const y = 95 + 2 * index;
    draw.poly('303d68', [49, y], [64, y - 7], [78, y - 4], [87, y + 2], [67, y + 4]);
    draw.line(index < 6 ? '92cfeb' : '576892', 2, [53, y], [64, y - 4], [71, y - 4], [77, y - 2]);
  }
};

const TWINS = {
  ramp: ['171a2b', '272b41', '404466', '62658a', '8988b4', 'acaad9', 'd8d9f3'],
  lowerRamp: ['18262e', '273e4a', '3b5366', '587b8d', '77a0ae', '9fc7ca', 'd3edec'],
  light: ['8089bc', 'acdaea', 'f2ffff'],
  emits: (r, g, b) => r > 145 && b > r * 1.07 && g > r * 1.02,
  cut: (x, y) => y > 45 && y < 78 && x < 86,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const side = Math.sign(y - 61);
    const body = lever(Math.abs(y - 61), 9, 21);
    const beak = lever(92 - x, 0, 74);
    const clearance = lever(side < 0 ? y : BOARD - y, 2, 22);
    return [body * (side * stride * 5 + 7 * ready - (10 + side * 3) * strike + 6 * recoil),
      side * body * ((breath - 13 * ready + 16 * strike + 12 * awaken) + beak * (5 * strike - awaken * 9)) * clearance];
  },
  front(draw, { ready, strike, awaken }, pin) {
    const upper = pin(66, 31);
    const lower = pin(66, 90);
    const cores = [[upper, '3b395f', 'aaa0e7'], [lower, '264b61', 'a9e8eb']];
    for (const [[x, y], shadow, light] of cores) {
      const head = [x - 15, y + 4];
      const spur = [x - 36 - strike * 8, y + 2];
      rib(draw, [x + 4, y + 3], head, 7, shadow, light, 'e5effc');
      rib(draw, head, spur, 3 + strike * 1.4, shadow, light, ready > 0.6 || strike ? 'fffaff' : 'cbd7ec');
    }
    const cx = 77 + 2 * ready;
    const span = 12 - ready * 5 + strike * 10 + awaken * 5;
    draw.line('7d76b1', 2, [upper[0] + 7, upper[1] + 11], [cx + 7, 63 - span / 2], [cx + 7, 64 + span / 2], [lower[0] + 9, lower[1] - 10]);
    for (const side of [-1, 1]) {
      const y = 63 + side * (ready * 2 + strike * 8 + awaken * 5);
      draw.poly(side < 0 ? '635c99' : '436d88', [cx - span, y], [cx + 3, y + side * span], [cx + span, y], [cx, y - side * 2]);
      draw.poly(side < 0 ? '8579bc' : '6999ab', [cx - span, y], [cx + 3, y + side * span], [cx + 1, y + side * 3], [cx - 4, y - side]);
      draw.poly(side < 0 ? '433e72' : '2b4b67', [cx + 3, y + side * span], [cx + span, y], [cx + 3, y + side * 3]);
      draw.line(side < 0 ? 'a69cee' : '83bed1', 1, [cx + 2, y + side * 3], [cx + 3, y + side * (span - 2)]);
      draw.line(side < 0 ? 'c0b5f2' : 'a9e4e9', 1, [cx - span / 2, y], [cx - 1, y + side], [cx + 3, y]);
      draw.line(side < 0 ? 'dad0ff' : 'c6ffff', 2, [cx - span, y], [cx, y + side * (span - 2)], [cx + 4, y + side * (span - 3)]);
      if (strike > 0.4) draw.line(side < 0 ? 'b9aef8' : '9ceef9', 2, [cx - span - 8 * strike, y + side * 5], [cx - span, y]);
    }
  },
  segment: (x, y) => y < 48 + fracture(x) ? 0 : y > 78 + fracture(x + 4) ? 1 : 2,
  pieces: [[84, 39, 29, -20, 0.73, 0], [81, 88, -26, 16, -0.73, 0], [76, 62, 1, 37, 1.2, 2]],
  remnant(draw, index) {
    if (index < 2) return;
    const drift = index * 2;
    rib(draw, [68 - drift, 61 - drift], [60 - drift, 54 - drift], 4, '524874', index < 6 ? 'baaaed' : '716e9a', 'bbb7dc');
    rib(draw, [76 + drift, 64 + drift], [81 + drift, 70 + drift], 4, '3e5c76', index < 6 ? '90dce9' : '5b8b9f', 'b5d9e0');
  }
};

const ATLAS = {
  ramp: ['1a1c27', '2a2d3b', '414655', '5d6174', '7d829a', 'a2a6bd', 'c8cae0'],
  light: ['7374b2', 'b8b9ed', 'f0e9ff'],
  emits: (r, g, b) => r > 140 && b > r * 1.1 && b > g * 1.1,
  cut: (x, y) => x < 42 && y > 20,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const plates = lever(95 - y, 0, 70);
    const ground = lever(y, 87, 26);
    return [plates * (8 * ready - 9 * strike + 7 * recoil) + (x < 72 ? 6 : -6) * ground * stride,
      plates * (9 * ready + 4 * strike - breath - 14 * awaken * lever(y, 2, 26)) - ground * Math.max(0, (x < 72 ? stride : -stride) * 5)];
  },
  behind(draw, { awaken }) {
    if (awaken < 0.4) return;
    for (const [x, y, endX, endY] of [[70, 45, 59, 5], [86, 39, 96, 4], [99, 57, 115, 19]]) {
      const tip = [x + (endX - x) * awaken, y + (endY - y) * awaken];
      draw.poly('424659', [x - 5, y], [tip[0] - 4, tip[1]], [tip[0] + 6, tip[1] - 2], [x + 8, y + 6]);
      draw.line('a0a6c0', 2, [tip[0] - 4, tip[1]], [tip[0] + 6, tip[1] - 2], [x + 4, y]);
    }
  },
  front(draw, { ready, strike, awaken }, pin) {
    const mount = pin(55, 65);
    const pivot = [mount[0] - 25 + 7 * ready - 4 * strike, mount[1] - 1];
    draw.line('222735', 15, mount, pivot);
    draw.line('858ca1', 5, [mount[0], mount[1] - 4], [pivot[0], pivot[1] - 4]);
    const gap = 4 - 3 * ready + strike * 9 + awaken * 3;
    for (const side of [-1, 1]) {
      const x = pivot[0] + side * (gap / 2 + 7);
      const y = pivot[1] + side * strike * 6;
      const upper = y - 32 - (side > 0 ? 3 : 0) - 3 * awaken;
      const lower = y + 30 + (side < 0 ? 3 : 0);
      const width = side < 0 ? 5 : 7;
      draw.poly('242836', [x - width - 2, upper + 7], [x - 2, upper], [x + width + 2, upper + 2], [x + width + 2, lower - 7], [x, lower + 3], [x - width - 2, lower - 4]);
      draw.poly(side < 0 ? '606981' : '555971', [x - width, upper + 8], [x - 2, upper + 3], [x + width, upper + 4], [x + width, lower - 8], [x, lower], [x - width, lower - 5]);
      draw.poly('333b50', [x - width, y + 14], [x - 1, y + 18], [x + width, y + 11], [x + width, lower - 8], [x, lower], [x - width, lower - 5]);
      draw.line('a9b2c9', 2, [x - width + 1, upper + 21], [x - width + 1, upper + 11], [x - 2, upper + 4], [x + width - 1, upper + 5]);
      draw.line('9ca3bd', 2, [x - width + 1, lower - 7], [x - width + 1, y + 11]);
      draw.line('3c465b', 1, [x + width, y - 14], [x + 2, y - 17], [x + 4, y - 20], [x, y - 23]);
      draw.line('808aa2', 2, [x + width - 2, y + 13], [x + 2, y + 18], [x + 3, y + 23]);
      draw.dot(x + side * 2, lower - 6, '626e89', 2);
      draw.line(ready > 0.55 || strike > 0.4 ? 'e4d1ff' : '8689ad', 2, [x + side * 2, upper + 13], [x + side * 2, y - 9], [x + side * 2 - 1, y - 6]);
      draw.line('2e3544', 3, [x - width + 3, y + 11], [x + width - 3, y + 11], [x + width - 1, y + 8]);
    }
    if (strike > 0.35) {
      const [x, y] = pivot;
      draw.line('8b7aad', 3, [Math.max(2, x - 17), y - 19], [Math.max(2, x - 19), y - 9]);
      draw.line('c7b6ef', 2, [Math.max(2, x - 17), y + 18], [Math.max(2, x - 16), y + 26]);
    }
  },
  segment: (x, y) => x < 42 + fracture(y) ? 0 : y < 63 + fracture(x) ? x < 72 + fracture(y) ? 1 : 2 : 3,
  pieces: [[28, 70, -13, 34, -1.3, 0], [61, 49, -19, 54, -0.45, 1], [83, 48, 21, 51, 0.65, 1], [77, 84, 6, 27, 0.17, 3]],
  remnant(draw, index) {
    if (index < 3) return;
    draw.poly('424652', [49, 115], [59, 106], [77, 108], [84, 104], [101, 112], [93, 118], [51, 118]);
    draw.line('818ba1', 2, [51, 114], [60, 108], [69, 109]);
    draw.line(index < 7 ? 'a99bcb' : '656b83', 2, [76, 112], [84, 106], [91, 109]);
  }
};

const VULCAN = {
  ramp: ['221619', '3d2528', '5b3432', '81443b', 'ad5c43', 'd4844c', 'e9b36d'],
  light: ['b9442a', 'fc783b', 'ffdc8f'],
  glowThreshold: 79,
  shadeBias: 19,
  emits: (r, g, b) => r > 119 && r > g * 1.3 && r > b * 1.6,
  cut: (x, y) => x < 37 && y > 47 && y < 96,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const hips = lever(y, 80, 31);
    const lean = lever(115 - y, 0, 75);
    const vents = lever(x, 71, 42);
    return [lean * (13 * ready - 16 * strike + 5 * recoil) + (x < 76 ? 7 : -7) * hips * stride + vents * awaken * 7,
      lean * (8 * ready + 12 * strike - breath - 5 * awaken) - hips * Math.max(0, (x < 76 ? stride : -stride) * 8)];
  },
  behind(draw, { awaken }) {
    if (awaken < 0.4) return;
    for (const [x, y, tipX, tipY] of [[60, 39, 62, 8], [80, 50, 91, 13], [96, 59, 116, 27], [100, 82, 123, 62]]) {
      const tip = [x + (tipX - x) * awaken, y + (tipY - y) * awaken];
      draw.poly('532923', [x - 5, y + 5], tip, [x + 5, y - 12], [x + 11, y]);
      draw.line('ff7c3d', 2, tip, [x + 4, y - 3], [x + 7, y]);
    }
  },
  front(draw, { ready, strike, awaken, recoil }, pin) {
    const shoulder = pin(62, 70);
    const hand = [Math.max(38, shoulder[0] - 23 + 9 * ready - 6 * strike), shoulder[1] + 3 - 28 * ready + 12 * strike];
    const elbow = [shoulder[0] - 8 + 5 * ready, shoulder[1] + 5 - 10 * ready];
    draw.line('2e2025', 13, shoulder, elbow, hand);
    rib(draw, [shoulder[0] + 2, shoulder[1] - 6], elbow, 9, '35232b', '764239', 'a75e44');
    rib(draw, [elbow[0] + 3, elbow[1] - 3], hand, 7, '492c2b', '995742', 'c0734d');
    draw.line('805344', 2, [shoulder[0] + 1, shoulder[1] + 2], [elbow[0] + 1, elbow[1] - 2]);
    draw.line('2e2025', 3, [elbow[0] + 6, elbow[1]], [elbow[0] + 3, elbow[1] + 3], [elbow[0] + 4, elbow[1] + 7]);
    draw.dot(hand[0] + 2, hand[1] + 1, 'd38152', 3);
    const tilt = -0.16 - 1.12 * ready + 0.72 * strike + 0.4 * recoil;
    const plate = (x, y) => [hand[0] + x * Math.cos(tilt) - y * Math.sin(tilt), hand[1] + x * Math.sin(tilt) + y * Math.cos(tilt)];
    draw.poly('301c20', plate(-3, -6), plate(-20, -3), plate(-34, -16), plate(-34, 7), plate(-25, 18), plate(-9, 14), plate(2, 4));
    draw.poly('813e33', plate(-6, -2), plate(-20, 1), plate(-32, -11), plate(-31, 7), plate(-24, 15), plate(-11, 12));
    draw.poly('a9543b', plate(-30, -8), plate(-23, 2), plate(-25, 6), plate(-30, 5));
    draw.poly('a45b42', plate(-7, 1), plate(-14, 4), plate(-17, 8), plate(-12, 10));
    draw.line('5a2d2a', 2, plate(-20, 2), plate(-24, 5), plate(-21, 8), plate(-23, 12));
    draw.line('bc6b44', 1, plate(-28, -2), plate(-27, 3), plate(-29, 5));
    const hot = ready > 0.55 || strike > 0.3;
    draw.line(hot ? 'ffd47d' : 'c8774a', 2.5, plate(-33, -13), plate(-32, 6), plate(-24, 16), plate(-10, 12));
    draw.line(hot ? 'ffb568' : '9f5942', 2, plate(-32, -2), plate(-31, 2));
    draw.line(hot ? 'fff0a4' : 'e19c61', 1, plate(-27, 12), plate(-24, 15), plate(-20, 14));
    draw.line('d77b48', 2, plate(-25, 0), plate(-21, 4), plate(-15, 5), plate(-10, 8));
    if (strike > 0.36) {
      draw.line('9b412f', 4, plate(-35, -6), plate(-39, 7), plate(-31, 20), plate(-19, 21));
      draw.line('f99d51', 2, plate(-37, 4), plate(-32, 18), plate(-23, 21));
    }
    if (awaken > 0.4 || ready > 0.4) {
      const core = pin(65, 52);
      draw.line('de5431', 3, [core[0] - 5, core[1] - 8], [core[0], core[1] - 2], [core[0] - 3, core[1] + 6], [core[0] + 4, core[1] + 10]);
      draw.line('ffbb68', 1, [core[0] - 4, core[1] - 6], [core[0], core[1]], [core[0] - 2, core[1] + 4]);
    }
  },
  segment: (x, y) => x < 43 + fracture(y) ? 0 : y < 44 + fracture(x) ? 1 : x > 87 + fracture(y + 5) ? 2 : 3,
  pieces: [[36, 74, -22, 38, -0.85, 0], [67, 46, -13, -17, -0.8, 1], [97, 64, 23, 48, 0.65, 0], [70, 77, 7, 32, 0.4, 2]],
  remnant(draw, index) {
    if (index < 3) return;
    draw.poly('523334', [54, 114], [66, 104], [72, 109], [84, 108], [92, 115], [78, 118], [57, 117]);
    draw.line(index < 7 ? 'ee6737' : '85402d', 2, [57, 114], [66, 108], [71, 112], [80, 112], [85, 115]);
    if (index < 6) draw.dot(73 + index, 103 - index, 'f6b354', 3);
  }
};

const VANGUARD = {
  ramp: ['20151e', '41222e', '632b3a', '893845', 'b74f50', 'd37868', 'e8b491'],
  light: ['ad3e41', 'ff795b', 'fff0cd'],
  emits: (r, g, b) => r > 212 && r > g * 1.25 && r > b * 1.3,
  cut: (x, y) => x < 95 && y < 51,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const tail = lever(x, 73, 42);
    const claws = lever(y, 85, 28);
    return [strike * 5 + ready * 3 + recoil * 8 + 7 * tail * awaken + (x < 64 ? 5 : -3) * claws * stride,
      -breath * 2 + stride * (2 + claws * 7 * (x < 64 ? 1 : -1)) + (y - 70) * tail * (0.26 * awaken - 0.25 * ready)];
  },
  behind(draw, { awaken }) {
    if (awaken < 0.32) return;
    for (const [x, y, xx, yy] of [[89, 56, 113, 31], [93, 66, 123, 55], [97, 76, 124, 84], [92, 86, 114, 112]]) {
      rib(draw, [x, y], [x + (xx - x) * awaken, y + (yy - y) * awaken], 6, '4d2633', '914754', 'e7836e');
    }
  },
  front(draw, { ready, strike, recoil, awaken, index }, pin) {
    const socket = pin(77, 59);
    const y = socket[1] - 18 - 9 * awaken - 7 * ready + 4 * recoil;
    const heel = socket[0] + 9 + 8 * strike;
    const muzzle = Math.max(9, heel - 44 - 13 * ready - 10 * awaken);
    draw.line('2e222d', 12, socket, [socket[0] + 3, y]);
    draw.line('b95d58', 4, [socket[0] + 1, socket[1]], [socket[0] + 4, y + 1]);
    draw.poly('261c27', [muzzle - 4, y - 5], [heel - 12, y - 7], [heel - 4, y - 11], [heel + 4, y - 3], [heel, y + 9], [muzzle - 3, y + 6]);
    draw.poly('8a3e49', [muzzle, y - 4], [heel - 12, y - 4], [heel - 4, y - 8], [heel + 1, y - 2], [heel - 4, y + 6], [muzzle, y + 4]);
    draw.poly('60303e', [muzzle, y + 3], [heel - 12, y + 3], [heel - 2, y - 1], [heel - 4, y + 6], [muzzle, y + 4]);
    draw.line('e88770', 2, [muzzle, y - 4], [heel - 11, y - 4], [heel - 4, y - 8]);
    draw.line('ba615e', 2, [heel - 5, y + 6], [heel - 1, y + 2], [heel, y - 3]);
    const active = strike > 0.35 || ready > 0.55;
    draw.line(active ? 'b0e7dc' : '608483', 2, [muzzle - 1, y + 1], [heel - 16, y + 1]);
    for (let port = 0; port < 3; port += 1) {
      const x = heel - 12 - port * 6;
      draw.line(awaken > 0.4 && port === index % 3 ? 'd4f7e7' : '361e2a', 2, [x, y - 4], [x - 2, y + 4]);
    }
    if (strike > 0.34) {
      draw.poly('46777c', [Math.max(3, muzzle - 26), y], [muzzle - 9, y - 5], [muzzle + 3, y], [muzzle - 9, y + 5]);
      draw.line('e0fff0', 2, [Math.max(3, muzzle - 20), y], [muzzle + 2, y]);
    }
  },
  segment: (x, y) => y < 48 + fracture(x) ? 0 : x > 80 + fracture(y) ? 1 : y > 83 + fracture(x + 7) ? 2 : 3,
  pieces: [[76, 45, -39, -25, -0.75, 0], [90, 75, 27, 21, 1.2, 0], [70, 83, -14, 31, -0.55, 2], [64, 70, 9, 24, 0.25, 2]],
  remnant(draw, index) {
    if (index < 3) return;
    const y = 89 + 3 * index;
    draw.poly('502a3a', [60, y - 2], [72, y - 9], [84, y - 6], [90, y + 1], [74, y + 5], [63, y + 3]);
    draw.line(index % 2 === 0 ? 'df6753' : '8a4552', 2, [67, y - 2], [74, y - 4], [80, y - 2]);
  }
};

const REGENT = {
  ramp: ['161e2b', '303c4f', '525e73', '737f93', '9aa6b4', 'c3ccc9', 'eef0e3'],
  light: ['8c9bb4', 'cbd9dc', 'f5ffed'],
  emits: (r, g, b) => r > 165 && g > 204 && b > 193 && Math.max(r, g, b) - Math.min(r, g, b) < 45,
  cut: (x, y) => x < 58 && y > 38 && y < 58,
  warp: ({ breath, stride, ready, strike, recoil, awaken }) => (x, y) => {
    const mantle = lever(y, 61, 48);
    const crown = lever(61 - y, 0, 47);
    return [ready * 3 + strike * 5 + recoil * 5 + (x - 78) * crown * awaken * 0.5 + mantle * (stride * 11 + 8 * awaken),
      -breath * 3 + stride * 3 - crown * (7 * ready + 5 * strike + 9 * awaken) * lever(y, 1, 20) + mantle * awaken * 5];
  },
  behind(draw, { awaken }) {
    if (awaken < 0.38) return;
    for (const [x, y, xx, yy] of [[67, 42, 45, 14], [76, 36, 71, 4], [89, 37, 103, 8], [96, 46, 125, 26], [99, 51, 126, 47]]) {
      const tip = [x + (xx - x) * awaken, y + (yy - y) * awaken];
      rib(draw, [x, y], tip, 6, '4a5269', 'b0bfd1', 'fcffe7');
    }
  },
  front(draw, { ready, strike, awaken }, pin) {
    const bough = pin(66, 52);
    const fist = [bough[0] - 16 - 13 * strike + 5 * ready, bough[1] + 1 - 7 * ready];
    draw.line('3b4658', 8, bough, fist);
    const wrist = [fist[0] + 5, fist[1] + 1];
    rib(draw, [bough[0] + 1, bough[1] - 2], wrist, 6, '50596d', 'a0b3c1', 'e1e8d7');
    draw.line('647386', 2, [bough[0] - 6, bough[1] + 3], [wrist[0], wrist[1] + 2], fist);
    const tip = [Math.max(17, fist[0] - 29 + 28 * ready - 6 * strike), fist[1] - 2 - 32 * ready];
    const end = [fist[0] + 15 - 14 * ready, fist[1] + 12 * ready];
    draw.line('323d54', 6, end, fist, tip);
    draw.line('c1cdd0', 2, end, fist, tip);
    draw.dot(fist[0], fist[1] - 1, 'dab985', 5);
    const [x, y] = tip;
    const reach = 6 + strike * 7 + awaken * 4;
    draw.poly('364c64', [x - reach - 2, y], [x, y - reach], [x + 7, y - 1], [x + 3, y + reach], [x - 5, y + 4]);
    draw.line('dde8df', 2, [x - reach - 2, y], [x - 1, y - reach + 1], [x + 6, y - 1], [x + 3, y + reach - 1], [x - reach - 2, y]);
    draw.poly(ready > 0.55 || strike > 0.3 ? 'e5ffef' : '83b6c3', [x - 4, y], [x, y - 4], [x + 4, y], [x, y + 4]);
    if (strike > 0.35) {
      draw.line('6385a9', 3, [Math.max(2, x - 12), y - reach + 1], [Math.max(2, x - 15), y + 1], [Math.max(2, x - 9), y + reach - 1]);
      draw.line('c6eded', 1, [Math.max(2, x - 12), y - reach + 3], [Math.max(2, x - 15), y]);
    }
  },
  segment: (x, y) => x < 50 + fracture(y) ? 0 : y < 46 + fracture(x) ? 1 : x > 82 + fracture(y + 5) && y > 66 ? 2 : 3,
  pieces: [[42, 53, -25, 43, -1.1, 0], [78, 38, 9, -25, 0.62, 1], [90, 75, 23, 23, 0.5, 0], [72, 77, -4, 26, -0.44, 3]],
  remnant(draw, index) {
    if (index < 3) return;
    const y = 112 + (index - 3) * 0.7;
    draw.poly('414c62', [55, y], [64, y - 6], [72, y - 5], [85, y - 9], [89, y - 1], [76, y + 4]);
    draw.line(index < 7 ? 'd4e6df' : '84969f', 2, [55, y], [65, y - 5], [73, y - 3], [84, y - 7]);
    if (index < 6) draw.dot(77 + index, 55 - index * 5, 'cef5e7', 3);
  }
};

const CAMPAIGN_BOSS_RIGS = {
  rhythm_gatekeeper: THORN,
  forest_guardian: GUARDIAN,
  solar_sniper_array: SOLAR,
  helion: HELION,
  seventh_anchor: ANCHOR,
  mnemosyne: WHALE,
  fallen_star_twins: TWINS,
  atlas_gatekeeper: ATLAS,
  vulcan_executor: VULCAN,
  null_vanguard: VANGUARD,
  null_regent: REGENT
};
