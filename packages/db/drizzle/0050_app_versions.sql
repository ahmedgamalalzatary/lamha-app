-- The app versions report (contract §14). One statement for the three columns: a retried deploy never finds one of them already added.
ALTER TABLE `users` ADD `app_build` int unsigned, ADD `app_platform` enum('android','ios'), ADD `app_seen_at` datetime;
