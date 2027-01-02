/**
 * Finds the apps whose videos have to be made anew: those with a release newer than their videos.
 *
 *   node scripts/videos/plan.mjs [<id of an app>]
 *
 * With an id that app is taken even when nothing is new. Prints the list for the matrix of videos-publish.yml.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const CDN = "https://cdn.basis-app.de/videos/";

/** The newest release whose tag is `prefix` and a version. */
export function newest(releases, prefix = "v") {
  const fitting = releases.flatMap(({ tag_name: tag, draft, prerelease }) => {
    const version = tag.startsWith(prefix) ? tag.slice(prefix.length) : "";
    return !draft && !prerelease && /^\d+\.\d+\.\d+$/u.test(version) ? [{ tag, version }] : [];
  });
  const parts = ({ version }) => version.split(".").map(Number);
  return fitting.sort((a, b) => {
    const [x, y] = [parts(a), parts(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  })[0];
}

/** `get(address)` gives the parsed answer, or undefined when there is nothing; everything else it throws. */
export async function plan({ apps, get, only, say = () => {} }) {
  if (only && !apps.some((app) => app.id === only && !app.online))
    throw new Error(`There is no app ${only}`);
  const due = [];
  for (const { id, repository, tag, folder = "docs/videos", online: own } of apps) {
    // An app with `online` records for itself; its videos are only shown (site/ablago.mjs).
    if (own || (only && id !== only)) continue;
    const api = `https://api.github.com/repos/${repository}`;
    const release = newest((await get(`${api}/releases?per_page=100`)) ?? [], tag);
    if (!release) {
      say(`${id}: no release yet`);
      continue;
    }
    if (
      !(await get(`${api}/contents/${folder}/videos.json?ref=${encodeURIComponent(release.tag)}`))
    ) {
      say(`${id}: ${release.tag} has no videos`);
      continue;
    }
    const online = await get(`${CDN}${id}/videos.json`);
    if (!only && online?.version === release.version) {
      say(`${id}: the videos are those of ${release.version}`);
      continue;
    }
    say(`${id}: ${online?.version ?? "nothing"} is online, ${release.version} is out`);
    due.push({ id, repository, folder, tag: release.tag, version: release.version });
  }
  return due;
}

async function get(address) {
  const own = address.startsWith("https://api.github.com/") && process.env.GH_TOKEN;
  const response = await fetch(address, {
    headers: own ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {},
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${address}: ${response.status}`);
  return response.json();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const apps = JSON.parse(readFileSync(new URL("apps.json", import.meta.url), "utf8"));
  const due = await plan({ apps, get, only: process.argv[2], say: (line) => console.error(line) });
  console.log(JSON.stringify(due));
}
