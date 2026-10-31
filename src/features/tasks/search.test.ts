import { describe, expect, it } from "vitest";

import { escapeLike } from "./search";

describe("escapeLike", () => {
  it("escapes LIKE wildcards and the escape character", () => {
    expect(escapeLike("50%")).toBe("50\\%");
    expect(escapeLike("a_b")).toBe("a\\_b");
    expect(escapeLike("c:\\path")).toBe("c:\\\\path");
    expect(escapeLike("报销")).toBe("报销");
  });
});
