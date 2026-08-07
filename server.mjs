import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  SCORE_ARCHIVE_LIMIT,
  calculateWeeklyRankScore,
  createBuildCode,
  createRuleError,
  createRunTicket,
  getWeeklyChallenge,
  normalizeLeaderboardSubmission,
  sanitizeText,
  sortLeaderboardEntries
} from './js/shared/leaderboard-rules.js';

const MODULE_ROOT = dirname(fileURLToPath(import.meta.url));
const BODY_LIMIT = 32 * 1024;
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav'
};

export function createGameServer(options = {}) {
  const rootDir = resolve(options.rootDir ?? MODULE_ROOT);
  const store = new LeaderboardStore(options.dataFile ?? join(rootDir, '.data', 'leaderboard.json'), {
    now: options.now,
    createId: options.createId
  });

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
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
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? randomUUID;
  }

  getChallenge() {
    return getWeeklyChallenge(this.now());
  }

  async list(board = 'weekly') {
    await this.load();
    const challenge = this.getChallenge();
    return sortLeaderboardEntries(this.entries, board, challenge.id);
  }

  async start(payload) {
    await this.load();
    const now = this.now();
    const ticket = createRunTicket(payload, { now, runId: this.createId() });
    const recentDeviceTickets = this.tickets.filter((candidate) => (
      candidate.deviceId === ticket.deviceId
      && candidate.issuedAt >= now - 60 * 60 * 1000
    ));
    if (recentDeviceTickets.length >= 20) {
      throw createRuleError(429, '该设备创建赛程过于频繁，请稍后重试。');
    }
    this.tickets = [ticket, ...this.tickets]
      .filter((candidate) => !candidate.usedAt && candidate.expiresAt >= now)
      .slice(0, 2000);
    await this.persist();
    return {
      runId: ticket.runId,
      challengeId: ticket.challengeId,
      issuedAt: ticket.issuedAt,
      expiresAt: ticket.expiresAt,
      challenge: getWeeklyChallenge(ticket.issuedAt)
    };
  }

  async submit(payload) {
    await this.load();
    const ticket = this.tickets.find((candidate) => candidate.runId === payload?.runId);
    const now = this.now();
    const normalized = normalizeLeaderboardSubmission(payload, ticket, now);
    ticket.usedAt = now;
    const entry = { id: this.createId(), ...normalized };
    this.entries = [entry, ...this.entries]
      .sort((left, right) => right.score - left.score || left.createdAt - right.createdAt)
      .slice(0, SCORE_ARCHIVE_LIMIT);
    await this.persist();
    return {
      entry,
      rank: sortLeaderboardEntries(this.entries, 'weekly', entry.challengeId)
        .findIndex((candidate) => candidate.id === entry.id) + 1,
      board: 'weekly',
      challenge: this.getChallenge(),
      entries: await this.list('weekly')
    };
  }

  async load() {
    if (this.loading) {
      await this.loading;
      return;
    }

    this.loading = (async () => {
      try {
        const parsed = JSON.parse(await readFile(this.dataFile, 'utf8'));
        const storedEntries = Array.isArray(parsed) ? parsed : parsed.entries;
        const storedTickets = Array.isArray(parsed?.tickets) ? parsed.tickets : [];
        this.entries = Array.isArray(storedEntries)
          ? storedEntries.map(normalizeStoredEntry).filter(Boolean).slice(0, SCORE_ARCHIVE_LIMIT)
          : [];
        this.tickets = storedTickets.map(normalizeStoredTicket).filter(Boolean);
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) {
          throw error;
        }
        this.entries = [];
        this.tickets = [];
      }
    })();
    await this.loading;
  }

  async persist() {
    const snapshot = JSON.stringify({
      version: 2,
      entries: this.entries,
      tickets: this.tickets
    }, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(this.dataFile), { recursive: true });
      const temporaryFile = `${this.dataFile}.tmp`;
      await writeFile(temporaryFile, snapshot, 'utf8');
      await rename(temporaryFile, this.dataFile);
    });
    await this.writeQueue;
  }
}

async function handleRunRequest(request, response, store) {
  if (request.method !== 'POST') {
    response.setHeader('allow', 'POST');
    sendJson(response, 405, { error: '不支持该请求方式。' });
    return;
  }
  sendJson(response, 201, await store.start(await readJsonBody(request)));
}

async function handleLeaderboardRequest(request, response, store, url) {
  if (request.method === 'GET') {
    const board = url.searchParams.get('board') === 'all_time' ? 'all_time' : 'weekly';
    sendJson(response, 200, {
      entries: await store.list(board),
      board,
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
    challengeId: typeof ticket.challengeId === 'string'
      ? ticket.challengeId
      : getWeeklyChallenge(issuedAt).id,
    issuedAt,
    expiresAt,
    usedAt: Number.isFinite(ticket.usedAt) ? ticket.usedAt : null
  };
}

async function readJsonBody(request) {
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
  const requestedPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const filePath = resolve(rootDir, `.${requestedPath}`);
  const rootPrefix = rootDir.endsWith(sep) ? rootDir : `${rootDir}${sep}`;
  if (filePath !== rootDir && !filePath.startsWith(rootPrefix)) {
    throw httpError(403, '禁止访问该路径。');
  }

  try {
    const details = await stat(filePath);
    if (!details.isFile()) {
      throw httpError(404, '文件不存在。');
    }
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw httpError(404, '文件不存在。');
    }
    throw error;
  }

  response.writeHead(200, {
    'content-type': MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': 'no-cache'
  });
  createReadStream(filePath).pipe(response);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 5173;
  const dataFile = process.env.PRISM_LEADERBOARD_FILE || join(MODULE_ROOT, '.data', 'leaderboard.json');
  const server = createGameServer({ rootDir: MODULE_ROOT, dataFile });
  server.listen(port, '0.0.0.0', () => {
    console.log(`棱镜纪元服务已启动：http://localhost:${port}`);
  });
}
