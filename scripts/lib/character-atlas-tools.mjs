import { PNG } from 'pngjs';

export function normalizeAtlas(source, options) {
  const output = new PNG({
    width: options.columns * options.frameWidth,
    height: options.rows * options.frameHeight
  });
  const palette = options.palette.map(hexToRgb);
  const declaredColumns = options.frameColumnsByRow?.map((columns) => new Set(columns));

  for (let row = 0; row < options.rows; row += 1) {
    for (let column = 0; column < options.columns; column += 1) {
      if (declaredColumns && !declaredColumns[row]?.has(column)) continue;
      for (let y = 0; y < options.frameHeight; y += 1) {
        for (let x = 0; x < options.frameWidth; x += 1) {
          const sx = Math.min(
            source.width - 1,
            Math.floor((column + (x + 0.5) / options.frameWidth) * source.width / options.columns)
          );
          const sy = Math.min(
            source.height - 1,
            Math.floor((row + (y + 0.5) / options.frameHeight) * source.height / options.rows)
          );
          const sourceIndex = (sy * source.width + sx) * 4;
          const targetX = column * options.frameWidth + x;
          const targetY = row * options.frameHeight + y;
          const targetIndex = (targetY * output.width + targetX) * 4;
          const alpha = source.data[sourceIndex + 3];

          if (alpha < options.alphaThreshold) continue;

          const color = nearestColor([
            source.data[sourceIndex],
            source.data[sourceIndex + 1],
            source.data[sourceIndex + 2]
          ], palette);
          output.data[targetIndex] = color[0];
          output.data[targetIndex + 1] = color[1];
          output.data[targetIndex + 2] = color[2];
          output.data[targetIndex + 3] = 255;
        }
      }
    }
  }

  return output;
}

export function normalizePackedAtlas(source, options) {
  const output = new PNG({
    width: options.columns * options.frameWidth,
    height: options.rows * options.frameHeight
  });
  const palette = options.palette.map(hexToRgb);
  const frames = [];

  for (let row = 0; row < options.rows; row += 1) {
    const targetColumns = options.frameColumnsByRow[row] ?? [];
    if (targetColumns.length === 0) continue;
    const frameSource = options.rowSources?.[row] ?? source;
    const regions = options.frameRegions?.[row];
    if (!regions || regions.length !== targetColumns.length) {
      throw new Error(`packed atlas row ${row} requires ${targetColumns.length} authored regions`);
    }
    regions.forEach((region, index) => {
      validateRegion(frameSource, region, row, index);
      frames.push({
        row,
        column: targetColumns[index],
        source: frameSource,
        bounds: findOpaqueBounds(frameSource, region, options.alphaThreshold)
      });
    });
  }

  if (frames.length === 0) throw new Error('packed atlas has no authored frames');
  const padding = options.framePadding ?? 0;
  const availableWidth = options.frameWidth - padding * 2;
  const availableHeight = options.frameHeight - padding * 2;
  const heights = frames.map((frame) => frame.bounds.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)];
  const baseScale = availableHeight / medianHeight;

  for (const frame of frames) {
    const scale = Math.min(
      baseScale,
      availableWidth / frame.bounds.width,
      availableHeight / frame.bounds.height
    );
    drawPackedFrame(output, frame.source, frame, options, palette, padding, scale);
  }

  return output;
}

export function animateBossConcept(source, options) {
  const { spec } = options;
  const output = new PNG({
    width: spec.columns * spec.frameWidth,
    height: spec.rows * spec.frameHeight
  });
  const palette = options.palette.map(hexToRgb);
  const accent = nearestColor(hexToRgb(options.accent ?? options.palette.at(-2)), palette);
  const secondary = nearestColor(hexToRgb(options.secondary ?? options.palette.at(-1)), palette);
  const padding = options.framePadding ?? 4;
  const alphaThreshold = options.alphaThreshold ?? 96;
  const bounds = findOpaqueBounds(source, {
    left: 0,
    right: source.width - 1,
    top: 0,
    bottom: source.height - 1
  }, alphaThreshold);
  const baseScale = Math.min(
    (spec.frameWidth - padding * 2) / bounds.width,
    (spec.anchor.y - padding) / bounds.height
  );

  for (const [stateName, state] of Object.entries(spec.states)) {
    state.frames.forEach((column, frameIndex) => {
      const pose = resolveBossPose(
        stateName,
        frameIndex,
        state.frames.length,
        spec.nativeFacingX ?? 1
      );
      const frame = {
        left: column * spec.frameWidth,
        top: state.row * spec.frameHeight,
        width: spec.frameWidth,
        height: spec.frameHeight
      };
      drawConceptPose(output, source, bounds, frame, spec, {
        ...pose,
        alphaThreshold,
        baseScale,
        palette
      });
      drawBossStateEffects(output, frame, spec, stateName, frameIndex, pose, accent, secondary);
    });
  }

  return output;
}

export function buildEnemyBodyPlanAtlas(_source, options) {
  const { spec } = options;
  const output = new PNG({
    width: spec.columns * spec.frameWidth,
    height: spec.rows * spec.frameHeight
  });
  const palette = options.palette?.length
    ? options.palette
    : ['#061019', '#132b35', '#f1fff8', '#f0b889', '#20282e', '#38454d', options.accent, options.secondary];
  const colors = {
    dark: hexToRgb(palette[0]),
    light: hexToRgb(palette[2]),
    shadow: hexToRgb(palette[4] ?? palette[1]),
    body: hexToRgb(palette[6] ?? options.accent),
    accent: hexToRgb(palette[7] ?? options.secondary),
    secondary: hexToRgb(palette[8] ?? palette[2])
  };

  for (const [stateName, state] of Object.entries(spec.states)) {
    state.frames.forEach((column, frameIndex) => {
      const canonical = new PNG({ width: spec.frameWidth, height: spec.frameHeight });
      const frame = { left: 0, top: 0, width: spec.frameWidth, height: spec.frameHeight };
      const context = {
        png: canonical,
        frame,
        colors,
        role: options.bodyPlan,
        motif: options.motif,
        slot: options.slot ?? 0,
        stateName,
        frameIndex,
        anchor: spec.anchor
      };
      drawEnemyBodyPlan(context);
      if (options.motif) drawEnemyEcosystemContour(context);
      drawEnemyPose(output, canonical, {
        left: column * spec.frameWidth,
        top: state.row * spec.frameHeight,
        width: spec.frameWidth,
        height: spec.frameHeight
      }, spec, resolveEnemyPose(stateName, frameIndex));
    });
  }

  return output;
}

export function styleEnemyVariantAtlas(source, options) {
  const bodySource = options.bodyPlan
    ? buildEnemyBodyPlanAtlas(source, options)
    : source;
  if (!options.motif) return bodySource;

  const output = new PNG({ width: bodySource.width, height: bodySource.height });
  const accent = hexToRgb(options.accent);
  const secondary = hexToRgb(options.secondary);
  const dark = [6, 16, 25];

  for (let index = 0; index < bodySource.data.length; index += 4) {
    const alpha = bodySource.data[index + 3];
    if (alpha === 0) continue;
    const sourceColor = [
      bodySource.data[index],
      bodySource.data[index + 1],
      bodySource.data[index + 2]
    ];
    const luminance = sourceColor[0] * 0.21 + sourceColor[1] * 0.72 + sourceColor[2] * 0.07;
    const target = luminance > 155 ? secondary : luminance < 48 ? dark : accent;
    const amount = luminance > 155 ? 0.52 : luminance < 48 ? 0.2 : 0.4;
    const color = blendColor(sourceColor, target, amount);
    output.data[index] = color[0];
    output.data[index + 1] = color[1];
    output.data[index + 2] = color[2];
    output.data[index + 3] = alpha;
  }

  for (const [stateName, state] of Object.entries(options.spec.states)) {
    state.frames.forEach((column, frameIndex) => {
      const frame = {
        left: column * options.spec.frameWidth,
        top: state.row * options.spec.frameHeight,
        width: options.spec.frameWidth,
        height: options.spec.frameHeight
      };
      const bounds = findOpaqueBounds(output, {
        left: frame.left,
        right: frame.left + frame.width - 1,
        top: frame.top,
        bottom: frame.top + frame.height - 1
      }, 1);
      drawEnemyVariantStateEffects(output, frame, bounds, {
        stateName,
        frameIndex,
        accent,
        secondary,
        dark
      });
    });
  }

  return output;
}

export function buildAtlasMetadata(spec) {
  const frames = {};
  for (const [stateName, state] of Object.entries(spec.states)) {
    state.frames.forEach((column, index) => {
      frames[`${stateName}:${index}`] = {
        x: column * spec.frameWidth,
        y: state.row * spec.frameHeight,
        w: spec.frameWidth,
        h: spec.frameHeight
      };
    });
  }

  return {
    image: spec.image.split('/').at(-1),
    frameWidth: spec.frameWidth,
    frameHeight: spec.frameHeight,
    drawWidth: spec.drawWidth,
    drawHeight: spec.drawHeight,
    ...(spec.nativeFacingX !== 1 ? { nativeFacingX: spec.nativeFacingX } : {}),
    anchor: spec.anchor,
    states: spec.states,
    frames
  };
}

export function rgbaSignature(png, x, y, width, height) {
  const bytes = [];
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      const index = (py * png.width + px) * 4;
      bytes.push(
        png.data[index],
        png.data[index + 1],
        png.data[index + 2],
        png.data[index + 3]
      );
    }
  }
  return Buffer.from(bytes).toString('base64');
}

export function alphaSignature(png, x, y, width, height) {
  const bytes = [];
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      const alpha = png.data[(py * png.width + px) * 4 + 3];
      bytes.push(alpha > 0 ? 1 : 0);
    }
  }
  return Buffer.from(bytes).toString('base64');
}

export function countOpaquePixels(png, x, y, width, height) {
  let count = 0;
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      if (png.data[(py * png.width + px) * 4 + 3] > 0) count += 1;
    }
  }
  return count;
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function nearestColor(source, palette) {
  return palette.reduce((best, color) => {
    const score = (source[0] - color[0]) ** 2
      + (source[1] - color[1]) ** 2
      + (source[2] - color[2]) ** 2;
    return score < best.score ? { color, score } : best;
  }, { color: palette[0], score: Number.POSITIVE_INFINITY }).color;
}

function validateRegion(source, region, row, index) {
  const coordinates = [region.left, region.right, region.top, region.bottom];
  const valid = coordinates.every(Number.isInteger)
    && region.left >= 0
    && region.top >= 0
    && region.right >= region.left
    && region.bottom >= region.top
    && region.right < source.width
    && region.bottom < source.height;
  if (!valid) throw new Error(`packed atlas row ${row} region ${index} is out of bounds`);
}

function findOpaqueBounds(source, region, alphaThreshold) {
  let left = region.right;
  let right = region.left;
  let top = region.bottom;
  let bottom = region.top;
  for (let y = region.top; y <= region.bottom; y += 1) {
    for (let x = region.left; x <= region.right; x += 1) {
      if (source.data[(y * source.width + x) * 4 + 3] < alphaThreshold) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left || bottom < top) throw new Error('packed atlas authored region is blank');
  return {
    left,
    right,
    top,
    bottom,
    width: right - left + 1,
    height: bottom - top + 1
  };
}

function drawPackedFrame(output, source, frame, options, palette, padding, scale) {
  const targetWidth = Math.max(1, Math.floor(frame.bounds.width * scale));
  const targetHeight = Math.max(1, Math.floor(frame.bounds.height * scale));
  const targetLeft = frame.column * options.frameWidth
    + Math.floor((options.frameWidth - targetWidth) / 2);
  const targetTop = frame.row * options.frameHeight
    + options.frameHeight - padding - targetHeight;

  for (let y = 0; y < targetHeight; y += 1) {
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = frame.bounds.left
        + Math.min(frame.bounds.width - 1, Math.floor((x + 0.5) * frame.bounds.width / targetWidth));
      const sourceY = frame.bounds.top
        + Math.min(frame.bounds.height - 1, Math.floor((y + 0.5) * frame.bounds.height / targetHeight));
      const sourceIndex = (sourceY * source.width + sourceX) * 4;
      if (source.data[sourceIndex + 3] < options.alphaThreshold) continue;
      const color = nearestColor([
        source.data[sourceIndex],
        source.data[sourceIndex + 1],
        source.data[sourceIndex + 2]
      ], palette);
      const targetIndex = ((targetTop + y) * output.width + targetLeft + x) * 4;
      output.data[targetIndex] = color[0];
      output.data[targetIndex + 1] = color[1];
      output.data[targetIndex + 2] = color[2];
      output.data[targetIndex + 3] = 255;
    }
  }
}

function resolveBossPose(stateName, index, frameCount, nativeFacingX) {
  const idle = [
    { dx: 0, dy: 0, scaleX: 1, scaleY: 1 },
    { dx: 0, dy: -1, scaleX: 1.01, scaleY: 1.01 },
    { dx: 1, dy: -2, scaleX: 1.02, scaleY: 1.02 },
    { dx: -1, dy: -1, scaleX: 0.995, scaleY: 1.005 }
  ];
  const move = [
    { dx: -2, dy: 0, scaleX: 1.02, scaleY: 0.98 },
    { dx: 0, dy: -3, scaleX: 0.98, scaleY: 1.03 },
    { dx: 2, dy: 0, scaleX: 1.02, scaleY: 0.98 },
    { dx: 0, dy: 1, scaleX: 1, scaleY: 1 }
  ];
  const windup = [
    { dx: 0, dy: 0, scaleX: 1, scaleY: 1, tint: 0.08 },
    { dx: 0, dy: 2, scaleX: 0.96, scaleY: 0.96, tint: 0.2 },
    { dx: 0, dy: 4, scaleX: 0.91, scaleY: 0.92, tint: 0.34 }
  ];
  const attackOffsets = [0, 3, 7, 10, 5, 1];
  const attack = attackOffsets.map((offset, frameIndex) => ({
    dx: offset * nativeFacingX,
    dy: [2, 0, -2, -1, 0, 1][frameIndex],
    scaleX: [0.94, 1, 1.08, 1.12, 1.04, 0.98][frameIndex],
    scaleY: [1.04, 1.02, 0.98, 0.96, 1, 1.02][frameIndex],
    tint: [0.05, 0.12, 0.25, 0.34, 0.18, 0.06][frameIndex]
  }));
  const hurt = [
    { dx: -5 * nativeFacingX, dy: 1, scaleX: 0.95, scaleY: 1.03, tint: 0.72, hurt: true },
    { dx: -2 * nativeFacingX, dy: 0, scaleX: 1.03, scaleY: 0.98, tint: 0.38, hurt: true }
  ];
  const phase = [0.95, 0.99, 1.04, 1.1, 1.06, 1].map((scale, frameIndex) => ({
    dx: 0,
    dy: [3, 1, -1, -3, -1, 0][frameIndex],
    scaleX: scale,
    scaleY: scale,
    tint: [0.12, 0.2, 0.3, 0.42, 0.28, 0.16][frameIndex]
  }));
  const deathScale = [1, 0.95, 0.87, 0.76, 0.63, 0.48, 0.3, 0.15];
  const deathDissolve = [0, 0.04, 0.12, 0.24, 0.4, 0.58, 0.76, 0.9];
  const death = deathScale.map((scaleY, frameIndex) => ({
    dx: 0,
    dy: Math.min(8, frameIndex),
    scaleX: 1 + frameIndex * 0.025,
    scaleY,
    dissolve: deathDissolve[frameIndex],
    tint: Math.min(0.5, frameIndex * 0.07)
  }));
  const poses = { idle, move, windup, attack, hurt, phase, death }[stateName] ?? idle;
  return poses[Math.min(index, poses.length - 1)] ?? poses[index % frameCount];
}

function drawConceptPose(output, source, bounds, frame, spec, options) {
  const targetWidth = Math.max(1, Math.round(bounds.width * options.baseScale * options.scaleX));
  const targetHeight = Math.max(1, Math.round(bounds.height * options.baseScale * options.scaleY));
  const targetLeft = Math.round(frame.left + spec.anchor.x + options.dx - targetWidth / 2);
  const targetTop = Math.round(frame.top + spec.anchor.y + options.dy - targetHeight);

  for (let y = 0; y < targetHeight; y += 1) {
    for (let x = 0; x < targetWidth; x += 1) {
      const targetX = targetLeft + x;
      const targetY = targetTop + y;
      if (
        targetX < frame.left
        || targetX >= frame.left + frame.width
        || targetY < frame.top
        || targetY >= frame.top + frame.height
      ) continue;

      const sourceX = bounds.left
        + Math.min(bounds.width - 1, Math.floor((x + 0.5) * bounds.width / targetWidth));
      const sourceY = bounds.top
        + Math.min(bounds.height - 1, Math.floor((y + 0.5) * bounds.height / targetHeight));
      const sourceIndex = (sourceY * source.width + sourceX) * 4;
      if (source.data[sourceIndex + 3] < options.alphaThreshold) continue;
      if (options.dissolve && dissolveSample(x, y) < options.dissolve) continue;

      const sourceColor = [
        source.data[sourceIndex],
        source.data[sourceIndex + 1],
        source.data[sourceIndex + 2]
      ];
      const tintTarget = options.hurt ? [255, 111, 92] : [125, 255, 155];
      const tinted = blendColor(sourceColor, tintTarget, options.tint ?? 0);
      setPixel(output, targetX, targetY, nearestColor(tinted, options.palette));
    }
  }
}

function drawBossStateEffects(output, frame, spec, stateName, index, pose, accent, secondary) {
  const centerX = Math.round(frame.left + spec.anchor.x + pose.dx);
  const centerY = Math.round(frame.top + spec.anchor.y - frame.height * 0.48 + pose.dy);
  const block = Math.max(1, Math.round(frame.width / 64));

  if (stateName === 'windup') {
    const count = 4 + index * 2;
    const radius = Math.round(frame.width * (0.34 - index * 0.035));
    for (let spark = 0; spark < count; spark += 1) {
      const angle = (spark / count) * Math.PI * 2 + index * 0.55;
      plotBlock(
        output,
        frame,
        Math.round(centerX + Math.cos(angle) * radius),
        Math.round(centerY + Math.sin(angle) * radius * 0.65),
        block,
        spark % 2 ? secondary : accent
      );
    }
  }

  if (stateName === 'attack') {
    const reach = Math.max(3, Math.round(frame.width * ([0.08, 0.14, 0.24, 0.32, 0.2, 0.1][index] ?? 0.08)));
    const direction = spec.nativeFacingX ?? 1;
    drawPixelLine(
      output,
      frame,
      centerX + direction * Math.round(frame.width * 0.08),
      centerY,
      centerX + direction * reach,
      centerY - Math.round(index % 2 ? frame.height * 0.04 : 0),
      block,
      index >= 2 && index <= 4 ? secondary : accent
    );
  }

  if (stateName === 'hurt') {
    for (let spark = 0; spark < 4 + index; spark += 1) {
      plotBlock(
        output,
        frame,
        centerX + (spark - 2) * block * 3,
        centerY - (spark % 2) * block * 4,
        block,
        spark % 2 ? secondary : [255, 111, 92]
      );
    }
  }

  if (stateName === 'phase') {
    const count = 10 + index * 2;
    const radius = Math.round(frame.width * 0.32 + index * block);
    for (let point = 0; point < count; point += 1) {
      const angle = (point / count) * Math.PI * 2 - index * 0.4;
      plotBlock(
        output,
        frame,
        Math.round(centerX + Math.cos(angle) * radius),
        Math.round(centerY + Math.sin(angle) * radius * 0.78),
        block,
        point % 3 === 0 ? secondary : accent
      );
    }
  }

  if (stateName === 'death' && index > 0) {
    const count = 2 + index;
    for (let fragment = 0; fragment < count; fragment += 1) {
      const offset = fragment - Math.floor(count / 2);
      plotBlock(
        output,
        frame,
        centerX + offset * block * 4,
        Math.round(frame.top + spec.anchor.y - index * block * 2 - (fragment % 3) * block * 3),
        block,
        fragment % 2 ? secondary : accent
      );
    }
  }
}

function resolveEnemyPose(stateName, index) {
  if (stateName === 'idle') {
    return { dx: 0, dy: -index, scaleX: 1 + index * 0.025, scaleY: 1 - index * 0.02 };
  }
  if (stateName === 'move') {
    return {
      dx: [-1, 0, 1, 0][index],
      dy: [0, -1, 0, 1][index],
      scaleX: [1, 0.98, 1, 1.02][index],
      scaleY: [1, 1.02, 1, 0.98][index]
    };
  }
  if (stateName === 'windup') {
    return { dx: -index, dy: index, scaleX: 1 + index * 0.06, scaleY: 1 - index * 0.08 };
  }
  if (stateName === 'attack') {
    return { dx: index * 2, dy: -index, scaleX: 1 + index * 0.04, scaleY: 1 - index * 0.02 };
  }
  if (stateName === 'hurt') {
    return { dx: -2 + index, dy: 1 - index, scaleX: 1.04 - index * 0.06, scaleY: 0.96 + index * 0.04 };
  }
  return {
    dx: 0,
    dy: index,
    scaleX: 1 + index * 0.12,
    scaleY: [1, 0.74, 0.48, 0.24][index] ?? 0.24
  };
}

function drawEnemyPose(output, canonical, frame, spec, pose) {
  const width = Math.max(1, Math.round(frame.width * pose.scaleX));
  const height = Math.max(1, Math.round(frame.height * pose.scaleY));
  const left = Math.round(frame.left + spec.anchor.x + pose.dx - width / 2);
  const top = Math.round(frame.top + spec.anchor.y + pose.dy - height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const targetX = left + x;
      const targetY = top + y;
      if (
        targetX < frame.left || targetX >= frame.left + frame.width
        || targetY < frame.top || targetY >= frame.top + frame.height
      ) continue;
      const sourceX = Math.min(canonical.width - 1, Math.floor((x + 0.5) * canonical.width / width));
      const sourceY = Math.min(canonical.height - 1, Math.floor((y + 0.5) * canonical.height / height));
      const sourceIndex = (sourceY * canonical.width + sourceX) * 4;
      if (canonical.data[sourceIndex + 3] === 0) continue;
      const targetIndex = (targetY * output.width + targetX) * 4;
      output.data[targetIndex] = canonical.data[sourceIndex];
      output.data[targetIndex + 1] = canonical.data[sourceIndex + 1];
      output.data[targetIndex + 2] = canonical.data[sourceIndex + 2];
      output.data[targetIndex + 3] = 255;
    }
  }
}

function drawEnemyBodyPlan(context) {
  const { role, colors: color, anchor, stateName, frameIndex } = context;
  const x = anchor.x;
  const y = anchor.y;
  const step = stateName === 'move' ? [0, 2, 0, -2][frameIndex] : 0;
  const reach = stateName === 'attack' ? frameIndex * 2 : 0;
  const rect = (...args) => fillEnemyRect(context, ...args);
  const ellipse = (...args) => fillEnemyEllipse(context, ...args);
  const poly = (...args) => fillEnemyPolygon(context, ...args);
  const line = (...args) => drawPixelLine(context.png, context.frame, ...args);

  if (role === 'charger') {
    line(x - 11, y - 9, x - 15, y - 12, 2, color.dark);
    poly([[x - 11, y - 8], [x - 5, y - 15], [x + 5, y - 16], [x + 11, y - 10], [x + 7, y - 4], [x - 9, y - 4]], color.body);
    poly([[x + 3, y - 15], [x + 12, y - 11], [x + 7, y - 6]], color.accent);
    line(x + 7, y - 14, x + 13 + reach, y - 18, 2, color.secondary);
    line(x + 9, y - 10, x + 14 + reach, y - 11, 2, color.secondary);
    for (const [leg, swing] of [[-8, step], [-2, -step], [4, step], [8, -step]]) {
      rect(x + leg + Math.sign(swing), y - 5, x + leg + 2 + Math.sign(swing), y - 1 - Math.abs(swing), color.shadow);
    }
    rect(x + 7, y - 13, x + 8, y - 12, color.light);
  } else if (role === 'dodger') {
    poly([[x, y - 27], [x + 4, y - 21], [x + 3, y - 8], [x, y - 3], [x - 3, y - 8], [x - 4, y - 21]], color.body);
    poly([[x - 5, y - 23], [x - 12 - reach, y - 19], [x - 8, y - 8], [x - 5, y - 12]], color.accent);
    poly([[x + 5, y - 23], [x + 11 + reach, y - 16], [x + 7, y - 6], [x + 5, y - 12]], color.accent);
    rect(x - 1, y - 25, x + 1, y - 22, color.light);
    line(x - 2, y - 4, x - 5 - step, y, 2, color.shadow);
    line(x + 2, y - 4, x + 5 + step, y, 2, color.shadow);
  } else if (role === 'sniper') {
    poly([[x - 4, y - 23], [x + 3, y - 23], [x + 5, y - 9], [x + 1, y - 5], [x - 5, y - 8]], color.body);
    rect(x - 3, y - 26, x + 2, y - 21, color.shadow);
    rect(x - 8, y - 17, x + 10, y - 14, color.dark);
    rect(x - 5, y - 16, x + 12 + reach, y - 15, color.accent);
    rect(x + 10, y - 14, x + 15 + reach, y - 13, color.secondary);
    rect(x - 1, y - 20, x + 4, y - 18, color.secondary);
    line(x - 3, y - 6, x - 6 - step, y, 2, color.shadow);
    line(x + 2, y - 6, x + 6 + step, y, 2, color.shadow);
    rect(x + 2, y - 23, x + 3, y - 22, color.light);
  } else if (role === 'tank') {
    rect(x - 13, y - 26, x + 13, y - 7, color.body);
    poly([[x - 18, y - 22], [x - 12, y - 29], [x - 7, y - 25], [x - 8, y - 10], [x - 16, y - 8]], color.shadow);
    poly([[x + 18, y - 22], [x + 12, y - 29], [x + 7, y - 25], [x + 8, y - 10], [x + 16, y - 8]], color.shadow);
    rect(x - 8, y - 31, x + 8, y - 25, color.accent);
    rect(x - 10, y - 23, x + 10, y - 20, color.accent);
    rect(x - 12, y - 8, x - 3, y, color.dark);
    rect(x + 3, y - 8, x + 12, y, color.dark);
    rect(x - 4, y - 28, x + 4, y - 27, color.light);
    rect(x - 2, y - 18, x + 2, y - 12, color.secondary);
  } else if (role === 'speedster') {
    poly([[x - 14, y - 8], [x - 4, y - 17], [x + 7, y - 23], [x + 14 + reach, y - 20], [x + 5, y - 10], [x - 5, y - 4]], color.body);
    poly([[x - 12, y - 17], [x - 4, y - 19], [x - 7, y - 10], [x - 15, y - 6]], color.accent);
    poly([[x + 5, y - 22], [x + 15 + reach, y - 20], [x + 7, y - 17]], color.secondary);
    line(x - 3, y - 5, x - 11 - step, y, 2, color.shadow);
    line(x + 3, y - 9, x + 7 + step, y - 1, 2, color.shadow);
    rect(x + 7, y - 20, x + 9, y - 19, color.light);
  } else if (role === 'support') {
    poly([[x - 4, y - 24], [x + 4, y - 24], [x + 7, y - 3], [x - 7, y - 3]], color.body);
    ellipse(x, y - 27, 4, 4, color.shadow);
    rect(x - 2, y - 28, x + 2, y - 26, color.light);
    line(x + 10, y - 31, x + 10, y, 2, color.dark);
    ellipse(x + 10, y - 30, 4 + reach, 4, color.accent);
    ellipse(x + 10, y - 30, 2, 2, null);
    line(x - 4, y - 20, x - 11 - step, y - 13, 2, color.accent);
    line(x + 4, y - 20, x + 9, y - 16, 2, color.accent);
    rect(x - 6, y - 3, x - 2, y, color.dark);
    rect(x + 2, y - 3, x + 6, y, color.dark);
  } else if (role === 'shield_guard') {
    poly([[x + 1, y - 26], [x + 10, y - 25], [x + 13, y - 7], [x + 5, y - 3], [x, y - 10]], color.body);
    ellipse(x + 6, y - 29, 4, 4, color.shadow);
    poly([[x - 16, y - 29], [x - 5, y - 32], [x - 2, y - 25], [x - 3, y - 5], [x - 10, y], [x - 17, y - 6]], color.accent);
    rect(x - 13, y - 25, x - 8, y - 8, color.body);
    rect(x - 12, y - 23, x - 9, y - 20, color.secondary);
    line(x + 10, y - 19, x + 17 + reach, y - 13, 3, color.dark);
    rect(x + 2, y - 4, x + 6, y, color.dark);
    rect(x + 10, y - 5, x + 14, y, color.dark);
  } else if (role === 'hazard') {
    ellipse(x, y - 14, 13, 12, color.body);
    ellipse(x - 4, y - 17, 5, 5, color.accent);
    for (const offset of [-7, 0, 7]) {
      rect(x + offset - 2, y - 30 - (offset === 0 ? 2 : 0), x + offset + 2, y - 23, color.shadow);
      rect(x + offset - 3, y - 31 - (offset === 0 ? 2 : 0), x + offset + 3, y - 29 - (offset === 0 ? 2 : 0), color.secondary);
    }
    rect(x - 10, y - 5, x - 5, y, color.dark);
    rect(x + 5, y - 5, x + 10, y, color.dark);
    ellipse(x + 5, y - 13, 2 + reach, 2, color.light);
  } else if (role === 'splitter') {
    ellipse(x - 7, y - 15, 7, 11, color.body);
    ellipse(x + 7, y - 15, 7, 11, color.body);
    poly([[x - 12, y - 23], [x - 5, y - 28], [x - 2, y - 20]], color.accent);
    poly([[x + 12, y - 23], [x + 5, y - 28], [x + 2, y - 20]], color.accent);
    rect(x - 1, y - 28, x + 1, y - 3, null);
    rect(x - 12, y - 5, x - 8, y, color.dark);
    rect(x + 8, y - 5, x + 12, y, color.dark);
    rect(x - 10, y - 17, x - 8, y - 15, color.light);
    rect(x + 8, y - 17, x + 10, y - 15, color.light);
    if (stateName === 'attack') {
      rect(x - 2 - reach, y - 15, x - 2 - reach, y - 13, color.secondary);
      rect(x + 2 + reach, y - 15, x + 2 + reach, y - 13, color.secondary);
    }
  } else if (role === 'time_warper') {
    ellipse(x, y - 15, 13, 13, color.body);
    ellipse(x, y - 15, 9, 9, null);
    line(x - 6, y - 22, x + 6, y - 8, 2, color.accent);
    line(x + 6, y - 22, x - 6, y - 8, 2, color.accent);
    rect(x - 6, y - 24, x + 6, y - 22, color.secondary);
    rect(x - 6, y - 8, x + 6, y - 6, color.secondary);
    ellipse(x, y - 15, 2 + reach, 2, color.light);
    line(x - 8, y - 4, x - 10 - step, y, 2, color.dark);
    line(x + 8, y - 4, x + 10 + step, y, 2, color.dark);
  } else {
    throw new Error(`unknown enemy body plan: ${role}`);
  }
}

function drawEnemyEcosystemContour(context) {
  const { png, frame, motif, slot, colors: color } = context;
  const bounds = findOpaqueBounds(png, {
    left: 0,
    right: frame.width - 1,
    top: 0,
    bottom: frame.height - 1
  }, 1);
  const x = Math.round((bounds.left + bounds.right) / 2);
  const top = bounds.top;
  const bottom = bounds.bottom;
  const left = bounds.left;
  const right = bounds.right;
  const extra = slot;
  const rect = (...args) => fillEnemyRect(context, ...args);
  const ellipse = (...args) => fillEnemyEllipse(context, ...args);
  const poly = (...args) => fillEnemyPolygon(context, ...args);
  const line = (...args) => drawPixelLine(png, frame, ...args);

  if (motif === 'thorns') {
    line(left + 2, top + 7, left - 6 - extra, top - 5, 3, color.accent);
    line(right - 2, top + 7, right + 6 + extra, top - 5, 3, color.accent);
    poly([[left - 7 - extra, top - 6], [left - 1, top - 3], [left - 5, top + 2]], color.secondary);
    poly([[right + 7 + extra, top - 6], [right + 1, top - 3], [right + 5, top + 2]], color.secondary);
    line(x, top + 3, x + slot - 1, top - 8, 3, color.accent);
  } else if (motif === 'crown') {
    poly([[x - 13, top + 4], [x - 11, top - 7], [x - 5, top - 2], [x, top - 10 - extra], [x + 5, top - 2], [x + 11, top - 7], [x + 13, top + 4]], color.accent);
    rect(x - 12, top + 2, x + 12, top + 5, color.secondary);
    poly([[left + 1, top + 9], [left - 8, top + 5], [left - 5, top + 15]], color.accent);
    poly([[right - 1, top + 9], [right + 8, top + 5], [right + 5, top + 15]], color.accent);
  } else if (motif === 'solar_fins') {
    poly([[left + 2, top + 5], [left - 12 - extra, top - 2], [left - 10, top + 9], [left + 1, top + 14]], color.secondary);
    poly([[right - 2, top + 5], [right + 12 + extra, top - 2], [right + 10, top + 9], [right - 1, top + 14]], color.secondary);
    poly([[x - 3, top + 3], [x, top - 10 - extra], [x + 3, top + 3]], color.accent);
  } else if (motif === 'furnace') {
    rect(left - 4, top - 8 - extra, left + 2, top + 7, color.shadow);
    rect(right - 2, top - 8 - extra, right + 4, top + 7, color.shadow);
    rect(left - 6, top - 10 - extra, left + 4, top - 7 - extra, color.secondary);
    rect(right - 4, top - 10 - extra, right + 6, top - 7 - extra, color.secondary);
    rect(left - 6, top + 10, left - 1, bottom - 2, color.accent);
    rect(right + 1, top + 10, right + 6, bottom - 2, color.accent);
  } else if (motif === 'anchor') {
    ellipse(x, top - 3, 6 + extra, 5, color.secondary);
    ellipse(x, top - 3, 3 + extra, 2, null);
    line(x, top + 1, x, bottom + 2, 3, color.accent);
    line(x, bottom - 1, left - 8 - extra, bottom - 8, 3, color.secondary);
    line(x, bottom - 1, right + 8 + extra, bottom - 8, 3, color.secondary);
    poly([[left - 10 - extra, bottom - 11], [left - 3, bottom - 8], [left - 8 - extra, bottom - 3]], color.secondary);
    poly([[right + 10 + extra, bottom - 11], [right + 3, bottom - 8], [right + 8 + extra, bottom - 3]], color.secondary);
  } else if (motif === 'memory_fins') {
    poly([[left + 3, top + 8], [left - 13 - extra, top + 1], [left - 10, top + 12], [left - 4, bottom - 3], [left + 2, top + 17]], color.accent);
    poly([[right - 3, top + 8], [right + 13 + extra, top + 1], [right + 10, top + 12], [right + 4, bottom - 3], [right - 2, top + 17]], color.accent);
    line(x, bottom - 4, x + 8 + extra, bottom + 5, 3, color.secondary);
  } else if (motif === 'twin_poles') {
    line(left + 3, top + 6, left - 5 - extra, top - 8, 3, color.accent);
    poly([[left - 9 - extra, top - 9], [left - 4 - extra, top - 13], [left, top - 9], [left - 4 - extra, top - 5]], color.secondary);
    line(right - 3, bottom - 6, right + 5 + extra, bottom + 6, 3, color.accent);
    poly([[right + 1 + extra, bottom + 6], [right + 6 + extra, bottom + 2], [right + 10 + extra, bottom + 6], [right + 6 + extra, bottom + 10]], color.secondary);
  } else if (motif === 'gate_plates') {
    rect(left - 7 - extra, top + 1, left - 1, bottom, color.accent);
    rect(right + 1, top + 1, right + 7 + extra, bottom, color.accent);
    rect(left - 8 - extra, top - 5, right + 8 + extra, top - 2, color.secondary);
    rect(left - 5, top + 7, left - 3, bottom - 5, color.dark);
    rect(right + 3, top + 7, right + 5, bottom - 5, color.dark);
  } else if (motif === 'entropy_spikes') {
    const spikes = [
      [left + 2, top + 5, left - 9 - extra, top - 4],
      [x, top + 2, x + 2, top - 10 - extra],
      [right - 2, top + 5, right + 9 + extra, top - 4],
      [left, bottom - 8, left - 8, bottom + 4],
      [right, bottom - 8, right + 8, bottom + 4]
    ];
    spikes.forEach(([x1, y1, x2, y2], index) => {
      line(x1, y1, x2, y2, 3, index % 2 ? color.secondary : color.accent);
      poly([[x2 - 2, y1], [x2, y2 - 2], [x2 + 2, y1]], index % 2 ? color.secondary : color.accent);
    });
  } else if (motif === 'protocol_mask') {
    poly([[left - 7 - extra, top + 1], [right + 7 + extra, top + 1], [right + 4, top + 11], [x, top + 8], [left - 4, top + 11]], color.accent);
    rect(left - 4, top + 3, right + 4, top + 5, color.secondary);
    rect(left - 6, top + 10, left - 2, bottom - 4, color.shadow);
    line(right - 2, top + 3, right + 8 + extra, top - 8, 3, color.secondary);
    rect(right + 5 + extra, top - 10, right + 10 + extra, top - 6, color.accent);
  } else if (motif === 'null_crown') {
    ellipse(x, top - 4, 9 + extra, 6, color.secondary);
    ellipse(x, top - 4, 5 + extra, 3, null);
    poly([[x - 11, top + 1], [x - 8, top - 8], [x - 3, top], [x, top - 11 - extra], [x + 3, top], [x + 8, top - 8], [x + 11, top + 1]], color.accent);
    line(left + 2, bottom - 12, left - 6 - extra, bottom + 6, 4, color.accent);
    line(right - 2, bottom - 12, right + 6 + extra, bottom + 6, 4, color.accent);
  } else {
    throw new Error(`unknown enemy ecosystem contour: ${motif}`);
  }
}

function fillEnemyRect(context, left, top, right, bottom, color) {
  for (let y = Math.min(top, bottom); y <= Math.max(top, bottom); y += 1) {
    for (let x = Math.min(left, right); x <= Math.max(left, right); x += 1) {
      paintEnemyPixel(context.png, context.frame, x, y, color);
    }
  }
}

function fillEnemyEllipse(context, centerX, centerY, radiusX, radiusY, color) {
  for (let y = centerY - radiusY; y <= centerY + radiusY; y += 1) {
    for (let x = centerX - radiusX; x <= centerX + radiusX; x += 1) {
      const distance = ((x - centerX) / radiusX) ** 2 + ((y - centerY) / radiusY) ** 2;
      if (distance <= 1) paintEnemyPixel(context.png, context.frame, x, y, color);
    }
  }
}

function fillEnemyPolygon(context, points, color) {
  const top = Math.min(...points.map((point) => point[1]));
  const bottom = Math.max(...points.map((point) => point[1]));
  for (let y = top; y <= bottom; y += 1) {
    const intersections = [];
    for (let index = 0; index < points.length; index += 1) {
      const [x1, y1] = points[index];
      const [x2, y2] = points[(index + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        intersections.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
      }
    }
    intersections.sort((a, b) => a - b);
    for (let index = 0; index < intersections.length; index += 2) {
      for (let x = Math.ceil(intersections[index]); x <= Math.floor(intersections[index + 1]); x += 1) {
        paintEnemyPixel(context.png, context.frame, x, y, color);
      }
    }
  }
}

function paintEnemyPixel(output, frame, x, y, color) {
  if (x < frame.left || x >= frame.left + frame.width || y < frame.top || y >= frame.top + frame.height) return;
  if (color) {
    setPixel(output, x, y, color);
    return;
  }
  const index = (y * output.width + x) * 4;
  output.data[index] = 0;
  output.data[index + 1] = 0;
  output.data[index + 2] = 0;
  output.data[index + 3] = 0;
}

function drawEnemyVariantStateEffects(output, frame, bounds, options) {
  const centerX = Math.round((bounds.left + bounds.right) / 2);
  const top = bounds.top;
  const bottom = bounds.bottom;
  const unit = frame.width >= 40 ? 2 : 1;
  const pulse = options.frameIndex % 2 === 0 ? options.accent : options.secondary;
  const line = (x1, y1, x2, y2, color = pulse, width = unit) => {
    drawPixelLine(output, frame, x1, y1, x2, y2, width + 2, options.dark);
    drawPixelLine(output, frame, x1, y1, x2, y2, width, color);
  };
  const mark = (x, y, color = pulse, size = unit + 1) => {
    plotBlock(output, frame, x, y, size + 2, options.dark);
    plotBlock(output, frame, x, y, size, color);
  };

  // Ecosystem contours are built into the body mask; this pass only animates state feedback.
  if (options.stateName === 'windup') {
    drawPixelRing(output, frame, centerX, Math.round((top + bottom) / 2), 7 + options.frameIndex * 2, pulse, unit);
  } else if (options.stateName === 'attack') {
    line(bounds.right - 1, Math.round((top + bottom) / 2), bounds.right + 4 + options.frameIndex * 2, Math.round((top + bottom) / 2), options.secondary);
  } else if (options.stateName === 'hurt') {
    mark(centerX - 4 + options.frameIndex * 8, top + 3, [255, 111, 92]);
  } else if (options.stateName === 'death' && options.frameIndex > 0) {
    mark(centerX + (options.frameIndex % 3 - 1) * 5, top - options.frameIndex, options.secondary);
  }
}

function drawPixelRing(output, frame, centerX, centerY, radius, color, size) {
  const points = Math.max(12, Math.round(radius * 5));
  for (let index = 0; index < points; index += 1) {
    const angle = index / points * Math.PI * 2;
    plotBlock(
      output,
      frame,
      Math.round(centerX + Math.cos(angle) * radius),
      Math.round(centerY + Math.sin(angle) * radius * 0.62),
      size,
      color
    );
  }
}

function drawPixelLine(output, frame, x1, y1, x2, y2, size, color) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
  for (let step = 0; step <= steps; step += 1) {
    const ratio = step / steps;
    plotBlock(
      output,
      frame,
      Math.round(x1 + (x2 - x1) * ratio),
      Math.round(y1 + (y2 - y1) * ratio),
      size,
      color
    );
  }
}

function plotBlock(output, frame, centerX, centerY, size, color) {
  const offset = Math.floor(size / 2);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const targetX = centerX + x - offset;
      const targetY = centerY + y - offset;
      if (
        targetX < frame.left
        || targetX >= frame.left + frame.width
        || targetY < frame.top
        || targetY >= frame.top + frame.height
      ) continue;
      setPixel(output, targetX, targetY, color);
    }
  }
}

function setPixel(output, x, y, color) {
  const index = (y * output.width + x) * 4;
  output.data[index] = color[0];
  output.data[index + 1] = color[1];
  output.data[index + 2] = color[2];
  output.data[index + 3] = 255;
}

function blendColor(source, target, amount) {
  if (!amount) return source;
  return source.map((channel, index) => Math.round(channel + (target[index] - channel) * amount));
}

function dissolveSample(x, y) {
  return (((x * 73856093) ^ (y * 19349663)) >>> 0) / 0xffffffff;
}
