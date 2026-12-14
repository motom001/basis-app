/**
 * Entries and presets of the Connections area (ADR 0004), apart from its pages so that the package page can link
 * there without importing them.
 */
import type { SettingValue } from "./packages.js";

/** The entry of a new connection in the middle column. */
export const NEW_CONNECTION = "new";

/** `<package>:<instance>` → its parts; null for anything else. */
export function connectionOf(entry: string | undefined): { pkg: string; instance: string } | null {
  const m = entry ? /^([^:]+):([a-z][a-z0-9_]{0,39})$/u.exec(entry) : null;
  return m ? { pkg: m[1]!, instance: m[2]! } : null;
}

export const connectionEntry = (pkg: string, instance: string) => `${pkg}:${instance}`;

/** What a finding fills in for a new connection (ADR 0002): package, name and values by setting key. */
export interface ConnectionPreset {
  package: string;
  name?: string;
  values?: Record<string, SettingValue>;
}

const PRESET_VALUES_MAX = 20;
const isValue = (v: unknown): v is SettingValue =>
  typeof v === "string" ||
  typeof v === "boolean" ||
  (typeof v === "number" && Number.isFinite(v)) ||
  (Array.isArray(v) && v.every((x) => typeof x === "string"));

/** `?package=…&name=…&values=<JSON>` → a preset; null without a package. Values that are no setting value drop out. */
export function connectionPresetOf(search: string): ConnectionPreset | null {
  const q = new URLSearchParams(search);
  const pkg = q.get("package")?.trim();
  if (!pkg || pkg.length > 100) return null;
  const preset: ConnectionPreset = { package: pkg };
  const name = q.get("name")?.trim();
  if (name) preset.name = name.slice(0, 80);
  const raw = q.get("values");
  if (raw && raw.length <= 4000) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const values = Object.fromEntries(
          Object.entries(parsed as Record<string, unknown>)
            .filter((e): e is [string, SettingValue] => isValue(e[1]))
            .slice(0, PRESET_VALUES_MAX),
        );
        if (Object.keys(values).length) preset.values = values;
      }
    } catch {
      // Not JSON: no values, the rest of the preset still helps.
    }
  }
  return preset;
}

/** The query of a preset, for a link to the entry `new`: `?package=…`. */
export function connectionPresetQuery(preset: ConnectionPreset): string {
  const q = new URLSearchParams({ package: preset.package });
  if (preset.name) q.set("name", preset.name);
  if (preset.values && Object.keys(preset.values).length)
    q.set("values", JSON.stringify(preset.values));
  return `?${q.toString()}`;
}

/** The host of a setting value (`https://user:pw@nas.local:8443/x` → `nas.local:8443`), never its user or password. */
export function hostOf(value: SettingValue | undefined): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || /\s/u.test(text)) return null;
  try {
    // A bare host (`192.168.1.2`, `box.local:49000`) gets a scheme to be parsed; the user part is dropped.
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//iu.test(text) ? text : `http://${text}`);
    if (!url.hostname || !/[.:]|^localhost$/u.test(url.host)) return null;
    return url.host;
  } catch {
    return null;
  }
}

/** The name a new connection starts with (#332): "Package @ host", or the package alone without a host. */
export function suggestedConnectionName(
  packageName: string,
  values: Record<string, SettingValue> | undefined,
  taken: readonly string[] = [],
): string {
  const host = Object.values(values ?? {})
    .map(hostOf)
    .find((h): h is string => h !== null);
  const base = (host ? `${packageName} @ ${host}` : packageName).slice(0, 74);
  // Names are unique within a package: the next free number, compared like the server does (case aside).
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`;
  return name;
}
