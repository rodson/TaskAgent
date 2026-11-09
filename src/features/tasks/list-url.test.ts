import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  activeFilterItems,
  clearFiltersHref,
  hasFiltersOrSearch,
  listHref,
} from "./list-url";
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
  due: undefined,
};

describe("listHref", () => {
  it("keeps the due range with other filters", () => {
    const params = new URL(listHref({ ...query, due: "week" }), "http://x").searchParams;
    expect(params.get("due")).toBe("week");
    expect(params.get("q")).toBe("牛奶");
    expect(params.get("sort")).toBe("priority");
    expect(params.getAll("status")).toEqual(["overdue"]);
  });

  it("omits the due parameter for all tasks", () => {
    expect(listHref({ ...query, due: undefined })).not.toContain("due=");
  });
});

describe("activeFilterCount and hasFiltersOrSearch", () => {
  it("counts the due range as one filter", () => {
    expect(activeFilterCount(query)).toBe(3);
    expect(activeFilterCount({ ...query, due: "today" })).toBe(4);
  });

  it("treats a due range alone as an active filter", () => {
    expect(
      hasFiltersOrSearch({
        ...query,
        q: undefined,
        tag: [],
        priority: [],
        status: [],
        due: "week",
      }),
    ).toBe(true);
  });
});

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

  it("lists the due range as a removable filter", () => {
    const withDue: ListQuery = { ...query, due: "today" };
    const items = activeFilterItems(withDue, tagNames);
    expect(items.map((item) => item.label)).toEqual(["今天到期", "工作", "高", "已延期"]);
    expect(items[0]!.href).toBe(listHref({ ...withDue, due: undefined }));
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
    const keys = activeFilterItems({ ...query, due: "week" }, tagNames).map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("clearFiltersHref", () => {
  it("keeps only search, project and sort", () => {
    expect(clearFiltersHref(query)).toBe(listHref({ q: "牛奶", project: "p1", sort: "priority" }));
  });

  it("clears the due range too", () => {
    const withDue: ListQuery = { ...query, due: "today" };
    expect(clearFiltersHref(withDue)).not.toContain("due=");
  });
});
