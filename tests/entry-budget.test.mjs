import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

async function builtEntry(t, extraHtml = '') {
  const root = await mkdtemp(join(tmpdir(), 'prism-entry-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), `<html><head>
    <script type="module" src="/assets/app.js"></script>
    <link rel="modulepreload" href="/assets/app.js">
    <link rel="stylesheet" href="/assets/app.css">
    <link rel="icon" href="data:image/png;base64,AQIDBA==">
    </head><body><video preload="none" poster="/assets/poster.png"></video>${extraHtml}</body></html>`);
  for (const [name, bytes] of [['app.js', 100], ['app.css', 100], ['poster.png', 100]])
    await writeFile(join(root, 'assets', name), Buffer.alloc(bytes, 32));
  return root;
}

test('built entry budget counts each preload once and inline icons inside HTML only', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t);
  const result = await auditEntryBudget(root);
  assert.equal(result.ok, true);
  assert.equal(result.resources.filter(r => r.kind === 'js').length, 1);
  const icon = result.resources.find(r => r.kind === 'icon');
  assert.equal(icon.inline, true);
  assert.equal(icon.bytes, 4);
  assert.equal(result.totals.rawBytes, result.resources.find(r => r.kind === 'html').bytes + 300);
});

test('split JavaScript chunks not listed in HTML cannot evade the combined script budget', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t);
  await writeFile(join(root, 'assets/app.js'), Buffer.alloc(300 * 1024, 32));
  await writeFile(join(root, 'assets/second.js'), Buffer.alloc(300 * 1024, 32));
  const result = await auditEntryBudget(root);
  assert.equal(result.ok, false);
  assert.ok(result.violations.some(v => v.metric === 'js.raw'));
});

test('poorly compressible scripts must satisfy the gzip budget as well as the raw budget', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t);
  const bytes = Buffer.concat(Array.from({ length: 7000 }, (_, i) => createHash('sha256').update(String(i)).digest()));
  await writeFile(join(root, 'assets/app.js'), bytes);
  const result = await auditEntryBudget(root);
  assert.equal(result.ok, false);
  assert.ok(result.violations.some(v => v.metric === 'js.gzip'));
  assert.equal(result.violations.some(v => v.metric === 'js.raw'), false);
});

test('menu images share the artwork budget with the poster and icon', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t, '<img src="/assets/hunter.webp">');
  await writeFile(join(root, 'assets/hunter.webp'), Buffer.alloc(256 * 1024, 32));
  const report = await auditEntryBudget(root);
  assert.ok(report.violations.some(v => v.metric === 'art.raw'));
});

test('oversized poster cannot pass merely because the scripts are small', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t);
  await writeFile(join(root, 'assets/poster.png'), Buffer.alloc(300 * 1024, 32));
  const result = await auditEntryBudget(root);
  assert.equal(result.ok, false);
  assert.ok(result.violations.some(v => v.metric === 'art.raw'));
});

test('preloaded attack data counts toward the compressed script and total entry budgets', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t, '<link rel="preload" as="fetch" href="/assets/hostile-attack-profiles-test.json" crossorigin>');
  await writeFile(join(root, 'assets/hostile-attack-profiles-test.json'), '{"waves":[1,2,3]}');
  const { resources, measured } = await auditEntryBudget(root);
  const data = resources.find(resource => resource.kind === 'data');
  assert.equal(resources.filter(resource => resource.kind === 'data').length, 1);
  assert.equal(data.bytes, 17);
  assert.equal(measured['js.gzip'], resources.find(resource => resource.kind === 'js').gzipBytes + data.gzipBytes);
  assert.equal(measured['total.raw'], resources.filter(resource => !resource.inline).reduce((sum, resource) => sum + resource.bytes, 0));
});

test('missing, empty and external entry dependencies fail instead of counting as zero', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  for (const url of ['/assets/missing.js', 'https://example.invalid/remote.js', '../outside.js']) {
    const root = await builtEntry(t, `<script type="module" src="${url}"></script>`);
    await assert.rejects(auditEntryBudget(root));
  }
  const empty = await builtEntry(t);
  await writeFile(join(empty, 'assets/app.js'), '');
  await assert.rejects(auditEntryBudget(empty), /empty/i);
});

test('uppercase HTML tags and attributes cannot hide external dependencies', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t, '<SCRIPT SRC="https://example.invalid/extra.js"></SCRIPT>');
  await assert.rejects(auditEntryBudget(root), /Non-local/);
});

test('relative and root-relative spellings of the same file are counted once', async t => {
  const { auditEntryBudget } = await import('../scripts/check-entry-budget.mjs');
  const root = await builtEntry(t, '<script src="assets/./app.js"></script>');
  const result = await auditEntryBudget(root);
  assert.equal(result.measured['js.raw'], 100);
  assert.equal(result.resources.filter(r => r.kind === 'js').length, 1);
});
