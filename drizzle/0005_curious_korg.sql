PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`priority` text DEFAULT 'low' NOT NULL,
	`workflow_status` text DEFAULT 'todo' NOT NULL,
	`completed_at` integer,
	`due_at` integer,
	`due_has_time` integer DEFAULT true NOT NULL,
	`plan_day` text,
	`plan_week` text,
	`remind_offset_min` integer,
	`remind_at` integer,
	`reminder_seen_at` integer,
	`project_id` text,
	`recurrence_rule_id` text,
	`generated_from_task_id` text,
	`deleted_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`recurrence_rule_id`) REFERENCES `recurrence_rules`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`generated_from_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "tasks_plan_chk" CHECK("__new_tasks"."plan_day" IS NULL OR "__new_tasks"."plan_week" IS NOT NULL)
);
--> statement-breakpoint
INSERT INTO `__new_tasks`("id", "title", "notes", "priority", "workflow_status", "completed_at", "due_at", "due_has_time", "plan_day", "plan_week", "remind_offset_min", "remind_at", "reminder_seen_at", "project_id", "recurrence_rule_id", "generated_from_task_id", "deleted_at", "created_at", "updated_at") SELECT "id", "title", "notes", "priority", "workflow_status", "completed_at", "due_at", "due_has_time", "plan_day", "plan_week", "remind_offset_min", "remind_at", "reminder_seen_at", "project_id", "recurrence_rule_id", "generated_from_task_id", "deleted_at", "created_at", "updated_at" FROM `tasks`;--> statement-breakpoint
DROP TABLE `tasks`;--> statement-breakpoint
ALTER TABLE `__new_tasks` RENAME TO `tasks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `tasks_active_idx` ON `tasks` (`deleted_at`,`completed_at`,`due_at`);--> statement-breakpoint
CREATE INDEX `tasks_remind_idx` ON `tasks` (`remind_at`);--> statement-breakpoint
CREATE INDEX `tasks_project_idx` ON `tasks` (`project_id`);--> statement-breakpoint
CREATE INDEX `tasks_plan_idx` ON `tasks` (`plan_week`,`plan_day`);--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_one_open_instance_uq` ON `tasks` (`recurrence_rule_id`) WHERE recurrence_rule_id IS NOT NULL AND completed_at IS NULL AND deleted_at IS NULL;