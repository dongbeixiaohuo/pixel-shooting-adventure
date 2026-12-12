const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = new Set(['visit', 'active_day', 'ready', 'first_input', 'run_start', 'run_minute', 'run_end', 'restart', 'feedback', 'rate_limit', 'test_visit']);
const RUN_RULE_VERSIONS = new Map([
  ['quick', ['quick-v1', 'quick-v2']], ['daily', ['daily-v1', 'daily-v2']],
  ['normal', ['ranked-v2']], ['survival', ['ranked-v2']], ['resumed', ['campaign-resume-v1']]
]);
const keys = (value) => Object.keys(value).sort().join(',');
const fail = (message = 'Invalid experience data') => { const error = new Error(message); error.statusCode = 400; throw error; };
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = (value) => typeof value === 'string' && UUID.test(value);
const dayValid = (value) => {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const [year, month, date] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date)).toISOString().slice(0, 10) === value;
};
const int = (value, min, max) => Number.isInteger(value) && Number.isFinite(value) && value >= min && value <= max;
const exact = (value, allowed) => object(value) && keys(value) === [...allowed].sort().join(',');
const clone = (value) => structuredClone(value);
const today = () => new Date().toISOString().slice(0, 10);
const rate = (numerator, denominator) => ({ numerator, denominator, rate: denominator ? numerator / denominator : null });
const stable = (value) => Array.isArray(value) ? `[${value.map(stable).join(',')}]` : object(value) ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}` : JSON.stringify(value);

function validateData(type, data, eventDay) {
  if (!object(data)) fail();
  switch (type) {
    case 'test_visit': if (!exact(data, [])) fail(); return;
    case 'visit':
      if (!exact(data, ['firstVisitDay', 'firstPlayDay', 'device', 'network', 'cache']) || !dayValid(data.firstVisitDay) || (data.firstPlayDay !== null && !dayValid(data.firstPlayDay)) || !['pointer', 'touch', 'mixed', 'unknown'].includes(data.device) || !['slow', 'fast', 'offline', 'unknown'].includes(data.network) || !['network', 'cached', 'unknown'].includes(data.cache) || data.firstVisitDay > eventDay || (data.firstPlayDay !== null && (data.firstPlayDay < data.firstVisitDay || data.firstPlayDay > eventDay))) fail();
      return;
    case 'active_day':
      if (!exact(data, ['runId']) || !uuid(data.runId)) fail();
      return;
    case 'ready': case 'first_input':
      if (!exact(data, ['ms']) || !int(data.ms, 0, 28800000)) fail(); return;
    case 'run_start': {
      const fields = ['runId', 'mode', 'ruleVersion'];
      if (data.ruleVersion === 'quick-v2') {
        if (typeof data.firstPlay !== 'boolean') fail();
        fields.push('firstPlay');
      }
      if (!exact(data, fields) || !uuid(data.runId)
        || !RUN_RULE_VERSIONS.get(data.mode)?.includes(data.ruleVersion)) fail();
      return;
    }
    case 'run_minute': if (!exact(data, ['runId']) || !uuid(data.runId)) fail(); return;
    case 'run_end': if (!exact(data, ['runId', 'outcome', 'stage']) || !uuid(data.runId) || !['victory', 'death', 'quit'].includes(data.outcome) || !int(data.stage, 0, 999)) fail(); return;
    case 'restart': if (!exact(data, ['previousRunId', 'runId']) || !uuid(data.previousRunId) || !uuid(data.runId) || data.previousRunId === data.runId) fail(); return;
    case 'feedback': if (!exact(data, ['runId', 'relaxed', 'understood']) || !uuid(data.runId) || ![null, 1, 2, 3].includes(data.relaxed) || ![null, 1, 2, 3].includes(data.understood) || (data.relaxed === null && data.understood === null)) fail(); return;
    case 'rate_limit': if (!exact(data, ['mode']) || !['normal', 'survival'].includes(data.mode)) fail(); return;
    default: fail();
  }
}

function validateEvent(value, { maxDay } = {}) {
  if (!exact(value, ['id', 'visitId', 'day', 'type', 'data']) || !uuid(value.id) || !uuid(value.visitId) || !dayValid(value.day) || !TYPES.has(value.type) || (maxDay && value.day > maxDay)) fail();
  validateData(value.type, value.data, value.day);
  return value;
}

export function normalizeExperienceBatch(payload, { now = Date.now() } = {}) {
  if (!exact(payload, ['version', 'participantId', 'events']) || payload.version !== 1 || !uuid(payload.participantId) || !Array.isArray(payload.events) || payload.events.length < 1 || payload.events.length > 16) fail();
  const maxDay = new Date(now).toISOString().slice(0, 10);
  const minTime = Date.parse(`${maxDay}T00:00:00.000Z`) - 29 * 86400000;
  const seen = new Set();
  for (const event of payload.events) {
    validateEvent(event, { maxDay });
    if (Date.parse(`${event.day}T00:00:00.000Z`) < minTime || seen.has(event.id)) fail();
    seen.add(event.id);
  }
  return clone(payload);
}

function median(values) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b), mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
}
function partition(mode, ruleVersion) { return { mode, ruleVersion, starts: 0, wins: 0, deaths: 0, quits: 0, unfinished: 0, conflictingRuns: 0, completionRate: rate(0, 0), deathStages: [], quitStages: [], relaxation: [0, 0, 0], understanding: [0, 0, 0] }; }

export function summarizeExperience(rows, { asOfDay = today() } = {}) {
  if (!Array.isArray(rows) || !dayValid(asOfDay)) fail();
  const events = [], replay = new Map(), windowStart = new Date(Date.parse(`${asOfDay}T00:00:00.000Z`) - 29 * 86400000).toISOString().slice(0, 10);
  let excludedOutsideWindow = 0;
  for (const row of rows) {
    if (!exact(row, ['participantId', 'event']) || !uuid(row.participantId)) fail();
    validateEvent(row.event, { maxDay: asOfDay });
    if (row.event.day < windowStart) { excludedOutsideWindow++; continue; }
    const fingerprint = stable(row.event);
    const previous = replay.get(row.event.id);
    if (previous && (previous.participantId !== row.participantId || previous.fingerprint !== fingerprint)) fail('Conflicting event replay');
    if (!previous) { replay.set(row.event.id, { participantId: row.participantId, fingerprint }); events.push({ participantId: row.participantId, event: clone(row.event) }); }
  }
  const testVisits = new Set(events.filter(row => row.event.type === 'test_visit').map(row => `${row.participantId}|${row.event.visitId}`));
  // Marker arrival order does not matter, including normal events already delivered before activation.
  const eligibleEvents = events.filter(row => !testVisits.has(`${row.participantId}|${row.event.visitId}`));
  const visits = new Map(), runs = new Map(), ready = [], firstInput = [], partitions = new Map(), metricCandidates = [], startCandidates = [];
  const activeDays = new Map();
  const readinessGroups = new Map(), firstInputGroups = new Map();
  const rateLimitHits = { normal: 0, survival: 0, total: 0 };
  const metricSeen = new Map(); let orphanEvents = 0, invalidRelationships = 0;
  const pkey = (mode, version) => `${mode}|${version}`;
  const runKey = (participantId, visitId, runId) => `${participantId}|${visitId}|${runId}`;
  for (const row of eligibleEvents) {
    const { participantId, event } = row, key = `${participantId}|${event.visitId}`;
    if (event.type === 'visit') { const old = visits.get(key); if (old && (stable(old.data) !== stable(event.data) || old.day !== event.day)) fail('Conflicting visit'); visits.set(key, { participantId, visitId: event.visitId, day: event.day, data: event.data }); }
    if (event.type === 'ready' || event.type === 'first_input') metricCandidates.push({ key, event });
    if (event.type === 'run_start') startCandidates.push(row);
  }
  for (const { participantId, event } of startCandidates) {
    const key = `${participantId}|${event.visitId}`;
    if (!visits.has(key)) { orphanEvents++; continue; }
    if (event.day < visits.get(key).day) { invalidRelationships++; continue; }
    const rk = runKey(participantId, event.visitId, event.data.runId), old = runs.get(rk);
    if (old && (old.mode !== event.data.mode || old.ruleVersion !== event.data.ruleVersion
      || old.firstPlay !== event.data.firstPlay || old.day !== event.day)) fail('Conflicting run start');
    if (!old) runs.set(rk, { participantId, visitId: event.visitId, day: event.day, ...event.data,
      minuteDays: new Set(), ends: [], feedback: [], restarts: [] });
  }
  const timingByVisit = new Map();
  for (const candidate of metricCandidates) {
    if (!visits.has(candidate.key)) { orphanEvents++; continue; }
    const mk = `${candidate.key}|${candidate.event.type}`;
    if (!timingByVisit.has(mk)) timingByVisit.set(mk, { key: candidate.key, type: candidate.event.type, values: new Set() });
    timingByVisit.get(mk).values.add(candidate.event.data.ms);
  }
  for (const timing of timingByVisit.values()) {
    if (timing.values.size !== 1) { invalidRelationships++; continue; }
    const value = [...timing.values][0], visit = visits.get(timing.key);
    const values = timing.type === 'ready' ? ready : firstInput;
    const groups = timing.type === 'ready' ? readinessGroups : firstInputGroups;
    values.push(value);
    const groupKey = `${visit.data.device}|${visit.data.network}|${visit.data.cache}`;
    if (!groups.has(groupKey)) groups.set(groupKey, { device: visit.data.device, network: visit.data.network, cache: visit.data.cache, values: [] });
    groups.get(groupKey).values.push(value);
  }
  for (const { participantId, event } of eligibleEvents) if (event.type === 'active_day') {
    const key = `${participantId}|${event.visitId}`;
    if (!visits.has(key)) { orphanEvents++; continue; }
    const run = runs.get(runKey(participantId, event.visitId, event.data.runId));
    if (!run) { orphanEvents++; continue; }
    if (event.day < run.day) { invalidRelationships++; continue; }
    const activeKey = `${runKey(participantId, event.visitId, event.data.runId)}|${event.day}`;
    if (!activeDays.has(activeKey)) activeDays.set(activeKey, { run, day: event.day });
  }
  for (const row of eligibleEvents) {
    const { participantId, event } = row, data = event.data;
    if (!['run_minute', 'run_end', 'feedback', 'restart'].includes(event.type)) continue;
    const lookup = (id) => runs.get(runKey(participantId, event.visitId, id));
    if (event.type === 'run_minute') { const run = lookup(data.runId); if (run) run.minuteDays.add(event.day); else orphanEvents++; }
    if (event.type === 'run_end') { const run = lookup(data.runId); if (run) run.ends.push({ ...data, day: event.day }); else orphanEvents++; }
    if (event.type === 'feedback') { const run = lookup(data.runId); if (run) run.feedback.push(data); else orphanEvents++; }
    if (event.type === 'restart') { const previous = lookup(data.previousRunId), next = lookup(data.runId); if (previous && next) previous.restarts.push(data.runId); else orphanEvents++; }
  }
  for (const { participantId, event } of eligibleEvents) if (event.type === 'rate_limit') {
    if (!visits.has(`${participantId}|${event.visitId}`)) { orphanEvents++; continue; }
    rateLimitHits[event.data.mode]++; rateLimitHits.total++;
  }
  const endedParticipants = new Set(), restartedParticipants = new Set(), playerDays = new Map(), firstStartDays = new Map(), visitStarts = new Set(), runStarts = new Set();
  for (const visit of visits.values()) { if (visit.data.firstPlayDay) playerDays.set(visit.participantId, minDay(playerDays.get(visit.participantId), visit.data.firstPlayDay)); }
  for (const run of runs.values()) {
    playerDays.set(run.participantId, minDay(playerDays.get(run.participantId), run.day));
    firstStartDays.set(run.participantId, minDay(firstStartDays.get(run.participantId), run.day));
    visitStarts.add(`${run.participantId}|${run.visitId}`);
    runStarts.add(`${run.participantId}|${run.day}`);
    const pk = pkey(run.mode, run.ruleVersion); if (!partitions.has(pk)) partitions.set(pk, partition(run.mode, run.ruleVersion));
    const part = partitions.get(pk); part.starts++;
    const endings = [...new Map(run.ends.map((end) => [`${end.outcome}|${end.stage}|${end.day}`, end])).values()];
    const feedbacks = [...new Map(run.feedback.map((feedback) => [stable(feedback), feedback])).values()];
    if (feedbacks.length > 1) { invalidRelationships++; }
    run.settlement = endings.length === 1 ? endings[0] : null;
    if (endings.length === 0) { part.unfinished++; invalidRelationships += feedbacks.length; }
    else if (endings.length === 1) {
      const end = endings[0];
      if (end.outcome === 'victory') part.wins++;
      if (end.outcome === 'death') { part.deaths++; part.deathStages.push(end.stage); }
      if (end.outcome === 'quit') { part.quits++; part.quitStages.push(end.stage); }
      if (end.outcome !== 'quit') { endedParticipants.add(run.participantId); if (run.restarts.length) restartedParticipants.add(run.participantId); }
      for (const feedback of feedbacks) {
        if (feedbacks.length > 1) continue;
        if (end.outcome === 'quit') { invalidRelationships++; continue; }
        if (feedback.relaxed !== null) part.relaxation[feedback.relaxed - 1]++;
        if (feedback.understood !== null && end.outcome !== 'death') invalidRelationships++;
        if (end.outcome === 'death' && feedback.understood !== null) part.understanding[feedback.understood - 1]++;
      }
    } else { part.conflictingRuns++; invalidRelationships += run.feedback.length; }
  }
  const firstVisitParticipants = new Set(), startedFirstVisit = new Set();
  for (const visit of visits.values()) if (visit.data.firstVisitDay === visit.day) { firstVisitParticipants.add(visit.participantId); if (visitStarts.has(`${visit.participantId}|${visit.visitId}`)) startedFirstVisit.add(visit.participantId); }
  const newPlayersWithStarts = new Set(), newPlayersWithMinute = new Set();
  for (const run of runs.values()) if (playerDays.get(run.participantId) === run.day) { newPlayersWithStarts.add(run.participantId); if (run.minuteDays.has(run.day)) newPlayersWithMinute.add(run.participantId); }
  let shortStarts = 0, shortWins = 0;
  for (const run of runs.values()) if (run.mode === 'quick' || run.mode === 'daily') { shortStarts++; if (run.settlement?.outcome === 'victory') shortWins++; }
  const returnActivities = new Set();
  for (const active of activeDays.values()) {
    const settlement = active.run.settlement;
    if (!settlement && active.run.ends.length) continue;
    if (settlement && active.day > settlement.day) { invalidRelationships++; continue; }
    returnActivities.add(`${active.run.participantId}|${active.run.day}|${active.day}`);
  }
  const returns = new Set(), eligible = new Set(), pending = new Set(); let excludedReturnCohorts = 0;
  for (const [participantId, firstDay] of playerDays) {
    if (!firstDay) continue;
    if (firstDay < windowStart || firstStartDays.get(participantId) !== firstDay) { excludedReturnCohorts++; continue; }
    const next = plusDay(firstDay); if (asOfDay >= next) eligible.add(participantId); else pending.add(participantId);
    if (asOfDay >= next && (
      runStarts.has(`${participantId}|${next}`)
      || returnActivities.has(`${participantId}|${firstDay}|${next}`)
    )) returns.add(participantId);
  }
  for (const part of partitions.values()) part.completionRate = rate(part.wins, part.starts);
  return {
    startRate: rate(startedFirstVisit.size, firstVisitParticipants.size),
    firstMinuteRate: rate(newPlayersWithMinute.size, newPlayersWithStarts.size),
    shortCompletionRate: rate(shortWins, shortStarts),
    firstQuick: firstQuickSummary(runs, visits, playerDays, runStarts, runKey, asOfDay),
    restartRate: rate(restartedParticipants.size, endedParticipants.size),
    nextDayReturn: { ...rate(returns.size, eligible.size), pending: pending.size },
    readiness: { samples: ready.length, medianMs: median(ready), groups: groupOutput(readinessGroups) }, firstInput: { samples: firstInput.length, medianMs: median(firstInput), groups: groupOutput(firstInputGroups) },
    rateLimitHits,
    partitions: [...partitions.values()],
    sample: { excludedOutsideWindow, excludedReturnCohorts, orphanEvents, invalidRelationships, excludedTestVisits: testVisits.size },
    limitations: ['默认关闭，只有主动同意的参与者子样本；不能代表全站真实转化率。', '反馈为自报，不能鉴定真人真实性。', '缓存分类仅代表文档缓存状态。', '清除存储或多设备可能拆分同一人；刷新会形成新访问。', '中断和本页队列可能造成事件丢失；上传可乱序，UTC日界与30日窗口会使首次游玩日缺证。'],
  };
}

// Only a first consented game explicitly marked by the new client is eligible.
// Arrival order, a fresh visit and an old v1 row cannot establish which game was first.
function firstQuickSummary(runs, visits, playerDays, runStarts, runKey, asOfDay) {
  const candidates = new Map();
  for (const run of runs.values()) {
    if (run.firstPlay !== true) continue;
    const id = run.participantId;
    candidates.set(id, candidates.has(id) ? null : run);
  }
  let starts = 0, wins = 0, deaths = 0, quits = 0, replays = 0, pending = 0, returns = 0;
  const deathsByStage = [0, 0, 0, 0, 0];
  for (const [id, run] of candidates) {
    if (!run || playerDays.get(id) !== run.day) continue;
    const visit = visits.get(`${id}|${run.visitId}`);
    if (visit.data.firstPlayDay) continue;
    const end = run.settlement;
    if ((!end && run.ends.length) || (end && (end.day < run.day || end.stage > 4
      || (end.outcome === 'victory' && end.stage !== 4)))) continue;
    starts++;
    if (end?.outcome === 'victory') wins++;
    if (end?.outcome === 'death') { deaths++; deathsByStage[end.stage]++; }
    if (end?.outcome === 'quit') quits++;
    if (end && end.outcome !== 'quit' && run.restarts.some(nextId => {
      const next = runs.get(runKey(id, run.visitId, nextId));
      return next.mode === 'quick' && next.day >= end.day;
    })) replays++;
    const tomorrow = plusDay(run.day);
    if (tomorrow >= asOfDay) pending++;
    else if (runStarts.has(`${id}|${tomorrow}`)) returns++;
  }
  return { starts, wins, deaths, deathsByStage, quits, unfinished: starts - wins - deaths - quits,
    excluded: candidates.size - starts, settled: rate(wins + deaths, starts), victory: rate(wins, starts),
    playAgain: rate(replays, wins + deaths), nextDayStart: { ...rate(returns, starts - pending), pending } };
}

function minDay(a, b) { return !a || b < a ? b : a; }
function plusDay(day) { return new Date(Date.parse(`${day}T00:00:00.000Z`) + 86400000).toISOString().slice(0, 10); }
function groupOutput(groups) { return [...groups.values()].map(({ device, network, cache, values }) => ({ device, network, cache, samples: values.length, medianMs: median(values) })); }
