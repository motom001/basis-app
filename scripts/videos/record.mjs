/**
 * Records the videos of an app (docs/guides/videos.md).
 *
 *   node scripts/videos/record.mjs <folder with videos.json> <target folder> [--build] [--only <id>]
 *
 * For each language the app starts anew from compose.yml, `prepare` of script.mjs sets it up without a recording, and
 * the videos follow one after the other. With --build the app is built from its sources instead of taking the image
 * of the release. VIDEOS_BASE names a running app instead, then nothing is started; only for writing a script.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { LANGUAGES, readScript } from "./script.mjs";
import { lines, open, stage } from "./stage.mjs";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args.splice(args.indexOf("--only"), 2)[1] : undefined;
const build = args.includes("--build");
const [folder, target] = args.filter((a) => a !== "--build").map((a) => resolve(a));
if (!folder || !target)
  throw new Error("Usage: record.mjs <folder> <target> [--build] [--only <id>]");

const PORT = process.env.VIDEOS_PORT ?? "8099";
const given = process.env.VIDEOS_BASE;
const base = given ?? `http://localhost:${PORT}`;

const videos = readScript(folder);
if (only && !videos.some((v) => v.id === only)) throw new Error(`There is no video ${only}`);
// A finished file is not recorded; cut.mjs takes it as it is. An app with such files only needs no script.
const played = videos.filter((video) => !video.de.file);
const { films, prepare } = played.length
  ? await import(pathToFileURL(join(folder, "script.mjs")))
  : {};
for (const { id } of played)
  if (typeof films?.[id] !== "function") throw new Error(`script.mjs: films["${id}"] is missing`);

function compose(...command) {
  if (given) return;
  const all = ["compose", "-p", "basis-videos", "-f", join(folder, "compose.yml"), ...command];
  const { status, error } = spawnSync("docker", all, {
    stdio: "inherit",
    env: { ...process.env, PORT },
  });
  if (error) throw error;
  if (status !== 0) throw new Error(`docker ${all.join(" ")} ended with ${status}`);
}

const words = (error) => (error instanceof Error ? error.message : String(error));
let failed = 0;

async function play(language) {
  const raw = join(target, "raw", language);
  mkdirSync(raw, { recursive: true });
  const browsers = new Map();
  const browserFor = async (device = "web") => {
    if (!browsers.has(device)) browsers.set(device, await open(language, device));
    return browsers.get(device);
  };
  try {
    const browser = await browserFor();
    const before = await stage(browser, { base, language });
    try {
      await prepare?.(before.play);
    } catch (error) {
      await before.picture(join(raw, "prepare-failed.png")).catch(() => {});
      throw new Error(`prepare: ${words(error)}`, { cause: error });
    }
    let state = await before.state();
    await before.close();
    for (const video of played) {
      const { id, device } = video;
      const { steps } = video[language];
      // One video may need what an earlier one did, so the earlier ones are played too, only without a recording.
      const record = !only || only === id ? raw : undefined;
      const browser = await browserFor(device);
      if (record) await lines(browser, { steps, device, folder: raw, id });
      const now = await stage(browser, {
        ...{ base, language, device, state, record },
        steps: steps.length,
      });
      try {
        await films[id](now.play);
        if (now.times.length !== steps.length)
          throw new Error(`${now.times.length} of ${steps.length} steps were shown`);
        // Time to see the result.
        await now.play.pause(2000);
      } catch (error) {
        await now.picture(join(raw, `${id}-failed.png`)).catch(() => {});
        await now.close();
        throw new Error(`${id}: ${words(error)}`, { cause: error });
      }
      state = await now.state();
      await now.close(record && join(raw, `${id}.webm`));
      if (record) writeFileSync(join(raw, `${id}.json`), JSON.stringify({ steps: now.times }));
      console.log(`${language}/${id}: recorded`);
      if (only === id) break;
    }
  } finally {
    for (const browser of browsers.values()) await browser.close();
  }
}

mkdirSync(join(target, "out"), { recursive: true });
copyFileSync(join(folder, "videos.json"), join(target, "out", "videos.json"));
for (const language of played.length ? LANGUAGES : []) {
  try {
    compose("up", "--detach", "--wait", "--wait-timeout", "300", ...(build ? ["--build"] : []));
    await play(language);
  } catch (error) {
    // The videos build on each other, so the rest of this language is left out. The other language starts anew.
    failed++;
    console.error(`::error title=Videos (${language})::${words(error).replaceAll("\n", "%0A")}`);
    try {
      compose("logs", "--tail", "100");
    } catch {
      // Nothing started, so there is no log.
    }
  } finally {
    compose("down", "--volumes");
  }
}
process.exitCode = failed ? 1 : 0;
