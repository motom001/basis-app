/**
 * Gets what was recorded ready for the web space: checks each file, writes the list of the videos beside them and
 * puts them where upload.sh takes them from. It runs where the password is, so nothing of the app is run here.
 *
 *   node scripts/videos/feed.mjs <recorded> <target> <app> <version> [<list that is online>]
 */
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ID, LANGUAGES, readScript } from "./script.mjs";

/** Only these files go to the web space: no page and no script can get there this way. */
const FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:mp4|webp)$/u;
const number = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;

/**
 * The new list. A video that was not recorded this time keeps what is online, and one that is no longer in the
 * script leaves the list. `version` is that of the last complete run: as long as something is missing it stays
 * behind, so that the next week tries again.
 */
export function feedOf({ script, recorded, app, version, date, before }) {
  const old = new Map((before?.videos ?? []).map((video) => [video.id, video]));
  let complete = true;
  const videos = script.flatMap((video) => {
    const now = {
      id: video.id,
      area: video.area,
      device: video.device ?? "web",
      since: video.since,
    };
    if (video.manual) now.manual = { de: video.manual.de, en: video.manual.en };
    if (video.package)
      now.package = { id: video.package.id, de: video.package.de, en: video.package.en };
    for (const lang of LANGUAGES) {
      const made = recorded[video.id]?.[lang];
      if (!made) {
        complete = false;
        const last = old.get(video.id)?.[lang];
        if (last) now[lang] = last;
        continue;
      }
      const { title, short, text, tags, steps } = video[lang];
      const fits =
        [made.seconds, made.width, made.height].every(number) &&
        made.steps?.length === steps.length &&
        made.steps.every(number);
      if (!fits) throw new Error(`${video.id} (${lang}): the times do not fit the steps`);
      now[lang] = {
        ...{ title, short, text, tags, version, date },
        steps: steps.map((words, i) => [made.steps[i], words]),
        ...{ seconds: made.seconds, width: made.width, height: made.height },
        ...{ file: `${lang}/${video.id}.mp4`, picture: `${lang}/${video.id}.webp` },
      };
    }
    return LANGUAGES.some((lang) => now[lang]) ? [now] : [];
  });
  return { app, version: complete ? version : (before?.version ?? null), videos };
}

export function prepare({ from, to, app, version, date, before }) {
  if (!ID.test(app)) throw new Error(`No id of an app: ${app}`);
  const script = readScript(from);
  const recorded = JSON.parse(readFileSync(join(from, "recorded.json"), "utf8"));
  const feed = feedOf({ script, recorded, app, version, date, before });
  const media = join(to, "media", app);
  const list = join(to, "list", app);
  mkdirSync(list, { recursive: true });
  for (const lang of LANGUAGES) {
    mkdirSync(join(media, lang), { recursive: true });
    if (!existsSync(join(from, lang))) continue;
    for (const file of readdirSync(join(from, lang))) {
      const source = join(from, lang, file);
      if (!FILE.test(file) || !lstatSync(source).isFile())
        throw new Error(`This file does not belong on the web space: ${lang}/${file}`);
      copyFileSync(source, join(media, lang, file));
    }
  }
  for (const { id } of script)
    for (const lang of LANGUAGES)
      for (const end of recorded[id]?.[lang] ? ["mp4", "webp"] : [])
        if (!existsSync(join(media, lang, `${id}.${end}`)))
          throw new Error(`The file ${lang}/${id}.${end} is missing`);
  writeFileSync(join(list, "videos.json"), `${JSON.stringify(feed, null, 1)}\n`);
  return feed;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [from, to, app, version, online] = process.argv.slice(2);
  const before =
    online && existsSync(online) ? JSON.parse(readFileSync(online, "utf8")) : undefined;
  const date = new Date().toISOString().slice(0, 10);
  const feed = prepare({ from, to, app, version, date, before });
  console.log(
    `${app}: ${feed.videos.length} videos, complete up to ${feed.version ?? "no version yet"}`,
  );
}
