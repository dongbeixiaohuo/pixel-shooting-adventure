// Private, loopback-only QA server. Never shares the player's leaderboard or D1.
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer } from '../../server.mjs';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('node tests/browser-fixtures/experience-server.mjs [--port 49513]');
  process.exit(0);
}
if (args.length && (args.length !== 2 || args[0] !== '--port')) throw new Error('Only --port is supported');
const port = Number(args[1] ?? 49513);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid QA port');
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist/client');
await stat(join(rootDir, 'index.html'));
const temporaryRoot = resolve(tmpdir());
const fixture = await mkdtemp(join(temporaryRoot, 'prism-experience-browser-'));
if (!resolve(fixture).startsWith(temporaryRoot + sep + 'prism-experience-browser-')) throw new Error('Invalid temporary path');
const server = createGameServer({ rootDir, experienceEnabled: true,
  experienceFile: join(fixture, 'experience.json'), dataFile: join(fixture, 'leaderboard.json') });
let closing = false;
const ownerPid = process.ppid;
// Some Windows launchers terminate their shell rather than its Node child.
const ownerWatch = setInterval(() => {
  try { process.kill(ownerPid, 0); }
  catch { void close().then(() => process.exit(0)); }
}, 1000);
ownerWatch.unref();
async function close() {
  if (closing) return;
  closing = true;
  clearInterval(ownerWatch);
  server.closeAllConnections();
  await new Promise(resolveClose => server.close(resolveClose));
  await rm(fixture, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void close().then(() => process.exit(0)); });
server.once('error', error => { console.error(error.message); void close().then(() => process.exit(1)); });
server.listen(port, '127.0.0.1', () => console.log(JSON.stringify({ qa: 'isolated-experience', port })));
