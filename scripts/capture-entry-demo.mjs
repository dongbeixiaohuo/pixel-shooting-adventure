import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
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
  await page.goto(new URL('/tests/browser-fixtures/entry-demo.html', base).href);
  await page.waitForFunction(() => globalThis.entryDemoCapture);
  // Allow the already drawn first scene to load, without advancing combat.
  await page.waitForLoadState('networkidle');
  const capture = await page.evaluate(() => globalThis.entryDemoCapture.record());
  await writeFile(resolve(output, 'source.webm'), Buffer.from(capture.bytes));
  await writeFile(resolve(output, 'readback.json'), JSON.stringify(capture.readback, null, 2));
  assert.deepEqual(errors, []);
  const frozen = capture.readback.filter(frame => frame.phase === '松开控制，停住观察');
  assert.ok(frozen[0].threats.length > 0, 'the pause must freeze an actual active threat, not an empty battlefield');
  assert.ok(frozen.length >= 60, 'record a meaningful observation pause');
  assert.equal(new Set(frozen.map(frame => frame.worldTimeMs)).size, 1, 'input release really freezes the world');
  assert.equal(new Set(frozen.map(frame => JSON.stringify(frame.threats))).size, 1, 'hostile threats really stay in place');
  assert.ok(capture.readback.every(frame => frame.health === 100), 'the demonstrated sideways dodge avoids damage');
  assert.equal(capture.readback.at(-1).enemy, 0, 'the real projectile must defeat the first enemy');
  console.log(JSON.stringify({ ok: true, frames: capture.readback.length, output }));
} finally {
  await browser.close();
}
