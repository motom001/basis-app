import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as shared from "./shared.js";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Every file the entry loads at run time, and what it loads from outside the package. */
function loaded(file: string, files = new Set<string>(), outside = new Set<string>()) {
  if (files.has(file)) return { files, outside };
  files.add(file);
  const source = readFileSync(file, "utf8");
  for (const [, types, from] of source.matchAll(
    /^(?:import|export)\s+(type\s)?[^;]*?from\s+"([^"]+)";/gmu,
  )) {
    if (types) continue;
    const name = from as string;
    if (!name.startsWith(".")) {
      outside.add(name);
      continue;
    }
    const path = join(dirname(file), name.replace(/\.js$/u, ".ts"));
    loaded(existsSync(path) ? path : `${path}x`, files, outside);
  }
  return { files, outside };
}

describe("@basis-app/workbench/areas", () => {
  it("loads nothing from outside, neither React nor Node.js", () => {
    const { files, outside } = loaded(join(HERE, "shared.ts"));
    expect([...outside]).toEqual([]);
    expect([...files].map((f) => f.slice(HERE.length + 1)).sort()).toEqual([
      "areas.ts",
      "customise.ts",
      "location.ts",
      "overview.ts",
      "shared.ts",
    ]);
  });

  it("offers the list, the view and the steps on the phone", () => {
    const list = shared.createAreaList({ areas: [{ path: "users", group: "accounts" }] });
    expect(shared.forEveryone(list, shared.allVisible(list), "users")).toBe(true);
    expect(shared.navigationOrder(list).areas.accounts).toEqual(["users"]);
    expect(shared.phoneAreasHref).toBeTypeOf("function");
  });
});
