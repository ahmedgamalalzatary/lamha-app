-- One statement for both columns: a retried deploy never finds one of them already added.
ALTER TABLE `products` ADD `images` json DEFAULT ('[]') NOT NULL, ADD `calories` int unsigned;--> statement-breakpoint
-- D18: every product with a photo keeps it as its main (first) one; its updated_at stays as it was.
UPDATE `products` SET `images` = JSON_ARRAY(`image`), `updated_at` = `updated_at` WHERE `image` IS NOT NULL;
