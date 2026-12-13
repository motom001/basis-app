/**
 * Checks of the built-in content kinds (tours, tips, language, region) and the anchor points of an app's UI.
 * A tour or tip never points at any HTML id, only at an anchor the app exports (`data-anchor="<anchor>"`).
 * Schemas: `schema/contents/*.schema.json`. Apps add checks of their own kinds through `kindChecks`.
 * From Ablago's registry (motom001/dms-registry), paths werkzeuge/pruefen.py (`pruefe_entdecken`) and
 * werkzeuge/anker.yaml (format).
 */
import type { Manifest } from "../manifest.js";
import { compareVersions } from "../versions.js";
import { VERSION } from "../ids.js";

/** One anchor point of the app's UI. A name with `<placeholder>` is a pattern, e.g. `folder.tab:<key>`. */
export interface Anchor {
  anchor: string;
  /** Page on which the anchor surely is: needed for a tip that points at it. Not with patterns. */
  page?: string;
  description?: string;
  phone?: boolean;
}

const ANCHOR_PART = /^[a-z0-9_-]{1,60}$/i;
// oxlint-disable-next-line no-control-regex -- control characters are exactly what this rejects
const CONTROL = /[\x00-\x1f\x7f<>]/;
const SENTENCE_END = /[.!?](\s|$)/g;
const KEY = /^[a-z][a-z0-9_]{0,59}$/;
/** A page of the app a tour opens before its first step, e.g. /workbench/backup. */
const PAGE = /^\/[a-z0-9/_.-]{0,200}$/;
/** Who sees a tour, a step or a tip: everyone signed in (default) or only people who may manage something. */
const AUDIENCES = ["everyone", "admins"];

const audience = (v: unknown, where: string, out: string[]) => {
  if (v !== undefined && !AUDIENCES.includes(v as string))
    out.push(`${where}.for: everyone or admins`);
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Reads the anchor list an app exports (YAML or JSON list). */
export function readAnchors(v: unknown): Anchor[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((a): a is Obj => isObj(a) && typeof a.anchor === "string" && !!a.anchor)
    .map((a) => ({
      anchor: a.anchor as string,
      ...(typeof a.page === "string" ? { page: a.page } : {}),
      ...(typeof a.description === "string" ? { description: a.description } : {}),
      ...(a.phone === true ? { phone: true } : {}),
    }));
}

/** Is `target` one of the anchors, or does it fit a pattern of them? */
export function anchorKnown(target: string, anchors: readonly Anchor[]): Anchor | undefined {
  for (const a of anchors) {
    const i = a.anchor.indexOf("<");
    if (i >= 0) {
      if (target.startsWith(a.anchor.slice(0, i)) && ANCHOR_PART.test(target.slice(i))) return a;
    } else if (a.anchor === target) return a;
  }
  return undefined;
}

/** A text a person sees: in English and German, without control characters or angle brackets. */
function bilingual(
  v: unknown,
  where: string,
  max: number,
  required: boolean,
  out: string[],
  sentences = 0,
) {
  if (v === undefined) {
    if (required) out.push(`${where}: text in English and German (en, de) is missing`);
    return;
  }
  if (!isObj(v)) {
    out.push(`${where}: expected en and de`);
    return;
  }
  for (const lang of ["en", "de"]) {
    const t = v[lang];
    if (typeof t !== "string" || !t.trim()) {
      out.push(`${where}: the ${lang === "en" ? "English" : "German"} text (${lang}) is missing`);
      continue;
    }
    if (t.length > max) out.push(`${where}.${lang}: ${t.length} characters, at most ${max}`);
    if (CONTROL.test(t)) out.push(`${where}.${lang}: control characters or angle brackets`);
    if (sentences && (t.match(SENTENCE_END)?.length ?? 0) > sentences)
      out.push(`${where}.${lang}: at most ${sentences} sentences`);
  }
  for (const k of Object.keys(v))
    if (k !== "en" && k !== "de" && !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(k))
      out.push(`${where}: unknown language "${k}"`);
}

const keyed = (v: unknown, what: string, out: string[]): Obj[] => {
  if (!Array.isArray(v)) {
    out.push(`a list of ${what} is expected`);
    return [];
  }
  const seen = new Set<string>();
  return v.filter((x, i): x is Obj => {
    if (!isObj(x)) {
      out.push(`${what} ${i + 1}: an object is expected`);
      return false;
    }
    const key = typeof x.key === "string" ? x.key : "";
    if (!KEY.test(key)) out.push(`${what} ${i + 1}: key in lower-case letters, digits and _`);
    else if (seen.has(key)) out.push(`${what} "${key}": the key is there twice`);
    seen.add(key);
    return true;
  });
};

/** Tours: a few steps, each pointing at anchors of the app. */
export function checkTours(content: unknown, anchors: readonly Anchor[]): string[] {
  const out: string[] = [];
  let afterInstall = 0;
  for (const t of keyed(content, "tour", out)) {
    const where = `tour "${t.key}"`;
    bilingual(t.title, `${where}.title`, 60, true, out);
    bilingual(t.description, `${where}.description`, 200, true, out);
    bilingual(t.end, `${where}.end`, 200, false, out);
    if (t.start !== undefined && t.start !== "afterInstall" && t.start !== "manual")
      out.push(`${where}.start: afterInstall or manual`);
    if (t.start === "afterInstall" && ++afterInstall === 2)
      out.push(`${where}: only one tour per package may start after installing`);
    audience(t.for, where, out);
    if (t.open !== undefined && (typeof t.open !== "string" || !PAGE.test(t.open)))
      out.push(`${where}.open: a page of the app, e.g. /workbench/backup`);
    const steps = keyed(t.steps, `${where} step`, out);
    if (!steps.length || steps.length > 12) out.push(`${where}: 1 to 12 steps`);
    for (const s of steps) {
      const ws = `${where} step "${s.key}"`;
      audience(s.for, ws, out);
      bilingual(s.title, `${ws}.title`, 60, true, out);
      bilingual(s.text, `${ws}.text`, 200, true, out);
      const targets = s.target === undefined ? [] : Array.isArray(s.target) ? s.target : [s.target];
      for (const z of targets)
        if (typeof z !== "string" || !anchorKnown(z, anchors))
          out.push(`${ws}: unknown anchor "${String(z)}"`);
      // Where the element is, for screen readers.
      bilingual(s.place, `${ws}.place`, 200, targets.length > 0, out);
    }
  }
  return out;
}

/** Tips: one or two sentences, pointing at exactly one of an anchor, a tour of the package, or a manual page. */
export function checkTips(
  content: unknown,
  anchors: readonly Anchor[],
  m: Pick<Manifest, "version">,
  tours: readonly string[] = [],
): string[] {
  const out: string[] = [];
  for (const t of keyed(content, "tip", out)) {
    const where = `tip "${t.key}"`;
    bilingual(t.text, `${where}.text`, 160, true, out, 2);
    audience(t.for, where, out);
    if (
      t.area !== undefined &&
      (typeof t.area !== "string" || !KEY.test(t.area.replace(/-/g, "_")))
    )
      out.push(`${where}.area: the name of an area, e.g. backup`);
    const ways = ["target", "tour", "manual"].filter((k) => k in t);
    if (ways.length !== 1) out.push(`${where}: exactly one of target (anchor), tour or manual`);
    if (typeof t.target === "string") {
      const a = anchorKnown(t.target, anchors);
      if (!a) out.push(`${where}: unknown anchor "${t.target}"`);
      else if (!a.page)
        out.push(`${where}: the anchor "${t.target}" has no fixed page; a tip cannot point at it`);
    } else if ("target" in t) out.push(`${where}.target: the name of an anchor`);
    if ("tour" in t && (typeof t.tour !== "string" || !tours.includes(t.tour)))
      out.push(`${where}: unknown tour "${String(t.tour)}"; only tours of this package`);
    if (
      "manual" in t &&
      (typeof t.manual !== "string" || !/^\/[a-z0-9/_.#-]{1,200}$/.test(t.manual))
    )
      out.push(`${where}.manual: a path in the app's manual, e.g. /admin/packages/`);
    if (t.since !== undefined) {
      if (typeof t.since !== "string" || !VERSION.test(t.since))
        out.push(`${where}.since: a version`);
      else if (compareVersions(t.since, m.version) > 0)
        out.push(`${where}.since: ${t.since} is newer than the package (${m.version})`);
    }
  }
  return out;
}

/** A language pack: language code, machine-translated or reviewed, and the app version of its texts. */
export function checkLanguage(content: unknown): string[] {
  if (!isObj(content)) return ["an object with code is expected"];
  const out: string[] = [];
  if (typeof content.code !== "string" || !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(content.code))
    out.push("code: a language code, e.g. fr or pt-BR");
  if (content.machine !== undefined && typeof content.machine !== "boolean")
    out.push("machine: true or false");
  if (
    content.reviewedBy !== undefined &&
    (typeof content.reviewedBy !== "string" || CONTROL.test(content.reviewedBy))
  )
    out.push("reviewedBy: a name or GitHub name");
  if (content.app !== undefined && (typeof content.app !== "string" || !VERSION.test(content.app)))
    out.push("app: the app version the texts belong to");
  if (!isObj(content.texts)) out.push("texts: a map of text key to text");
  else
    for (const [k, v] of Object.entries(content.texts))
      if (typeof v !== "string" || v.length > 2000)
        out.push(`texts.${k}: a text of at most 2000 characters`);
  return out;
}

/** A region: country code and German and English names. Apps add their own region data through `kindChecks`. */
export function checkRegion(content: unknown): string[] {
  if (!isObj(content)) return ["an object with code is expected"];
  const out: string[] = [];
  if (typeof content.code !== "string" || !/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(content.code))
    out.push("code: a country code (ISO 3166), e.g. DE or DE-BY");
  bilingual(content.name, "name", 60, true, out);
  return out;
}

/**
 * Checks of the built-in kinds for `CheckOptions.kindChecks`. Tips may point at tours of the same package,
 * so the tours file is passed in when the package has one.
 */
export function builtInKindChecks(
  anchors: readonly Anchor[],
  tourKeys: (m: Manifest) => string[] = () => [],
): Record<string, (content: unknown, m: Manifest) => string[]> {
  return {
    tours: (c) => checkTours(c, anchors),
    tips: (c, m) => checkTips(c, anchors, m, tourKeys(m)),
    language: (c) => checkLanguage(c),
    region: (c) => checkRegion(c),
  };
}
