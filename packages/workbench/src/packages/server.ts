/**
 * The Workbench pages of the packages on the server (#54 to #58). After Ablago (motom001/dms),
 * paths server/src/pakete/routen.ts and server/src/werkbank/pakete*.ts, on the package manager of
 * `@basis-app/packages`: this file only turns its calls into routes, every check stays there.
 *
 * All under `<api>/packages`, bound to the area "packages":
 * - `GET  /packages`: installed packages, the notice of the daily search, its setting, code states.
 * - `POST /packages/catalogues` `{ all }`: "Fetch catalogue", only on button press (#54), with the newer versions of
 *   installed packages it found (`updates`).
 * - `GET|POST|PATCH|DELETE /packages/sources`, `POST /packages/sources/key`: further catalogues.
 * - `GET  /packages/history`: installed, updated, removed, by whom (#55).
 * - `GET  /packages/item/<id>`: one package with its history, its code state and its stored data.
 * - `GET  /packages/item/<id>/usage?days=7`: how much its code ran (#177): 1, 7 or 30 days.
 * - `GET|PUT|DELETE /packages/item/<id>/settings`: its settings (#176), `{values}` to save; secrets only as "set";
 *   DELETE forgets them with their secrets (#315), the way to remove the only connection of a package.
 * - `GET|PUT|DELETE /packages/item/<id>/settings/certificate/<key>`: the certificate of a saved HTTPS service
 *   address (#193), `{fingerprint}` to trust exactly that one, DELETE to trust none again.
 * - `POST /packages/item/<id>/settings/lookup/<key>` `{values}`: what the setting may hold, asked of the package with
 *   the values as they stand in the form (#805); for a connection under `…/instances/<instance>/settings/lookup/<key>`
 * - `POST /packages/item/<id>/settings/pairing` `{address}`: looks at a device that pairs by a button (#563);
 *   `PUT` `{address, fingerprint, confirmed?, values?}` fetches its key and saves it, or answers `waiting`.
 * - `GET /packages/certificates`: the trusted certificates (#277) and where they count; `DELETE
 *   /packages/certificates/<fingerprint>` stops trusting one, at every address.
 * - `POST /packages/item/<id>/test`: tries it on a sample file `{name, type, data (base64), settings}` (#178), read-only.
 * - `POST /packages/plan` `{ kind: "install", requests } | { kind: "remove", ids } |
 *   { kind: "updates", ids? }`, `POST /packages/plan/upload` (the file as body): the preview.
 * - `POST /packages/run` `{ plan, origin?, rights?, publisher?, keepData? }`: runs a preview.
 * - `POST /packages/updates/search`, `PUT /packages/updates/daily` `{ daily }` (#56).
 * - `POST /packages/item/<id>/action` `{ action, data? }`, `DELETE /packages/item/<id>/data` (#58).
 * - `POST /packages/item/<id>/switch-on`, `POST /packages/item/<id>/instances/<i>/switch-on`: switches a connection
 *   on again that switched itself off after its device refused it again and again (#325).
 * - `POST /packages/item/<id>/disable|enable`, `POST /packages/item/<id>/instances/<i>/disable|enable`: a person
 *   disables a connection for a while and enables it again (#653); its settings and rights stay.
 * - `POST /packages/item/<id>/check`, `POST /packages/item/<id>/instances/<i>/check`: tests the connection with
 *   the saved settings (its first read tool without input), answers `ConnectionCheck`.
 * - `GET|PUT /packages/item/<id>/users`: who is connected to a package of users' own connections (#396), and the
 *   hosts users may enter in the home network; `{ homeHosts }` to set them.
 * - `GET  /packages/instances`: the packages that connect to something (several instances or settings), with their
 *   instances and `many` (ADR 0004).
 * - `POST /packages/item/<id>/instances` `{ name }`: adds one; `PATCH|DELETE /packages/item/<id>/instances/<i>`
 *   `{ name }` renames or removes it; `GET|PUT|DELETE /packages/item/<id>/instances/<i>/settings` and its
 *   `/certificate/<key>` work as those of the package.
 *
 * The bundle file of #57 comes through the same upload as a single package: the manager tells
 * them apart.
 */
import type {
  InstalledPackage,
  Actor,
  Catalogues,
  ConnectionCheck,
  PackageManager,
  PackageRunner,
  PackageUpdates,
  Store,
  SuggestionHint,
  SuggestionReason,
} from "@basis-app/packages";
import type { OverviewNotice, OverviewSuggestion, Text } from "../overview.js";
import type { Logger, OverviewSource } from "../ports.js";
import { SILENT } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import type {
  InstancesAnswer,
  PackageItemAnswer,
  PackageUsersAnswer,
  PackagesAnswer,
  StoredDataEntry,
} from "./packages.js";
import { connectionEntry } from "./connections.js";
import { connectionState } from "./packages.js";

/** Store key of a package's key-value data (same as `dataKey` of `@basis-app/packages`). */
const dataKey = (id: string) => `packages.data.${id}`;
/** Same as `needsSettings` of `@basis-app/packages` (#657): a required setting without a default. */
const needsSettings = (p: InstalledPackage) =>
  (p.code?.settings ?? p.settings ?? []).some(
    (f) => f.required && (f.default === undefined || f.default === ""),
  );
const PACKAGE_ID = /^[a-z][a-z0-9_]{1,39}(?:\.[a-z][a-z0-9_]{0,19})?$/u;
/** Largest upload: a bundle file holds up to two archives' worth (256 MB). */
export const UPLOAD_MAX = 256 * 1024 * 1024;
const PREVIEW_CHARS = 200;

export interface PackagesServerOptions {
  readonly manager: Pick<
    PackageManager,
    "installed" | "history" | "planInstall" | "planUpload" | "planRemove" | "run"
  > &
    Partial<
      Pick<
        PackageManager,
        | "settings"
        | "saveSettings"
        | "clearSettings"
        | "readme"
        | "speaking"
        | "certificate"
        | "pinCertificate"
        | "pairingDevice"
        | "pair"
        | "trustedCertificates"
        | "untrustCertificate"
        | "instances"
        | "addInstance"
        | "renameInstance"
        | "removeInstance"
        | "enableInstance"
        | "newerIn"
        | "connectedUsers"
        | "homeHosts"
        | "setHomeHosts"
      >
    >;
  readonly catalogues: Pick<
    Catalogues,
    "sources" | "addSource" | "confirmSourceKey" | "switchSource" | "removeSource" | "fetchAll"
  > &
    /** Packages of the official catalogue last fetched that may fit; with it the overview suggests them (#311). */
    Partial<Pick<Catalogues, "suggest">>;
  /**
   * What the app knows of where it runs (#311), e.g. a system it found: packages that may fit, and why (a text of
   * the person's language). The overview names them first, before packages that go well with installed ones.
   */
  readonly hints?: (request: Request) => Promise<readonly SuggestionHint<Text>[]>;
  /** "Search for new versions" and "Update all" (#56); without it those buttons stay away. */
  readonly updates?: Pick<
    PackageUpdates,
    "settings" | "setDaily" | "search" | "planAll" | "notice"
  >;
  /**
   * The runner of package code (#58); without it no code states and no actions. It knows packages with code alone.
   * An app that calls others itself (a passed-through MCP server, a file storage) hands in their calls and tests by
   * wrapping it: `states()` with a state for each of them, its `history` with a line per call, and
   * `checkConnection` for the test. Otherwise their connections stay marked as open.
   */
  readonly runner?: Pick<PackageRunner, "states" | "action"> &
    Partial<
      Pick<
        PackageRunner,
        "usage" | "tryOut" | "checkConnection" | "lookUp" | "switchedOff" | "switchOn"
      >
    >;
  /** The store the runner keeps the packages' data in (#58), to show and clear it. */
  readonly store?: Store;
  /** Who acts, for the history and the log. */
  readonly actor: (request: Request) => Promise<Actor>;
  /** The name of a person by id, for the people connected to a package (#396); without it only ids. */
  readonly personName?: (id: string) => Promise<string | null>;
  /**
   * The language to answer in (#261): previews, problems and results of the manager. Pass the Workbench's
   * `language(request)`; without it, the first language of the browser (Accept-Language).
   */
  readonly language?: (request: Request) => Promise<string> | string;
  readonly area?: string;
  /** Area of the connections, for their notices; default "connections". */
  readonly connectionsArea?: string;
  /** Where that area opens, for the buttons of the notices; default `/workbench/<connectionsArea>`. */
  readonly connectionsHref?: string;
  readonly api?: string;
  /** Largest upload in bytes; default `UPLOAD_MAX`. */
  readonly uploadMax?: number;
  readonly logger?: Logger;
}

export interface PackagesServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
  /** Packages with a newer version from the daily search, for the navigation count. */
  counter(): Promise<number>;
  /** Installed packages, for the count beside "Packages". */
  installedCounter(): Promise<number>;
  /** Connections as the area "Connections" lists them, for the count beside it. */
  connectionsCounter(): Promise<number>;
  /**
   * For `overview` of the Workbench server (#311): packages of the official catalogue that may fit, from what the
   * app hints and what goes well with the installed packages. Nothing is fetched: without a fetched catalogue there
   * are none.
   */
  readonly overview: OverviewSource;
  /**
   * For `overview` of the Workbench server, in an app with the area "Connections": a notice per connection that
   * switched itself off (red) or whose last call failed (yellow), with a button that opens it. One that a person
   * disabled, or that is still being set up, gives none.
   */
  readonly connectionsOverview: OverviewSource;
}

/** The overview shows at most this much of why a call failed; the connection's page has the whole. */
const ERROR_SHOWN = 200;

/** How many suggestions the packages offer the overview; it shows the first ones nobody put away. */
const SUGGESTIONS_OFFERED = 12;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const problem = (error: string, status = 422, details?: Record<string, unknown>) =>
  json({ error, ...(details ? { details } : {}) }, status);
const notAllowed = (allow: string) => new Response(null, { status: 405, headers: { allow } });

/** A `PackageError` of the manager (translated message, status, details) or anything else. */
function failed(error: unknown, logger: Logger): Response {
  const e = error as { name?: string; status?: unknown; message?: string; details?: unknown };
  if (e?.name === "PackageError" && typeof e.status === "number")
    return problem(
      e.message ?? "",
      e.status,
      e.details && typeof e.details === "object"
        ? (e.details as Record<string, unknown>)
        : undefined,
    );
  logger.error(
    "Package step failed",
    { error: String(error) },
    "workbench.log.line.package-failed",
  );
  return problem("internal", 500);
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json();
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Reads the body up to `max` bytes; `null` when it is larger. */
async function bytesUpTo(request: Request, max: number): Promise<Uint8Array | null> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > max) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return all;
}

const strings = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;

/** What a person sees of a stored value: text when it is text, else its size only. */
function storedEntry(key: string, base64: string): StoredDataEntry {
  const raw = Buffer.from(base64, "base64");
  const text = raw.toString("utf8");
  // oxlint-disable-next-line no-control-regex -- control characters mark a file as binary
  const readable = !text.includes("�") && !/[\u0000-\u0008\u000E-\u001F]/u.test(text);
  return {
    key,
    size: raw.byteLength,
    preview: readable
      ? text.length > PREVIEW_CHARS
        ? `${text.slice(0, PREVIEW_CHARS)} …`
        : text
      : null,
  };
}

/** Periods of the usage card (#177), in days. */
export const USAGE_DAYS: readonly number[] = [1, 7, 30];
/** Largest sample file for a test (#178), as the runner allows. */
export const TEST_MAX = 32 * 1048576;

const browserLanguage = (request: Request) =>
  request.headers.get("accept-language")?.split(",")[0]?.split(";")[0]?.trim() || "en";

export function createPackagesServer(options: PackagesServerOptions): PackagesServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const area = options.area ?? "packages";
  const connectionsArea = options.connectionsArea ?? "connections";
  const connectionsHref = (options.connectionsHref ?? `/workbench/${connectionsArea}`).replace(
    /\/$/u,
    "",
  );
  const path = `${api}/packages`;
  const logger = options.logger ?? SILENT;
  const uploadMax = options.uploadMax ?? UPLOAD_MAX;
  const { manager, catalogues, updates, runner, store } = options;

  const states = () =>
    (runner?.states() ?? []).map(({ history: _history, ...state }) => ({ ...state }));

  /** The instances of a package, each with its mark: settings complete, and how its last call went. */
  async function marked(id: string, many: boolean) {
    const lines = runner?.states().find((x) => x.id === id)?.history ?? [];
    const off = runner?.switchedOff?.(id) ?? [];
    const out: InstancesAnswer["packages"][number]["instances"][number][] = [];
    for (const i of await (manager.instances?.(id) ?? [])) {
      // Disabled by a person (#653): on purpose, so nothing else about it matters now.
      if (i.disabled) {
        out.push({
          ...i,
          state: { kind: "disabled", reason: "disabled", at: i.disabled.at, by: i.disabled.by },
        });
        continue;
      }
      // Switched off after refusals (#325): that says more than the last call.
      const o = off.find((x) => (x.instance ?? "") === (many ? i.id : ""));
      if (o) {
        out.push({
          ...i,
          state: {
            kind: "off",
            reason: "off",
            at: o.at,
            refused: { host: o.host, status: o.status, count: o.count },
          },
        });
        continue;
      }
      const settings = manager.settings
        ? await manager.settings(id, many ? i.id : undefined).catch(() => null)
        : null;
      out.push({ ...i, state: connectionState(settings, lines, many ? i.id : undefined) });
    }
    return out;
  }

  /**
   * Every package that connects to something, with its connections (the area "Connections"). With `withState`
   * each connection carries its mark, for the list.
   */
  async function connections(withState = false): Promise<InstancesAnswer["packages"][number][]> {
    const out: InstancesAnswer["packages"][number][] = [];
    if (!manager.instances) return out;
    for (const p of await manager.installed()) {
      // Connections of users (#396) are theirs: the admin sees them on the package's page, never their settings.
      if (p.code?.instances === "user") continue;
      const many = p.code?.instances === "many" || p.instances === "many";
      // One connection too: the package's settings say how to reach something.
      if (!many && !(p.code?.settings ?? p.settings ?? []).length) continue;
      const instances = withState ? await marked(p.id, many) : await manager.instances(p.id);
      out.push({
        id: p.id,
        name: p.name,
        ...(p.de ? { de: p.de } : {}),
        many,
        ...(needsSettings(p) ? { needsSettings: true } : {}),
        instances,
      });
    }
    return out;
  }

  /** Who is connected to a package of users' own connections (#396), with names, and the allowed home hosts. */
  async function packageUsers(id: string): Promise<PackageUsersAnswer> {
    const connected = await manager.connectedUsers!(id);
    return {
      connected: await Promise.all(
        connected.map(async (c) => ({
          user: c.user,
          name: (await options.personName?.(c.user)) ?? null,
          since: c.since,
          saved: c.saved,
        })),
      ),
      homeHosts: await manager.homeHosts!(id),
    };
  }

  async function overview(): Promise<PackagesAnswer> {
    return {
      installed: await manager.installed(),
      updates: updates ? await updates.notice() : null,
      settings: updates ? await updates.settings() : null,
      states: states(),
      canUpdate: updates !== undefined,
      canRun: runner !== undefined,
    };
  }

  async function item(id: string): Promise<PackageItemAnswer> {
    const installed = (await manager.installed()).find((p) => p.id === id) ?? null;
    const state = runner?.states().find((s) => s.id === id) ?? null;
    const raw = store ? ((await store.get<Record<string, string>>(dataKey(id))) ?? {}) : {};
    return {
      installed,
      history: await manager.history(id),
      state,
      readme: manager.readme ? await manager.readme(id) : null,
      data: Object.entries(raw)
        .map(([key, value]) => storedEntry(key, value))
        .sort((a, b) => a.key.localeCompare(b.key)),
    };
  }

  async function plan(request: Request, by: Actor): Promise<Response> {
    const b = await body(request);
    if (!b) return problem("body");
    if (b.kind === "install") {
      if (!Array.isArray(b.requests)) return problem("requests");
      const requests = b.requests.flatMap((r: unknown) => {
        const x = r as Record<string, unknown>;
        if (!x || typeof x.id !== "string") return [];
        return [
          {
            id: x.id,
            ...(typeof x.version === "string" ? { version: x.version } : {}),
            ...(typeof x.source === "string" ? { source: x.source } : {}),
          },
        ];
      });
      return json(await manager.planInstall(requests, by));
    }
    if (b.kind === "remove") {
      const ids = strings(b.ids);
      if (!ids) return problem("ids");
      return json(await manager.planRemove(ids, by));
    }
    if (b.kind === "updates") {
      const ids = b.ids === undefined ? undefined : strings(b.ids);
      if (ids === null) return problem("ids");
      if (updates) return json(await updates.planAll(by, ids));
      // Without the search for new versions: the newer versions of the catalogues, fetched again for the preview.
      if (!manager.newerIn) return problem("no-updates", 404);
      const { catalogues: got } = await catalogues.fetchAll(true);
      const chosen = (await manager.newerIn(got)).filter((u) => !ids || ids.includes(u.id));
      return json(
        await manager.planInstall(
          chosen.map((u) => ({ id: u.id, version: u.available, source: u.source })),
          by,
        ),
      );
    }
    return problem("kind");
  }

  async function sources(request: Request, method: string, by: Actor): Promise<Response> {
    if (method === "GET") return json(await catalogues.sources());
    const b = method === "DELETE" ? null : await body(request);
    if (method === "POST") return json(await catalogues.addSource(b ?? {}, by));
    if (method === "PATCH") return json(await catalogues.switchSource(b ?? {}, by));
    if (method === "DELETE") {
      const url = new URL(request.url).searchParams.get("url");
      if (!url) return problem("url");
      return json(await catalogues.removeSource(url, by));
    }
    return notAllowed("GET, POST, PATCH, DELETE");
  }

  async function route(request: Request, at: string, method: string): Promise<Response | null> {
    const by = () => options.actor(request);
    // Switches a connection on again after it was switched off for refusals (#325).
    const switchOn = async (id: string, instance?: string): Promise<Response> => {
      if (method !== "POST") return notAllowed("POST");
      if (!runner?.switchOn) return problem("no-runner", 404);
      await runner.switchOn(id, instance);
      return json({ ok: true });
    };
    // Disables a connection for a while, or enables it again (#653).
    const enable = async (id: string, enabled: boolean, instance = "default") => {
      if (method !== "POST") return notAllowed("POST");
      if (!manager.enableInstance) return problem("no-instances", 404);
      return json(await manager.enableInstance(id, instance, enabled, await by()));
    };
    // "Test connection": the first read tool of the package, with the saved settings; logged.
    const check = async (id: string, instance?: string) => {
      if (method !== "POST") return notAllowed("POST");
      if (!runner?.checkConnection) return problem("no-runner", 404);
      // Disabled by a person (#653): a test reaches the device no more than any call, also where the app tests
      // a package without code itself.
      const own = (await manager.instances?.(id).catch(() => []))?.find(
        (i) => i.id === (instance ?? "default"),
      );
      if (own?.disabled)
        return json({
          ok: false,
          ms: 0,
          tool: "",
          error: "the connection is disabled; enable it to test it",
        } satisfies ConnectionCheck);
      const actor = await by();
      const result = await runner.checkConnection(id, instance);
      logger.info(
        "Package connection tested",
        {
          package: id,
          ...(instance ? { instance } : {}),
          by: actor.name ?? actor.id,
          ok: result.ok,
        },
        "workbench.log.line.package-connection-tested",
      );
      return json(result);
    };
    // What a setting may hold (#805), asked of the package with the values of the form; they are never logged.
    const lookUp = async (id: string, key: string, instance?: string): Promise<Response> => {
      if (method !== "POST") return notAllowed("POST");
      if (!runner?.lookUp) return problem("no-runner", 404);
      const b = await body(request);
      const values =
        b?.values && typeof b.values === "object" && !Array.isArray(b.values)
          ? (b.values as Record<string, unknown>)
          : {};
      const actor = await by();
      const result = await runner.lookUp(id, key, values, instance);
      logger.info(
        "Package asked for a list",
        {
          package: id,
          ...(instance ? { instance } : {}),
          setting: key,
          by: actor.name ?? actor.id,
          ok: result.ok,
        },
        "workbench.log.line.package-lookup",
      );
      return json(result);
    };
    // Pairing by a button on the device (#563).
    const pairing = async (id: string, instance?: string): Promise<Response> => {
      if (!manager.pairingDevice || !manager.pair) return problem("no-settings", 404);
      if (method !== "POST" && method !== "PUT") return notAllowed("POST, PUT");
      const b = await body(request);
      if (typeof b?.address !== "string") return problem("address");
      if (method === "POST") return json(await manager.pairingDevice(id, b.address, instance));
      const values =
        b.values && typeof b.values === "object" && !Array.isArray(b.values)
          ? (b.values as Record<string, unknown>)
          : {};
      return json(
        await manager.pair(
          id,
          {
            address: b.address,
            fingerprint: typeof b.fingerprint === "string" ? b.fingerprint : null,
            confirmed: b.confirmed === true,
            values,
          },
          await by(),
          instance,
        ),
      );
    };
    if (at === path) {
      if (method !== "GET") return notAllowed("GET");
      return json(await overview());
    }
    const rest = at.slice(path.length);
    if (rest === "/catalogues") {
      if (method !== "POST") return notAllowed("POST");
      const b = await body(request);
      const got = await catalogues.fetchAll(b?.all === true);
      return json({
        ...got,
        updates: manager.newerIn ? await manager.newerIn(got.catalogues) : [],
      });
    }
    if (rest === "/sources") return sources(request, method, await by());
    if (rest === "/sources/key") {
      if (method !== "POST") return notAllowed("POST");
      const b = await body(request);
      if (typeof b?.url !== "string" || typeof b.fingerprint !== "string")
        return problem("fingerprint");
      return json(
        await catalogues.confirmSourceKey({ url: b.url, fingerprint: b.fingerprint }, await by()),
      );
    }
    if (rest === "/history") {
      if (method !== "GET") return notAllowed("GET");
      return json(await manager.history());
    }
    if (rest === "/certificates") {
      if (!manager.trustedCertificates) return problem("no-settings", 404);
      if (method !== "GET") return notAllowed("GET");
      return json(await manager.trustedCertificates());
    }
    const trusted = /^\/certificates\/([0-9A-Fa-f:]{64,95})$/u.exec(rest);
    if (trusted) {
      if (!manager.untrustCertificate) return problem("no-settings", 404);
      if (method !== "DELETE") return notAllowed("DELETE");
      return json(await manager.untrustCertificate(trusted[1] ?? "", await by()));
    }
    if (rest === "/plan") {
      if (method !== "POST") return notAllowed("POST");
      return plan(request, await by());
    }
    if (rest === "/plan/upload") {
      if (method !== "POST") return notAllowed("POST");
      const data = await bytesUpTo(request, uploadMax);
      if (!data) return problem("too-large", 413, { max: uploadMax });
      if (!data.byteLength) return problem("empty");
      return json(await manager.planUpload(data, await by()));
    }
    if (rest === "/run") {
      if (method !== "POST") return notAllowed("POST");
      const b = await body(request);
      if (typeof b?.plan !== "string") return problem("plan");
      const given = {
        ...(b.origin === true ? { origin: true } : {}),
        ...(b.rights === true ? { rights: true } : {}),
        ...(b.publisher === true ? { publisher: true } : {}),
        ...(b.keepData === false ? { keepData: false } : {}),
      };
      return json(await manager.run(b.plan, given, await by()));
    }
    if (rest === "/updates/search") {
      if (!updates) return problem("no-updates", 404);
      if (method !== "POST") return notAllowed("POST");
      return json(await updates.search());
    }
    if (rest === "/updates/daily") {
      if (!updates) return problem("no-updates", 404);
      if (method !== "PUT") return notAllowed("PUT");
      const b = await body(request);
      if (typeof b?.daily !== "boolean") return problem("daily");
      return json(await updates.setDaily(b.daily, await by()));
    }
    if (rest === "/instances") {
      if (method !== "GET") return notAllowed("GET");
      if (!manager.instances) return problem("no-instances", 404);
      return json({ packages: await connections(true) } satisfies InstancesAnswer);
    }
    const lookup =
      /^\/item\/([^/]+)(?:\/instances\/([a-z][a-z0-9_]{0,39}))?\/settings\/lookup\/([a-z][a-z0-9_]{0,59})$/u.exec(
        rest,
      );
    if (lookup) {
      const id = decodeURIComponent(lookup[1] ?? "");
      if (!PACKAGE_ID.test(id)) return problem("id", 404);
      return lookUp(id, lookup[3] ?? "", lookup[2]);
    }
    const inst =
      /^\/item\/([^/]+)\/instances(?:\/([a-z][a-z0-9_]{0,39})(\/check|\/switch-on|\/disable|\/enable|\/settings\/pairing|\/settings(?:\/certificate\/([a-z][a-z0-9_]{0,59}))?)?)?$/u.exec(
        rest,
      );
    if (inst) {
      const id = decodeURIComponent(inst[1] ?? "");
      const instance = inst[2];
      const tail = inst[3];
      const key = inst[4];
      if (!PACKAGE_ID.test(id)) return problem("id", 404);
      const m = manager;
      if (!m.instances || !m.addInstance || !m.renameInstance || !m.removeInstance)
        return problem("no-instances", 404);
      if (!instance) {
        if (method === "GET") {
          const p = (await manager.installed()).find((x) => x.id === id);
          if (!p) return json(await m.instances(id));
          return json(await marked(id, p.code?.instances === "many" || p.instances === "many"));
        }
        if (method !== "POST") return notAllowed("GET, POST");
        const b = await body(request);
        if (typeof b?.name !== "string") return problem("name");
        return json(await m.addInstance(id, b.name, await by()), 201);
      }
      if (!tail) {
        if (method === "DELETE") return json(await m.removeInstance(id, instance, await by()));
        if (method !== "PATCH") return notAllowed("PATCH, DELETE");
        const b = await body(request);
        if (typeof b?.name !== "string") return problem("name");
        return json(await m.renameInstance(id, instance, b.name, await by()));
      }
      if (tail === "/check") return check(id, instance);
      if (tail === "/switch-on") return switchOn(id, instance);
      if (tail === "/disable" || tail === "/enable")
        return enable(id, tail === "/enable", instance);
      if (tail === "/settings/pairing") return pairing(id, instance);
      if (!m.settings || !m.saveSettings || !m.certificate || !m.pinCertificate)
        return problem("no-settings", 404);
      if (key) {
        if (method === "GET") return json(await m.certificate(id, key, instance));
        if (method === "DELETE")
          return json(await m.pinCertificate(id, key, null, await by(), instance));
        if (method !== "PUT") return notAllowed("GET, PUT, DELETE");
        const b = await body(request);
        if (typeof b?.fingerprint !== "string") return problem("fingerprint");
        return json(await m.pinCertificate(id, key, b.fingerprint, await by(), instance));
      }
      if (method === "GET") return json(await m.settings(id, instance));
      if (method === "DELETE" && m.clearSettings)
        return json(await m.clearSettings(id, await by(), instance));
      if (method !== "PUT") return notAllowed("GET, PUT, DELETE");
      const b = await body(request);
      const values =
        b?.values && typeof b.values === "object" && !Array.isArray(b.values)
          ? (b.values as Record<string, unknown>)
          : null;
      if (!values) return problem("values");
      return json(await m.saveSettings(id, values, await by(), instance));
    }
    const users = /^\/item\/([^/]+)\/users$/u.exec(rest);
    if (users) {
      const id = decodeURIComponent(users[1] ?? "");
      if (!PACKAGE_ID.test(id)) return problem("id", 404);
      const m = manager;
      if (!m.connectedUsers || !m.homeHosts || !m.setHomeHosts) return problem("no-users", 404);
      if (method === "PUT") {
        const b = await body(request);
        if (!Array.isArray(b?.homeHosts) || b.homeHosts.some((h) => typeof h !== "string"))
          return problem("homeHosts");
        await m.setHomeHosts(id, b.homeHosts as string[], await by());
      } else if (method !== "GET") return notAllowed("GET, PUT");
      return json(await packageUsers(id));
    }
    const pin = /^\/item\/([^/]+)\/settings\/certificate\/([a-z][a-z0-9_]{0,59})$/u.exec(rest);
    if (pin) {
      const id = decodeURIComponent(pin[1] ?? "");
      const key = pin[2] ?? "";
      if (!PACKAGE_ID.test(id)) return problem("id", 404);
      if (!manager.certificate || !manager.pinCertificate) return problem("no-settings", 404);
      if (method === "GET") return json(await manager.certificate(id, key));
      if (method === "DELETE") return json(await manager.pinCertificate(id, key, null, await by()));
      if (method !== "PUT") return notAllowed("GET, PUT, DELETE");
      const b = await body(request);
      if (typeof b?.fingerprint !== "string") return problem("fingerprint");
      return json(await manager.pinCertificate(id, key, b.fingerprint, await by()));
    }
    const found =
      /^\/item\/([^/]+)(\/action|\/data|\/usage|\/test|\/check|\/switch-on|\/disable|\/enable|\/settings|\/settings\/pairing)?$/u.exec(
        rest,
      );
    if (found) {
      const id = decodeURIComponent(found[1] ?? "");
      if (!PACKAGE_ID.test(id)) return problem("id", 404);
      const tail = found[2];
      if (!tail) {
        if (method !== "GET") return notAllowed("GET");
        return json(await item(id));
      }
      if (tail === "/check") return check(id);
      if (tail === "/switch-on") return switchOn(id);
      if (tail === "/disable" || tail === "/enable") return enable(id, tail === "/enable");
      if (tail === "/settings/pairing") return pairing(id);
      if (tail === "/usage") {
        if (method !== "GET") return notAllowed("GET");
        const asked = Number(new URL(request.url).searchParams.get("days") ?? 7);
        const days = USAGE_DAYS.includes(asked) ? asked : 7;
        const usage = runner?.usage?.(id, days) ?? null;
        return usage ? json(usage) : problem("no-runner", 404);
      }
      if (tail === "/settings") {
        if (!manager.settings || !manager.saveSettings) return problem("no-settings", 404);
        if (method === "GET") return json(await manager.settings(id));
        if (method === "DELETE" && manager.clearSettings)
          return json(await manager.clearSettings(id, await by()));
        if (method !== "PUT") return notAllowed("GET, PUT, DELETE");
        const b = await body(request);
        const values =
          b?.values && typeof b.values === "object" && !Array.isArray(b.values)
            ? (b.values as Record<string, unknown>)
            : null;
        if (!values) return problem("values");
        return json(await manager.saveSettings(id, values, await by()));
      }
      if (tail === "/test") {
        if (method !== "POST") return notAllowed("POST");
        if (!runner?.tryOut) return problem("no-runner", 404);
        const b = await body(request);
        if (typeof b?.name !== "string" || typeof b.type !== "string" || typeof b.data !== "string")
          return problem("file");
        const bytes = new Uint8Array(Buffer.from(b.data, "base64"));
        if (bytes.length > TEST_MAX) return problem("too-large", 413);
        const settings =
          b.settings && typeof b.settings === "object" && !Array.isArray(b.settings)
            ? (b.settings as Record<string, unknown>)
            : {};
        const actor = await by();
        const result = await runner.tryOut(id, { name: b.name, type: b.type, bytes }, settings);
        logger.info(
          "Package tried on a sample file",
          {
            package: id,
            by: actor.name ?? actor.id,
            ok: result.ok,
          },
          "workbench.log.line.package-sample",
        );
        return json(result);
      }
      if (tail === "/action") {
        if (method !== "POST") return notAllowed("POST");
        if (!runner) return problem("no-runner", 404);
        const b = await body(request);
        if (typeof b?.action !== "string" || !b.action.trim()) return problem("action");
        const data =
          b.data && typeof b.data === "object" && !Array.isArray(b.data)
            ? (b.data as Record<string, unknown>)
            : {};
        const actor = await by();
        const result = await runner.action(id, b.action.trim(), data);
        logger.info(
          "Package action started",
          {
            package: id,
            action: b.action.trim(),
            by: actor.name ?? actor.id,
            ok: result.ok,
          },
          "workbench.log.line.package-action",
        );
        return json(result);
      }
      if (method !== "DELETE") return notAllowed("DELETE");
      if (!store) return problem("no-store", 404);
      const actor = await by();
      await store.set(dataKey(id), undefined);
      logger.info(
        "Package data cleared",
        { package: id, by: actor.name ?? actor.id },
        "workbench.log.line.package-data-cleared",
      );
      return json(await item(id));
    }
    return null;
  }

  return {
    rules: [rule("*", `${path}*`, area)],
    async handle(request) {
      const at = new URL(request.url).pathname;
      if (at !== path && !at.startsWith(`${path}/`)) return null;
      const method = request.method.toUpperCase() === "HEAD" ? "GET" : request.method.toUpperCase();
      try {
        if (!manager.speaking) return await route(request, at, method);
        const language = await (options.language ?? browserLanguage)(request);
        return await manager.speaking(language, () => route(request, at, method));
      } catch (error) {
        return failed(error, logger);
      }
    },
    async installedCounter() {
      return (await manager.installed()).length;
    },
    async connectionsCounter() {
      return (await connections()).reduce((n, p) => n + p.instances.length, 0);
    },
    async counter() {
      return (await updates?.notice())?.updates.length ?? 0;
    },
    overview: {
      area,
      async suggestions(request) {
        if (!catalogues.suggest) return [];
        const installed = await manager.installed();
        const german = (await (options.language ?? browserLanguage)(request)).startsWith("de");
        const nameOf = (id: string) => {
          const p = installed.find((x) => x.id === id);
          return (german ? p?.de?.name : undefined) ?? p?.name ?? id;
        };
        const because = (r: SuggestionReason<Text>): Text =>
          r.kind === "hint"
            ? (r.reason ?? { key: "workbench.overview.suggestion.hint" })
            : r.kind === "goes-with"
              ? {
                  key: "workbench.overview.suggestion.goes-with",
                  values: { names: r.with.map(nameOf).join(", ") },
                }
              : { key: "workbench.overview.suggestion.recommended" };
        const found = catalogues.suggest<Text>({
          installed: installed.flatMap((p) => [p.id, ...p.replaces]),
          hints: options.hints ? await options.hints(request) : [],
          max: SUGGESTIONS_OFFERED,
        });
        return found.map(({ package: p, because: r }): OverviewSuggestion => ({
          key: `suggest:${p.id}`,
          area,
          entry: p.id,
          name: p.name,
          description: p.description,
          ...(p.de ? { de: p.de } : {}),
          because: because(r),
        }));
      },
    },
    connectionsOverview: {
      area: connectionsArea,
      async notices(request) {
        const german = (await (options.language ?? browserLanguage)(request)).startsWith("de");
        const out: OverviewNotice[] = [];
        for (const p of await connections(true)) {
          const packageName = (german ? p.de?.name : undefined) ?? p.name;
          for (const i of p.instances) {
            const state = i.state;
            if (state?.kind !== "off" && state?.kind !== "failed") continue;
            // "Wallbox Garage" says its package already.
            const name = i.name.includes(packageName) ? i.name : `${i.name} (${packageName})`;
            const error = state.error?.trim();
            out.push({
              // One key for both: acknowledged as failed, it comes back when it switches itself off.
              // At most 80 characters after the colon (`NOTICE_KEY`).
              key: `connections.trouble:${`${p.id}.${i.id}`.slice(-80)}`,
              level: state.kind === "off" ? "bad" : "warn",
              area: connectionsArea,
              text:
                state.kind === "off"
                  ? {
                      key: "workbench.connections.notice.off",
                      values: {
                        name,
                        host: state.refused?.host ?? "",
                        count: state.refused?.count ?? 0,
                        status: state.refused?.status ?? 0,
                      },
                    }
                  : error
                    ? {
                        key: "workbench.connections.notice.failed",
                        values: {
                          name,
                          error:
                            error.length > ERROR_SHOWN ? `${error.slice(0, ERROR_SHOWN)} …` : error,
                        },
                      }
                    : { key: "workbench.connections.notice.failed-bare", values: { name } },
              action: {
                label: { key: "workbench.connections.notice.open" },
                href: `${connectionsHref}/${encodeURIComponent(connectionEntry(p.id, i.id))}`,
              },
              ...(state.at ? { date: state.at } : {}),
            });
          }
        }
        return out;
      },
    },
  };
}
