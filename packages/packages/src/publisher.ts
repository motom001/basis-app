/**
 * Origin and publisher of a package. From Ablago (motom001/dms), path server/src/pakete/verwaltung/herkunft.ts.
 *
 * Rules:
 * - An installed package is never replaced by one with the same id from another publisher.
 * - The app's own publisher id counts only from the official catalogue with a valid signature (or a file whose
 *   checksum stands there). Anyone else naming it is refused.
 * - Other publishers are shown as "publisher according to the package, not checked".
 * - An add-on (`main.addon`) must have the publisher of its main package.
 */
import { mainPackage } from "./ids.js";
import type { Origin } from "./versions.js";

/**
 * What the signature says about a catalogue, a bundle or an uploaded package. The preview shows it as "Origin".
 *
 * - project: validly signed by the app's project (official catalogue, or a bundle made from it)
 * - provider: validly signed with the confirmed key of an own catalogue
 * - unsigned: no signature; invalid: a signature, but not valid (in the log)
 * - unchecked: the signature of the official catalogue could not be fetched
 * - file: an uploaded package without a signed catalogue
 */
export interface OriginCheck {
  kind: "project" | "provider" | "unsigned" | "invalid" | "unchecked" | "file";
  /** Proven to come from the official catalogue: only with a valid signature. */
  official: boolean;
  /** `created` of the signed catalogue. */
  created?: string;
  /** Older than the limit (offline bundle only). */
  old?: boolean;
  /** Fingerprint of the provider's key (own catalogue). */
  fingerprint?: string;
  /** The provider changed its key in order (new key signed with the old one). */
  keyChange?: boolean;
  /** Uploaded package: its checksum stands in the official catalogue, in this version. */
  catalogueVersion?: string;
  /** The app still has test keys in place of its project's real keys. */
  test?: boolean;
  /** The origin must be confirmed before installing. */
  confirm: boolean;
}

/** What the publisher rules need to know about an installed package. */
export interface InstalledOrigin {
  id: string;
  name: string;
  origin: Origin;
  publisher?: string | null;
  /** false: installed without a valid signature, so the publisher is unknown. */
  publisherChecked?: boolean;
}

/** Where a package to install comes from. */
export interface IncomingSource {
  origin?: Origin;
  check?: OriginCheck;
}

export interface PublisherContext {
  /** The app's own publisher id, e.g. `app.ablago`. */
  appPublisher: string;
  /** Address of the official catalogue. */
  officialUrl: string;
}

/** A reason in text-key form, translated by the caller. */
export interface Refusal {
  key: string;
  values: Record<string, string>;
}

/**
 * Publisher of a package that names none: from the official catalogue (signed) it is the app's project, otherwise
 * unknown (null). With a check, only a valid signature counts; without (older installs) the origin does.
 */
export function defaultPublisher(
  c: PublisherContext,
  origin?: Origin,
  check?: OriginCheck,
): string | null {
  if (check) return check.kind === "project" || check.catalogueVersion ? c.appPublisher : null;
  return origin?.kind === "catalogue" && origin.url === c.officialUrl ? c.appPublisher : null;
}

/** Publisher of an installed package: stored, or for older installs from its origin. */
export function publisherOf(c: PublisherContext, p: InstalledOrigin): string | null {
  return p.publisher ?? (p.publisherChecked === false ? null : defaultPublisher(c, p.origin));
}

/** Does an installed package satisfy a dependency of a package from this publisher? Same or the app's own. */
export function publisherFits(
  c: PublisherContext,
  installed: InstalledOrigin,
  publisher: string | null,
): boolean {
  const h = publisherOf(c, installed);
  return !publisher || h === publisher || h === c.appPublisher;
}

/**
 * Publisher of an incoming package and whether it is checked. The app's own id is accepted only with proof
 * (official, signed); a package naming it otherwise is refused.
 */
export function incomingPublisher(
  c: PublisherContext,
  claimed: string | undefined,
  source: IncomingSource,
): { publisher: string | null; checked: boolean } | Refusal {
  const proven = defaultPublisher(c, source.origin, source.check) === c.appPublisher;
  if (claimed === c.appPublisher && !proven)
    return { key: "publisher.appOnlyOfficial", values: { publisher: claimed } };
  if (proven) return { publisher: c.appPublisher, checked: true };
  return { publisher: claimed ?? null, checked: false };
}

/**
 * Same id as an installed package but another publisher: the reason it is not installed nor taken as an update.
 * If the installed package's publisher is unknown, the source decides as before (updates only from its catalogue).
 */
export function otherPublisher(
  c: PublisherContext,
  claimed: string | undefined,
  installed: InstalledOrigin,
  source: IncomingSource = {},
): Refusal | null {
  const before = publisherOf(c, installed);
  const now = claimed ?? defaultPublisher(c, source.origin, source.check);
  return before && before !== now
    ? {
        key: "publisher.other",
        values: { id: installed.id, name: installed.name, before, now: now ?? "" },
      }
    : null;
}

/** An add-on (`main.addon`) must share the publisher of its main package. */
export function addonPublisher(
  id: string,
  publisher: string | null,
  mainPublisher: string | null | undefined,
): Refusal | null {
  const main = mainPackage(id);
  if (!main || mainPublisher === undefined) return null;
  return publisher !== mainPublisher
    ? {
        key: "publisher.addon",
        values: { id, main, publisher: publisher ?? "", mainPublisher: mainPublisher ?? "" },
      }
    : null;
}
