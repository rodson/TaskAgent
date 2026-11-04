ALTER TABLE `tasks` ADD `plan_day` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `plan_week` text;--> statement-breakpoint
CREATE INDEX `tasks_plan_idx` ON `tasks` (`plan_week`,`plan_day`);