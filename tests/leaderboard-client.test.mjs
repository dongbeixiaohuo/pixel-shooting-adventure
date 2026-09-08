import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';

const clientModuleUrl = new URL('../js/game/leaderboard-client.js', import.meta.url);

test('leaderboard client starts a ticketed run, loads boards, and submits one proved score', async () => {
  assert.equal(existsSync(clientModuleUrl), true, 'leaderboard-client.js must connect the browser to the shared API');
  const { LeaderboardClient } = await import(clientModuleUrl);
  const requests = [];
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options });
    const submitted = options.body ? JSON.parse(options.body) : null;
    return {
      ok: true,
      json: async () => url === '/api/runs'
        ? { runId: 'run-1', challengeId: 'WEEKLY-2026-08-03', issuedAt: 1000, mode: 'normal', ruleVersion: 'ranked-v2' }
        : options.method === 'POST'
          ? { entry: { ...submitted, buildCode: 'PRISM-ABCD1234' }, entries: [{ ...submitted, buildCode: 'PRISM-ABCD1234' }] }
          : {
              board: 'weekly',
              mode: 'normal', ruleVersion: 'ranked-v2',
              challenge: { id: 'WEEKLY-2026-08-03', title: '连击猎场' },
              entries: [{ name: '夜航者', score: 2600, buildCode: 'PRISM-1122AABB' }]
            }
    };
  };
  const client = new LeaderboardClient({ fetchImpl });

  const run = await client.startRun({ mode: 'normal', deviceId: 'device-a' });
  const loaded = await client.load('weekly');
  const submitted = await client.submit({
    runId: run.runId,
    challengeId: run.challengeId,
    name: '时零',
    score: 1800,
    build: '末秒炮'
  });

  assert.equal(requests[0].url, '/api/runs');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[1].url, '/api/leaderboard?board=weekly&mode=normal&ruleVersion=ranked-v2');
  assert.equal(requests[2].options.method, 'POST');
  assert.equal(loaded.entries[0].name, '夜航者');
  assert.equal(loaded.challenge.title, '连击猎场');
  assert.equal(submitted.entry.buildCode, 'PRISM-ABCD1234');
});

test('leaderboard client aborts a stalled request after its timeout', async () => {
  const { LeaderboardClient } = await import(clientModuleUrl);
  const client = new LeaderboardClient({
    timeoutMs: 10,
    fetchImpl: (_url, options = {}) => new Promise((_resolve, reject) => {
      if (!options.signal) {
        reject(new Error('missing abort signal'));
        return;
      }
      options.signal.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      }, { once: true });
    })
  });

  await assert.rejects(() => client.load(), (error) => error.name === 'AbortError');
});

test('leaderboard timeout includes a slowly delivered JSON response body', async (t) => {
  const { LeaderboardClient } = await import(clientModuleUrl);
  const timers = new Set();
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.write('{"entries":');
    const timer = setTimeout(() => { response.end('[]}'); timers.delete(timer); }, 180);
    timers.add(timer);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    for (const timer of timers) clearTimeout(timer);
    server.closeAllConnections();
    server.close();
  });
  const client = new LeaderboardClient({
    endpoint: `http://127.0.0.1:${server.address().port}/api/leaderboard`,
    timeoutMs: 60
  });
  await assert.rejects(() => client.load(), (error) => error.name === 'AbortError');
});

test('malformed JSON fails immediately without poisoning the next request', async () => {
  const { LeaderboardClient } = await import(clientModuleUrl);
  let attempt = 0;
  const client = new LeaderboardClient({ fetchImpl: async () => new Response(
    ++attempt === 1 ? '{bad' : '{"entries":[],"board":"weekly","mode":"normal","ruleVersion":"ranked-v2"}', { status: 200 }
  ) });
  await assert.rejects(() => client.load(), SyntaxError);
  assert.deepEqual((await client.load()).entries, []);
});

test('HTTP status is available for distinguishing a retryable outage from an expired ticket', async () => {
  const { LeaderboardClient } = await import(clientModuleUrl);
  for (const status of [409, 410, 422, 429, 500]) {
    const client = new LeaderboardClient({ fetchImpl: async () => new Response('{}', { status }) });
    await assert.rejects(() => client.submit({}), (error) => error.statusCode === status);
  }
});

test('a successful HTTP response without this run receipt is not treated as a saved score', async () => {
  const { LeaderboardClient } = await import(clientModuleUrl);
  for (const payload of [{}, { entry: { runId: 'other-run' }, entries: [] }]) {
    const client = new LeaderboardClient({ fetchImpl: async () => Response.json(payload) });
    await assert.rejects(() => client.submit({ runId: 'expected-run' }), /receipt/i);
  }
});
