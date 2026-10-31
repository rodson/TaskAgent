import { getTrashedTask } from "@/features/tasks/queries";
import { restoreTask } from "@/features/tasks/actions";
import { taskIdSchema } from "@/features/tasks/validation";

/** 无 JS 删除（或从详情页删除）后的“撤销”横幅：/?undo=<id>（research R8） */
export async function UndoBanner({ id }: { id: string }) {
  const taskId = taskIdSchema.safeParse(id);
  if (!taskId.success) return null;
  const task = await getTrashedTask(taskId.data);
  if (!task) return null;

  return (
    <div
      role="status"
      className="mb-2 flex items-center gap-2 rounded-xl border border-border bg-surface py-1 pr-1 pl-4"
    >
      <p className="min-w-0 flex-1 truncate text-sm">已删除「{task.title}」</p>
      <form action={restoreTask.bind(null, task.id)}>
        <button
          type="submit"
          className="min-h-11 rounded-full px-4 text-sm font-medium hover:bg-surface-hover active:bg-surface-hover"
        >
          撤销
        </button>
      </form>
    </div>
  );
}
