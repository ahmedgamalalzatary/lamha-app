CREATE TABLE `ticket_report_bands` (
	`measure` enum('accept','resolve','total') NOT NULL,
	`min_minutes` smallint unsigned NOT NULL,
	`max_minutes` smallint unsigned NOT NULL,
	CONSTRAINT `ticket_report_bands_measure` PRIMARY KEY(`measure`)
);
--> statement-breakpoint
ALTER TABLE `tickets` MODIFY COLUMN `status` enum('open','taken','done') NOT NULL DEFAULT 'open';--> statement-breakpoint
ALTER TABLE `tickets` ADD `taken_at` datetime;--> statement-breakpoint
ALTER TABLE `tickets` ADD `taken_by_id` int unsigned;--> statement-breakpoint
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_taken_by_id_users_id_fk` FOREIGN KEY (`taken_by_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
INSERT INTO `ticket_report_bands` (`measure`, `min_minutes`, `max_minutes`) VALUES ('accept', 1, 5), ('resolve', 3, 15), ('total', 5, 20);--> statement-breakpoint
UPDATE `tickets` SET `taken_by_id` = `done_by_id` WHERE `status` = 'done';--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `user_id`, 'tickets.take' FROM `admin_permissions` WHERE `key` = 'tickets.done';--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `user_id`, 'reports.tickets' FROM `admin_permissions` WHERE `key` = 'tickets.read';