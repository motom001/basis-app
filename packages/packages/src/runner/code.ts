/**
 * The `code` section of a package manifest: module, events, actions, rights points and network. Rights points are
 * shown in the preview and confirmed; a new right or network address in an update needs a new confirmation.
 * From Ablago (motom001/dms), paths shared/src/pakete/code.ts, rechtepunkte.ts and schnittstellen.ts, without
 * Ablago's own events, interfaces and folder types (the app names its events and rights through `RunnerApp`).
 */
import type { RunnerApp, Texts } from "../ports.js";
import { type PackagePairing, readPairing } from "./pairing.js";
import { readInstances, readSettings, type SettingField } from "./settings.js";
import { type PackageTool, readTools } from "./tools.js";

/** Largest size of all files under `code/` of a package. */
export const CODE_MAX = 64 * 1048576;
/** At most this many addresses in the manifest. */
export const NETWORK_MAX = 20;

export interface PackageCode {
  /** Path of the module in the package, under `code/`. */
  module: string;
  /** Events of the app the package reacts to. */
  events: string[];
  /** The package offers actions a person can start. */
  actions: boolean;
  /** Rights of its service account. */
  rights: string[];
  /** HTTPS addresses (origin and path prefix) the package may reach. */
  network: string[];
  /** Names of settings in which the admin confirms a service address (may be HTTP, may be in the home network). */
  addresses: string[];
  /** The package may be tried on a sample file (#178): which event or action, which file types. */
  test?: PackageTest;
  /** Its settings (#176), shown as a form in the Settings tab and given to every call as `settings`. */
  settings?: SettingField[];
  /** Pairing by a button on the device (#563): the manager fetches the key itself. */
  pairing?: PackagePairing;
  /** MCP tools the package answers as the action `tool` (#192). */
  tools?: PackageTool[];
  /**
   * `many`: the admin may add several instances, each with its own settings (ADR 0004). `user`: each user may have
   * one instance of their own, which only they see and edit (#396). Default: one.
   */
  instances?: "many" | "user";
}

/** `code.test` (#178, Ablago's `code.ausprobieren`): what an admin may try on a sample file, without changes. */
export interface PackageTest {
  /** Exactly one of `event` (one of `code.events`) and `action` (needs `code.actions: true`). */
  event?: string;
  action?: string;
  /** File types such as `application/pdf` or `image/*`, 1 to 20. */
  fileTypes: string[];
  /** A short help above the file field, and its German text. */
  help?: string;
  helpDe?: string;
}

/** At most this many file types in `code.test`. */
export const TEST_TYPES_MAX = 20;
const FILE_TYPE = /^[a-z]+\/(\*|[a-z0-9][a-z0-9.+-]*)$/;

/** Does a file type fit the types of `code.test` (`image/*` is every image)? */
export const fileTypeFits = (types: readonly string[], type: string) =>
  types.some((t) => t === type || (t.endsWith("/*") && type.startsWith(t.slice(0, -1))));

function readTest(
  x: unknown,
  events: readonly string[],
  actions: boolean,
  problems: CodeProblem[],
): PackageTest | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) {
    problems.push({ key: "code.test", values: {} });
    return null;
  }
  const o = x as Record<string, unknown>;
  const event = typeof o.event === "string" ? o.event : undefined;
  const action = typeof o.action === "string" ? o.action : undefined;
  let ok = true;
  if ((event === undefined) === (action === undefined)) {
    problems.push({ key: "code.testTarget", values: {} });
    ok = false;
  } else if (event !== undefined && !events.includes(event)) {
    problems.push({ key: "code.testEvent", values: { event } });
    ok = false;
  } else if (action !== undefined && (!actions || !/^[a-z][a-z0-9_.]{0,59}$/.test(action))) {
    problems.push({ key: "code.testAction", values: { action } });
    ok = false;
  }
  const types = Array.isArray(o.fileTypes) ? o.fileTypes : [];
  if (
    !types.length ||
    types.length > TEST_TYPES_MAX ||
    types.some((t) => typeof t !== "string" || !FILE_TYPE.test(t))
  ) {
    problems.push({ key: "code.testTypes", values: { max: String(TEST_TYPES_MAX) } });
    ok = false;
  }
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : "");
  const de = o.de && typeof o.de === "object" ? (o.de as Record<string, unknown>) : {};
  const help = text(o.help);
  const helpDe = text(de.help);
  return ok
    ? {
        ...(event !== undefined ? { event } : {}),
        ...(action !== undefined ? { action } : {}),
        fileTypes: [...new Set(types as string[])],
        ...(help ? { help } : {}),
        ...(helpDe ? { helpDe } : {}),
      }
    : null;
}

export interface CodeProblem {
  key: string;
  values: Record<string, string>;
}

const strings = (v: unknown, where: string, problems: CodeProblem[]): string[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) {
    problems.push({ key: "code.listExpected", values: { where } });
    return [];
  }
  return [...new Set(v as string[])];
};

/** Reads `code` of a manifest. `files`: files of the package with sizes, for the size limit. */
export function readCode(
  c: unknown,
  app: RunnerApp,
  files: ReadonlyArray<{ name: string; size: number }> = [],
): { code: PackageCode | null; problems: CodeProblem[] } {
  const problems: CodeProblem[] = [];
  const total = files.filter((f) => f.name.startsWith("code/")).reduce((n, f) => n + f.size, 0);
  if (total > CODE_MAX)
    problems.push({
      key: "code.tooLarge",
      values: { mb: (total / 1048576).toFixed(1), max: String(CODE_MAX / 1048576) },
    });
  if (c === undefined || c === null) return { code: null, problems };
  if (typeof c !== "object" || Array.isArray(c))
    return { code: null, problems: [{ key: "code.notObject", values: {} }] };
  const x = c as Record<string, unknown>;
  const module = typeof x.module === "string" ? x.module : "";
  if (!/^code\/[A-Za-z0-9_./-]+\.wasm$/.test(module) || module.includes(".."))
    problems.push({ key: "code.module", values: {} });
  else if (files.length && !files.some((f) => f.name === module))
    problems.push({ key: "code.moduleMissing", values: { module } });
  const events = strings(x.events, "code.events", problems);
  for (const e of events)
    if (!(e in app.events)) problems.push({ key: "code.unknownEvent", values: { event: e } });
  const rights = strings(x.rights, "code.rights", problems);
  for (const r of rights)
    if (!(r in app.rights)) problems.push({ key: "code.unknownRight", values: { right: r } });
  const network = strings(x.network, "code.network", problems);
  if (network.length > NETWORK_MAX)
    problems.push({ key: "code.networkTooMany", values: { max: String(NETWORK_MAX) } });
  for (const n of network) {
    let u: URL | null = null;
    try {
      u = new URL(n);
    } catch {
      /* below */
    }
    if (!u || u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
      problems.push({ key: "code.networkAddress", values: { address: n } });
  }
  const addresses = strings(x.addresses, "code.addresses", problems);
  for (const a of addresses)
    if (!/^[a-z][a-z0-9_]{0,59}$/.test(a))
      problems.push({ key: "code.addressSetting", values: { setting: a } });
  const actions = x.actions === true;
  const tools = x.tools === undefined ? [] : readTools(x.tools, problems);
  if (!events.length && !actions && !tools.length)
    problems.push({ key: "code.nothingToDo", values: {} });
  const test = x.test === undefined ? null : readTest(x.test, events, actions, problems);
  const settings = x.settings === undefined ? null : readSettings(x.settings, problems);
  if (settings)
    for (const a of addresses)
      if (!settings.some((f) => f.key === a && f.type === "address"))
        problems.push({ key: "settings.addressMissing", values: { setting: a } });
  const instances = readInstances(x.instances, !!settings?.length, "code.instances", problems);
  const pairing =
    x.pairing === undefined ? null : readPairing(x.pairing, settings ?? [], addresses, problems);
  // An instance of a user (#396) reaches the addresses its user entered, never service addresses of the admin;
  // an address a user enters (`scope: public`) belongs to such an instance only.
  if (instances === "user" && addresses.length)
    problems.push({ key: "instances.userAddresses", values: {} });
  if (instances !== "user" && settings?.some((f) => f.scope === "public"))
    problems.push({ key: "settings.publicOnlyUser", values: {} });
  return {
    code: problems.length
      ? null
      : {
          module,
          events,
          actions,
          rights,
          network,
          addresses,
          ...(test ? { test } : {}),
          ...(settings?.length ? { settings } : {}),
          ...(pairing ? { pairing } : {}),
          ...(tools.length ? { tools } : {}),
          ...(instances ? { instances } : {}),
        },
    problems,
  };
}

/** Keys of the address settings a user enters for their own instance (#396, `scope: public`). */
export const publicAddresses = (c: PackageCode | null | undefined): string[] =>
  (c?.settings ?? []).filter((f) => f.type === "address" && f.scope === "public").map((f) => f.key);

/** One line of "what this package may do" in the preview. */
export interface RightsPoint {
  kind: "right" | "network" | "address" | "event" | "actions" | "tool";
  key: string;
  /** The line in the app's language. */
  text: string;
  /**
   * What the line is about, in English and German, so a page can phrase the line in the reader's language:
   * the title of a tool, the name of an address setting.
   */
  name?: string;
  nameDe?: string;
  /** A tool: does it read or change something? */
  tool?: "read" | "write";
  /** A tool locked for AI assistants until an admin allows it (#344): its default level for them. */
  assistant?: "none" | "read" | "confirm";
  /** New compared to the installed version: needs a new confirmation. */
  new: boolean;
}

/** What the package may do, as lines for the preview; `before` marks what is new in an update. */
export function rightsPoints(
  code: PackageCode,
  app: RunnerApp,
  t: Texts,
  before?: PackageCode | null,
): RightsPoint[] {
  const had = (kind: RightsPoint["kind"], key: string) =>
    !!before &&
    (kind === "right"
      ? before.rights.includes(key)
      : kind === "network"
        ? before.network.includes(key)
        : kind === "address"
          ? before.addresses.includes(key) || publicAddresses(before).includes(key)
          : kind === "event"
            ? before.events.includes(key)
            : kind === "tool"
              ? (before.tools ?? []).some((x) => x.name === key && x.kind === toolKind(key))
              : before.actions);
  const toolKind = (name: string) => code.tools?.find((x) => x.name === name)?.kind;
  const point = (
    kind: RightsPoint["kind"],
    key: string,
    text: string,
    more: Pick<RightsPoint, "name" | "nameDe" | "tool" | "assistant"> = {},
  ): RightsPoint => ({
    kind,
    key,
    text,
    ...more,
    new: !!before && !had(kind, key),
  });
  const setting = (key: string) => code.settings?.find((s) => s.key === key);
  return [
    ...code.events.map((e) =>
      point("event", e, t("code.point.event", { event: t(app.events[e] ?? e) })),
    ),
    ...(code.actions ? [point("actions", "actions", t("code.point.actions"))] : []),
    ...code.rights.map((r) => point("right", r, t(app.rights[r] ?? r))),
    ...code.network.map((n) => point("network", n, t("code.point.network", { address: n }))),
    ...code.addresses.map((a) => {
      const s = setting(a);
      return point(
        "address",
        a,
        t("code.point.address", { setting: s?.name ?? a }),
        s ? { name: s.name, nameDe: s.nameDe ?? s.name } : {},
      );
    }),
    ...publicAddresses(code).map((a) => {
      const s = setting(a)!;
      return point("address", a, t("code.point.userAddress", { setting: s.name }), {
        name: s.name,
        nameDe: s.nameDe ?? s.name,
      });
    }),
    ...(code.tools ?? []).map((x) =>
      point(
        "tool",
        x.name,
        t(x.kind === "write" ? "code.point.toolWrite" : "code.point.toolRead", {
          tool: x.title,
          toolDe: x.titleDe,
        }),
        {
          name: x.title,
          nameDe: x.titleDe,
          tool: x.kind,
          ...(x.assistant ? { assistant: x.assistant } : {}),
        },
      ),
    ),
  ];
}

/**
 * Does an update need a new confirmation? Yes for a new right, a new network address, a new service address or a new
 * address a user enters (#396);
 * new events or actions alone do not widen what the package may do.
 */
export function needsConfirmation(
  before: PackageCode | null | undefined,
  after: PackageCode | null,
): boolean {
  if (!after) return false;
  if (!before) return true;
  return (
    after.rights.some((r) => !before.rights.includes(r)) ||
    after.network.some((n) => !before.network.includes(n)) ||
    after.addresses.some((a) => !before.addresses.includes(a)) ||
    publicAddresses(after).some((a) => !publicAddresses(before).includes(a)) ||
    // A tool that changes something, new or a read tool turned into one.
    (after.tools ?? []).some(
      (x) =>
        x.kind === "write" &&
        !(before.tools ?? []).some((b) => b.name === x.name && b.kind === "write"),
    ) ||
    // One that changed something and now says it only reads: it would run without being asked (#481).
    (after.tools ?? []).some(
      (x) =>
        x.kind === "read" &&
        (before.tools ?? []).some((b) => b.name === x.name && b.kind === "write"),
    )
  );
}

/** Does the package reach the network at all? Then its level is "network", else "local". */
export const hasNetwork = (c: PackageCode | null | undefined): boolean =>
  !!c && (c.network.length > 0 || c.addresses.length > 0 || publicAddresses(c).length > 0);
