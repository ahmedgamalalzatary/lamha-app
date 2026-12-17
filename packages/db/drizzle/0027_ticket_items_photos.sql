ALTER TABLE `tickets` ADD `items` json DEFAULT ('[]') NOT NULL;--> statement-breakpoint
ALTER TABLE `tickets` ADD `photos` json DEFAULT ('[]') NOT NULL;