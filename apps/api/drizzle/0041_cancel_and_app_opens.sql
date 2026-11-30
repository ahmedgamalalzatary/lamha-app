CREATE TABLE `app_opens` (
	`user_id` int unsigned NOT NULL,
	`day` date NOT NULL,
	CONSTRAINT `app_opens_user_id_day_pk` PRIMARY KEY(`user_id`,`day`)
);
--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `kind` enum('order_accepted','order_rejected','order_ready','order_on_way','order_delivered','order_picked_up','new_order','offer','skip_warning','skip_block','driver_fine','campaign','order_priced','order_expired','order_approved','order_declined','support_reply','support_message','order_cancelled','order_cancelled_store','order_cancelled_driver') NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `cancel_party` enum('customer','supplier','courier','operations');--> statement-breakpoint
ALTER TABLE `orders` ADD `cancel_reason` varchar(40);--> statement-breakpoint
ALTER TABLE `orders` ADD `cancel_note` varchar(200);--> statement-breakpoint
ALTER TABLE `orders` ADD `cancel_stage` enum('pending_review','awaiting_approval','preparing','ready','out_for_delivery','delivered','rejected','cancelled');--> statement-breakpoint
ALTER TABLE `orders` ADD `cancelled_at` datetime;--> statement-breakpoint
ALTER TABLE `app_opens` ADD CONSTRAINT `app_opens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `app_opens_day_idx` ON `app_opens` (`day`);--> statement-breakpoint
CREATE INDEX `orders_cancelled_idx` ON `orders` (`cancelled_at`);--> statement-breakpoint
-- D1 backfill: orders that stopped before D1 get when, the stage they stopped at, and who. Rejected ones
-- are the store's (no reason was asked); cancelled ones were pharmacy requests the customer declined
-- (by them) or let lapse (by nobody).
UPDATE `orders` o JOIN `order_events` e ON e.`order_id` = o.`id` AND e.`status` = o.`status` SET o.`cancelled_at` = e.`at` WHERE o.`status` IN ('rejected', 'cancelled');--> statement-breakpoint
UPDATE `orders` o SET o.`cancel_stage` = (SELECT e.`status` FROM `order_events` e WHERE e.`order_id` = o.`id` AND e.`status` NOT IN ('rejected', 'cancelled') ORDER BY e.`id` DESC LIMIT 1) WHERE o.`status` IN ('rejected', 'cancelled');--> statement-breakpoint
UPDATE `orders` SET `cancel_party` = 'supplier' WHERE `status` = 'rejected';--> statement-breakpoint
UPDATE `orders` o JOIN `order_events` e ON e.`order_id` = o.`id` AND e.`status` = 'cancelled' SET o.`cancel_party` = 'customer', o.`cancel_reason` = IF(e.`by_user_id` IS NULL, 'approval_expired', 'price_declined') WHERE o.`status` = 'cancelled';
