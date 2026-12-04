CREATE TABLE `leaderboard_stats` (
	`mode` text NOT NULL,
	`mode2` text NOT NULL,
	`language` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`buckets` text DEFAULT '{}' NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`mode`, `mode2`, `language`)
);
--> statement-breakpoint
CREATE INDEX `leaderboard_entries_uid` ON `leaderboard_entries` (`uid`);