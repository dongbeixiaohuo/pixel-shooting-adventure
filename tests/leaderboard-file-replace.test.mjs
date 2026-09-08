import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as server from '../server.mjs';

test('transient busy rename retries the same complete snapshot before replacing the archive', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'prism-rename-retry-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const destination = join(directory, 'leaderboard.json');
  const source = `${destination}.tmp`;
  await writeFile(destination, '{"entries":["old"]}');
  await writeFile(source, '{"entries":["new"]}');
  const sleeps = [];
  const calls = [];
  await server.replaceLeaderboardFile(source, destination, {
    renameFile: async (...paths) => {
      calls.push(paths);
      assert.equal(await readFile(destination, 'utf8'), '{"entries":["old"]}');
      assert.equal(await readFile(source, 'utf8'), '{"entries":["new"]}');
      if (calls.length <= 2) throw Object.assign(new Error('busy'), { code: calls.length === 1 ? 'EPERM' : 'EBUSY' });
      return rename(...paths);
    },
    wait: async (milliseconds) => { sleeps.push(milliseconds); }
  });
  assert.ok(calls.length >= 3);
  assert.ok(calls.every(paths => paths[0] === source && paths[1] === destination));
  assert.deepEqual(sleeps.slice(0, 2), [20, 40]);
  assert.equal(await readFile(destination, 'utf8'), '{"entries":["new"]}');
});

test('persistent rename failure is bounded and preserves both the old archive and complete pending snapshot', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'prism-rename-bound-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const destination = join(directory, 'leaderboard.json');
  const source = `${destination}.tmp`;
  await writeFile(destination, 'old');
  await writeFile(source, 'pending');
  const error = Object.assign(new Error('still busy'), { code: 'EPERM' });
  let attempts = 0;
  const sleeps = [];
  await assert.rejects(() => server.replaceLeaderboardFile(source, destination, {
    renameFile: async () => { attempts += 1; throw error; },
    wait: async (milliseconds) => { sleeps.push(milliseconds); }
  }), error);
  assert.equal(attempts, 6);
  assert.deepEqual(sleeps, [20, 40, 80, 160, 320]);
  assert.equal(await readFile(destination, 'utf8'), 'old');
  assert.equal(await readFile(source, 'utf8'), 'pending');
});

test('missing paths and unrelated I/O errors fail immediately without hidden retries', async () => {
  for (const code of ['ENOENT', 'EIO', 'ENOSPC', 'EISDIR', 'EXDEV', 'EACCES']) {
    const error = Object.assign(new Error(code), { code });
    let attempts = 0;
    let waits = 0;
    await assert.rejects(() => server.replaceLeaderboardFile('source', 'destination', {
      renameFile: async () => { attempts += 1; throw error; },
      wait: async () => { waits += 1; }
    }), error);
    assert.equal(attempts, 1, code);
    assert.equal(waits, 0, code);
  }
});
