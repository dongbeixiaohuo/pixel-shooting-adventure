import test from 'node:test';
import assert from 'node:assert/strict';

const module = await import('../js/game/experience-client.js').catch(error => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  return {};
});
const KEY = 'prism-era-experience-v1';
const DAY = Date.parse('2026-09-08T12:00:00Z');

test('only the first consented run can mark a quick-v2 start, even with an older open tab', async () => {
  const { client, storage } = setup();
  const other = setup({ storage }).client;
  await client.setConsent(true);
  await other.initialize();
  client.startRun('quick', 0);
  other.startRun('quick', 1);
  client.endRun('death', 1, 2);
  client.startRun('quick', 3);
  const starts = c => c.pendingEvents.filter(e => e.type === 'run_start').map(e => e.data);
  assert.deepEqual(starts(client).map(r => [r.ruleVersion, r.firstPlay]), [['quick-v2', true], ['quick-v2', false]]);
  assert.deepEqual(starts(other).map(r => r.firstPlay), [false]);
  const campaign = setup().client;
  await campaign.setConsent(true);
  campaign.startRun('normal', 0);
  campaign.startRun('quick', 1);
  const [ranked, quick] = starts(campaign);
  assert.equal(Object.hasOwn(ranked, 'firstPlay'), false);
  assert.equal(quick.firstPlay, false);
});

test('test visits send only a minimal exclusion marker, suppress gameplay and confirm delivery truthfully', async () => {
  const { client, requests } = setup();
  await client.setConsent(true); client.startRun('normal', 0); await client.flush();
  assert.equal(typeof client.excludeTestVisit, 'function');
  client.excludeTestVisit(); client.excludeTestVisit();
  assert.equal(client.getView().testExclusion, 'pending');
  client.startRun('quick', 0); client.markFirstInput(300); client.endRun('victory', 4, 70000);
  await client.flush();
  assert.equal(client.getView().testExclusion, 'confirmed');
  const last = JSON.parse(requests.at(-1).body).events;
  assert.equal(last.length, 1);
  assert.equal(last[0].type, 'test_visit');
  assert.deepEqual(last[0].data, {});
  assert.equal(client.run, null);
});

test('test exclusion keeps default-off truly off and does not create an identity', async () => {
  const { client, requests, writes } = setup();
  assert.equal(typeof client.excludeTestVisit, 'function');
  client.excludeTestVisit(); client.startRun('quick', 0); await client.flush();
  assert.deepEqual(requests, []); assert.deepEqual(writes, []);
  assert.equal(await client.setConsent(true), false);
  assert.deepEqual(requests, []);
});

test('test activation during a pending availability check prevents late identity creation', async () => {
  let resolveCheck;
  const { client, writes } = setup({ fetchImpl: () => new Promise(resolve => { resolveCheck = resolve; }) });
  const pending = client.setConsent(true);
  client.excludeTestVisit();
  resolveCheck(new Response('{"enabled":true,"version":1}'));
  assert.equal(await pending, false);
  assert.deepEqual(writes, []);
  assert.equal(client.getView().consented, false);
  assert.equal(client.getView().queued, 0);
});

test('failed test exclusion remains explicitly unconfirmed until a matching receipt', async () => {
  const { client } = setup({ fetchImpl: async (_url, init) => new Response(JSON.stringify(
    init.method === 'GET' ? { enabled: true, version: 1 } : { accepted: [] })) });
  await client.setConsent(true);
  assert.equal(typeof client.excludeTestVisit, 'function');
  client.excludeTestVisit();
  await client.flush();
  assert.equal(client.getView().testExclusion, 'unconfirmed');
});

function setup(options = {}) {
  assert.equal(typeof module.ExperienceClient, 'function', 'ExperienceClient must implement the consent-gated pipeline');
  const values = new Map();
  const requests = [], writes = [];
  let sequence = 0;
  const storage = { getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { writes.push({ key, value }); values.set(key, value); } };
  const fetchImpl = async (url, init) => {
    requests.push({ url, ...init });
    const body = init.method === 'POST' ? JSON.parse(init.body) : null;
    return new Response(JSON.stringify(body ? { accepted: body.events.map(event => event.id) } : { enabled: true, version: 1 }));
  };
  const client = new module.ExperienceClient({ storage, fetchImpl, now: () => DAY,
    createId: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`,
    schedule: () => null, ...options });
  return { client, requests, writes, storage, values };
}

test('default cancellation does not call a browser timer with the client as its receiver', async () => {
  const original = globalThis.clearTimeout;
  let cancellations = 0;
  globalThis.clearTimeout = function (handle) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    cancellations += 1;
    return original(handle);
  };
  try {
    const { client } = setup();
    assert.equal(await client.setConsent(true), true);
    assert.equal(await client.setConsent(false), true);
    assert.ok(cancellations >= 2);
    assert.equal(client.getView().consented, false);
  } finally { globalThis.clearTimeout = original; }
});

test('default off creates no metric identity, writes, events or requests even after a full run', async () => {
  const { client, writes, requests } = setup();
  await client.initialize();
  client.markReady(10); client.startRun('quick', 0); client.sample(61000, true, 1);
  client.endRun('victory', 4, 62000); client.feedback({ relaxed: 3, understood: null });
  await client.flush();
  assert.equal(client.getView().consented, false);
  assert.equal(client.getView().queued, 0);
  assert.deepEqual(writes, []); assert.deepEqual(requests, []);
});

test('server availability is checked before creating an identity or posting anything', async () => {
  const calls = [];
  const { client, writes } = setup({ fetchImpl: async (url, init) => {
    calls.push(init.method); return new Response(JSON.stringify({ enabled: false, version: 1 }));
  } });
  assert.equal(await client.setConsent(true), false);
  client.startRun('quick', 0); await client.flush();
  assert.deepEqual(calls, ['GET']); assert.deepEqual(writes, []);
  assert.equal(client.getView().status, 'unavailable');
});

test('consented real lifecycle keeps frozen minutes, excludes inactive gaps and counts one restart and feedback', async () => {
  const { client, requests, values } = setup();
  client.markReady(80);
  assert.equal(await client.setConsent(true), true);
  client.startRun('quick', 0);
  client.sample(20000, false, 1);
  client.sample(100000, true, 1);
  client.sample(130000, true, 3);
  assert.equal(client.pendingEvents.filter(e => e.type === 'run_minute').length, 0);
  client.sample(140000, true, 4);
  client.sample(150000, true, 4);
  client.markFirstInput(120); client.markFirstInput(200);
  client.endRun('death', 4, 150000); client.endRun('death', 4, 151000);
  assert.equal(client.feedback({ relaxed: 2, understood: 3 }), true);
  assert.equal(client.feedback({ relaxed: 2, understood: 3 }), false);
  client.startRun('daily', 151000); client.endRun('quit', 2, 152000);
  await client.flush();
  const events = requests.filter(r => r.method === 'POST').flatMap(r => JSON.parse(r.body).events);
  for (const type of ['visit', 'ready', 'first_input', 'run_minute', 'restart', 'feedback']) {
    assert.equal(events.filter(e => e.type === type).length, 1, type);
  }
  assert.deepEqual(events.filter(e => e.type === 'run_end').map(e => e.data.outcome), ['death', 'quit']);
  assert.equal(events.find(e => e.type === 'restart').data.previousRunId, events.find(e => e.type === 'run_end').data.runId);
  assert.equal(JSON.parse(values.get(KEY)).firstPlayDay, '2026-09-08');
  assert.equal(client.getView().queued, 0);
  assert.ok(requests.every(r => r.url === '/api/experience' && r.credentials === 'omit'));
});

test('two short runs cannot combine into one minute and quitting is not a voluntary restart after a result', async () => {
  const { client } = setup(); await client.setConsent(true);
  client.startRun('quick', 0); client.endRun('quit', 1, 30000);
  client.startRun('quick', 30000); client.endRun('death', 1, 60000);
  assert.equal(client.pendingEvents.filter(e => e.type === 'run_minute').length, 0);
  assert.equal(client.pendingEvents.filter(e => e.type === 'restart').length, 0);
});

test('failed uploads retain identical ids for manual retry and duplicate feedback stays idempotent', async () => {
  let fail = true;
  const batches = [];
  const { client } = setup({ fetchImpl: async (_url, init) => {
    if (init.method === 'GET') return new Response(JSON.stringify({ enabled: true, version: 1 }));
    batches.push(JSON.parse(init.body));
    if (fail) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ accepted: batches.at(-1).events.map(e => e.id) }));
  } });
  await client.setConsent(true); client.startRun('quick', 0); client.endRun('death', 2, 1000);
  client.feedback({ relaxed: 1, understood: 2 });
  assert.equal(await client.flush(), false); assert.equal(client.getView().status, 'failed');
  fail = false; assert.equal(await client.flush(), true);
  assert.deepEqual(batches[0], batches[1]);
  assert.equal(client.getView().feedbackStatus, 'sent');
});

test('withdrawal aborts a pending body read, discards events and prevents late acknowledgements from reviving consent', async () => {
  let resolveBody;
  const { client, values } = setup({ timeoutMs: 100, fetchImpl: async (_url, init) => {
    if (init.method === 'GET') return new Response(JSON.stringify({ enabled: true, version: 1 }));
    return { ok: true, json: () => new Promise(resolve => { resolveBody = resolve; }) };
  } });
  await client.setConsent(true);
  const pending = client.flush(); await new Promise(resolve => setImmediate(resolve));
  await client.setConsent(false);
  resolveBody({ accepted: [] }); await pending;
  assert.equal(client.getView().consented, false);
  assert.equal(client.getView().queued, 0);
  assert.deepEqual(JSON.parse(values.get(KEY)), { version: 1, consent: false });
});

test('response-body timeout and malformed receipt retain the batch without claiming success', async () => {
  for (const behavior of ['timeout', 'wrong-receipt']) {
    const { client } = setup({ timeoutMs: 15, fetchImpl: async (_url, init) => {
      if (init.method === 'GET') return new Response(JSON.stringify({ enabled: true, version: 1 }));
      return behavior === 'timeout' ? { ok: true, json: () => new Promise(() => {}) } : new Response('{"accepted":[]}');
    } });
    await client.setConsent(true);
    assert.equal(await client.flush(), false, behavior);
    assert.equal(client.getView().status, 'failed'); assert.ok(client.getView().queued > 0);
  }
});

test('corrupt storage, persistence failure, or a privacy preference prevent activation', async () => {
  const broken = setup(); broken.values.set(KEY, '{broken');
  assert.equal(await broken.client.setConsent(true), false);
  assert.equal(broken.values.get(KEY), '{broken'); assert.equal(broken.requests.length, 0);
  const failing = setup({ storage: { getItem: () => null, setItem: () => { throw new Error('quota'); } } });
  assert.equal(await failing.client.setConsent(true), false);
  assert.equal(failing.client.getView().consented, false); assert.equal(failing.client.getView().queued, 0);
  const privateClient = setup({ privacyBlocked: () => true });
  assert.equal(await privateClient.client.setConsent(true), false);
  assert.deepEqual(privateClient.requests, []); assert.deepEqual(privateClient.writes, []);
});

test('identity survives a new document while visit ids change, and expired consent is not silently renewed', async () => {
  const { client, storage } = setup(); await client.setConsent(true);
  client.startRun('quick', 0);
  const profile = JSON.parse(storage.getItem(KEY));
  const reopened = setup({ storage, now: () => DAY + 86400000 }); await reopened.client.initialize();
  const visit = reopened.client.pendingEvents.find(e => e.type === 'visit');
  assert.equal(visit.data.firstPlayDay, '2026-09-08');
  assert.equal(JSON.parse(storage.getItem(KEY)).participantId, profile.participantId);
  const expired = setup({ storage, now: () => DAY + 31 * 86400000 }); await expired.client.initialize();
  assert.deepEqual(expired.requests, []); assert.equal(expired.client.getView().consented, false);
});

test('offline queue stays bounded instead of growing with repeated run attempts', async () => {
  const { client } = setup(); await client.setConsent(true);
  for (let run = 0; run < 100; run++) { client.startRun('quick', run * 100); client.endRun('quit', 1, run * 100 + 50); }
  assert.ok(client.getView().queued <= 64); assert.ok(client.getView().dropped > 0);
});

test('unavailable storage getter and random identity failure cannot break the game', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  t.after(() => { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; });
  let client;
  assert.doesNotThrow(() => { client = new module.ExperienceClient(); });
  assert.equal(await client.initialize(), false);
  assert.equal(client.getView().status, 'storage-error');
  let fail = false, sequence = 0;
  const random = setup({ createId: () => {
    if (fail) throw new Error('rng unavailable');
    return '00000000-0000-4000-8000-' + String(++sequence).padStart(12, '0');
  } });
  await random.client.setConsent(true); fail = true;
  assert.doesNotThrow(() => random.client.startRun('quick', 0));
  assert.equal(random.client.getView().consented, false);
});

test('consent expiry during a terminal boundary cannot throw or emit a final event', async () => {
  let time = DAY;
  const { client } = setup({ now: () => time });
  await client.setConsent(true); client.startRun('quick', 0);
  time += 31 * 86400000;
  assert.doesNotThrow(() => client.endRun('death', 2, 61000));
  assert.equal(client.getView().consented, false);
  assert.equal(client.getView().queued, 0);
});

test('privacy change while checking availability is rechecked before identity persistence', async () => {
  let blocked = false, resolveCheck;
  const { client, writes } = setup({ privacyBlocked: () => blocked,
    fetchImpl: () => new Promise(resolve => { resolveCheck = resolve; }) });
  const pending = client.setConsent(true);
  blocked = true; resolveCheck(new Response('{"enabled":true,"version":1}'));
  assert.equal(await pending, false);
  assert.deepEqual(writes, []); assert.equal(client.getView().consented, false);
});

test('flush rechecks a withdrawn persisted preference even if the storage event was missed', async () => {
  const { client, storage, requests } = setup(); await client.setConsent(true);
  storage.setItem(KEY, '{"version":1,"consent":false}');
  assert.equal(await client.flush(), false);
  assert.equal(client.getView().consented, false);
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
});

test('a full queue drops each milestone once instead of notifying and retrying every animation frame', async () => {
  const { client } = setup(); await client.setConsent(true); client.startRun('quick', 0);
  for (let i = 0; i < 70; i++) client.rateLimited('normal');
  const before = client.getView().dropped;
  for (let i = 0; i < 120; i++) { client.sample(60001 + i, true, 1); client.markFirstInput(10 + i); }
  assert.equal(client.getView().dropped - before, 2, 'one minute and one first-input attempt, not 240 frame updates');
});

test('a next-day real action preserves the visit and run and emits one run-bound active-day signal', async () => {
  let now = DAY;
  const { client } = setup({ now: () => now });
  await client.setConsent(true); client.startRun('quick', 0);
  const visitId = client.visitId, runId = client.run.id;
  assert.equal(typeof client.recordGameplayAction, 'function');
  client.recordGameplayAction();
  assert.equal(client.pendingEvents.filter(e => e.type === 'active_day').length, 0);
  now += 86400000; client.recordGameplayAction(); client.recordGameplayAction();
  const signals = client.pendingEvents.filter(e => e.type === 'active_day');
  assert.equal(signals.length, 1); assert.equal(signals[0].day, '2026-09-09');
  assert.equal(signals[0].visitId, visitId); assert.equal(signals[0].data.runId, runId); assert.equal(client.run.id, runId);
});

test('a foreground-only return, idle old attack ordinal, or ended run emits no active-day signal', async () => {
  let now = DAY;
  const { client } = setup({ now: () => now });
  await client.setConsent(true); client.startRun('quick', 0);
  now += 86400000;
  assert.equal(client.pendingEvents.filter(e => e.type === 'active_day').length, 0);
  client.endRun('quit', 1, 1); client.recordGameplayAction();
  assert.equal(client.pendingEvents.filter(e => e.type === 'active_day').length, 0);
});
