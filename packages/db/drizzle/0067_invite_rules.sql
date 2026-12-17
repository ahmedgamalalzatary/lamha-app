ALTER TABLE `points_transactions` MODIFY COLUMN `reason` enum('order','refund','admin','invite_reward') NOT NULL;--> statement-breakpoint
ALTER TABLE `invite_credits` ADD `min_order` decimal(10,2);--> statement-breakpoint
ALTER TABLE `invite_settings` ADD `timing` enum('both_signup','friend_signup_inviter_first','both_first') DEFAULT 'friend_signup_inviter_first' NOT NULL;--> statement-breakpoint
ALTER TABLE `invite_settings` ADD `reward_form` enum('wallet','points') DEFAULT 'wallet' NOT NULL;--> statement-breakpoint
ALTER TABLE `invite_settings` ADD `reward_kind` enum('fixed','percent') DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE `invite_settings` ADD `reward_percent` decimal(5,2) DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE `invite_settings` ADD `friend_min_order` decimal(10,2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `invite_settings` ADD `reward_min_order` decimal(10,2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `invite_settings` ADD `texts` json;--> statement-breakpoint
ALTER TABLE `invites` ADD `reward_points` int unsigned DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `invites` ADD `rules` json;--> statement-breakpoint
UPDATE `invites` i JOIN `invite_settings` s ON s.`id` = 1 SET i.`rules` = JSON_OBJECT(
  'reward', s.`reward`, 'rewardPerOrder', s.`reward_per_order`, 'rewardDays', s.`reward_days`,
  'friendReward', s.`friend_reward`, 'friendDays', s.`friend_days`, 'firstOrderDays', s.`first_order_days`,
  'monthlyCap', s.`monthly_cap`, 'expires', IF(s.`expires`, CAST('true' AS JSON), CAST('false' AS JSON)),
  'timing', s.`timing`, 'rewardForm', s.`reward_form`, 'rewardKind', s.`reward_kind`, 'rewardPercent', s.`reward_percent`,
  'friendMinOrder', s.`friend_min_order`, 'rewardMinOrder', s.`reward_min_order`
) WHERE i.`rules` IS NULL;
