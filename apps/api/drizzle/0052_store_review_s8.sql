CREATE TABLE IF NOT EXISTS `review_blocks` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`blocker_id` int unsigned NOT NULL,
	`blocked_id` int unsigned NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `review_blocks_id` PRIMARY KEY(`id`),
	CONSTRAINT `review_blocks_once` UNIQUE(`blocker_id`,`blocked_id`),
	CONSTRAINT `review_blocks_blocker_id_users_id_fk` FOREIGN KEY (`blocker_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `review_blocks_blocked_id_users_id_fk` FOREIGN KEY (`blocked_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
ALTER TABLE `users` ADD `offers_opt_in` boolean DEFAULT false NOT NULL;
