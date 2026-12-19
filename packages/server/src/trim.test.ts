import { describe, expect, it } from "vitest";
import { withoutAround, withoutSlash, withoutTrailing } from "./trim.js";

describe("trim", () => {
  it("drops slashes at the end only", () => {
    expect(withoutSlash("https://example.org//")).toBe("https://example.org");
    expect(withoutSlash("/api/")).toBe("/api");
    expect(withoutSlash("///")).toBe("");
    expect(withoutSlash("/a/b")).toBe("/a/b");
  });

  it("drops a character at both ends", () => {
    expect(withoutAround("//backups/home//", "/")).toBe("backups/home");
    expect(withoutAround("", "/")).toBe("");
    expect(withoutTrailing("Title ##", "#")).toBe("Title ");
  });

  it("stays fast on a long run of slashes", () => {
    const long = `${"/".repeat(200_000)}x`;
    const start = performance.now();
    expect(withoutSlash(long)).toBe(long);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
