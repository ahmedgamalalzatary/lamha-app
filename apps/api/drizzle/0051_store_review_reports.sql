CREATE TABLE IF NOT EXISTS `review_reports` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`rating_id` int unsigned NOT NULL,
	`reporter_id` int unsigned NOT NULL,
	`reason` enum('abusive','personal','spam','fake','other') NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `review_reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `review_reports_once` UNIQUE(`rating_id`,`reporter_id`),
	CONSTRAINT `review_reports_rating_id_ratings_id_fk` FOREIGN KEY (`rating_id`) REFERENCES `ratings`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `review_reports_reporter_id_users_id_fk` FOREIGN KEY (`reporter_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
ALTER TABLE `audit_log` MODIFY COLUMN `target_type` enum('account','store','zone','settings','order','ticket','campaign','coupon','banner','product','category','regulation','record','expense','expense_category','rating') NOT NULL;--> statement-breakpoint
ALTER TABLE `ratings` ADD `hidden_at` datetime;
