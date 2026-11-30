CREATE TABLE `driver_settlements` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`driver_id` int unsigned NOT NULL,
	`orders` int unsigned NOT NULL,
	`owed_to_him` decimal(10,2) NOT NULL,
	`he_holds` decimal(10,2) NOT NULL,
	`difference` decimal(10,2) NOT NULL,
	`payer` enum('app','driver'),
	`by_id` int unsigned,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `driver_settlements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `kind` enum('order_accepted','order_rejected','order_ready','order_on_way','order_delivered','order_picked_up','new_order','offer','skip_warning','skip_block','driver_fine','campaign','order_priced','order_expired','order_approved','order_declined','support_reply','support_message','order_cancelled','order_cancelled_store','order_cancelled_driver','driver_reward','store_reward','store_penalty','driver_settled') NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `driver_settlement_id` int unsigned;--> statement-breakpoint
ALTER TABLE `driver_payouts` ADD `settlement_id` int unsigned;--> statement-breakpoint
ALTER TABLE `reward_records` ADD `settlement_id` int unsigned;--> statement-breakpoint
ALTER TABLE `driver_settlements` ADD CONSTRAINT `driver_settlements_driver_id_users_id_fk` FOREIGN KEY (`driver_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `driver_settlements` ADD CONSTRAINT `driver_settlements_by_id_users_id_fk` FOREIGN KEY (`by_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `driver_settlements_driver_idx` ON `driver_settlements` (`driver_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `driver_payouts` ADD CONSTRAINT `driver_payouts_settlement_id_driver_settlements_id_fk` FOREIGN KEY (`settlement_id`) REFERENCES `driver_settlements`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reward_records` ADD CONSTRAINT `reward_records_settlement_id_driver_settlements_id_fk` FOREIGN KEY (`settlement_id`) REFERENCES `driver_settlements`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `orders_driver_settlement_idx` ON `orders` (`driver_id`,`driver_settlement_id`);