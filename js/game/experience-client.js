import { ActivePlayClock } from './active-play-clock.js';
import { DAILY_RULE_VERSION } from './daily-challenge.js';
import { normalizeExperienceBatch } from '../shared/experience-metrics.js';

export const EXPERIENCE_KEY = 'prism-era-experience-v1';
const DAY_MS = 86400000;
const MAX_QUEUE = 64;
const RULES = Object.freeze({ quick: 'quick-v2', daily: DAILY_RULE_VERSION, normal: 'ranked-v2',
  survival: 'ranked-v2', resumed: 'campaign-resume-v1' });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// First-party, optional telemetry. No score/name/input trace is accepted here.
export class ExperienceClient {
  constructor(options = {}) {
    try { this.storage = options.storage ?? globalThis.localStorage; } catch { this.storage = null; }
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? (() => globalThis.crypto.randomUUID());
    this.schedule = options.schedule ?? ((callback) => setTimeout(callback, 500));
    this.cancelSchedule = options.cancelSchedule ?? (handle => clearTimeout(handle));
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.privacyBlocked = options.privacyBlocked ?? (() => globalThis.navigator?.globalPrivacyControl === true
      || globalThis.navigator?.doNotTrack === '1' || globalThis.window?.doNotTrack === '1');
    this.context = options.context ?? { device: 'unknown', network: 'unknown', cache: 'unknown' };
    this.onChange = options.onChange ?? (() => {});
    this.pendingEvents = [];
    this.clock = new ActivePlayClock();
    this.generation = 0;
    this.enabled = false;
    this.status = 'off';
    this.readyMs = null;
    this.dropped = 0;
  }

  readPreference() {
    if (!this.storage) throw new Error('Experience storage unavailable');
    const raw = this.storage.getItem(EXPERIENCE_KEY);
    if (!raw) return null;
    if (raw.length > 1024) throw new Error('Invalid experience preference');
    const value = JSON.parse(raw);
    if (!value || value.version !== 1 || typeof value.consent !== 'boolean') throw new Error('Invalid preference version');
    const keys = value.consent ? ['version', 'consent', 'participantId', 'firstVisitDay', 'firstPlayDay', 'expiresAt']
      : ['version', 'consent'];
    if (Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) throw new Error('Unknown preference fields');
    if (value.consent && (!UUID.test(value.participantId) || !validDay(value.firstVisitDay)
      || value.firstVisitDay > utcDay(this.now())
      || (value.firstPlayDay !== null && (!validDay(value.firstPlayDay) || value.firstPlayDay < value.firstVisitDay
        || value.firstPlayDay > utcDay(this.now())))
      || !Number.isSafeInteger(value.expiresAt)
      || value.expiresAt > Date.parse(value.firstVisitDay) + 31 * DAY_MS)) throw new Error('Invalid preference');
    return value;
  }

  async initialize() {
    try {
      const preference = this.readPreference();
      if (preference?.consent && preference.expiresAt > this.now()) return this.setConsent(true);
      if (preference?.consent) this.status = 'expired';
    } catch { this.status = 'storage-error'; }
    this.notify();
    return false;
  }

  async setConsent(consent) {
    if (consent !== true) {
      this.stop('off');
      try { this.storage.setItem(EXPERIENCE_KEY, JSON.stringify({ version: 1, consent: false })); }
      catch { this.status = 'withdrawal-unsaved'; }
      this.notify();
      return true;
    }
    if (this.enabled) return true;
    if (this.testVisit) { this.notify(); return false; }
    this.stop('checking');
    const generation = this.generation;
    let phase = 'storage';
    try {
      if (this.privacyBlocked()) { this.status = 'privacy-blocked'; return false; }
      const saved = this.readPreference();
      this.notify();
      phase = 'network';
      const availability = await this.request('GET');
      if (generation !== this.generation) return false;
      if (this.testVisit) { this.status = 'off'; return false; }
      if (this.privacyBlocked()) { this.status = 'privacy-blocked'; return false; }
      if (availability?.enabled !== true || availability.version !== 1) { this.status = 'unavailable'; return false; }
      phase = 'storage';
      const profile = saved?.consent && saved.expiresAt > this.now() ? saved : {
        version: 1, consent: true, participantId: this.createId(), firstVisitDay: utcDay(this.now()),
        firstPlayDay: null, expiresAt: Math.floor(this.now()) + 30 * DAY_MS
      };
      const visitId = this.createId();
      if (!UUID.test(profile.participantId) || !UUID.test(visitId)) throw new Error('Random identity unavailable');
      // Persistence is required: never silently create a new visitor every refresh.
      this.storage.setItem(EXPERIENCE_KEY, JSON.stringify(profile));
      this.profile = profile;
      this.visitId = visitId;
    this.activityDay = utcDay(this.now());
      this.enabled = true;
      this.status = 'pending';
      this.readySent = false;
      this.inputSent = false;
      this.emit('visit', { firstVisitDay: profile.firstVisitDay, firstPlayDay: profile.firstPlayDay, ...this.context });
      if (this.readyMs !== null) this.markReady(this.readyMs);
      return this.enabled;
    } catch {
      if (generation === this.generation) this.status = phase === 'storage' ? 'storage-error' : 'failed';
      return false;
    } finally { if (generation === this.generation) this.notify(); }
  }

  stop(status = 'off') {
    this.generation += 1;
    this.controller?.abort();
    this.cancelSchedule(this.timer);
    this.timer = null;
    this.inFlight = null;
    this.enabled = false;
    this.profile = null;
    this.visitId = null;
    this.pendingEvents = [];
    this.run = null;
    this.previousEnd = null;
    this.clock.reset();
    this.status = status;
  }

  // A storage event never opts a second tab in. It may only withdraw its consent.
  syncPreference() {
    try {
      const value = this.readPreference();
      if (!value?.consent || value.expiresAt <= this.now()
        || (this.profile && value.participantId !== this.profile.participantId)) this.stop('off');
    } catch { this.stop('storage-error'); }
    this.notify();
  }

  markReady(ms) {
    if (!Number.isFinite(ms) || ms < 0 || ms > 8 * 60 * 60 * 1000) return;
    this.readyMs ??= Math.round(ms);
    if (this.enabled && !this.readySent) this.readySent = this.emit('ready', { ms: this.readyMs });
  }

  markFirstInput(ms) {
    if (this.enabled && !this.inputSent && Number.isFinite(ms) && ms >= 0 && ms <= 8 * 60 * 60 * 1000) {
      this.inputSent = true;
      this.emit('first_input', { ms: Math.round(ms) });
    }
  }

  startRun(mode, timestamp) {
    if (!this.enabled || this.testVisit || !Object.hasOwn(RULES, mode)) return;
    if (this.run && !this.run.ended) this.endRun('quit', this.run.stage, timestamp);
    if (!this.enabled) return;
    let firstPlay = false;
    if (!this.profile.firstPlayDay) {
      try {
        // Preserve an earlier first-play date written by another same-identity tab.
        const saved = this.readPreference();
        if (!saved?.consent || saved.participantId !== this.profile.participantId) { this.stop(); this.notify(); return; }
        firstPlay = saved.firstPlayDay === null;
        this.profile.firstPlayDay = saved.firstPlayDay ?? utcDay(this.now());
        this.storage.setItem(EXPERIENCE_KEY, JSON.stringify(this.profile));
      } catch { this.stop('storage-error'); this.notify(); return; }
    }
    let id;
    try { id = this.createId(); if (!UUID.test(id)) throw new Error('Random identity unavailable'); }
    catch { this.stop('failed'); this.notify(); return; }
    this.run = { id, mode, stage: 0, activeMs: 0, minuteSent: false, ended: false, feedbackId: null, feedbackSent: false };
    this.clock.reset();
    this.clock.sample(timestamp, true);
    this.emit('run_start', { runId: id, mode, ruleVersion: RULES[mode], ...(mode === 'quick' && { firstPlay }) });
    if (this.previousEnd) this.emit('restart', { previousRunId: this.previousEnd, runId: id });
    this.previousEnd = null;
    this.notify();
  }

  sample(timestamp, active, stage) {
    if (!this.enabled || !this.run || this.run.ended) return;
    this.run.stage = normalizeStage(stage);
    this.run.activeMs += this.clock.sample(timestamp, active);
    if (!this.run.minuteSent && this.run.activeMs >= 60000) {
      this.run.minuteSent = true;
      this.emit('run_minute', { runId: this.run.id });
    }
  }

  endRun(outcome, stage, timestamp) {
    if (!this.enabled || !this.run || this.run.ended || !['victory', 'death', 'quit'].includes(outcome)) return;
    this.sample(timestamp, false, stage);
    if (!this.enabled || !this.run) return;
    this.run.ended = true;
    this.run.outcome = outcome;
    this.previousEnd = outcome === 'quit' ? null : this.run.id;
    this.emit('run_end', { runId: this.run.id, outcome, stage: normalizeStage(stage) });
    this.notify();
  }

  feedback({ relaxed = null, understood = null } = {}) {
    if (!this.enabled || !this.run?.ended || this.run.outcome === 'quit' || this.run.feedbackId) return false;
    if (![null, 1, 2, 3].includes(relaxed) || ![null, 1, 2, 3].includes(understood)) return false;
    if (this.run.outcome !== 'death') understood = null;
    if (relaxed === null && understood === null) return false;
    const id = this.emit('feedback', { runId: this.run.id, relaxed, understood });
    if (!id) return false;
    this.run.feedbackId = id;
    this.notify();
    return true;
  }

  rateLimited(mode) {
    if (mode === 'normal' || mode === 'survival') this.emit('rate_limit', { mode });
  }

  recordGameplayAction() {
    if (!this.enabled || !this.run || this.run.ended) return;
    const day = utcDay(this.now());
    if (day === this.activityDay) return;
    this.activityDay = day;
    this.emit('active_day', { runId: this.run.id });
  }

  emit(type, data) {
    if (!this.enabled || (this.testVisit && type !== 'test_visit')) return false;
    if (this.profile.expiresAt <= this.now() || this.privacyBlocked()) { this.stop('expired'); this.notify(); return false; }
    if (this.pendingEvents.length >= MAX_QUEUE) { this.dropped += 1; this.notify(); return false; }
    let event;
    try {
      event = { id: this.createId(), visitId: this.visitId, day: utcDay(this.now()), type, data };
      normalizeExperienceBatch({ version: 1, participantId: this.profile.participantId, events: [event] }, { now: this.now() });
    } catch { this.stop('failed'); this.notify(); return false; }
    this.pendingEvents.push(event);
    this.status = 'pending';
    this.queueFlush();
    this.notify();
    return event.id;
  }

  queueFlush() {
    if (this.timer != null || this.inFlight || !this.enabled) return;
    this.timer = this.schedule(() => { this.timer = null; void this.flush(); });
  }

  async flush({ keepalive = false } = {}) {
    if (!this.enabled) return false;
    this.syncPreference();
    if (!this.enabled) return false;
    if (this.inFlight) return this.inFlight;
    if (!this.pendingEvents.length) return true;
    if (this.privacyBlocked() || this.profile.expiresAt <= this.now()) { this.stop('expired'); this.notify(); return false; }
    this.cancelSchedule(this.timer);
    this.timer = null;
    const generation = this.generation;
    const operation = Promise.resolve().then(async () => {
      try {
        // At most four bounded requests per flush, even if gameplay keeps producing events.
        for (let batch = 0; batch < 4 && this.pendingEvents.length; batch++) {
          this.syncPreference();
          if (!this.enabled || generation !== this.generation) return false;
          const events = this.pendingEvents.slice(0, 16);
          const payload = normalizeExperienceBatch({ version: 1, participantId: this.profile.participantId, events }, { now: this.now() });
          const receipt = await this.request('POST', payload, keepalive);
          if (generation !== this.generation) return false;
          const ids = new Set(events.map(event => event.id));
          if (!Array.isArray(receipt?.accepted) || receipt.accepted.length !== ids.size
            || new Set(receipt.accepted).size !== ids.size || receipt.accepted.some(id => !ids.has(id))) throw new Error('Mismatched receipt');
          this.pendingEvents = this.pendingEvents.filter(event => !ids.has(event.id));
          if (this.run?.feedbackId && ids.has(this.run.feedbackId)) this.run.feedbackSent = true;
          if (this.testMarkerId && ids.has(this.testMarkerId)) this.testMarkerConfirmed = true;
        }
        this.status = this.pendingEvents.length ? 'pending' : 'sent';
        return true;
      } catch {
        if (generation === this.generation) this.status = 'failed';
        return false;
      } finally {
        if (generation === this.generation) {
          this.inFlight = null;
          this.notify();
          if (this.status === 'pending') this.queueFlush();
        }
      }
    });
    this.inFlight = operation;
    return operation;
  }

  async request(method, payload, keepalive = false) {
    const controller = new AbortController();
    this.controller = controller;
    let rejectAbort;
    const aborted = new Promise((_, reject) => { rejectAbort = () => reject(new Error('Experience request aborted')); });
    controller.signal.addEventListener('abort', rejectAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await Promise.race([aborted, (async () => {
        const response = await this.fetchImpl('/api/experience', { method, signal: controller.signal, keepalive,
          credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
          ...(payload ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) } : {}) });
        if (!response.ok) throw new Error('Experience request failed: ' + response.status);
        return response.json();
      })()]);
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', rejectAbort);
      if (this.controller === controller) this.controller = null;
    }
  }

  getView() {
    const canFeedback = this.enabled && this.run?.ended && this.run.outcome !== 'quit';
    return { consented: this.enabled, status: this.status, queued: this.pendingEvents.length, dropped: this.dropped,
      testExclusion: !this.testVisit ? null : !this.testMarkerRequired ? 'off' : this.testMarkerConfirmed ? 'confirmed'
        : this.status === 'failed' || !this.enabled ? 'unconfirmed' : 'pending',
      canFeedback: Boolean(canFeedback), death: canFeedback && this.run.outcome === 'death',
      feedbackStatus: !canFeedback ? 'unavailable' : this.run.feedbackSent ? 'sent' : this.run.feedbackId ? 'queued' : 'ready' };
  }

  notify() {
    try { this.onChange(this.getView()); } catch { /* Optional UI must not interrupt gameplay. */ }
  }

  excludeTestVisit() {
    if (this.testVisit) return;
    this.testVisit = true;
    this.run = this.previousEnd = null;
    this.clock.reset();
    this.pendingEvents.length = 0;
    this.testMarkerRequired = this.enabled;
    // An already in-flight normal batch may arrive; the server excludes the whole visit.
    if (this.enabled) this.testMarkerId = this.emit('test_visit', {});
    this.notify();
  }
}

function utcDay(now) { return new Date(now).toISOString().slice(0, 10); }
function validDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && utcDay(Date.parse(value)) === value;
}
function normalizeStage(stage) { return Number.isSafeInteger(stage) ? Math.max(0, Math.min(999, stage)) : 0; }
