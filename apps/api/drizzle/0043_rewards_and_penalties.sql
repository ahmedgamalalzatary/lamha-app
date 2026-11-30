CREATE TABLE `regulations` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`name` varchar(80) NOT NULL,
	`kind` enum('reward','penalty') NOT NULL,
	`audience` enum('driver','store') NOT NULL,
	`amount` decimal(10,2) NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `regulations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `reward_records` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`regulation_id` int unsigned NOT NULL,
	`kind` enum('reward','penalty') NOT NULL,
	`audience` enum('driver','store') NOT NULL,
	`driver_id` int unsigned,
	`store_id` int unsigned,
	`amount` decimal(10,2) NOT NULL,
	`reason` varchar(200) NOT NULL,
	`notes` varchar(500),
	`order_id` int unsigned,
	`ticket_id` int unsigned,
	`by_id` int unsigned,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `reward_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `audit_log` MODIFY COLUMN `target_type` enum('account','store','zone','settings','order','ticket','campaign','coupon','banner','product','category','regulation','record') NOT NULL;--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `kind` enum('order_accepted','order_rejected','order_ready','order_on_way','order_delivered','order_picked_up','new_order','offer','skip_warning','skip_block','driver_fine','campaign','order_priced','order_expired','order_approved','order_declined','support_reply','support_message','order_cancelled','order_cancelled_store','order_cancelled_driver','driver_reward','store_reward','store_penalty') NOT NULL;--> statement-breakpoint
ALTER TABLE `reward_records` ADD CONSTRAINT `reward_records_regulation_id_regulations_id_fk` FOREIGN KEY (`regulation_id`) REFERENCES `regulations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reward_records` ADD CONSTRAINT `reward_records_driver_id_users_id_fk` FOREIGN KEY (`driver_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reward_records` ADD CONSTRAINT `reward_records_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reward_records` ADD CONSTRAINT `reward_records_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reward_records` ADD CONSTRAINT `reward_records_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reward_records` ADD CONSTRAINT `reward_records_by_id_users_id_fk` FOREIGN KEY (`by_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `reward_records_driver_idx` ON `reward_records` (`driver_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `reward_records_store_idx` ON `reward_records` (`store_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `reward_records_created_idx` ON `reward_records` (`created_at`);--> statement-breakpoint
-- D5: Phase 24's courier fines become penalties under one regulation, with their reason, order, admin and time.
INSERT INTO `regulations` (`name`, `kind`, `audience`, `amount`, `active`) SELECT 'خصم من الحساب', 'penalty', 'driver', 0, true FROM DUAL WHERE EXISTS (SELECT 1 FROM `driver_fines`);--> statement-breakpoint
INSERT INTO `reward_records` (`regulation_id`, `kind`, `audience`, `driver_id`, `amount`, `reason`, `order_id`, `by_id`, `created_at`, `updated_at`)
SELECT (SELECT MIN(`id`) FROM `regulations` WHERE `name` = 'خصم من الحساب'), 'penalty', 'driver', `driver_id`, `amount`, `reason`, `order_id`, `by_id`, `created_at`, `created_at` FROM `driver_fines` ORDER BY `id`;
