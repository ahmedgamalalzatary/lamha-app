CREATE TABLE `crash_reports` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`user_id` int unsigned,
	`name` varchar(100) NOT NULL,
	`message` varchar(1000) NOT NULL,
	`stack` text,
	`component_stack` text,
	`screen` varchar(200),
	`fatal` boolean NOT NULL,
	`platform` enum('android','ios') NOT NULL,
	`build` int unsigned NOT NULL,
	`version` varchar(100),
	`happened_at` datetime NOT NULL,
	`device` json NOT NULL,
	`received_at` datetime NOT NULL,
	CONSTRAINT `crash_reports_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `crash_reports` ADD CONSTRAINT `crash_reports_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `crash_reports_received_idx` ON `crash_reports` (`received_at`);