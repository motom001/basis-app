/**
 * Puts the two sites of this repository together for GitHub Pages (#598), which serves one folder only:
 * the website of the family at the top, the showcase (examples/showcase/dist) under showcase/.
 *
 *   node website/pages.mjs <folder> [base]
 *
 * `base` is the path the folder is served under: /basis-app/ on motom001.github.io, / on a domain of its own.
 * The showcase must be built for the same place: BASE=<base>showcase/ npm run build -w examples/showcase.
 */
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

/** What the showcase's own addresses begin with (startAt in examples/showcase/src/main.tsx). */
const SHOWCASE_PAGES = ["workbench", "rooms", "account", "setup"];

/** Where an address without a file leads; null: it is a page of the showcase, which opens by itself. */
export function wayOut(pathname, base, pages = SHOWCASE_PAGES) {
  if (pathname.startsWith(`${base}showcase/`)) return null;
  const rest = pathname.slice(base.length);
  return pages.includes(rest.split("/")[0]) ? `${base}showcase/${rest}` : base;
}

/**
 * GitHub Pages knows one 404.html for everything. It is the showcase, so its pages open directly by their
 * address. Before it starts, addresses from the time when the showcase was at the top go to their new
 * place, and everything else goes to the start page.
 */
export function notFound(showcase, base) {
  const script = `<script>
      ${wayOut.toString().replace("pages = SHOWCASE_PAGES", "pages")}
      const to = wayOut(location.pathname, ${JSON.stringify(base)}, ${JSON.stringify(SHOWCASE_PAGES)});
      if (to) location.replace(to + (to === ${JSON.stringify(base)} ? "" : location.search + location.hash));
    </script>`;
  return showcase.replace("<head>", () => `<head>\n    ${script}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, base = "/"] = process.argv.slice(2);
  if (!folder || !/^\/(?:.*\/)?$/u.test(base)) {
    console.error("Usage: node website/pages.mjs <folder> [base], base with a slash at both ends");
    process.exit(1);
  }
  const showcase = fileURLToPath(new URL("../examples/showcase/dist", import.meta.url));
  const start = readFileSync(join(showcase, "index.html"), "utf8");
  if (!start.includes(`"${base}showcase/`)) {
    console.error(`The showcase is not built for ${base}showcase/ (BASE).`);
    process.exit(1);
  }
  await build(folder);
  cpSync(showcase, join(folder, "showcase"), { recursive: true });
  writeFileSync(join(folder, "404.html"), notFound(start, base));
  console.log(`Website and showcase written to ${resolve(folder)}, for ${base}`);
}
