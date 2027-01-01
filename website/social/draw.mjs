/**
 * Draws the pictures for shared links: pictures/<id>-<language>.png.
 *
 *     node website/social/draw.mjs            all of them
 *     node website/social/draw.mjs ablago     only those of one entry
 *
 * It uses the Chrome, Chromium or Edge of this computer, over its DevTools protocol; CHROME_PATH names one
 * that is not found by itself. Install the typeface Inter first, or the pictures differ from the others.
 * pictures/made.json keeps what each picture was made from: a test says when one is behind.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
export async function draw(browser, pages) {
  const profile = mkdtempSync(join(tmpdir(), "social-"));
  const child = spawn(
    browser,
    [
      "--headless",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--hide-scrollbars",
      "--force-color-profile=srgb",
      // Chrome refuses to start as root with its sandbox; the page is our own and loads nothing.
      ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const ended = new Promise((resolve) => child.once("close", () => resolve()));
  let socket;
  try {
    const address = await new Promise((resolve, reject) => {
      let text = "";
      const late = setTimeout(
        () => reject(new Error(`The browser does not answer: ${browser}`)),
        30_000,
      );
      const fail = (error) => (clearTimeout(late), reject(error));
      child.once("error", fail);
      child.once("exit", () => fail(new Error(`The browser did not start: ${text.trim()}`)));
      child.stderr.on("data", (part) => {
        text += String(part);
        const found = /DevTools listening on (ws:\S+)/u.exec(text)?.[1];
        if (found) {
          clearTimeout(late);
          resolve(found);
        }
      });
    });
    const open = new WebSocket(address);
    socket = open;
    const waiting = new Map();
    const failed = new Promise((_, reject) => {
      const lost = () => reject(new Error("The connection to the browser broke off."));
      open.addEventListener("error", lost);
      open.addEventListener("close", lost);
    });
    failed.catch(() => {});
    open.addEventListener("message", (event) => {
      const answer = JSON.parse(String(event.data));
      if (answer.id !== undefined) waiting.get(answer.id)?.(answer);
    });
    await Promise.race([
      failed,
      new Promise((resolve) => open.addEventListener("open", resolve, { once: true })),
    ]);

    let count = 0;
    const session = {};
    const send = async (method, params = {}) => {
      const id = ++count;
      const answer = await Promise.race([
        failed,
        new Promise((resolve) => {
          waiting.set(id, resolve);
          open.send(JSON.stringify({ id, method, params, ...session }));
        }),
      ]);
      waiting.delete(id);
      if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
      return answer.result ?? {};
    };

    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    session.sessionId = (
      await send("Target.attachToTarget", { targetId, flatten: true })
    ).sessionId;
    await send("Emulation.setDeviceMetricsOverride", {
      ...SIZE,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const drawn = [];
    for (const page of pages) {
      // document.write runs the script of the page; then wait for its pictures and typefaces.
      await send("Runtime.evaluate", {
        awaitPromise: true,
        expression: `(async () => {
          document.open(); document.write(${JSON.stringify(page)}); document.close();
          await Promise.all([...document.images].map((image) => image.decode()));
          await document.fonts.ready;
        })()`,
      });
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      drawn.push(Buffer.from(String(data), "base64"));
    }
    return drawn;
  } finally {
    socket?.close();
    child.kill();
    await ended;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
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
  const drawn = await draw(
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
