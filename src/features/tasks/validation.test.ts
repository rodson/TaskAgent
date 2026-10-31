import { describe, expect, it } from "vitest";

import {
  createTaskSchema,
  purgeConfirmSchema,
  TASK_NOTES_MAX,
  TASK_TITLE_MAX,
  taskIdSchema,
  updateTaskSchema,
} from "./validation";

const requestId = crypto.randomUUID();

describe("createTaskSchema", () => {
  it("trims the title", () => {
    expect(createTaskSchema.parse({ requestId, title: "  买牛奶  " })).toEqual({
      requestId,
      title: "买牛奶",
      notes: "",
    });
  });

  it("rejects blank titles with a message", () => {
    const result = createTaskSchema.safeParse({ requestId, title: "   " });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("请输入任务标题");
  });

  it("rejects titles over the max length", () => {
    const title = "a".repeat(TASK_TITLE_MAX + 1);
    const result = createTaskSchema.safeParse({ requestId, title });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("标题不能超过 200 个字符");
  });

  it("accepts a title of exactly the max length", () => {
    const title = "a".repeat(TASK_TITLE_MAX);
    expect(createTaskSchema.safeParse({ requestId, title }).success).toBe(true);
  });

  it("limits notes to 5000 characters", () => {
    const ok = { requestId, title: "t", notes: "n".repeat(TASK_NOTES_MAX) };
    expect(createTaskSchema.safeParse(ok).success).toBe(true);
    expect(createTaskSchema.safeParse({ ...ok, notes: ok.notes + "n" }).success).toBe(false);
  });

  it("requires a UUID request id", () => {
    expect(createTaskSchema.safeParse({ requestId: "1", title: "t" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "t" }).success).toBe(false);
  });
});

describe("updateTaskSchema", () => {
  it("requires a UUID id and validates the title", () => {
    const id = crypto.randomUUID();
    expect(updateTaskSchema.safeParse({ id, title: "新标题", notes: "" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ id: "x", title: "新标题" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ id, title: " " }).success).toBe(false);
  });
});

describe("taskIdSchema", () => {
  it("accepts UUIDs only", () => {
    expect(taskIdSchema.safeParse(crypto.randomUUID()).success).toBe(true);
    expect(taskIdSchema.safeParse("1; drop table tasks").success).toBe(false);
  });
});

describe("purgeConfirmSchema", () => {
  it("requires confirm=1", () => {
    expect(purgeConfirmSchema.safeParse({ confirm: "1" }).success).toBe(true);
    expect(purgeConfirmSchema.safeParse({}).success).toBe(false);
  });
});
