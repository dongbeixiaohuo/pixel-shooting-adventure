import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rename, rm, rmdir, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createGameServer } from '../server.mjs';
import { createLeaderboardWorker } from '../worker/index.js';

const fileModule = await import('../server/experience-store.mjs').catch(e => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const d1Module = await import('../worker/experience-store.js').catch(e => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const now = Date.parse('2026-09-08T12:00:00Z');
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const payload = (id = 3, participantId = uuid(1)) => ({ version: 1, participantId, events: [{
  id: uuid(id), visitId: uuid(2), day: '2026-09-08', type: 'ready', data: { ms: 200 }
}] });

async function temporary(t) {
  const directory = await mkdtemp(join(tmpdir(), 'prism-experience-'));
  t.after(async () => {
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + '\\') || resolve(directory).startsWith(resolve(tmpdir()) + '/'));
    assert.ok(directory.includes('prism-experience-'));
    await rm(directory, { recursive: true, force: true });
  });
  return directory;
}

async function serve(t, options = {}) {
  const directory = await temporary(t);
  const server = createGameServer({ rootDir: directory, now: () => now, logger: { error() {} }, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return { directory, base: 'http://127.0.0.1:' + server.address().port };
}

function sqliteAdapter(database) {
  return {
    prepare(sql) {
      return { bind(...args) {
        return { sql, args, all: async () => ({ results: database.prepare(sql).all(...args) }),
          first: async () => database.prepare(sql).get(...args), run: async () => ({ meta: database.prepare(sql).run(...args) }) };
      }, all: async () => ({ results: database.prepare(sql).all() }) };
    },
    async batch(statements) {
      database.exec('BEGIN');
      try {
        const result = statements.map(({ sql, args }) => ({ meta: database.prepare(sql).run(...args) }));
        database.exec('COMMIT'); return result;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }
  };
}

test('both HTTP implementations default disabled without touching analytics or requiring a leaderboard database', async t => {
  const { base, directory } = await serve(t);
  const config = await fetch(base + '/api/experience');
  assert.equal(config.status, 200, 'anonymous metric endpoint must expose its disabled state');
  assert.deepEqual(await config.json(), { enabled: false, version: 1 });
  assert.equal((await fetch(base + '/api/experience', { method: 'POST', body: '{}' })).status, 503);
  assert.deepEqual(await readdir(directory), []);
  const worker = createLeaderboardWorker();
  const response = await worker.fetch(new Request('https://game.test/api/experience'), {});
  assert.deepEqual(await response.json(), { enabled: false, version: 1 });
});

test('availability fails closed when an enabled worker lacks its binding or migration, or a file archive is corrupt', async t => {
  const worker = createLeaderboardWorker({ now: () => now });
  const empty = new DatabaseSync(':memory:'); t.after(() => empty.close());
  for (const env of [{ EXPERIENCE_METRICS_ENABLED: 'true' }, { EXPERIENCE_METRICS_ENABLED: 'true', DB: sqliteAdapter(empty) }]) {
    const response = await worker.fetch(new Request('https://game.test/api/experience'), env);
    assert.deepEqual(await response.json(), { enabled: false, version: 1 });
  }
  const { base, directory } = await serve(t, { experienceEnabled: true });
  await mkdir(join(directory, '.data'));
  await writeFile(join(directory, '.data', 'experience.json'), '{broken');
  assert.deepEqual(await (await fetch(base + '/api/experience')).json(), { enabled: false, version: 1 });
  assert.equal(await readFile(join(directory, '.data', 'experience.json'), 'utf8'), '{broken');
});

test('file HTTP acceptance is private, strict and idempotent; GET never reveals event records', async t => {
  const { base, directory } = await serve(t, { experienceEnabled: true });
  const send = (body, headers = { 'content-type': 'application/json' }) => fetch(base + '/api/experience', {
    method: 'POST', headers, body: JSON.stringify(body)
  });
  const original = payload();
  assert.equal((await send(original, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await send(original, { 'content-type': 'application/json', origin: 'https://evil.test' })).status, 403);
  assert.equal((await send({ ...original, name: 'private name' })).status, 400);
  const first = await send(original); assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { accepted: [uuid(3)] });
  assert.equal((await send(original)).status, 200);
  assert.equal((await send({ ...original, participantId: uuid(99) })).status, 409);
  const altered = structuredClone(original); altered.events[0].data.ms = 201;
  assert.equal((await send(altered)).status, 409);
  const disk = JSON.parse(await readFile(join(directory, '.data', 'experience.json'), 'utf8'));
  assert.equal(disk.rows.length, 1);
  assert.equal(disk.rows[0].participantId, uuid(1));
  assert.deepEqual(await (await fetch(base + '/api/experience')).json(), { enabled: true, version: 1 });
  assert.equal((await fetch(base + '/.data/experience.json')).status, 404);
});

test('file storage fails closed on corrupt data and recovers after an explicit repair', async t => {
  assert.equal(typeof fileModule.FileExperienceStore, 'function');
  const directory = await temporary(t), path = join(directory, 'metrics.json');
  await writeFile(path, '{corrupt');
  const store = new fileModule.FileExperienceStore(path, { now: () => now });
  await assert.rejects(store.accept(payload()));
  assert.equal(await readFile(path, 'utf8'), '{corrupt');
  await writeFile(path, '{"version":1,"rows":[]}');
  assert.deepEqual(await store.accept(payload()), { accepted: [uuid(3)] });
});

test('file persistence failure leaves the old batch intact and does not poison the write queue', async t => {
  assert.equal(typeof fileModule.FileExperienceStore, 'function');
  const directory = await temporary(t), path = join(directory, 'metrics.json'), backup = join(directory, 'preserved.json');
  const store = new fileModule.FileExperienceStore(path, { now: () => now });
  await store.accept(payload());
  await rename(path, backup); await mkdir(path);
  await assert.rejects(store.accept(payload(4)));
  await rmdir(path); await rename(backup, path);
  await store.accept(payload(4));
  assert.equal(JSON.parse(await readFile(path, 'utf8')).rows.length, 2);
});

test('file capacity and per-participant limits do not reject harmless replay or partially save a failed batch', async t => {
  assert.equal(typeof fileModule.FileExperienceStore, 'function');
  const directory = await temporary(t), path = join(directory, 'metrics.json');
  const store = new fileModule.FileExperienceStore(path, { now: () => now, maxPerParticipant: 2, maxEvents: 3 });
  await store.accept(payload());
  const batch = payload(4); batch.events.push(payload(5).events[0]);
  await assert.rejects(store.accept(batch), { statusCode: 429 });
  assert.equal(JSON.parse(await readFile(path, 'utf8')).rows.length, 1);
  await store.accept(payload()); await store.accept(payload(4));
  await store.accept(payload(6, uuid(9)));
  await assert.rejects(store.accept(payload(7, uuid(10))), { statusCode: 429 });
});

test('real SQLite executes the new migration and D1 acceptance preserves atomic deduplication and capacity', async t => {
  assert.equal(typeof d1Module.D1ExperienceStore, 'function');
  const database = new DatabaseSync(':memory:'); t.after(() => database.close());
  const sqlFiles = (await readdir(new URL('../drizzle/', import.meta.url))).filter(f => f.endsWith('.sql')).sort();
  for (const file of sqlFiles) database.exec(await readFile(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
  const store = new d1Module.D1ExperienceStore(sqliteAdapter(database), { now: () => now, maxPerParticipant: 2, maxEvents: 3 });
  await store.accept(payload()); await store.accept(payload());
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM experience_events').get().n, 1);
  const conflict = payload(4); conflict.events.push({ ...payload().events[0], data: { ms: 999 } });
  await assert.rejects(store.accept(conflict), { statusCode: 409 });
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM experience_events').get().n, 1);
  const full = payload(4); full.events.push(payload(5).events[0]);
  await assert.rejects(store.accept(full), { statusCode: 429 });
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM experience_events').get().n, 1);
  await store.accept(payload(4)); await store.accept(payload(6, uuid(9)));
  await assert.rejects(store.accept(payload(7, uuid(10))), { statusCode: 429 });
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM experience_events').get().n, 3);
  const worker = createLeaderboardWorker({ now: () => now });
  const response = await worker.fetch(new Request('https://game.test/api/experience', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload())
  }), { EXPERIENCE_METRICS_ENABLED: 'true', DB: sqliteAdapter(database) });
  assert.equal(response.status, 200);
});
