import { listTasks } from "@/features/tasks/queries";
import { CompletedGroup } from "./completed-group";
import { TaskRow } from "./task-row";

export async function TaskList() {
  const { open, completed } = await listTasks();

  if (open.length === 0 && completed.length === 0) {
    return <p className="py-16 text-center text-muted">还没有任务，在下方输入框添加一个吧。</p>;
  }

  return (
    <>
      {open.length > 0 ? (
        <ul aria-label="未完成任务" className="flex flex-col">
          {open.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
      ) : (
        <p className="py-10 text-center text-muted">没有未完成的任务。</p>
      )}
      <CompletedGroup tasks={completed} />
    </>
  );
}

export function TaskListSkeleton() {
  return (
    <ul className="flex flex-col gap-2 pt-2" aria-busy="true" aria-label="加载中">
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className="h-11 animate-pulse rounded-xl bg-surface-hover" />
      ))}
    </ul>
  );
}
