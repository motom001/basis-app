/**
 * Builds the pages of https://cdn.basis-app.de from the lists of all apps (docs/guides/videos.md).
 *
 *   node scripts/videos/site/build.mjs <folder>
 *
 * Takes the lists feed.mjs put into <folder>/list, for every other app the one that is online, and writes the pages
 * to <folder>/pages. Needs `npm ci`. When a list cannot be read it fails, and what is online stays.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import family from "../apps.json" with { type: "json" };
import { CDN } from "../plan.mjs";
import { fromAblago } from "./ablago.mjs";
import { ADDRESS, pages } from "./pages.mjs";

const at = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const read = (path) => JSON.parse(readFileSync(path, "utf8"));

/** The apps that have videos, each with its list. */
export async function collect(folder, apps, get = fetch) {
  const found = [];
  for (const app of apps) {
    const own = join(folder, "list", app.id, "videos.json");
    let list;
    if (app.online) {
      const both = await Promise.all(["", "en/"].map((part) => get(app.online + part)));
      for (const { ok, status } of both) if (!ok) throw new Error(`${app.online}: ${status}`);
      const day = new Date(both[0].headers.get("last-modified") ?? Date.now());
      const [de, en] = await Promise.all(both.map((answer) => answer.text()));
      const date = day.toISOString().slice(0, 10);
      list = { videos: fromAblago({ pages: { de, en }, address: app.online, date }) };
    } else if (existsSync(own)) list = read(own);
    else {
      const answer = await get(`${CDN}${app.id}/videos.json`);
      if (!answer.ok && answer.status !== 404) throw new Error(`${app.id}: ${answer.status}`);
      list = answer.ok ? await answer.json() : { videos: [] };
    }
    if (list.videos.length) found.push({ ...app, version: list.version, videos: list.videos });
  }
  return found;
}

export function build(folder, apps) {
  const sources = {
    "tokens.css": at("packages/ui/src/tokens.css"),
    "web.css": at("packages/ui/src/web/web.css"),
    "site.css": at("scripts/videos/site/site.css"),
    "site.js": at("scripts/videos/site/site.js"),
    "logos/basis-app.svg": at("website/logo.svg"),
    ...Object.fromEntries(apps.map((app) => [`logos/${app.id}.svg`, at(app.logo)])),
  };
  const put = (path, write) => {
    const target = join(folder, "pages", path);
    mkdirSync(dirname(target), { recursive: true });
    write(target);
  };
  const files = {};
  for (const [name, source] of Object.entries(sources)) {
    put(`site/${name}`, (target) => copyFileSync(source, target));
    // Browsers keep files for a while: a stamp of the content gives a changed one a new address.
    const stamp = createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 8);
    files[name] = `site/${name}?v=${stamp}`;
  }
  const made = pages({ apps, files, mail: read(at("website/legal.json")).mail.contact });
  for (const [path, html] of made)
    put(`${path}index.html`, (target) => writeFileSync(target, html));
  const open = [...made.keys()].filter((path) => !path.endsWith("embed/"));
  const map = open.map((path) => `<url><loc>${ADDRESS}${path}</loc></url>`).join("\n");
  put("sitemap.xml", (target) =>
    writeFileSync(
      target,
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${map}\n</urlset>\n`,
    ),
  );
  put("robots.txt", (target) =>
    writeFileSync(target, `User-agent: *\nAllow: /\nSitemap: ${ADDRESS}sitemap.xml\n`),
  );
  return made.size;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const folder = process.argv[2];
  const apps = await collect(folder, family);
  if (!apps.length) throw new Error("No app has a video");
  const count = build(folder, apps);
  const said = apps.map((app) => `${app.id}: ${app.videos.length}`).join(", ");
  console.log(`${count} pages (videos of ${said})`);
}
