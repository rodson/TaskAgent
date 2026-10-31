import { parseDueText } from "./due-parser";
import { endOfLocalDay, parseLocalDateTime } from "./time";
import { REMINDER_NEEDS_TIME, type DueInput, type ReminderInput } from "./validation";

// 纯函数：把表单中的截止时间与提醒输入换算为要存储的值（FR-018–021）

export type Schedule = {
  dueAt: Date | null;
  dueHasTime: boolean;
  /** 提前提醒的分钟数；自定义提醒时刻也换算为提前量，使提醒随截止时间平移 */
  remindOffsetMin: number | null;
  remindAt: Date | null;
};

export type ScheduleResult =
  { ok: true; schedule: Schedule } | { ok: false; fieldErrors: Record<string, string[]> };

const fail = (field: string, message: string): ScheduleResult => ({
  ok: false,
  fieldErrors: { [field]: [message] },
});

function resolveDue(
  due: DueInput,
  now: Date,
  timeZone: string,
): { dueAt: Date | null; dueHasTime: boolean } | ScheduleResult {
  switch (due.kind) {
    case "none":
      return { dueAt: null, dueHasTime: true };
    case "at":
      return due.hasTime
        ? { dueAt: due.at, dueHasTime: true }
        : { dueAt: endOfLocalDay(due.at, timeZone), dueHasTime: false };
    case "local": {
      const dueAt = parseLocalDateTime(due.local, timeZone);
      return dueAt ? { dueAt, dueHasTime: true } : fail("dueLocal", "时间格式不正确");
    }
    case "text": {
      const parsed = parseDueText(due.text, now, timeZone);
      if (!parsed.ok) {
        return fail("dueText", `无法识别，可以这样写：${parsed.examples.join("、")}`);
      }
      return { dueAt: parsed.dueAt, dueHasTime: parsed.hasTime };
    }
  }
}

export function resolveSchedule(
  due: DueInput,
  reminder: ReminderInput,
  now: Date,
  timeZone: string,
): ScheduleResult {
  const resolved = resolveDue(due, now, timeZone);
  if ("ok" in resolved) return resolved;
  const { dueAt, dueHasTime } = resolved;

  const none: Schedule = { dueAt, dueHasTime, remindOffsetMin: null, remindAt: null };
  if (reminder.kind === "none") return { ok: true, schedule: none };
  if (!dueAt) return fail("remindOffsetMin", "请先设置截止时间");
  if (!dueHasTime) return fail("remindOffsetMin", REMINDER_NEEDS_TIME);

  let offset: number;
  if (reminder.kind === "offset") {
    offset = reminder.minutes;
  } else {
    const at = reminder.kind === "at" ? reminder.at : parseLocalDateTime(reminder.local, timeZone);
    if (!at) return fail("remindOffsetMin", "提醒时间格式不正确");
    offset = Math.round((dueAt.getTime() - at.getTime()) / 60_000);
    if (offset < 0) return fail("remindOffsetMin", "提醒时间不能晚于截止时间");
  }

  return {
    ok: true,
    schedule: {
      dueAt,
      dueHasTime,
      remindOffsetMin: offset,
      remindAt: new Date(dueAt.getTime() - offset * 60_000),
    },
  };
}
