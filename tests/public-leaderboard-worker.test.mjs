import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

import { D1LeaderboardStore, createLeaderboardWorker } from '../worker/index.js';

test('D1 public leaderboard persists tickets scores weekly rank and all-time rank', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12, 0, 0);
  let id = 0;
  const makeStore = () => new D1LeaderboardStore(database, {
    now: () => now,
    createId: () => `public-${++id}`
  });
  const firstStore = makeStore();
  const ticket = await firstStore.start({ mode: 'survival', ruleVersion: 'ranked-v2', deviceId: 'device-public-1' });
  now += 80_000;
  const submitted = await firstStore.submit(scorePayload(ticket, {
    name: '周榜猎手',
    score: 4800,
    level: 12,
    maxCombo: 66,
    mode: 'survival'
  }));

  assert.equal(submitted.rank, 1);
  assert.equal((await makeStore().list('weekly', { mode: 'survival' }))[0].name, '周榜猎手');
  assert.equal((await makeStore().list('all_time', { mode: 'survival' }))[0].score, 4800);
  await assert.rejects(
    () => makeStore().submit(scorePayload(ticket, { mode: 'survival' })),
    (error) => error.statusCode === 409
  );
});

test('worker routes public API requests and leaves static files to the asset binding', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12, 0, 0);
  let id = 0;
  const worker = createLeaderboardWorker({
    now: () => now,
    createId: () => `route-${++id}`
  });
  const env = {
    DB: database,
    ASSETS: { fetch: async () => new Response('<main>game</main>', { status: 200 }) }
  };
  const ticketResponse = await worker.fetch(jsonRequest('/api/runs', {
    mode: 'normal',
    deviceId: 'device-route-1'
  }), env);
  const ticket = await ticketResponse.json();
  now += 20_000;
  const submitResponse = await worker.fetch(jsonRequest('/api/leaderboard', scorePayload(ticket, {
    score: 1400,
    level: 4
  })), env);
  const boardResponse = await worker.fetch(new Request('https://game.test/api/leaderboard?board=all_time'), env);
  const healthResponse = await worker.fetch(new Request('https://game.test/api/health'), env);
  const staticResponse = await worker.fetch(new Request('https://game.test/'), env);

  assert.equal(ticketResponse.status, 201);
  assert.equal(submitResponse.status, 201);
  assert.equal((await boardResponse.json()).entries.length, 1);
  assert.deepEqual(await healthResponse.json(), { ok: true, leaderboard: 'ticketed', storage: 'd1' });
  assert.equal(await staticResponse.text(), '<main>game</main>');
});

test('D1 submission rolls back the ticket claim when entry insertion fails', async () => {
  const database = createD1Database({ entryInsertFailures: 1 });
  let now = Date.UTC(2026, 7, 4, 12, 0, 0);
  let id = 0;
  const store = new D1LeaderboardStore(database, {
    now: () => now,
    createId: () => `atomic-${++id}`
  });
  const ticket = await store.start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'device-atomic-1' });
  now += 20_000;
  const payload = scorePayload(ticket, { score: 1200, level: 4 });

  await assert.rejects(() => store.submit(payload), /injected entry insert failure/);
  const retried = await store.submit(payload);

  assert.equal(retried.rank, 1);
  assert.equal((await store.list('all_time'))[0].runId, ticket.runId);
});

test('worker accepts only same-origin JSON posts', async () => {
  const worker = createLeaderboardWorker({
    now: () => Date.UTC(2026, 7, 4, 12, 0, 0),
    createId: () => 'request-validation-ticket'
  });
  const env = {
    DB: createD1Database(),
    ASSETS: { fetch: async () => new Response('asset') }
  };

  const textPlain = await worker.fetch(new Request('https://game.test/api/runs', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ mode: 'normal', deviceId: 'plain-worker-device' })
  }), env);
  assert.equal(textPlain.status, 415);

  const foreignOrigin = await worker.fetch(new Request('https://game.test/api/runs', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://attacker.example'
    },
    body: JSON.stringify({ mode: 'normal', deviceId: 'foreign-worker-device' })
  }), env);
  assert.equal(foreignOrigin.status, 403);

  const sameOrigin = await worker.fetch(new Request('https://game.test/api/runs', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://game.test'
    },
    body: JSON.stringify({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'same-origin-worker-device' })
  }), env);
  assert.equal(sameOrigin.status, 201);
});

test('worker rate limits ticket creation across changing device ids from one IP', async () => {
  let id = 0;
  const worker = createLeaderboardWorker({
    now: () => Date.UTC(2026, 7, 4, 12, 0, 0),
    createId: () => `ip-ticket-${++id}`
  });
  const env = {
    DB: createD1Database(),
    ASSETS: { fetch: async () => new Response('asset') }
  };

  for (let index = 0; index < 60; index += 1) {
    const response = await worker.fetch(new Request('https://game.test/api/runs', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.24'
      },
      body: JSON.stringify({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: `rotating-worker-device-${index}` })
    }), env);
    assert.equal(response.status, 201, `ticket ${index + 1}`);
  }
  const blocked = await worker.fetch(new Request('https://game.test/api/runs', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': '203.0.113.24'
    },
    body: JSON.stringify({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'rotating-worker-device-blocked' })
  }), env);

  assert.equal(blocked.status, 429);
});

test('D1 submission outside the visible top ten returns a null rank', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12, 0, 0);
  let id = 0;
  const store = new D1LeaderboardStore(database, {
    now: () => now,
    createId: () => `rank-${++id}`
  });

  for (let index = 0; index < 10; index += 1) {
    const ticket = await store.start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: `rank-device-${index}` });
    now += 20_000;
    await store.submit(scorePayload(ticket, { score: 10_000 + index, level: 5 }));
  }
  const lowTicket = await store.start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'rank-device-low' });
  now += 20_000;
  const result = await store.submit(scorePayload(lowTicket, { score: 1, level: 1 }));

  assert.equal(result.rank, null);
});

test('D1 returns an immutable receipt after a new start and rejects modified retry fields', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12);
  let id = 0;
  const makeStore = () => new D1LeaderboardStore(database, { now: () => now, createId: () => `receipt-${++id}` });
  const ticket = await makeStore().start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'receipt-device' });
  now += 20_000;
  const payload = scorePayload(ticket);
  const first = await makeStore().submit(payload);
  await makeStore().start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'other-device' });
  now += 15_000;
  const replay = await makeStore().submit(payload);
  assert.deepEqual(replay.entry, first.entry);
  assert.equal(replay.replayed, true);
  for (const changed of [
    { score: 1000 }, { maxCombo: 9 }, { name: '重试时改名' }, { build: '另一把武器' },
    { perfectDodges: 2 }, { outcome: 'campaign_victory' }, { mode: 'survival' }, { challengeId: 'another-week' }
  ]) {
    await assert.rejects(() => makeStore().submit({ ...payload, ...changed }), (error) => error.statusCode === 409);
  }
  now = ticket.expiresAt + 1;
  await assert.rejects(() => makeStore().submit(payload), (error) => error.statusCode === 410);
});

test('D1 receipts survive removal from the bounded score archive', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12);
  let id = 0;
  const store = new D1LeaderboardStore(database, { now: () => now, createId: () => `archive-${++id}` });
  const ticket = await store.start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'archived-device' });
  now += 20_000;
  const payload = scorePayload(ticket);
  const first = await store.submit(payload);
  // Exercise the archive-deletion boundary without issuing hundreds of fake runs.
  await database.prepare('DELETE FROM leaderboard_entries WHERE run_id = ?').bind(ticket.runId).run();
  const repeated = await store.submit(payload);
  assert.deepEqual(repeated.entry, first.entry);
  assert.equal(repeated.rank, null);
  assert.equal((await store.list('all_time')).length, 0);
});

test('D1 concurrent retries commit one score', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12);
  let id = 0;
  const makeStore = () => new D1LeaderboardStore(database, { now: () => now, createId: () => `race-${++id}` });
  const ticket = await makeStore().start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'race-device' });
  now += 20_000;
  const payload = scorePayload(ticket);
  const results = await Promise.all(Array.from({ length: 4 }, () => makeStore().submit(payload)));
  assert.equal(new Set(results.map((result) => result.entry.id)).size, 1);
  assert.equal((await makeStore().list('all_time')).length, 1);
  const next = await makeStore().start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'changed-race' });
  now += 20_000;
  const changed = await Promise.allSettled([900, 901].map((score) => makeStore().submit(scorePayload(next, { score }))));
  assert.equal(changed.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(changed.find((result) => result.status === 'rejected').reason.statusCode, 409);
});

test('D1 recovers a committed receipt if the batch acknowledgement is lost', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12);
  let id = 0;
  const store = new D1LeaderboardStore(database, { now: () => now, createId: () => `ack-${++id}` });
  const ticket = await store.start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'ack-device' });
  now += 20_000;
  const batch = database.batch.bind(database);
  database.batch = async (statements) => {
    await batch(statements);
    database.batch = batch;
    throw new Error('lost acknowledgement after commit');
  };
  const result = await store.submit(scorePayload(ticket));
  assert.equal(result.replayed, true);
  assert.equal((await store.list('all_time')).length, 1);
  assert.equal((await store.submit(scorePayload(ticket))).entry.id, result.entry.id);
});

test('Worker checks schema readiness without creating or changing tables during requests', async () => {
  const database = createD1Database({ migrate: false });
  const store = new D1LeaderboardStore(database);
  await assert.rejects(() => store.list(), (error) => error.statusCode === 503);
  const tables = await database.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all();
  assert.equal(tables.results.length, 0);
});

test('existing used tickets without a receipt cannot be rewritten', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 7, 4, 12);
  const store = new D1LeaderboardStore(database, { now: () => now, createId: () => 'legacy-ticket' });
  const ticket = await store.start({ mode: 'normal', ruleVersion: 'ranked-v2', deviceId: 'legacy-device' });
  now += 20_000;
  await database.prepare('UPDATE run_tickets SET used_at = ? WHERE run_id = ?').bind(now, ticket.runId).run();
  await assert.rejects(() => store.submit(scorePayload(ticket)), (error) => error.statusCode === 409);
  assert.equal((await store.list('all_time')).length, 0);
});

function scorePayload(ticket, overrides = {}) {
  return {
    runId: ticket.runId,
    challengeId: ticket.challengeId,
    ruleVersion: ticket.ruleVersion,
    name: '公开猎手',
    build: '符文投射刃 / 生命协议',
    score: 900,
    level: 3,
    mode: 'normal',
    maxCombo: 8,
    perfectDodges: 1,
    outcome: 'gameover',
    ...overrides
  };
}

test('D1 APIs keep modes and legacy records separate, including completion of old outstanding tickets', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 8, 6);
  let id = 0;
  const store = new D1LeaderboardStore(database, { now: () => now, createId: () => `partition-${++id}` });
  await database.prepare('INSERT INTO run_tickets (run_id,mode,device_id,challenge_id,issued_at,expires_at) VALUES (?,?,?,?,?,?)')
    .bind('old-run', 'normal', 'old-device', store.getChallenge().id, now - 10000, now + 10000).run();
  const oldTicket = { runId: 'old-run', challengeId: store.getChallenge().id };
  const oldScore = await store.submit(scorePayload(oldTicket, { score: 9999 }));
  assert.equal(oldScore.ruleVersion, 'legacy-v1');
  assert.equal((await store.submit(scorePayload(oldTicket, { score: 9999 }))).replayed, true);
  for (const mode of ['normal', 'survival']) {
    const ticket = await store.start({ mode, ruleVersion: 'ranked-v2', deviceId: `version-${mode}` });
    assert.equal(ticket.mode, mode);
    now += 4000;
    const result = await store.submit(scorePayload(ticket, { mode, score: 100 }));
    assert.equal(result.rank, 1);
    assert.equal(result.entries.length, 1);
  }
  assert.equal((await store.list('all_time')).length, 1);
  assert.equal((await store.list('all_time', { mode: 'survival' })).length, 1);
  assert.equal((await store.list('all_time', { ruleVersion: 'legacy-v1' }))[0].score, 9999);
  const worker = createLeaderboardWorker({ now: () => now });
  const response = await worker.fetch(new Request('https://game.test/api/leaderboard?board=all_time&mode=normal&ruleVersion=legacy-v1'), { DB: database });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.mode, 'normal');
  assert.equal(body.ruleVersion, 'legacy-v1');
  assert.equal(body.entries[0].runId, 'old-run');
  const invalid = await worker.fetch(new Request('https://game.test/api/leaderboard?mode=quick'), { DB: database });
  assert.equal(invalid.status, 400);
  const oldClient = await worker.fetch(new Request('https://game.test/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"mode":"normal"}' }), { DB: database });
  assert.equal(oldClient.status, 400);
});

test('D1 archive pruning is scoped to the submitted mode and version', async () => {
  const database = createD1Database();
  let now = Date.UTC(2026, 8, 6);
  let id = 0;
  const store = new D1LeaderboardStore(database, { now: () => now, createId: () => `prune-${++id}` });
  const seed = (key, mode, version, score) => database.prepare(`INSERT INTO leaderboard_entries (
    id,run_id,challenge_id,name,build,score,level,mode,max_combo,perfect_dodges,outcome,duration_ms,rank_score,build_code,created_at,rule_version
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(key,key,store.getChallenge().id,'synthetic','fixture',score,3,mode,1,0,'gameover',4000,score,'PRISM-12345678',now,version);
  await database.batch([
    ...Array.from({ length: 501 }, (_, i) => seed(`filled-${i}`, 'normal', 'ranked-v2', 1000 + i)),
    seed('legacy-low', 'normal', 'legacy-v1', 1), seed('survival-low', 'survival', 'ranked-v2', 1)
  ]);
  const ticket = await store.start({ mode: 'normal', ruleVersion: 'ranked-v2' });
  now += 4000;
  await store.submit(scorePayload(ticket));
  const rows = await database.prepare('SELECT mode,rule_version,COUNT(*) AS count FROM leaderboard_entries GROUP BY mode,rule_version').all();
  assert.equal(rows.results.find((r) => r.mode === 'normal' && r.rule_version === 'ranked-v2').count, 500);
  assert.equal(rows.results.find((r) => r.rule_version === 'legacy-v1').count, 1);
  assert.equal(rows.results.find((r) => r.mode === 'survival').count, 1);
});

function jsonRequest(path, body) {
  return new Request(`https://game.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ruleVersion: 'ranked-v2', ...body })
  });
}

function createD1Database(options = {}) {
  const database = new DatabaseSync(':memory:');
  if (options.migrate !== false) {
    const migrations = new URL('../drizzle/', import.meta.url);
    for (const file of readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort()) {
      database.exec(readFileSync(new URL(file, migrations), 'utf8'));
    }
  }
  let entryInsertFailures = options.entryInsertFailures ?? 0;
  const hooks = {
    beforeRun(sql) {
      if (entryInsertFailures > 0 && /^\s*INSERT INTO leaderboard_entries/.test(sql)) {
        entryInsertFailures -= 1;
        throw new Error('injected entry insert failure');
      }
    }
  };
  return {
    prepare(sql) {
      return createD1Statement(database, sql, [], hooks);
    },
    async batch(statements) {
      database.exec('BEGIN');
      try {
        const results = [];
        // D1 batches are atomic and isolated; no await may expose a partial
        // SQLite transaction to another simulated request.
        for (const statement of statements) results.push(statement.runSync());
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

function createD1Statement(database, sql, values = [], hooks = {}) {
  return {
    bind(...nextValues) {
      return createD1Statement(database, sql, nextValues, hooks);
    },
    async first() {
      return database.prepare(sql).get(...values) ?? null;
    },
    async all() {
      return { results: database.prepare(sql).all(...values) };
    },
    async run() {
      return this.runSync();
    },
    runSync() {
      hooks.beforeRun?.(sql);
      const result = database.prepare(sql).run(...values);
      return { meta: { changes: Number(result.changes) } };
    }
  };
}
