/**
 * Start problems (#388): what keeps an app from starting, said so that the person at the browser
 * can fix it without reading the container's log first.
 *
 * A {@link StartProblem} is an `Error` with a `code` and a few `facts` (a folder, user ids, a file
 * mode). The facts are chosen by the code that raises the problem and are safe to show on the
 * start page; the technical message of a cause never is (it may hold values from a database).
 *
 * {@link startProblemOf} turns the usual Node.js errors into a problem: no write rights, a full
 * disk, a database that does not answer. Anything else stays unknown, and the page names only the
 * step and points to the log.
 */
import { statSync } from "node:fs";
import type { Locale } from "./texts.js";

export type StartProblemCode =
  "data-not-writable" | "cannot-leave-root" | "disk-full" | "database-unreachable";

/** Values the page may show: folder, ids, mode, address. Never a message of a cause. */
export type StartProblemFacts = Record<string, string | number>;

export class StartProblem extends Error {
  override readonly name = "StartProblem";
  constructor(
    readonly code: StartProblemCode,
    message: string,
    readonly facts: StartProblemFacts = {},
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export function isStartProblem(error: unknown): error is StartProblem {
  return error instanceof StartProblem;
}

const NOT_WRITABLE = new Set(["EACCES", "EPERM", "EROFS"]);
const UNREACHABLE = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
]);

/**
 * The problem behind an error of the start, or `null` when it is not one the page can explain.
 * A {@link StartProblem} is returned as it is; Node.js errors are recognised by their `code`.
 */
export function startProblemOf(error: unknown): StartProblem | null {
  if (isStartProblem(error)) return error;
  if (!error || typeof error !== "object") return null;
  const e = error as { code?: unknown; path?: unknown; address?: unknown; port?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  const message = error instanceof Error ? error.message : String(error);
  if (NOT_WRITABLE.has(code) && typeof e.path === "string")
    return new StartProblem("data-not-writable", message, folderFacts(e.path), { cause: error });
  if (code === "ENOSPC" || code === "SQLITE_FULL")
    return new StartProblem(
      "disk-full",
      message,
      typeof e.path === "string" ? { dir: e.path } : {},
      { cause: error },
    );
  if (UNREACHABLE.has(code)) {
    const facts: StartProblemFacts = {};
    if (typeof e.address === "string") facts.address = e.address;
    if (typeof e.port === "number") facts.port = e.port;
    return new StartProblem("database-unreachable", message, facts, { cause: error });
  }
  return null;
}

/** The facts of a folder for the page: the folder, who runs the app and who owns the folder. */
export function folderFacts(
  dir: string,
  user: { uid: number; gid: number } = {
    uid: process.getuid?.() ?? -1,
    gid: process.getgid?.() ?? -1,
  },
): StartProblemFacts {
  let owner = "–";
  try {
    const s = statSync(dir);
    owner = `${s.uid}:${s.gid} (mode ${(s.mode & 0o777).toString(8)})`;
  } catch {
    /* missing */
  }
  return { dir, uid: user.uid, gid: user.gid, owner };
}

/** What the page says about a problem: a title, what happened and the steps that fix it. */
export interface StartProblemText {
  title: string;
  what: string;
  steps: string[];
}

type Texts = Record<StartProblemCode, StartProblemText>;

const en: Texts = {
  "data-not-writable": {
    title: "{app} cannot save anything",
    what: "{app} may not write its data folder {dir}. It runs as user {uid}:{gid}; the folder belongs to {owner}. Nothing you enter would be kept.",
    steps: [
      "On the computer that runs the container, give the folder to that user: sudo chown -R {uid}:{gid} <the folder you mounted at {dir}>",
      "Or use a named Docker volume instead of a folder. You need no chmod 777.",
    ],
  },
  "cannot-leave-root": {
    title: "{app} does not run as root",
    what: "The container starts as root only for a moment, to take over the data folder, and then switches to a normal user. It was not allowed to switch, so {app} stays off.",
    steps: [
      "Add these lines next to cap_drop: [ALL] in the compose file: cap_add: [SETUID, SETGID, CHOWN]",
      'Or start the container as a normal user, for example with user: "1000:1000".',
      "Then start the container again (docker compose up -d).",
    ],
  },
  "disk-full": {
    title: "The disk of {app} is full",
    what: "{app} could not write because there is no space left on the disk of its data folder.",
    steps: ["Free some space on that disk, or give the data folder a bigger disk."],
  },
  "database-unreachable": {
    title: "{app} cannot reach its database",
    what: "The database did not answer. It may still be starting, be stopped, or have another address.",
    steps: [
      "Look whether the database container runs (docker compose ps).",
      "Check the database's address in the settings of {app}.",
    ],
  },
};

const de: Texts = {
  "data-not-writable": {
    title: "{app} kann nichts speichern",
    what: "{app} darf seinen Datenordner {dir} nicht beschreiben. {app} läuft als Benutzer {uid}:{gid}; der Ordner gehört {owner}. Was du eingibst, ginge verloren.",
    steps: [
      "Gib den Ordner auf dem Rechner, auf dem der Container läuft, diesem Benutzer: sudo chown -R {uid}:{gid} <der Ordner, den du unter {dir} eingebunden hast>",
      "Oder nimm statt des Ordners ein benanntes Docker-Volume. chmod 777 brauchst du nicht.",
    ],
  },
  "cannot-leave-root": {
    title: "{app} läuft nicht als root",
    what: "Der Container startet nur einen Moment als root, um den Datenordner zu übernehmen, und wechselt dann zu einem normalen Benutzer. Dieser Wechsel war nicht erlaubt, deshalb bleibt {app} aus.",
    steps: [
      "Ergänze in der Compose-Datei neben cap_drop: [ALL] die Zeilen: cap_add: [SETUID, SETGID, CHOWN]",
      'Oder starte den Container als normaler Benutzer, zum Beispiel mit user: "1000:1000".',
      "Starte den Container danach neu (docker compose up -d).",
    ],
  },
  "disk-full": {
    title: "Der Speicher von {app} ist voll",
    what: "{app} konnte nicht schreiben, weil auf dem Speicher seines Datenordners kein Platz mehr ist.",
    steps: ["Schaffe auf diesem Speicher Platz oder gib dem Datenordner einen größeren."],
  },
  "database-unreachable": {
    title: "{app} erreicht seine Datenbank nicht",
    what: "Die Datenbank hat nicht geantwortet. Sie startet vielleicht noch, ist gestoppt oder hat eine andere Adresse.",
    steps: [
      "Sieh nach, ob der Container der Datenbank läuft (docker compose ps).",
      "Prüfe die Adresse der Datenbank in den Einstellungen von {app}.",
    ],
  },
};

/** Both languages; they have the same codes and the same number of steps (checked by a test). */
export const problemTexts: Record<Locale, Texts> = { en, de };

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all));

/** The text of a problem in a language, with the app's name and the facts filled in. */
export function problemText(problem: StartProblem, locale: Locale, app: string): StartProblemText {
  const t = problemTexts[locale][problem.code];
  const values = { app, owner: "?", dir: "?", uid: "?", gid: "?", ...problem.facts };
  return {
    title: fill(t.title, values),
    what: fill(t.what, values),
    steps: t.steps.map((s) => fill(s, values)),
  };
}

/** The help page of the start problems, one anchor per code, in English and German. */
export const START_PROBLEMS_HELP: Record<Locale, string> = {
  en: "https://github.com/motom001/basis-app/blob/main/docs/manual/start-problems.md",
  de: "https://github.com/motom001/basis-app/blob/main/docs/manual/start-problems.de.md",
};
