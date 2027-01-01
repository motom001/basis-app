import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { build, LANGUAGES, page, SITE, versionOf } from "./build.mjs";
import { apps, layers, relations, starter } from "./family.mjs";
import { houses } from "./houses.mjs";
import { legal, source } from "./legal.mjs";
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
    for (const id of shown) {
      expect(page("en")).toContain(versionOf(id));
      expect(page("en")).toContain(`href="handbook/package-${id}.html"`);
      expect(page("de")).toContain(`href="handbuch/package-${id}.html"`);
    }
  });

  it("knows every app and package it names", () => {
    const ids = apps.map((app) => app.id);
    for (const app of apps) {
      expect(houses[app.id]).toBeTruthy();
      for (const id of app.uses) expect(layers.map((layer) => layer.id)).toContain(id);
    }
    for (const { from, to, map, text } of relations) {
      expect(ids).toEqual(expect.arrayContaining([from, to]));
      for (const lang of LANGUAGES) expect(map[lang].length && text[lang]).toBeTruthy();
    }
  });

  it("names the picture a shared link shows, in the language of the page, and publishes it", async () => {
    await build(folder);
    for (const [lang, file] of [
      ["de", "index.html"],
      ["en", "en/index.html"],
    ]) {
      const picture = `social/basis-app-${lang}.png`;
      const html = readFileSync(join(folder, file), "utf8");
      expect(html).toContain(`<meta property="og:image" content="${SITE}${picture}">`);
      expect(existsSync(join(folder, picture))).toBe(true);
    }
  });

  it("counts its apps right", () => {
    const words = {
      de: ["drei", "vier", "fünf", "sechs", "sieben"],
      en: ["three", "four", "five", "six", "seven"],
    };
    for (const lang of LANGUAGES) {
      const word = words[lang][apps.length - 3];
      for (const field of ["title", "description", "heading"])
        expect(texts[lang][field]).toContain(word);
    }
  });

  it("has no dead ends and no doubled ids", async () => {
    await build(folder);
    const files = readdirSync(folder, { recursive: true }).filter(
      // The pages of the handbook have a test of their own.
      (file) => file.endsWith(".html") && !/^(?:handbuch|en.handbook)/u.test(file),
    );
    expect(files.length).toBe(LANGUAGES.length * (1 + Object.keys(legal).length));
    for (const file of files) {
      const html = readFileSync(join(folder, file), "utf8");
      const ids = [...html.matchAll(/ id="([^"]+)"/gu)].map((match) => match[1]);
      expect(new Set(ids).size, file).toBe(ids.length);
      for (const [, target] of html.matchAll(/(?:href|src)="([^"]+)"/gu)) {
        if (/^(?:https:|mailto:)/u.test(target) || target.endsWith("showcase/")) continue;
        if (target.startsWith("#")) expect(ids, file).toContain(target.slice(1));
        else {
          const [path, hash] = target.split("#");
          const to = join(folder, dirname(file), path.split("?")[0]);
          expect(existsSync(to), `${file}: ${target}`).toBe(true);
          if (hash)
            expect(readFileSync(to, "utf8"), `${file}: ${target}`).toContain(` id="${hash}"`);
        }
      }
      expect(html, file).not.toMatch(/undefined|\[object/u);
    }
  });
});

describe("legal notice and privacy policy", () => {
  it("say everything in both languages and fill in every value", () => {
    for (const page of ["notice", "privacy"]) {
      for (const { id, heading, html } of source[page])
        for (const lang of LANGUAGES) {
          expect(html[lang], id).toBeTruthy();
          if (heading) expect(heading[lang], id).toBeTruthy();
        }
      for (const lang of LANGUAGES) {
        expect(legal[page].body[lang]).toContain(source.operator.street);
        expect(legal[page].body[lang]).not.toMatch(/[{}]|undefined/u);
      }
    }
  });

  it("stand where legal.json says, next to the file itself", () => {
    for (const [page, { file }] of Object.entries(legal)) {
      expect(source.pages[page]).toEqual({ de: SITE + file.de, en: `${SITE}en/${file.en}` });
    }
    expect(JSON.parse(readFileSync(join(folder, "legal.json"), "utf8"))).toEqual(source);
  });
});

describe("search engines", () => {
  const pages = () =>
    readdirSync(folder, { recursive: true }).filter((file) => file.endsWith(".html"));
  const linksOf = (html) => ({
    canonical: html.match(/<link rel="canonical" href="([^"]+)">/u)?.[1],
    ...Object.fromEntries(
      [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/gu)].map(
        ([, code, href]) => [code, href],
      ),
    ),
  });
  const read = (address) =>
    readFileSync(
      join(folder, address.slice(SITE.length).replace(/(^|\/)$/u, "$1index.html")),
      "utf8",
    );

  it("may show every page, under one address and in both languages", () => {
    expect(pages().length).toBeGreaterThan(20);
    for (const file of pages()) {
      const html = readFileSync(join(folder, file), "utf8");
      expect(html, file).not.toContain("noindex");
      const links = linksOf(html);
      const lang = html.match(/<html lang="([^"]+)"/u)[1];
      expect(links.canonical, file).toBe(SITE + file.replace(/(^|\/)index\.html$/u, "$1"));
      expect(links[lang], file).toBe(links.canonical);
      expect(links["x-default"], file).toBe(links.en);
      // Both languages name each other, otherwise search engines ignore it.
      for (const code of LANGUAGES) {
        const twin = read(links[code]);
        expect(twin, file).toContain(`<html lang="${code}"`);
        expect(linksOf(twin), file).toEqual({ ...links, canonical: links[code] });
      }
    }
  });
});

describe("styles, scripts and pictures", () => {
  it("carry a stamp of their content, so no browser mixes old and new", () => {
    const html = readFileSync(join(folder, "en/handbook/index.html"), "utf8");
    const files = [
      ...html.matchAll(/ (?:href|src|data-search)="([^":]+\.(?:css|js|svg|png)[^"]*)"/gu),
    ];
    expect(files.length).toBeGreaterThan(5);
    for (const [, target] of files) {
      const [file, version] = target.split("?v=");
      const content = readFileSync(join(folder, "en/handbook", file));
      expect(version, target).toBe(createHash("sha256").update(content).digest("hex").slice(0, 8));
    }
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
