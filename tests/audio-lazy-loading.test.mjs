import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { WebAudioAssetPlayer } from '../js/game/audio-system.js';

function makeAudio(fetchOverride, options = {}) {
  const requests = [];
  const manifest = { cues: Object.fromEntries(['shot', 'hit', 'clear', 'boss', 'music:one', 'music:two'].map((key) => [key, { path: `${key}.wav`, bus: key.startsWith('music:') ? 'music' : 'weapon' }])) };
  const context = {
    currentTime: 0, resume() {}, destination: {},
    decodeAudioData: async (buffer) => buffer,
    createGain: () => ({ gain: { value: 1 }, connect() {} }),
    createBufferSource: () => ({ playbackRate: {}, connect() {}, start() {}, stop() {} })
  };
  const player = new WebAudioAssetPlayer({ contextFactory: () => context,
    fetchFn: async (url, init) => {
      requests.push(url);
      if (url.endsWith('manifest.json')) return { ok: true, json: async () => manifest };
      if (fetchOverride) return fetchOverride(url, init);
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) };
    }, ...options
  });
  return { player, requests, context };
}

test('activation loads only the manifest; the first cue uses fallback while loading', async () => {
  const { player, requests } = makeAudio();
  player.activate();
  await player.loadPromise;
  assert.deepEqual(requests, ['assets/audio/manifest.json']);
  assert.equal(player.play('shot'), false);
  await player.ensureCue('shot');
  assert.equal(player.play('shot'), true);
  assert.deepEqual(requests, ['assets/audio/manifest.json', 'assets/audio/shot.wav']);
});

test('cue fetching is deduplicated and at most three samples load/decode together', async () => {
  const releases = [];
  let active = 0;
  let peak = 0;
  const { player, requests } = makeAudio(() => new Promise((resolve) => {
    active += 1;
    peak = Math.max(peak, active);
    releases.push(() => { active -= 1; resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }); });
  }));
  player.activate();
  await player.loadPromise;
  const pending = ['shot', 'hit', 'clear', 'boss'].map((key) => player.ensureCue(key));
  const sameShot = player.ensureCue('shot');
  await new Promise(setImmediate);
  assert.equal(peak, 3);
  assert.equal(requests.filter((url) => url.endsWith('shot.wav')).length, 1);
  releases.splice(0).forEach((release) => release());
  await new Promise(setImmediate);
  releases.splice(0).forEach((release) => release());
  await Promise.all([...pending, sameShot]);
  assert.equal(player.buffers.size, 4);
  assert.equal(peak, 3);
});

test('a failed cue retries after backoff and does not poison later requests', async () => {
  let now = 0;
  let fail = true;
  const { player, requests } = makeAudio(async () => {
    if (fail) throw new Error('offline');
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) };
  }, { clock: () => now });
  player.activate();
  await player.loadPromise;
  assert.equal(await player.ensureCue('shot'), false);
  assert.equal(await player.ensureCue('shot'), false);
  assert.equal(requests.length, 2);
  now = 6000;
  fail = false;
  assert.equal(await player.ensureCue('shot'), true);
  assert.equal(await player.ensureCue('hit'), true);
});

test('late music loading starts only the latest scene and never starts while muted', async () => {
  const releases = new Map();
  const { player } = makeAudio((url) => new Promise((resolve) => {
    releases.set(url, () => resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }));
  }));
  player.activate();
  await player.loadPromise;
  player.setMusic('music:one');
  const one = player.ensureCue('music:one');
  await new Promise(setImmediate);
  player.setMusic('music:two');
  const two = player.ensureCue('music:two');
  await new Promise(setImmediate);
  releases.get('assets/audio/music:one.wav')();
  await one;
  assert.equal(player.musicVoice, null);
  player.setMusicEnabled(false);
  releases.get('assets/audio/music:two.wav')();
  await two;
  assert.equal(player.musicVoice, null);
  assert.equal(player.buffers.has('music:two'), false, 'a canceled response must not begin decoding or populate the cache');
  player.setMusicEnabled(true);
  const retry = player.ensureCue('music:two');
  await new Promise(setImmediate);
  releases.get('assets/audio/music:two.wav')();
  assert.equal(await retry, true);
  assert.equal(player.musicVoice.key, 'music:two');
});

test('a music selection replaced before manifest completion never starts its obsolete download', async () => {
  const { player, requests } = makeAudio();
  player.activate();
  player.setMusic('music:one');
  const old = player.ensureCue('music:one');
  player.setMusic('music:two');
  assert.equal(await player.ensureCue('music:two'), true);
  assert.equal(await old, false);
  assert.equal(requests.includes('assets/audio/music:one.wav'), false);
  assert.equal(player.musicVoice.key, 'music:two');
});

test('obsolete queued music is discarded without canceling sound effects or exceeding the load limit', async () => {
  const releases = [];
  let active = 0;
  let peak = 0;
  const { player, requests } = makeAudio(() => new Promise((resolve) => {
    active += 1;
    peak = Math.max(peak, active);
    releases.push(() => { active -= 1; resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }); });
  }));
  player.activate();
  await player.loadPromise;
  const sounds = ['shot', 'hit', 'clear'].map((key) => player.ensureCue(key));
  await new Promise(setImmediate);
  player.setMusic('music:one');
  const old = player.ensureCue('music:one');
  await new Promise(setImmediate);
  player.setMusic('music:two');
  const current = player.ensureCue('music:two');
  releases.splice(0).forEach((release) => release());
  await new Promise(setImmediate);
  releases.splice(0).forEach((release) => release());
  assert.deepEqual(await Promise.all(sounds), [true, true, true]);
  assert.equal(await current, true);
  assert.equal(await old, false);
  assert.equal(requests.includes('assets/audio/music:one.wav'), false);
  assert.equal(peak, 3);
});

test('switching scenes aborts a real unfinished HTTP response body and does not impose retry backoff', async (t) => {
  let firstResponse;
  let bodyReadStarted = false;
  let signal;
  const server = createServer((_request, response) => {
    firstResponse = response;
    response.writeHead(200, { 'Content-Type': 'audio/wav' });
    response.write(Buffer.alloc(128));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { player } = makeAudio(async (_url, init) => {
    signal = init.signal;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/music.wav`, init);
    return { ok: response.ok, arrayBuffer: () => { bodyReadStarted = true; return response.arrayBuffer(); } };
  });
  player.activate();
  await player.loadPromise;
  player.setMusic('music:one');
  const pending = player.ensureCue('music:one');
  // Waiting on the server's connection is independent of the player's internals.
  for (let attempt = 0; !bodyReadStarted && attempt < 100; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.ok(bodyReadStarted, 'the actual fetch must be waiting on the unfinished body, not just headers');
  const closed = new Promise((resolve) => firstResponse.on('close', resolve));
  player.setMusic(null);
  if (!signal.aborted) firstResponse.end(); // Clean up the red-test server before asserting.
  assert.equal(signal.aborted, true, 'cancel must reach the real fetch response body');
  assert.equal(await pending, false);
  await closed;
  assert.equal(player.cueRetryAt.has('music:one'), false);
  assert.equal(player.buffers.has('music:one'), false);
});

test('an old uncancelable decode cannot overwrite or remove a rapidly reselected music load', async () => {
  const { player, requests, context } = makeAudio();
  const decodes = [];
  context.decodeAudioData = () => new Promise((resolve) => decodes.push(resolve));
  player.activate();
  await player.loadPromise;
  player.setMusic('music:one');
  const old = player.ensureCue('music:one');
  await new Promise(setImmediate);
  assert.equal(decodes.length, 1);
  player.setMusic('music:two');
  player.setMusic('music:one');
  const fresh = player.ensureCue('music:one');
  await new Promise(setImmediate);
  assert.notEqual(fresh, old);
  assert.equal(await old, false);
  assert.equal(decodes.length, 2);
  decodes[0](new ArrayBuffer(8));
  await new Promise(setImmediate);
  assert.equal(player.buffers.has('music:one'), false);
  assert.equal(player.ensureCue('music:one'), fresh, 'old completion must not remove the new deduplication entry');
  decodes[1](new ArrayBuffer(16));
  assert.equal(await fresh, true);
  assert.equal(player.buffers.get('music:one').byteLength, 16);
  assert.equal(player.musicVoice.key, 'music:one');
  assert.equal(requests.filter((url) => url.endsWith('music:one.wav')).length, 2);
  assert.equal(requests.includes('assets/audio/music:two.wav'), false);
});
