import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeExperienceBatch, summarizeExperience } from '../js/shared/experience-metrics.js';

const P = '11111111-1111-4111-8111-111111111111';
const V = '22222222-2222-4222-8222-222222222222';
const R = '33333333-3333-4333-8333-333333333333';
const R2 = '44444444-4444-4444-8444-444444444444';
let n = 0;
const id = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`;
const day = '2026-09-07';
const now = Date.UTC(2026, 8, 8, 12);
const event = (type, data, overrides = {}) => ({ id: id(), visitId: V, day, type, data, ...overrides });
const visit = (overrides = {}) => event('visit', { firstVisitDay: day, firstPlayDay: day, device: 'pointer', network: 'fast', cache: 'network', ...overrides });
const batch = (events) => ({ version: 1, participantId: P, events });
const rows = (events, participantId = P) => events.map((event) => ({ participantId, event }));
const bad = (fn) => assert.throws(fn, (error) => error?.statusCode === 400);

const firstStart = (overrides = {}) => event('run_start', {
  runId: R, mode: 'quick', ruleVersion: 'quick-v2', firstPlay: true, ...overrides
});

test('only quick-v2 requires a boolean first-play marker, without expanding older payloads', () => {
  const v1 = event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' });
  for (const start of [v1, firstStart(), firstStart({ firstPlay: false })]) {
    assert.deepEqual(normalizeExperienceBatch(batch([start]), { now }).events[0], start);
  }
  for (const data of [{ firstPlay: 1 }, { firstPlay: 'true' }, { firstPlay: null }, { score: 500 },
    { firstPlay: undefined }, { ruleVersion: 'quick-v1' }, { mode: 'daily', ruleVersion: 'daily-v2' }]) {
    bad(() => normalizeExperienceBatch(batch([firstStart(data)]), { now }));
  }
  const old = summarizeExperience(rows([visit(), v1]), { asOfDay: day });
  assert.equal(old.partitions[0].starts, 1);
  assert.equal(old.firstQuick.starts, 0);
  assert.equal(old.firstQuick.victory.rate, null);
});

test('first quick separates victory, death, quit and unclosed sessions, counting only linked short replays', () => {
  const end = (outcome, stage) => event('run_end', { runId: R, outcome, stage });
  const restart = () => event('restart', { previousRunId: R, runId: R2 });
  const participant = (...records) => rows([visit({ firstPlayDay: null }), firstStart(), ...records], id());
  const data = [
    ...participant(end('victory', 4), firstStart({ runId: R2, firstPlay: false }), restart(), restart()),
    ...participant(end('death', 2), event('run_start', { runId: R2, mode: 'normal', ruleVersion: 'ranked-v2' }), restart()),
    ...participant(end('quit', 1)), ...participant(),
    ...participant(end('victory', 4), event('test_visit', {}))
  ];
  const summary = summarizeExperience([...data, ...data].reverse(), { asOfDay: '2026-09-09' });
  assert.deepEqual(summary.firstQuick, { starts: 4, wins: 1, deaths: 1, deathsByStage: [0, 0, 1, 0, 0],
    quits: 1, unfinished: 1, excluded: 0, settled: { numerator: 2, denominator: 4, rate: 0.5 },
    victory: { numerator: 1, denominator: 4, rate: 0.25 }, playAgain: { numerator: 1, denominator: 2, rate: 0.5 },
    nextDayStart: { numerator: 0, denominator: 4, rate: 0, pending: 0 } });
});

test('next-day play waits for the complete UTC day and requires a new run, independent of mode', () => {
  const tomorrow = '2026-09-08';
  const sample = (...records) => rows([visit({ firstPlayDay: null }), firstStart(), ...records], id());
  const data = [
    ...sample(event('run_start', { runId: R2, mode: 'normal', ruleVersion: 'ranked-v2' }, {day: tomorrow})),
    ...sample(event('active_day', {runId: R}, {day: tomorrow})),
    ...sample({ ...visit(), visitId: id(), day: tomorrow })
  ];
  const report = asOfDay => summarizeExperience(data, { asOfDay }).firstQuick.nextDayStart;
  assert.deepEqual(report(tomorrow), { numerator: 0, denominator: 0, rate: null, pending: 3 });
  assert.deepEqual(report('2026-09-09'), { numerator: 1, denominator: 3, rate: 1/3, pending: 0 });
});

test('ambiguous claims and invalid settlements are excluded without inventing a first run', () => {
  const fresh = () => visit({ firstPlayDay: null });
  const win = stage => event('run_end', {runId: R, outcome: 'victory', stage});
  const data = [
    ...rows([fresh(), firstStart(), firstStart({runId: R2})], id()),
    ...rows([visit(), firstStart()], id()),
    ...rows([fresh(), firstStart(), win(1)], id()),
    ...rows([fresh(), firstStart(), win(4), event('run_end', {runId: R, outcome: 'death', stage: 1})], id()),
    ...rows([fresh(), firstStart(), event('run_end', {runId: R, outcome: 'death', stage: 7})], id())
  ];
  const summary = summarizeExperience(data, {asOfDay: day});
  assert.equal(summary.firstQuick.excluded, 5);
  assert.equal(summary.firstQuick.starts, 0);
  bad(() => summarizeExperience(rows([fresh(), firstStart(), firstStart({ firstPlay: false })]), { asOfDay: day }));
});

test('queued daily metrics retain their version across a challenge rules update', () => {
  for (const ruleVersion of ['daily-v1', 'daily-v2']) {
    const record = event('run_start', { runId: R, mode: 'daily', ruleVersion });
    assert.equal(normalizeExperienceBatch(batch([record]), { now }).events[0].data.ruleVersion, ruleVersion);
  }
});

test('test markers exclude the entire participant visit regardless of arrival order, never another visit', () => {
  const events = [visit(), event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' }),
    event('run_end', { runId: R, outcome: 'victory', stage: 4 }), event('test_visit', {})];
  const normal = visit();
  normal.visitId = R2;
  const anotherParticipant = visit();
  const input = [...rows(events), ...rows([normal]), ...rows([anotherParticipant], R)];
  const summary = summarizeExperience(input, { asOfDay: '2026-09-09' });
  assert.equal(summary.sample.excludedTestVisits, 1);
  assert.equal(summary.sample.orphanEvents, 0);
  assert.deepEqual(summary.startRate, { numerator: 0, denominator: 2, rate: 0 });
  assert.deepEqual(summary.partitions, []);
  assert.deepEqual(summarizeExperience([...input].reverse(), { asOfDay: '2026-09-09' }), summary);
  bad(() => normalizeExperienceBatch(batch([event('test_visit', { score: 100 })]), { now }));
});

test('normalizes a strict deep-copied v1 batch', () => {
  const input = batch([visit(), event('ready', { ms: 30 }), event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' })]);
  const normalized = normalizeExperienceBatch(input, { now });
  assert.deepEqual(normalized, input);
  assert.notStrictEqual(normalized.events[0].data, input.events[0].data);
});

test('rejects unsupported fields, versions, invalid calendar dates and unsafe numeric data', () => {
  bad(() => normalizeExperienceBatch({ ...batch([visit()]), extra: true }, { now }));
  bad(() => normalizeExperienceBatch({ ...batch([visit()]), version: 2 }, { now }));
  bad(() => normalizeExperienceBatch(batch([visit(), event('ready', { ms: NaN })]), { now }));
  bad(() => normalizeExperienceBatch(batch([{ ...visit(), day: '2026-02-30' }]), { now }));
  bad(() => normalizeExperienceBatch(batch([event('run_start', { runId: R, mode: 'quick', ruleVersion: 'ranked-v2' })]), { now }));
});

test('rejects duplicate event identities and cross-field violations', () => {
  const duplicated = visit();
  bad(() => normalizeExperienceBatch(batch([duplicated, { ...duplicated }]), { now }));
  bad(() => normalizeExperienceBatch(batch([event('feedback', { runId: R, relaxed: null, understood: null })]), { now }));
  bad(() => normalizeExperienceBatch(batch([event('restart', { previousRunId: R, runId: R })]), { now }));
  bad(() => normalizeExperienceBatch(batch([visit({ firstVisitDay: '2026-09-08' })]), { now }));
});

test('summarizes complete, quit, unfinished and feedback partitions without joining visits', () => {
  const events = [
    visit(), event('ready', { ms: 100 }), event('first_input', { ms: 400 }),
    event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' }), event('run_minute', { runId: R }),
    event('run_end', { runId: R, outcome: 'victory', stage: 3 }), event('feedback', { runId: R, relaxed: 2, understood: null }),
    event('run_start', { runId: R2, mode: 'normal', ruleVersion: 'ranked-v2' }), event('run_end', { runId: R2, outcome: 'quit', stage: 1 }),
    event('run_start', { runId: '55555555-5555-4555-8555-555555555555', mode: 'daily', ruleVersion: 'daily-v2' }),
  ];
  const result = summarizeExperience(rows(events), { asOfDay: '2026-09-09' });
  assert.deepEqual(result.startRate, { numerator: 1, denominator: 1, rate: 1 });
  assert.deepEqual(result.firstMinuteRate, { numerator: 1, denominator: 1, rate: 1 });
  assert.deepEqual(result.shortCompletionRate, { numerator: 1, denominator: 2, rate: 0.5 });
  assert.deepEqual(result.readiness, { samples: 1, medianMs: 100, groups: [{ device: 'pointer', network: 'fast', cache: 'network', samples: 1, medianMs: 100 }] });
  assert.deepEqual(result.firstInput, { samples: 1, medianMs: 400, groups: [{ device: 'pointer', network: 'fast', cache: 'network', samples: 1, medianMs: 400 }] });
  const quick = result.partitions.find((p) => p.mode === 'quick');
  const daily = result.partitions.find((p) => p.mode === 'daily');
  assert.equal(quick.wins, 1); assert.deepEqual(quick.relaxation, [0, 1, 0]);
  assert.equal(daily.unfinished, 1);
});

test('deduplicates exact replays and rejects conflicting or cross-participant event identities', () => {
  const e = visit();
  assert.equal(summarizeExperience([{ participantId: P, event: e }, { participantId: P, event: structuredClone(e) }], { asOfDay: '2026-09-09' }).startRate.denominator, 1);
  bad(() => summarizeExperience([{ participantId: P, event: e }, { participantId: P, event: { ...e, day: '2026-09-06' } }], { asOfDay: '2026-09-09' }));
  bad(() => summarizeExperience([{ participantId: P, event: e }, { participantId: R, event: structuredClone(e) }], { asOfDay: '2026-09-09' }));
});

test('keeps next-day return aggregation deduplicated and order-independent at a 50,000-row boundary', () => {
  const cohortSize = 16665, largeRows = [];
  const hex = (value) => value.toString(16).padStart(12, '0');
  const uuid = (value) => `bbbbbbbb-bbbb-4bbb-8bbb-${hex(value)}`;
  let replay;
  for (let index = 1; index <= cohortSize; index++) {
    const participantId = uuid(100000 + index), visitId = uuid(200000 + index), runId = uuid(300000 + index);
    const row = (id, eventDay, type, data) => ({ participantId, event: { id: uuid(id), visitId, day: eventDay, type, data } });
    largeRows.push(row(400000 + index, day, 'visit', { firstVisitDay: day, firstPlayDay: day, device: 'pointer', network: 'fast', cache: 'network' }));
    largeRows.push(row(500000 + index, day, 'run_start', { runId, mode: 'quick', ruleVersion: 'quick-v1' }));
    const activity = row(600000 + index, '2026-09-08', 'active_day', { runId });
    largeRows.push(activity);
    replay ??= activity;
  }
  largeRows.push(structuredClone(replay), structuredClone(replay), structuredClone(replay));
  assert.equal(largeRows.length, 49998);
  const result = summarizeExperience(largeRows.reverse(), { asOfDay: '2026-09-08' });
  assert.deepEqual(result.nextDayReturn, { numerator: cohortSize, denominator: cohortSize, rate: 1, pending: 0 });
  assert.equal(result.sample.invalidRelationships, 0);
});

test('uses mature next-day cohort only and reports limitations', () => {
  const first = [visit(), event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' })];
  const returnVisit = event('visit', { firstVisitDay: day, firstPlayDay: day, device: 'pointer', network: 'fast', cache: 'cached' }, { visitId: '66666666-6666-4666-8666-666666666666', day: '2026-09-08' });
  const mature = summarizeExperience(rows([...first, returnVisit]), { asOfDay: '2026-09-09' });
  assert.deepEqual(mature.nextDayReturn, { numerator: 0, denominator: 1, rate: 0, pending: 0 });
  const pending = summarizeExperience(rows(first), { asOfDay: '2026-09-07' });
  assert.deepEqual(pending.nextDayReturn, { numerator: 0, denominator: 0, rate: null, pending: 1 });
  assert.match(mature.limitations.join(' '), /主动同意/);
  assert.match(mature.limitations.join(' '), /30日/);
});

test('filters the report window and documents excluded old rows', () => {
  const old = { ...visit(), day: '2026-08-01', data: { firstVisitDay: '2026-08-01', firstPlayDay: '2026-08-01', device: 'pointer', network: 'fast', cache: 'network' } };
  const result = summarizeExperience(rows([old, visit()]), { asOfDay: '2026-09-08' });
  assert.equal(result.startRate.denominator, 1);
  assert.equal(result.sample.excludedOutsideWindow, 1);
});

test('semantic duplicates, orphan relations and conflicting endings are explicitly accounted for', () => {
  const start = event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' });
  const end = event('run_end', { runId: R, outcome: 'death', stage: 2 });
  const duplicatedEnd = { ...end, id: id() };
  const conflictingEnd = event('run_end', { runId: R, outcome: 'victory', stage: 2 });
  const orphanMinute = event('run_minute', { runId: R2 });
  const result = summarizeExperience(rows([visit(), event('ready', { ms: 9 }), event('ready', { ms: 9 }), start, end, duplicatedEnd, conflictingEnd, orphanMinute]), { asOfDay: '2026-09-08' });
  const quick = result.partitions[0];
  assert.equal(result.readiness.samples, 1);
  assert.equal(quick.conflictingRuns, 1);
  assert.equal(quick.unfinished, 0);
  assert.equal(result.sample.orphanEvents, 1);
});

test('partitions expose their own completion rate and do not use next-day minutes or invalid feedback', () => {
  const start = event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' });
  const nextDayMinute = event('run_minute', { runId: R }, { day: '2026-09-08' });
  const unfinishedFeedback = event('feedback', { runId: R, relaxed: 3, understood: 2 });
  const result = summarizeExperience(rows([visit(), start, nextDayMinute, unfinishedFeedback]), { asOfDay: '2026-09-08' });
  assert.equal(result.firstMinuteRate.numerator, 0);
  assert.deepEqual(result.partitions[0].completionRate, { numerator: 0, denominator: 1, rate: 0 });
  assert.deepEqual(result.partitions[0].relaxation, [0, 0, 0]);
  assert.equal(result.sample.invalidRelationships, 1);
});

test('rejects a calendar date that JavaScript would otherwise normalize', () => {
  bad(() => normalizeExperienceBatch(batch([event('ready', { ms: 1 }, { day: '2026-02-30' })]), { now }));
});

test('reuses unique terminal semantics, accounts for linked rate limits, and groups valid timings', () => {
  const win = event('run_end', { runId: R, outcome: 'victory', stage: 1 });
  const duplicateWin = { ...win, id: id() };
  const rateHit = event('rate_limit', { mode: 'normal' });
  const orphanRateHit = event('rate_limit', { mode: 'survival' }, { visitId: '77777777-7777-4777-8777-777777777777' });
  const orphanReady = event('ready', { ms: 30 }, { visitId: '88888888-8888-4888-8888-888888888888' });
  const result = summarizeExperience(rows([visit(), event('ready', { ms: 10 }), event('first_input', { ms: 20 }), event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' }), win, duplicateWin, rateHit, orphanRateHit, orphanReady]), { asOfDay: '2026-09-08' });
  assert.deepEqual(result.shortCompletionRate, { numerator: 1, denominator: 1, rate: 1 });
  assert.deepEqual(result.rateLimitHits, { normal: 1, survival: 0, total: 1 });
  assert.equal(result.readiness.samples, 1);
  assert.deepEqual(result.readiness.groups, [{ device: 'pointer', network: 'fast', cache: 'network', samples: 1, medianMs: 10 }]);
  assert.deepEqual(result.firstInput.groups, [{ device: 'pointer', network: 'fast', cache: 'network', samples: 1, medianMs: 20 }]);
  assert.equal(result.sample.orphanEvents, 2);
});

test('does not accept client feedback after a quit terminal', () => {
  const result = summarizeExperience(rows([visit(), event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' }), event('run_end', { runId: R, outcome: 'quit', stage: 1 }), event('feedback', { runId: R, relaxed: 1, understood: null })]), { asOfDay: '2026-09-08' });
  assert.deepEqual(result.partitions[0].relaxation, [0, 0, 0]);
  assert.equal(result.sample.invalidRelationships, 1);
});

test('counts only a next-day real action bound to the first-day old run, never a bare foreground signal', () => {
  const active = event('active_day', { runId: R }, { day: '2026-09-08' });
  const result = summarizeExperience(rows([visit(), event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' }), active, { ...active, id: id() }]), { asOfDay: '2026-09-08' });
  assert.deepEqual(result.nextDayReturn, { numerator: 1, denominator: 1, rate: 1, pending: 0 });
  const premature = summarizeExperience(rows([visit(), event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' })]), { asOfDay: '2026-09-07' });
  assert.deepEqual(premature.nextDayReturn, { numerator: 0, denominator: 0, rate: null, pending: 1 });
});

test('rejects next-day activity after a first-day terminal, but accepts activity and terminal on the same next day regardless of row order', () => {
  const start = event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' });
  const firstDayEnd = event('run_end', { runId: R, outcome: 'death', stage: 1 });
  const nextDayActive = event('active_day', { runId: R }, { day: '2026-09-08' });
  const impossible = summarizeExperience(rows([visit(), start, firstDayEnd, nextDayActive]), { asOfDay: '2026-09-08' });
  assert.deepEqual(impossible.nextDayReturn, { numerator: 0, denominator: 1, rate: 0, pending: 0 });
  assert.equal(impossible.sample.invalidRelationships, 1);

  const sameDayEnd = event('run_end', { runId: R, outcome: 'death', stage: 1 }, { day: '2026-09-08' });
  const sameDay = summarizeExperience(rows([visit(), start, sameDayEnd, nextDayActive]), { asOfDay: '2026-09-08' });
  const reversed = summarizeExperience(rows([nextDayActive, sameDayEnd, start, visit()]), { asOfDay: '2026-09-08' });
  assert.deepEqual(sameDay.nextDayReturn, { numerator: 1, denominator: 1, rate: 1, pending: 0 });
  assert.deepEqual(reversed.nextDayReturn, sameDay.nextDayReturn);
});

test('strictly validates active_day run binding and does not accept orphan activity', () => {
  bad(() => normalizeExperienceBatch(batch([event('active_day', { runId: 'not-a-run' })]), { now }));
  bad(() => normalizeExperienceBatch(batch([event('active_day', { runId: R, extra: true })]), { now }));
  const orphan = summarizeExperience(rows([visit(), event('active_day', { runId: R }, { day: '2026-09-08' })]), { asOfDay: '2026-09-08' });
  assert.deepEqual(orphan.nextDayReturn, { numerator: 0, denominator: 0, rate: null, pending: 0 });
  assert.equal(orphan.sample.orphanEvents, 1);
});

test('removes the whole timing sample on conflicting values regardless of upload order', () => {
  const first = event('ready', { ms: 10 }), conflicting = event('ready', { ms: 20 });
  const firstInput = event('first_input', { ms: 30 }), conflictingInput = event('first_input', { ms: 40 });
  const source = [visit(), first, conflicting, firstInput, conflictingInput];
  const forward = summarizeExperience(rows(source), { asOfDay: '2026-09-08' });
  const reverse = summarizeExperience(rows([source[0], conflicting, first, conflictingInput, firstInput]), { asOfDay: '2026-09-08' });
  assert.deepEqual(forward.readiness, { samples: 0, medianMs: null, groups: [] });
  assert.deepEqual(forward.firstInput, { samples: 0, medianMs: null, groups: [] });
  assert.equal(forward.sample.invalidRelationships, 2);
  assert.deepEqual(reverse.readiness, forward.readiness);
  assert.deepEqual(reverse.firstInput, forward.firstInput);
});

test('excludes next-day return cohorts without windowed first-day run evidence', () => {
  const survivor = event('visit', { firstVisitDay: '2026-08-01', firstPlayDay: '2026-08-01', device: 'pointer', network: 'fast', cache: 'cached' }, { day: '2026-09-07' });
  const result = summarizeExperience(rows([survivor]), { asOfDay: '2026-09-08' });
  assert.deepEqual(result.nextDayReturn, { numerator: 0, denominator: 0, rate: null, pending: 0 });
  assert.equal(result.sample.excludedReturnCohorts, 1);
});

test('excludes orphan runs but accepts a visit delivered later in the row order', () => {
  const start = event('run_start', { runId: R, mode: 'quick', ruleVersion: 'quick-v1' });
  const end = event('run_end', { runId: R, outcome: 'victory', stage: 1 });
  const orphan = summarizeExperience(rows([start, end]), { asOfDay: '2026-09-08' });
  assert.deepEqual(orphan.partitions, []);
  assert.deepEqual(orphan.shortCompletionRate, { numerator: 0, denominator: 0, rate: null });
  assert.equal(orphan.sample.orphanEvents, 2);
  const lateVisit = summarizeExperience(rows([start, end, visit()]), { asOfDay: '2026-09-08' });
  assert.equal(lateVisit.partitions[0].wins, 1);
});
