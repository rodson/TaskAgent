import { describe, expect, it } from "vitest";
import { z } from "zod";

import { fieldErrorsFrom, getAllUnique, optionalText } from "./form";

function form(entries: [string, string][]) {
  const data = new FormData();
  for (const [k, v] of entries) data.append(k, v);
  return data;
}

describe("optionalText", () => {
  it("trims and treats blank as undefined", () => {
    expect(optionalText(form([["notes", "  hi  "]]), "notes")).toBe("hi");
    expect(optionalText(form([["notes", "   "]]), "notes")).toBeUndefined();
    expect(optionalText(form([]), "notes")).toBeUndefined();
  });
});

describe("getAllUnique", () => {
  it("returns de-duplicated string values", () => {
    expect(
      getAllUnique(
        form([
          ["tag", "a"],
          ["tag", "b"],
          ["tag", "a"],
        ]),
        "tag",
      ),
    ).toEqual(["a", "b"]);
    expect(getAllUnique(form([]), "tag")).toEqual([]);
  });
});

describe("fieldErrorsFrom", () => {
  it("maps zod issues to field messages", () => {
    const result = z
      .object({ title: z.string().min(1, "请输入任务标题") })
      .safeParse({ title: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrorsFrom(result.error)).toEqual({ title: ["请输入任务标题"] });
    }
  });
});
