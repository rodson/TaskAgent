import { Icon } from "@/components/ui/icon";
import type { TaskListItem } from "@/features/tasks/queries";
import { TaskRow } from "./task-row";

/** 列表底部默认折叠的“已完成（N）”分组（FR-036）；N 为当前视图中已完成任务数 */
export function CompletedGroup({ tasks }: { tasks: TaskListItem[] }) {
  if (tasks.length === 0) return null;
  return (
    <details className="group mt-2">
      <summary className="flex min-h-11 list-none items-center gap-2 rounded-[10px] px-3 text-body text-muted hover:bg-hover">
        <Icon
          name="chevron-right"
          size="sm"
          className="transition-transform group-open:rotate-90"
        />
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
