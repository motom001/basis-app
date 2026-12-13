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
