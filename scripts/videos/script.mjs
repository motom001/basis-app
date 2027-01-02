/**
 * Reads and checks videos.json of an app (docs/guides/videos.md). What is wrong is said here, before an app is
 * started and a browser opened, and all of it at once.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const LANGUAGES = ["de", "en"];
export const AREAS = ["start", "use", "manage", "connect", "packages"];
/** Where the video plays. Only the first two are recorded here, the others come as finished files. */
export const DEVICES = ["web", "phone", "ios", "android", "home-assistant"];
export const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const VERSION = /^\d+\.\d+\.\d+$/u;
const text = (value) => typeof value === "string" && value.trim() !== "";
const texts = (value) => Array.isArray(value) && value.length > 0 && value.every(text);

/** Below the folder of videos.json, or a file at a release of the family. */
const fileFits = (file) =>
  text(file) &&
  file.endsWith(".mp4") &&
  (/^https:\/\/github\.com\/motom001\/[\w.-]+\/releases\/download\/[\w./-]+$/u.test(file) ||
    (/^[\w./-]+$/u.test(file) && !file.startsWith("/"))) &&
  !file.split("/").includes("..");

const ascending = (times) =>
  times.every((n, i) => Number.isFinite(n) && n >= 0 && (i === 0 || n > times[i - 1]));

function problemsOf(video, name) {
  const found = [];
  const say = (sentence) => found.push(`${name}: ${sentence}`);
  if (!text(video.id) || !ID.test(video.id)) say('"id" needs small letters, digits and hyphens');
  if (!AREAS.includes(video.area)) say(`"area" is one of ${AREAS.join(", ")}`);
  const device = video.device ?? "web";
  if (!DEVICES.includes(device)) say(`"device" is one of ${DEVICES.join(", ")}`);
  else if (DEVICES.indexOf(device) > 1 && !video.de?.file)
    say(`a video on "${device}" is not recorded here, so it needs "file" in each language`);
  if (!VERSION.test(video.since ?? "")) say('"since" needs a version such as 1.2.0');
  const from = video.package;
  if (from !== undefined && !(text(from?.id) && text(from.de) && text(from.en)))
    say('"package" needs "id", "de" and "en"');
  for (const lang of LANGUAGES) {
    const words = video[lang] ?? {};
    for (const field of ["title", "short", "text"])
      if (!text(words[field])) say(`"${lang}.${field}" is missing`);
    for (const field of ["tags", "steps"])
      if (!texts(words[field])) say(`"${lang}.${field}" needs at least one entry`);
    if (video.manual !== undefined && !String(video.manual?.[lang]).startsWith("https://"))
      say(`"manual.${lang}" needs an address with https://`);
    if (words.file === undefined) continue;
    if (!fileFits(words.file))
      say(`"${lang}.file" needs an .mp4 beside videos.json or at a release`);
    const { times } = words;
    if (!Array.isArray(times) || times.length !== words.steps?.length || !ascending(times))
      say(`"${lang}.times" needs the second each step begins at`);
  }
  if (!video.de?.file !== !video.en?.file) say('"file" is needed in both languages or in none');
  if (video.de?.steps?.length !== video.en?.steps?.length)
    say("German and English need the same number of steps");
  return found;
}

/** Everything that is wrong with the list, each as one sentence. */
export function problems(list) {
  if (!Array.isArray(list) || !list.length)
    return ["videos.json needs a list with at least one video"];
  const ids = list.map((video) => video?.id);
  return list.flatMap((video, at) => [
    ...problemsOf(video ?? {}, text(ids[at]) ? ids[at] : `Video ${at + 1}`),
    ...(ids.indexOf(ids[at]) === at ? [] : [`${ids[at]}: the id is there twice`]),
  ]);
}

export function readScript(folder) {
  const list = JSON.parse(readFileSync(join(folder, "videos.json"), "utf8"));
  const found = problems(list);
  if (found.length) throw new Error(`videos.json:\n  ${found.join("\n  ")}`);
  return list;
}
