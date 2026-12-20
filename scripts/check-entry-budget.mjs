import { readFile, readdir } from 'node:fs/promises';
import { resolve, relative, sep, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

// Project delivery budgets, not universal performance targets. Text gzip sizes
// are estimates; actual compression and first-input timing require browser data.
export const ENTRY_BUDGETS = Object.freeze({
  // Redistribute the per-type allowance for the landscape HUD. Keep both
  // aggregate caps, the JS+CSS raw allowance and the combined transfer allowance.
  'html.raw': 40 * 1024, 'js.raw': 536 * 1024, 'js.gzip': 182 * 1024,
  'css.raw': 78 * 1024, 'css.gzip': 20 * 1024, 'icon.raw': 4 * 1024,
  'art.raw': 254 * 1024, 'total.raw': 1024 * 1024, 'total.gzipEstimate': 400 * 1024
});

export async function auditEntryBudget(directory) {
  const root = resolve(directory);
  const resources = [], seen = new Set();
  async function add(kind, url) {
    const inline = url.startsWith('data:');
    let bytes, file = url, path;
    if (!inline) {
      if (/^[a-z][a-z\d+.-]*:|^\/\/|[?#]/i.test(url)) throw new Error(`Non-local asset: ${url}`);
      path = resolve(root, decodeURIComponent(url.replace(/^\//, '')));
      const within = relative(root, path);
      if (!within || within === '..' || within.startsWith(`..${sep}`)) throw new Error(`Asset outside build: ${url}`);
      file = `/${within.split(sep).join('/')}`;
    }
    const key = `${kind}:${file}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (inline) {
      const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
      if (kind !== 'icon' || !match) throw new Error(`Unsupported inline ${kind}`);
      bytes = Buffer.from(match[1], 'base64');
    } else {
      bytes = await readFile(path);
    }
    if (!bytes.length) throw new Error(`Empty ${kind}: ${inline ? 'inline icon' : url}`);
    resources.push({ kind, file: inline ? 'inline PNG icon' : file, inline, bytes: bytes.length,
      gzipBytes: ['html', 'js', 'css', 'data'].includes(kind) ? gzipSync(bytes, { level: 9 }).length : bytes.length });
  }
  await add('html', '/index.html');
  const html = await readFile(resolve(root, 'index.html'), 'utf8');
  for (const [tag, name] of html.matchAll(/<(script|link|video|img)\b[^>]*>/gi)) {
    const tagName = name.toLowerCase();
    const attrs = Object.fromEntries([...tag.matchAll(/\b([\w-]+)\s*=\s*["']([^"']*)["']/g)].map(m => [m[1].toLowerCase(), m[2]]));
    if (tagName === 'script' && attrs.src) await add('js', attrs.src);
    if (tagName === 'link') {
      const rel = attrs.rel?.toLowerCase();
      if (rel === 'modulepreload') await add('js', attrs.href);
      if (rel === 'preload' && attrs.as?.toLowerCase() === 'fetch') await add('data', attrs.href);
      if (rel === 'stylesheet') await add('css', attrs.href);
      if (rel === 'icon') await add('icon', attrs.href);
    }
    if (tagName === 'video' && attrs.poster) await add('poster', attrs.poster);
    if (tagName === 'img' && attrs.src) await add('image', attrs.src);
  }
  // Include every emitted client JS/CSS file: moving code into split chunks
  // must not silently bypass the budget. Count the banner as well as the poster.
  async function scan(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const file = resolve(path, entry.name);
      if (entry.isDirectory()) await scan(file);
      else if (entry.isFile() && ['.js', '.css'].includes(extname(entry.name)))
        await add(extname(entry.name).slice(1), `/${relative(root, file).split(sep).join('/')}`);
      else if (entry.isFile() && /^hostile-attack-profiles(?:-[\w-]+)?\.json$/.test(entry.name))
        await add('data', `/${relative(root, file).split(sep).join('/')}`);
    }
  }
  await scan(root);
  for (const kind of ['html', 'js', 'css', 'icon', 'poster'])
    if (!resources.some(r => r.kind === kind)) throw new Error(`Missing entry ${kind}`);
  const sum = (kinds, field = 'bytes') => resources.filter(r => kinds.includes(r.kind)).reduce((n, r) => n + r[field], 0);
  const external = [...new Map(resources.filter(r => !r.inline).map(r => [r.file, r])).values()];
  const totals = { rawBytes: external.reduce((n, r) => n + r.bytes, 0),
    gzipEstimateBytes: external.reduce((n, r) => n + r.gzipBytes, 0) };
  const measured = { 'html.raw': sum(['html']), 'js.raw': sum(['js']), 'js.gzip': sum(['js', 'data'], 'gzipBytes'),
    'css.raw': sum(['css']), 'css.gzip': sum(['css'], 'gzipBytes'), 'icon.raw': sum(['icon']),
    'art.raw': sum(['icon', 'poster', 'image']), 'total.raw': totals.rawBytes, 'total.gzipEstimate': totals.gzipEstimateBytes };
  const violations = Object.entries(ENTRY_BUDGETS).flatMap(([metric, limit]) => measured[metric] > limit
    ? [{ metric, bytes: measured[metric], limit }] : []);
  return { ok: violations.length === 0, budgets: ENTRY_BUDGETS, measured, totals, resources, violations };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = process.argv[2] ?? fileURLToPath(new URL('../dist/client/', import.meta.url));
  const report = await auditEntryBudget(directory);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}
