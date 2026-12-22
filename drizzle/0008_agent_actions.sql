CREATE TABLE `agent_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`request_text` text,
	`tool` text NOT NULL,
	`input_json` text NOT NULL,
	`preview_json` text DEFAULT '{}' NOT NULL,
	`result_json` text,
	`status` text DEFAULT 'proposed' NOT NULL,
	`fingerprint` text NOT NULL,
	`undo_json` text,
	`token_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`applied_at` integer
);
--> statement-breakpoint
CREATE INDEX `agent_actions_status_created_idx` ON `agent_actions` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `agent_actions_fingerprint_idx` ON `agent_actions` (`fingerprint`);