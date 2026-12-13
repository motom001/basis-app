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
  RestoreRun,
  ServerText,
  TestPlan,
} from "./backup.js";

/** A refusal of the server, with its text and whatever else it said (e.g. `problems`). */
export class BackupRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
    this.name = "BackupRequestError";
  }
}

export interface BackupApi {
  /** Path of a backup file for the browser to download. */
  fileUrl(name: string): string;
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
  restore(
    name: string,
    input: { confirmed: boolean; backupFirst: boolean; key?: string },
  ): Promise<RestoreRun>;
  restoreRun(): Promise<RestoreRun | null>;
  /** Puts a downloaded `.backup` file back into the backup folder (#204). */
  upload(file: Blob, name: string): Promise<BackupEntry>;
}

export function backupApi(
  prefix = "/api/backup",
  fetcher: typeof fetch = (input, init) => fetch(input, init),
  language = "en",
): BackupApi {
  const base = prefix.replace(/\/$/u, "");
  const at = (name: string, what: string) => `${base}/${encodeURIComponent(name)}/${what}`;
  const call = async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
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
      );
    }
    return data as T;
  };
  return {
    fileUrl: (name) => at(name, "file"),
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
    restore: (name, input) => call<RestoreRun>(at(name, "restore"), "POST", input),
    restoreRun: () => call<RestoreRun | null>(`${base}/restore`),
    upload: (file, name) =>
      call<BackupEntry>(`${base}/upload/${encodeURIComponent(name)}`, "PUT", file),
  };
}
