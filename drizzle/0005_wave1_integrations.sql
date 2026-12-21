CREATE TABLE `external_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`external_id` text NOT NULL,
	`kind` text NOT NULL,
	`started_at` integer NOT NULL,
	`duration_sec` integer NOT NULL,
	`distance_m` real,
	`calories` real,
	`avg_hr` real,
	`title` text,
	`raw_type` text,
	`workout_id` text,
	`tracker_log_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`tracker_log_id`) REFERENCES `tracker_logs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `external_activities_provider_external_unique` ON `external_activities` (`provider`,`external_id`);--> statement-breakpoint
CREATE INDEX `external_activities_provider_started_idx` ON `external_activities` (`provider`,`started_at`);--> statement-breakpoint
CREATE INDEX `external_activities_workout_idx` ON `external_activities` (`workout_id`);--> statement-breakpoint
CREATE INDEX `external_activities_tracker_log_idx` ON `external_activities` (`tracker_log_id`);--> statement-breakpoint
ALTER TABLE `fin_transfers` ADD `import_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `fin_transfers_import_key_unique` ON `fin_transfers` (`import_key`);--> statement-breakpoint
ALTER TABLE `inv_holdings` ADD `amfi_code` text;--> statement-breakpoint
ALTER TABLE `trackers` ADD `target_direction` text DEFAULT 'at_least';