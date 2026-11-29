CREATE TABLE `rail_picks` (
	`banner_id` int unsigned NOT NULL,
	`product_id` int unsigned NOT NULL,
	`sort_order` int NOT NULL,
	`sticker` varchar(24),
	CONSTRAINT `rail_picks_banner_id_product_id_pk` PRIMARY KEY(`banner_id`,`product_id`)
);
--> statement-breakpoint
ALTER TABLE `banners` ADD `title` varchar(60);--> statement-breakpoint
ALTER TABLE `banners` ADD `subtitle` varchar(80);--> statement-breakpoint
ALTER TABLE `rail_picks` ADD CONSTRAINT `rail_picks_banner_id_banners_id_fk` FOREIGN KEY (`banner_id`) REFERENCES `banners`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rail_picks` ADD CONSTRAINT `rail_picks_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `rail_picks_product_idx` ON `rail_picks` (`product_id`);