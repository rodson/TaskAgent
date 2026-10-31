-- 预置标签“工作 / 生活 / 学习”：只在迁移中插入一次，用户删除后不会再出现（research R9）
INSERT OR IGNORE INTO `tags` (`id`, `name`, `is_preset`) VALUES
	('7c3f5d2e-1a4b-4c8d-9e6f-0a1b2c3d4e01', '工作', 1),
	('7c3f5d2e-1a4b-4c8d-9e6f-0a1b2c3d4e02', '生活', 1),
	('7c3f5d2e-1a4b-4c8d-9e6f-0a1b2c3d4e03', '学习', 1);
--> statement-breakpoint
-- 旧数据回填：completed = 1 的任务以 updated_at 作为完成时间；completed 列在 0003 中删除
UPDATE `tasks` SET `completed_at` = `updated_at` WHERE `completed` = 1 AND `completed_at` IS NULL;
