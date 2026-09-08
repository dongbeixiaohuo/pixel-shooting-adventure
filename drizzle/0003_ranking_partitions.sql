ALTER TABLE `leaderboard_entries` ADD `rule_version` text DEFAULT 'legacy-v1' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_entries_partition_weekly` ON `leaderboard_entries` (`mode`,`rule_version`,`challenge_id`,"rank_score" desc,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_entries_partition_score` ON `leaderboard_entries` (`mode`,`rule_version`,"score" desc,`created_at`);--> statement-breakpoint
ALTER TABLE `run_tickets` ADD `rule_version` text DEFAULT 'legacy-v1' NOT NULL;