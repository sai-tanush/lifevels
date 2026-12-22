CREATE TABLE `alert_inbox` (
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`received_at` integer NOT NULL,
	`txn_date` text,
	`bank` text,
	`sender` text DEFAULT '' NOT NULL,
	`account_id` text,
	`amount_paise` integer,
	`type` text,
	`narration` text NOT NULL,
	`reference` text,
	`category_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`transaction_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `fin_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`category_id`) REFERENCES `fin_categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alert_inbox_message_id_unique` ON `alert_inbox` (`message_id`);--> statement-breakpoint
CREATE INDEX `alert_inbox_status_idx` ON `alert_inbox` (`status`);--> statement-breakpoint
CREATE INDEX `alert_inbox_sender_idx` ON `alert_inbox` (`sender`);--> statement-breakpoint
CREATE INDEX `alert_inbox_received_idx` ON `alert_inbox` (`received_at`);