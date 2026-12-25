import { areas } from "./areas.ts";
import { TEXTS } from "./texts.ts";

describe("texts", () => {
  it("are complete in English and German", () => {
    expect(Object.keys(TEXTS.de).sort()).toEqual(Object.keys(TEXTS.en).sort());
    for (const text of [...Object.values(TEXTS.en), ...Object.values(TEXTS.de)])
      expect(text.trim()).not.toBe("");
  });

  it("name the app's own area", () => {
    expect(areas.get("notes")).toBeDefined();
    expect(TEXTS.en["workbench.area.notes.name"]).toBe("Notes");
  });
});
