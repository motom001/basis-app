// From Ablago (motom001/dms), server/src/notfall/notfallblatt.ts and shared/src/notfallcode.ts.
import { randomInt } from "node:crypto";
import { type PdfBlock, textPdf } from "./pdf.js";
import { type Locale, type TextKey, text } from "./texts.js";
import { withoutSlash } from "../trim.js";

/** Characters of an emergency code: digits 2–9 and capitals without I and O – 32, so 5 bits each. */
export const EMERGENCY_CODE_CHARACTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** 28 characters, 140 bits: guessing gets nowhere. */
export const EMERGENCY_CODE_LENGTH = 28;

/** A new emergency code (only shown on the sheet; only its hash is stored). */
export function newEmergencyCode(): string {
  let code = "";
  for (let i = 0; i < EMERGENCY_CODE_LENGTH; i++)
    code += EMERGENCY_CODE_CHARACTERS[randomInt(EMERGENCY_CODE_CHARACTERS.length)];
  return code;
}

/** Input made uniform: capitals, without spaces and hyphens. null = cannot be an emergency code. */
export function normalizeEmergencyCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 100) return null;
  const code = input.toUpperCase().replace(/[\s\-–_.]+/gu, "");
  if (code.length !== EMERGENCY_CODE_LENGTH) return null;
  for (const c of code) if (!EMERGENCY_CODE_CHARACTERS.includes(c)) return null;
  return code;
}

/** For copying by hand: `ABCD-EFGH-…`. */
export const codeInGroups = (code: string): string => (code.match(/.{1,4}/gu) ?? []).join("-");

/** In groups of four, easy to copy; spaces do not count when it is typed in. */
export const inGroups = (value: string): string => (value.match(/.{1,4}/gu) ?? []).join(" ");

/** Characters that are easily confused on paper, and what is written about them. */
export const CONFUSABLE: Readonly<Record<string, TextKey>> = {
  "0": "charZero",
  O: "charCapitalO",
  o: "charSmallO",
  l: "charSmallL",
  I: "charCapitalI",
  "1": "charOne",
  "-": "charMinus",
  _: "charUnderscore",
};

/** The line under the key: per group the confusable characters in it, such as `group 3: 0 zero, l small L`. */
export function confusedLine(locale: Locale, keyText: string): string | null {
  const parts: string[] = [];
  inGroups(keyText)
    .split(" ")
    .forEach((group, i) => {
      const found = [...new Set([...group].filter((c) => CONFUSABLE[c]))];
      if (found.length)
        parts.push(
          `${text(locale, "sheetGroup", { n: i + 1 })}: ${found.map((c) => `${c} ${text(locale, CONFUSABLE[c]!)}`).join(", ")}`,
        );
    });
  return parts.length ? `${text(locale, "sheetConfused")} ${parts.join(" · ")}` : null;
}

/**
 * An address for the sheet: never with user and password, never with `http://` in front (only https stays
 * written out, #814).
 */
export function sheetAddress(address: string): string {
  let value = address.trim();
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    value = withoutSlash(url.toString());
  } catch {
    // not a URL: as typed
  }
  return /^https:\/\//iu.test(value) ? value : value.replace(/^[a-z][a-z0-9+.-]*:\/\//iu, "");
}

export interface SheetData {
  locale: Locale;
  app: string;
  version: string;
  /** Who downloads it. */
  by: string;
  at: number;
  /** IANA time zone for the date; default the process's. */
  timeZone?: string;
  keyText: string;
  fingerprint: string;
  /** Public address of the app, or empty when not set. */
  address: string;
  /** The path of the emergency page, such as `/emergency`. */
  emergencyPath: string;
  code: string;
  /** Trusted people (#350) under "Whom to ask?"; none: no such part. */
  trusted?: readonly { name: string; email: string; note: string }[];
}

/** The paragraphs of the sheet (testable without PDF). */
export function sheetBlocks(d: SheetData): PdfBlock[] {
  const t = (key: TextKey, values: Record<string, string | number> = {}) =>
    text(d.locale, key, { app: d.app, ...values });
  const zone = d.timeZone ? { timeZone: d.timeZone } : {};
  const date = new Date(d.at).toLocaleString(d.locale === "de" ? "de-DE" : "en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    ...zone,
  });
  const short = new Date(d.at).toLocaleDateString(d.locale === "de" ? "de-DE" : "en-GB", {
    dateStyle: "medium",
    ...zone,
  });
  const address = d.address ? sheetAddress(d.address) : "";
  const confused = confusedLine(d.locale, d.keyText);
  const blocks: PdfBlock[] = [
    { text: `${t("sheetTitle")} · ${d.app}`, font: "bold", size: 20 },
    { text: t("sheetCreated", { date, name: d.by, version: d.version }), size: 9, before: 2 },
    { text: t("sheetIntro"), before: 12 },
    { text: t("sheetKey"), font: "bold", size: 13, before: 18 },
    { text: inGroups(d.keyText), font: "mono", size: 15, before: 4 },
  ];
  if (confused) blocks.push({ text: confused, size: 8, before: 2 });
  blocks.push(
    { text: t("sheetKeyHint"), size: 9, before: 4 },
    { text: `${t("sheetFingerprint")}: ${d.fingerprint}`, font: "bold", before: 10 },
    { text: t("sheetFingerprintHint"), size: 9 },
    { text: t("sheetApp"), font: "bold", size: 13, before: 18 },
    { text: `${t("sheetAddress")}: ${address || t("sheetAddressNone")}`, before: 4 },
    { text: t("sheetLockedOut"), font: "bold", size: 13, before: 18 },
    {
      text: address ? t("sheetCodeText") : t("sheetCodeNoAddress", { path: d.emergencyPath }),
      before: 4,
    },
  );
  if (address) blocks.push({ text: `${address}${d.emergencyPath}`, font: "bold", before: 4 });
  blocks.push(
    { text: codeInGroups(d.code), font: "mono", size: 14, before: 6 },
    { text: t("sheetCodeHint"), size: 9, before: 4 },
  );
  if (d.trusted?.length) {
    // Small, so that ten people with their notes still fit on the one page.
    blocks.push(
      { text: t("sheetWhom"), font: "bold", size: 11, before: 8 },
      { text: t("sheetWhomText"), size: 8, before: 1 },
    );
    for (const p of d.trusted)
      blocks.push({
        text: [`${p.name} · ${p.email}`, p.note].filter(Boolean).join(" – "),
        size: 8,
        before: 1,
      });
  }
  blocks.push({
    text: t("sheetFooter", { date: short }),
    size: 8,
    before: d.trusted?.length ? 4 : 30,
  });
  return blocks;
}

/** The emergency sheet as a one-page PDF. */
export function sheetPdf(d: SheetData): Buffer {
  return textPdf(sheetBlocks(d), { title: `${text(d.locale, "sheetTitle")} ${d.app}` });
}
