CREATE TABLE `home_layout` (
	`block_key` varchar(32) NOT NULL,
	`sort_order` int NOT NULL,
	`visible` boolean NOT NULL DEFAULT true,
	CONSTRAINT `home_layout_block_key` PRIMARY KEY(`block_key`)
);
