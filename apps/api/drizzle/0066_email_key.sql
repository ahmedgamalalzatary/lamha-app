ALTER TABLE `users` ADD `email_key` varchar(255);--> statement-breakpoint
CREATE INDEX `users_email_key_idx` ON `users` (`email_key`);--> statement-breakpoint
UPDATE `users` SET `email_key` = CASE
  WHEN SUBSTRING_INDEX(LOWER(TRIM(`email`)), '@', -1) IN ('gmail.com', 'googlemail.com')
    THEN CONCAT(REPLACE(SUBSTRING_INDEX(SUBSTRING_INDEX(LOWER(TRIM(`email`)), '@', 1), '+', 1), '.', ''), '@gmail.com')
  ELSE LOWER(TRIM(`email`))
END WHERE `email` IS NOT NULL;
