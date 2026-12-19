/**
 * "Check for newer versions", only on button press (#67). From Ablago (motom001/dms), path
 * server/src/system/system.ts (`versionsabgleich`): the app against its releases on GitHub, Node.js
 * and the base image against endoflife.date, libraries against npm. An error is one line's
 * "unknown", never the whole check.
 */
import { compareVersions, type BuildInfo, type Comparison, type RuntimeInfo } from "./versions.js";

/**
 * The web page of the app's image, for the link on its line: an image name such as
 * "ghcr.io/owner/name" is no address, and as a link it would lead into the app itself.
 * GitHub's registry shows the package under the repository; other registries are tried as https.
 */
export function imagePage(image: string | undefined, repository?: string): string {
  // Without digest (`@sha256:…`) and tag (`:next`); a registry port (`host:5000/…`) stays.
  const plain = image?.split("@")[0] ?? "";
  const slash = plain.lastIndexOf("/");
  const colon = plain.lastIndexOf(":");
  const name = colon > slash ? plain.slice(0, colon) : plain;
  if (!name) return repository ? `https://github.com/${repository}` : "";
  const ghcr = /^ghcr\.io\/([^/]+)\/(.+)$/u.exec(name);
  if (ghcr) {
    const [, owner = "", path = ""] = ghcr;
    const repo = repository ?? `${owner}/${path.split("/")[0] ?? ""}`;
    return `https://github.com/${repo}/pkgs/container/${encodeURIComponent(path)}`;
  }
  return `https://${name}`;
}

/** The newest version of the app on its channel, or null when none is known. */
export type LatestVersion = () => Promise<string | null>;

/** Reads JSON from a URL; tests pass a fake. */
export type FetchJson = (url: string) => Promise<unknown>;

export const fetchJson =
  (userAgent: string, ms = 8000): FetchJson =>
  async (url) => {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(ms),
      headers: { accept: "application/json", "user-agent": userAgent },
    });
    if (!response.ok) throw new Error(`${String(response.status)} ${response.statusText}`.trim());
    return response.json();
  };

interface Cycle {
  readonly cycle: string;
  readonly latest: string;
  readonly eol: string | boolean;
  readonly lts?: string | boolean;
}

const failed = (error: unknown) => ({
  key: "workbench.versions.note.failed",
  values: { message: error instanceof Error ? error.message : String(error) },
});

/** A runtime (nodejs, alpine, debian …) against endoflife.date. */
export async function checkCycle(
  get: FetchJson,
  product: string,
  label: string,
  installed: string | null,
  group: Comparison["group"],
  now = new Date(),
): Promise<Comparison> {
  const source = `https://endoflife.date/api/${product}.json`;
  const base = { component: product, label, installed, source, group };
  if (!installed) return { ...base, latest: null, status: "unknown" };
  try {
    const list = (await get(source)) as Cycle[];
    const fits = list.find((c) => installed === c.cycle || installed.startsWith(`${c.cycle}.`));
    const newest = product === "nodejs" ? (list.find((c) => c.lts) ?? list[0]) : list[0];
    if (!fits)
      return {
        ...base,
        latest: newest?.latest ?? null,
        status: "unknown",
        note: { key: "workbench.versions.note.not-listed" },
      };
    let status: Comparison["status"] =
      compareVersions(fits.latest, installed) > 0 ? "newer" : "current";
    let note: Comparison["note"];
    if (typeof fits.eol === "string" && Date.parse(fits.eol) < now.getTime()) {
      status = "outdated";
      note = { key: "workbench.versions.note.ended", values: { date: fits.eol } };
    } else if (newest && newest.cycle !== fits.cycle)
      note = {
        key: "workbench.versions.note.newest-cycle",
        values: { cycle: newest.cycle, latest: newest.latest },
      };
    else if (typeof fits.eol === "string")
      note = { key: "workbench.versions.note.supported-until", values: { date: fits.eol } };
    return { ...base, latest: fits.latest, status, ...(note ? { note } : {}) };
  } catch (error) {
    return { ...base, latest: null, status: "unknown", note: failed(error) };
  }
}

/** A library against the npm registry. */
export async function checkNpm(
  get: FetchJson,
  name: string,
  installed: string | null,
): Promise<Comparison> {
  const source = `https://registry.npmjs.org/${encodeURIComponent(name)}/latest`;
  const base = { component: name, label: name, installed, source, group: "app" as const };
  try {
    const { version } = (await get(source)) as { version: string };
    const status = !installed
      ? "unknown"
      : compareVersions(version, installed) > 0
        ? "newer"
        : "current";
    return { ...base, latest: version, status };
  } catch (error) {
    return { ...base, latest: null, status: "unknown", note: failed(error) };
  }
}

/**
 * The app against its latest release on GitHub (the stable one, "Latest"). Releases in between
 * are counted; a build above the latest release (`:main`, `:next`) is "current".
 */
export async function checkApp(
  get: FetchJson,
  build: BuildInfo,
  latestVersion?: LatestVersion,
): Promise<Comparison> {
  const repo = build.repository;
  const installed =
    build.commit && !build.version.includes("+")
      ? `${build.version} (${build.commit.slice(0, 7)})`
      : build.version;
  const base = { component: "app", label: build.name, installed, group: "self" as const };
  // The app knows where its versions are (e.g. its image on its channel, `registryLatestVersion`).
  if (latestVersion) {
    const source = imagePage(build.image, repo);
    try {
      const latest = await latestVersion();
      if (!latest)
        return {
          ...base,
          latest: null,
          status: "unknown",
          source,
          note: { key: "workbench.versions.note.no-release" },
        };
      return {
        ...base,
        latest,
        status: compareVersions(latest, build.version) > 0 ? "newer" : "current",
        source,
      };
    } catch (error) {
      return { ...base, latest: null, status: "unknown", source, note: failed(error) };
    }
  }
  if (!repo)
    return {
      ...base,
      latest: null,
      status: "unknown",
      source: "",
      note: { key: "workbench.versions.note.no-repository" },
    };
  const source = `https://api.github.com/repos/${repo}/releases/latest`;
  try {
    const release = (await get(source)) as {
      tag_name?: string;
      published_at?: string;
      html_url?: string;
    };
    const version = (release.tag_name ?? "").replace(/^v/u, "");
    if (!/^\d+\.\d+/u.test(version))
      return {
        ...base,
        latest: null,
        status: "unknown",
        source,
        note: { key: "workbench.versions.note.no-release" },
      };
    const newer = compareVersions(version, build.version) > 0;
    let note: Comparison["note"];
    if (newer) {
      try {
        const all = (await get(`https://api.github.com/repos/${repo}/releases?per_page=100`)) as {
          tag_name?: string;
          draft?: boolean;
          prerelease?: boolean;
        }[];
        const between = all
          .filter((r) => !r.draft && !r.prerelease)
          .map((r) => (r.tag_name ?? "").replace(/^v/u, ""))
          .filter(
            (v) =>
              /^\d+\.\d+/u.test(v) &&
              compareVersions(v, build.version) > 0 &&
              compareVersions(v, version) <= 0,
          );
        note = {
          key: "workbench.versions.note.releases-between",
          values: { count: Math.max(1, between.length), version },
        };
      } catch {
        note = { key: "workbench.versions.note.releases-between", values: { count: 1, version } };
      }
    }
    return {
      ...base,
      latest: version,
      status: newer ? "newer" : "current",
      source: release.html_url ?? `https://github.com/${repo}/releases/latest`,
      ...(note ? { note } : {}),
    };
  } catch (error) {
    return { ...base, latest: null, status: "unknown", source, note: failed(error) };
  }
}

/** endoflife.date product and cycle of a base image name such as "Alpine Linux v3.22" or "Debian GNU/Linux 13". */
export function baseImageCycle(name: string | null): { product: string; version: string } | null {
  if (!name) return null;
  const alpine = versionAfter(name, "alpine", /^\D*(\d+\.\d+(?:\.\d+)?)/u);
  if (alpine) return { product: "alpine-linux", version: alpine };
  const debian = versionAfter(name, "debian", /^\D*(\d+(?:\.\d+)?)/u);
  if (debian) return { product: "debian", version: debian };
  const ubuntu = versionAfter(name, "ubuntu", /^\D*(\d+\.\d+)/u);
  if (ubuntu) return { product: "ubuntu", version: ubuntu };
  return null;
}

/**
 * The version after the first `word` (any case) in `name`. The word is found by position and the pattern anchored
 * behind it: an unanchored /alpine\D*(\d+)/ took quadratic time on a name with the word many times over.
 */
function versionAfter(name: string, word: string, pattern: RegExp): string | null {
  const at = name.toLowerCase().indexOf(word);
  return at < 0 ? null : (pattern.exec(name.slice(at + word.length))?.[1] ?? null);
}

/** Every component at once; each line on its own. */
export async function checkForUpdates(
  get: FetchJson,
  build: BuildInfo,
  runtime: RuntimeInfo,
  libraries: Readonly<Record<string, string | null>>,
  now = new Date(),
  latestVersion?: LatestVersion,
): Promise<Comparison[]> {
  const base = baseImageCycle(runtime.baseImage);
  return Promise.all([
    checkApp(get, build, latestVersion),
    checkCycle(get, "nodejs", "Node.js", runtime.node.replace(/^v/u, ""), "app", now),
    ...(base
      ? [checkCycle(get, base.product, runtime.baseImage ?? base.product, base.version, "app", now)]
      : []),
    ...Object.entries(libraries).map(([name, version]) => checkNpm(get, name, version)),
  ]);
}
