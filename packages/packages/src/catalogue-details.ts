/**
 * What a catalogue says about a package beyond installing it: countries, badges, access, where it helps and the
 * service behind it. English names, and Ablago's German ones. From Ablago (motom001/dms), shared/src/pakete.
 */
import { VERSION, isPublisher } from "./ids.js";
import type { Named } from "./catalogue.js";

/** What the registry's CI writes about a package every day. */
export interface CatalogueBadges {
  /** Maintained by the project, by the community, or by nobody any more. */
  care?: "project" | "community" | "orphaned";
  /** Date (YYYY-MM-DD), only for orphaned packages. */
  orphanedSince?: string;
  /** Newest app version when the badges were written; the next fields are about it. */
  app?: string;
  /** The current version of the package fits it. */
  fits?: boolean;
  tests?: "passed" | "failed";
  /** When the tests ran (ISO). */
  checked?: string;
}

/** What the code of a version reaches, so that an app can show it before it loads the archive. */
export interface CatalogueAccess {
  /** Fixed hosts on the internet. */
  network: string[];
  /** Addresses the admin fills in. */
  addresses: Named[];
  /** Addresses every user fills in for themselves. */
  userAddresses?: Named[];
  /** Built-in helpers of the app that the code uses. */
  interfaces: string[];
  publisher?: string;
}

/** Where a version helps, so that an app can offer the package there. */
export interface CatalogueHelp {
  /** Actions on things of another package: its type as `package:key`, the action's name and the fields it needs. */
  types?: Array<{ type: string; name: string; fields: string[] }>;
  /** File types (MIME) it makes searchable. */
  fullText?: string[];
  /** File types (MIME) it makes viewable. */
  convert?: string[];
}

/** `free` stands alone; the others may come together. */
export type ServiceCost = "free" | "allowance" | "once" | "subscription" | "usage";

/** The service on the internet that a version talks to: who runs it and what it costs. */
export interface CatalogueService {
  provider: string;
  /** Country of the provider's seat. */
  seat: string;
  costs: ServiceCost[];
  /** The costs in one sentence, by language. */
  costsText?: Record<string, string>;
  /** Page with the prices; always there when the service may cost something. */
  prices?: string;
  privacy: string;
  /** Page with the provider's name and address. */
  imprint?: string;
  /** Country of the servers, or `SERVERS_NOT_NAMED`. */
  servers?: string;
  /** What is sent to the service, in one sentence, by language. */
  data?: Record<string, string>;
  /** Page about the data processing agreement (GDPR, article 28), or `AGREEMENT_NOT_NEEDED`. */
  agreement?: string;
}

/** The provider does not say in which country the servers are. */
export const SERVERS_NOT_NAMED = "not_named";
export const AGREEMENT_NOT_NEEDED = "not_needed";

const COUNTRIES_MAX = 50;
const LIST_MAX = 200;
const ADDRESSES_MAX = 50;
const HELP_TYPES_MAX = 50;
const HELP_ENTRIES_MAX = 100;
const NAME_MAX = 100;
const COSTS_TEXT_MAX = 200;
const DATA_TEXT_MAX = 300;
const URL_MAX = 300;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** First field that is there: the English name, then the German one. */
const pick = (o: Obj, en: string, de: string): unknown => (o[en] !== undefined ? o[en] : o[de]);
const translate = <T extends string>(v: unknown, words: Record<string, T>): T | undefined =>
  typeof v === "string" && Object.hasOwn(words, v) ? words[v] : undefined;

/** Country codes (ISO 3166-1 alpha-2); one that is not valid voids the list, then the package fits everywhere. */
export function readCountries(v: unknown): string[] | undefined {
  if (!Array.isArray(v) || !v.length || v.length > COUNTRIES_MAX) return undefined;
  if (!v.every((x): x is string => typeof x === "string" && /^[A-Z]{2}$/.test(x))) return undefined;
  return [...new Set(v)];
}

const CARE = {
  project: "project",
  offiziell: "project",
  community: "community",
  orphaned: "orphaned",
  verwaist: "orphaned",
} as const;
const TESTS = { passed: "passed", gruen: "passed", failed: "failed", rot: "failed" } as const;

/** Badges that are not valid are left out one by one. */
export function readBadges(v: unknown): CatalogueBadges | undefined {
  if (!isObj(v)) return undefined;
  const r: CatalogueBadges = {};
  const care = translate(pick(v, "care", "pflege"), CARE);
  if (care) r.care = care;
  const since = pick(v, "orphanedSince", "verwaistSeit");
  if (care === "orphaned" && typeof since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(since))
    r.orphanedSince = since;
  const app = pick(v, "app", "ablago");
  if (typeof app === "string" && VERSION.test(app)) {
    r.app = app;
    const fits = pick(v, "fits", "passt");
    if (typeof fits === "boolean") r.fits = fits;
    const tests = translate(v.tests, TESTS);
    const checked = pick(v, "checked", "geprueft");
    if (tests) {
      r.tests = tests;
      if (typeof checked === "string" && !Number.isNaN(Date.parse(checked))) r.checked = checked;
    }
  }
  return Object.keys(r).length ? r : undefined;
}

function readTexts(v: unknown): string[] | null {
  return Array.isArray(v) &&
    v.length <= LIST_MAX &&
    v.every((x): x is string => typeof x === "string" && x.length <= 300)
    ? v
    : null;
}

function readAddresses(v: unknown): Named[] | null {
  if (!Array.isArray(v) || v.length > ADDRESSES_MAX) return null;
  const r: Named[] = [];
  for (const x of v) {
    if (!isObj(x)) return null;
    const key = pick(x, "key", "schluessel");
    if (typeof key !== "string" || typeof x.name !== "string") return null;
    const de = typeof x.de === "string" ? x.de.trim() : "";
    r.push({ key, name: x.name || key, ...(de ? { de } : {}) });
  }
  return r;
}

/** One wrong entry voids the whole access: a part of it would look like less than the package reaches. */
export function readAccess(v: unknown): CatalogueAccess | undefined {
  if (!isObj(v)) return undefined;
  const network = readTexts(pick(v, "network", "netz"));
  const interfaces = readTexts(pick(v, "interfaces", "schnittstellen"));
  const addresses = readAddresses(pick(v, "addresses", "adressen"));
  const userAddresses = readAddresses(pick(v, "userAddresses", "adressenJeBenutzer") ?? []);
  if (!network || !interfaces || !addresses || !userAddresses) return undefined;
  const publisher = pick(v, "publisher", "herausgeber");
  if (publisher !== undefined && !isPublisher(publisher)) return undefined;
  return {
    network,
    addresses,
    ...(userAddresses.length ? { userAddresses } : {}),
    interfaces,
    ...(publisher ? { publisher } : {}),
  };
}

const entries = (v: unknown): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 200)
        .slice(0, HELP_ENTRIES_MAX)
    : [];

/** Entries that are not valid are left out. */
export function readHelp(v: unknown): CatalogueHelp | undefined {
  if (!isObj(v)) return undefined;
  const list = pick(v, "types", "mappentypen");
  const types = (Array.isArray(list) ? list.slice(0, HELP_TYPES_MAX) : []).flatMap((x: unknown) => {
    if (!isObj(x)) return [];
    const type = pick(x, "type", "typ");
    const name = typeof x.name === "string" ? x.name.trim().slice(0, NAME_MAX) : "";
    if (typeof type !== "string" || !type.includes(":") || !name) return [];
    return [{ type, name, fields: entries(pick(x, "fields", "felder")) }];
  });
  // "octet-stream" says nothing about a file.
  const fullText = entries(pick(v, "fullText", "volltext")).filter(
    (m) => m !== "application/octet-stream",
  );
  const convert = entries(pick(v, "convert", "umwandeln"));
  if (!types.length && !fullText.length && !convert.length) return undefined;
  return {
    ...(types.length ? { types } : {}),
    ...(fullText.length ? { fullText } : {}),
    ...(convert.length ? { convert } : {}),
  };
}

const COSTS: Record<string, ServiceCost> = {
  free: "free",
  kostenlos: "free",
  allowance: "allowance",
  freikontingent: "allowance",
  once: "once",
  einmalig: "once",
  subscription: "subscription",
  abo: "subscription",
  usage: "usage",
  nutzung: "usage",
};

const isText = (v: unknown, max: number): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= max && !/[<>]/.test(v);

function isHttps(v: unknown): v is string {
  if (typeof v !== "string" || v.length > URL_MAX) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}

function readCosts(v: unknown): ServiceCost[] | null {
  if (!Array.isArray(v) || !v.length) return null;
  const costs = new Set<ServiceCost>();
  for (const x of v) {
    const c = translate(x, COSTS);
    if (!c) return null;
    costs.add(c);
  }
  return costs.has("free") && costs.size > 1 ? null : [...costs];
}

function areTexts(v: unknown, max: number): v is Record<string, string> {
  return (
    isObj(v) &&
    Object.entries(v).every(([k, x]) => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(k) && isText(x, max))
  );
}

/** One wrong entry voids the whole service: nobody should decide on half of what it costs. */
export function readService(v: unknown): CatalogueService | undefined {
  if (!isObj(v)) return undefined;
  const provider = pick(v, "provider", "anbieter");
  const seat = pick(v, "seat", "ort");
  const costs = readCosts(pick(v, "costs", "kosten"));
  const costsText = pick(v, "costsText", "kostenText");
  const prices = pick(v, "prices", "preise");
  const privacy = pick(v, "privacy", "datenschutz");
  const imprint = pick(v, "imprint", "impressum");
  const place = pick(v, "servers", "serverstandort");
  const servers = place === "nicht_genannt" ? SERVERS_NOT_NAMED : place;
  const data = pick(v, "data", "daten");
  const contract = pick(v, "agreement", "auftragsverarbeitung");
  const agreement = contract === "nicht_noetig" ? AGREEMENT_NOT_NEEDED : contract;
  if (!isText(provider, NAME_MAX) || !isText(seat, NAME_MAX) || !costs || !isHttps(privacy))
    return undefined;
  if (costsText !== undefined && !areTexts(costsText, COSTS_TEXT_MAX)) return undefined;
  if (prices === undefined && !costs.includes("free")) return undefined;
  if (prices !== undefined && !isHttps(prices)) return undefined;
  if (imprint !== undefined && !isHttps(imprint)) return undefined;
  if (servers !== undefined && !isText(servers, NAME_MAX)) return undefined;
  if (data !== undefined && !areTexts(data, DATA_TEXT_MAX)) return undefined;
  if (agreement !== undefined && agreement !== AGREEMENT_NOT_NEEDED && !isHttps(agreement))
    return undefined;
  return {
    provider: provider.trim(),
    seat: seat.trim(),
    costs,
    ...(costsText && Object.keys(costsText).length ? { costsText } : {}),
    ...(prices ? { prices } : {}),
    privacy,
    ...(imprint ? { imprint } : {}),
    ...(servers ? { servers } : {}),
    ...(data ? { data } : {}),
    ...(agreement ? { agreement } : {}),
  };
}
