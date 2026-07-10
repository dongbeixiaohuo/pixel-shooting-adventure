import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const clientModuleUrl = new URL('../js/game/leaderboard-client.js', import.meta.url);

test('leaderboard client loads and submits shared scores through the API', async () => {
  assert.equal(existsSync(clientModuleUrl), true, 'leaderboard-client.js must connect the browser to the shared API');
  const { LeaderboardClient } = await import(clientModuleUrl);
  const requests = [];
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options });
    const submitted = options.body ? JSON.parse(options.body) : null;
    return {
      ok: true,
      json: async () => options.method === 'POST'
        ? { entry: { ...submitted, buildCode: 'PRISM-ABCD1234' }, entries: [{ ...submitted, buildCode: 'PRISM-ABCD1234' }] }
        : { entries: [{ name: '夜航者', score: 2600, buildCode: 'PRISM-1122AABB' }] }
    };
  };
  const client = new LeaderboardClient({ fetchImpl });

  const loaded = await client.load();
  const submitted = await client.submit({ name: '时零', score: 1800, build: '末秒炮' });

  assert.equal(requests[0].url, '/api/leaderboard');
  assert.equal(requests[1].options.method, 'POST');
  assert.equal(loaded[0].name, '夜航者');
  assert.equal(submitted.entry.buildCode, 'PRISM-ABCD1234');
});
