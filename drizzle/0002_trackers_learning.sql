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
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_learning_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text,
	`field_id` text,
	`date` text NOT NULL,
	`minutes` integer NOT NULL,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `learning_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`field_id`) REFERENCES `learning_fields`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_learning_sessions`("id", "item_id", "field_id", "date", "minutes", "notes", "created_at") SELECT s."id", s."item_id", (SELECT i."field_id" FROM `learning_items` i WHERE i."id" = s."item_id"), s."date", s."minutes", s."notes", s."created_at" FROM `learning_sessions` s;--> statement-breakpoint
DROP TABLE `learning_sessions`;--> statement-breakpoint
ALTER TABLE `__new_learning_sessions` RENAME TO `learning_sessions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `learning_sessions_item_idx` ON `learning_sessions` (`item_id`);--> statement-breakpoint
CREATE INDEX `learning_sessions_field_idx` ON `learning_sessions` (`field_id`);--> statement-breakpoint
CREATE INDEX `learning_sessions_date_idx` ON `learning_sessions` (`date`);--> statement-breakpoint
ALTER TABLE `tracker_logs` ADD `meta` text;