CREATE TABLE `game_bags` (
	`user_id` int unsigned NOT NULL,
	`week` date NOT NULL,
	`kind` enum('points','wallet') NOT NULL,
	`amount` int unsigned NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `game_bags_user_id_week_pk` PRIMARY KEY(`user_id`,`week`)
);
--> statement-breakpoint
CREATE TABLE `game_settings` (
	`id` int unsigned NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`stamps_needed` int unsigned NOT NULL DEFAULT 5,
	`needs_order` boolean NOT NULL DEFAULT false,
	`prizes` json,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `game_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `game_stamps` (
	`user_id` int unsigned NOT NULL,
	`day` date NOT NULL,
	`seconds` int unsigned NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `game_stamps_user_id_day_pk` PRIMARY KEY(`user_id`,`day`)
);
--> statement-breakpoint
ALTER TABLE `wallet_transactions` MODIFY COLUMN `reason` enum('admin','order','refund','invite_reward','invite_welcome','invite_expired','game') NOT NULL;--> statement-breakpoint
ALTER TABLE `points_transactions` MODIFY COLUMN `reason` enum('order','refund','admin','invite_reward','game') NOT NULL;--> statement-breakpoint
ALTER TABLE `game_bags` ADD CONSTRAINT `game_bags_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `game_stamps` ADD CONSTRAINT `game_stamps_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `game_bags_week_idx` ON `game_bags` (`week`);--> statement-breakpoint
CREATE INDEX `game_stamps_day_idx` ON `game_stamps` (`day`);--> statement-breakpoint
INSERT INTO `game_settings` (`id`) VALUES (1);