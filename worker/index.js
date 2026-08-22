import {
  DEVICE_TICKET_LIMIT,
  IP_TICKET_LIMIT,
  SCORE_ARCHIVE_LIMIT,
  TICKET_RATE_WINDOW_MS,
  createRuleError,
  createRunTicket,
  getWeeklyChallenge,
  normalizeLeaderboardSubmission
} from '../js/shared/leaderboard-rules.js';

const BODY_LIMIT = 32 * 1024;
const SCHEMA_READY = new WeakMap();

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS run_tickets (
    run_id TEXT PRIMARY KEY,
    mode TEXT NOT NULL,
    device_id TEXT NOT NULL,
    challenge_id TEXT NOT NULL,
    issued_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS leaderboard_entries (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL UNIQUE,
    challenge_id TEXT NOT NULL,
    name TEXT NOT NULL,
    build TEXT NOT NULL,
    score INTEGER NOT NULL,
    level INTEGER NOT NULL,
    mode TEXT NOT NULL,
    max_combo INTEGER NOT NULL,
    perfect_dodges INTEGER NOT NULL,
    outcome TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    rank_score INTEGER NOT NULL,
    build_code TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_run_tickets_device_issued ON run_tickets(device_id, issued_at)',
  'CREATE INDEX IF NOT EXISTS idx_entries_challenge_rank ON leaderboard_entries(challenge_id, rank_score DESC, created_at ASC)',
  'CREATE INDEX IF NOT EXISTS idx_entries_score ON leaderboard_entries(score DESC, created_at ASC)'
];
const CLIENT_IP_COLUMN = "ALTER TABLE run_tickets ADD COLUMN client_ip TEXT NOT NULL DEFAULT 'unknown'";
const CLIENT_IP_INDEX = 'CREATE INDEX IF NOT EXISTS idx_run_tickets_ip_issued ON run_tickets(client_ip, issued_at)';

export class D1LeaderboardStore {
  constructor(database, options = {}) {
    if (!database) throw createRuleError(503, '排行榜数据库暂不可用。');
    this.database = database;
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? (() => globalThis.crypto.randomUUID());
  }

  getChallenge() {
    return getWeeklyChallenge(this.now());
  }

  async ensureSchema() {
    let ready = SCHEMA_READY.get(this.database);
    if (!ready) {
      ready = ensureDatabaseSchema(this.database).catch((error) => {
        SCHEMA_READY.delete(this.database);
        throw error;
      });
      SCHEMA_READY.set(this.database, ready);
    }
    await ready;
  }

  async list(board = 'weekly') {
    await this.ensureSchema();
    const weekly = board !== 'all_time';
    const statement = weekly
      ? this.database.prepare(`${ENTRY_SELECT}
          WHERE challenge_id = ?
          ORDER BY rank_score DESC, created_at ASC
          LIMIT 10`).bind(this.getChallenge().id)
      : this.database.prepare(`${ENTRY_SELECT}
          ORDER BY score DESC, created_at ASC
          LIMIT 10`);
    const result = await statement.all();
    return (result.results ?? []).map(mapEntryRow);
  }

  async start(payload, clientIp = 'unknown') {
    await this.ensureSchema();
    const now = this.now();
    const ticket = createRunTicket(payload, { now, runId: this.createId() });
    const normalizedIp = normalizeClientIp(clientIp);
    const insertStatement = this.database.prepare(`
      INSERT INTO run_tickets (
        run_id, mode, device_id, client_ip, challenge_id, issued_at, expires_at, used_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, NULL
      WHERE (
        SELECT COUNT(*) FROM run_tickets WHERE device_id = ? AND issued_at >= ?
      ) < ? AND (
        SELECT COUNT(*) FROM run_tickets WHERE client_ip = ? AND issued_at >= ?
      ) < ?
    `).bind(
      ticket.runId,
      ticket.mode,
      ticket.deviceId,
      normalizedIp,
      ticket.challengeId,
      ticket.issuedAt,
      ticket.expiresAt,
      ticket.deviceId,
      now - TICKET_RATE_WINDOW_MS,
      DEVICE_TICKET_LIMIT,
      normalizedIp,
      now - TICKET_RATE_WINDOW_MS,
      IP_TICKET_LIMIT
    );
    const pruneStatement = this.database.prepare(`
      DELETE FROM run_tickets
      WHERE expires_at < ? OR (used_at IS NOT NULL AND used_at < ?)
    `).bind(now, now - 7 * 24 * 60 * 60 * 1000);
    const [created] = await this.database.batch([insertStatement, pruneStatement]);
    if (Number(created.meta?.changes ?? 0) !== 1) {
      throw createRuleError(429, '该设备或网络创建赛程过于频繁，请稍后重试。');
    }

    return {
      runId: ticket.runId,
      challengeId: ticket.challengeId,
      issuedAt: ticket.issuedAt,
      expiresAt: ticket.expiresAt,
      challenge: getWeeklyChallenge(ticket.issuedAt)
    };
  }

  async submit(payload) {
    await this.ensureSchema();
    const now = this.now();
    const row = await this.database.prepare(`
      SELECT run_id, mode, device_id, challenge_id, issued_at, expires_at, used_at
      FROM run_tickets
      WHERE run_id = ?
    `).bind(String(payload?.runId ?? '')).first();
    const ticket = row ? mapTicketRow(row) : null;
    const normalized = normalizeLeaderboardSubmission(payload, ticket, now);

    const claimStatement = this.database.prepare(`
      UPDATE run_tickets
      SET used_at = ?
      WHERE run_id = ? AND used_at IS NULL AND expires_at >= ?
    `).bind(now, ticket.runId, now);

    const entry = { id: this.createId(), ...normalized };
    const insertStatement = this.database.prepare(`
      INSERT INTO leaderboard_entries (
        id, run_id, challenge_id, name, build, score, level, mode,
        max_combo, perfect_dodges, outcome, duration_ms, rank_score,
        build_code, created_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM run_tickets WHERE run_id = ? AND used_at = ?
      )
    `).bind(
      entry.id,
      entry.runId,
      entry.challengeId,
      entry.name,
      entry.build,
      entry.score,
      entry.level,
      entry.mode,
      entry.maxCombo,
      entry.perfectDodges,
      entry.outcome,
      entry.durationMs,
      entry.rankScore,
      entry.buildCode,
      entry.createdAt,
      ticket.runId,
      now
    );
    const pruneStatement = this.database.prepare(`
      DELETE FROM leaderboard_entries
      WHERE id IN (
        SELECT id FROM leaderboard_entries
        ORDER BY score DESC, created_at ASC
        LIMIT -1 OFFSET ?
      )
    `).bind(SCORE_ARCHIVE_LIMIT);

    let claimed;
    let inserted;
    try {
      [claimed, inserted] = await this.database.batch([
        claimStatement,
        insertStatement,
        pruneStatement
      ]);
    } catch (error) {
      const latestTicket = await this.database.prepare(`
        SELECT used_at FROM run_tickets WHERE run_id = ?
      `).bind(ticket.runId).first().catch(() => null);
      if (latestTicket?.used_at != null) {
        throw createRuleError(409, '赛程票据不存在或已经结算。');
      }
      throw error;
    }
    if (Number(claimed.meta?.changes ?? 0) !== 1 || Number(inserted.meta?.changes ?? 0) !== 1) {
      throw createRuleError(409, '赛程票据不存在或已经结算。');
    }

    const entries = await this.list('weekly');
    const rankIndex = entries.findIndex((candidate) => candidate.id === entry.id);
    return {
      entry,
      rank: rankIndex >= 0 ? rankIndex + 1 : null,
      board: 'weekly',
      challenge: this.getChallenge(),
      entries
    };
  }
}

export function createLeaderboardWorker(options = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      try {
        const store = options.createStore?.(env) ?? new D1LeaderboardStore(env.DB, options);
        if (url.pathname === '/api/runs') {
          if (request.method !== 'POST') return methodNotAllowed('POST');
          return jsonResponse(await store.start(await readJsonBody(request), getRequestClientIp(request)), 201);
        }
        if (url.pathname === '/api/leaderboard') {
          if (request.method === 'GET') {
            const board = url.searchParams.get('board') === 'all_time' ? 'all_time' : 'weekly';
            return jsonResponse({
              entries: await store.list(board),
              board,
              challenge: store.getChallenge(),
              source: 'shared'
            });
          }
          if (request.method === 'POST') {
            return jsonResponse(await store.submit(await readJsonBody(request)), 201);
          }
          return methodNotAllowed('GET, POST');
        }
        if (url.pathname === '/api/challenge') {
          return jsonResponse({ challenge: store.getChallenge() });
        }
        if (url.pathname === '/api/health') {
          await store.ensureSchema?.();
          return jsonResponse({ ok: true, leaderboard: 'ticketed', storage: 'd1' });
        }
        if (env.ASSETS?.fetch) return env.ASSETS.fetch(request);
        return new Response('Not found', { status: 404 });
      } catch (error) {
        return jsonResponse({
          error: error?.statusCode ? error.message : '服务器暂时无法处理请求。'
        }, error?.statusCode ?? 500);
      }
    }
  };
}

const ENTRY_SELECT = `SELECT
  id,
  run_id AS runId,
  challenge_id AS challengeId,
  name,
  build,
  score,
  level,
  mode,
  max_combo AS maxCombo,
  perfect_dodges AS perfectDodges,
  outcome,
  duration_ms AS durationMs,
  rank_score AS rankScore,
  build_code AS buildCode,
  created_at AS createdAt
FROM leaderboard_entries`;

function mapEntryRow(row) {
  return {
    ...row,
    score: Number(row.score),
    level: Number(row.level),
    maxCombo: Number(row.maxCombo),
    perfectDodges: Number(row.perfectDodges),
    durationMs: Number(row.durationMs),
    rankScore: Number(row.rankScore),
    createdAt: Number(row.createdAt)
  };
}

function mapTicketRow(row) {
  return {
    runId: row.run_id,
    mode: row.mode,
    deviceId: row.device_id,
    challengeId: row.challenge_id,
    issuedAt: Number(row.issued_at),
    expiresAt: Number(row.expires_at),
    usedAt: row.used_at == null ? null : Number(row.used_at)
  };
}

async function ensureDatabaseSchema(database) {
  await database.batch(SCHEMA_STATEMENTS.map((sql) => database.prepare(sql)));
  try {
    await database.prepare(CLIENT_IP_COLUMN).run();
  } catch (error) {
    if (!/duplicate column/i.test(String(error?.message ?? error))) throw error;
  }
  await database.prepare(CLIENT_IP_INDEX).run();
}

async function readJsonBody(request) {
  validateJsonRequest(request);
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > BODY_LIMIT) throw createRuleError(413, '成绩数据过大。');
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > BODY_LIMIT) {
    throw createRuleError(413, '成绩数据过大。');
  }
  try {
    return JSON.parse(body);
  } catch {
    throw createRuleError(400, '成绩数据不是有效 JSON。');
  }
}

function validateJsonRequest(request) {
  const contentType = request.headers.get('content-type') ?? '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw createRuleError(415, '请求必须使用 application/json。');
  }

  const origin = request.headers.get('origin');
  if (!origin) return;
  try {
    if (new URL(origin).origin !== new URL(request.url).origin) {
      throw createRuleError(403, '禁止跨站提交成绩。');
    }
  } catch (error) {
    if (error.statusCode) throw error;
    throw createRuleError(403, '禁止跨站提交成绩。');
  }
}

function getRequestClientIp(request) {
  return normalizeClientIp(request.headers.get('cf-connecting-ip'));
}

function normalizeClientIp(value) {
  const normalized = String(value ?? '').trim();
  return normalized ? normalized.slice(0, 64) : 'unknown';
}

function methodNotAllowed(allow) {
  const response = jsonResponse({ error: '不支持该请求方式。' }, 405);
  response.headers.set('allow', allow);
  return response;
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

export default createLeaderboardWorker();
