import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverModuleUrl = new URL('../server.mjs', import.meta.url);

test('npm serve starts the shared leaderboard server', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const gitignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');

  assert.equal(packageJson.scripts.serve, 'node server.mjs');
  assert.match(gitignore, /^\.data\/$/m);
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
  assert.deepEqual(shared.entries.map((entry) => entry.name), ['夜航者', '时零']);
  assert.deepEqual(shared.entries.map((entry) => entry.score), [2600, 1800]);

  await close(firstServer);
  const restartedServer = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url)),
    now: () => now
  });
  const restartedUrl = await listen(restartedServer);
  t.after(() => restartedServer.close());

  const persisted = await getLeaderboard(restartedUrl, 'all_time');
  assert.deepEqual(persisted.entries.map((entry) => entry.name), ['夜航者', '时零']);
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

test('public leaderboard rejects unsigned, premature, and replayed submissions', async (t) => {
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
  assert.equal(replay.status, 409);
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
      challengeId: ticket.challengeId
    })
  });
  assert.equal(response.status, 201);
  return response.json();
}

async function startRun(baseUrl, mode, deviceId) {
  const response = await fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode, deviceId })
  });
  assert.equal(response.status, 201);
  return response.json();
}

async function postJson(url, payload) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

async function getLeaderboard(baseUrl, board = 'weekly') {
  const response = await fetch(`${baseUrl}/api/leaderboard?board=${board}`);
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
