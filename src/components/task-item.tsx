import { deleteTask, toggleTask } from "@/features/tasks/actions";
import type { TaskListItem } from "@/features/tasks/queries";

export function TaskItem({ task }: { task: TaskListItem }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2">
      <form action={toggleTask.bind(null, task.id)}>
        <button
          type="submit"
          aria-label={
            task.completed ? `标记为未完成：${task.title}` : `标记为已完成：${task.title}`
          }
          aria-pressed={task.completed}
          className="flex size-11 items-center justify-center"
        >
          <span
            className={`flex size-6 items-center justify-center rounded-full border-2 text-sm ${
              task.completed ? "border-primary bg-primary text-primary-foreground" : "border-muted"
            }`}
          >
            {task.completed && "✓"}
          </span>
        </button>
      </form>
      <span
        className={`min-w-0 flex-1 break-words ${task.completed ? "text-muted line-through" : ""}`}
      >
        {task.title}
      </span>
      <form action={deleteTask.bind(null, task.id)}>
        <button
          type="submit"
          aria-label={`删除：${task.title}`}
          className="flex size-11 items-center justify-center rounded-lg text-muted hover:text-danger active:text-danger"
        >
          ✕
        </button>
      </form>
    </li>
  );
}
