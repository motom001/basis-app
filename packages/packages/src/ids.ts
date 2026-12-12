/**
 * Ids of packages and publishers (from Ablago, motom001/dms, shared/src/kennungen.ts).
 *
 * - Package id: lower-case letters, digits and `_`, starts with a letter, up to 40 characters; plus at most one dot
 *   with an add-on part of up to 20, `<main>.<addon>`, e.g. `ocr.fra`, which means "extends the main package".
 * - Publisher: a reversed domain, e.g. `app.ablago`. ASCII only, no punycode, so nothing can look like an official
 *   publisher without being it. Always shown in full.
 */

export const PACKAGE_ID_MAX = 40;
export const PACKAGE_ADDON_MAX = 20;
export const PACKAGE_ID_PART = `[a-z][a-z0-9_]{1,${PACKAGE_ID_MAX - 1}}(?:\\.[a-z][a-z0-9_]{0,${PACKAGE_ADDON_MAX - 1}})?`;
export const PACKAGE_ID = new RegExp(`^${PACKAGE_ID_PART}$`);

/** `ocr.fra` → `ocr`; null without a dot. */
export function mainPackage(id: string): string | null {
  const i = id.indexOf(".");
  return i > 0 ? id.slice(0, i) : null;
}

export const PUBLISHER_MAX = 64;
export const PUBLISHER =
  /^[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?){1,9}$/;

export const isPublisher = (v: unknown): v is string =>
  typeof v === "string" && v.length <= PUBLISHER_MAX && PUBLISHER.test(v) && !v.includes("xn--");

export const VERSION = /^\d+\.\d+\.\d+$/;
export const RANGE = /^(>=|>|=|\^|~)?(\d+\.\d+\.\d+)( <(\d+\.\d+\.\d+))?$/;
