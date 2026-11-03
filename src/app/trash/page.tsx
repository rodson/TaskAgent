import type { Metadata } from "next";
import { Suspense } from "react";

import { TopBar } from "@/components/shell/top-bar";
import { TaskListSkeleton } from "@/components/tasks/task-list";
import { TrashList } from "@/components/tasks/trash-list";
import { listTrash } from "@/features/tasks/queries";

export const metadata: Metadata = { title: "回收站" };

async function TrashContent() {
  return <TrashList items={await listTrash()} />;
}

export default function TrashPage() {
  return (
    <>
      <TopBar title="回收站" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-2 pb-10">
        <p className="pb-3 text-meta text-muted">删除的任务保留 30 天，之后自动彻底删除。</p>
        <Suspense fallback={<TaskListSkeleton />}>
          <TrashContent />
        </Suspense>
      </main>
    </>
  );
}
