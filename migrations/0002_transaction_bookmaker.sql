ALTER TABLE `transactions` ADD `bookmaker_id` integer REFERENCES bookmakers(id) ON DELETE SET NULL;
