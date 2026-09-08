import { desc } from 'drizzle-orm';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const experienceEvents = sqliteTable('experience_events', {
  id: text('id').primaryKey(),
  participantId: text('participant_id').notNull(),
  eventDay: text('event_day').notNull(),
  payload: text('payload').notNull(),
  receivedAt: integer('received_at').notNull()
}, (table) => [
  index('idx_experience_day').on(table.eventDay),
  index('idx_experience_participant_received').on(table.participantId, table.receivedAt)
]);

export const runTickets = sqliteTable('run_tickets', {
  runId: text('run_id').primaryKey(),
  mode: text('mode').notNull(),
  ruleVersion: text('rule_version').notNull().default('legacy-v1'),
  deviceId: text('device_id').notNull(),
  clientIp: text('client_ip').notNull().default('unknown'),
  challengeId: text('challenge_id').notNull(),
  issuedAt: integer('issued_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  usedAt: integer('used_at'),
  receiptJson: text('receipt_json')
}, (table) => [
  index('idx_run_tickets_device_issued').on(table.deviceId, table.issuedAt),
  index('idx_run_tickets_ip_issued').on(table.clientIp, table.issuedAt)
]);

export const leaderboardEntries = sqliteTable('leaderboard_entries', {
  id: text('id').primaryKey(),
  runId: text('run_id').notNull().unique(),
  challengeId: text('challenge_id').notNull(),
  name: text('name').notNull(),
  build: text('build').notNull(),
  score: integer('score').notNull(),
  level: integer('level').notNull(),
  mode: text('mode').notNull(),
  ruleVersion: text('rule_version').notNull().default('legacy-v1'),
  maxCombo: integer('max_combo').notNull(),
  perfectDodges: integer('perfect_dodges').notNull(),
  outcome: text('outcome').notNull(),
  durationMs: integer('duration_ms').notNull(),
  rankScore: integer('rank_score').notNull(),
  buildCode: text('build_code').notNull(),
  createdAt: integer('created_at').notNull()
}, (table) => [
  index('idx_entries_challenge_rank').on(table.challengeId, desc(table.rankScore), table.createdAt),
  index('idx_entries_score').on(desc(table.score), table.createdAt),
  index('idx_entries_partition_weekly').on(table.mode, table.ruleVersion, table.challengeId, desc(table.rankScore), table.createdAt),
  index('idx_entries_partition_score').on(table.mode, table.ruleVersion, desc(table.score), table.createdAt)
]);
