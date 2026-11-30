ALTER TABLE `products` ADD `images` json DEFAULT ('[]') NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `calories` int unsigned;--> statement-breakpoint
-- D18: every product with a photo keeps it as its main (first) one.
UPDATE `products` SET `images` = JSON_ARRAY(`image`) WHERE `image` IS NOT NULL;
