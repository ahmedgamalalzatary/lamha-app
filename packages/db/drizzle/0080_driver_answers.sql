CREATE TABLE `driver_answers` (
	`driver_id` int unsigned NOT NULL,
	`order_id` int unsigned NOT NULL,
	`answer` enum('accepted','skipped','ignored','given_back') NOT NULL,
	`at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `driver_answers_driver_id_order_id_pk` PRIMARY KEY(`driver_id`,`order_id`)
);
--> statement-breakpoint
ALTER TABLE `driver_answers` ADD CONSTRAINT `driver_answers_driver_id_users_id_fk` FOREIGN KEY (`driver_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `driver_answers` ADD CONSTRAINT `driver_answers_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;