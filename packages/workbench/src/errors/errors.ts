/**
 * Reported errors (#69): errors of the browser and the server, grouped by cause. After Ablago
 * (motom001/dms), paths server/src/system/fehlermeldungen.ts and web/src/werkbank/Fehlermeldungen.tsx,
 * extended from reports of people to errors the app catches by itself.
 *
 * No personal data or secrets: messages and stacks are scrubbed (e-mail addresses, tokens, keys,
 * long numbers and ids, query strings) before they are grouped or kept. Browser-safe, no Node here.
 */

export type ErrorSource = "browser" | "server";

/** What the browser or the server sends about one error. */
export interface ErrorInput {
  readonly source: ErrorSource;
  /** e.g. "TypeError". */
  readonly name: string;
  readonly message: string;
  readonly stack?: string;
  /** Workbench area or page path where it happened, e.g. "rooms" or "/rooms/:id". */
  readonly area?: string;
  /** Version of the app (browser bundle or server). */
  readonly version?: string;
}

/** Errors of one cause. */
export interface ErrorGroup {
  /** Fingerprint of the cause. */
  readonly id: string;
  readonly source: ErrorSource;
  readonly name: string;
  readonly message: string;
  /** The first frames of the stack, scrubbed. */
  readonly stack: string;
  readonly count: number;
  readonly first: string;
  readonly last: string;
  /** Versions in which it happened, newest last (at most 10). */
  readonly versions: readonly string[];
  /** Areas where it happened (at most 10). */
  readonly areas: readonly string[];
  readonly done: string | null;
  readonly doneBy: string | null;
}

export const MESSAGE_MAX = 500;
export const STACK_LINES = 8;
const LIST_MAX = 10;

const RULES: readonly [RegExp, string][] = [
  // e-mail addresses
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/gu, "<email>"],
  // bearer tokens, JWTs and keys
  [
    /\b(bearer|token|key|secret|password|passwort|apikey|api_key|authorization)\b\s*[:=]?\s*\S+/giu,
    "$1=<hidden>",
  ],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/gu, "<token>"],
  // query strings and fragments of URLs
  [/(https?:\/\/[^\s?#"']+)[?#][^\s"')]*/gu, "$1"],
  // ids: uuids, long hex, long numbers
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu, "<id>"],
  [/\b[0-9a-f]{16,}\b/giu, "<hex>"],
  [/\b\d{5,}\b/gu, "<n>"],
  // IPv4 addresses
  [/\b\d{1,3}(\.\d{1,3}){3}\b/gu, "<ip>"],
];

/** Removes what could be personal or secret. */
export function scrub(text: string): string {
  return RULES.reduce((t, [pattern, replace]) => t.replace(pattern, replace), text);
}

/** Message for grouping: numbers and quoted values vary, the cause does not. */
const shape = (message: string) =>
  scrub(message)
    .replace(/"[^"]*"|'[^']*'|`[^`]*`/gu, "<v>")
    .replace(/\b\d+\b/gu, "<n>")
    .trim();

/** Stack frames without line numbers that change with every build, and without hashes in file names. */
export function stackFrames(stack: string | undefined, lines = STACK_LINES): string {
  if (!stack) return "";
  return scrub(stack)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("at ") || /@/u.test(l))
    .slice(0, lines)
    .join("\n");
}
const shapeFrame = (frame: string) =>
  frame
    .replace(/:\d+:\d+\)?$/u, "")
    .replace(/[-.][0-9a-zA-Z_]{8,}\.(m?js)/gu, ".$1")
    .replace(/\?[^\s)]*/gu, "");

/** FNV-1a, 64 bits as two 32-bit halves; enough to group, no crypto needed. */
function hash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** The cause: source, name, the shape of the message and the first frame of the app. */
export function fingerprint(
  input: Pick<ErrorInput, "source" | "name" | "message" | "stack">,
): string {
  const first = stackFrames(input.stack, 1);
  return hash([input.source, input.name, shape(input.message), shapeFrame(first)].join("\n"));
}

/** Cleans what came in: limits, scrubbing; `null` when it is not an error report at all. */
export function cleanInput(value: unknown): ErrorInput | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.source !== "browser" && v.source !== "server") return null;
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  const name = text(v.name, 80).replace(/[^\w.$ -]/gu, "") || "Error";
  const message = scrub(text(v.message, MESSAGE_MAX * 2)).slice(0, MESSAGE_MAX);
  if (!message && !v.stack) return null;
  const area = text(v.area, 120);
  const version = text(v.version, 60);
  const stack = typeof v.stack === "string" ? stackFrames(v.stack.slice(0, 20_000)) : "";
  return {
    source: v.source,
    name,
    message,
    ...(stack ? { stack } : {}),
    ...(area ? { area: scrub(area) } : {}),
    ...(version ? { version } : {}),
  };
}

/** Adds one occurrence to a group (or starts it). */
export function addTo(group: ErrorGroup | undefined, input: ErrorInput, at: string): ErrorGroup {
  const add = (list: readonly string[], value: string | undefined) =>
    value === undefined || value === ""
      ? list
      : [...list.filter((x) => x !== value), value].slice(-LIST_MAX);
  if (!group)
    return {
      id: fingerprint(input),
      source: input.source,
      name: input.name,
      message: input.message,
      stack: stackFrames(input.stack),
      count: 1,
      first: at,
      last: at,
      versions: add([], input.version),
      areas: add([], input.area),
      done: null,
      doneBy: null,
    };
  return {
    ...group,
    // The latest wording and stack win: they come from the newest version.
    message: input.message || group.message,
    stack: stackFrames(input.stack) || group.stack,
    count: group.count + 1,
    last: at,
    versions: add(group.versions, input.version),
    areas: add(group.areas, input.area),
    // It came back after it was marked done: open again.
    done: null,
    doneBy: null,
  };
}

/* ---------- A prefilled GitHub issue ---------- */

/** GitHub cuts long addresses; stay well below. */
export const ISSUE_URL_MAX = 7500;

export interface IssueDraft {
  readonly title: string;
  readonly body: string;
  readonly labels?: readonly string[];
  /** File name of an issue template, e.g. "bug.yml" or "fehler.md". */
  readonly template?: string;
}

/**
 * The address of a new issue in the app's repository with title and body filled in. Nothing is
 * sent to GitHub: the person opens it and decides. A body that is too long is cut with a note.
 */
export function githubIssueUrl(repository: string, draft: IssueDraft): string {
  const repo = repository
    .replace(/^https:\/\/github\.com\//u, "")
    .replace(/\/$/u, "")
    .replace(/\.git$/u, "");
  const base = `https://github.com/${repo}/issues/new`;
  const make = (body: string) => {
    const query = new URLSearchParams({ title: draft.title.slice(0, 200), body });
    if (draft.template) query.set("template", draft.template);
    if (draft.labels?.length) query.set("labels", draft.labels.join(","));
    return `${base}?${query.toString()}`;
  };
  let body = draft.body;
  let url = make(body);
  while (url.length > ISSUE_URL_MAX && body.length > 200) {
    body = `${body.slice(0, Math.floor(body.length * 0.8))}\n\n… (shortened)`;
    url = make(body);
  }
  return url;
}

/** Title and Markdown body of an issue for an error group; versions and frames only. */
export function errorIssue(
  group: ErrorGroup,
  app: { readonly name: string; readonly version: string },
): IssueDraft {
  const lines = [
    `**${group.name}**: ${group.message}`,
    "",
    `| | |`,
    `| --- | --- |`,
    `| App | ${app.name} ${app.version} |`,
    `| Where | ${group.source}${group.areas.length ? ` (${group.areas.join(", ")})` : ""} |`,
    `| How often | ${String(group.count)} times, ${group.first.slice(0, 16).replace("T", " ")} to ${group.last.slice(0, 16).replace("T", " ")} UTC |`,
    `| Versions | ${group.versions.join(", ") || "unknown"} |`,
    "",
    ...(group.stack ? ["```", group.stack, "```"] : []),
  ];
  return { title: `${group.name}: ${group.message}`.slice(0, 120), body: lines.join("\n") };
}
