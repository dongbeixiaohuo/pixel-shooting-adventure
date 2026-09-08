CREATE TABLE `experience_events` (
	`id` text PRIMARY KEY NOT NULL,
	`participant_id` text NOT NULL,
	`event_day` text NOT NULL,
	`payload` text NOT NULL,
	`received_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_experience_day` ON `experience_events` (`event_day`);--> statement-breakpoint
CREATE INDEX `idx_experience_participant_received` ON `experience_events` (`participant_id`,`received_at`);