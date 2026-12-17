ALTER TABLE `users` ADD `google_sub` varchar(255);--> statement-breakpoint
ALTER TABLE `users` ADD `apple_sub` varchar(255);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_google_sub_unique` UNIQUE(`google_sub`);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_apple_sub_unique` UNIQUE(`apple_sub`);