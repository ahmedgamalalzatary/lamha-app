CREATE TABLE `delivery_tiers` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`from_km` decimal(6,2) NOT NULL,
	`to_km` decimal(6,2) NOT NULL,
	`driver_amount` decimal(10,2) NOT NULL,
	`client_fee` decimal(10,2) NOT NULL,
	`service_fee` decimal(10,2) NOT NULL DEFAULT 0,
	`discount` decimal(10,2),
	`sort` smallint unsigned NOT NULL,
	CONSTRAINT `delivery_tiers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `stores` ADD `uses_tiers` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `service_fee` decimal(10,2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `tier_snapshot` json;