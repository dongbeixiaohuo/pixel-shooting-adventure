import { canonicalExperience, experienceError, experienceRows, experienceWindow,
  EXPERIENCE_CAPACITY, EXPERIENCE_PARTICIPANT_LIMIT } from '../js/shared/experience-storage-rules.js';

export class D1ExperienceStore {
  constructor(database, options = {}) {
    if (!database) throw experienceError(503, '匿名统计暂未就绪。');
    this.database = database;
    this.now = options.now ?? Date.now;
    this.maxEvents = options.maxEvents ?? EXPERIENCE_CAPACITY;
    this.maxPerParticipant = options.maxPerParticipant ?? EXPERIENCE_PARTICIPANT_LIMIT;
  }

  async accept(payload) {
    const now = this.now(), incoming = experienceRows(payload, now);
    const { firstDay, dayStart } = experienceWindow(now);
    const ids = incoming.map(row => row.event.id);
    const find = () => this.database.prepare('SELECT id, payload FROM experience_events WHERE id IN (' + ids.map(() => '?').join(',') + ')')
      .bind(...ids).all();
    const checkExisting = (result) => {
      const existing = new Map((result.results ?? []).map(row => [row.id, row.payload]));
      for (const row of incoming) if (existing.has(row.event.id) && existing.get(row.event.id) !== canonicalExperience(row)) {
        throw experienceError(409, '统计事件与原记录不一致。');
      }
      return existing;
    };
    const counts = () => this.database.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN participant_id = ? AND received_at >= ? THEN 1 ELSE 0 END), 0) AS participant FROM experience_events WHERE event_day >= ?')
      .bind(payload.participantId, dayStart, firstDay).first();
    const checkCapacity = (count, added) => {
      if (Number(count.total) + added > this.maxEvents || Number(count.participant) + added > this.maxPerParticipant) {
        throw experienceError(429, '统计接收已达限额，游戏不受影响。');
      }
    };
    let existing;
    try { existing = checkExisting(await find()); checkCapacity(await counts(), incoming.length - existing.size); }
    catch (error) { if (error.statusCode) throw error; throw experienceError(503, '匿名统计暂未就绪。'); }
    const statements = [this.database.prepare('DELETE FROM experience_events WHERE event_day < ?').bind(firstDay)];
    for (const row of incoming) {
      const serialized = canonicalExperience(row);
      statements.push(this.database.prepare(
        'INSERT INTO experience_events (id, participant_id, event_day, payload, received_at) VALUES (?, ?, ?, '
        + 'CASE WHEN EXISTS (SELECT 1 FROM experience_events WHERE id = ?) OR '
        + '((SELECT COUNT(*) FROM experience_events) < ? AND (SELECT COUNT(*) FROM experience_events WHERE participant_id = ? AND received_at >= ?) < ?) '
        + 'THEN ? ELSE NULL END, ?) ON CONFLICT(id) DO UPDATE SET payload = '
        + 'CASE WHEN experience_events.participant_id = excluded.participant_id AND experience_events.payload = excluded.payload THEN experience_events.payload ELSE NULL END'
      ).bind(row.event.id, row.participantId, row.event.day, row.event.id, this.maxEvents,
        row.participantId, dayStart, this.maxPerParticipant, serialized, now));
    }
    try { await this.database.batch(statements); }
    catch {
      // A concurrent conflicting ID or capacity change must roll back the whole batch.
      try { existing = checkExisting(await find()); checkCapacity(await counts(), incoming.length - existing.size); }
      catch (error) { if (error.statusCode) throw error; }
      throw experienceError(503, '匿名统计暂时保存失败，可稍后重试。');
    }
    return { accepted: ids };
  }
}
