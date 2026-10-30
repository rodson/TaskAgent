import { describe, expect, it } from "vitest";

import { createTaskSchema, TASK_TITLE_MAX, taskIdSchema } from "./validation";

describe("createTaskSchema", () => {
  it("trims the title", () => {
    expect(createTaskSchema.parse({ title: "  买牛奶  " })).toEqual({ title: "买牛奶" });
  });

  it("rejects blank titles", () => {
    expect(createTaskSchema.safeParse({ title: "   " }).success).toBe(false);
  });

  it("rejects titles over the max length", () => {
    const title = "a".repeat(TASK_TITLE_MAX + 1);
    expect(createTaskSchema.safeParse({ title }).success).toBe(false);
  });
});

describe("taskIdSchema", () => {
  it("accepts UUIDs only", () => {
    expect(taskIdSchema.safeParse(crypto.randomUUID()).success).toBe(true);
    expect(taskIdSchema.safeParse("1; drop table tasks").success).toBe(false);
  });
});
