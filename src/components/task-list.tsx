import { listTasks } from "@/features/tasks/queries";
import { TaskItem } from "./task-item";

export async function TaskList() {
  const tasks = await listTasks();

  if (tasks.length === 0) {
    return <p className="py-12 text-center text-muted">还没有任务，先添加一个吧。</p>;
  }

  return (
    <ul className="flex flex-col gap-2">
      {tasks.map((task) => (
        <TaskItem key={task.id} task={task} />
      ))}
    </ul>
  );
}

export function TaskListSkeleton() {
  return (
    <ul className="flex flex-col gap-2" aria-busy="true" aria-label="加载中">
      {Array.from({ length: 3 }, (_, i) => (
        <li key={i} className="h-15 animate-pulse rounded-xl bg-border/60" />
      ))}
    </ul>
  );
}
