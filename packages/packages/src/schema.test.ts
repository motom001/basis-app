// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoCatalogue } from "./test-support.js";

const schema = JSON.parse(
  readFileSync(new URL("../schema/catalogue.schema.json", import.meta.url), "utf8"),
);

describe("catalogue schema", () => {
  it("names every field the made-up catalogue uses", () => {
    const k = demoCatalogue();
    const props = (d: string) => Object.keys(schema.$defs[d].properties);
    for (const f of Object.keys(k)) expect(Object.keys(schema.properties)).toContain(f);
    for (const p of k.packages) {
      for (const f of Object.keys(p)) expect(props("package")).toContain(f);
      for (const v of p.versions)
        for (const f of Object.keys(v)) expect(props("packageVersion")).toContain(f);
    }
  });
});
