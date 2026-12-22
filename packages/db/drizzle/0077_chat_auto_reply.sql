CREATE TABLE `chat_auto_replies` (
	`party` enum('customer','driver') NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`text` varchar(1000) NOT NULL DEFAULT '',
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `chat_auto_replies_party` PRIMARY KEY(`party`)
);
--> statement-breakpoint
ALTER TABLE `support_messages` ADD `auto` boolean DEFAULT false NOT NULL;--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `user_id`, 'chat_auto_reply.read' FROM `admin_permissions` WHERE `key` = 'faqs.read';--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `user_id`, 'chat_auto_reply.update' FROM `admin_permissions` WHERE `key` = 'faqs.manage';
