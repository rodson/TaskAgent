import { describe, expect, it } from "vitest";

import { createTagSchema, deleteTagSchema, renameTagSchema, TAG_NAME_MAX } from "./validation";

describe("tag name", () => {
  it("trims and accepts 1–20 characters", () => {
    expect(createTagSchema.parse({ name: "  健身  " })).toEqual({ name: "健身" });
    expect(createTagSchema.safeParse({ name: "a".repeat(TAG_NAME_MAX) }).success).toBe(true);
  });

  it("rejects blank and over-long names", () => {
    expect(createTagSchema.safeParse({ name: "   " }).error?.issues[0]?.message).toBe(
      "请输入标签名",
    );
    expect(createTagSchema.safeParse({ name: "a".repeat(TAG_NAME_MAX + 1) }).success).toBe(false);
  });

  it("requires a UUID id for rename and delete", () => {
    const id = crypto.randomUUID();
    expect(renameTagSchema.safeParse({ id, name: "x" }).success).toBe(true);
    expect(renameTagSchema.safeParse({ id: "1", name: "x" }).success).toBe(false);
    expect(deleteTagSchema.parse({ id })).toEqual({ id });
    expect(deleteTagSchema.parse({ id, confirm: "1" })).toEqual({ id, confirm: "1" });
    expect(deleteTagSchema.safeParse({ id, confirm: "yes" }).success).toBe(false);
  });
});
