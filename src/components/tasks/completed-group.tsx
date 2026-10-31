import type { TaskListItem } from "@/features/tasks/queries";
import { TaskRow } from "./task-row";

/** 列表底部默认折叠的“已完成（N）”分组（FR-036）；N 为当前视图中已完成任务数 */
export function CompletedGroup({ tasks }: { tasks: TaskListItem[] }) {
  if (tasks.length === 0) return null;
  return (
    <details className="group mt-2">
      <summary className="flex min-h-11 list-none items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-surface-hover">
        <span aria-hidden className="transition-transform group-open:rotate-90">
          ▸
        </span>
        已完成（{tasks.length}）
      </summary>
      <ul className="flex flex-col">
        {tasks.map((task) => (
          <TaskRow key={task.id} task={task} />
        ))}
      </ul>
    </details>
  );
}
