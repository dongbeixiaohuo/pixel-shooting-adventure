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

  const firstServer = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url))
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
  });
  await submitScore(firstUrl, {
    name: '夜航者',
    score: 2600,
    level: 18,
    mode: 'survival',
    maxCombo: 47,
    perfectDodges: 7,
    build: '奇点莲 / 稳态回路 / 隐藏裂变链'
  });

  assert.match(firstEntry.entry.buildCode, /^PRISM-[A-F0-9]{8}$/);
  const shared = await getLeaderboard(firstUrl);
  assert.deepEqual(shared.entries.map((entry) => entry.name), ['夜航者', '时零']);
  assert.deepEqual(shared.entries.map((entry) => entry.score), [2600, 1800]);

  await close(firstServer);
  const restartedServer = createGameServer({
    dataFile,
    rootDir: fileURLToPath(new URL('..', import.meta.url))
  });
  const restartedUrl = await listen(restartedServer);
  t.after(() => restartedServer.close());

  const persisted = await getLeaderboard(restartedUrl);
  assert.deepEqual(persisted.entries.map((entry) => entry.name), ['夜航者', '时零']);
});

test('shared leaderboard keeps only the top ten valid scores', async (t) => {
  assert.equal(existsSync(serverModuleUrl), true, 'server.mjs must provide the shared leaderboard API');
  const { createGameServer } = await import(serverModuleUrl);
  const tempDirectory = mkdtempSync(join(tmpdir(), 'prism-top-ten-'));
  t.after(() => rmSync(tempDirectory, { recursive: true, force: true }));
  const server = createGameServer({
    dataFile: join(tempDirectory, 'leaderboard.json'),
    rootDir: fileURLToPath(new URL('..', import.meta.url))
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
    });
  }

  const shared = await getLeaderboard(baseUrl);
  assert.equal(shared.entries.length, 10);
  assert.deepEqual(shared.entries.map((entry) => entry.score), [1100, 1000, 900, 800, 700, 600, 500, 400, 300, 200]);
});

async function submitScore(baseUrl, payload) {
  const response = await fetch(`${baseUrl}/api/leaderboard`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  assert.equal(response.status, 201);
  return response.json();
}

async function getLeaderboard(baseUrl) {
  const response = await fetch(`${baseUrl}/api/leaderboard`);
  assert.equal(response.status, 200);
  return response.json();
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
