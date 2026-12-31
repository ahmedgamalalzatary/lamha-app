CREATE TABLE `home_tile_stores` (
	`tile_id` int unsigned NOT NULL,
	`store_id` int unsigned NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	CONSTRAINT `home_tile_stores_tile_id_store_id_pk` PRIMARY KEY(`tile_id`,`store_id`)
);
--> statement-breakpoint
ALTER TABLE `home_tile_stores` ADD CONSTRAINT `home_tile_stores_tile_id_home_tiles_id_fk` FOREIGN KEY (`tile_id`) REFERENCES `home_tiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `home_tile_stores` ADD CONSTRAINT `home_tile_stores_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `home_tile_stores_store_idx` ON `home_tile_stores` (`store_id`);