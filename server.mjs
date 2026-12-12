import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FileExperienceStore } from './server/experience-store.mjs';
import { createExperienceIngressLimiter } from './js/shared/experience-storage-rules.js';
import {
  DEVICE_TICKET_LIMIT,
  IP_TICKET_LIMIT,
  LEGACY_RULE_VERSION,
  TICKET_RATE_WINDOW_MS,
  calculateWeeklyRankScore,
  createBuildCode,
  createRuleError,
  createRunTicket,
  getWeeklyChallenge,
  getSubmissionReceipt,
  normalizeLeaderboardSubmission,
  normalizeLeaderboardSelection,
  sanitizeText,
  sortLeaderboardEntries,
  trimLeaderboardArchive
} from './js/shared/leaderboard-rules.js';

const MODULE_ROOT = dirname(fileURLToPath(import.meta.url));
const BODY_LIMIT = 32 * 1024;
const PUBLIC_FILES = new Set(['index.html', 'style.css']);
const PUBLIC_DIRECTORIES = ['assets/', 'js/'];
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.vtt': 'text/vtt; charset=utf-8',
  '.wav': 'audio/wav',
  '.webm': 'video/webm',
  '.webp': 'image/webp'
};

export function createGameServer(options = {}) {
  const rootDir = resolve(options.rootDir ?? MODULE_ROOT);
  const logger = options.logger ?? console;
  const experienceEnabled = options.experienceEnabled ?? process.env.EXPERIENCE_METRICS_ENABLED === 'true';
  const experience = new FileExperienceStore(options.experienceFile ?? join(rootDir, '.data', 'experience.json'), { now: options.now });
  const allowExperience = createExperienceIngressLimiter(options.now);
  const store = new LeaderboardStore(options.dataFile ?? join(rootDir, '.data', 'leaderboard.json'), {
    now: options.now,
    createId: options.createId
  });

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname === '/api/experience') {
        if (request.method === 'GET') {
          let ready = experienceEnabled;
          if (ready) { try { await experience.load(); } catch { ready = false; } }
          sendJson(response, 200, { enabled: ready, version: 1 }); return;
        }
        if (request.method !== 'POST') {
          response.setHeader('allow', 'GET, POST');
          sendJson(response, 405, { error: '不支持该请求方式。' }); return;
        }
        if (!experienceEnabled) { sendJson(response, 503, { error: '匿名统计未开启，游戏不受影响。' }); return; }
        const payload = await readJsonBody(request);
        if (!allowExperience(getRequestClientIp(request))) { sendJson(response, 429, { error: '统计接收过于频繁。' }); return; }
        sendJson(response, 200, await experience.accept(payload)); return;
      }
      if (url.pathname === '/api/runs') {
        await handleRunRequest(request, response, store);
        return;
      }
      if (url.pathname === '/api/leaderboard') {
        await handleLeaderboardRequest(request, response, store, url);
        return;
      }
      if (url.pathname === '/api/challenge') {
        sendJson(response, 200, { challenge: store.getChallenge() });
        return;
      }
      if (url.pathname === '/api/health') {
        sendJson(response, 200, { ok: true, leaderboard: 'ticketed', storage: 'file' });
        return;
      }
      await serveStaticFile(url.pathname, response, rootDir);
    } catch (error) {
      if (!error.statusCode || error.statusCode >= 500) {
        // Keep unexpected failures diagnosable without exposing request data, paths or stack traces.
        try {
          logger.error?.('game_request_failed', { code: error.code ?? 'UNKNOWN', syscall: error.syscall ?? null });
        } catch { /* Logging must never prevent the error response. */ }
      }
      if (response.headersSent) {
        response.destroy();
        return;
      }
      sendJson(response, error.statusCode ?? 500, {
        error: error.statusCode ? error.message : '服务器暂时无法处理请求。'
      });
    }
  });
}

class LeaderboardStore {
  constructor(dataFile, options = {}) {
    this.dataFile = resolve(dataFile);
    this.entries = [];
    this.tickets = [];
    this.loading = null;
    this.writeQueue = Promise.resolve();
    this.mutationQueue = Promise.resolve();
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? randomUUID;
  }

  getChallenge() {
    return getWeeklyChallenge(this.now());
  }

  async list(board = 'weekly', selection = {}) {
    await this.load();
    const challenge = this.getChallenge();
    return sortLeaderboardEntries(this.entries, board, challenge.id, selection);
  }

  async start(payload, clientIp = 'unknown') {
    return this.mutate(async () => {
      const now = this.now();
      const ticket = {
        ...createRunTicket(payload, { now, runId: this.createId() }),
        clientIp: normalizeClientIp(clientIp)
      };
      const recentDeviceTickets = this.tickets.filter((candidate) => (
        candidate.deviceId === ticket.deviceId
        && candidate.issuedAt >= now - TICKET_RATE_WINDOW_MS
      ));
      const recentIpTickets = this.tickets.filter((candidate) => (
        candidate.clientIp === ticket.clientIp
        && candidate.issuedAt >= now - TICKET_RATE_WINDOW_MS
      ));
      if (recentDeviceTickets.length >= DEVICE_TICKET_LIMIT || recentIpTickets.length >= IP_TICKET_LIMIT) {
        throw createRuleError(429, '该设备创建赛程过于频繁，请稍后重试。');
      }
      const liveTickets = this.tickets.filter((candidate) => candidate.expiresAt >= now);
      if (liveTickets.length >= 2000) throw createRuleError(429, '当前赛程已满，请稍后重试。');
      const tickets = [ticket, ...liveTickets];
      await this.persist(this.entries, tickets);
      this.tickets = tickets;
      return {
        runId: ticket.runId,
        mode: ticket.mode,
        ruleVersion: ticket.ruleVersion,
        challengeId: ticket.challengeId,
        issuedAt: ticket.issuedAt,
        expiresAt: ticket.expiresAt,
        challenge: getWeeklyChallenge(ticket.issuedAt)
      };
    });
  }

  async submit(payload) {
    return this.mutate(async () => {
      const ticket = this.tickets.find((candidate) => candidate.runId === payload?.runId);
      const now = this.now();
      const receipt = getSubmissionReceipt(payload, ticket, now);
      if (receipt) return this.submissionResponse(receipt, true);
      const normalized = normalizeLeaderboardSubmission(payload, ticket, now);
      const entry = { id: this.createId(), ...normalized };
      const entries = trimLeaderboardArchive([entry, ...this.entries]);
      const tickets = this.tickets.map((candidate) => candidate === ticket ? { ...ticket, usedAt: now, receipt: entry } : candidate);
      await this.persist(entries, tickets);
      this.entries = entries;
      this.tickets = tickets;
      return this.submissionResponse(entry, false);
    });
  }

  submissionResponse(entry, replayed) {
    const entries = sortLeaderboardEntries(this.entries, 'weekly', this.getChallenge().id, entry);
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

  mutate(operation) {
    const pending = this.mutationQueue.catch(() => {}).then(async () => {
      await this.load();
      return operation();
    });
    this.mutationQueue = pending;
    return pending;
  }

  async load() {
    if (this.loading) {
      await this.loading;
      return;
    }

    const loading = (async () => {
      try {
        const parsed = JSON.parse(await readFile(this.dataFile, 'utf8'));
        const storedEntries = Array.isArray(parsed) ? parsed : parsed.entries;
        const storedTickets = Array.isArray(parsed?.tickets) ? parsed.tickets : [];
        this.entries = Array.isArray(storedEntries)
          ? trimLeaderboardArchive(storedEntries.map(normalizeStoredEntry).filter(Boolean))
          : [];
        this.tickets = storedTickets.map(normalizeStoredTicket).filter(Boolean);
      } catch (error) {
        if (error instanceof SyntaxError) {
          try {
            await rename(this.dataFile, `${this.dataFile}.corrupt-${this.now()}`);
          } catch (renameError) {
            if (renameError.code !== 'ENOENT') throw renameError;
          }
        } else if (error.code !== 'ENOENT') {
          throw error;
        }
        this.entries = [];
        this.tickets = [];
      }
    })();
    this.loading = loading;
    try {
      await loading;
    } catch (error) {
      if (this.loading === loading) this.loading = null;
      throw error;
    }
  }

  async persist(entries, tickets) {
    const snapshot = JSON.stringify({
      version: 3,
      entries,
      tickets
    }, null, 2);
    this.writeQueue = this.writeQueue.catch(() => {}).then(async () => {
      await mkdir(dirname(this.dataFile), { recursive: true });
      const temporaryFile = `${this.dataFile}.tmp`;
      await writeFile(temporaryFile, snapshot, 'utf8');
      await replaceLeaderboardFile(temporaryFile, this.dataFile);
    });
    await this.writeQueue;
  }
}

export async function replaceLeaderboardFile(source, destination, { renameFile = rename, wait = delay } = {}) {
  // Windows can briefly reject an atomic replacement while another process holds the file.
  // Keep the same complete snapshot and the mutation queue; never unlink the old archive.
  const delays = [20, 40, 80, 160, 320];
  for (let attempt = 0; ; attempt += 1) {
    try {
      await renameFile(source, destination);
      return;
    } catch (error) {
      if (!['EPERM', 'EBUSY'].includes(error.code) || attempt >= delays.length) throw error;
      await wait(delays[attempt]);
    }
  }
}

async function handleRunRequest(request, response, store) {
  if (request.method !== 'POST') {
    response.setHeader('allow', 'POST');
    sendJson(response, 405, { error: '不支持该请求方式。' });
    return;
  }
  sendJson(response, 201, await store.start(await readJsonBody(request), getRequestClientIp(request)));
}

async function handleLeaderboardRequest(request, response, store, url) {
  if (request.method === 'GET') {
    const board = url.searchParams.get('board') === 'all_time' ? 'all_time' : 'weekly';
    const selection = normalizeLeaderboardSelection({
      mode: url.searchParams.get('mode') ?? undefined,
      ruleVersion: url.searchParams.get('ruleVersion') ?? undefined
    });
    sendJson(response, 200, {
      entries: await store.list(board, selection),
      board,
      ...selection,
      challenge: store.getChallenge(),
      source: 'shared'
    });
    return;
  }
  if (request.method === 'POST') {
    const result = await store.submit(await readJsonBody(request));
    sendJson(response, 201, result);
    return;
  }
  response.setHeader('allow', 'GET, POST');
  sendJson(response, 405, { error: '不支持该请求方式。' });
}

function normalizeStoredEntry(entry) {
  try {
    const createdAt = Number.isFinite(entry?.createdAt) ? Math.max(0, Math.round(entry.createdAt)) : Date.now();
    const challenge = getWeeklyChallenge(createdAt);
    const normalized = {
      id: typeof entry?.id === 'string' ? entry.id : randomUUID(),
      runId: typeof entry?.runId === 'string' ? entry.runId : `legacy-${randomUUID()}`,
      challengeId: typeof entry?.challengeId === 'string' ? entry.challengeId : challenge.id,
      name: sanitizeText(entry?.name, 16, '匿名猎手'),
      build: sanitizeText(entry?.build, 160, '未记录构筑'),
      score: normalizeStoredInteger(entry?.score, 0, 10_000_000),
      level: normalizeStoredInteger(entry?.level, 1, 999),
      mode: entry?.mode === 'survival' ? 'survival' : 'normal',
      ruleVersion: entry?.ruleVersion ?? LEGACY_RULE_VERSION,
      maxCombo: normalizeStoredInteger(entry?.maxCombo, 0, 100_000),
      perfectDodges: normalizeStoredInteger(entry?.perfectDodges, 0, 100_000),
      outcome: typeof entry?.outcome === 'string' ? entry.outcome : 'gameover',
      durationMs: normalizeStoredInteger(entry?.durationMs, 0, 8 * 60 * 60 * 1000),
      createdAt
    };
    normalized.rankScore = Number.isFinite(entry?.rankScore)
      ? Math.max(0, Math.round(entry.rankScore))
      : calculateWeeklyRankScore(normalized, challenge);
    normalized.buildCode = /^PRISM-[A-F0-9]{8}$/.test(entry?.buildCode)
      ? entry.buildCode
      : createBuildCode(normalized);
    return normalized;
  } catch {
    return null;
  }
}

function normalizeStoredTicket(ticket) {
  if (!ticket || typeof ticket.runId !== 'string') return null;
  const issuedAt = Number(ticket.issuedAt);
  const expiresAt = Number(ticket.expiresAt);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt)) return null;
  return {
    runId: ticket.runId,
    mode: ticket.mode === 'survival' ? 'survival' : 'normal',
    deviceId: sanitizeText(ticket.deviceId, 80, 'anonymous-device'),
    ruleVersion: ticket.ruleVersion ?? LEGACY_RULE_VERSION,
    clientIp: normalizeClientIp(ticket.clientIp),
    challengeId: typeof ticket.challengeId === 'string'
      ? ticket.challengeId
      : getWeeklyChallenge(issuedAt).id,
    issuedAt,
    expiresAt,
    usedAt: Number.isFinite(ticket.usedAt) ? ticket.usedAt : null,
    receipt: ticket.receipt ? normalizeStoredEntry(ticket.receipt) : null
  };
}

async function readJsonBody(request) {
  validateJsonRequest(request);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      throw httpError(413, '成绩数据过大。');
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw httpError(400, '成绩数据不是有效 JSON。');
  }
}

async function serveStaticFile(pathname, response, rootDir) {
  let requestedPath;
  try {
    requestedPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  } catch (error) {
    if (error instanceof URIError) throw httpError(400, '请求路径编码无效。');
    throw error;
  }
  const filePath = resolve(rootDir, `.${requestedPath}`);
  const rootPrefix = rootDir.endsWith(sep) ? rootDir : `${rootDir}${sep}`;
  if (filePath !== rootDir && !filePath.startsWith(rootPrefix)) {
    throw httpError(403, '禁止访问该路径。');
  }

  const publicPath = relative(rootDir, filePath).split(sep).join('/');
  if (!PUBLIC_FILES.has(publicPath) && !PUBLIC_DIRECTORIES.some((prefix) => publicPath.startsWith(prefix))) {
    throw httpError(404, '文件不存在。');
  }

  let fileHandle;
  try {
    fileHandle = await open(filePath, 'r');
    const details = await fileHandle.stat();
    if (!details.isFile()) {
      throw httpError(404, '文件不存在。');
    }
  } catch (error) {
    await fileHandle?.close().catch(() => {});
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      throw httpError(404, '文件不存在。');
    }
    throw error;
  }

  response.writeHead(200, {
    'content-type': MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff'
  });
  await pipeline(fileHandle.createReadStream(), response);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  response.end(JSON.stringify(payload));
}

function normalizeStoredInteger(value, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return minimum;
  return Math.min(maximum, Math.max(minimum, Math.round(number)));
}

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validateJsonRequest(request) {
  const contentType = request.headers['content-type'] ?? '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw httpError(415, '请求必须使用 application/json。');
  }

  const origin = request.headers.origin;
  if (!origin) return;
  try {
    if (new URL(origin).host !== request.headers.host) {
      throw httpError(403, '禁止跨站提交成绩。');
    }
  } catch (error) {
    if (error.statusCode) throw error;
    throw httpError(403, '禁止跨站提交成绩。');
  }
}

function getRequestClientIp(request) {
  return normalizeClientIp(request.socket?.remoteAddress);
}

function normalizeClientIp(value) {
  const normalized = String(value ?? '').trim();
  return normalized ? normalized.slice(0, 64) : 'unknown';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 5173;
  const host = process.env.HOST || '127.0.0.1';
  const dataFile = process.env.PRISM_LEADERBOARD_FILE || join(MODULE_ROOT, '.data', 'leaderboard.json');
  const server = createGameServer({ rootDir: MODULE_ROOT, dataFile });
  server.listen(port, host, () => {
    console.log(`棱镜纪元服务已启动：http://${host}:${port}`);
  });
}
