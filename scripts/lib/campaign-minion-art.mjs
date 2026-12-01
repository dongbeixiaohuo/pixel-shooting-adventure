import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { MINION_DESIGNS } from './campaign-minion-designs.mjs';

const SIZE = 32;
const FOOT = 28;
const POSE_GUTTER = 14;
const MATERIALS = {
  thorn:   ['15111b', '292331', '5f3b50', '8c5260', 'c68b72', 'f6ca92', 'b9e788', '83a05d', '416552'],
  verdant: ['101923', '23312b', '3b4b39', '647451', 'a2b080', 'e2edae', 'aefe83', '995f43', '70a773'],
  solar:   ['191524', '473137', '83513d', 'b28243', 'e9bc68', 'fff0a5', 'fffad6', '675884', 'df755d'],
  ledger:  ['1c131d', '342730', '603d44', '965d50', 'cd9b78', 'ffe7a8', 'ffad52', '78402e', 'ec5842'],
  anchor:  ['101727', '252c44', '38516b', '567e91', '9fc1bd', 'ddf6de', '86f0e5', '9d7464', 'bbab85'],
  memory:  ['171830', '2d2750', '3a4b78', '566bb1', '869de1', 'b7eaf2', '9df8ed', '8b6abb', 'e4a8d0'],
  poles:   ['1c1d39', '2e345b', '465377', '6785a0', 'a0bdce', 'f0faff', '94f5ff', '9e77bb', 'e6a9ec'],
  atlas:   ['161726', '292d42', '41475e', '667084', 'a7adba', 'e6e1cd', 'c1b8ff', '7b665f', 'a38673'],
  entropy: ['19141d', '34222d', '58323d', '84444a', 'c57761', 'ffe4a4', 'ff9a49', '9f492d', 'f25035'],
  protocol:['14151e', '24212d', '413a4c', '655965', 'b5a8a5', 'f0e6d0', 'f9675b', '366376', '75d9df'],
  null:    ['141923', '27303c', '414c58', '687483', 'a1adb5', 'edf3e6', 'acf0ee', '5d5a77', 'c5a989']
};

const PALETTES = Object.fromEntries(Object.entries(MATERIALS).map(([family, colors]) => [
  family,
  Object.fromEntries([...'ksbmhfgan'].map((key, index) => [key, rgb(colors[index])]))
]));

function rgb(hex) {
  return [0, 2, 4].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
}

const QUICK_HOUND_SOURCE = new URL('../../assets/source/characters/quick-thorn-hound-source.png', import.meta.url);
const QUICK_HOUND_COLUMNS = { windup: [0, 2], attack: [1, 3] };
let quickHound;

// The movement cycles articulate each design's individual links. Anticipation and follow-through
// also change the outline of the weapon, jaws, shell or emitter in the specific design.
const POSES = {
  idle:   [{}, { bob: -1, open: 1 }],
  move:   [{ step: -2 }, { bob: -2, step: -1, tilt: -5 }, { step: 2 }, { bob: -1, step: 1, tilt: 5 }],
  windup: [{ lean: -1, bob: 1, load: 1 }, { lean: -2, bob: 2, load: 2, open: 1 }],
  attack: [{ lean: 2, bob: -1, strike: 3, open: 3, tilt: -6 }, { lean: 1, bob: 1, strike: 1, open: 2, tilt: 4 }],
  hurt:   [{ lean: -2, bob: 1, hit: 2, tilt: 14 }, { lean: -1, bob: 2, hit: 1, tilt: -8 }],
  death:  [{ lean: -1, bob: 1, hit: 1, tilt: 15 }, { bob: 3, open: 2, tilt: 27, fall: 1 }, { fall: 2 }, { fall: 3 }]
};

const DEFAULT_POSE = { bob: 0, step: 0, lean: 0, load: 0, strike: 0, open: 0, hit: 0, tilt: 0, fall: 0 };

export function renderCampaignMinionAtlas(job) {
  const { spec } = job;
  const id = job.key.replace(/^enemy:/, '');
  const design = MINION_DESIGNS[id];
  if (!design && id !== 'thorn_hound') throw new Error(`No campaign minion art for ${job.key}`);

  const atlas = new PNG({ width: spec.columns * spec.frameWidth, height: spec.rows * spec.frameHeight });
  for (const [action, state] of Object.entries(spec.states)) {
    state.frames.forEach((column, index) => {
      const frame = new PNG({ width: spec.frameWidth, height: spec.frameHeight });
      if (design) {
        const pose = { ...DEFAULT_POSE, ...POSES[action][index] };
        drawMinion(frame, spec, design, pose, index);
      } else {
        drawHound(frame, spec, state.row, QUICK_HOUND_COLUMNS[action]?.[index] ?? index);
      }
      PNG.bitblt(frame, atlas, 0, 0, frame.width, frame.height, column * frame.width, state.row * frame.height);
    });
  }
  return atlas;
}

function drawMinion(frame, spec, design, pose, index) {
  const palette = PALETTES[design.family];
  const scale = Math.min(frame.width, frame.height) / SIZE;
  const facing = spec.nativeFacingX === -1 ? -1 : 1;
  const project = ([x, y]) => [
    Math.round(spec.anchor.x + (x - 16) * facing * scale),
    Math.round(spec.anchor.y - 1 + (y - FOOT) * scale)
  ];
  const world = new PixelPainter(frame, palette, project);
  if (pose.fall === 3) {
    drawRemains(world, design, true);
    return;
  }

  const stage = new PNG({
    width: frame.width + POSE_GUTTER * 2,
    height: frame.height + POSE_GUTTER * 2
  });
  const rotate = rotation(pose.tilt, 15, 22);
  const art = new PixelPainter(stage, palette, (point) => {
    const [x, y] = rotate(point);
    const afterFall = pose.fall === 2 ? 25 + (y - 25) * 0.31 : y;
    return project([x + pose.lean, afterFall]).map((coordinate) => coordinate + POSE_GUTTER);
  });
  design.draw(art, pose);
  if (pose.hit) tintHit(stage, palette.f, index);
  if (pose.fall === 2) damageCollapse(stage);
  fitPose(stage, frame);
  if (pose.fall) drawRemains(world, design, false);
}

// Leave one transparent pixel at cell edges, nudging an extended weapon back into its cell
// before squeezing unusually wide poses. The normal pose retains its authored foot placement.
function fitPose(stage, frame) {
  let left = stage.width;
  let right = 0;
  let top = stage.height;
  let bottom = 0;
  for (let y = 0; y < stage.height; y += 1) {
    for (let x = 0; x < stage.width; x += 1) {
      if (!stage.data[(y * stage.width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const sampleWidth = right - left + 1;
  const sampleHeight = bottom - top + 1;
  const width = Math.min(sampleWidth, frame.width - 2);
  const height = Math.min(sampleHeight, frame.height - 2);
  const x = Math.max(1, Math.min(left - POSE_GUTTER, frame.width - 1 - width));
  const y = Math.max(1, Math.min(top - POSE_GUTTER, frame.height - 1 - height));
  if (width === sampleWidth && height === sampleHeight) {
    PNG.bitblt(stage, frame, left, top, width, height, x, y);
    return;
  }
  for (let dy = 0; dy < height; dy += 1) {
    const sy = top + Math.floor((dy + 0.5) * sampleHeight / height);
    for (let dx = 0; dx < width; dx += 1) {
      const sx = left + Math.floor((dx + 0.5) * sampleWidth / width);
      const sourceOffset = (sy * stage.width + sx) * 4;
      const targetOffset = ((y + dy) * frame.width + x + dx) * 4;
      frame.data.set(stage.data.subarray(sourceOffset, sourceOffset + 4), targetOffset);
    }
  }
}

function drawRemains(art, design, final) {
  const { fragments } = design;
  fragments.forEach(([x, y, color], index) => {
    const spread = final ? (index % 2 ? 1 : -1) * 2 : 0;
    const length = final ? 1 + (index % 2) : 2;
    art.line(`${x + spread} ${y} ${x + spread + length} ${y - (index % 2)}`, color);
  });
}

function tintHit(png, light, index) {
  const amount = index === 0 ? 0.34 : 0.12;
  for (let offset = 0; offset < png.data.length; offset += 4) {
    const [r, g, b, alpha] = png.data.subarray(offset, offset + 4);
    if (!alpha || r + g + b < 130) continue;
    png.data[offset] = Math.round(r + (light[0] - r) * amount);
    png.data[offset + 1] = Math.round(g + (light[1] - g) * amount);
    png.data[offset + 2] = Math.round(b + (light[2] - b) * amount);
  }
}

function damageCollapse(png) {
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if ((x * 7 + y * 11) % 17 < 3) png.data[(y * png.width + x) * 4 + 3] = 0;
    }
  }
}

function drawHound(frame, spec, row, column) {
  quickHound ??= PNG.sync.read(readFileSync(QUICK_HOUND_SOURCE));
  const scaleX = (frame.width - 2) / 86;
  const scaleY = (frame.height - 2) / 70;
  const facing = spec.nativeFacingX === -1 ? -1 : 1;
  for (let y = 0; y < frame.height; y += 1) {
    const sourceY = Math.floor((y - spec.anchor.y + 1) / scaleY + 49);
    if (sourceY < 0 || sourceY > 53) continue;
    for (let x = 0; x < frame.width; x += 1) {
      const sourceX = Math.floor((x - spec.anchor.x) * facing / scaleX + 48);
      if (sourceX < 0 || sourceX > 93) continue;
      const colors = [];
      for (let oy = 0; oy < 3; oy += 1) {
        for (let ox = 0; ox < 3; ox += 1) {
          const offset = ((row * 56 + sourceY + oy) * quickHound.width + column * 96 + sourceX + ox) * 4;
          const [r, g, b, alpha] = quickHound.data.subarray(offset, offset + 4);
          if (alpha >= 96) colors.push([r, g, b]);
        }
      }
      if (colors.length < (row === 5 && column === 3 ? 1 : 2)) continue;
      const color = [0, 1, 2].map((channel) => {
        const mean = colors.reduce((sum, sample) => sum + sample[channel], 0) / colors.length;
        return Math.round(255 * (mean / 255) ** 0.84);
      });
      put(frame, x, y, color);
    }
  }
}

// Helpers rasterize directly at the atlas cell size. Measurements in the design data share a
// 32-unit grid, so the larger characters receive extra edge detail at their native resolution.
class PixelPainter {
  constructor(png, palette, project) {
    this.png = png;
    this.palette = palette;
    this.project = project;
  }

  part(dx, dy, degrees = 0, x = 16, y = 16) {
    const rotate = rotation(degrees, x, y);
    return new PixelPainter(this.png, this.palette, (point) => {
      const [px, py] = rotate(point);
      return this.project([px + dx, py + dy]);
    });
  }

  shape(coords, color) {
    const points = this.points(coords);
    this.polygon(points, this.palette[color]);
    this.stroke([...points, points[0]], this.palette.k);
  }

  fill(coords, color) {
    this.polygon(this.points(coords), this.palette[color]);
  }

  line(coords, color) {
    this.stroke(this.points(coords), this.palette[color]);
  }

  dot(x, y, color = 'f') {
    const [px, py] = this.project([x, y]);
    put(this.png, px, py, this.palette[color]);
  }

  shine(x, y, color = 'g') {
    this.line(`${x - 1} ${y} ${x + 1} ${y}`, color);
    this.line(`${x} ${y - 1} ${x} ${y + 1}`, color);
    this.dot(x, y);
  }

  points(coords) {
    const values = coords.split(' ').map(Number);
    const points = [];
    for (let index = 0; index < values.length; index += 2) {
      points.push(this.project([values[index], values[index + 1]]));
    }
    return points;
  }

  polygon(points, color) {
    const ys = points.map(([, y]) => y);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      const scan = y + 0.5;
      const edges = [];
      for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
        const [x1, y1] = points[previous];
        const [x2, y2] = points[index];
        if ((y1 > scan) === (y2 > scan)) continue;
        edges.push(x1 + (x2 - x1) * (scan - y1) / (y2 - y1));
      }
      edges.sort((a, b) => a - b);
      for (let index = 0; index < edges.length; index += 2) {
        for (let x = Math.ceil(edges[index] - 0.5); x < edges[index + 1]; x += 1) put(this.png, x, y, color);
      }
    }
  }

  stroke(points, color) {
    for (let index = 1; index < points.length; index += 1) {
      const [x1, y1] = points[index - 1];
      const [x2, y2] = points[index];
      const length = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
      for (let step = 0; step <= length; step += 1) {
        const x = Math.round(x1 + (x2 - x1) * step / length);
        const y = Math.round(y1 + (y2 - y1) * step / length);
        put(this.png, x, y, color);
      }
    }
  }
}

function put(png, x, y, color) {
  if (x < 1 || y < 1 || x >= png.width - 1 || y >= png.height - 1) return;
  const offset = (y * png.width + x) * 4;
  png.data[offset] = color[0];
  png.data[offset + 1] = color[1];
  png.data[offset + 2] = color[2];
  png.data[offset + 3] = 255;
}

function rotation(degrees, x, y) {
  if (!degrees) return (point) => point;
  const radians = degrees * Math.PI / 180;
  const sine = Math.sin(radians);
  const cosine = Math.cos(radians);
  return ([px, py]) => [
    x + (px - x) * cosine - (py - y) * sine,
    y + (px - x) * sine + (py - y) * cosine
  ];
}
