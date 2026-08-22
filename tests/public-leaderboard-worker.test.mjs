import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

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
  const ticket = await firstStore.start({ mode: 'survival', deviceId: 'device-public-1' });
  now += 80_000;
  const submitted = await firstStore.submit(scorePayload(ticket, {
    name: '周榜猎手',
    score: 4800,
    level: 12,
    maxCombo: 66,
    mode: 'survival'
  }));

  assert.equal(submitted.rank, 1);
  assert.equal((await makeStore().list('weekly'))[0].name, '周榜猎手');
  assert.equal((await makeStore().list('all_time'))[0].score, 4800);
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
  const ticket = await store.start({ mode: 'normal', deviceId: 'device-atomic-1' });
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
    body: JSON.stringify({ mode: 'normal', deviceId: 'same-origin-worker-device' })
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
      body: JSON.stringify({ mode: 'normal', deviceId: `rotating-worker-device-${index}` })
    }), env);
    assert.equal(response.status, 201, `ticket ${index + 1}`);
  }
  const blocked = await worker.fetch(new Request('https://game.test/api/runs', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': '203.0.113.24'
    },
    body: JSON.stringify({ mode: 'normal', deviceId: 'rotating-worker-device-blocked' })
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
    const ticket = await store.start({ mode: 'normal', deviceId: `rank-device-${index}` });
    now += 20_000;
    await store.submit(scorePayload(ticket, { score: 10_000 + index, level: 5 }));
  }
  const lowTicket = await store.start({ mode: 'normal', deviceId: 'rank-device-low' });
  now += 20_000;
  const result = await store.submit(scorePayload(lowTicket, { score: 1, level: 1 }));

  assert.equal(result.rank, null);
});

function scorePayload(ticket, overrides = {}) {
  return {
    runId: ticket.runId,
    challengeId: ticket.challengeId,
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

function jsonRequest(path, body) {
  return new Request(`https://game.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

function createD1Database(options = {}) {
  const database = new DatabaseSync(':memory:');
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
        for (const statement of statements) results.push(await statement.run());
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
      hooks.beforeRun?.(sql);
      const result = database.prepare(sql).run(...values);
      return { meta: { changes: Number(result.changes) } };
    }
  };
}
