import { describe, expect, it, vi } from "vitest";
import { COUNTS_CHANGED, countsChangedOnChange } from "./changed.js";

describe("countsChangedOnChange", () => {
  it("tells the navigation only when the number changes, not on the first load", () => {
    const heard = vi.fn();
    globalThis.addEventListener(COUNTS_CHANGED, heard);
    const seen = countsChangedOnChange();
    seen(3);
    seen(3);
    expect(heard).not.toHaveBeenCalled();
    seen(4);
    expect(heard).toHaveBeenCalledOnce();
    globalThis.removeEventListener(COUNTS_CHANGED, heard);
  });
});
