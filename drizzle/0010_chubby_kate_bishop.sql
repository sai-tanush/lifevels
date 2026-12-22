CREATE TABLE `agent_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`proposal_ids_json` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_messages_conversation_idx` ON `agent_messages` (`conversation_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `agent_messages_created_idx` ON `agent_messages` (`created_at`);--> statement-breakpoint
CREATE TABLE `agent_usage` (
	`day` text PRIMARY KEY NOT NULL,
	`calls` integer DEFAULT 0 NOT NULL
);
