import { describe, expect, it } from "vitest";

import { createProjectSchema, PROJECT_NAME_MAX, setProjectArchivedSchema } from "./validation";

describe("project name", () => {
  it("trims and accepts 1–50 characters", () => {
    expect(createProjectSchema.parse({ name: " 搬家 " })).toEqual({ name: "搬家" });
    expect(createProjectSchema.safeParse({ name: "a".repeat(PROJECT_NAME_MAX) }).success).toBe(
      true,
    );
    expect(createProjectSchema.safeParse({ name: "a".repeat(PROJECT_NAME_MAX + 1) }).success).toBe(
      false,
    );
    expect(createProjectSchema.safeParse({ name: " " }).error?.issues[0]?.message).toBe(
      "请输入项目名",
    );
  });
});

describe("setProjectArchivedSchema", () => {
  it('accepts only "1" or "0"', () => {
    const id = crypto.randomUUID();
    expect(setProjectArchivedSchema.safeParse({ id, archived: "1" }).success).toBe(true);
    expect(setProjectArchivedSchema.safeParse({ id, archived: "0" }).success).toBe(true);
    expect(setProjectArchivedSchema.safeParse({ id, archived: "true" }).success).toBe(false);
  });
});
