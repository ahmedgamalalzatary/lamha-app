ALTER TABLE `audit_log` MODIFY COLUMN `target_type` enum('account','store','zone','settings','order','ticket','campaign','coupon','banner','product','category') NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `app_percent` decimal(5,2);--> statement-breakpoint
ALTER TABLE `store_categories` ADD `app_percent` decimal(5,2);--> statement-breakpoint
ALTER TABLE `order_lines` ADD `app_percent` decimal(5,2);--> statement-breakpoint
ALTER TABLE `order_lines` ADD `app_share` decimal(10,2);