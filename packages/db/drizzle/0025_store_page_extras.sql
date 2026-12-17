ALTER TABLE `cart_lines` ADD `note` varchar(120) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `order_lines` ADD `note` varchar(120) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ratings` ADD `reply` varchar(500);--> statement-breakpoint
ALTER TABLE `ratings` ADD `replied_at` timestamp;