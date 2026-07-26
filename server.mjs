import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MODULE_ROOT = dirname(fileURLToPath(import.meta.url));
const LEADERBOARD_LIMIT = 10;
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
  const store = new LeaderboardStore(options.dataFile ?? join(rootDir, '.data', 'leaderboard.json'));

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname === '/api/leaderboard') {
        await handleLeaderboardRequest(request, response, store);
        return;
      }
      if (url.pathname === '/api/health') {
        sendJson(response, 200, { ok: true });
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
  constructor(dataFile) {
    this.dataFile = resolve(dataFile);
    this.entries = [];
    this.loading = null;
    this.writeQueue = Promise.resolve();
  }

  async list() {
    await this.load();
    return this.entries.map((entry) => ({ ...entry }));
  }

  async submit(payload) {
    await this.load();
    const entry = normalizeEntry(payload);
    this.entries = [entry, ...this.entries]
      .sort((left, right) => right.score - left.score || left.createdAt - right.createdAt)
      .slice(0, LEADERBOARD_LIMIT);
    await this.persist();
    return {
      entry,
      rank: this.entries.findIndex((candidate) => candidate.id === entry.id) + 1,
      entries: await this.list()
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
        this.entries = Array.isArray(parsed)
          ? parsed.map(normalizeStoredEntry).filter(Boolean).slice(0, LEADERBOARD_LIMIT)
          : [];
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) {
          throw error;
        }
        this.entries = [];
      }
    })();
    await this.loading;
  }

  async persist() {
    const snapshot = JSON.stringify(this.entries, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(this.dataFile), { recursive: true });
      const temporaryFile = `${this.dataFile}.tmp`;
      await writeFile(temporaryFile, snapshot, 'utf8');
      await rename(temporaryFile, this.dataFile);
    });
    await this.writeQueue;
  }
}

async function handleLeaderboardRequest(request, response, store) {
  if (request.method === 'GET') {
    sendJson(response, 200, { entries: await store.list(), source: 'shared' });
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

function normalizeEntry(payload) {
  if (!payload || typeof payload !== 'object') {
    throw httpError(400, '成绩数据无效。');
  }

  const score = clampInteger(payload.score, 0, 10_000_000);
  const level = clampInteger(payload.level, 1, 999);
  const maxCombo = clampInteger(payload.maxCombo, 0, 100_000);
  const perfectDodges = clampInteger(payload.perfectDodges, 0, 100_000);
  const name = sanitizeText(payload.name, 16, '匿名猎手');
  const build = sanitizeText(payload.build, 160, '未记录构筑');
  const mode = payload.mode === 'survival' ? 'survival' : 'normal';
  const createdAt = Date.now();
  const fingerprint = `${name}|${score}|${level}|${mode}|${maxCombo}|${perfectDodges}|${build}`;

  return {
    id: randomUUID(),
    name,
    build,
    buildCode: `PRISM-${createHash('sha256').update(fingerprint).digest('hex').slice(0, 8).toUpperCase()}`,
    score,
    level,
    mode,
    maxCombo,
    perfectDodges,
    createdAt
  };
}

function normalizeStoredEntry(entry) {
  try {
    const normalized = normalizeEntry(entry);
    normalized.id = typeof entry.id === 'string' ? entry.id : normalized.id;
    normalized.buildCode = /^PRISM-[A-F0-9]{8}$/.test(entry.buildCode) ? entry.buildCode : normalized.buildCode;
    normalized.createdAt = Number.isFinite(entry.createdAt) ? entry.createdAt : normalized.createdAt;
    return normalized;
  } catch {
    return null;
  }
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

function sanitizeText(value, maxLength, fallback) {
  const sanitized = String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return sanitized.slice(0, maxLength) || fallback;
}

function clampInteger(value, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw httpError(400, '成绩数值无效。');
  }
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
