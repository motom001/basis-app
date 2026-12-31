import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { build, LANGUAGES, page, versionOf } from "./build.mjs";
import { apps, gateway, layers, starter } from "./family.mjs";
import { houses } from "./houses.mjs";
import { notFound, wayOut } from "./pages.mjs";
import { texts } from "./texts.mjs";

const folder = mkdtempSync(join(tmpdir(), "website-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** The shape of the texts without their words: both languages must have the same. */
const shape = (value) =>
  Array.isArray(value)
    ? value.map(shape)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]))
      : typeof value;

describe("the website of the family", () => {
  it("says everything in German and English", () => {
    expect(shape(texts.de)).toEqual(shape(texts.en));
    for (const entry of [...layers, starter, ...apps])
      for (const field of ["short", "what", "text", "state"])
        if (entry[field]) for (const lang of LANGUAGES) expect(entry[field][lang]).toBeTruthy();
  });

  it("shows every package of basis-app, with its version", () => {
    const shown = [...layers, starter].map((entry) => entry.id).sort();
    const packages = readdirSync(new URL("../packages", import.meta.url)).sort();
    expect(shown).toEqual(packages);
    for (const id of shown) expect(page("en")).toContain(versionOf(id));
  });

  it("knows every app and package it names", () => {
    const ids = apps.map((app) => app.id);
    for (const app of apps) {
      expect(houses[app.id]).toBeTruthy();
      for (const id of app.uses) expect(layers.map((layer) => layer.id)).toContain(id);
    }
    for (const id of [gateway.app, ...gateway.reads, ...gateway.passes]) expect(ids).toContain(id);
  });

  it.each(LANGUAGES)("has no dead ends and no doubled ids (%s)", (lang) => {
    build(folder);
    const dir = lang === "de" ? folder : join(folder, "en");
    const html = readFileSync(join(dir, "index.html"), "utf8");
    const ids = [...html.matchAll(/ id="([^"]+)"/gu)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [, target] of html.matchAll(/(?:href|src)="([^"]+)"/gu)) {
      if (target.startsWith("https://") || target.endsWith("showcase/")) continue;
      if (target.startsWith("#")) expect(ids).toContain(target.slice(1));
      else expect(existsSync(join(dir, target)), target).toBe(true);
    }
    expect(html).not.toMatch(/undefined|\[object/u);
  });
});

describe("addresses without a file", () => {
  it.each(["/", "/basis-app/"])("keep old links to the showcase alive (%s)", (base) => {
    expect(wayOut(`${base}showcase/workbench/log`, base)).toBeNull();
    expect(wayOut(`${base}workbench/log`, base)).toBe(`${base}showcase/workbench/log`);
    expect(wayOut(`${base}rooms`, base)).toBe(`${base}showcase/rooms`);
    expect(wayOut(`${base}nowhere`, base)).toBe(base);
  });

  it("are looked at before the showcase starts", () => {
    const html = notFound('<head><script src="/showcase/a.js"></script></head>', "/");
    expect(html.indexOf("location.replace")).toBeLessThan(html.indexOf("/showcase/a.js"));
    expect(html).not.toContain("SHOWCASE_PAGES");
  });
});
