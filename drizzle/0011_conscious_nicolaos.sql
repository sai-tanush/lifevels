ALTER TABLE `agent_actions` ADD `alert_id` text;--> statement-breakpoint
ALTER TABLE `agent_actions` ADD `auto_applied` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `agent_actions_alert_idx` ON `agent_actions` (`alert_id`);