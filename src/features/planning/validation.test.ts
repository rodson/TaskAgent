import { describe, expect, it } from "vitest";

import { toWeekStart } from "./calendar";
import {
  derivePlanWeek,
  planDaySchema,
  planQuerySchema,
  planScopeSchema,
  planWeekSchema,
  taskPlanSchema,
} from "./validation";

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

describe("planDaySchema", () => {
  it("accepts real YYYY-MM-DD calendar days", () => {
    for (const day of ["2026-11-04", "2026-12-31", "2028-02-29", "2027-01-01"]) {
      expect(planDaySchema.parse(day)).toBe(day);
    }
  });

  it("rejects impossible dates and loose formats", () => {
    for (const day of [
      "2026-02-30",
      "2026-13-01",
      "2026-00-10",
      "2026-01-00",
      "2026-01-32",
      "2026-11-4",
      "2026-11-04T00:00:00Z",
      " 2026-11-04",
      "abcd-ef-gh",
      "",
    ]) {
      expect(ok(planDaySchema, day), day).toBe(false);
    }
  });
});

describe("planWeekSchema", () => {
  it("accepts Mondays only, including a cross-year week", () => {
    expect(planWeekSchema.parse("2026-11-02")).toBe("2026-11-02");
    expect(planWeekSchema.parse("2026-12-28")).toBe("2026-12-28");
    expect(planWeekSchema.parse("2027-01-04")).toBe("2027-01-04");
  });

  it("rejects non-Mondays and invalid calendar days", () => {
    for (const day of ["2026-11-03", "2026-11-04", "2026-11-08", "2026-02-30", "2026-13-01"]) {
      expect(ok(planWeekSchema, day), day).toBe(false);
    }
  });
});

describe("planScopeSchema", () => {
  it("is exactly day | week | none", () => {
    expect(planScopeSchema.options).toEqual(["day", "week", "none"]);
    for (const scope of ["day", "week", "none"]) expect(ok(planScopeSchema, scope)).toBe(true);
    expect(ok(planScopeSchema, "month")).toBe(false);
  });
});

describe("planQuerySchema", () => {
  it("defaults scope to day and mode to plan", () => {
    const parsed = planQuerySchema.parse({});
    expect(parsed).toEqual({ scope: "day", mode: "plan" });
    expect(parsed.date).toBeUndefined();
    expect(Object.keys(parsed)).toEqual(["scope", "mode"]);
  });

  it("reads valid scope, mode and date", () => {
    expect(planQuerySchema.parse({ scope: "week", mode: "review", date: "2026-11-04" })).toEqual({
      scope: "week",
      mode: "review",
      date: "2026-11-04",
    });
    expect(planQuerySchema.parse({ scope: "day", mode: "plan", date: "2028-02-29" }).date).toBe(
      "2028-02-29",
    );
  });

  it("silently ignores invalid values and treats them as unset", () => {
    const parsed = planQuerySchema.parse({
      scope: "month",
      mode: "archive",
      date: "2026-02-30",
      focus: "search",
    });
    expect(parsed).toEqual({ scope: "day", mode: "plan" });
    expect(parsed.date).toBeUndefined();
    expect(parsed).not.toHaveProperty("focus");
  });

  it("drops every parameter that belongs to the home page (FR-024)", () => {
    const parsed = planQuerySchema.parse({
      scope: "week",
      mode: "review",
      date: "2026-11-02",
      q: "牛奶",
      tag: ["t1", "t2"],
      project: "p1",
      priority: ["high"],
      status: "done",
      sort: "priority",
      undo: "1",
      focus: "search",
    });
    expect(Object.keys(parsed)).toEqual(["scope", "mode", "date"]);
    expect(parsed.date).toBe("2026-11-02");
  });

  it("takes the first value only for repeated parameters", () => {
    expect(planQuerySchema.parse({ scope: ["week", "day"], mode: ["review"] })).toMatchObject({
      scope: "week",
      mode: "review",
    });
    expect(planQuerySchema.parse({ date: ["2026-11-04", "bad"] }).date).toBe("2026-11-04");
    expect(planQuerySchema.parse({ date: ["bad", "2026-11-04"] }).date).toBeUndefined();
  });

  it("ignores non-string or blank values", () => {
    expect(planQuerySchema.parse({ scope: 42, mode: null, date: "" })).toEqual({
      scope: "day",
      mode: "plan",
    });
  });
});

describe("taskPlanSchema", () => {
  it("accepts the three legal write shapes", () => {
    expect(taskPlanSchema.parse({ planScope: "day", planDay: "2026-11-04" })).toMatchObject({
      planScope: "day",
      planDay: "2026-11-04",
    });
    expect(taskPlanSchema.parse({ planScope: "week", planWeek: "2026-11-02" })).toMatchObject({
      planScope: "week",
      planWeek: "2026-11-02",
    });
    expect(taskPlanSchema.parse({ planScope: "none" })).toEqual({ planScope: "none" });
  });

  it("treats blank optional strings as unset", () => {
    expect(ok(taskPlanSchema, { planScope: "none", planDay: "", planWeek: "  " })).toBe(true);
    expect(ok(taskPlanSchema, { planScope: "day", planDay: "2026-11-04", planWeek: "" })).toBe(
      true,
    );
  });

  it("rejects the three illegal combinations", () => {
    // day without planDay
    expect(ok(taskPlanSchema, { planScope: "day" })).toBe(false);
    // week with a planWeek that is not a Monday
    expect(ok(taskPlanSchema, { planScope: "week", planWeek: "2026-11-04" })).toBe(false);
    // none with planDay
    expect(ok(taskPlanSchema, { planScope: "none", planDay: "2026-11-04" })).toBe(false);
  });

  it("rejects other invalid shapes", () => {
    expect(ok(taskPlanSchema, { planScope: "month", planDay: "2026-11-04" })).toBe(false);
    expect(ok(taskPlanSchema, {})).toBe(false);
    expect(ok(taskPlanSchema, { planScope: "day", planDay: "2026-02-30" })).toBe(false);
    expect(ok(taskPlanSchema, { planScope: "week" })).toBe(false);
    expect(ok(taskPlanSchema, { planScope: "week", planWeek: "2026-13-01" })).toBe(false);
    expect(ok(taskPlanSchema, { planScope: "none", planWeek: "2026-11-02" })).toBe(false);
  });

  it("enforces plan_week = toWeekStart(plan_day) when the client sends both", () => {
    expect(
      ok(taskPlanSchema, {
        planScope: "day",
        planDay: "2026-11-04",
        planWeek: "2026-11-02",
      }),
    ).toBe(true);
    expect(
      ok(taskPlanSchema, {
        planScope: "day",
        planDay: "2026-11-04",
        planWeek: "2026-11-09",
      }),
    ).toBe(false);
    expect(
      ok(taskPlanSchema, {
        planScope: "week",
        planWeek: "2026-11-02",
        planDay: "2026-11-04",
      }),
    ).toBe(true);
    expect(
      ok(taskPlanSchema, {
        planScope: "week",
        planWeek: "2026-11-02",
        planDay: "2026-11-11",
      }),
    ).toBe(false);
  });
});

describe("derivePlanWeek", () => {
  it("derives the Monday from planDay in day scope", () => {
    expect(derivePlanWeek({ planScope: "day", planDay: "2026-11-04" })).toEqual({
      planDay: "2026-11-04",
      planWeek: "2026-11-02",
    });
    expect(derivePlanWeek({ planScope: "day", planDay: "2027-01-01" })).toEqual({
      planDay: "2027-01-01",
      planWeek: "2026-12-28",
    });
  });

  it("keeps only the week in week scope", () => {
    expect(derivePlanWeek({ planScope: "week", planWeek: "2026-11-02" })).toEqual({
      planDay: null,
      planWeek: "2026-11-02",
    });
  });

  it("clears both columns for none", () => {
    expect(derivePlanWeek({ planScope: "none" })).toEqual({ planDay: null, planWeek: null });
  });

  it("never leaves a non-null planDay without a planWeek", () => {
    for (const day of ["2026-11-02", "2026-11-08", "2026-12-31", "2027-01-01", "2028-02-29"]) {
      const plan = taskPlanSchema.parse({ planScope: "day", planDay: day });
      const derived = derivePlanWeek(plan);
      expect(derived.planDay).toBe(day);
      expect(derived.planWeek).toBe(toWeekStart(day));
      expect(derived.planWeek).not.toBeNull();
    }
  });
});
