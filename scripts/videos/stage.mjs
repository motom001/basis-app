/**
 * What a script of an app works with (docs/guides/videos.md, "The script"): a browser that records, a pointer
 * people can follow, slow moves and the times of the steps.
 */
import { join } from "node:path";
import { chromium } from "playwright";

/**
 * What is recorded, in points and how many pixels each has; `line` is the height of the line with the step, in
 * pixels, which cut.mjs puts on top. On a computer both together are Full HD. The scale comes as an option of the
 * browser: only then does Playwright record in real pixels.
 */
const SIZES = {
  web: { width: 1536, height: 816, scale: 1.25, line: 60, letters: 24 },
  phone: { width: 390, height: 844, scale: 2, line: 112, letters: 30 },
};
/** So many points a second the pointer moves at most. */
const SPEED = 560;
const FRAMES = 30;

const POINTER = `(() => {
  const add = () => {
    if (document.getElementById("__pointer")) return;
    const p = document.createElement("div");
    p.id = "__pointer";
    p.setAttribute("aria-hidden", "true");
    p.style.cssText = "position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(240,120,30,.35);border:2px solid rgba(220,90,10,.9);box-sizing:border-box;pointer-events:none;transition:transform .12s;left:-50px;top:-50px";
    document.documentElement.append(p);
    addEventListener("mousemove", (e) => { p.style.left = e.clientX + "px"; p.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => { p.style.transform = "scale(.6)"; }, true);
    addEventListener("mouseup", () => { p.style.transform = ""; }, true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", add); else add();
})()`;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const LOCALE = { de: "de-DE", en: "en-GB" };

/** The browser for one language. The whole one, because only it writes date fields in that language. */
export function open(language, device = "web") {
  const { width, height, scale } = SIZES[device];
  const locale = LOCALE[language];
  return chromium.launch({
    channel: "chromium",
    // Only for trying it with a Chromium that is already there.
    executablePath: process.env.VIDEOS_BROWSER || undefined,
    env: { ...process.env, LANGUAGE: locale.replace("-", "_") },
    args: [
      `--lang=${locale}`,
      `--force-device-scale-factor=${scale}`,
      `--window-size=${width},${height + 200}`,
    ],
  });
}

/** One page to play in. With `record` (a folder) it is recorded there; `state` is a signed-in browser. */
export async function stage(browser, { base, language, device = "web", state, steps = 0, record }) {
  const { width, height, scale } = SIZES[device];
  const size = { width: width * scale, height: height * scale };
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width, height },
    hasTouch: device === "phone",
    locale: LOCALE[language],
    timezoneId: "Europe/Berlin",
    colorScheme: "light",
    ...(state ? { storageState: state } : {}),
    ...(record ? { recordVideo: { dir: record, size } } : {}),
  });
  await context.addInitScript(POINTER);
  const page = await context.newPage();
  const begin = Date.now();
  const times = [];
  let pointer = { x: width / 2, y: height / 2 };

  async function move(x, y) {
    const from = pointer;
    const way = Math.hypot(x - from.x, y - from.y);
    const moves = Math.max(8, Math.ceil((way / SPEED) * FRAMES));
    for (let i = 1; i <= moves; i++) {
      // Starts and stops gently.
      const part = 0.5 - Math.cos((Math.PI * i) / moves) / 2;
      await page.mouse.move(from.x + (x - from.x) * part, from.y + (y - from.y) * part);
      await wait(1000 / FRAMES);
    }
    pointer = { x, y };
  }

  async function scroll(points) {
    for (let left = Math.abs(points); left > 0; left -= 25) {
      await page.mouse.wheel(0, Math.sign(points) * Math.min(25, left));
      await wait(28);
    }
    await wait(400);
  }

  const boxOf = async (place) => {
    await place.waitFor({ state: "visible" });
    const box = await place.boundingBox();
    if (!box) throw new Error(`Nothing to be seen: ${place}`);
    return box;
  };

  async function to(place) {
    let box = await boxOf(place);
    if (box.y < 12 || box.y + box.height > height - 12) {
      // The wheel moves the column below the pointer, so go there first.
      await move(Math.min(width - 20, Math.max(20, box.x + box.width / 2)), height / 2);
      await scroll(box.y + box.height / 2 - height / 2);
      await place.scrollIntoViewIfNeeded();
      box = await boxOf(place);
    }
    await move(box.x + box.width / 2, box.y + box.height / 2);
    await wait(300);
  }

  const play = {
    page,
    base,
    language,
    /** The word of the language that is being recorded. */
    t: (de, en) => (language === "de" ? de : en),
    pause: wait,
    move: to,
    scroll,
    /** Begins step `n` (from 1); its sentence stands in videos.json. */
    async step(n) {
      if (n !== times.length + 1 || n > steps)
        throw new Error(`Step ${n} does not fit: ${times.length} of ${steps} were shown`);
      times.push((Date.now() - begin) / 1000);
      await wait(1400);
    },
    async click(place) {
      await to(place);
      await place.click();
      await wait(700);
    },
    async type(place, words) {
      await to(place);
      await place.click();
      await place.fill("");
      await place.pressSequentially(words, { delay: 90 });
      await wait(500);
    },
    async select(place, value) {
      await to(place);
      await place.selectOption(value);
      await wait(700);
    },
  };

  return {
    play,
    times,
    state: () => context.storageState(),
    picture: (file) => page.screenshot({ path: file }),
    /** Closes the page; the video is finished only then. */
    async close(file) {
      const video = page.video();
      await context.close();
      if (file && video) await video.saveAs(file);
      await video?.delete();
    },
  };
}

const safe = (text) => text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;");

/** The line above the page, one picture for each step. */
export async function lines(browser, { steps, device = "web", folder, id }) {
  const { width, scale, line, letters } = SIZES[device];
  const page = await browser.newPage({
    viewport: { width: width * scale, height: line },
    deviceScaleFactor: 1,
  });
  for (const [i, step] of steps.entries()) {
    await page.setContent(
      `<body style="margin:0;height:${line}px;display:flex;align-items:center;gap:18px;padding:0 30px;box-sizing:border-box;background:#1f3a5c;color:#fff;font:600 ${letters}px/1.25 system-ui,sans-serif"><span style="background:#f0a020;color:#1f3a5c;border-radius:99px;padding:4px 14px;font-size:.83em">${i + 1}</span><span id="step">${safe(step)}</span>`,
    );
    const high = await page.evaluate(() => document.getElementById("step").offsetHeight);
    if (high > line) throw new Error(`${id}: step ${i + 1} is too long for its line: ${step}`);
    await page.screenshot({ path: join(folder, `${id}-${i + 1}.png`) });
  }
  await page.close();
}
