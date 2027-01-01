import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createAreaList } from "../areas.js";
import { LANGUAGES_AREA } from "../languages.js";
import { REGION_AREA } from "../region.js";
import { createWorkbenchServer, type WorkbenchServerOptions } from "./handler.js";
import { manualFolder, manualIndex } from "./manual.js";
import type { SearchAnswer, SearchManualAnswer } from "./search.js";

const areas = createAreaList({
  areas: [REGION_AREA, LANGUAGES_AREA, { path: "users", group: "accounts" }],
});
const warned: string[] = [];
const quiet = { debug() {}, info() {}, error() {}, warn: (m: string) => void warned.push(m) };

/** Asks as somebody who manages `as` (`null`: everything, `false`: not signed in). */
async function ask<T>(
  options: Partial<WorkbenchServerOptions>,
  path = "/search?lang=en",
  as: readonly string[] | null | false = null,
) {
  const server = createWorkbenchServer({
    areas,
    logger: quiet,
    rights: { managedAreas: async () => as },
    ...options,
  });
  const response = await server.handle(new Request(`http://demo.invalid/api/workbench${path}`));
  return { status: response?.status, body: (await response?.json()) as T };
}
const people = { area: "users", entries: async () => [{ id: "1", title: "Lea Muster" }] };

describe("the search prepared on the server", () => {
  afterEach(() => warned.splice(0));

  it("answers entries of the app and values of the standard settings, in the person's words", async () => {
    const { body } = await ask<SearchAnswer>({ search: { entries: [people] } });
    expect(body.entries).toEqual([{ id: "1", title: "Lea Muster", area: "users" }]);
    expect(body.values).toMatchObject({
      "region.country": "Germany",
      "region.time-zone": "Europe/Berlin",
      "region.formats.date": "Like the language",
      "region.formats.calling-code": "+49",
      "languages.allowed": "German, English",
    });
    expect(body.values["region.formats.working-days"]).toMatch(/^Monday, .*Friday$/u);
    const german = await ask<SearchAnswer>({}, "/search?lang=de");
    expect(german.body.values["region.country"]).toBe("Deutschland");
    expect((await ask({}, "/search?lang=*")).status).toBe(200);
  });

  it("leaves out what the person may not open, without asking for it", async () => {
    let asked = false;
    const secret = {
      area: "users",
      entries: async () => {
        asked = true;
        return [{ title: "secret" }];
      },
    };
    const { body } = await ask<SearchAnswer>({ search: { entries: [secret] } }, undefined, [
      "languages",
    ]);
    expect(asked).toBe(false);
    expect(body.entries).toEqual([]);
    expect(Object.keys(body.values)).toEqual(["languages.installation", "languages.allowed"]);
    expect((await ask({}, undefined, false)).status).toBe(401);
    expect((await ask({}, "/search/manual", false)).status).toBe(401);
  });

  it("goes on without an area or a manual in trouble", async () => {
    const broken = async () => {
      throw new Error("down");
    };
    const search = {
      entries: [{ area: "region", entries: broken }, people],
      manual: { href: "https://manual.example/", load: broken },
    };
    expect((await ask<SearchAnswer>({ search })).body.entries).toHaveLength(1);
    expect((await ask({ search }, "/search/manual")).body).toBeNull();
    expect(warned).toHaveLength(2);
  });
});

describe("the manual for the search", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true });
    dir = "";
  });
  const folder = () => {
    dir = mkdtempSync(join(tmpdir(), "manual-"));
    const write = (name: string, text: string) => writeFileSync(join(dir, name), text);
    write("backup.md", "# Backup\n\n**English** · [Deutsch](backup.de.md)\n\n## Restore\n\nStop.");
    write("backup.de.md", "# Sicherung\n\n[English](backup.md) · **Deutsch**\n\nText.");
    write("log.md", "# Log\n\nOnly in English.");
    write("personas.md", "# Personas");
    return dir;
  };

  it("reads Markdown pages in the person's language, else in English", async () => {
    const manual = manualFolder({
      folder: folder(),
      href: "https://github.com/me/app/blob/main/docs/",
      leaveOut: ["personas.md"],
    });
    const load = async (lang: string) =>
      (await ask<SearchManualAnswer>({ search: { manual } }, `/search/manual?lang=${lang}`)).body;
    const german = await load("de-DE");
    expect(german.href).toBe("https://github.com/me/app/blob/main/docs/");
    expect(german.sections.map((s) => [s.path, s.title, s.text])).toEqual([
      ["backup.de.md", "Sicherung", "Text."],
      ["log.md", "Log", "Only in English."],
    ]);
    expect((await load("en")).sections.map((s) => s.path)).toEqual([
      "backup.md",
      "backup.md#restore",
      "log.md",
    ]);
  });

  it("opens the manual of the app when the source names no address, and is off without one", async () => {
    const search = {
      manual: manualFolder({ folder: folder(), path: (f) => f.split(".")[0] + "/" }),
    };
    const app = { name: "Demo", version: "1.2.0", manualUrl: "https://m.example/{version}/{lang}" };
    const { body } = await ask<SearchManualAnswer>({ search, app }, "/search/manual?lang=en");
    expect(body.href).toBe("https://m.example/1.2.0/en/");
    expect(body.sections[0]?.path).toBe("backup/");
    expect((await ask({ search }, "/search/manual")).body).toBeNull();
    expect((await ask({}, "/search/manual")).body).toBeNull();
  });

  it("asks a manual on the web once a day and keeps the last one without the net", async () => {
    let now = 0;
    let up = true;
    const asked: string[] = [];
    const manual = manualIndex({
      href: "https://m.example/{lang}/",
      clock: () => now,
      fetcher: async (url) => {
        asked.push(String(url));
        if (!up) throw new Error("offline");
        return Response.json({ docs: [{ location: "backup/", title: "Backup", text: "x" }] });
      },
    });
    expect(await manual.load("de")).toHaveLength(1);
    expect(await manual.load("de")).toHaveLength(1);
    expect(asked).toEqual(["https://m.example/de/search/search_index.json"]);
    up = false;
    now += 25 * 3_600_000;
    expect(await manual.load("de")).toHaveLength(1);
    now += 30 * 60_000;
    await manual.load("de");
    expect(asked).toHaveLength(2);
    now += 31 * 60_000;
    await manual.load("de");
    expect(asked).toHaveLength(3);
  });
});
