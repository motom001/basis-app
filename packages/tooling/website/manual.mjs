/**
 * The manual of an app from its Markdown files, English and German. Everything is worked out before anything is
 * written, and a page, link, heading or picture that does not exist stops the build.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { LANGUAGES, way } from "./frame.mjs";
import { manualLayout, manualScript } from "./layout.mjs";
import { plain, render } from "./markdown.mjs";

/** Width and height of a PNG, WebP or SVG, so the page does not jump while its pictures load; {} when unknown. */
export function sizeOf(file) {
  const data = readFileSync(file);
  if (file.endsWith(".svg")) {
    const tag = /<svg\b[^<>]*>/u.exec(data.toString("utf8"))?.[0] ?? "";
    const [width, height] = ["width", "height"].map((n) =>
      Number(new RegExp(`\\s${n}="([\\d.]+)(?:px)?"`, "u").exec(tag)?.[1]),
    );
    return width && height ? { width, height } : {};
  }
  if (data.toString("latin1", 1, 4) === "PNG")
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (data.toString("latin1", 8, 12) !== "WEBP") return {};
  switch (data.toString("latin1", 12, 16)) {
    case "VP8 ":
      return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
    case "VP8L": {
      const bits = data.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8X":
      return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
    default:
      return {};
  }
}

const sourceOf = (page, lang) => `${page.source}${lang === "de" ? ".de" : ""}.md`;

export function buildManual({
  root,
  repository,
  pages,
  start,
  areas,
  images = "images/",
  files = "manual/",
  html,
  link,
}) {
  const pictures = new Map();
  const byFile = new Map(
    pages.flatMap((page) => LANGUAGES.map((lang) => [sourceOf(page, lang), { page, lang }])),
  );
  const wanted = [];

  const make = (page, lang) => {
    const file = sourceOf(page, lang);
    if (!existsSync(join(root, file))) throw new Error(`${file} is missing`);
    const path = page.path[lang];
    const made = render(readFileSync(join(root, file), "utf8"), {
      root,
      file,
      github: repository,
      lang,
      ...(html ? { html } : {}),
      ...(link ? { link } : {}),
      pageAt(name, hash) {
        const to = byFile.get(name);
        if (!to) return undefined;
        if (hash) wanted.push({ file, to: name, hash });
        return way(path, to.page.path[to.lang]) + (hash ? `#${hash}` : "");
      },
      image(name) {
        if (name.startsWith("..") || !existsSync(join(root, name)))
          throw new Error(`${file}: the picture ${name} is missing`);
        const place = images + posix.basename(name);
        if ((pictures.get(place) ?? name) !== name)
          throw new Error(`${file}: two pictures are called ${posix.basename(name)}`);
        pictures.set(place, name);
        return { src: way(path, place), ...sizeOf(join(root, name)) };
      },
    });
    if (!made.title) throw new Error(`${file}: the page needs a title`);
    for (const [, hash] of made.html.matchAll(/<a href="#([^"]*)">/gu))
      wanted.push({ file, to: file, hash });
    const intro = plain((made.html.split("<p>")[1] ?? "").split("</p>")[0]) || made.title;
    return {
      ...made,
      id: page.id,
      lang,
      file,
      path,
      languages: page.path,
      name: page.name?.[lang] ?? made.title,
      area: page.area,
      group: page.group?.[lang],
      description: intro.length > 160 ? `${intro.slice(0, 159)}…` : intro,
    };
  };

  const all = LANGUAGES.flatMap((lang) => pages.map((page) => make(page, lang)));
  const anchors = new Map(
    all.map((page) => [
      page.file,
      new Set([
        ...page.headings.map((h) => h.id),
        ...[...page.html.matchAll(/<a id="([\w-]+)">/gu)].map((m) => m[1]),
      ]),
    ]),
  );
  for (const { file, to, hash } of wanted)
    if (!anchors.get(to).has(decodeURIComponent(hash)))
      throw new Error(`${file}: ${to} has no heading #${hash}`);

  const script = manualScript(files);
  const scripts = [script.path];
  const made = [];
  const written = [script];
  for (const lang of LANGUAGES) {
    const own = all.filter((page) => page.lang === lang);
    const first = start && {
      id: "start",
      lang,
      path: start.path[lang],
      languages: start.path,
      title: start.title[lang],
      name: start.title[lang],
      description: start.lead[lang],
      lead: start.lead[lang],
      example: start.example?.[lang],
      headings: [],
      html: "",
      scripts,
    };
    const twice = own.find((page) => page.path === first?.path);
    if (twice) throw new Error(`${twice.file}: the start page of the manual has the same address`);
    const layout = manualLayout({ lang, pages: own, areas, start: first, files });
    if (first) made.push({ ...first, main: layout.start() });
    for (const page of own)
      made.push({
        ...page,
        ...layout.page(page, { ...page, edit: `${repository}/edit/main/${page.file}` }),
        scripts,
      });
    written.push(layout.index(own.map((page) => ({ page, title: page.title, html: page.html }))));
  }
  return {
    pages: made,
    /** Where each picture goes below the website, and where it lies in the repository. */
    pictures: [...pictures].map(([to, from]) => ({ from, to })),
    /** The search: written as they are. */
    files: written,
  };
}
