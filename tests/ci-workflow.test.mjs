import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = (await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

function step(name) {
  const marker = `      - name: ${name}\n`;
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, `missing CI step: ${name}`);
  const next = workflow.indexOf('\n      - name:', start + marker.length);
  return workflow.slice(start, next === -1 ? undefined : next);
}

test('each browser acceptance command records its real elapsed time', () => {
  const checks = step('Run browser acceptance').split('\n')
    .map(line => line.trim()).filter(line => /^(?:time )?npm run qa:/.test(line));
  assert.ok(checks.length > 0, 'browser checks must remain present');
  for (const check of checks) assert.ok(check.startsWith('time '), `missing timing: ${check}`);
});

test('browser failure artifacts include the actual preview and fixture server logs', () => {
  const acceptance = step('Run browser acceptance');
  const upload = step('Upload browser QA artifacts');
  assert.match(upload, /if: always\(\)/);
  const logs = [...acceptance.matchAll(/\w+_log="\$RUNNER_TEMP\/([^"\n]+)"/g)].map(match => match[1]);
  assert.deepEqual(logs.sort(), ['experience-fixture.log', 'vite-preview.log']);
  for (const log of logs) assert.ok(upload.includes('${{ runner.temp }}/' + log), `not uploaded: ${log}`);
});
