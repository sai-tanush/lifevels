CREATE TABLE `categorize_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`pattern` text NOT NULL,
	`match` text DEFAULT 'contains' NOT NULL,
	`category_id` text NOT NULL,
	`priority` integer DEFAULT 100 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `fin_categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `categorize_rules_category_idx` ON `categorize_rules` (`category_id`);--> statement-breakpoint
CREATE INDEX `categorize_rules_priority_idx` ON `categorize_rules` (`priority`);--> statement-breakpoint
ALTER TABLE `fin_accounts` ADD `last4` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `import_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_import_key_unique` ON `transactions` (`import_key`);