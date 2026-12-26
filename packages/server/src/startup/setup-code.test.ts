import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { memoryShortState } from "../store/short-memory.js";
import {
  SETUP_CODE_FILE,
  SetupCode,
  newSetupCode,
  ownSetupCode,
  setupCodeWindow,
  type SetupCodeOptions,
} from "./setup-code.js";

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

const WRONG = "AAAA-AAAA-AAAA";
const MINUTE = 60_000;

describe("setup code: from where", () => {
  const provided = async (options: Partial<SetupCodeOptions>) => {
    const s = new SetupCode({ folder: folder(), ...options });
    return { s, code: await s.provide() };
  };

  it("always (the default) asks at home, too", async () => {
    const { s, code } = await provided({});
    expect(s.neededFrom(true)).toBe(true);
    expect(s.check(undefined, true)).toBe("missing");
    expect(s.check(code, true)).toBe("ok");
  });

  it("outside asks only from outside the home network", async () => {
    const { s, code } = await provided({ mode: "outside" });
    expect([s.neededFrom(true), s.neededFrom(false)]).toEqual([false, true]);
    expect(s.check(undefined, true)).toBe("ok");
    expect(s.check(undefined)).toBe("missing");
    expect([s.matches(undefined, true), s.matches(undefined), s.matches(code)]).toEqual([
      true,
      false,
      true,
    ]);
    for (let i = 0; i < 10; i++) expect(s.check(WRONG)).toBe("wrong");
    expect(s.check(code)).toBe("locked");
    expect(s.matches(code)).toBe(false);
    expect(s.check(undefined, true)).toBe("ok"); // the lock does not reach the home network
    await s.remove();
    expect(s.check(undefined, true)).toBe("done");
  });

  it("never has no code and works only from the home network, also in the first minutes", async () => {
    const dir = folder();
    const s = new SetupCode({ folder: dir, mode: "never", windowMinutes: 5 });
    expect(await s.provide()).toBe("");
    expect(existsSync(join(dir, SETUP_CODE_FILE))).toBe(false);
    expect([s.check(undefined, true), s.check("anything")]).toEqual(["ok", "not-local"]);
    expect(await s.checkShared(undefined)).toBe("not-local");
    expect(s.logLines("CustosHome").join("\n")).toContain("only from the home network");
  });
});

describe("setup code: the first minutes", () => {
  it("needs no code after every start, until the setup is done", async () => {
    const dir = folder();
    let now = 1_000_000;
    const options = { folder: dir, mode: "outside", windowMinutes: 5, now: () => now } as const;
    const s = new SetupCode(options);
    await s.provide();
    expect(s.check(undefined)).toBe("ok");
    expect(s.logLines("X").join("\n")).toContain("first 5 minutes");
    now += 5 * MINUTE;
    expect(s.check(undefined)).toBe("missing");
    const again = new SetupCode(options);
    await again.adopt();
    expect(again.check(undefined)).toBe("ok");
    await again.remove();
    expect(again.check(undefined)).toBe("done");
  });

  it("lets whoever began in them finish, in this browser and for two hours at most", async () => {
    const dir = folder();
    let now = 1_000_000;
    const options = { folder: dir, mode: "outside", windowMinutes: 5, now: () => now } as const;
    const s = new SetupCode(options);
    await s.provide();
    expect(s.issuePass(true)).toBeNull(); // at home it goes without anyway
    const pass = s.issuePass(false)!;
    now += 30 * MINUTE;
    expect(s.issuePass(false)).toBeNull();
    expect([s.check(pass), await s.checkShared(pass), s.matches(pass)]).toEqual(["ok", "ok", true]);
    expect(s.check(undefined)).toBe("missing");
    // Another process knows the code from the file, and so the pass.
    const second = new SetupCode({ ...options, windowMinutes: 0 });
    await second.adopt();
    expect(second.check(pass)).toBe("ok");
    // A changed pass does not hold, and is no wrong code either.
    const [, until, sign] = pass.split(".");
    for (let i = 0; i < 12; i++)
      expect(s.check(`pass.${Number(until) + 1000}.${sign}`)).toBe("missing");
    expect(s.check(pass)).toBe("ok");
    now += 91 * MINUTE;
    expect([s.check(pass), s.matches(pass)]).toEqual(["missing", false]);
    now -= 91 * MINUTE;
    await s.remove();
    expect(s.check(pass)).toBe("done");
  });

  it("reads the setting: 0 to 60, without a number 5, with always 0", () => {
    expect(setupCodeWindow(undefined, "outside")).toBe(5);
    expect(setupCodeWindow("", "always")).toBe(0);
    expect(setupCodeWindow("0", "outside")).toBe(0);
    expect(setupCodeWindow("15", "always")).toBe(15);
    expect(setupCodeWindow("999", "outside")).toBe(60);
    expect(setupCodeWindow("many", "outside")).toBe(5);
  });
});

describe("setup code: one of your own", () => {
  it("must not be too simple", () => {
    expect(ownSetupCode(undefined)).toBeNull();
    expect(ownSetupCode("  ")).toBeNull();
    expect(ownSetupCode("short-1")).toEqual({ problem: "too-short" });
    expect(ownSetupCode("a1".repeat(33))).toEqual({ problem: "too-long" });
    expect(ownSetupCode("1234-1234-1234")).toEqual({ problem: "too-simple" });
    expect(ownSetupCode(" House-at-the-Lake ")).toEqual({ code: "House-at-the-Lake" });
  });

  it("replaces the random one and stays out of the log", async () => {
    const dir = folder();
    await new SetupCode({ folder: dir }).provide();
    const s = new SetupCode({ folder: dir, own: "House-at-the-Lake" });
    expect(await s.provide()).toBe("House-at-the-Lake");
    expect(s.logLines("X").join("\n")).not.toContain("House");
    expect(s.check("house at the lake")).toBe("ok");
    expect(s.check("House-at-the-Sea-1")).toBe("wrong");
  });

  it("may be put into the file beforehand, by a hoster", async () => {
    const dir = folder();
    writeFileSync(join(dir, SETUP_CODE_FILE), "Hoster-Customer-4711\n");
    const s = new SetupCode({ folder: dir });
    expect(await s.provide()).toBe("Hoster-Customer-4711");
    expect(s.check("HOSTERCUSTOMER4711")).toBe("ok");
  });

  it("is taken over by a further process only when it is there", async () => {
    const s = new SetupCode({ folder: folder() });
    await s.adopt();
    expect(s.active).toBe(false);
  });
});

describe("setup code: several processes", () => {
  it("count wrong codes together, also those at the same time", async () => {
    const dir = folder();
    let now = 1_000_000;
    const short = memoryShortState(() => now);
    const make = async () => {
      const s = new SetupCode({ folder: dir, now: () => now });
      await s.provide();
      s.shareCounter(short);
      return s;
    };
    const [a, b] = [await make(), await make()];
    const code = await a.provide();
    for (let i = 0; i < 4; i++) expect(await a.checkShared(WRONG)).toBe("wrong");
    expect(await a.checkShared(code)).toBe("ok"); // a right code clears the count
    const all = await Promise.all(
      Array.from({ length: 30 }, (_, i) => (i % 2 ? a : b).checkShared(WRONG)),
    );
    expect(all.filter((x) => x === "wrong")).toHaveLength(10);
    expect(all.filter((x) => x === "locked")).toHaveLength(20);
    expect(await b.checkShared(code)).toBe("locked");
    expect(await b.checkShared("")).toBe("missing");
    now += 10 * MINUTE + 1;
    expect(await b.checkShared(code)).toBe("ok");
  });
});
