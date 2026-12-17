CREATE TABLE `faqs` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`question` varchar(200) NOT NULL,
	`answer` varchar(1000) NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`sort_order` smallint unsigned NOT NULL,
	CONSTRAINT `faqs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `support_chats` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`customer_id` int unsigned NOT NULL,
	`status` enum('open','closed') NOT NULL DEFAULT 'open',
	`customer_unread` smallint unsigned NOT NULL DEFAULT 0,
	`admin_unread` smallint unsigned NOT NULL DEFAULT 0,
	`last_message_at` datetime NOT NULL,
	`closed_at` datetime,
	`closed_by_id` int unsigned,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `support_chats_id` PRIMARY KEY(`id`),
	CONSTRAINT `support_chats_customer_id_unique` UNIQUE(`customer_id`)
);
--> statement-breakpoint
CREATE TABLE `support_messages` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`chat_id` int unsigned NOT NULL,
	`sender` enum('customer','admin') NOT NULL,
	`admin_id` int unsigned,
	`text` varchar(1000) NOT NULL DEFAULT '',
	`photos` json NOT NULL DEFAULT ('[]'),
	`order_id` int unsigned,
	`created_at` datetime NOT NULL,
	CONSTRAINT `support_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `kind` enum('order_accepted','order_rejected','order_ready','order_on_way','order_delivered','order_picked_up','new_order','offer','skip_warning','skip_block','driver_fine','campaign','order_priced','order_expired','order_approved','order_declined','support_reply','support_message') NOT NULL;--> statement-breakpoint
ALTER TABLE `support_chats` ADD CONSTRAINT `support_chats_customer_id_users_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_chats` ADD CONSTRAINT `support_chats_closed_by_id_users_id_fk` FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_chat_id_support_chats_id_fk` FOREIGN KEY (`chat_id`) REFERENCES `support_chats`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_admin_id_users_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `support_chats_inbox_idx` ON `support_chats` (`status`,`last_message_at`);--> statement-breakpoint
CREATE INDEX `support_messages_chat_idx` ON `support_messages` (`chat_id`,`id`);
--> statement-breakpoint
INSERT INTO `faqs` (`question`, `answer`, `sort_order`) VALUES
('هل في رسوم خدمة؟', 'لأ. اللي بتشوفه في الفاتورة قبل التأكيد هو اللي بتدفعه: الطلب والتوصيل بس، وأي خصم بيظهر سطر لوحده.', 1),
('جالي صنف غلط أو ناقص؟', 'من صفحة الطلب دوس «في مشكلة؟» واختار الأصناف، وتقدر تبعت صور. فريق الدعم هيراجعها ويتواصل معاك.', 2),
('التوصيل المجاني بيشتغل إزاي؟', 'المحلات اللي فيها توصيل مجاني ليها حد للطلب، والسلة بتقولك فاضلك كام. لما توصله، سطر التوصيل بيبقى صفر.', 3),
('أدفع إزاي؟', 'كاش عند الاستلام، أو من رصيد محفظتك والباقي كاش.', 4),
('إزاي أجمع نقط؟', 'كل طلب بيجيبلك نقط، وتقدر تستبدلها لما توصل للحد الأدنى. التفاصيل في نقاطي.', 5);
