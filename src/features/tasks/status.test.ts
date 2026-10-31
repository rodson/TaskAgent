import { describe, expect, it } from "vitest";

import { deriveDisplayStatus, progress } from "./status";

const now = new Date("2026-11-01T08:00:00Z");
const base = { completedAt: null, dueAt: null, workflowStatus: "todo" as const };

describe("deriveDisplayStatus", () => {
  it("is done when completed, even if overdue", () => {
    const task = { ...base, completedAt: now, dueAt: new Date("2026-10-01T00:00:00Z") };
    expect(deriveDisplayStatus(task, now)).toBe("done");
  });

  it("is overdue when the due time has passed", () => {
    const task = { ...base, workflowStatus: "in_progress" as const, dueAt: new Date(+now - 1) };
    expect(deriveDisplayStatus(task, now)).toBe("overdue");
  });

  it("is not overdue exactly at the due time", () => {
    expect(deriveDisplayStatus({ ...base, dueAt: now }, now)).toBe("todo");
  });

  it("falls back to the workflow status", () => {
    expect(deriveDisplayStatus(base, now)).toBe("todo");
    expect(deriveDisplayStatus({ ...base, workflowStatus: "in_progress" }, now)).toBe(
      "in_progress",
    );
  });
});

describe("progress", () => {
  it("is null without subtasks", () => {
    expect(progress(0, 0)).toBeNull();
  });

  it.each([
    [1, 4, 25],
    [1, 3, 33],
    [2, 3, 67],
    [4, 4, 100],
  ])("%i/%i → %i%%", (done, total, percent) => {
    expect(progress(done, total)).toEqual({ done, total, percent });
  });
});
