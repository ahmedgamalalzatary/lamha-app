CREATE TABLE `bot_settings` (
	`id` int unsigned NOT NULL,
	`enabled` boolean NOT NULL DEFAULT true,
	`daily_limit` int unsigned NOT NULL DEFAULT 50,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bot_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bot_usage` (
	`user_id` int unsigned NOT NULL,
	`day` date NOT NULL,
	`count` int unsigned NOT NULL DEFAULT 0,
	CONSTRAINT `bot_usage_user_id_day_pk` PRIMARY KEY(`user_id`,`day`)
);
--> statement-breakpoint
ALTER TABLE `bot_usage` ADD CONSTRAINT `bot_usage_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO `bot_settings` (`id`) VALUES (1);
