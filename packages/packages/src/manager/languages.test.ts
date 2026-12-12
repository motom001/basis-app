import { describe, expect, it } from "vitest";
import { missingTextLanguages } from "./manager.js";

const tours = {
  tours: [
    {
      key: "start",
      title: { en: "Your first minute", de: "Deine erste Minute", fr: "Ta première minute" },
      steps: [{ anchor: "nav", text: { en: "Areas", de: "Bereiche" } }],
    },
  ],
};
const tips = { tips: [{ key: "frost", text: { en: "Frost", de: "Frost", fr: "Gel", nl: " " } }] };

describe("languages missing in tours and tips", () => {
  it("names the installation's languages that some text lacks, never English or German", () => {
    expect(missingTextLanguages([tours, tips], ["de", "en", "fr", "nl"])).toEqual(["fr", "nl"]);
    expect(missingTextLanguages([tips], ["fr"])).toEqual([]);
    expect(missingTextLanguages([tours], ["de", "en"])).toEqual([]);
  });

  it("finds nothing missing without tours and tips", () => {
    expect(missingTextLanguages([undefined, null], ["fr"])).toEqual([]);
  });
});
