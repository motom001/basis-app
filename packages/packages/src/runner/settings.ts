/**
 * Settings of a package (#176): the package describes them in its manifest under `code.settings`, the app shows a
 * form, checks the values and stores them; the package gets them with every call as `settings`.
 * From Ablago (motom001/dms), path shared/src/paketeinstellungen.ts, without Ablago's own field types (folder
 * types, views, users, roles) and with English names.
 */

import { checkRanges } from "./ranges.js";

export const SETTING_TYPES = [
  "text",
  "multiline",
  "number",
  "yesno",
  "date",
  "choice",
  "multichoice",
  "secret",
  "address",
  "ranges",
] as const;
export type SettingType = (typeof SETTING_TYPES)[number];

export interface SettingOption {
  value: string;
  label: string;
  labelDe?: string;
}

export interface SettingField {
  key: string;
  name: string;
  nameDe?: string;
  type: SettingType;
  help?: string;
  helpDe?: string;
  required?: true;
  default?: string | number | boolean | string[];
  /** choice and multichoice. */
  options?: SettingOption[];
  /** number. */
  min?: number;
  max?: number;
  step?: number;
  /** text and multiline: length in characters; text only: a pattern with its own message. */
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  message?: string;
  messageDe?: string;
  /** text and address: an example in the empty field, never a stored value. */
  example?: string;
  /**
   * Where to get the value, e.g. the page of a token: an `https://` or `http://` address, or one that starts with
   * `{<setting>}`, the value of an address setting of the same form (`{address}/account/interfaces`).
   */
  link?: string;
  /**
   * address only (#396): `public` is an address a user enters in the settings of their own instance
   * (`instances: user`): `https://` only, public targets only (checked on connect), the host with its port or a host
   * of the same registrable domain; valid only for calls of that instance. Without it, an address is one the admin
   * confirms (`code.addresses`).
   */
  scope?: "public";
  /**
   * multiline only (#805): the setting holds one entry per line, and the package can list what there is. The form
   * then offers the entries with check marks; the module answers the action `lookup` (`readLookup`).
   */
  lookup?: true;
  /**
   * With `lookup`, when an empty value means everything the package can reach: how the form calls that choice, like
   * "All repositories of the token". Not for a required setting.
   */
  lookupAll?: string;
  lookupAllDe?: string;
  /**
   * The line that means everything, like `*`, for a setting whose empty value means nothing. Without it the empty
   * value means everything.
   */
  lookupAllValue?: string;
}

/** A value of a setting as stored; secrets are sealed by the app before they are stored. */
export type SettingValue = string | number | boolean | string[];

export interface SettingProblem {
  key: string;
  values: Record<string, string>;
}

export const SETTINGS_MAX = 40;
export const SETTING_KEY = /^[a-z][a-z0-9_]{0,59}$/;
/** A link of a setting: a web address, or one that starts with the value of an address setting. */
export const SETTING_LINK = /^(?:https?:\/\/[^\s{}]+|\{[a-z][a-z0-9_]{0,59}\}[^\s{}]*)$/u;
const TEXT_MAX = 1000;
const MULTILINE_MAX = 10_000;
const SECRET_MAX = 4000;
const PATTERN_MAX = 300;
/** The help under a field, in characters. */
export const HELP_MAX = 1000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Reads `code.settings`: at most 40 fields, keys unique, known types, options for choices, a valid pattern. */
export function readSettings(raw: unknown, problems: SettingProblem[]): SettingField[] {
  if (!Array.isArray(raw)) {
    problems.push({ key: "settings.list", values: {} });
    return [];
  }
  if (raw.length > SETTINGS_MAX)
    problems.push({ key: "settings.tooMany", values: { max: String(SETTINGS_MAX) } });
  const fields: SettingField[] = [];
  for (const [i, f] of raw.slice(0, SETTINGS_MAX).entries()) {
    const where = String(i + 1);
    if (!isObj(f) || typeof f.key !== "string" || !SETTING_KEY.test(f.key)) {
      problems.push({ key: "settings.key", values: { where } });
      continue;
    }
    const key = f.key;
    if (fields.some((x) => x.key === key)) {
      problems.push({ key: "settings.twice", values: { setting: key } });
      continue;
    }
    if (!(SETTING_TYPES as readonly unknown[]).includes(f.type)) {
      problems.push({
        key: "settings.type",
        values: { setting: key, types: SETTING_TYPES.join(", ") },
      });
      continue;
    }
    const type = f.type as SettingType;
    const de = isObj(f.de) ? f.de : {};
    const field: SettingField = { key, name: str(f.name, 100) || key, type };
    if (str(de.name, 100)) field.nameDe = str(de.name, 100);
    // A help of a few sentences is shown whole (#400); one past HELP_MAX is named, not cut in silence.
    for (const [from, to] of [
      [f.help, "help"],
      [de.help, "helpDe"],
    ] as const) {
      const help = str(from, Infinity);
      if (!help) continue;
      if (help.length > HELP_MAX)
        problems.push({ key: "settings.help", values: { setting: key, max: String(HELP_MAX) } });
      field[to] = help.slice(0, HELP_MAX);
    }
    if (f.required === true) field.required = true;
    if (type === "choice" || type === "multichoice") {
      const options = (Array.isArray(f.options) ? f.options : [])
        .map((o): SettingOption | null =>
          typeof o === "string" && o
            ? { value: o, label: o }
            : isObj(o) && typeof o.value === "string" && o.value
              ? {
                  value: o.value,
                  label: str(o.label, 100) || o.value,
                  ...(isObj(o.de) && str(o.de.label, 100) ? { labelDe: str(o.de.label, 100) } : {}),
                }
              : null,
        )
        .filter((o): o is SettingOption => o !== null);
      if (!options.length || new Set(options.map((o) => o.value)).size !== options.length) {
        problems.push({ key: "settings.options", values: { setting: key } });
        continue;
      }
      field.options = options;
    }
    if (type === "number") {
      for (const k of ["min", "max", "step"] as const) {
        const n = num(f[k]);
        if (n !== undefined) field[k] = n;
      }
      if (field.step !== undefined && field.step <= 0) {
        problems.push({ key: "settings.step", values: { setting: key } });
        continue;
      }
    }
    if (type === "text" || type === "multiline" || type === "ranges") {
      const lo = num(f.minLength);
      const hi = num(f.maxLength);
      if (lo !== undefined) field.minLength = Math.max(0, Math.floor(lo));
      if (hi !== undefined) field.maxLength = Math.max(1, Math.floor(hi));
    }
    if (type === "text" && f.pattern !== undefined) {
      const pattern = typeof f.pattern === "string" ? f.pattern : "";
      let ok = !!pattern && pattern.length <= PATTERN_MAX;
      try {
        if (ok) new RegExp(pattern, "u");
      } catch {
        ok = false;
      }
      if (!ok) {
        problems.push({ key: "settings.pattern", values: { setting: key } });
        continue;
      }
      field.pattern = pattern;
      if (str(f.message, 200)) field.message = str(f.message, 200);
      if (str(de.message, 200)) field.messageDe = str(de.message, 200);
    }
    if ((type === "text" || type === "address" || type === "ranges") && str(f.example, 200))
      field.example = str(f.example, 200);
    if (f.scope !== undefined) {
      if (f.scope !== "public" || type !== "address") {
        problems.push({ key: "settings.scope", values: { setting: key } });
        continue;
      }
      field.scope = "public";
    }
    if (f.lookup !== undefined && f.lookup !== false) {
      const o = isObj(f.lookup) ? f.lookup : null;
      const all = str(o?.all, 100);
      const allDe = isObj(o?.de) ? str(o.de.all, 100) : "";
      // "Everything" is the empty value, so it needs its name in both languages and a setting that may be empty.
      const fits = f.lookup === true || (!!all && !!allDe && !field.required);
      if (!fits || type !== "multiline") {
        problems.push({ key: "settings.lookup", values: { setting: key } });
        continue;
      }
      field.lookup = true;
      if (all) Object.assign(field, { lookupAll: all, lookupAllDe: allDe });
      if (f.lookupAll !== undefined) {
        // A key of its own: an app that does not know it shows the plain list, never "all" for an empty value.
        const a = isObj(f.lookupAll) ? f.lookupAll : {};
        const line = str(a.value, 100);
        const name = str(a.name, 100);
        const nameDe = isObj(a.de) ? str(a.de.name, 100) : "";
        if (all || !line || /[\r\n,;]/u.test(line) || !name || !nameDe) {
          problems.push({ key: "settings.lookupAll", values: { setting: key } });
          continue;
        }
        Object.assign(field, { lookupAll: name, lookupAllDe: nameDe, lookupAllValue: line });
      }
    }
    if (f.link !== undefined) {
      const link = str(f.link, 300);
      if (!SETTING_LINK.test(link)) {
        problems.push({ key: "settings.link", values: { setting: key } });
        continue;
      }
      field.link = link;
    }
    if (f.default !== undefined) {
      if (type === "secret" || checkValue(field, f.default) !== null) {
        problems.push({ key: "settings.default", values: { setting: key } });
        continue;
      }
      field.default = f.default as SettingValue;
    }
    fields.push(field);
  }
  return fields;
}

const empty = (v: unknown) =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** Checks one value; null when it fits, else the problem (key of a text with its values). */
export function checkValue(f: SettingField, v: unknown): SettingProblem | null {
  const p = (key: string, values: Record<string, string> = {}) => ({ key, values });
  if (empty(v)) return f.required ? p("setting.required") : null;
  switch (f.type) {
    case "text":
    case "multiline":
    case "secret": {
      if (typeof v !== "string") return p("setting.text");
      const max =
        f.maxLength ??
        (f.type === "multiline" ? MULTILINE_MAX : f.type === "secret" ? SECRET_MAX : TEXT_MAX);
      if (v.length > max) return p("setting.tooLong", { max: String(max) });
      if (f.minLength !== undefined && v.length < f.minLength)
        return p("setting.tooShort", { min: String(f.minLength) });
      if (f.pattern && !new RegExp(`^(?:${f.pattern})$`, "u").test(v))
        return f.message ? p("setting.pattern-own", { message: f.message }) : p("setting.pattern");
      return null;
    }
    case "number": {
      if (typeof v !== "number" || !Number.isFinite(v)) return p("setting.number");
      if (f.min !== undefined && v < f.min) return p("setting.min", { min: String(f.min) });
      if (f.max !== undefined && v > f.max) return p("setting.max", { max: String(f.max) });
      if (f.step !== undefined) {
        const steps = (v - (f.min ?? 0)) / f.step;
        if (Math.abs(steps - Math.round(steps)) > 1e-9)
          return p("setting.step", { step: String(f.step) });
      }
      return null;
    }
    case "yesno":
      return typeof v === "boolean" ? null : p("setting.yesno");
    case "date":
      return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
        ? null
        : p("setting.date");
    case "choice":
      return typeof v === "string" && f.options?.some((o) => o.value === v)
        ? null
        : p("setting.choice");
    case "multichoice":
      return Array.isArray(v) &&
        v.every((x) => typeof x === "string" && f.options?.some((o) => o.value === x))
        ? null
        : p("setting.choice");
    case "ranges": {
      if (typeof v !== "string") return p("setting.text");
      if (v.length > (f.maxLength ?? TEXT_MAX))
        return p("setting.tooLong", { max: String(f.maxLength ?? TEXT_MAX) });
      const bad = checkRanges(v).find((r) => !r.ok);
      if (!bad || bad.ok) return null;
      return bad.problem === "wide"
        ? p("setting.ranges.wide", { entry: bad.entry, block: bad.block, meant: bad.meant })
        : p(`setting.ranges.${bad.problem}`, { entry: bad.entry });
    }
    case "address": {
      let u: URL | null = null;
      try {
        u = typeof v === "string" ? new URL(v) : null;
      } catch {
        u = null;
      }
      if (f.scope === "public")
        return u && u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash
          ? null
          : p("setting.publicAddress");
      return u && (u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password
        ? null
        : p("setting.address");
    }
  }
}

/**
 * Checks the values of a form against the fields. Unknown keys are dropped; an empty secret keeps the stored one
 * (`before`), so a secret never has to be shown again. Returns the values to store and the problems per key.
 */
export function checkSettings(
  fields: readonly SettingField[],
  input: Readonly<Record<string, unknown>>,
  before: Readonly<Record<string, SettingValue>> = {},
): { values: Record<string, SettingValue>; problems: Record<string, SettingProblem> } {
  const values: Record<string, SettingValue> = {};
  const problems: Record<string, SettingProblem> = {};
  for (const f of fields) {
    let v = input[f.key];
    if (typeof v === "string" && f.type !== "multiline" && f.type !== "secret") v = v.trim();
    if (f.type === "secret" && empty(v) && before[f.key] !== undefined) {
      values[f.key] = before[f.key]!;
      continue;
    }
    const problem = checkValue(f, v);
    if (problem) problems[f.key] = problem;
    else if (!empty(v)) values[f.key] = v as SettingValue;
  }
  return { values, problems };
}

/**
 * Reads `instances` (ADR 0004): `one` (default), `many` (the admin adds several) or `user` (#396: each user has at
 * most one of their own). Both need settings, since an instance is its own set of values.
 */
export function readInstances(
  x: unknown,
  hasSettings: boolean,
  where: string,
  problems: SettingProblem[],
): "many" | "user" | null {
  if (x === undefined || x === "one") return null;
  if (x !== "many" && x !== "user") {
    problems.push({ key: "instances.kind", values: { where } });
    return null;
  }
  if (!hasSettings) {
    problems.push({ key: "instances.noSettings", values: { where } });
    return null;
  }
  return x;
}

/** The defaults of the fields, for a package whose settings were never saved. */
export const settingDefaults = (fields: readonly SettingField[]): Record<string, SettingValue> =>
  Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default!]));
