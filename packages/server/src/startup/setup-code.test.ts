import { mkdtempSync, readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SETUP_CODE_FILE, SetupCode, newSetupCode } from "./setup-code.js";

const folder = () => mkdtempSync(join(tmpdir(), "setup-code-"));

describe("setup code of the first start", () => {
  it("looks like XXXX-XXXX-XXXX without characters that are easy to mix up", () => {
    for (let i = 0; i < 50; i++)
      expect(newSetupCode()).toMatch(/^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){2}$/u);
  });

  it("writes the code into the data folder and keeps it over restarts", async () => {
    const dir = folder();
    const code = await new SetupCode({ folder: dir }).provide();
    const file = join(dir, SETUP_CODE_FILE);
    expect(readFileSync(file, "utf8").trim()).toBe(code);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(await new SetupCode({ folder: dir }).provide()).toBe(code);
  });

  it("accepts the code in any spelling, refuses others, and is gone after the setup", async () => {
    const dir = folder();
    const s = new SetupCode({ folder: dir });
    const code = await s.provide();
    expect(s.check(code.toLowerCase().replace(/-/gu, " "))).toBe("ok");
    expect(s.check("")).toBe("missing");
    expect(s.check("AAAA-AAAA-AAAA")).toBe("wrong");
    await s.remove();
    expect(existsSync(join(dir, SETUP_CODE_FILE))).toBe(false);
    expect(s.check(code)).toBe("done");
  });

  it("locks for ten minutes after ten wrong codes", async () => {
    let now = 0;
    const s = new SetupCode({ folder: folder(), now: () => now });
    const code = await s.provide();
    for (let i = 0; i < 10; i++) expect(s.check("AAAA-AAAA-AAAA")).toBe("wrong");
    expect(s.check(code)).toBe("locked");
    now += 10 * 60_000 + 1;
    expect(s.check(code)).toBe("ok");
  });

  it("names the code and its file in the log", async () => {
    const s = new SetupCode({ folder: folder() });
    const code = await s.provide();
    const lines = s.logLines("CustosHome").join("\n");
    expect(lines).toContain(code);
    expect(lines).toContain(SETUP_CODE_FILE);
  });
});
