/**
 * Draws the pictures for shared links: pictures/<id>-<language>.png.
 *
 *     node website/social/draw.mjs            all of them
 *     node website/social/draw.mjs ablago     only those of one entry
 *
 * It uses the Chrome, Chromium or Edge of this computer; CHROME_PATH names one
 * that is not found by itself. Install the typeface Inter first, or the pictures differ from the others.
 * pictures/made.json keeps what each picture was made from: a test says when one is behind.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { socialPage, SIZE } from "./page.mjs";
import { LANGUAGES, pictures } from "./pictures.mjs";

const NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"];
const PLACES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];

/** The browser to draw with: CHROME_PATH, else one from the PATH, else the usual places. */
export function findBrowser(env = process.env) {
  if (env.CHROME_PATH) return env.CHROME_PATH;
  const path = (env.PATH ?? "").split(delimiter).filter(Boolean);
  const all = [...path.flatMap((folder) => NAMES.map((name) => join(folder, name))), ...PLACES];
  return all.find((file) => existsSync(file)) ?? null;
}

/** Takes one picture of each page, in order. */
export function draw(browser, pages) {
  const folder = mkdtempSync(join(tmpdir(), "social-"));
  try {
    return pages.map((page, index) => {
      const html = join(folder, `${index}.html`);
      const png = join(folder, `${index}.png`);
      writeFileSync(html, page);
      execFileSync(
        browser,
        [
          "--headless",
          `--user-data-dir=${join(folder, "profile")}`,
          "--no-first-run",
          "--hide-scrollbars",
          "--force-color-profile=srgb",
          "--force-device-scale-factor=1",
          `--window-size=${SIZE.width},${SIZE.height}`,
          // Chrome refuses to start as root with its sandbox; the page is our own and loads nothing.
          ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
          `--screenshot=${png}`,
          pathToFileURL(html).href,
        ],
        { stdio: ["ignore", "ignore", "pipe"], timeout: 30_000 },
      );
      return readFileSync(png);
    });
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

/** What a picture is made from, short. */
export const madeFrom = (entry, lang) =>
  createHash("sha256").update(pageOf(entry, lang)).digest("hex").slice(0, 16);

const pageOf = (entry, lang) =>
  socialPage(
    {
      name: entry.name[lang] ?? entry.name,
      text: entry.text[lang],
      address: entry.address,
      logo: readFileSync(at(entry.logo), "utf8"),
      family: entry.id !== "basis-app",
    },
    lang,
  );

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [only] = process.argv.slice(2);
  const chosen = pictures.filter((entry) => !only || entry.id === only);
  const browser = findBrowser();
  if (!chosen.length || !browser) {
    console.error(
      browser
        ? `Nothing with the id ${only} in pictures.mjs.`
        : "No Chrome, Chromium or Edge found: name one in CHROME_PATH.",
    );
    process.exit(1);
  }
  const made = JSON.parse(readFileSync(at("pictures/made.json"), "utf8"));
  const jobs = chosen.flatMap((entry) => LANGUAGES.map((lang) => ({ entry, lang })));
  const drawn = draw(
    browser,
    jobs.map(({ entry, lang }) => pageOf(entry, lang)),
  );
  for (const [index, { entry, lang }] of jobs.entries()) {
    const file = `${entry.id}-${lang}.png`;
    writeFileSync(at(`pictures/${file}`), drawn[index]);
    made[file] = madeFrom(entry, lang);
    console.log(file);
  }
  writeFileSync(at("pictures/made.json"), `${JSON.stringify(made, null, 2)}\n`);
}
