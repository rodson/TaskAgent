import { describe, expect, it } from "vitest";

import {
  addSubtaskSchema,
  createTaskSchema,
  deleteScopeSchema,
  listQuerySchema,
  markRemindersSeenSchema,
  moveSubtaskSchema,
  purgeConfirmSchema,
  setSubtaskDoneSchema,
  setWorkflowStatusSchema,
  TASK_NOTES_MAX,
  TASK_TITLE_MAX,
  taskIdSchema,
  updateSubtaskSchema,
  updateTaskSchema,
} from "./validation";

const requestId = crypto.randomUUID();

describe("createTaskSchema", () => {
  it("trims the title", () => {
    expect(createTaskSchema.parse({ requestId, title: "  买牛奶  " })).toEqual({
      requestId,
      title: "买牛奶",
      notes: "",
      priority: "low",
      tagIds: [],
      due: { kind: "none" },
      reminder: { kind: "none" },
      recurrence: null,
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

describe("categories on create/update", () => {
  it("defaults priority to low and tags to none", () => {
    expect(createTaskSchema.parse({ requestId, title: "t" })).toMatchObject({
      priority: "low",
      tagIds: [],
    });
  });

  it("de-duplicates tags and allows at most 10", () => {
    const tag = crypto.randomUUID();
    expect(createTaskSchema.parse({ requestId, title: "t", tagIds: [tag, tag] }).tagIds).toEqual([
      tag,
    ]);
    const eleven = Array.from({ length: 11 }, () => crypto.randomUUID());
    expect(createTaskSchema.safeParse({ requestId, title: "t", tagIds: eleven }).success).toBe(
      false,
    );
  });

  it("rejects unknown priorities and non-UUID projects", () => {
    expect(createTaskSchema.safeParse({ requestId, title: "t", priority: "urgent" }).success).toBe(
      false,
    );
    expect(createTaskSchema.safeParse({ requestId, title: "t", projectId: "x" }).success).toBe(
      false,
    );
  });
});

describe("setWorkflowStatusSchema", () => {
  it("only allows todo and in_progress", () => {
    expect(setWorkflowStatusSchema.safeParse({ status: "in_progress" }).success).toBe(true);
    expect(setWorkflowStatusSchema.safeParse({ status: "done" }).success).toBe(false);
  });
});

describe("listQuerySchema", () => {
  const tag = crypto.randomUUID();

  it("parses all filters", () => {
    expect(
      listQuerySchema.parse({
        q: " 报销 ",
        tag: [tag, tag],
        project: tag,
        priority: ["high", "high", "low"],
        status: "overdue",
        sort: "priority",
        due: "week",
      }),
    ).toEqual({
      q: "报销",
      tag: [tag],
      project: tag,
      priority: ["high", "low"],
      status: ["overdue"],
      sort: "priority",
      due: "week",
    });
  });

  it("ignores invalid values instead of failing", () => {
    expect(
      listQuerySchema.parse({
        q: "   ",
        tag: ["nope", tag],
        project: "nope",
        priority: "urgent",
        status: ["done", "bogus"],
        sort: "random",
        due: "month",
        focus: "search",
      }),
    ).toEqual({
      q: undefined,
      tag: [tag],
      project: undefined,
      priority: [],
      status: ["done"],
      sort: "due",
      due: undefined,
    });
  });

  it("defaults to no filters sorted by due date", () => {
    expect(listQuerySchema.parse({})).toEqual({
      q: undefined,
      tag: [],
      project: undefined,
      priority: [],
      status: [],
      sort: "due",
      due: undefined,
    });
  });

  it("uses the first due range value", () => {
    expect(listQuerySchema.parse({ due: ["today", "week"] }).due).toBe("today");
    expect(listQuerySchema.parse({ due: "week" }).due).toBe("week");
  });

  it("truncates keywords to 100 characters", () => {
    expect(listQuerySchema.parse({ q: "a".repeat(150) }).q).toBe("a".repeat(100));
  });
});

describe("due date and reminder fields", () => {
  const base = { requestId, title: "t" };
  const iso = "2026-11-05T06:00:00.000Z";

  it("prefers the confirmed dueAt over dueText", () => {
    expect(
      createTaskSchema.parse({ ...base, dueAt: iso, dueHasTime: "1", dueText: "明天" }).due,
    ).toEqual({ kind: "at", at: new Date(iso), hasTime: true });
  });

  it("falls back to dueText, then the date-time picker", () => {
    expect(createTaskSchema.parse({ ...base, dueText: " 3天后 " }).due).toEqual({
      kind: "text",
      text: "3天后",
    });
    expect(createTaskSchema.parse({ ...base, dueLocal: "2026-11-05T14:00" }).due).toEqual({
      kind: "local",
      local: "2026-11-05T14:00",
    });
  });

  it("treats empty inputs or dueAt=none as no due date", () => {
    expect(createTaskSchema.parse({ ...base, dueText: "  ", dueLocal: "" }).due).toEqual({
      kind: "none",
    });
    expect(createTaskSchema.parse({ ...base, dueAt: "none", dueText: "明天" }).due).toEqual({
      kind: "none",
    });
  });

  it("accepts reminder offsets of 0–525600 minutes", () => {
    const due = { dueAt: iso, dueHasTime: "1" };
    expect(createTaskSchema.parse({ ...base, ...due, remindOffsetMin: "30" }).reminder).toEqual({
      kind: "offset",
      minutes: 30,
    });
    expect(createTaskSchema.safeParse({ ...base, ...due, remindOffsetMin: "525601" }).success).toBe(
      false,
    );
    expect(createTaskSchema.safeParse({ ...base, ...due, remindOffsetMin: "1.5" }).success).toBe(
      false,
    );
    expect(createTaskSchema.parse({ ...base, ...due, remindOffsetMin: "" }).reminder).toEqual({
      kind: "none",
    });
  });

  it("accepts a custom reminder time", () => {
    const due = { dueAt: iso, dueHasTime: "1" };
    const remindAt = "2026-11-05T05:00:00.000Z";
    expect(
      createTaskSchema.parse({ ...base, ...due, remindOffsetMin: "custom", remindAt }).reminder,
    ).toEqual({ kind: "at", at: new Date(remindAt) });
    expect(
      createTaskSchema.parse({
        ...base,
        ...due,
        remindOffsetMin: "custom",
        remindLocal: "2026-11-05T13:00",
      }).reminder,
    ).toEqual({ kind: "local", local: "2026-11-05T13:00" });
  });

  it("requires a due date for reminders", () => {
    const result = createTaskSchema.safeParse({ ...base, remindOffsetMin: "0" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ["remindOffsetMin"],
      message: "请先设置截止时间",
    });
  });

  it("rejects reminders on date-only due dates", () => {
    const result = createTaskSchema.safeParse({
      ...base,
      dueAt: iso,
      dueHasTime: "0",
      remindOffsetMin: "0",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("只设日期的任务不能设置提醒");
  });

  it("rejects malformed dates", () => {
    expect(createTaskSchema.safeParse({ ...base, dueAt: "tomorrow" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ ...base, dueLocal: "2026-13-01T10:00" }).success).toBe(
      false,
    );
  });
});

describe("markRemindersSeenSchema", () => {
  it("accepts up to 50 UUIDs", () => {
    const ids = Array.from({ length: 50 }, () => crypto.randomUUID());
    expect(markRemindersSeenSchema.safeParse(ids).success).toBe(true);
    expect(markRemindersSeenSchema.safeParse([...ids, crypto.randomUUID()]).success).toBe(false);
    expect(markRemindersSeenSchema.safeParse(["x"]).success).toBe(false);
  });
});

describe("recurrence fields", () => {
  const base = { requestId, title: "t", dueAt: "2026-11-02T01:00:00.000Z", dueHasTime: "1" };

  it("parses daily, weekly and monthly rules", () => {
    expect(createTaskSchema.parse({ ...base, recurrence: "daily" }).recurrence).toEqual({
      frequency: "daily",
      weekdays: [],
      monthDay: null,
    });
    expect(
      createTaskSchema.parse({ ...base, recurrence: "weekly", weekdays: ["3", "1", "1"] })
        .recurrence,
    ).toEqual({ frequency: "weekly", weekdays: [1, 3], monthDay: null });
    expect(
      createTaskSchema.parse({ ...base, recurrence: "monthly", monthDay: "31" }).recurrence,
    ).toEqual({ frequency: "monthly", weekdays: [], monthDay: 31 });
    expect(createTaskSchema.parse({ ...base, recurrence: "" }).recurrence).toBeNull();
  });

  it("requires weekdays for weekly and a day for monthly", () => {
    expect(
      createTaskSchema.safeParse({ ...base, recurrence: "weekly" }).error?.issues[0],
    ).toMatchObject({ path: ["weekdays"], message: "请选择每周的哪几天" });
    expect(
      createTaskSchema.safeParse({ ...base, recurrence: "monthly", monthDay: "32" }).success,
    ).toBe(false);
    expect(
      createTaskSchema.safeParse({ ...base, recurrence: "weekly", weekdays: ["7"] }).success,
    ).toBe(false);
  });

  it("requires a due date", () => {
    const result = createTaskSchema.safeParse({ requestId, title: "t", recurrence: "daily" });
    expect(result.error?.issues[0]).toMatchObject({
      path: ["recurrence"],
      message: "请先设置截止时间",
    });
  });

  it("accepts edit and delete scopes", () => {
    const id = crypto.randomUUID();
    expect(updateTaskSchema.parse({ id, title: "t", scope: "future" }).scope).toBe("future");
    expect(updateTaskSchema.safeParse({ id, title: "t", scope: "stop" }).success).toBe(false);
    expect(deleteScopeSchema.parse("stop")).toBe("stop");
    expect(deleteScopeSchema.safeParse("future").success).toBe(false);
  });
});

describe("subtask schemas", () => {
  const taskId = crypto.randomUUID();

  it("trims titles and limits them to 200 characters", () => {
    expect(addSubtaskSchema.parse({ taskId, title: " 订场地 " })).toEqual({
      taskId,
      title: "订场地",
    });
    expect(addSubtaskSchema.safeParse({ taskId, title: " " }).error?.issues[0]?.message).toBe(
      "请输入子任务标题",
    );
    expect(addSubtaskSchema.safeParse({ taskId, title: "a".repeat(201) }).success).toBe(false);
    expect(updateSubtaskSchema.safeParse({ id: "x", title: "t" }).success).toBe(false);
  });

  it("only accepts up/down and 1/0", () => {
    expect(moveSubtaskSchema.safeParse({ direction: "up" }).success).toBe(true);
    expect(moveSubtaskSchema.safeParse({ direction: "left" }).success).toBe(false);
    expect(setSubtaskDoneSchema.safeParse({ done: "1" }).success).toBe(true);
    expect(setSubtaskDoneSchema.safeParse({ done: "true" }).success).toBe(false);
  });
});
