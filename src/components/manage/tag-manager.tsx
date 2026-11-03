"use client";

import { createTag, deleteTag, renameTag } from "@/features/tags/actions";
import { TAG_NAME_MAX } from "@/features/tags/validation";
import { NameList } from "./name-list";

export function TagManager({ tags }: { tags: { id: string; name: string; taskCount: number }[] }) {
  return (
    <NameList
      noun="标签"
      maxLength={TAG_NAME_MAX}
      items={tags.map((tag) => ({
        id: tag.id,
        name: tag.name,
        extra: <span className="text-meta text-muted">{tag.taskCount} 个任务</span>,
      }))}
      createAction={createTag}
      renameAction={renameTag}
      deleteAction={deleteTag}
      cancelHref="/manage#tags"
    />
  );
}
