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
  const rowBounds = detectAxisGroups(
    source.height,
    options.rows,
    (y) => hasOpaquePixel(source, 0, source.width - 1, y, y, options.alphaThreshold)
  );
  const frames = [];

  for (let row = 0; row < options.rows; row += 1) {
    const targetColumns = options.frameColumnsByRow[row] ?? [];
    if (targetColumns.length === 0) continue;
    const frameSource = options.rowSources?.[row] ?? source;
    const bounds = frameSource === source
      ? rowBounds[row]
      : detectAxisGroups(
          frameSource.height,
          1,
          (y) => hasOpaquePixel(
            frameSource,
            0,
            frameSource.width - 1,
            y,
            y,
            options.alphaThreshold
          )
        )[0];
    const columnBounds = detectAxisGroups(
      frameSource.width,
      targetColumns.length,
      (x) => hasOpaquePixel(
        frameSource,
        x,
        x,
        bounds.start,
        bounds.end,
        options.alphaThreshold
      )
    );
    columnBounds.forEach((columnBound, index) => {
      frames.push({
        row,
        column: targetColumns[index],
        source: frameSource,
        bounds: findOpaqueBounds(frameSource, {
          left: columnBound.start,
          right: columnBound.end,
          top: bounds.start,
          bottom: bounds.end
        }, options.alphaThreshold)
      });
    });
  }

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

function detectAxisGroups(length, expectedGroups, occupiedAt) {
  const runs = [];
  let start = -1;
  for (let position = 0; position <= length; position += 1) {
    const occupied = position < length && occupiedAt(position);
    if (occupied && start < 0) start = position;
    if (!occupied && start >= 0) {
      runs.push({ start, end: position - 1 });
      start = -1;
    }
  }
  if (runs.length < expectedGroups) {
    throw new Error(`packed atlas expected ${expectedGroups} groups but found ${runs.length}`);
  }
  if (expectedGroups === 1) {
    return [{ start: runs[0].start, end: runs.at(-1).end }];
  }

  const splitAfter = new Set(runs.slice(0, -1)
    .map((run, index) => ({
      index,
      gap: runs[index + 1].start - run.end - 1
    }))
    .sort((left, right) => right.gap - left.gap || left.index - right.index)
    .slice(0, expectedGroups - 1)
    .map(({ index }) => index));
  const groups = [];
  let groupStart = 0;
  for (let index = 0; index < runs.length; index += 1) {
    if (!splitAfter.has(index) && index < runs.length - 1) continue;
    groups.push({ start: runs[groupStart].start, end: runs[index].end });
    groupStart = index + 1;
  }
  return groups;
}

function hasOpaquePixel(source, left, right, top, bottom, alphaThreshold) {
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      if (source.data[(y * source.width + x) * 4 + 3] >= alphaThreshold) return true;
    }
  }
  return false;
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
