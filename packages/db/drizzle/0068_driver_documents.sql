CREATE TABLE `driver_documents` (
	`driver_id` int unsigned NOT NULL,
	`kind` enum('id_front','id_back','licence_front','licence_back') NOT NULL,
	`path` varchar(255) NOT NULL,
	`uploaded_by_id` int unsigned,
	`uploaded_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `driver_documents_driver_id_kind_pk` PRIMARY KEY(`driver_id`,`kind`)
);
--> statement-breakpoint
ALTER TABLE `driver_documents` ADD CONSTRAINT `driver_documents_driver_id_users_id_fk` FOREIGN KEY (`driver_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `driver_documents` ADD CONSTRAINT `driver_documents_uploaded_by_id_users_id_fk` FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;