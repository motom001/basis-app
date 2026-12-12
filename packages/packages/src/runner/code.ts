/**
 * The `code` section of a package manifest: module, events, actions, rights points and network. Rights points are
 * shown in the preview and confirmed; a new right or network address in an update needs a new confirmation.
 * From Ablago (motom001/dms), paths shared/src/pakete/code.ts, rechtepunkte.ts and schnittstellen.ts, without
 * Ablago's own events, interfaces and folder types (the app names its events and rights through `RunnerApp`).
 */
import type { RunnerApp, Texts } from "../ports.js";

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
  if (!/^code\/[A-Za-z0-9_.\/-]+\.wasm$/.test(module) || module.includes(".."))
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
  if (!events.length && !actions) problems.push({ key: "code.nothingToDo", values: {} });
  return {
    code: problems.length ? null : { module, events, actions, rights, network, addresses },
    problems,
  };
}

/** One line of "what this package may do" in the preview. */
export interface RightsPoint {
  kind: "right" | "network" | "address" | "event" | "actions";
  key: string;
  text: string;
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
          ? before.addresses.includes(key)
          : kind === "event"
            ? before.events.includes(key)
            : before.actions);
  const point = (kind: RightsPoint["kind"], key: string, text: string): RightsPoint => ({
    kind,
    key,
    text,
    new: !!before && !had(kind, key),
  });
  return [
    ...code.events.map((e) =>
      point("event", e, t("code.point.event", { event: t(app.events[e] ?? e) })),
    ),
    ...(code.actions ? [point("actions", "actions", t("code.point.actions"))] : []),
    ...code.rights.map((r) => point("right", r, t(app.rights[r] ?? r))),
    ...code.network.map((n) => point("network", n, t("code.point.network", { address: n }))),
    ...code.addresses.map((a) => point("address", a, t("code.point.address", { setting: a }))),
  ];
}

/**
 * Does an update need a new confirmation? Yes for a new right, a new network address or a new service address;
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
    after.addresses.some((a) => !before.addresses.includes(a))
  );
}

/** Does the package reach the network at all? Then its level is "network", else "local". */
export const hasNetwork = (c: PackageCode | null | undefined): boolean =>
  !!c && (c.network.length > 0 || c.addresses.length > 0);
