import { TEXTS } from "./texts.ts";

describe("texts", () => {
  it("are complete in English and German", () => {
    expect(Object.keys(TEXTS.de).sort()).toEqual(Object.keys(TEXTS.en).sort());
    for (const text of [...Object.values(TEXTS.en), ...Object.values(TEXTS.de)])
      expect(text.trim()).not.toBe("");
  });

  it("name the work area, and leave the Workbench its name", () => {
    expect(TEXTS.en["app.work"]).toBe("Notes");
    expect(Object.keys(TEXTS.en)).not.toContain("workbench.name");
  });
});
