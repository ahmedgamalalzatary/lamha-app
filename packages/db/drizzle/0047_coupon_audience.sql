CREATE TABLE `coupon_customers` (
	`coupon_id` int unsigned NOT NULL,
	`user_id` int unsigned NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `coupon_customers_coupon_id_user_id_pk` PRIMARY KEY(`coupon_id`,`user_id`)
);
--> statement-breakpoint
ALTER TABLE `coupons` ADD `audience` enum('all','new','listed') DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE `coupon_customers` ADD CONSTRAINT `coupon_customers_coupon_id_coupons_id_fk` FOREIGN KEY (`coupon_id`) REFERENCES `coupons`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `coupon_customers` ADD CONSTRAINT `coupon_customers_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `coupon_customers_user_idx` ON `coupon_customers` (`user_id`);