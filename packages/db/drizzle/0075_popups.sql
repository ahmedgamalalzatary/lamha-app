CREATE TABLE `popups` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`title` varchar(80) NOT NULL,
	`image` varchar(255) NOT NULL,
	`target` enum('none','store','product','link') NOT NULL DEFAULT 'none',
	`store_id` int unsigned,
	`product_id` int unsigned,
	`url` varchar(500),
	`frequency` enum('once','daily','every_open') NOT NULL DEFAULT 'daily',
	`active` boolean NOT NULL DEFAULT true,
	`starts_on` date,
	`ends_on` date,
	`daily_from` varchar(5),
	`daily_to` varchar(5),
	`zone_ids` json NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `popups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `audit_log` MODIFY COLUMN `target_type` enum('account','store','zone','settings','order','ticket','campaign','coupon','banner','popup','product','category','regulation','record','expense','expense_category','rating') NOT NULL;--> statement-breakpoint
ALTER TABLE `popups` ADD CONSTRAINT `popups_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `popups` ADD CONSTRAINT `popups_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;