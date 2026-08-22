import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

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
        ? { runId: 'run-1', challengeId: 'WEEKLY-2026-08-03', issuedAt: 1000 }
        : options.method === 'POST'
          ? { entry: { ...submitted, buildCode: 'PRISM-ABCD1234' }, entries: [{ ...submitted, buildCode: 'PRISM-ABCD1234' }] }
          : {
              board: 'weekly',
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
  assert.equal(requests[1].url, '/api/leaderboard?board=weekly');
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
