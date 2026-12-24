CREATE TABLE `activity_daily` (
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`area` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`user_id`, `day`, `area`)
);
--> statement-breakpoint
CREATE INDEX `activity_daily_day_idx` ON `activity_daily` (`day`);--> statement-breakpoint
CREATE INDEX `activity_daily_area_day_idx` ON `activity_daily` (`area`,`day`);--> statement-breakpoint
CREATE TABLE `activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`area` text NOT NULL,
	`action` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `activity_events_user_created_idx` ON `activity_events` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `activity_events_created_idx` ON `activity_events` (`created_at`);--> statement-breakpoint
CREATE INDEX `activity_events_area_created_idx` ON `activity_events` (`area`,`created_at`);--> statement-breakpoint
CREATE TABLE `agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`model` text,
	`status` text DEFAULT 'ok' NOT NULL,
	`error_code` text,
	`latency_ms` integer,
	`tool_names_json` text DEFAULT '[]' NOT NULL,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`auto_applied` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_runs_user_created_idx` ON `agent_runs` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `agent_runs_created_idx` ON `agent_runs` (`created_at`);--> statement-breakpoint
CREATE INDEX `agent_runs_status_created_idx` ON `agent_runs` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `app_error_hits` (
	`id` text PRIMARY KEY NOT NULL,
	`error_id` text NOT NULL,
	`user_id` text,
	`at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `app_error_hits_error_at_idx` ON `app_error_hits` (`error_id`,`at`);--> statement-breakpoint
CREATE INDEX `app_error_hits_user_at_idx` ON `app_error_hits` (`user_id`,`at`);--> statement-breakpoint
CREATE INDEX `app_error_hits_at_idx` ON `app_error_hits` (`at`);--> statement-breakpoint
CREATE TABLE `app_errors` (
	`id` text PRIMARY KEY NOT NULL,
	`fingerprint` text NOT NULL,
	`source` text NOT NULL,
	`name` text NOT NULL,
	`message_redacted` text NOT NULL,
	`stack_redacted` text DEFAULT '' NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	`first_seen` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_seen` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`affected_users` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`resolved_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_errors_fingerprint_unique` ON `app_errors` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `app_errors_status_last_seen_idx` ON `app_errors` (`status`,`last_seen`);--> statement-breakpoint
CREATE INDEX `app_errors_last_seen_idx` ON `app_errors` (`last_seen`);--> statement-breakpoint
CREATE TABLE `job_runs_system` (
	`id` text PRIMARY KEY NOT NULL,
	`job_name` text NOT NULL,
	`user_id` text,
	`started_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`finished_at` integer,
	`status` text DEFAULT 'running' NOT NULL,
	`message_redacted` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `job_runs_system_job_started_idx` ON `job_runs_system` (`job_name`,`started_at`);--> statement-breakpoint
CREATE INDEX `job_runs_system_started_idx` ON `job_runs_system` (`started_at`);--> statement-breakpoint
CREATE INDEX `job_runs_system_user_idx` ON `job_runs_system` (`user_id`);