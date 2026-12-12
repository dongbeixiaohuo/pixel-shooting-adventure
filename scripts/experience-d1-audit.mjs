// Uses Wrangler's installed local workerd/D1 runtime. No account, network service,
// production binding, or persisted player database is accessed.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { D1ExperienceStore } from '../worker/experience-store.js';
import { summarizeExperience } from '../js/shared/experience-metrics.js';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('node scripts/experience-d1-audit.mjs [--output output/playwright/experience-d1]');
  process.exit(0);
}
if (args.length && (args.length !== 2 || args[0] !== '--output')) throw new Error('Only --output is supported');
const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions } = createRequire(require.resolve('wrangler/package.json'))('miniflare');
const output = resolve(args[1] ?? 'output/playwright/experience-d1');
const report = { kind: 'isolated-local-workerd-d1-synthetic-not-production', checks: [] };
const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, scriptPath: resolve('dist/server/index.js'),
  compatibilityDate: '2026-05-15', bindings: { EXPERIENCE_METRICS_ENABLED: 'true' },
  d1Databases: ['DB'] }));
const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
const participantId = randomUUID(), visitId = randomUUID(), runId = randomUUID();
const event = (type, data, date = day) => ({ id: randomUUID(), visitId, day: date, type, data });
const batch = events => ({ version: 1, participantId, events });
const post = payload => mf.dispatchFetch('http://localhost/api/experience', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify(payload) });
try {
  const unavailable = await mf.dispatchFetch('http://localhost/api/experience');
  assert.deepEqual(await unavailable.json(), { enabled: false, version: 1 });
  report.checks.push('missing-schema-disabled');
  const db = await mf.getD1Database('DB');
  const migration = (await readFile('drizzle/0004_experience_metrics.sql', 'utf8')).replace(/-->[^\n]*/g, '');
  await db.batch(migration.split(';').map(sql => sql.trim()).filter(Boolean).map(sql => db.prepare(sql)));
  const available = await mf.dispatchFetch('http://localhost/api/experience');
  assert.deepEqual(await available.json(), { enabled: true, version: 1 });
  const original = batch([
    event('visit', { firstVisitDay: day, firstPlayDay: null, device: 'unknown', network: 'unknown', cache: 'unknown' }),
    event('run_start', { runId, mode: 'quick', ruleVersion: 'quick-v2', firstPlay: true }),
    event('run_end', { runId, outcome: 'victory', stage: 4 })
  ]);
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await post(original);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { accepted: original.events.map(item => item.id) });
  }
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM experience_events').first()).n, 3);
  report.checks.push('built-worker-http-real-d1-idempotent-receipt');
  const conflict = structuredClone(original);
  conflict.events[2].data.stage = 3;
  assert.equal((await post(conflict)).status, 409);
  const privateField = structuredClone(original);
  privateField.events[0].data.name = 'synthetic-forbidden-field';
  assert.equal((await post(privateField)).status, 400);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM experience_events').first()).n, 3);
  report.checks.push('conflicting-replay-and-extra-field-rejected');
  const rows = (await db.prepare('SELECT payload FROM experience_events').all()).results.map(row => JSON.parse(row.payload));
  report.syntheticSummary = summarizeExperience(rows, { asOfDay: day });
  assert.equal(report.syntheticSummary.shortCompletionRate.rate, 1);
  assert.equal(report.syntheticSummary.firstQuick.victory.rate, 1);
  assert.equal(report.syntheticSummary.firstQuick.nextDayStart.pending, 1);
  assert.equal(report.syntheticSummary.nextDayReturn.pending, 1);

  // Two capacity checks can race. The real D1 batch must commit one complete
  // two-row group, never a partial loser, and remain usable afterwards.
  const store = new D1ExperienceStore(db, { now: () => now, maxEvents: 5 });
  const contenders = [batch([event('ready', { ms: 100 }), event('first_input', { ms: 300 })]),
    batch([event('ready', { ms: 200 }), event('first_input', { ms: 400 })])];
  const results = await Promise.allSettled(contenders.map(payload => store.accept(payload)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.statusCode, 429);
  const winner = results.findIndex(result => result.status === 'fulfilled');
  const counts = await Promise.all(contenders.map(payload => db.prepare('SELECT COUNT(*) AS n FROM experience_events WHERE id IN (?, ?)')
    .bind(...payload.events.map(item => item.id)).first()));
  assert.deepEqual(counts.map(row => row.n), winner === 0 ? [2, 0] : [0, 2]);
  await store.accept(contenders[winner]);
  report.checks.push('concurrent-whole-batch-capacity-and-replay');

  const oldDay = new Date(now - 31 * 86400000).toISOString().slice(0, 10);
  const old = event('ready', { ms: 80 }, oldDay);
  await db.prepare('INSERT INTO experience_events (id, participant_id, event_day, payload, received_at) VALUES (?, ?, ?, ?, ?)')
    .bind(old.id, participantId, oldDay, JSON.stringify({ participantId, event: old }), now - 31 * 86400000).run();
  const pruningStore = new D1ExperienceStore(db, { now: () => now, maxEvents: 6 });
  await pruningStore.accept(batch([event('rate_limit', { mode: 'normal' })]));
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM experience_events WHERE id = ?').bind(old.id).first()).n, 0);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM experience_events').first()).n, 6);
  report.checks.push('next-successful-write-prunes-expired-events');

  const returnParticipant = randomUUID(), returnVisit = randomUUID(), returnRun = randomUUID();
  const firstDay = new Date(now - 86400000).toISOString().slice(0, 10);
  const returnPayload = { version: 1, participantId: returnParticipant, events: [
    event('visit', { firstVisitDay: firstDay, firstPlayDay: firstDay, device: 'unknown', network: 'unknown', cache: 'unknown' }, firstDay),
    event('run_start', { runId: returnRun, mode: 'quick', ruleVersion: 'quick-v1' }, firstDay),
    event('active_day', { runId: returnRun }),
    event('run_end', { runId: returnRun, outcome: 'victory', stage: 4 })
  ].map(item => ({ ...item, visitId: returnVisit })) };
  for (let attempt = 0; attempt < 2; attempt++) assert.equal((await post(returnPayload)).status, 200);
  const returnRows = (await db.prepare('SELECT payload FROM experience_events WHERE participant_id = ?')
    .bind(returnParticipant).all()).results.map(row => JSON.parse(row.payload));
  assert.equal(returnRows.length, 4);
  report.syntheticReturnSummary = summarizeExperience(returnRows, { asOfDay: day }).nextDayReturn;
  assert.deepEqual(report.syntheticReturnSummary, { numerator: 1, denominator: 1, rate: 1, pending: 0 });
  assert.equal((await post(batch([event('active_day', { firstPlayDay: firstDay })]))).status, 400);
  report.checks.push('run-bound-next-day-activity-roundtrip-and-legacy-contract-rejected');
  report.ok = true;
  console.log(JSON.stringify({ ok: true, checks: report.checks }));
} catch (error) {
  report.failure = error.message;
  throw error;
} finally {
  await mf.dispose();
  await mkdir(output, { recursive: true });
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
}
