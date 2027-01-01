// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTexts, type Dictionary } from "../texts/texts.js";
import { logLinesEn } from "./lines.js";
import { entryTitle, line } from "./log.js";
import { createLog } from "./logger.js";
import { createLogServer } from "./server.js";
import { LOG_DEFAULTS } from "./settings.js";
import { auditToLog } from "./start.js";
import { syslogMessage } from "./syslog.js";

const TEXTS = {
  en: { "log.check.done": "Check done, {entries} entries, {changes} changes" },
  de: {
    "log.check.done": "Prüfung fertig, {entries} Einträge, {changes} Änderungen",
    "log.only-german": "Nur auf Deutsch",
  },
};
const de = createTexts("de", TEXTS);
const en = createTexts("en", TEXTS);
const check = { key: "log.check.done", values: { entries: 18, changes: 0 } };

describe("lines in the person's language", () => {
  it("shows the text of the key, in the container log and on the log server the English line", () => {
    const lines: string[] = [];
    const log = createLog({ out: (x) => lines.push(x) });
    log.module("system").info("Check done", { ms: 3 }, check);
    const [entry] = log.entries();
    expect(entryTitle(entry!, de)).toBe("Prüfung fertig, 18 Einträge, 0 Änderungen");
    expect(entryTitle(entry!, en)).toBe("Check done, 18 entries, 0 changes");
    expect(lines[0]).toMatch(/INFO {2}\[system\] Check done ms=3$/u);
    expect(line(entry!)).toBe(lines[0]);
    expect(syslogMessage(entry!, { app: "Demo", host: "demo" } as never)).not.toContain("Prüfung");
  });

  it("fills the text with the details, and falls back to the English line", () => {
    const log = createLog({ out: () => {} });
    const system = log.module("system");
    system.info("Check done", { entries: 2, changes: 1 }, "log.check.done");
    system.info("Only in German", undefined, "log.only-german");
    system.info("Unknown", undefined, "log.unknown");
    system.info("Without a key");
    const titles = (texts: typeof de) =>
      log
        .entries()
        .reverse()
        .map((e) => entryTitle(e, texts));
    expect(titles(de)).toEqual([
      "Prüfung fertig, 2 Einträge, 1 Änderungen",
      "Nur auf Deutsch",
      "Unknown",
      "Without a key",
    ]);
    // A text only in German does not appear on an English page.
    expect(titles(en)[1]).toBe("Only in German");
    expect(log.entries()[0]).not.toHaveProperty("message");
  });

  it("masks secrets in the values", () => {
    const log = createLog({ out: () => {} });
    log
      .module("system")
      .info("Key made", undefined, { key: "log.check.done", values: { token: "abc-123" } });
    expect(JSON.stringify(log.entries())).not.toContain("abc-123");
    expect(log.entries()[0]?.message?.values).toEqual({ token: "set" });
  });

  it("shows actions of the audit log, also refused ones, and leaves unknown ones as they are", () => {
    const log = createLog({ out: () => {} });
    const tell = auditToLog(log);
    tell({ actor: null, action: "signin.password", result: "ok" });
    tell({ actor: null, action: "signin.password", result: "refused" });
    tell({ actor: null, action: "rescue.check", result: "failed" });
    tell({ actor: null, action: "note.share", result: "refused" });
    expect(
      log
        .entries()
        .reverse()
        .map((e) => entryTitle(e, de)),
    ).toEqual([
      "Anmeldung mit Passwort",
      "Anmeldung mit Passwort: abgelehnt",
      "Suche nach der Datei für den Notfallzugang: fehlgeschlagen",
      "note.share",
    ]);
  });
});

describe("the search in the person's language", () => {
  let folder = "";
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "log-lines-"));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it("finds translated lines in memory and on the disk, after a restart too", async () => {
    const options = {
      out: () => {},
      folder,
      maxEntries: 2,
      texts: (language: string) => createTexts(language, TEXTS),
    };
    const before = createLog(options);
    before.configure({ ...LOG_DEFAULTS, storage: "disk" });
    before.module("system").info("Check done", { entries: 1, changes: 0 }, "log.check.done");
    await before.close();

    const log = createLog(options);
    log.configure({ ...LOG_DEFAULTS, storage: "disk" });
    for (let i = 0; i < 3; i += 1) log.module("system").info("Something else");
    log.module("system").info("Check done", undefined, check);
    const server = createLogServer({ log });
    const ask = async (query: string) => {
      const response = await server.handle(
        new Request(`https://demo.example/api/workbench/log?${query}`),
      );
      const { entries } = (await response!.json()) as {
        entries: Parameters<typeof entryTitle>[0][];
      };
      return entries.map((e) => entryTitle(e, de));
    };
    expect(await ask("search=pr%C3%BCfung&language=de")).toEqual([
      "Prüfung fertig, 18 Einträge, 0 Änderungen",
      "Prüfung fertig, 1 Einträge, 0 Änderungen",
    ]);
    expect(await ask("search=Check+done&language=de")).toHaveLength(2);
    expect(await ask("search=pr%C3%BCfung&language=en")).toEqual([]);
    expect(await ask("search=pr%C3%BCfung")).toEqual([]);
    expect(await ask("search=check&language=not+a+language")).toHaveLength(2);
  });
});

describe("what basis-app writes itself", () => {
  const texts: Dictionary = logLinesEn;
  const packages = join(import.meta.dirname, "../../..");
  const sources = (name: string) =>
    readdirSync(join(packages, name, "src"), { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/u.test(f) && !/\.test\.|test-fixtures|public-suffix/u.test(f))
      .map((f) => ({
        file: `${name}/${f}`,
        code: readFileSync(join(packages, name, "src", f), "utf8"),
      }));
  /** The arguments of a call, from behind its opening bracket. */
  const argumentsAt = (code: string, start: number) => {
    let depth = 1;
    let quote = "";
    let i = start;
    for (; i < code.length && depth; i += 1) {
      const c = code[i]!;
      if (quote) {
        if (c === "\\") i += 1;
        else if (c === quote) quote = "";
      } else if (c === '"' || c === "`" || c === "'") quote = c;
      else if (c === "(") depth += 1;
      else if (c === ")") depth -= 1;
    }
    return code.slice(start, i - 1);
  };

  it("gives every line of the Workbench and the packages a key with the same English text", () => {
    const wrong: string[] = [];
    let found = 0;
    for (const { file, code } of [...sources("workbench"), ...sources("packages")])
      for (const call of code.matchAll(
        /\b(?:logger|system|http)(?:\.(?:trace|debug|info|warn|error|fatal)|\[[^\]]+\])\(/gu,
      )) {
        const given = argumentsAt(code, call.index + call[0].length);
        found += 1;
        const keys = [...given.matchAll(/"(workbench\.log\.line\.[\w-]+)"/gu)].map((m) => m[1]!);
        const first = given.split(/,\s*(?:\{|undefined)/u)[0]!;
        const said = [...first.matchAll(/"([^"]+)"/gu)].map((m) => m[1]!);
        const fits = first.includes("`")
          ? given.includes("workbench.log.line.")
          : keys.length > 0 && keys.every((key) => said.includes(texts[key] ?? ""));
        if (!fits) wrong.push(`${file}: ${first.trim().slice(0, 80)}`);
      }
    expect(wrong).toEqual([]);
    expect(found).toBeGreaterThan(80);
  });

  it("has a text for every action of the audit log", () => {
    const actions = new Set<string>();
    for (const { code } of sources("server"))
      for (const call of code.matchAll(/\b(?:record|note|log)\(|\baction: /gu)) {
        const from = call.index + call[0].length;
        const given = call[0].endsWith("(")
          ? argumentsAt(code, from).split("{")[0]!
          : code.slice(from, code.indexOf(",", from));
        for (const m of given.matchAll(/"([a-z]+(?:-[a-z]+)*(?:\.[a-z_-]+)+|signout)"/gu))
          actions.add(m[1]!);
      }
    expect(actions.size).toBeGreaterThan(150);
    expect([...actions].filter((a) => !Object.hasOwn(texts, `workbench.log.action.${a}`))).toEqual(
      [],
    );
  });
});
