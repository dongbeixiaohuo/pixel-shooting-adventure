import {
  DEVICE_TICKET_LIMIT,
  IP_TICKET_LIMIT,
  LEGACY_RULE_VERSION,
  SCORE_ARCHIVE_LIMIT,
  TICKET_RATE_WINDOW_MS,
  createRuleError,
  createRunTicket,
  getWeeklyChallenge,
  getSubmissionReceipt,
  normalizeLeaderboardSubmission,
  normalizeLeaderboardSelection
} from '../js/shared/leaderboard-rules.js';

import { D1ExperienceStore } from './experience-store.js';
import { createExperienceIngressLimiter } from '../js/shared/experience-storage-rules.js';

const BODY_LIMIT = 32 * 1024;
const SCHEMA_READY = new WeakMap();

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
      ready = verifyDatabaseSchema(this.database).catch((error) => {
        SCHEMA_READY.delete(this.database);
        throw error;
      });
      SCHEMA_READY.set(this.database, ready);
    }
    await ready;
  }

  async list(board = 'weekly', selection = {}) {
    await this.ensureSchema();
    const { mode, ruleVersion } = normalizeLeaderboardSelection(selection);
    const weekly = board !== 'all_time';
    const statement = weekly
      ? this.database.prepare(`${ENTRY_SELECT}
          WHERE mode = ? AND rule_version = ? AND challenge_id = ?
          ORDER BY rank_score DESC, created_at ASC
          LIMIT 10`).bind(mode, ruleVersion, this.getChallenge().id)
      : this.database.prepare(`${ENTRY_SELECT}
          WHERE mode = ? AND rule_version = ?
          ORDER BY score DESC, created_at ASC
          LIMIT 10`).bind(mode, ruleVersion);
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
        run_id, mode, rule_version, device_id, client_ip, challenge_id, issued_at, expires_at, used_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, NULL
      WHERE (
        SELECT COUNT(*) FROM run_tickets WHERE device_id = ? AND issued_at >= ?
      ) < ? AND (
        SELECT COUNT(*) FROM run_tickets WHERE client_ip = ? AND issued_at >= ?
      ) < ?
    `).bind(
      ticket.runId,
      ticket.mode,
      ticket.ruleVersion,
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
      mode: ticket.mode,
      ruleVersion: ticket.ruleVersion,
      challengeId: ticket.challengeId,
      issuedAt: ticket.issuedAt,
      expiresAt: ticket.expiresAt,
      challenge: getWeeklyChallenge(ticket.issuedAt)
    };
  }

  async submit(payload) {
    await this.ensureSchema();
    const now = this.now();
    const ticket = await this.getTicket(payload?.runId);
    const receipt = getSubmissionReceipt(payload, ticket, now);
    if (receipt) return this.submissionResponse(receipt, true);
    const normalized = normalizeLeaderboardSubmission(payload, ticket, now);

    const entry = { id: this.createId(), ...normalized };
    const receiptJson = JSON.stringify(entry);
    const claimStatement = this.database.prepare(`
      UPDATE run_tickets
      SET used_at = ?, receipt_json = ?
      WHERE run_id = ? AND used_at IS NULL AND expires_at >= ?
    `).bind(now, receiptJson, ticket.runId, now);

    const insertStatement = this.database.prepare(`
      INSERT INTO leaderboard_entries (
        id, run_id, challenge_id, name, build, score, level, mode,
        max_combo, perfect_dodges, outcome, duration_ms, rank_score,
        build_code, created_at, rule_version
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM run_tickets WHERE run_id = ? AND receipt_json = ?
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
      entry.ruleVersion,
      ticket.runId,
      receiptJson
    );
    const pruneStatement = this.database.prepare(`
      DELETE FROM leaderboard_entries
      WHERE id IN (
        SELECT id FROM leaderboard_entries
        WHERE mode = ? AND rule_version = ?
        ORDER BY score DESC, created_at ASC
        LIMIT -1 OFFSET ?
      )
    `).bind(entry.mode, entry.ruleVersion, SCORE_ARCHIVE_LIMIT);

    let claimed;
    let inserted;
    try {
      [claimed, inserted] = await this.database.batch([
        claimStatement,
        insertStatement,
        pruneStatement
      ]);
    } catch (error) {
      const latestTicket = await this.getTicket(ticket.runId).catch(() => null);
      const committed = getSubmissionReceipt(payload, latestTicket, now);
      if (committed) return this.submissionResponse(committed, true);
      throw error;
    }
    if (Number(claimed.meta?.changes ?? 0) !== 1 || Number(inserted.meta?.changes ?? 0) !== 1) {
      const committed = getSubmissionReceipt(payload, await this.getTicket(ticket.runId), now);
      if (committed) return this.submissionResponse(committed, true);
      throw createRuleError(409, '赛程票据不存在或已经结算。');
    }

    return this.submissionResponse(entry, false);
  }

  async getTicket(runId) {
    const row = await this.database.prepare(`
      SELECT run_id, mode, rule_version, device_id, challenge_id, issued_at, expires_at, used_at, receipt_json
      FROM run_tickets WHERE run_id = ?
    `).bind(String(runId ?? '')).first();
    return row ? mapTicketRow(row) : null;
  }

  async submissionResponse(entry, replayed) {
    const entries = await this.list('weekly', entry);
    const rankIndex = entries.findIndex((candidate) => candidate.id === entry.id);
    return {
      entry,
      replayed,
      rank: rankIndex >= 0 ? rankIndex + 1 : null,
      board: 'weekly',
      mode: entry.mode,
      ruleVersion: entry.ruleVersion,
      challenge: this.getChallenge(),
      entries
    };
  }
}

export function createLeaderboardWorker(options = {}) {
  const allowExperience = createExperienceIngressLimiter(options.now);
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      try {
        if (url.pathname === '/api/experience') {
          const enabled = env.EXPERIENCE_METRICS_ENABLED === 'true' && Boolean(env.DB);
          if (request.method === 'GET') {
            let ready = enabled;
            if (ready) {
              try { await env.DB.prepare('SELECT id, participant_id, event_day, payload, received_at FROM experience_events LIMIT 0').all(); }
              catch { ready = false; }
            }
            return jsonResponse({ enabled: ready, version: 1 });
          }
          if (request.method !== 'POST') return methodNotAllowed('GET, POST');
          if (!enabled) return jsonResponse({ error: '匿名统计未开启，游戏不受影响。' }, 503);
          const payload = await readJsonBody(request);
          if (!allowExperience(getRequestClientIp(request))) return jsonResponse({ error: '统计接收过于频繁。' }, 429);
          return jsonResponse(await new D1ExperienceStore(env.DB, options).accept(payload));
        }
        const store = options.createStore?.(env) ?? new D1LeaderboardStore(env.DB, options);
        if (url.pathname === '/api/runs') {
          if (request.method !== 'POST') return methodNotAllowed('POST');
          return jsonResponse(await store.start(await readJsonBody(request), getRequestClientIp(request)), 201);
        }
        if (url.pathname === '/api/leaderboard') {
          if (request.method === 'GET') {
            const board = url.searchParams.get('board') === 'all_time' ? 'all_time' : 'weekly';
            const selection = normalizeLeaderboardSelection({
              mode: url.searchParams.get('mode') ?? undefined,
              ruleVersion: url.searchParams.get('ruleVersion') ?? undefined
            });
            return jsonResponse({
              entries: await store.list(board, selection),
              board,
              ...selection,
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
  rule_version AS ruleVersion,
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
    ruleVersion: row.rule_version ?? LEGACY_RULE_VERSION,
    deviceId: row.device_id,
    challengeId: row.challenge_id,
    issuedAt: Number(row.issued_at),
    expiresAt: Number(row.expires_at),
    usedAt: row.used_at == null ? null : Number(row.used_at),
    receipt: row.receipt_json == null ? null : JSON.parse(row.receipt_json)
  };
}

async function verifyDatabaseSchema(database) {
  try {
    await database.prepare('SELECT client_ip, receipt_json, rule_version FROM run_tickets LIMIT 0').all();
    await database.prepare('SELECT id, rule_version FROM leaderboard_entries LIMIT 0').all();
  } catch {
    throw createRuleError(503, '排行榜暂未就绪，请稍后重试。');
  }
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
