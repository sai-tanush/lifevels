ALTER TABLE `fin_transfers` ADD `import_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `fin_transfers_import_key_unique` ON `fin_transfers` (`import_key`);--> statement-breakpoint
ALTER TABLE `inv_holdings` ADD `amfi_code` text;