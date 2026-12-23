ALTER TABLE `agent_runs` ADD `auto_applied_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `proposals_created` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `proposals_confirmed` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `proposals_rejected` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `proposals_undone` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `tool_failures_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `guard_hits_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `daily_cap` integer;--> statement-breakpoint
ALTER TABLE `agent_runs` ADD `calls_today` integer;