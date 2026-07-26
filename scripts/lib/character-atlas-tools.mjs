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

export function styleEnemyVariantAtlas(source, options) {
  const output = new PNG({ width: source.width, height: source.height });
  const accent = hexToRgb(options.accent);
  const secondary = hexToRgb(options.secondary);
  const dark = [6, 16, 25];

  for (let index = 0; index < source.data.length; index += 4) {
    const alpha = source.data[index + 3];
    if (alpha === 0) continue;
    const sourceColor = [source.data[index], source.data[index + 1], source.data[index + 2]];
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
      drawEnemyVariantMotif(output, frame, bounds, {
        motif: options.motif,
        slot: options.slot,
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

function drawEnemyVariantMotif(output, frame, bounds, options) {
  const centerX = Math.round((bounds.left + bounds.right) / 2);
  const top = bounds.top;
  const bottom = bounds.bottom;
  const left = bounds.left;
  const right = bounds.right;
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

  if (options.motif === 'thorns') {
    line(left + 3, top + 5, left - 3 - options.slot, top - 4 - options.slot);
    line(right - 3, top + 5, right + 3 + options.slot, top - 5 + options.slot);
    line(centerX, top + 3, centerX + options.slot - 1, top - 6, options.secondary);
  } else if (options.motif === 'crown') {
    line(centerX - 7, top + 1, centerX + 7, top + 1, options.accent);
    for (const offset of [-6, 0, 6]) {
      line(centerX + offset, top + 1, centerX + offset + (offset === 0 ? options.slot - 1 : Math.sign(offset)), top - 6 - (offset === 0 ? 2 : 0), options.secondary);
    }
  } else if (options.motif === 'solar_fins') {
    line(left + 2, top + 8, left - 7 - options.slot, top + 3, options.secondary);
    line(right - 2, top + 8, right + 7 + options.slot, top + 3, options.secondary);
    line(centerX, top + 3, centerX, top - 7 - options.slot, options.accent);
    mark(centerX, Math.round((top + bottom) / 2), options.secondary);
  } else if (options.motif === 'furnace') {
    line(left + 4, top + 7, left + 2, top - 5 - options.slot, options.secondary, unit + 1);
    line(right - 4, top + 7, right - 2, top - 5 + options.slot, options.secondary, unit + 1);
    mark(centerX, Math.round(top + bounds.height * 0.55), options.accent, unit + 2);
  } else if (options.motif === 'anchor') {
    drawPixelRing(output, frame, centerX, top - 3, 4 + options.slot, options.dark, unit + 2);
    drawPixelRing(output, frame, centerX, top - 3, 4 + options.slot, options.secondary, unit);
    line(centerX, top + 1, centerX, bottom - 1, options.accent);
    line(centerX, bottom - 2, centerX - 6, bottom - 7, options.secondary);
    line(centerX, bottom - 2, centerX + 6, bottom - 7, options.secondary);
  } else if (options.motif === 'memory_fins') {
    line(left + 3, top + 8, left - 8 - options.slot, top + 2, options.secondary);
    line(left + 3, top + 9, left - 7, top + 14 + options.slot, options.accent);
    line(right - 2, bottom - 8, right + 7 + options.slot, bottom - 2, options.secondary);
  } else if (options.motif === 'twin_poles') {
    line(left + 4, top + 5, left + 1 - options.slot, top - 7, options.accent);
    line(right - 4, bottom - 5, right + 1 + options.slot, bottom + 6, options.secondary);
    mark(centerX - 3, top + 5, options.accent);
    mark(centerX + 3, top + 5, options.secondary);
  } else if (options.motif === 'gate_plates') {
    drawPlate(output, frame, left - 5 - options.slot, top + 6, bottom - 4, options.dark, options.accent, unit);
    drawPlate(output, frame, right + 5 + options.slot, top + 6, bottom - 4, options.dark, options.secondary, unit);
    line(centerX - 5, top - 4, centerX + 5, top - 4, options.secondary, unit + 1);
  } else if (options.motif === 'entropy_spikes') {
    const anchors = [left + 3, centerX - 4, centerX + 3, right - 3];
    anchors.forEach((x, index) => line(
      x,
      top + 5,
      x + (index % 2 ? 3 : -3) + options.slot,
      top - 5 - (index % 3),
      index % 2 ? options.secondary : options.accent
    ));
    line(right - 2, Math.round((top + bottom) / 2), right + 7, Math.round((top + bottom) / 2) - 3, options.secondary);
  } else if (options.motif === 'protocol_mask') {
    line(left + 2, top + 5, left - 4 - options.slot, top - 5, options.secondary);
    line(centerX - 6, top + 7, centerX + 6, top + 7, options.accent, unit + 1);
    mark(centerX + (options.slot - 1) * 3, top + 7, options.secondary, unit + 1);
  } else if (options.motif === 'null_crown') {
    drawPixelRing(output, frame, centerX, top - 4 - options.slot, 7, options.dark, unit + 2);
    drawPixelRing(output, frame, centerX, top - 4 - options.slot, 7, options.secondary, unit);
    line(left + 2, bottom - 7, left - 5, bottom + 3, options.accent);
    line(right - 2, bottom - 7, right + 5, bottom + 3, options.accent);
  }

  if (options.stateName === 'windup') {
    drawPixelRing(output, frame, centerX, Math.round((top + bottom) / 2), 7 + options.frameIndex * 2, pulse, unit);
  } else if (options.stateName === 'attack') {
    line(right - 1, Math.round((top + bottom) / 2), right + 4 + options.frameIndex * 2, Math.round((top + bottom) / 2), options.secondary);
  } else if (options.stateName === 'hurt') {
    mark(centerX - 4 + options.frameIndex * 8, top + 3, [255, 111, 92]);
  } else if (options.stateName === 'death' && options.frameIndex > 0) {
    mark(centerX + (options.frameIndex % 3 - 1) * 5, top - options.frameIndex, options.secondary);
  }
}

function drawPlate(output, frame, centerX, top, bottom, outline, fill, unit) {
  const width = unit + 4;
  for (let y = top; y <= bottom; y += unit + 1) {
    plotBlock(output, frame, centerX, y, width + 2, outline);
    plotBlock(output, frame, centerX, y, width, fill);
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
