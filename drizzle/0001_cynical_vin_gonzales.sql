CREATE TABLE `learning_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`field_id` text,
	`text` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`field_id`) REFERENCES `learning_fields`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `learning_notes_date_idx` ON `learning_notes` (`date`);--> statement-breakpoint
CREATE INDEX `learning_notes_field_idx` ON `learning_notes` (`field_id`);--> statement-breakpoint
ALTER TABLE `tracker_logs` ADD `meta` text;