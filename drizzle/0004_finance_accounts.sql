CREATE TABLE `fin_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 'savings' NOT NULL,
	`institution` text,
	`opening_balance_paise` integer DEFAULT 0 NOT NULL,
	`opening_date` text NOT NULL,
	`color` text DEFAULT 'gray' NOT NULL,
	`note` text,
	`archived` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_accounts_name_unique` ON `fin_accounts` (`name`);--> statement-breakpoint
CREATE TABLE `fin_pockets` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`name` text NOT NULL,
	`ownership` text DEFAULT 'mine' NOT NULL,
	`opening_paise` integer DEFAULT 0 NOT NULL,
	`note` text,
	`archived` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `fin_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_pockets_account_name_unique` ON `fin_pockets` (`account_id`,`name`);--> statement-breakpoint
CREATE INDEX `fin_pockets_account_idx` ON `fin_pockets` (`account_id`);--> statement-breakpoint
CREATE TABLE `fin_transfers` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`from_account_id` text,
	`from_pocket_id` text,
	`from_holding_id` text,
	`to_account_id` text,
	`to_pocket_id` text,
	`to_holding_id` text,
	`note` text,
	`recurring_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`from_account_id`) REFERENCES `fin_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`from_pocket_id`) REFERENCES `fin_pockets`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`from_holding_id`) REFERENCES `inv_holdings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_account_id`) REFERENCES `fin_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_pocket_id`) REFERENCES `fin_pockets`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`to_holding_id`) REFERENCES `inv_holdings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recurring_id`) REFERENCES `recurring_transactions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fin_transfers_date_idx` ON `fin_transfers` (`date`);--> statement-breakpoint
CREATE INDEX `fin_transfers_from_account_idx` ON `fin_transfers` (`from_account_id`);--> statement-breakpoint
CREATE INDEX `fin_transfers_to_account_idx` ON `fin_transfers` (`to_account_id`);--> statement-breakpoint
CREATE INDEX `fin_transfers_from_holding_idx` ON `fin_transfers` (`from_holding_id`);--> statement-breakpoint
CREATE INDEX `fin_transfers_to_holding_idx` ON `fin_transfers` (`to_holding_id`);--> statement-breakpoint
CREATE INDEX `fin_transfers_recurring_idx` ON `fin_transfers` (`recurring_id`);--> statement-breakpoint
CREATE TABLE `inv_holdings` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 'mutual_fund' NOT NULL,
	`platform` text,
	`start_date` text,
	`note` text,
	`archived` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `inv_holdings_type_idx` ON `inv_holdings` (`type`);--> statement-breakpoint
CREATE TABLE `inv_valuations` (
	`id` text PRIMARY KEY NOT NULL,
	`holding_id` text NOT NULL,
	`date` text NOT NULL,
	`value_paise` integer NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`holding_id`) REFERENCES `inv_holdings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inv_valuations_holding_date_unique` ON `inv_valuations` (`holding_id`,`date`);--> statement-breakpoint
ALTER TABLE `recurring_transactions` ADD `account_id` text REFERENCES fin_accounts(id);--> statement-breakpoint
ALTER TABLE `recurring_transactions` ADD `pocket_id` text REFERENCES fin_pockets(id);--> statement-breakpoint
ALTER TABLE `recurring_transactions` ADD `holding_id` text REFERENCES inv_holdings(id);--> statement-breakpoint
ALTER TABLE `transactions` ADD `account_id` text REFERENCES fin_accounts(id);--> statement-breakpoint
ALTER TABLE `transactions` ADD `pocket_id` text REFERENCES fin_pockets(id);--> statement-breakpoint
CREATE INDEX `transactions_account_idx` ON `transactions` (`account_id`);--> statement-breakpoint
CREATE INDEX `transactions_pocket_idx` ON `transactions` (`pocket_id`);--> statement-breakpoint
INSERT INTO `fin_accounts` (`id`, `name`, `type`, `opening_balance_paise`, `opening_date`)
SELECT lower(hex(randomblob(16))), labels.name, 'other', 0, labels.first_date
FROM (
	SELECT trim(`account`) AS name, min(`date`) AS first_date FROM (
		SELECT `account`, `date` FROM `transactions`
		UNION ALL
		SELECT `account`, `start_date` AS `date` FROM `recurring_transactions`
	)
	WHERE `account` IS NOT NULL AND trim(`account`) <> ''
	GROUP BY trim(`account`)
) AS labels;--> statement-breakpoint
UPDATE `transactions` SET `account_id` = (
	SELECT `id` FROM `fin_accounts` WHERE `fin_accounts`.`name` = trim(`transactions`.`account`)
) WHERE `account` IS NOT NULL AND trim(`account`) <> '';--> statement-breakpoint
UPDATE `recurring_transactions` SET `account_id` = (
	SELECT `id` FROM `fin_accounts` WHERE `fin_accounts`.`name` = trim(`recurring_transactions`.`account`)
) WHERE `account` IS NOT NULL AND trim(`account`) <> '';
