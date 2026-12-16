// From Ablago (motom001/dms), server/src/einrichtung/startmodus.ts and startfehler.ts (#802).
import { START_PROBLEMS_HELP, type StartProblem, problemText, startProblemOf } from "./problems.js";
import { type Locale, type TextKey, localeOf, text } from "./texts.js";

/**
 * Start page (#155): the port is open seconds after the container starts, even when migrations
 * and preparations take minutes. Until the app is ready, this is all that answers:
 *
 * - every page shows "The app is starting …" with the steps done, the step now and the steps
 *   next (only steps and numbers, never data), and reloads itself every few seconds; once the app
 *   is ready, the same address shows the app;
 * - the status path (`/api/status`, the same as maintenance mode's) answers 503 with
 *   `state: "starting"` (or `"failed"`) and the version, so Docker, proxies and the connection
 *   bar of open pages wait;
 * - every other path of the machine interface, every file and every write answers 503 with
 *   Retry-After. Nothing here reaches the database: the start page only knows its own state.
 *
 * When the start fails the page says in which step, in plain words. The technical message may
 * hold values from the database, so it goes only to the log (`onError`), never to the page.
 * A problem the page knows (#388: data folder not writable, cannot leave root, disk full,
 * database not reachable, see `problems.ts`) is explained instead: what happened, what to do,
 * the folder and ids it needs, and a link to the help page.
 */

/** A step of the start. Built in: prepare, database, migrations, services; an app adds its own. */
export interface StartupStep {
  key: string;
  /** Title per language; the built-in steps bring their own. */
  title?: Partial<Record<Locale, string>>;
}

export type StartupState = "starting" | "failed" | "ready";

/** What `/api/status` answers while the app starts (HTTP 503). */
export interface StartupStatus {
  state: StartupState;
  /** Set on every answer, so the client tells a start from an outage. */
  starting: true;
  version: string | null;
  step: string;
  /** e.g. migration 3 of 12. */
  progress: { done: number; total: number } | null;
  /** Seconds since the start began. */
  seconds: number;
  /** The code of a known start problem (#388), e.g. `data-not-writable`; only when there is one. */
  problem?: string;
}

export interface StartupOptions {
  /** The app's name on the page ("Ablago is starting …"); default "The app" / "Die App". */
  appName?: string;
  /** The version (or build) that is starting; shown to open pages as `version`. */
  version?: string | null;
  /** The steps in order; default prepare, database, migrations, services. */
  steps?: StartupStep[];
  /** Milliseconds since 1970; default `Date.now`. */
  clock?: () => number;
  /** When the start began (ms), e.g. from the container's entry script; default now. */
  since?: number;
  /** Seconds until the page reloads; default 3. */
  reloadSeconds?: number;
  /** Seconds until the page reloads after a failure; default 30. */
  failedReloadSeconds?: number;
  /**
   * The help page of start problems per language; the problem's code is added as anchor
   * (`#data-not-writable`, `#other`). Default: basis-app's manual. `null` shows no link.
   */
  helpUrl?: Partial<Record<Locale, string>> | null;
  /** Path of the status; default `/api/status`. */
  statusPath?: string;
  /** Paths of the machine interface that answer 503 JSON; default `/api/`, `/mcp`, `/.well-known/`, `/oauth/`. */
  apiPrefixes?: string[];
  /** Gets the error of a failed start (with stack) for the log. */
  onError?: (error: unknown, step: string) => void;
}

export const DEFAULT_STEPS: readonly StartupStep[] = [
  { key: "prepare" },
  { key: "database" },
  { key: "migrations" },
  { key: "services" },
];
export const RELOAD_SECONDS = 3;
export const FAILED_RELOAD_SECONDS = 30;
export const RETRY_AFTER_SECONDS = 5;

const BUILT_IN = new Set(["prepare", "database", "migrations", "services", "data"]);

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);

export class Startup {
  private readonly now: () => number;
  private readonly steps: StartupStep[];
  private readonly statusPath: string;
  private readonly apiPrefixes: string[];
  private current: string;
  private progressNow: { done: number; total: number } | null = null;
  private stateNow: StartupState = "starting";
  private problemNow: StartProblem | null = null;
  readonly since: number;

  constructor(private readonly options: StartupOptions = {}) {
    this.now = options.clock ?? Date.now;
    this.steps = options.steps?.length ? [...options.steps] : [...DEFAULT_STEPS];
    this.current = this.steps[0]!.key;
    const since = options.since;
    this.since =
      since !== undefined && Number.isFinite(since) && since <= this.now() ? since : this.now();
    this.statusPath = options.statusPath ?? "/api/status";
    this.apiPrefixes = options.apiPrefixes ?? ["/api/", "/mcp", "/.well-known/", "/oauth/"];
  }

  get state(): StartupState {
    return this.stateNow;
  }

  /** The known problem of a failed start, if the page can explain it. */
  get problem(): StartProblem | null {
    return this.problemNow;
  }

  /** The next step; unknown keys are added at the end. Ignored after a failure. */
  step(key: string, progress?: { done: number; total: number }): void {
    if (this.stateNow !== "starting") return;
    if (!this.steps.some((s) => s.key === key)) this.steps.push({ key });
    this.current = key;
    this.progressNow = progress ? { ...progress } : null;
  }

  /** How far the current step is, e.g. migration 3 of 12. */
  progress(done: number, total: number): void {
    if (this.stateNow === "starting") this.progressNow = { done, total };
  }

  /** The start failed: the step stays on the page, the error goes to `onError`. */
  fail(error: unknown): void {
    if (this.stateNow !== "starting") return;
    this.stateNow = "failed";
    this.problemNow = startProblemOf(error);
    this.options.onError?.(error, this.current);
  }

  /** Try again after a failure (#388): back to "starting" in the same step, the problem is gone. */
  retry(): void {
    if (this.stateNow !== "failed") return;
    this.stateNow = "starting";
    this.problemNow = null;
  }

  /** The app is ready; the early server hands over (see `listenEarly`). */
  ready(): void {
    if (this.stateNow === "starting") this.stateNow = "ready";
  }

  status(): StartupStatus {
    return {
      state: this.stateNow,
      starting: true,
      version: this.options.version ?? null,
      step: this.current,
      progress: this.progressNow ? { ...this.progressNow } : null,
      seconds: Math.max(0, Math.round((this.now() - this.since) / 1000)),
      ...(this.problemNow ? { problem: this.problemNow.code } : {}),
    };
  }

  /** The title of a step in a language. */
  stepTitle(key: string, locale: Locale): string {
    const own = this.steps.find((s) => s.key === key)?.title;
    if (own?.[locale]) return own[locale];
    if (own?.en) return own.en;
    return BUILT_IN.has(key) ? text(locale, `step.${key}` as TextKey) : key;
  }

  private app(locale: Locale): string {
    return this.options.appName ?? text(locale, "appFallback");
  }

  private failedReload(): number {
    return this.options.failedReloadSeconds ?? FAILED_RELOAD_SECONDS;
  }

  /** The help page for the current problem (or `#other`), or null. */
  helpLink(locale: Locale): string | null {
    if (this.options.helpUrl === null) return null;
    const base =
      this.options.helpUrl?.[locale] ?? this.options.helpUrl?.en ?? START_PROBLEMS_HELP[locale];
    return `${base}#${this.problemNow?.code ?? "other"}`;
  }

  private duration(locale: Locale): string {
    const s = this.status().seconds;
    return s < 120
      ? text(locale, "seconds", { count: s })
      : text(locale, "minutes", { count: Math.floor(s / 60) });
  }

  /** The page, plain HTML and CSS without script (it works under any Content-Security-Policy). */
  page(locale: Locale = "en"): string {
    const failed = this.stateNow === "failed";
    const app = this.app(locale);
    const reload = failed ? this.failedReload() : (this.options.reloadSeconds ?? RELOAD_SECONDS);
    const index = this.steps.findIndex((s) => s.key === this.current);
    const items = this.steps
      .map((s, i) => {
        const kind = i < index ? "done" : i === index ? (failed ? "failed" : "now") : "next";
        const label =
          kind === "done"
            ? text(locale, "done")
            : kind === "now"
              ? text(locale, "now")
              : kind === "next"
                ? text(locale, "next")
                : "";
        const p =
          i === index && this.progressNow
            ? ` <span class="progress">${esc(text(locale, "progress", this.progressNow))}</span>`
            : "";
        return `<li class="${kind}"${i === index ? ' aria-current="step"' : ""}><span class="mark" aria-hidden="true"></span><span class="title">${esc(this.stepTitle(s.key, locale))}${p}</span>${label ? `<span class="ba-sr"> (${esc(label)})</span>` : ""}</li>`;
      })
      .join("");
    const problem = failed && this.problemNow ? problemText(this.problemNow, locale, app) : null;
    const title = problem?.title ?? text(locale, failed ? "failedTitle" : "title", { app });
    const lead =
      problem?.what ??
      (failed
        ? text(locale, "failedLead", { step: this.stepTitle(this.current, locale) })
        : text(locale, "lead", { app }));
    const help = failed ? this.helpLink(locale) : null;
    const todo = problem
      ? `<h2>${esc(text(locale, "todo"))}</h2>
<ol class="todo">${problem.steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`
      : `<ol aria-label="${esc(text(locale, "stepsLabel"))}">${items}</ol>`;
    const more = help
      ? `<p class="help"><a href="${esc(help)}" rel="noopener noreferrer" target="_blank">${esc(text(locale, "help"))}</a></p>`
      : "";
    // Without the right to switch users only a new start of the container helps.
    const again =
      failed && this.problemNow?.code !== "cannot-leave-root"
        ? `<p class="since">${esc(text(locale, "checksAgain", { count: reload }))}</p>`
        : "";
    return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="${reload}">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main class="${failed ? "failed" : "starting"}" role="${failed ? "alert" : "status"}">
<h1>${esc(title)}</h1>
<p>${esc(lead)}</p>
${todo}
${more}
${again}
<p class="since">${esc(text(locale, "running", { time: this.duration(locale) }))}</p>
</main>
</body>
</html>`;
  }

  /** The answer for every request while the app starts (a handler for `nodeListener`). */
  async handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();
    const locale = localeOf(request);
    const failed = this.stateNow === "failed";
    const retry = String(failed ? this.failedReload() : RETRY_AFTER_SECONDS);
    if (path === this.statusPath) return json(this.status(), retry);
    const isApi =
      this.apiPrefixes.some((p) => path === p.replace(/\/$/, "") || path.startsWith(p)) ||
      (method !== "GET" && method !== "HEAD") ||
      /\.[a-z0-9]{1,8}$/i.test(path);
    if (isApi) {
      // Discard a body unread.
      await request.body?.cancel().catch(() => {});
      return json(
        {
          error: text(locale, failed ? "apiFailed" : "apiStarting", { app: this.app(locale) }),
          starting: true,
          state: this.stateNow,
          ...(this.problemNow
            ? { problem: this.problemNow.code, help: this.helpLink(locale) }
            : {}),
        },
        retry,
      );
    }
    return new Response(method === "HEAD" ? null : this.page(locale), {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        vary: "accept-language",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      },
    });
  }
}

function json(body: unknown, retryAfter: string): Response {
  return new Response(JSON.stringify(body), {
    status: 503,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": retryAfter,
    },
  });
}

/** Tokens of `@basis-app/ui` (tokens.css) as fixed values: the page cannot load any file. */
const STYLE = `
:root{color-scheme:light dark;--g:#eceff3;--s:#fff;--i:#17202b;--m:#5a6475;--l:#d8dde4;--a:#1f4e79;--ok:#2b7656;--bad:#b42318}
@media (prefers-color-scheme:dark){:root{--g:#11151b;--s:#1a2029;--i:#e5e9ef;--m:#9aa4b2;--l:#2c3440;--a:#8ab4e0;--ok:#6cc39a;--bad:#f08b80}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--g);color:var(--i);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:min(34rem,calc(100% - 2rem));padding:28px 32px;background:var(--s);border:1px solid var(--l);border-radius:8px}
h1{margin:0 0 8px;font-size:1.25rem}
p{margin:0 0 16px;color:var(--m)}
ol{list-style:none;margin:0 0 16px;padding:0}
li{display:flex;gap:10px;align-items:baseline;padding:4px 0}
.mark{flex:none;width:10px;height:10px;border-radius:50%;border:2px solid var(--l);transform:translateY(1px)}
li.done .mark{background:var(--ok);border-color:var(--ok)}
li.now .mark{border-color:var(--a);border-top-color:transparent;animation:turn 1s linear infinite}
li.failed .mark{background:var(--bad);border-color:var(--bad)}
li.next{color:var(--m)}
li.now,li.failed{font-weight:600}
.progress{font-weight:400;color:var(--m)}
.since{margin:0 0 4px;font-size:.8125rem}
h2{margin:0 0 8px;font-size:1rem}
ol.todo{list-style:decimal;padding-left:1.25rem}
ol.todo li{display:list-item;padding:4px 0;overflow-wrap:anywhere}
.help a{color:var(--a);font-weight:600}
main.failed{border-left:4px solid var(--bad)}
.ba-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@keyframes turn{to{transform:translateY(1px) rotate(360deg)}}
@media (prefers-reduced-motion:reduce){li.now .mark{animation:none;border-top-color:var(--a)}}
`.trim();
