CREATE TABLE IF NOT EXISTS run_tickets (
  run_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  device_id TEXT NOT NULL,
  challenge_id TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS leaderboard_entries (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL UNIQUE,
  challenge_id TEXT NOT NULL,
  name TEXT NOT NULL,
  build TEXT NOT NULL,
  score INTEGER NOT NULL,
  level INTEGER NOT NULL,
  mode TEXT NOT NULL,
  max_combo INTEGER NOT NULL,
  perfect_dodges INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  rank_score INTEGER NOT NULL,
  build_code TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_run_tickets_device_issued
ON run_tickets(device_id, issued_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_entries_challenge_rank
ON leaderboard_entries(challenge_id, rank_score DESC, created_at ASC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_entries_score
ON leaderboard_entries(score DESC, created_at ASC);
--> statement-breakpoint
PRAGMA optimize;
