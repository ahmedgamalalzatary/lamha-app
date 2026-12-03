CREATE INDEX `audit_log_target_idx` ON `audit_log` (`target_type`,`target_id`,`action`);--> statement-breakpoint
CREATE INDEX `order_events_order_status_idx` ON `order_events` (`order_id`,`status`,`at`);--> statement-breakpoint
CREATE INDEX `order_events_status_at_idx` ON `order_events` (`status`,`at`,`order_id`);--> statement-breakpoint
CREATE INDEX `orders_created_idx` ON `orders` (`created_at`);