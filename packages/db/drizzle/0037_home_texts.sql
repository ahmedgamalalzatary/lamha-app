CREATE TABLE `home_texts` (
	`id` int unsigned NOT NULL,
	`carousel_title` varchar(60),
	`points_title` varchar(60),
	`offers_title` varchar(60),
	`discounts_title` varchar(60),
	`discounts_image` varchar(255),
	`coupons_title` varchar(60),
	`coupons_image` varchar(255),
	`delivery_title` varchar(60),
	`delivery_image` varchar(255),
	CONSTRAINT `home_texts_id` PRIMARY KEY(`id`)
);
