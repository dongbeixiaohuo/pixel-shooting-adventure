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

function createD1Database() {
  const database = new DatabaseSync(':memory:');
  return {
    prepare(sql) {
      return createD1Statement(database, sql);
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

function createD1Statement(database, sql, values = []) {
  return {
    bind(...nextValues) {
      return createD1Statement(database, sql, nextValues);
    },
    async first() {
      return database.prepare(sql).get(...values) ?? null;
    },
    async all() {
      return { results: database.prepare(sql).all(...values) };
    },
    async run() {
      const result = database.prepare(sql).run(...values);
      return { meta: { changes: Number(result.changes) } };
    }
  };
}
