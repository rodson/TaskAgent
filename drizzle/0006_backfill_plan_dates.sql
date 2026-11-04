-- 存量任务计划归属回填（FR-005；设计见 003 research.md R2 / data-model.md「存量数据回填」）
-- 迁移进程拿不到浏览器写入的 tz cookie，因此按 APP_TIMEZONE 的默认时区
-- Asia/Shanghai（UTC+8，无夏令时）把 due_at 换算为当地日历日。
-- 限制：若实际浏览器时区与 APP_TIMEZONE 不同，个别存量任务的计划日期可能偏移一天，
-- 用户可在 /plan 日/周视图用「计划归属」调整。新任务不受影响（FR-004 在请求内按 tz 派生）。
-- 幂等：WHERE 条件保证已回填或用户后续调整过的行不会被覆盖。
UPDATE `tasks`
SET
  `plan_day` = date(`due_at` / 1000, 'unixepoch', '+8 hours'),
  `plan_week` = date(
    date(`due_at` / 1000, 'unixepoch', '+8 hours'),
    '-' || ((CAST(strftime('%w', date(`due_at` / 1000, 'unixepoch', '+8 hours')) AS INTEGER) + 6) % 7) || ' days'
  )
WHERE `due_at` IS NOT NULL
  AND `plan_day` IS NULL
  AND `plan_week` IS NULL;
