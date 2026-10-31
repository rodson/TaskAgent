// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";

import { clearFormDraft, restoreFormDraft, saveFormDraft } from "./use-form-draft";

function render(html: string) {
  document.body.innerHTML = `<form>${html}</form>`;
  return document.querySelector("form")!;
}

const input = (form: HTMLFormElement, name: string) =>
  form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;

beforeEach(() => sessionStorage.clear());

describe("form draft", () => {
  it("restores into an empty composer, including the hidden requestId", () => {
    let form = render(
      `<textarea name="title"></textarea><input type="hidden" name="requestId" value="req-1">`,
    );
    input(form, "title").value = "买牛奶";
    saveFormDraft(form, "composer");

    // 重新挂载：服务端给了新的 requestId，标题为空
    form = render(
      `<textarea name="title"></textarea><input type="hidden" name="requestId" value="req-2">`,
    );
    expect(restoreFormDraft(form, "composer")).toBe(true);
    expect(input(form, "title").value).toBe("买牛奶");
    expect(input(form, "requestId").value).toBe("req-1");
  });

  it("restores edits into a detail form whose fields start with saved values", () => {
    let form = render(
      `<input name="title" value="旧标题"><textarea name="notes">旧备注</textarea>`,
    );
    input(form, "title").value = "新标题";
    saveFormDraft(form, "task:1");

    form = render(`<input name="title" value="旧标题"><textarea name="notes">旧备注</textarea>`);
    expect(restoreFormDraft(form, "task:1")).toBe(true);
    expect(input(form, "title").value).toBe("新标题");
    expect(input(form, "notes").value).toBe("旧备注");
  });

  it("does not overwrite what the user typed before hydration", () => {
    let form = render(`<input name="title" value="">`);
    input(form, "title").value = "草稿";
    saveFormDraft(form, "composer");

    form = render(`<input name="title" value="">`);
    input(form, "title").value = "水合前刚输入的";
    expect(restoreFormDraft(form, "composer")).toBe(false);
    expect(input(form, "title").value).toBe("水合前刚输入的");
  });

  it("restores checkboxes that are still at their default", () => {
    let form = render(
      `<input type="checkbox" name="tag" value="a"><input type="checkbox" name="tag" value="b">`,
    );
    form.querySelector<HTMLInputElement>('[value="b"]')!.checked = true;
    saveFormDraft(form, "f");

    form = render(
      `<input type="checkbox" name="tag" value="a"><input type="checkbox" name="tag" value="b">`,
    );
    expect(restoreFormDraft(form, "f")).toBe(true);
    expect(form.querySelector<HTMLInputElement>('[value="b"]')!.checked).toBe(true);
    expect(form.querySelector<HTMLInputElement>('[value="a"]')!.checked).toBe(false);
  });

  it("restores nothing after the draft is cleared", () => {
    let form = render(`<input name="title" value="">`);
    input(form, "title").value = "已提交";
    saveFormDraft(form, "composer");
    clearFormDraft("composer");

    form = render(`<input name="title" value="">`);
    expect(restoreFormDraft(form, "composer")).toBe(false);
    expect(input(form, "title").value).toBe("");
  });
});
