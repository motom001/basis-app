/**
 * Turns the raw recordings into videos: waiting is cut out, the line with the current step goes on top, and a
 * picture for the time before the start is made.
 *
 *   node scripts/videos/cut.mjs <folder> <folder with videos.json>
 *
 * Reads <folder>/raw/<language>/<id>.{webm,json} and <id>-<step>.png from record.mjs, writes <folder>/out/<language>/
 * <id>.mp4 and .webp, and <folder>/out/recorded.json with length, size and the beginning of each step. A finished file
 * of the app is only brought into the same form.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { LANGUAGES, readScript } from "./script.mjs";

/** A picture that stands still longer than WAIT seconds is waiting; KEEP seconds of it stay. */
export const WAIT = 6;
const KEEP = 3;
/** After a new step everything stays this long, so that its sentence can be read. */
const READ = 4.5;
/** The parts to leave out, from where the picture stands still and when the steps begin. */
export function cuts(still, steps) {
  return still.flatMap(([from, to]) => {
    // A step that begins while the picture stands still is not cut away: its own time to read counts.
    const edges = [from, ...steps.filter((s) => s > from && s < to), to];
    return edges.slice(0, -1).flatMap((start, i) => {
      const before = steps.filter((s) => s <= start).at(-1) ?? 0;
      const begin = Math.max(start + KEEP, before + READ);
      return edges[i + 1] - begin > 0.5 ? [[begin, edges[i + 1]]] : [];
    });
  });
}

/** A time of the recording as a time of the finished video. */
export function shorter(time, parts) {
  let gone = 0;
  for (const [from, to] of parts) {
    if (time >= to) gone += to - from;
    else if (time > from) return from - gone;
  }
  return time - gone;
}

function run(command, args) {
  const { status, stdout, stderr, error } = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  if (error) throw error;
  if (status !== 0) throw new Error(`${command}: ${stderr.slice(-2000)}`);
  return { stdout, stderr };
}

const lengthOf = (file) =>
  Number(
    run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])
      .stdout,
  );

function stillParts(file) {
  const filter = `freezedetect=n=0.002:d=${WAIT}`;
  const { stderr } = run("ffmpeg", ["-i", file, "-vf", filter, "-an", "-f", "null", "-"]);
  const all = (word) =>
    [...stderr.matchAll(new RegExp(`${word}: ([\\d.]+)`, "gu"))].map((m) => +m[1]);
  const ends = all("freeze_end");
  return all("freeze_start").map((from, i) => [from, ends[i] ?? lengthOf(file)]);
}

const round = (n) => Math.round(n * 10) / 10;

const sizeOf = (file) =>
  run("ffprobe", [
    ...["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height"],
    ...["-of", "csv=p=0", file],
  ])
    .stdout.trim()
    .split(",")
    .map(Number);

const MP4 = ["-c:v", "libx264", "-preset", "medium", "-crf", "24", "-pix_fmt", "yuv420p"];

/** The picture shown before the start, and what the list says about the video. */
function finish(out, id, steps) {
  const video = join(out, `${id}.mp4`);
  const seconds = lengthOf(video);
  // One second before the end the result is to be seen.
  run("ffmpeg", [
    ...[
      "-y",
      "-v",
      "error",
      "-ss",
      String(Math.max(0, seconds - 1)),
      "-i",
      video,
      "-frames:v",
      "1",
    ],
    ...["-vf", "scale='min(1280,iw)':-2", "-quality", "80", join(out, `${id}.webp`)],
  ]);
  const [width, height] = sizeOf(video);
  return { seconds: round(seconds), width, height, steps: steps.map(round) };
}

/** A finished file: at most Full HD and without what a camera writes into it, such as the place. */
async function take(folder, { file, times }, out, id) {
  let source = join(folder, file);
  if (file.startsWith("https://")) {
    const response = await fetch(file, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    source = join(out, `${id}.part`);
    writeFileSync(source, Buffer.from(await response.arrayBuffer()));
  }
  const fit = "scale='if(gt(iw,ih),min(1920,iw),min(1080,iw))':-2";
  run("ffmpeg", [
    ...[
      "-y",
      "-v",
      "error",
      "-i",
      source,
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-map_metadata",
      "-1",
    ],
    ...["-vf", fit, ...MP4, "-c:a", "aac", "-movflags", "+faststart", join(out, `${id}.mp4`)],
  ]);
  if (file.startsWith("https://")) rmSync(source);
  const last = times.at(-1);
  const made = finish(out, id, times);
  if (last >= made.seconds) throw new Error(`${id}: the last step begins after the end`);
  return made;
}

function make(raw, out, id) {
  const source = join(raw, `${id}.webm`);
  const { steps } = JSON.parse(readFileSync(join(raw, `${id}.json`), "utf8"));
  const parts = cuts(stillParts(source), steps);
  const begins = steps.map((s) => shorter(s, parts));
  const video = join(out, `${id}.mp4`);
  const keep = parts.length
    ? `select='not(${parts.map(([a, b]) => `between(t,${a},${b})`).join("+")})',setpts=N/25/TB,`
    : "";
  // The first line shows from the very beginning, each one until the next begins.
  const lines = begins.map((from, i) => {
    const until = begins[i + 1] ?? 1e6;
    return `[v${i}][${i + 1}:v]overlay=0:0:enable='gte(t,${i ? from : 0})*lt(t,${until})'[v${i + 1}]`;
  });
  const line = sizeOf(join(raw, `${id}-1.png`))[1];
  run("ffmpeg", [
    ...["-y", "-v", "error", "-i", source],
    ...steps.flatMap((_, i) => ["-i", join(raw, `${id}-${i + 1}.png`)]),
    "-filter_complex",
    [`[0:v]fps=25,${keep}pad=iw:ih+${line}:0:${line}[v0]`, ...lines].join(";"),
    ...["-map", `[v${steps.length}]`, "-an", ...MP4, "-movflags", "+faststart", video],
  ]);
  return finish(out, id, begins);
}

export async function cutAll(folder, app) {
  const recorded = {};
  let failed = 0;
  for (const lang of LANGUAGES) {
    const raw = join(folder, "raw", lang);
    const out = join(folder, "out", lang);
    mkdirSync(out, { recursive: true });
    for (const video of readScript(app)) {
      const { id } = video;
      const { file } = video[lang];
      // Without its times the recording was broken off or never begun.
      if (!file && !existsSync(join(raw, `${id}.json`))) continue;
      try {
        const made = file ? await take(app, video[lang], out, id) : make(raw, out, id);
        (recorded[id] ??= {})[lang] = made;
        console.log(`${lang}/${id}: ${made.seconds} s, ${made.width} × ${made.height}`);
      } catch (error) {
        failed++;
        for (const end of ["mp4", "webp", "part"])
          rmSync(join(out, `${id}.${end}`), { force: true });
        console.error(`::error title=Videos::${error.message.replaceAll("\n", "%0A")}`);
      }
    }
  }
  writeFileSync(join(folder, "out", "recorded.json"), `${JSON.stringify(recorded, null, 2)}\n`);
  return failed;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  process.exitCode = (await cutAll(process.argv[2], process.argv[3])) ? 1 : 0;
