import { describe, expect, it } from "vitest";

import { activeFilterItems, clearFiltersHref, listHref } from "./list-url";
import type { ListQuery } from "./validation";

const tagNames = new Map([
  ["t1", "工作"],
  ["t2", "生活"],
]);

const query: ListQuery = {
  q: "牛奶",
  tag: ["t1"],
  project: "p1",
  priority: ["high"],
  status: ["overdue"],
  sort: "priority",
};

describe("activeFilterItems", () => {
  it("lists tag, priority and status filters with readable labels", () => {
    expect(activeFilterItems(query, tagNames).map((item) => item.label)).toEqual([
      "工作",
      "高",
      "已延期",
    ]);
  });

  it("removes only that filter and keeps search, project and sort", () => {
    const [tag, priority, status] = activeFilterItems(query, tagNames);
    expect(tag!.href).toBe(listHref({ ...query, tag: [] }));
    expect(priority!.href).toBe(listHref({ ...query, priority: [] }));
    expect(status!.href).toBe(listHref({ ...query, status: [] }));
  });

  it("keeps the other values of the same dimension", () => {
    const items = activeFilterItems(
      { ...query, tag: ["t1", "t2"], priority: [], status: ["todo", "in_progress", "done"] },
      tagNames,
    );
    expect(items.map((item) => item.label)).toEqual(["工作", "生活", "待办", "进行中", "已完成"]);
    expect(items[0]!.href).toBe(
      listHref({ ...query, tag: ["t2"], priority: [], status: ["todo", "in_progress", "done"] }),
    );
  });

  it("skips tags whose names are unknown (e.g. deleted)", () => {
    expect(activeFilterItems({ ...query, tag: ["gone"] }, tagNames).map((i) => i.label)).toEqual([
      "高",
      "已延期",
    ]);
  });

  it("returns nothing without filters", () => {
    expect(activeFilterItems({ ...query, tag: [], priority: [], status: [] }, tagNames)).toEqual(
      [],
    );
  });

  it("gives every item a unique key", () => {
    const keys = activeFilterItems(query, tagNames).map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("clearFiltersHref", () => {
  it("keeps only search, project and sort", () => {
    expect(clearFiltersHref(query)).toBe(listHref({ q: "牛奶", project: "p1", sort: "priority" }));
  });
});
