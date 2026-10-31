// 纯函数：显示状态与进度的派生规则（data-model「派生字段」），前后端共用

export type WorkflowStatus = "todo" | "in_progress";
export type DisplayStatus = WorkflowStatus | "overdue" | "done";

export type StatusInput = {
  completedAt: Date | null;
  dueAt: Date | null;
  workflowStatus: WorkflowStatus;
};

/** 四种显示状态互斥：已完成 > 已延期（due_at < now）> 用户手动设置的状态 */
export function deriveDisplayStatus(task: StatusInput, now: Date): DisplayStatus {
  if (task.completedAt) return "done";
  if (task.dueAt && task.dueAt.getTime() < now.getTime()) return "overdue";
  return task.workflowStatus;
}

export type Progress = { done: number; total: number; percent: number };

/** 无子任务时返回 null，界面不显示进度（避免无意义的 0% 或 100%） */
export function progress(done: number, total: number): Progress | null {
  if (total === 0) return null;
  return { done, total, percent: Math.round((done / total) * 100) };
}
