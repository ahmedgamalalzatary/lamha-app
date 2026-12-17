CREATE TABLE `outreach_recipients` (
	`send_id` int unsigned NOT NULL,
	`user_id` int unsigned NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `outreach_recipients_send_id_user_id_pk` PRIMARY KEY(`send_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `outreach_sends` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`kind` enum('message','reminder') NOT NULL,
	`title` varchar(80) NOT NULL,
	`body` varchar(300) NOT NULL,
	`coupon_id` int unsigned,
	`recipients` int unsigned NOT NULL,
	`skipped` int unsigned NOT NULL,
	`dedupe_key` varchar(64) NOT NULL,
	`sent_by_id` int unsigned NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `outreach_sends_id` PRIMARY KEY(`id`),
	CONSTRAINT `outreach_sends_dedupe_key_unique` UNIQUE(`dedupe_key`)
);
--> statement-breakpoint
ALTER TABLE `outreach_recipients` ADD CONSTRAINT `outreach_recipients_send_id_outreach_sends_id_fk` FOREIGN KEY (`send_id`) REFERENCES `outreach_sends`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `outreach_recipients` ADD CONSTRAINT `outreach_recipients_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `outreach_sends` ADD CONSTRAINT `outreach_sends_coupon_id_coupons_id_fk` FOREIGN KEY (`coupon_id`) REFERENCES `coupons`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `outreach_sends` ADD CONSTRAINT `outreach_sends_sent_by_id_users_id_fk` FOREIGN KEY (`sent_by_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `outreach_recipients_user_idx` ON `outreach_recipients` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `outreach_sends_coupon_idx` ON `outreach_sends` (`coupon_id`,`kind`,`id`);