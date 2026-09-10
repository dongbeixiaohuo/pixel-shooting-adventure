import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverModuleUrl = new URL('../server.mjs', import.meta.url);

test('npm serve starts the shared leaderboard server', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const gitignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
  const serverSource = readFileSync(serverModuleUrl, 'utf8');

  assert.equal(packageJson.scripts.serve, 'node server.mjs');
  assert.match(gitignore, /^\.data\/$/m);
  assert.match(serverSource, /process\.env\.HOST \|\| '127\.0\.0\.1'/);
  assert.match(serverSource, /server\.listen\(port, host/);
});

test('game server serves only public game files and sends nosniff headers', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-static-allowlist-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  for (const pathname of ['/.data/leaderboard.json', '/server.mjs', '/server.log', '/package.json']) {
    const response = await fetch(`${baseUrl}${pathname}`);
    assert.equal(response.status, 404, pathname);
  }

  for (const pathname of ['/index.html', '/style.css', '/js/main.js', '/assets/audio/music/anchor-zero.wav']) {
    const response = await fetch(`${baseUrl}${pathname}`);
    assert.equal(response.status, 200, pathname);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff', pathname);
  }
});

test('game server serves native demo video and captions with their correct media types', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-demo-media-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());
  for (const [extension, contentType] of [
    ['mp4', 'video/mp4'], ['webm', 'video/webm'], ['vtt', 'text/vtt; charset=utf-8']
  ]) {
    const response = await fetch(`${baseUrl}/assets/entry/time-control-demo.${extension}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), contentType, extension);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
});

test('game server accepts only same-origin JSON posts', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-json-origin-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  const textPlain = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ mode: 'normal', deviceId: 'plain-text-device' })
  });
  assert.equal(textPlain.status, 415);

  const foreignOrigin = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://attacker.example'
    },
    body: JSON.stringify({ mode: 'normal', deviceId: 'foreign-origin-device' })
  });
  assert.equal(foreignOrigin.status, 403);

  const sameOrigin = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: baseUrl
    },
    body: JSON.stringify({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'same-origin-device' })
  });
  assert.equal(sameOrigin.status, 201);
});

test('game server rate limits ticket creation across changing device ids from one IP', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-ip-rate-limit-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => Date.UTC(2026, 7, 8, 0, 0, 0)
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  for (let index = 0; index < 60; index += 1) {
    const response = await startRunResponse(baseUrl, 'normal', `rotating-device-${index}`);
    assert.equal(response.status, 201, `ticket ${index + 1}`);
  }
  const blocked = await startRunResponse(baseUrl, 'normal', 'rotating-device-blocked');

  assert.equal(blocked.status, 429);
});

test('game server recovers after a transient persistence failure', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-write-recovery-'));
  const dataFile = join(tempDirectory, 'leaderboard.json');
  mkdirSync(`${dataFile}.tmp`);
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  const first = await startRunResponse(baseUrl, 'normal', 'write-failure-device');
  assert.equal(first.status, 500);
  rmSync(`${dataFile}.tmp`, { recursive: true });

  const second = await startRunResponse(baseUrl, 'normal', 'write-retry-device');
  assert.equal(second.status, 201);
  assert.equal(existsSync(dataFile), true);
});

test('unexpected storage failures are observable without logging player or filesystem details', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-error-observation-'));
  const dataFile = join(tempDirectory, 'leaderboard.json');
  mkdirSync(`${dataFile}.tmp`);
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const records = [];
  const logger = { error: (...args) => records.push(args) };
  const server = createGameServer({ dataFile, logger });
  const baseUrl = await listen(server);
  t.after(() => server.close());
  const response = await startRunResponse(baseUrl, 'normal', 'private-device-id');
  assert.equal(response.status, 500);
  assert.equal(records.length, 1);
  assert.equal(records[0][0], 'game_request_failed');
  assert.equal(typeof records[0][1].code, 'string');
  assert.notEqual(records[0][1].code, 'UNKNOWN');
  assert.deepEqual(Object.keys(records[0][1]).sort(), ['code', 'syscall']);
  assert.doesNotMatch(JSON.stringify(records), /private-device-id|leaderboard\.json|prism-error-observation/);
  assert.equal((await response.json()).error, '服务器暂时无法处理请求。');
  const badRequest = await fetch(`${baseUrl}/api/runs`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
  assert.equal(badRequest.status, 415);
  assert.equal(records.length, 1, 'expected client errors do not pollute the unexpected-error log');
  logger.error = () => { throw new Error('log sink unavailable'); };
  const stillResponds = await startRunResponse(baseUrl, 'normal', 'second-private-device');
  assert.equal(stillResponds.status, 500);
  assert.equal((await stillResponds.json()).error, '服务器暂时无法处理请求。');
});

test('game server retries loading after a transient read failure', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-load-recovery-'));
  const dataFile = join(tempDirectory, 'leaderboard.json');
  mkdirSync(dataFile);
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  const first = await fetch(`${baseUrl}/api/leaderboard`);
  assert.equal(first.status, 500);
  rmSync(dataFile, { recursive: true });
  writeFileSync(dataFile, '[]', 'utf8');

  const second = await fetch(`${baseUrl}/api/leaderboard`);
  assert.equal(second.status, 200);
});

test('game server preserves a corrupt leaderboard before starting empty', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-corrupt-backup-'));
  const dataFile = join(tempDirectory, 'leaderboard.json');
  writeFileSync(dataFile, '{broken', 'utf8');
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => 1_723_075_200_000
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  const response = await fetch(`${baseUrl}/api/leaderboard`);
  assert.equal(response.status, 200);
  assert.equal(existsSync(dataFile), false);
  const backups = readdirSync(tempDirectory).filter((name) => name.startsWith('leaderboard.json.corrupt-'));
  assert.deepEqual(backups, ['leaderboard.json.corrupt-1723075200000']);
  assert.equal(readFileSync(join(tempDirectory, backups[0]), 'utf8'), '{broken');
});

test('game server treats malformed URI encoding as a bad request', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-uri-error-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  const response = await fetch(`${baseUrl}/%E0%A4%A`);
  assert.equal(response.status, 400);
});

test('game server serves WAV assets with an audio content type', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-audio-server-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  const response = await fetch(`${baseUrl}/assets/audio/music/anchor-zero.wav`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'audio/wav');
  assert.ok((await response.arrayBuffer()).byteLength > 44);
});

test('shared leaderboard accepts multiple players and survives a server restart', async (t) => {
  assert.equal(existsSync(serverModuleUrl), true, 'server.mjs must provide the shared leaderboard API');
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-leaderboard-'));
  const dataFile = join(tempDirectory, 'leaderboard.json');
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));

  let now = Date.UTC(2026, 7, 8, 0, 0, 0);
  const firstServer = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => now
  });
  const firstUrl = await listen(firstServer);
  t.after(() => firstServer.close());

  const firstEntry = await submitScore(firstUrl, {
    name: '时零',
    score: 1800,
    level: 12,
    mode: 'normal',
    maxCombo: 31,
    perfectDodges: 4,
    build: '末秒炮 / 极限过载 / 31 连击'
  }, () => { now += 20_000; });
  await submitScore(firstUrl, {
    name: '夜航者',
    score: 2600,
    level: 18,
    mode: 'survival',
    maxCombo: 47,
    perfectDodges: 7,
    build: '奇点莲 / 稳态回路 / 隐藏裂变链'
  }, () => { now += 24_000; });

  assert.match(firstEntry.entry.buildCode, /^PRISM-[A-F0-9]{8}$/);
  const shared = await getLeaderboard(firstUrl, 'weekly');
  assert.equal(shared.board, 'weekly');
  assert.match(shared.challenge.id, /^WEEKLY-\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(shared.entries.map((entry) => entry.name), ['时零']);
  assert.deepEqual(shared.entries.map((entry) => entry.score), [1800]);
  assert.deepEqual((await getLeaderboard(firstUrl, 'weekly', { mode: 'survival' })).entries.map((entry) => entry.name), ['夜航者']);

  await close(firstServer);
  const restartedServer = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => now
  });
  const restartedUrl = await listen(restartedServer);
  t.after(() => restartedServer.close());

  const persisted = await getLeaderboard(restartedUrl, 'all_time');
  assert.deepEqual(persisted.entries.map((entry) => entry.name), ['时零']);
  assert.deepEqual((await getLeaderboard(restartedUrl, 'all_time', { mode: 'survival' })).entries.map((entry) => entry.name), ['夜航者']);
});

test('shared leaderboard keeps only the top ten valid scores', async (t) => {
  assert.equal(existsSync(serverModuleUrl), true, 'server.mjs must provide the shared leaderboard API');
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-top-ten-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  let now = Date.UTC(2026, 7, 8, 0, 0, 0);
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => now
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  for (let index = 0; index < 12; index += 1) {
    await submitScore(baseUrl, {
      name: `猎手${index}`,
      score: index * 100,
      level: index + 1,
      mode: 'normal',
      maxCombo: index,
      perfectDodges: 0,
      build: `测试构筑 ${index}`
    }, () => { now += 15_000; });
  }

  const shared = await getLeaderboard(baseUrl, 'all_time');
  assert.equal(shared.entries.length, 10);
  assert.deepEqual(shared.entries.map((entry) => entry.score), [1100, 1000, 900, 800, 700, 600, 500, 400, 300, 200]);
});

test('submission outside the visible top ten returns a null rank', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-rank-null-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  let now = Date.UTC(2026, 7, 8, 0, 0, 0);
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => now
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  for (let index = 0; index < 10; index += 1) {
    await submitScore(baseUrl, scorePayload(`高分${index}`, 10_000 + index), () => { now += 8_000; });
  }
  const result = await submitScore(baseUrl, scorePayload('榜外成绩', 1), () => { now += 8_000; });

  assert.equal(result.rank, null);
});

test('public leaderboard rejects unsigned, premature, and altered submissions but returns an identical retry', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-ticketed-board-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  let now = Date.UTC(2026, 7, 8, 0, 0, 0);
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => now
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  const payload = {
    name: '验收猎手',
    ruleVersion: 'ranked-v2',
    score: 4200,
    level: 8,
    mode: 'normal',
    maxCombo: 18,
    perfectDodges: 2,
    build: '符文投射刃 / 验收构筑'
  };
  const unsigned = await postJson(`${baseUrl}/api/leaderboard`, payload);
  assert.equal(unsigned.status, 409);

  const ticket = await startRun(baseUrl, 'normal', 'device-ticket-test');
  const premature = await postJson(`${baseUrl}/api/leaderboard`, {
    ...payload,
    runId: ticket.runId,
    challengeId: ticket.challengeId
  });
  assert.equal(premature.status, 422);

  now += 10_000;
  const accepted = await postJson(`${baseUrl}/api/leaderboard`, {
    ...payload,
    runId: ticket.runId,
    challengeId: ticket.challengeId
  });
  assert.equal(accepted.status, 201);

  const replay = await postJson(`${baseUrl}/api/leaderboard`, {
    ...payload,
    runId: ticket.runId,
    challengeId: ticket.challengeId
  });
  assert.equal(replay.status, 201);
  const first = await accepted.json();
  const repeated = await replay.json();
  assert.deepEqual(repeated.entry, first.entry);
  assert.equal(repeated.replayed, true);
  const altered = await postJson(`${baseUrl}/api/leaderboard`, {
    ...payload, score: payload.score + 1, runId: ticket.runId, challengeId: ticket.challengeId
  });
  assert.equal(altered.status, 409);
});

test('a failed score write does not consume its ticket or expose a non-durable score', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-score-write-retry-'));
  const dataFile = join(tempDirectory, 'leaderboard.json');
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  let now = Date.UTC(2026, 7, 8);
  const server = createGameServer({ dataFile, now: () => now });
  const baseUrl = await listen(server);
  t.after(() => server.close());
  const ticket = await startRun(baseUrl, 'normal', 'write-retry-score');
  const payload = { ...scorePayload('写入重试', 800), ...ticket };
  now += 20_000;
  mkdirSync(`${dataFile}.tmp`);
  assert.equal((await postJson(`${baseUrl}/api/leaderboard`, payload)).status, 500);
  assert.equal((await getLeaderboard(baseUrl)).entries.length, 0);
  assert.equal(JSON.parse(readFileSync(dataFile, 'utf8')).tickets[0].usedAt, null);
  rmSync(`${dataFile}.tmp`, { recursive: true });
  const retried = await postJson(`${baseUrl}/api/leaderboard`, payload);
  assert.equal(retried.status, 201);
  assert.equal((await getLeaderboard(baseUrl)).entries.length, 1);
  await close(server);
  const restarted = createGameServer({ dataFile, now: () => now });
  const restartedUrl = await listen(restarted);
  t.after(() => restarted.close());
  // New starts must not discard a used ticket's receipt or its rate-limit history.
  await startRun(restartedUrl, 'normal', 'next-player');
  now += 30_000;
  const replay = await postJson(`${restartedUrl}/api/leaderboard`, payload);
  assert.equal(replay.status, 201);
  assert.deepEqual((await replay.json()).entry, (await retried.json()).entry);
});

test('file leaderboard serializes same-ticket submissions and refuses concurrent changes', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-score-race-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  let now = Date.UTC(2026, 7, 8);
  const server = createGameServer({ dataFile: join(tempDirectory, 'leaderboard.json'), now: () => now });
  const baseUrl = await listen(server);
  t.after(() => server.close());
  const ticket = await startRun(baseUrl, 'normal', 'concurrent-score');
  const payload = { ...scorePayload('并发重试', 800), ...ticket };
  now += 20_000;
  const responses = await Promise.all(Array.from({ length: 4 }, () => postJson(`${baseUrl}/api/leaderboard`, payload)));
  assert.deepEqual(responses.map((response) => response.status), [201, 201, 201, 201]);
  const results = await Promise.all(responses.map((response) => response.json()));
  assert.equal(new Set(results.map((result) => result.entry.id)).size, 1);
  assert.equal((await getLeaderboard(baseUrl)).entries.length, 1);
  const next = await startRun(baseUrl, 'normal', 'concurrent-altered');
  now += 20_000;
  const changed = await Promise.all([800, 801].map((score) => postJson(`${baseUrl}/api/leaderboard`, {
    ...scorePayload('修改重试', score), ...next
  })));
  assert.deepEqual(changed.map((response) => response.status).sort(), [201, 409]);
});

test('weekly board rotates while all-time board retains prior challenge scores', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-season-board-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  let now = Date.UTC(2026, 7, 3, 12, 0, 0);
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => now
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());

  await submitScore(baseUrl, scorePayload('上一周', 1600), () => { now += 8_000; });
  now += 7 * 24 * 60 * 60 * 1000;
  await submitScore(baseUrl, scorePayload('本周', 1200), () => { now += 8_000; });

  const weekly = await getLeaderboard(baseUrl, 'weekly');
  const allTime = await getLeaderboard(baseUrl, 'all_time');
  assert.deepEqual(weekly.entries.map((entry) => entry.name), ['本周']);
  assert.deepEqual(allTime.entries.map((entry) => entry.name), ['上一周', '本周']);
});

async function submitScore(baseUrl, payload, advanceClock = () => {}) {
  const ticket = await startRun(baseUrl, payload.mode, `device-${payload.name}`);
  advanceClock();
  const response = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      runId: ticket.runId,
      challengeId: ticket.challengeId,
      ruleVersion: ticket.ruleVersion
    })
  });
  assert.equal(response.status, 201);
  return response.json();
}

async function startRun(baseUrl, mode, deviceId) {
  const response = await startRunResponse(baseUrl, mode, deviceId);
  assert.equal(response.status, 201);
  return response.json();
}

function startRunResponse(baseUrl, mode, deviceId) {
  return fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode, ruleVersion: 'ranked-v2', deviceId })
  });
}

async function postJson(url, payload) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

async function getLeaderboard(baseUrl, board = 'weekly', selection = {}) {
  const response = await fetch(`${baseUrl}/api/leaderboard?${new URLSearchParams({ board, ...selection })}`);
  assert.equal(response.status, 200);
  return response.json();
}

function scorePayload(name, score) {
  return {
    name,
    score,
    level: 5,
    mode: 'normal',
    maxCombo: 12,
    perfectDodges: 1,
    build: `${name}构筑`
  };
}

test('file API preserves legacy scores and tickets without merging them into the current board', async (t) => {
  const { createGameServer } = await import(serverModuleUrl);
  const { getWeeklyChallenge } = await import('../js/shared/leaderboard-rules.js');
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-partitions-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const dataFile = join(tempDirectory, 'leaderboard.json');
  let now = Date.UTC(2026, 8, 6);
  const challengeId = getWeeklyChallenge(now).id;
  const old = { runId: 'old-run', mode: 'normal', challengeId, issuedAt: now - 10000, expiresAt: now + 60000, usedAt: null };
  writeFileSync(dataFile, JSON.stringify({ version: 2, entries: [{ id: 'old-high', ...scorePayload('旧榜高分', 9999), createdAt: now }], tickets: [old] }));
  const server = createGameServer({ dataFile, now: () => now });
  const baseUrl = await listen(server);
  t.after(() => server.close());
  const legacySubmit = await postJson(`${baseUrl}/api/leaderboard`, { ...old, ...scorePayload('旧赛程', 500) });
  assert.equal(legacySubmit.status, 201);
  assert.equal((await legacySubmit.json()).ruleVersion, 'legacy-v1');
  await submitScore(baseUrl, scorePayload('新战役', 100), () => { now += 6000; });
  const current = await getLeaderboard(baseUrl, 'all_time');
  assert.equal(current.mode, 'normal');
  assert.equal(current.ruleVersion, 'ranked-v2');
  assert.deepEqual(current.entries.map((e) => e.name), ['新战役']);
  const legacy = await getLeaderboard(baseUrl, 'all_time', { ruleVersion: 'legacy-v1' });
  assert.deepEqual(legacy.entries.map((e) => e.name), ['旧榜高分', '旧赛程']);
  assert.equal((await postJson(`${baseUrl}/api/runs`, { mode: 'normal' })).status, 400);
  assert.equal((await fetch(`${baseUrl}/api/leaderboard?ruleVersion=unknown`)).status, 400);
  const persisted = JSON.parse(readFileSync(dataFile, 'utf8'));
  assert.ok(persisted.entries.some((e) => e.name === '旧榜高分' && e.ruleVersion === 'legacy-v1'));
});

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}
