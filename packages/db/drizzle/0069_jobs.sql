CREATE TABLE `job_chunks` (
	`job_id` int unsigned NOT NULL,
	`seq` int unsigned NOT NULL,
	`items` json NOT NULL,
	`done` boolean NOT NULL DEFAULT false,
	`done_at` datetime(3),
	CONSTRAINT `job_chunks_job_id_seq_pk` PRIMARY KEY(`job_id`,`seq`)
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`type` varchar(40) NOT NULL,
	`status` enum('queued','running','done','failed') NOT NULL DEFAULT 'queued',
	`ref_type` varchar(30),
	`ref_id` int unsigned,
	`payload` json NOT NULL,
	`total_chunks` int unsigned NOT NULL,
	`done_chunks` int unsigned NOT NULL DEFAULT 0,
	`total_items` int unsigned NOT NULL,
	`done_items` int unsigned NOT NULL DEFAULT 0,
	`attempts` int unsigned NOT NULL DEFAULT 0,
	`max_attempts` int unsigned NOT NULL DEFAULT 5,
	`run_after` datetime(3) NOT NULL,
	`locked_by` varchar(64),
	`locked_until` datetime(3),
	`last_error` varchar(1000),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`started_at` datetime(3),
	`finished_at` datetime(3),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `job_chunks` ADD CONSTRAINT `job_chunks_job_id_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `jobs_claim_idx` ON `jobs` (`status`,`run_after`,`id`);--> statement-breakpoint
CREATE INDEX `jobs_ref_idx` ON `jobs` (`ref_type`,`ref_id`);