import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:49511/');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Capture must use a local isolated fixture');
const output = resolve('output/entry-demo');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', route => route.abort());
  await page.goto(new URL('/tests/browser-fixtures/entry-demo.html', base).href);
  await page.waitForFunction(() => globalThis.entryDemoCapture);
  await page.waitForLoadState('networkidle');
  const artwork = await page.evaluate(() => globalThis.entryDemoCapture.checkArt());
  for (const name of ['quick-realms.webp', 'hunter-basic-knife.png', 'quick-thorn-hound.png']) {
    assert.ok(artwork.some(path => path.endsWith('/' + name)), 'missing in-game art: ' + name);
  }
  const readback = [];
  // Exact frames avoid skipped attacks or a longer tutorial on a slow recording host.
  for (let i = 0; i < 192; i++) {
    const { png, state } = await page.evaluate(n => globalThis.entryDemoCapture.next(n), i);
    readback.push(state);
    await writeFile(resolve(output, i + '.png'), Buffer.from(png, 'base64'));
  }
  await writeFile(resolve(output, 'readback.json'), JSON.stringify(readback, null, 2));
  assert.deepEqual(errors, []);
  const frozen = readback.filter(frame => frame.phase === '松开控制，停住观察');
  assert.ok(frozen[0].threats.length > 0, 'freeze a real active threat');
  assert.ok(frozen.length >= 60 && frozen.at(-1).armed);
  assert.equal(new Set(frozen.map(frame => frame.worldTimeMs)).size, 1);
  assert.equal(new Set(frozen.map(frame => JSON.stringify(frame.threats))).size, 1);
  assert.ok(readback.every(frame => frame.health === 100));
  assert.equal(readback[0].casts, 0);
  assert.equal(readback.at(-1).casts, 1);
  assert.ok(readback[112].score > frozen.at(-1).score, 'the release should earn points');
  const encode = (...args) => execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd: output });
  const input = ['-framerate', '30', '-i', '%d.png', '-frames:v', '192', '-an', '-pix_fmt', 'yuv420p'];
  encode(...input, '-c:v', 'libx264', '-crf', '21', '-movflags', '+faststart', 'time-control-demo.mp4');
  encode(...input, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-row-mt', '1', 'time-control-demo.webm');
  encode('-i', '109.png', '-c:v', 'libwebp', '-q:v', '88', 'time-control-poster.webp');
  console.log(JSON.stringify({ ok: true, frames: readback.length, output }));
} finally {
  await browser.close();
}
