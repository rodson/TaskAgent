"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";

import { parseDueText } from "@/features/tasks/due-parser";
import { browserTimeZone, formatDueAbsolute, parseLocalDateTime } from "@/features/tasks/time";
import { DUE_TEXT_MAX } from "@/features/tasks/validation";
import { useHydrated } from "@/components/shell/use-hydrated";

export type Due = { at: Date; hasTime: boolean };

export type DueFieldsHandle = { clear: () => void };

type Preview = { kind: "idle" } | { kind: "ok"; due: Due } | { kind: "error"; examples: string[] };

const QUICK = ["今天", "明天", "3天后", "下周一"] as const;

/**
 * 截止时间输入（FR-018、019）：中文相对时间文本框 + 快捷按钮 + 日期时间选择器。
 * 有 JS 时实时预览换算结果，并把确认的时刻写入隐藏字段 dueAt；
 * 未水合时直接提交 dueText / dueLocal，由服务端解析（research R4）。
 */
export function DueFields({
  idPrefix,
  initialDue,
  initialLabel,
  defaultText,
  defaultLocal,
  error,
  onChange,
  ref,
}: {
  idPrefix: string;
  /** 已保存的截止时间（编辑时） */
  initialDue: Due | null;
  /** 服务端按用户时区格式化的已保存截止时间，避免水合不一致 */
  initialLabel?: string;
  defaultText?: string;
  defaultLocal?: string;
  error?: string;
  onChange?: (due: Due | null) => void;
  ref?: Ref<DueFieldsHandle>;
}) {
  const hydrated = useHydrated();
  const textRef = useRef<HTMLInputElement>(null);
  const localRef = useRef<HTMLInputElement>(null);
  // touched 之前沿用已保存的值与服务端给的文案
  const [touched, setTouched] = useState(false);
  const [preview, setPreview] = useState<Preview>(
    initialDue ? { kind: "ok", due: initialDue } : { kind: "idle" },
  );

  function update(next: Preview) {
    setTouched(true);
    setPreview(next);
    onChange?.(next.kind === "ok" ? next.due : null);
  }

  function fromText(text: string) {
    if (!text.trim()) {
      const local = localRef.current?.value;
      if (local) return fromLocal(local);
      return update({ kind: "idle" });
    }
    const result = parseDueText(text, new Date(), browserTimeZone());
    update(
      result.ok
        ? { kind: "ok", due: { at: result.dueAt, hasTime: result.hasTime } }
        : { kind: "error", examples: result.examples },
    );
  }

  function fromLocal(value: string) {
    const at = value ? parseLocalDateTime(value, browserTimeZone()) : null;
    if (textRef.current) textRef.current.value = "";
    update(at ? { kind: "ok", due: { at, hasTime: true } } : { kind: "idle" });
  }

  useImperativeHandle(ref, () => ({
    clear() {
      if (textRef.current) textRef.current.value = "";
      if (localRef.current) localRef.current.value = "";
      update({ kind: "idle" });
    },
  }));

  const textId = `${idPrefix}-due-text`;
  const statusId = `${idPrefix}-due-status`;
  const errorId = `${idPrefix}-due-error`;
  const now = new Date();

  let status = "";
  if (preview.kind === "ok") {
    const label =
      !touched && initialLabel
        ? initialLabel
        : formatDueAbsolute(preview.due.at, preview.due.hasTime, now, browserTimeZone());
    status = `截止：${label}${preview.due.hasTime ? "" : "（当天结束前）"}`;
    if (touched && preview.due.at < now) status += " · 截止时间早于当前时间";
  } else if (preview.kind === "error") {
    status = `无法识别，可以这样写：${preview.examples.join("、")}`;
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={textId} className="text-meta font-medium">
        截止时间（如：3天后、明天下午3点）
      </label>
      <input
        ref={textRef}
        id={textId}
        name="dueText"
        maxLength={DUE_TEXT_MAX}
        defaultValue={defaultText}
        autoComplete="off"
        enterKeyHint="done"
        aria-describedby={`${statusId}${error ? ` ${errorId}` : ""}`}
        aria-invalid={!!error || preview.kind === "error"}
        onChange={(e) => fromText(e.currentTarget.value)}
        onKeyDown={(e) => {
          // 回车只用于确认输入，不提交外层表单
          if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault();
        }}
        className="min-h-11 rounded-[10px] border border-border-strong bg-background px-3 text-base outline-none focus:border-foreground"
      />
      {hydrated && (
        <div className="flex flex-wrap gap-1">
          {QUICK.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => {
                if (textRef.current) textRef.current.value = text;
                if (localRef.current) localRef.current.value = "";
                fromText(text);
              }}
              className="min-h-11 rounded-full border border-border px-3 text-body hover:bg-hover active:bg-selected"
            >
              {text}
            </button>
          ))}
        </div>
      )}
      <input
        ref={localRef}
        type="datetime-local"
        name="dueLocal"
        aria-label="选择具体时间"
        defaultValue={defaultLocal}
        onChange={(e) => fromLocal(e.currentTarget.value)}
        className="min-h-11 rounded-[10px] border border-border-strong bg-background px-3 text-base outline-none focus:border-foreground"
      />
      <p
        id={statusId}
        role="status"
        className={`text-meta ${preview.kind === "error" ? "text-danger" : "text-muted"}`}
      >
        {status}
      </p>
      {error && (
        <p id={errorId} role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {/* 有 JS 时提交预览确认过的时刻；"none" 表示清除截止时间。文本无法识别时不提交，由服务端报错 */}
      {hydrated && touched && preview.kind !== "error" && (
        <>
          <input
            type="hidden"
            name="dueAt"
            value={preview.kind === "ok" ? preview.due.at.toISOString() : "none"}
          />
          <input
            type="hidden"
            name="dueHasTime"
            value={preview.kind === "ok" && !preview.due.hasTime ? "0" : "1"}
          />
        </>
      )}
    </div>
  );
}
