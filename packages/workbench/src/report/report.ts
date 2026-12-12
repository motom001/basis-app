/**
 * Report a problem (#77): what a person sends, with the technical details filled in. From Ablago
 * (motom001/dms), paths web/src/profil/FehlerMelden.tsx, MeineMeldungen.tsx and
 * server/src/system/fehlermeldungen.ts. Browser-safe, no Node here.
 *
 * The person sees exactly what is sent. No passwords, tokens or contents: page addresses lose
 * their ids and query strings, errors are scrubbed (see `../errors/errors.ts`).
 */
import { scrub, type ErrorInput } from "../errors/errors.js";

export const TEXT_MAX = 5000;
export const IMAGES_MAX = 2;
/** Per image, after reading. */
export const IMAGE_BYTES = 5 * 1024 * 1024;
export const PAGES_MAX = 25;
export const ERRORS_MAX = 10;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export interface TechnicalDetails {
  readonly app: { readonly name: string; readonly version: string; readonly commit?: string };
  readonly packages: readonly { readonly id: string; readonly version: string }[];
  readonly browser: string;
  readonly device: string;
  readonly screen: string;
  readonly window: string;
  readonly language: string;
  readonly timeZone: string;
  /** The last visited pages, oldest first, without ids or query strings. */
  readonly pages: readonly string[];
  /** The last errors of the browser, oldest first. */
  readonly errors: readonly Pick<ErrorInput, "name" | "message" | "area">[];
}

export interface ReportImage {
  readonly nr: number;
  readonly name: string;
  readonly type: string;
  readonly size: number;
}

/** A report as the admins see it. */
export interface Report {
  readonly id: string;
  /** Account (id) of the person; `null` when it was removed. */
  readonly account: string | null;
  readonly created: string;
  readonly text: string;
  readonly details: TechnicalDetails | Readonly<Record<string, unknown>>;
  readonly images: readonly ReportImage[];
  readonly done: string | null;
  readonly doneBy: string | null;
}

/** One line of "My reports": the beginning of the text, or none when the admins removed it. */
export interface MyReport {
  readonly id: string;
  readonly created: string;
  readonly beginning: string | null;
  readonly done: string | null;
}

const BEGINNING_MAX = 120;
export const beginningOf = (text: string) => {
  const t = text.replace(/\s+/gu, " ").trim();
  return t.length > BEGINNING_MAX ? `${t.slice(0, BEGINNING_MAX - 1).trimEnd()}…` : t;
};

/** A page address without ids, numbers, query strings or fragments. */
export function cleanPath(path: string): string {
  const [bare = ""] = path.split(/[?#]/u);
  return scrub(bare)
    .split("/")
    .map((part) =>
      /^[0-9a-f]{8,}$/iu.test(part) ||
      /^\d+$/u.test(part) ||
      /^[0-9a-f-]{20,}$/iu.test(part) ||
      part.includes("<")
        ? ":id"
        : part,
    )
    .join("/")
    .slice(0, 200);
}

/** The last visited pages, for the technical details. */
export interface PageTrail {
  visit(path: string): void;
  pages(): readonly string[];
}

export function createPageTrail(max = PAGES_MAX): PageTrail {
  let pages: string[] = [];
  return {
    visit(path) {
      const clean = cleanPath(path);
      if (pages.at(-1) === clean) return;
      pages = [...pages, clean].slice(-max);
    },
    pages: () => pages,
  };
}

/** Limits what the server takes from the details: small plain values only. */
export function limitDetails(value: unknown, depth = 0): unknown {
  if (value == null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return scrub(value.slice(0, 1000));
  if (depth > 4) return undefined;
  if (Array.isArray(value)) return value.slice(0, 30).map((x) => limitDetails(x, depth + 1));
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .slice(0, 40)
        .map(([k, x]) => [k.slice(0, 60), limitDetails(x, depth + 1)]),
    );
  return undefined;
}

/** The details as plain lines, the same the person sees before sending. */
export function detailsLines(details: TechnicalDetails): string[] {
  return [
    `App: ${details.app.name} ${details.app.version}${details.app.commit ? ` (${details.app.commit.slice(0, 7)})` : ""}`,
    `Packages: ${details.packages.map((p) => `${p.id} ${p.version}`).join(", ") || "–"}`,
    `Browser: ${details.browser}`,
    `Device: ${details.device}`,
    `Screen: ${details.screen}, window: ${details.window}`,
    `Language: ${details.language}, time zone: ${details.timeZone}`,
    `Last pages: ${details.pages.join(" → ") || "–"}`,
    ...(details.errors.length
      ? [
          "Last errors:",
          ...details.errors.map((e) => `- ${e.name}: ${e.message}${e.area ? ` (${e.area})` : ""}`),
        ]
      : ["Last errors: –"]),
  ];
}

/** For "Copy to clipboard" (e-mail): the person's text, then the details. */
export function reportText(text: string, details: TechnicalDetails): string {
  return [text.trim(), "", "--- Technical details ---", ...detailsLines(details)].join("\n");
}

/** Markdown for a GitHub issue: description, version block and details. Never images or the account. */
export function reportIssue(report: Pick<Report, "text" | "details" | "created">): {
  title: string;
  body: string;
} {
  const d = report.details as TechnicalDetails;
  const first = report.text.split("\n")[0]?.trim() ?? "";
  const known = typeof d.app === "object" && d.app !== null;
  const body = [
    report.text.trim(),
    "",
    "### Version",
    "",
    known
      ? `${d.app.name} ${d.app.version}${d.app.commit ? ` (${d.app.commit.slice(0, 7)})` : ""}`
      : "unknown",
    "",
    "### Details",
    "",
    "```",
    ...(known ? detailsLines(d) : [JSON.stringify(report.details, null, 2)]),
    "```",
    "",
    `Reported on ${report.created.slice(0, 10)}.`,
  ].join("\n");
  return { title: first.slice(0, 100) || "Problem reported from the app", body };
}

/** Type of an image from its first bytes; `null` for anything else (the name and the claim count for nothing). */
export function imageType(bytes: Uint8Array): (typeof IMAGE_TYPES)[number] | null {
  const at = (i: number) => bytes[i] ?? -1;
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return "image/png";
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (
    at(0) === 0x52 &&
    at(1) === 0x49 &&
    at(2) === 0x46 &&
    at(3) === 0x46 &&
    at(8) === 0x57 &&
    at(9) === 0x45 &&
    at(10) === 0x42 &&
    at(11) === 0x50
  )
    return "image/webp";
  return null;
}
