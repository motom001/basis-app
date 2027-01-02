/**
 * The JSON routes of `@basis-app/server`'s backup part (`backupRoutes`, default `/api/backup`), as
 * the backup page calls them (#200). From Ablago (motom001/dms), path web/src/api/betrieb.ts (the
 * backup part). Each call sends the person's language, so the server's texts come back in it.
 */
import type {
  BackupAnswer,
  BackupEntry,
  BackupPlan,
  BackupRun,
  Comparison,
  KeyCheck,
  RestoreKeyChoice,
  RestoreRun,
  ServerText,
  TestPlan,
} from "./backup.js";
import { confirmIdentity } from "@basis-app/ui";
import { browserFetch } from "../web/fetch.js";

/** A refusal of the server, with its text and whatever else it said (e.g. `problems`). */
export class BackupRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
    /** The key of the server's text, e.g. `restore.keyMismatch`. */
    readonly key: string | null = null,
  ) {
    super(message);
    this.name = "BackupRequestError";
  }
  /** The step needs a fresh sign-in first (403 `error.freshSignIn`). */
  get notFresh(): boolean {
    return this.status === 403 && this.key === "error.freshSignIn";
  }
}

/** Sends a JSON request and reads the answer; a refusal becomes a `BackupRequestError`. */
export function jsonCall(fetcher: typeof fetch, language: string) {
  return async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
    const file = body instanceof Blob;
    const response = await fetcher(path, {
      method,
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        "accept-language": language,
        ...(body === undefined
          ? {}
          : { "content-type": file ? "application/octet-stream" : "application/json" }),
      },
      ...(body === undefined ? {} : { body: file ? body : JSON.stringify(body) }),
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const o = (data ?? {}) as { error?: ServerText } & Record<string, unknown>;
      const { error, ...details } = o;
      throw new BackupRequestError(
        response.status,
        error?.text ?? error?.key ?? `HTTP ${String(response.status)}`,
        details,
        error?.key ?? null,
      );
    }
    return data as T;
  };
}

export interface BackupApi {
  /** Path of a backup file for the browser to download. */
  fileUrl(name: string): string;
  /**
   * Asks with `HEAD` whether the file may be downloaded now. Throws `BackupRequestError` with `notFresh` when the
   * server wants a fresh sign-in first (as in Ablago); any other answer lets the browser follow the link.
   * `false`: the person called it off (an app that asks for the sign-in itself); nothing happens.
   */
  mayDownload(name: string): Promise<boolean | void>;
  load(): Promise<BackupAnswer>;
  run(): Promise<BackupRun | null>;
  now(reason?: string): Promise<BackupRun>;
  check(name: string): Promise<BackupRun>;
  remove(names: readonly string[]): Promise<{
    deleted: string[];
    failed: Array<{ name: string; error: ServerText }>;
  }>;
  setReason(name: string, reason: string): Promise<{ reason: string | null }>;
  savePlan(plan: BackupPlan): Promise<BackupPlan>;
  saveTestPlan(plan: TestPlan): Promise<TestPlan>;
  startTest(name?: string): Promise<RestoreRun>;
  test(): Promise<RestoreRun | null>;
  compare(name: string, key?: string): Promise<Comparison>;
  /** Checks a key from the emergency sheet against a backup, without touching anything (#202). */
  checkKey(name: string, key: string): Promise<KeyCheck>;
  restore(
    name: string,
    input: {
      confirmed: boolean;
      backupFirst: boolean;
      key?: string;
      keyChoice?: RestoreKeyChoice;
    },
  ): Promise<RestoreRun>;
  restoreRun(): Promise<RestoreRun | null>;
  /** Puts a downloaded `.backup` file back into the backup folder (#204); without it no button. */
  upload?(file: Blob, name: string): Promise<BackupEntry>;
}

export function backupApi(
  prefix = "/api/backup",
  fetcher: typeof fetch = browserFetch,
  language = "en",
): BackupApi {
  const base = prefix.replace(/\/$/u, "");
  const at = (name: string, what: string) => `${base}/${encodeURIComponent(name)}/${what}`;
  const call = jsonCall(fetcher, language);
  return {
    fileUrl: (name) => at(name, "file"),
    mayDownload: async (name) => {
      const response = await fetcher(at(name, "file"), {
        method: "HEAD",
        credentials: "same-origin",
        headers: { "accept-language": language },
      }).catch(() => null);
      if (response?.status !== 403) return;
      // `HEAD` has no body to read the reason from; here 403 always means this one.
      const answer = await confirmIdentity();
      if (answer === "cancelled") return false;
      if (answer === "unavailable")
        throw new BackupRequestError(403, "error.freshSignIn", {}, "error.freshSignIn");
    },
    load: () => call<BackupAnswer>(base),
    run: () => call<BackupRun | null>(`${base}/run`),
    now: (reason) => call<BackupRun>(`${base}/now`, "POST", reason ? { reason } : {}),
    check: (name) => call<BackupRun>(at(name, "check"), "POST", {}),
    remove: (names) => call(`${base}/delete`, "POST", { names }),
    setReason: (name, reason) => call(at(name, "reason"), "PUT", { reason }),
    savePlan: (plan) => call<BackupPlan>(`${base}/plan`, "PUT", plan),
    saveTestPlan: (plan) => call<TestPlan>(`${base}/test-plan`, "PUT", plan),
    startTest: (name) => call<RestoreRun>(`${base}/test`, "POST", name ? { name } : {}),
    test: () => call<RestoreRun | null>(`${base}/test`),
    compare: (name, key) => call<Comparison>(at(name, "compare"), "POST", key ? { key } : {}),
    checkKey: (name, key) => call<KeyCheck>(at(name, "check-key"), "POST", { key }),
    restore: (name, input) => call<RestoreRun>(at(name, "restore"), "POST", input),
    restoreRun: () => call<RestoreRun | null>(`${base}/restore`),
    upload: (file, name) =>
      call<BackupEntry>(`${base}/upload/${encodeURIComponent(name)}`, "PUT", file),
  };
}
