ALTER TABLE `admin_alerts` MODIFY COLUMN `kind` enum('chat_message','driver_chat_message','ticket_new','order_new','order_problem') NOT NULL;--> statement-breakpoint
ALTER TABLE `support_chats` ADD `party` enum('customer','driver') DEFAULT 'customer' NOT NULL;--> statement-breakpoint
CREATE INDEX `support_chats_party_idx` ON `support_chats` (`party`,`status`,`last_message_at`);--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `user_id`, 'chats.drivers.read' FROM `admin_permissions` WHERE `key` = 'chats.customers.read';--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `user_id`, 'chats.drivers.reply' FROM `admin_permissions` WHERE `key` = 'chats.customers.reply';