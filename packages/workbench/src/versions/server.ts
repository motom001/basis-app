/**
 * Versions, updates and components on the server (#67). From Ablago (motom001/dms), paths
 * server/src/system/system.ts and system.routen.ts (the "Technik" part).
 *
 * - `GET <api>/versions`: build, runtime, libraries, installed packages, components summary.
 * - `POST <api>/versions/check`: "Check for newer versions", only on button press.
 * - `GET <api>/versions/components`: every component with what needs it, once somebody opens the list.
 * - `GET <api>/versions/components.csv`: the component list as CSV.
 *
 * The app passes `rules` to `createWorkbenchServer` and calls `handle` behind the guard.
 */
import { existsSync, readFileSync } from "node:fs";
import { arch, platform } from "node:os";
import type { CountSource, Logger } from "../ports.js";
import { SILENT } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import { checkForUpdates, fetchJson, type FetchJson, type LatestVersion } from "./check.js";
import {
  compareVersions,
  componentsToCsv,
  summarise,
  type BuildInfo,
  type Component,
  type Comparison,
  type InstalledPackage,
  type RuntimeInfo,
  type VersionsAnswer,
} from "./versions.js";

export interface VersionsServerOptions {
  readonly build: BuildInfo;
  /** Libraries that matter for support, with their installed version (`installedVersion`). */
  readonly libraries?: Readonly<Record<string, string | null>>;
  /** Installed packages (#55). */
  readonly packages?: () => Promise<readonly InstalledPackage[]>;
  /** The component list of this build and of the previous version (from the build, e.g. a CSV in the image). */
  readonly components?: () => Promise<{
    readonly current: readonly Component[];
    readonly previous?: { readonly version: string; readonly components: readonly Component[] };
  } | null>;
  readonly runtime?: () => RuntimeInfo;
  readonly fetchJson?: FetchJson;
  /** Where the app's newest version comes from instead of GitHub releases, e.g. `registryLatestVersion`. */
  readonly latestVersion?: LatestVersion;
  readonly area?: string;
  readonly api?: string;
  readonly logger?: Logger;
}

export interface VersionsServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
}

const started = new Date().toISOString();

/** Version of an installed library from its package.json, without loading it. */
export function installedVersion(
  name: string,
  roots: readonly string[] = [process.cwd()],
): string | null {
  for (const root of roots) {
    const path = `${root}/node_modules/${name}/package.json`;
    if (!existsSync(path)) continue;
    try {
      return (JSON.parse(readFileSync(path, "utf8")) as { version?: string }).version ?? null;
    } catch {
      // try the next root
    }
  }
  return null;
}

/** The running Node.js, system and base image, from what the process sees. */
export function readRuntime(
  read: (path: string) => string | null = (p) => {
    try {
      return readFileSync(p, "utf8");
    } catch {
      return null;
    }
  },
): RuntimeInfo {
  const release = read("/etc/os-release");
  const pretty = release?.match(/^PRETTY_NAME="?([^"\n]*)"?/mu)?.[1] ?? null;
  const cgroup = read("/proc/1/cgroup") ?? "";
  return {
    node: process.version,
    platform: platform(),
    arch: arch(),
    container:
      read("/.dockerenv") !== null ||
      /docker|containerd|kubepods|libpod/u.test(cgroup) ||
      read("/run/.containerenv") !== null,
    baseImage: pretty,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    startedAt: started,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/**
 * For the navigation: a dot beside "Versions" while a newer version than `version` is out (e.g.
 * on the image's channel). Use the same `latestVersion` as the overview, so both say the same.
 */
export function newerVersionCounter(
  version: string,
  latestVersion: () => Promise<string | null>,
): CountSource {
  return async () => {
    const latest = await latestVersion();
    return { hint: latest !== null && compareVersions(latest, version) > 0 };
  };
}

export function createVersionsServer(options: VersionsServerOptions): VersionsServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const area = options.area ?? "versions";
  const path = `${api}/versions`;
  const logger = options.logger ?? SILENT;
  const runtime = options.runtime ?? (() => readRuntime());
  const get =
    options.fetchJson ??
    fetchJson(`${options.build.name} update check (${options.build.repository ?? "self-hosted"})`);

  async function components() {
    try {
      return (await options.components?.()) ?? null;
    } catch (error) {
      logger.warn(
        "Component list could not be read",
        { error: String(error) },
        "workbench.log.line.components-unread",
      );
      return null;
    }
  }

  async function answer(): Promise<VersionsAnswer> {
    const list = await components();
    return {
      build: options.build,
      runtime: runtime(),
      libraries: options.libraries ?? {},
      packages: (await options.packages?.()) ?? [],
      components: list ? summarise(list.current, list.previous) : null,
    };
  }

  return {
    rules: [rule("*", `${path}*`, area)],
    async handle(request) {
      const at = new URL(request.url).pathname;
      const method = request.method.toUpperCase();
      const reading = method === "GET" || method === "HEAD";
      if (at === path) {
        if (!reading) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
        return json(await answer());
      }
      if (at === `${path}/check`) {
        if (method !== "POST")
          return new Response(null, { status: 405, headers: { allow: "POST" } });
        const result: Comparison[] = await checkForUpdates(
          get,
          options.build,
          runtime(),
          options.libraries ?? {},
          new Date(),
          options.latestVersion,
        );
        logger.info(
          "Checked for newer versions",
          {
            newer: result
              .filter((c) => c.status === "newer" || c.status === "outdated")
              .map((c) => c.component)
              .join(", "),
          },
          "workbench.log.line.versions-checked",
        );
        return json(result);
      }
      if (at === `${path}/components`) {
        if (!reading) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
        const list = await components();
        return list ? json(list.current) : json({ error: "no-components" }, 404);
      }
      if (at === `${path}/components.csv`) {
        if (!reading) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
        const list = await components();
        if (!list) return json({ error: "no-components" }, 404);
        const name = `${options.build.name.toLowerCase().replace(/[^a-z0-9]+/gu, "-")}-${options.build.version}-components.csv`;
        return new Response(componentsToCsv(list.current), {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="${name}"`,
            "cache-control": "no-store",
          },
        });
      }
      return null;
    },
  };
}
