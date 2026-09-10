import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const migrationRoot = new URL('../drizzle/', import.meta.url);
const migration = (file) => readFileSync(new URL(file, migrationRoot), 'utf8');

test('the appended receipt migration preserves existing data, keys and ordering indexes', (t) => {
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(migration('0000_public_leaderboard.sql'));
  database.exec(migration('0001_ticket_ip_rate_limit.sql'));
  database.exec("INSERT INTO run_tickets VALUES ('existing', 'normal', 'device', 'week', 1000, 99000, 20000, 'unknown')");
  const before = database.prepare('SELECT * FROM run_tickets').get();
  const indexes = database.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'index' ORDER BY name").all();
  database.exec(migration('0002_submission_receipt.sql'));
  assert.deepEqual({ ...database.prepare('SELECT * FROM run_tickets').get() }, { ...before, receipt_json: null });
  assert.deepEqual(database.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'index' ORDER BY name").all(), indexes);
  const added = database.prepare('PRAGMA table_info(run_tickets)').all().find((column) => column.name === 'receipt_json');
  assert.equal(added.notnull, 0);
  assert.equal(added.dflt_value, null);
});

test('migration metadata has an ordered entry for each shipped SQL file', () => {
  const files = readdirSync(migrationRoot).filter((file) => file.endsWith('.sql')).sort();
  const journal = JSON.parse(migration('meta/_journal.json'));
  assert.deepEqual(journal.entries.map((entry) => `${entry.tag}.sql`), files);
  assert.equal(journal.dialect, 'sqlite');
  for (const entry of journal.entries) {
    const snapshot = JSON.parse(migration(`meta/${String(entry.idx).padStart(4, '0')}_snapshot.json`));
    assert.equal(snapshot.dialect, 'sqlite');
  }
});

test('partition migration labels existing rows legacy without changing scores or outstanding tickets', (t) => {
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  for (const file of ['0000_public_leaderboard.sql', '0001_ticket_ip_rate_limit.sql', '0002_submission_receipt.sql']) database.exec(migration(file));
  database.exec("INSERT INTO run_tickets (run_id, mode, device_id, challenge_id, issued_at, expires_at) VALUES ('old-run', 'normal', 'device', 'week', 1000, 99000)");
  database.exec("INSERT INTO leaderboard_entries VALUES ('old-entry', 'used-run', 'week', 'old name', 'old build', 1200, 4, 'survival', 8, 1, 'gameover', 20000, 1520, 'PRISM-12345678', 20000)");
  const entry = database.prepare('SELECT * FROM leaderboard_entries').get();
  const ticket = database.prepare('SELECT * FROM run_tickets').get();
  database.exec(migration('0003_ranking_partitions.sql'));
  assert.deepEqual({ ...database.prepare('SELECT * FROM leaderboard_entries').get() }, { ...entry, rule_version: 'legacy-v1' });
  assert.deepEqual({ ...database.prepare('SELECT * FROM run_tickets').get() }, { ...ticket, rule_version: 'legacy-v1' });
  const indexes = database.prepare("SELECT name FROM sqlite_schema WHERE type='index'").all().map((row) => row.name);
  assert.ok(indexes.includes('idx_entries_partition_weekly'));
  assert.ok(indexes.includes('idx_entries_partition_score'));
});
