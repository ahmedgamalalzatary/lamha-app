CREATE TABLE `send_prices` (
	`zone_a` int unsigned NOT NULL,
	`zone_b` int unsigned NOT NULL,
	`price` decimal(10,2) NOT NULL,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `send_prices_zone_a_zone_b_pk` PRIMARY KEY(`zone_a`,`zone_b`)
);
--> statement-breakpoint
ALTER TABLE `order_events` MODIFY COLUMN `status` enum('pending_review','awaiting_approval','preparing','ready','out_for_delivery','delivered','rejected','cancelled') NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` MODIFY COLUMN `status` enum('pending_review','awaiting_approval','preparing','ready','out_for_delivery','delivered','rejected','cancelled') NOT NULL DEFAULT 'pending_review';--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `kind` enum('order_accepted','order_rejected','order_ready','order_on_way','order_delivered','order_picked_up','new_order','offer','skip_warning','skip_block','driver_fine','campaign','order_priced','order_expired','order_approved','order_declined') NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `send_what` enum('documents','home_food','keys','parcel','other');--> statement-breakpoint
ALTER TABLE `orders` ADD `send_size` enum('small','medium','large');--> statement-breakpoint
ALTER TABLE `orders` ADD `send_from_zone_id` int unsigned;--> statement-breakpoint
ALTER TABLE `orders` ADD `send_from_zone` varchar(120);--> statement-breakpoint
ALTER TABLE `orders` ADD `send_from_text` varchar(200);--> statement-breakpoint
ALTER TABLE `orders` ADD `send_to_zone_id` int unsigned;--> statement-breakpoint
ALTER TABLE `orders` ADD `send_to_zone` varchar(120);--> statement-breakpoint
ALTER TABLE `orders` ADD `send_to_text` varchar(200);--> statement-breakpoint
ALTER TABLE `send_prices` ADD CONSTRAINT `send_prices_zone_a_zones_id_fk` FOREIGN KEY (`zone_a`) REFERENCES `zones`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `send_prices` ADD CONSTRAINT `send_prices_zone_b_zones_id_fk` FOREIGN KEY (`zone_b`) REFERENCES `zones`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_send_from_zone_id_zones_id_fk` FOREIGN KEY (`send_from_zone_id`) REFERENCES `zones`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_send_to_zone_id_zones_id_fk` FOREIGN KEY (`send_to_zone_id`) REFERENCES `zones`(`id`) ON DELETE no action ON UPDATE no action;