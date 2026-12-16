CREATE TABLE `order_messages` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`order_id` int unsigned NOT NULL,
	`sender` enum('customer','driver') NOT NULL,
	`sender_id` int unsigned,
	`text` varchar(1000) NOT NULL DEFAULT '',
	`photos` json NOT NULL DEFAULT ('[]'),
	`quick` varchar(32),
	`created_at` datetime NOT NULL,
	`read_at` datetime,
	CONSTRAINT `order_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `kind` enum('order_accepted','order_rejected','order_ready','order_on_way','order_delivered','order_picked_up','new_order','offer','skip_warning','skip_block','driver_fine','campaign','order_priced','order_expired','order_approved','order_declined','support_reply','support_message','order_cancelled','order_cancelled_store','order_cancelled_driver','driver_reward','store_reward','store_penalty','driver_settled','order_out_store','order_chat') NOT NULL;--> statement-breakpoint
ALTER TABLE `order_messages` ADD CONSTRAINT `order_messages_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_messages` ADD CONSTRAINT `order_messages_sender_id_users_id_fk` FOREIGN KEY (`sender_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `order_messages_order_idx` ON `order_messages` (`order_id`,`id`);