import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('offline report reads explicit file and D1 exports without exposing participant or visit identities', async t => {
  const root = await mkdtemp(join(tmpdir(), 'prism-report-'));
  t.after(async () => { assert.ok(resolve(root).startsWith(resolve(tmpdir())) && root.includes('prism-report-')); await rm(root, { recursive: true, force: true }); });
  const event = { id: '00000000-0000-4000-8000-000000000003', visitId: '00000000-0000-4000-8000-000000000002',
    type: 'visit', day: '2026-09-08', data: { firstVisitDay: '2026-09-08', firstPlayDay: null, device: 'pointer', network: 'unknown', cache: 'unknown' } };
  const row = { participantId: '00000000-0000-4000-8000-000000000001', event };
  for (const [name, data] of [['file', { version: 1, rows: [{ ...row, receivedAt: 1 }] }],
    ['d1', [{ results: [{ payload: JSON.stringify(row) }] }]]]) {
    const path = join(root, name + '.json'); await writeFile(path, JSON.stringify(data));
    const result = spawnSync(process.execPath, ['scripts/report-experience.mjs', '--input', path, '--as-of', '2026-09-08'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(report.startRate, { numerator: 0, denominator: 1, rate: 0 });
    assert.equal(report.firstMinuteRate.rate, null);
    assert.ok(report.limitations.length > 0);
    assert.ok(!result.stdout.includes(row.participantId));
    assert.ok(!result.stdout.includes(event.visitId));
  }
});
