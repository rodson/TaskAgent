"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

// 草稿暂存（FR-035、research R10）：提交前把表单输入存进当前标签页的 sessionStorage，
// 提交失败（含请求途中断网）后表单重新挂载时填回；action 返回 ok 后清除。不自动重新提交。

const PREFIX = "draft:";

type Draft = [name: string, value: string][];

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function fields(form: HTMLFormElement): Field[] {
  return Array.from(form.elements).filter(
    (el): el is Field =>
      (el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement) &&
      !!el.name &&
      // React 渐进增强注入的 $ACTION_ 字段不属于用户输入
      !el.name.startsWith("$ACTION") &&
      !(el instanceof HTMLInputElement && ["submit", "button", "file"].includes(el.type)),
  );
}

export function saveFormDraft(form: HTMLFormElement, key: string) {
  const draft: Draft = [];
  for (const [name, value] of new FormData(form)) {
    if (typeof value === "string" && !name.startsWith("$ACTION")) draft.push([name, value]);
  }
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(draft));
  } catch {
    // 存储不可用（隐私模式配额等）时放弃暂存，不影响提交
  }
}

export function clearFormDraft(key: string) {
  try {
    sessionStorage.removeItem(PREFIX + key);
  } catch {}
}

function readDraft(key: string): Draft | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

/**
 * 逐字段填回草稿：只覆盖当前值仍等于初始值（defaultValue / defaultChecked）的字段，
 * 从而既能恢复详情表单中的修改，又不会覆盖水合前用户已输入的内容。
 * 隐藏字段（如 requestId）一并恢复，使再次提交可被服务端识别为重复提交（FR-033）。
 * 返回是否有字段的值因此改变。
 */
export function restoreFormDraft(form: HTMLFormElement, key: string): boolean {
  const draft = readDraft(key);
  if (!draft) return false;

  const values = new Map<string, string[]>();
  for (const [name, value] of draft) values.set(name, [...(values.get(name) ?? []), value]);

  let changed = false;
  const cursor = new Map<string, number>();
  for (const el of fields(form)) {
    const draftValues = values.get(el.name);
    if (!draftValues) continue;

    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      if (el.checked !== el.defaultChecked) continue;
      const checked = draftValues.includes(el.value);
      if (checked !== el.checked) {
        el.checked = checked;
        changed = true;
      }
      continue;
    }

    // 同名的多个文本字段按出现顺序依次取值
    const index = cursor.get(el.name) ?? 0;
    cursor.set(el.name, index + 1);
    const next = draftValues[index];
    if (next === undefined) continue;

    const initial =
      el instanceof HTMLSelectElement
        ? (Array.from(el.options).find((o) => o.defaultSelected)?.value ?? el.options[0]?.value)
        : el.defaultValue;
    if (el.value !== initial || el.value === next) continue;
    el.value = next;
    changed = true;
  }
  return changed;
}

/** 绑定到某个表单：挂载时尝试填回草稿；返回提交前调用的 saveDraft 与成功后调用的 clearDraft */
export function useFormDraft(key: string, formRef: RefObject<HTMLFormElement | null>) {
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (formRef.current && restoreFormDraft(formRef.current, key)) {
      // 挂载后才能读取 sessionStorage 与 DOM，故在 effect 中更新提示状态
      setRestored(true);
    }
  }, [key, formRef]);

  const saveDraft = useCallback(() => {
    if (formRef.current) saveFormDraft(formRef.current, key);
  }, [key, formRef]);

  const clearDraft = useCallback(() => {
    clearFormDraft(key);
    setRestored(false);
  }, [key]);

  return { restored, saveDraft, clearDraft };
}
