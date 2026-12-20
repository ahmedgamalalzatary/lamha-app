CREATE TABLE `traffic` (
	`span` enum('minute','hour','day') NOT NULL,
	`at` datetime NOT NULL,
	`requests` int unsigned NOT NULL DEFAULT 0,
	`people` int unsigned NOT NULL DEFAULT 0,
	`customers` int unsigned NOT NULL DEFAULT 0,
	`partners` int unsigned NOT NULL DEFAULT 0,
	`drivers` int unsigned NOT NULL DEFAULT 0,
	`admins` int unsigned NOT NULL DEFAULT 0,
	`guests` int unsigned NOT NULL DEFAULT 0,
	`peak_second` int unsigned NOT NULL DEFAULT 0,
	`peak_second_at` datetime,
	`peak_minute` int unsigned NOT NULL DEFAULT 0,
	`peak_minute_at` datetime,
	`peak_minute_people` int unsigned NOT NULL DEFAULT 0,
	CONSTRAINT `traffic_span_at_pk` PRIMARY KEY(`span`,`at`)
);
--> statement-breakpoint
CREATE TABLE `traffic_people` (
	`span` enum('minute','hour','day') NOT NULL,
	`at` datetime NOT NULL,
	`who` varchar(24) NOT NULL,
	`kind` enum('customer','partner','driver','admin','guest') NOT NULL,
	CONSTRAINT `traffic_people_span_at_who_pk` PRIMARY KEY(`span`,`at`,`who`)
);
--> statement-breakpoint
CREATE TABLE `traffic_seconds` (
	`at` datetime NOT NULL,
	`requests` int unsigned NOT NULL DEFAULT 0,
	CONSTRAINT `traffic_seconds_at` PRIMARY KEY(`at`)
);
--> statement-breakpoint
INSERT IGNORE INTO `admin_permissions` (`user_id`, `key`) SELECT `user_id`, 'reports.traffic' FROM `admin_permissions` WHERE `key` = 'reports.app_versions';