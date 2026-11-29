CREATE TABLE `app_versions` (
	`platform` enum('android','ios') NOT NULL,
	`min_build` int unsigned NOT NULL DEFAULT 1,
	`latest_build` int unsigned NOT NULL DEFAULT 1,
	`store_url` varchar(500) NOT NULL DEFAULT '',
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `app_versions_platform` PRIMARY KEY(`platform`)
);
--> statement-breakpoint
INSERT INTO `app_versions` (`platform`, `min_build`, `latest_build`, `store_url`) VALUES ('android', 1, 1, ''), ('ios', 1, 1, '');
