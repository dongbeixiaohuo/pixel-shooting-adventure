import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runAudit } from '../scripts/hostile-attack-browser-audit.mjs';

async function withOutput(run) {
  const output = await mkdtemp(join(tmpdir(), 'hostile-audit-'));
  try { return await run(output); } finally { await rm(output, { recursive: true, force: true }); }
}

test('navigation failure writes a readable failed report', async () => withOutput(async (output) => {
  const page = { on() {}, route: async () => {}, goto: async () => { throw new Error('connection refused'); } };
  const context = { newPage: async () => page, close: async () => {} };
  const browser = { newContext: async () => context, close: async () => {} };
  await assert.rejects(() => runAudit({ outputDirectory: output, browserType: { launch: async () => browser } }), /connection refused/);
  assert.deepEqual(JSON.parse(await readFile(join(output, 'report.json'), 'utf8')), { ok: false, error: 'connection refused', pageErrors: [], report: [] });
}));

test('cleanup failure retains the original error and report', async () => withOutput(async (output) => {
  const closed = [];
  const context = {
    newPage: async () => { throw new Error('page creation failed'); },
    close: async () => { closed.push('context'); throw new Error('context close failed'); }
  };
  const browser = {
    newContext: async () => context,
    close: async () => { closed.push('browser'); throw new Error('browser close failed'); }
  };
  await assert.rejects(() => runAudit({ outputDirectory: output, browserType: { launch: async () => browser } }), /page creation failed/);
  const result = JSON.parse(await readFile(join(output, 'report.json'), 'utf8'));
  assert.equal(result.error, 'page creation failed');
  assert.deepEqual(closed, ['context', 'browser']);
  assert.deepEqual(result.cleanupErrors, ['context close failed', 'browser close failed']);
  assert.deepEqual(result.report, []);
}));

test('non-local targets are rejected before browser launch and recorded', async () => withOutput(async (output) => {
  for (const baseUrl of ['https://example.com', 'http://localhost.example.com', 'file:///tmp/game', 'http://user:password@127.0.0.1']) {
    let launched = false;
    await assert.rejects(() => runAudit({ baseUrl, outputDirectory: output, browserType: { launch: async () => { launched = true; } } }), /local/);
    assert.equal(launched, false);
    const result = JSON.parse(await readFile(join(output, 'report.json'), 'utf8'));
    assert.equal(result.ok, false);
    assert.match(result.error, /local/);
  }
}));

test('normal result is written only after the audit and cleanup succeed', async () => withOutput(async (output) => {
  let currentLevel = 0;
  const page = {
    on() {}, route: async () => {}, goto: async () => {}, locator: () => ({ click: async () => {}, fill: async () => {} }), waitForFunction: async () => {},
    evaluate: async (_fn, level) => {
      if (level !== undefined) { currentLevel = level; return undefined; }
      return { level: currentLevel, profileIds: ['basic'], hostileCount: 2, legacyCount: 0, threatReserved: 1, threatLimit: 3, invalidCount: 0, pageState: 'playing' };
    },
    keyboard: { down: async () => {}, up: async () => {} }, waitForTimeout: async () => {}, screenshot: async () => {}
  };
  const lifecycle = [];
  const context = { newPage: async () => page, close: async () => { lifecycle.push('context'); } };
  const browser = { newContext: async () => context, close: async () => { lifecycle.push('browser'); } };
  const result = await runAudit({
    baseUrl: 'http://127.0.0.1:49519', outputDirectory: output, browserType: { launch: async () => browser },
    writeReport: async (...args) => { lifecycle.push('report'); await writeFile(...args); }
  });
  assert.deepEqual(lifecycle, ['context', 'browser', 'report']);
  assert.deepEqual(result.levels, [5, 25, 40, 55]);
  const payload = JSON.parse(await readFile(join(output, 'report.json'), 'utf8'));
  assert.equal(payload.ok, true);
  assert.deepEqual(payload.report.map((entry) => entry.level), [5, 25, 40, 55]);
}));

test('browser launch failure is written before rejecting', async () => withOutput(async (output) => {
  await assert.rejects(runAudit({
    outputDirectory: output, browserType: { launch: async () => { throw new Error('Chrome launch failed'); } }
  }), /Chrome launch failed/);
  const result = JSON.parse(await readFile(join(output, 'report.json'), 'utf8'));
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Chrome launch failed');
  assert.deepEqual(result.report, []);
}));

test('unwritable report cannot replace the original audit failure with success', async () => withOutput(async (output) => {
  await mkdir(join(output, 'report.json'));
  await assert.rejects(runAudit({
    outputDirectory: output, browserType: { launch: async () => { throw new Error('primary audit failure'); } }
  }), /primary audit failure/);
}));

test('a level assertion failure retains that level metrics', async () => withOutput(async (output) => {
  let currentLevel = 0;
  const page = {
    on() {}, route: async () => {}, goto: async () => {}, locator: () => ({ click: async () => {}, fill: async () => {} }), waitForFunction: async () => {},
    evaluate: async (_fn, level) => {
      if (level !== undefined) { currentLevel = level; return undefined; }
      return { level: currentLevel, profileIds: ['basic'], hostileCount: 0, legacyCount: 0, threatReserved: 1, threatLimit: 3, invalidCount: 0, pageState: 'playing' };
    },
    keyboard: { down: async () => {}, up: async () => {} }, waitForTimeout: async () => {}, screenshot: async () => {}
  };
  const context = { newPage: async () => page, close: async () => {} };
  const browser = { newContext: async () => context, close: async () => {} };
  await assert.rejects(() => runAudit({ outputDirectory: output, browserType: { launch: async () => browser } }));
  const payload = JSON.parse(await readFile(join(output, 'report.json'), 'utf8'));
  assert.equal(payload.report.length, 1);
  assert.deepEqual(payload.report[0], { level: 5, profileIds: ['basic'], hostileCount: 0, legacyCount: 0, threatReserved: 1, threatLimit: 3, invalidCount: 0, pageState: 'playing', hostilePeak: 0, maxThreatReserved: 1, maxLegacyCount: 0, maxInvalidCount: 0, screenshotPath: join(output, 'level-5.png') });
}));
