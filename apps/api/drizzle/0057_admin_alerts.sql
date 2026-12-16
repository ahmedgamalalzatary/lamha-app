CREATE TABLE `admin_alert_reads` (
	`user_id` int unsigned NOT NULL,
	`alert_id` int unsigned NOT NULL,
	CONSTRAINT `admin_alert_reads_user_id_alert_id_pk` PRIMARY KEY(`user_id`,`alert_id`)
);
--> statement-breakpoint
CREATE TABLE `admin_alerts` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`kind` enum('chat_message','ticket_new','order_new','order_problem') NOT NULL,
	`title` varchar(160) NOT NULL,
	`body` varchar(300) NOT NULL DEFAULT '',
	`link` varchar(255),
	`subject_id` int unsigned,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_alerts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `alert_settings` (
	`id` int unsigned NOT NULL,
	`store_accept_minutes` smallint unsigned NOT NULL DEFAULT 5,
	`driver_wait_minutes` smallint unsigned NOT NULL DEFAULT 10,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `alert_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `orders` ADD `store_late_alerted_at` datetime;--> statement-breakpoint
ALTER TABLE `orders` ADD `no_driver_alerted_at` datetime;--> statement-breakpoint
ALTER TABLE `admin_alert_reads` ADD CONSTRAINT `admin_alert_reads_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `admin_alert_reads` ADD CONSTRAINT `admin_alert_reads_alert_id_admin_alerts_id_fk` FOREIGN KEY (`alert_id`) REFERENCES `admin_alerts`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `admin_alerts_created_idx` ON `admin_alerts` (`created_at`);--> statement-breakpoint
CREATE INDEX `admin_alerts_kind_idx` ON `admin_alerts` (`kind`,`id`);--> statement-breakpoint
INSERT INTO `alert_settings` (`id`) VALUES (1);--> statement-breakpoint
UPDATE `orders` SET `store_late_alerted_at` = now() WHERE `status` = 'pending_review' AND `created_at` <= now() - INTERVAL 5 MINUTE;--> statement-breakpoint
UPDATE `orders` SET `no_driver_alerted_at` = now() WHERE `status` IN ('preparing','ready') AND `driver_id` IS NULL AND EXISTS (SELECT 1 FROM `order_events` `e` WHERE `e`.`order_id` = `orders`.`id` AND `e`.`status` IN ('preparing','ready') AND `e`.`at` <= now() - INTERVAL 10 MINUTE);--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `id`, 'notifications.read' FROM `users` WHERE `role` = 'admin' AND `deleted_at` IS NULL;
