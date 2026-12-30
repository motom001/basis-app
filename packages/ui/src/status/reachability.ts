// From Ablago (motom001/dms), shared/src/erreichbarkeit.ts (#122, #1198).

/**
 * Reachability of the app as the browser sees it (#153, #154).
 *
 * When the server goes away (update, restart), the reverse proxy answers 502/503/504 or the
 * browser reaches nothing at all. Instead of "Error 502" in every corner, the page shows one bar,
 * asks again every 10 seconds with a countdown, and says when the app is back. If the server runs
 * another version than the one the page was loaded with, the page asks to reload.
 *
 * Only the logic is here; time, timers and the status request come from outside (testable
 * without a browser). `GET /api/status` is the public status of maintenance mode (#36); the start
 * page (#155) answers the same path with `state: "starting"`.
 */

export type Stage = "ok" | "down" | "back";

export interface ReachabilityState {
  stage: Stage;
  /** Down because the app is starting (start page), not unreachable. */
  starting: boolean;
  /** When the next try runs (ms), while down. */
  nextTry: number | null;
  /** The server runs another version than when the page loaded. */
  newVersion: boolean;
  /** The version the server runs now, when known. */
  version: string | null;
  /** Maintenance stage from the status ("off", "announced", "active"), when known. */
  maintenance: string | null;
}

/** What `GET /api/status` answers (maintenance status, or the start page's status). */
export interface AppStatus {
  state?: "running" | "starting" | "failed" | "ready";
  version?: string | null;
  maintenance?: string;
  starting?: boolean;
}

export interface ReachabilityEnv {
  /** `GET /api/status`; null when the app did not answer, or answered as an outage. */
  status(): Promise<AppStatus | null>;
  now(): number;
  later(f: () => void, ms: number): unknown;
  cancel(timer: unknown): void;
}

export interface ReachabilityOptions {
  /** Milliseconds until the next try, by number of failed tries (0, 1, …); default 10 seconds. */
  retryMs?: (attempt: number) => number;
  /**
   * The version the page was built with. Without it, the first version the status reports counts.
   */
  clientVersion?: string | null;
  /** Called once the app answers again after an outage. */
  onBack?: () => void;
}

/** Every 10 seconds, as people know it from Ablago. */
export const RETRY_MS = 10_000;
/** "Reachable again" stays this long. */
export const BACK_MS = 8000;
/** When the window comes back to the front, look at most this often for a new version. */
export const CHECK_GAP_MS = 60_000;

/** A status request without an answer counts as an outage after this long. */
export const STATUS_TIMEOUT_MS = 10_000;

/**
 * Did the answer not come from the app? Status 0 means no connection. 502/503/504 without the
 * app's JSON come from the proxy; the 503 of maintenance mode brings JSON (`maintenance`, `error`
 * or `message`) and is no outage. The 503 of the start page (`starting: true`) counts as an
 * outage: the app is back soon, and the bar waits for it.
 */
export function isOutage(status: number, body: unknown): boolean {
  if (status === 0) return true;
  if (status !== 502 && status !== 503 && status !== 504) return false;
  if (!body || typeof body !== "object") return true;
  if ((body as { starting?: unknown }).starting === true) return true;
  return !("error" in body || "maintenance" in body || "message" in body);
}

export class Reachability {
  private s: ReachabilityState = {
    stage: "ok",
    starting: false,
    nextTry: null,
    newVersion: false,
    version: null,
    maintenance: null,
  };
  private loaded: string | null;
  private attempt = 0;
  private timer: unknown = null;
  private running: Promise<void> | null = null;
  private last = Number.NEGATIVE_INFINITY;
  private listeners = new Set<() => void>();
  private backListeners = new Set<() => void>();
  private readonly retryMs: (attempt: number) => number;

  constructor(
    private readonly env: ReachabilityEnv,
    private readonly options: ReachabilityOptions = {},
  ) {
    this.loaded = options.clientVersion ?? null;
    this.retryMs = options.retryMs ?? (() => RETRY_MS);
  }

  get state(): ReachabilityState {
    return this.s;
  }

  /** For `useSyncExternalStore`. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Calls `listener` each time the app answers again after an outage; returns how to stop. */
  whenBack = (listener: () => void): (() => void) => {
    this.backListeners.add(listener);
    return () => {
      this.backListeners.delete(listener);
    };
  };

  private set(next: Partial<ReachabilityState>) {
    this.s = { ...this.s, ...next };
    for (const l of this.listeners) l();
  }
  private stop() {
    if (this.timer !== null) this.env.cancel(this.timer);
    this.timer = null;
  }
  private plan() {
    this.stop();
    const ms = this.retryMs(this.attempt);
    this.set({ nextTry: this.env.now() + ms });
    this.timer = this.env.later(() => {
      this.timer = null;
      void this.check();
    }, ms);
  }

  /** A request did not reach the app (`starting`: the start page answered). */
  outage(starting = false): void {
    if (this.s.stage === "down") {
      if (starting !== this.s.starting) this.set({ starting });
      return;
    }
    this.stop();
    this.attempt = 0;
    this.set({ stage: "down", starting });
    this.plan();
  }

  /** A request reached the app: during an outage, look at once. */
  answer(): void {
    if (this.s.stage === "down") void this.check();
  }

  /** A part of the page failed to load: its files belong to an older version. */
  stale(): void {
    if (!this.s.newVersion) this.set({ newVersion: true });
  }

  /** Window back in front, network back: look if it has been a while. */
  wake(): void {
    if (this.s.stage === "down" || this.env.now() - this.last >= CHECK_GAP_MS) void this.check();
  }

  /** Hide "reachable again". */
  dismiss(): void {
    if (this.s.stage !== "back") return;
    this.stop();
    this.set({ stage: "ok" });
  }

  /** Look now (also "Try now"); calls at the same time share one request. */
  check(): Promise<void> {
    this.running ??= this.checkNow().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async checkNow() {
    const status = await this.env.status().catch(() => null);
    this.last = this.env.now();
    const starting = status?.state === "starting" || status?.state === "failed";
    if (!status || starting) {
      if (this.s.stage === "down") {
        this.attempt++;
        if (this.s.starting !== starting) this.set({ starting });
        this.plan();
      } else this.outage(starting);
      this.noteVersion(status?.version ?? null, false);
      return;
    }
    this.noteVersion(status.version ?? null, true);
    if ((status.maintenance ?? null) !== this.s.maintenance)
      this.set({ maintenance: status.maintenance ?? null });
    if (this.s.stage !== "down") return;
    this.stop();
    this.attempt = 0;
    this.set({ stage: "back", starting: false, nextTry: null });
    this.options.onBack?.();
    for (const l of this.backListeners) l();
    this.timer = this.env.later(() => {
      this.timer = null;
      if (this.s.stage === "back") this.set({ stage: "ok" });
    }, BACK_MS);
  }

  /** A start page already knows the coming version; it counts once the app runs. */
  private noteVersion(version: string | null, running: boolean) {
    if (!version || !running) return;
    if (version !== this.s.version) this.set({ version });
    if (this.loaded === null) this.loaded = version;
    else if (version !== this.loaded && !this.s.newVersion) this.set({ newVersion: true });
  }
}

/**
 * A `fetch` that tells the reachability about every answer: no connection or a proxy's 502/503/504
 * mark an outage, every other answer ends one. The page's own requests go through it, so the bar
 * appears at the first failed request instead of an error message.
 */
export function watchedFetch(
  reachability: Reachability,
  base: typeof fetch = globalThis.fetch.bind(globalThis),
): typeof fetch {
  return async (input, init) => {
    let res: Response;
    try {
      res = await base(input, init);
    } catch (e) {
      // Aborted on purpose is no outage.
      if ((e as { name?: string })?.name !== "AbortError") reachability.outage();
      throw e;
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      const body: unknown = await res
        .clone()
        .json()
        .catch(() => null);
      if (isOutage(res.status, body))
        reachability.outage((body as { starting?: unknown } | null)?.starting === true);
      else reachability.answer();
    } else reachability.answer();
    return res;
  };
}

/** Reads `GET /api/status` for a `Reachability` in the browser. */
export function statusFetcher(
  path = "/api/status",
  base: typeof fetch = globalThis.fetch.bind(globalThis),
): () => Promise<AppStatus | null> {
  return async () => {
    const res = await base(path, {
      cache: "no-store",
      credentials: "same-origin",
      // A server that is gone may leave the request open for minutes.
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as AppStatus | null;
    if (res.ok) return body;
    // The start page answers 503 with its state; everything else of 5xx is an outage.
    return body?.starting === true ? body : null;
  };
}

/** A `Reachability` with the browser's clock and timers. */
export function browserReachability(
  options: ReachabilityOptions & { statusPath?: string } = {},
): Reachability {
  return new Reachability(
    {
      status: statusFetcher(options.statusPath),
      now: () => Date.now(),
      later: (f, ms) => setTimeout(f, ms),
      cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
    },
    options,
  );
}
