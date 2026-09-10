import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeExperienceBatch } from '../js/shared/experience-metrics.js';
import { canonicalExperience, experienceError, experienceRows, experienceWindow,
  EXPERIENCE_CAPACITY, EXPERIENCE_PARTICIPANT_LIMIT } from '../js/shared/experience-storage-rules.js';

export class FileExperienceStore {
  constructor(path, options = {}) {
    this.path = resolve(path);
    this.now = options.now ?? Date.now;
    this.maxEvents = options.maxEvents ?? EXPERIENCE_CAPACITY;
    this.maxPerParticipant = options.maxPerParticipant ?? EXPERIENCE_PARTICIPANT_LIMIT;
    this.queue = Promise.resolve();
    this.rows = null;
  }

  accept(payload) {
    const now = this.now();
    const incoming = experienceRows(payload, now);
    const pending = this.queue.catch(() => {}).then(async () => {
      await this.load();
      const { firstDay, dayStart } = experienceWindow(now);
      const rows = this.rows.filter(row => row.event.day >= firstDay);
      const byId = new Map(rows.map(row => [row.event.id, row]));
      const additions = [];
      for (const row of incoming) {
        const existing = byId.get(row.event.id);
        if (existing) {
          if (canonicalExperience({ participantId: existing.participantId, event: existing.event }) !== canonicalExperience(row)) {
            throw experienceError(409, '统计事件与原记录不一致。');
          }
        } else additions.push({ ...row, receivedAt: now });
      }
      if (rows.length + additions.length > this.maxEvents
        || rows.filter(row => row.participantId === payload.participantId && row.receivedAt >= dayStart).length + additions.length > this.maxPerParticipant) {
        throw experienceError(429, '统计接收已达限额，游戏不受影响。');
      }
      if (additions.length || rows.length !== this.rows.length) {
        const next = [...rows, ...additions];
        await this.persist(next);
        this.rows = next;
      }
      return { accepted: incoming.map(row => row.event.id) };
    });
    this.queue = pending;
    return pending;
  }

  async load() {
    if (this.rows !== null) return;
    let raw;
    try {
      if ((await stat(this.path)).size > 32 * 1024 * 1024) throw new Error('Experience file too large');
      raw = await readFile(this.path, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') { this.rows = []; return; }
      throw error;
    }
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !Array.isArray(data.rows) || Object.keys(data).sort().join(',') !== 'rows,version'
      || data.rows.length > this.maxEvents) throw new Error('Invalid experience archive');
    const ids = new Set();
    for (const row of data.rows) {
      if (!row || Object.keys(row).sort().join(',') !== 'event,participantId,receivedAt'
        || !Number.isSafeInteger(row.receivedAt) || row.receivedAt < 0 || ids.has(row.event?.id)) throw new Error('Invalid experience row');
      // Validate expired data too, without silently replacing a corrupt archive.
      normalizeExperienceBatch({ version: 1, participantId: row.participantId, events: [row.event] },
        { now: Date.parse(row.event?.day) });
      ids.add(row.event.id);
    }
    this.rows = data.rows;
  }

  async persist(rows) {
    const contents = JSON.stringify({ version: 1, rows });
    if (Buffer.byteLength(contents) > 32 * 1024 * 1024) throw experienceError(429, '统计存储已达限额。');
    await mkdir(dirname(this.path), { recursive: true });
    const temporary = this.path + '.tmp-' + randomUUID();
    try {
      await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 });
      await rename(temporary, this.path);
    } finally { await rm(temporary, { force: true }).catch(() => {}); }
  }
}
