import { describe, expect, it } from "vitest";

import { planHref, shiftPlanDate, todayHref } from "./plan-url";

describe("planHref", () => {
  it("uses day/plan defaults and omits date when not given", () => {
    expect(planHref({})).toBe("/plan?scope=day&mode=plan");
    expect(planHref({ scope: "day", mode: "plan" })).toBe("/plan?scope=day&mode=plan");
    expect(planHref({ scope: "day" })).toBe("/plan?scope=day&mode=plan");
    expect(planHref({ mode: "plan" })).toBe("/plan?scope=day&mode=plan");
  });

  it("emits scope, mode and date in canonical order", () => {
    expect(planHref({ scope: "week", mode: "review", date: "2026-11-02" })).toBe(
      "/plan?scope=week&mode=review&date=2026-11-02",
    );
    expect(planHref({ date: "2026-11-04" })).toBe("/plan?scope=day&mode=plan&date=2026-11-04");
  });

  it("never inherits home-page parameters (FR-024)", () => {
    const raw = {
      scope: "week",
      mode: "review",
      date: "2026-11-02",
      q: "牛奶",
      tag: ["t1"],
      project: "p1",
      priority: "high",
      status: "done",
      sort: "due",
      undo: "1",
      focus: "search",
    } as unknown as Parameters<typeof planHref>[0];

    const url = new URL(planHref(raw), "https://example.test");
    expect(url.pathname).toBe("/plan");
    expect([...url.searchParams.keys()]).toEqual(["scope", "mode", "date"]);
    expect(url.searchParams.get("date")).toBe("2026-11-02");
    expect(url.search).not.toMatch(/q=|tag=|project=|priority=|status=|sort=|undo=|focus=/);
  });

  it("keeps date unchanged when switching between the four views (FR-028)", () => {
    expect(planHref({ scope: "day", mode: "plan", date: "2026-11-04" })).toBe(
      "/plan?scope=day&mode=plan&date=2026-11-04",
    );
    expect(planHref({ scope: "day", mode: "review", date: "2026-11-04" })).toBe(
      "/plan?scope=day&mode=review&date=2026-11-04",
    );
    expect(planHref({ scope: "week", mode: "plan", date: "2026-11-04" })).toBe(
      "/plan?scope=week&mode=plan&date=2026-11-04",
    );
    expect(planHref({ scope: "week", mode: "review", date: "2026-11-04" })).toBe(
      "/plan?scope=week&mode=review&date=2026-11-04",
    );
  });
});

describe("shiftPlanDate", () => {
  it("shifts by delta calendar days in day scope, across month/year boundaries", () => {
    expect(shiftPlanDate("2026-11-30", "day", 1)).toBe("2026-12-01");
    expect(shiftPlanDate("2026-12-01", "day", -1)).toBe("2026-11-30");
    expect(shiftPlanDate("2027-01-01", "day", -1)).toBe("2026-12-31");
    expect(shiftPlanDate("2026-12-31", "day", 1)).toBe("2027-01-01");
    expect(shiftPlanDate("2028-02-28", "day", 1)).toBe("2028-02-29");
    expect(shiftPlanDate("2026-02-28", "day", 1)).toBe("2026-03-01");
    expect(shiftPlanDate("2026-11-04", "day", 0)).toBe("2026-11-04");
  });

  it("shifts by delta * 7 days and normalizes to Monday in week scope", () => {
    expect(shiftPlanDate("2026-11-04", "week", 1)).toBe("2026-11-09");
    expect(shiftPlanDate("2026-11-04", "week", -1)).toBe("2026-10-26");
    expect(shiftPlanDate("2026-11-04", "week", 0)).toBe("2026-11-02");
    expect(shiftPlanDate("2026-12-28", "week", 1)).toBe("2027-01-04");
    expect(shiftPlanDate("2027-01-04", "week", -1)).toBe("2026-12-28");
    expect(shiftPlanDate("2026-12-31", "week", 7)).toBe("2027-02-15");
  });

  it("always returns a Monday in week scope even from a mid-week anchor", () => {
    for (const anchor of ["2026-11-02", "2026-11-04", "2026-11-08", "2027-01-01"]) {
      for (const delta of [-3, -1, 0, 1, 2, 7]) {
        const shifted = shiftPlanDate(anchor, "week", delta);
        expect(shifted).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        // Monday in UTC calendar terms: 1970-01-05 was a Monday.
        const weekday = new Date(`${shifted}T00:00:00.000Z`).getUTCDay();
        expect(weekday).toBe(1);
      }
    }
  });

  it("feeds straight back into planHref as the next/prev link", () => {
    const date = shiftPlanDate("2026-11-04", "day", 1);
    expect(planHref({ scope: "day", mode: "plan", date })).toBe(
      "/plan?scope=day&mode=plan&date=2026-11-05",
    );
  });
});

describe("todayHref", () => {
  it("returns a plan-mode link without a date param", () => {
    expect(todayHref("day")).toBe("/plan?scope=day&mode=plan");
    expect(todayHref("week")).toBe("/plan?scope=week&mode=plan");
  });

  it("never includes a date or home-page params", () => {
    for (const scope of ["day", "week"] as const) {
      const url = new URL(todayHref(scope), "https://example.test");
      expect(url.searchParams.has("date")).toBe(false);
      expect([...url.searchParams.keys()]).toEqual(["scope", "mode"]);
      expect(url.searchParams.get("mode")).toBe("plan");
    }
  });
});
