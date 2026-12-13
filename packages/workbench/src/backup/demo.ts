/**
 * Made-up backups of the demo house, for tests, screenshots and the showcase (#200): no real data.
 * `demoBackupFetcher` answers the routes of `@basis-app/server`'s backup part from memory, with the
 * server's texts in English or German after the request's `accept-language`; every run finishes at
 * once.
 */
import type {
  BackupAnswer,
  BackupEntry,
  BackupMetadata,
  BackupPlan,
  BackupRun,
  Comparison,
  RestoreRun,
  ServerText,
  TestPlan,
} from "./backup.js";

const MB = 1024 ** 2;
const GB = 1024 ** 3;
const FINGERPRINT = "7Q2M-K9XD-4HPA";

const metadata = (
  name: string,
  start: string,
  kind: BackupMetadata["kind"],
  bytes: number,
  reason?: string,
): BackupMetadata => ({
  file: `${name}.backup`,
  versions: { app: "0.9.0", node: "22.12.0", platform: "linux x64" },
  kind,
  startedBy: kind === "manual" ? "sam@example.org" : "schedule",
  start,
  end: new Date(Date.parse(start) + 94_000).toISOString(),
  durationSeconds: 94,
  sources: [
    {
      name: "database",
      info: { sqlite: "3.47.0", schema: 11 },
      counts: { rooms: 9, devices: 41, items: 1 },
      bytes: 38 * MB,
    },
    { name: "files", info: {}, counts: { items: 1_284 }, bytes: Math.round(bytes * 1.08) },
  ],
  sizes: { sourcesBytes: Math.round(bytes * 1.15), archiveBytes: bytes },
  encryption: { method: "AES-256-GCM", fingerprint: FINGERPRINT },
  sha256: "4be1c0d8a7f2e3b9" + "0c5a6d7e8f9a0b1c".repeat(3),
  ...(reason ? { reason } : {}),
});

const entry = (
  name: string,
  start: string,
  kind: BackupMetadata["kind"],
  bytes: number,
  extra: Partial<BackupEntry> = {},
  reason?: string,
): BackupEntry => ({
  name,
  metadata: metadata(name, start, kind, bytes, reason),
  bytes,
  fingerprint: FINGERPRINT,
  ...extra,
});

export const DEMO_BACKUPS: readonly BackupEntry[] = [
  entry("2026-12-12_0200-automatic", "2026-12-12T01:00:00Z", "automatic", 1.42 * GB, {
    check: { at: "2026-12-12T07:10:00Z", ok: true, checksum: "ok", decrypt: "ok" },
    test: { at: "2026-12-12T03:00:00Z", ok: true, info: "1,285 items read and decrypted" },
  }),
  entry(
    "2026-12-11_1542-manual",
    "2026-12-11T14:42:00Z",
    "manual",
    1.41 * GB,
    { check: { at: "2026-12-11T14:50:00Z", ok: true, checksum: "ok", decrypt: "ok" } },
    "Before the heating package update",
  ),
  entry("2026-12-11_0200-automatic", "2026-12-11T01:00:00Z", "automatic", 1.4 * GB),
  entry("2026-12-10_0200-automatic", "2026-12-10T01:00:00Z", "automatic", 1.39 * GB),
  entry("2026-12-07_0200-automatic", "2026-12-07T01:00:00Z", "automatic", 1.36 * GB),
  entry("2026-12-01_0200-automatic", "2026-12-01T01:00:00Z", "automatic", 1.31 * GB, {
    test: { at: "2026-12-06T03:00:00Z", ok: true, info: "1,240 items read and decrypted" },
  }),
];

export const DEMO_BACKUP_PLAN: BackupPlan = {
  active: true,
  time: "02:00",
  frequency: "daily",
  weekday: 7,
  retention: { daily: 7, weekly: 4, monthly: 3 },
  minimumFreeGB: 2,
  activeSince: "2026-11-02T10:00:00Z",
  keepOnlyNewest: false,
};

export const DEMO_TEST_PLAN: TestPlan = { active: true, weekday: 7, time: "04:00" };

const sum = (list: readonly BackupEntry[]) => list.reduce((s, x) => s + x.bytes, 0);

/** The whole answer of `GET /api/backup` for the demo house. */
export const DEMO_BACKUP: BackupAnswer = {
  run: null,
  restore: null,
  list: DEMO_BACKUPS,
  plan: DEMO_BACKUP_PLAN,
  testPlan: DEMO_TEST_PLAN,
  storage: {
    sources: { database: 38 * MB, files: 1.58 * GB },
    sourcesBytes: 38 * MB + 1.58 * GB,
    backupsBytes: sum(DEMO_BACKUPS),
    count: DEMO_BACKUPS.length,
    free: 21.6 * GB,
    total: 64 * GB,
    projection: { count: 14, bytes: 14 * 1.42 * GB },
    minimumBytes: 2 * GB,
    low: false,
  },
  status: {
    last: { name: "2026-12-12_0200-automatic", end: "2026-12-12T01:01:34Z", kind: "automatic" },
    failure: null,
    tooOld: false,
    planActive: true,
    emergencySheet: true,
    key: true,
    fingerprint: FINGERPRINT,
    location: {
      folder: "/backup",
      sameDisk: true,
      sources: [
        { name: "database", sameDisk: true },
        { name: "files", sameDisk: true },
      ],
    },
    test: {
      light: "green",
      last: {
        name: "2026-12-12_0200-automatic",
        at: "2026-12-12T03:00:00Z",
        ok: true,
        info: "1,285 items read and decrypted",
      },
      plan: DEMO_TEST_PLAN,
    },
    keepOnlyNewest: { set: false, possible: false, effective: false },
  },
};

/** The few server texts the demo needs, in both languages (the server's own dictionary). */
const SERVER_TEXTS = {
  en: {
    "run.manual": "Backup",
    "run.check": "Checksum of {name}",
    "step.finished": "Finished",
    "restore.testOk": "Test restore successful",
    "restore.itemsRead": "{count} items read and decrypted",
    "restore.beforeMade": "{name}",
    "restore.unchanged": "unchanged",
    "restore.sourceNotInBackup": "“{source}” is not in this backup and stays unchanged.",
    "error.notFound": "This backup doesn’t exist (any more).",
    "error.uploadName": "Please choose a backup file ending in .backup.",
    "error.exists": "A backup with this name is already in the folder.",
    "error.emergencySheetFirst":
      "Automatic backup can only be switched on once you have downloaded the emergency sheet – because a backup can only be opened with the key on it.",
  },
  de: {
    "run.manual": "Sicherung",
    "run.check": "Prüfsumme von {name}",
    "step.finished": "Fertig",
    "restore.testOk": "Probe-Wiederherstellung erfolgreich",
    "restore.itemsRead": "{count} Einträge gelesen und entschlüsselt",
    "restore.beforeMade": "{name}",
    "restore.unchanged": "unverändert",
    "restore.sourceNotInBackup": "„{source}“ ist nicht in dieser Sicherung und bleibt unverändert.",
    "error.notFound": "Diese Sicherung gibt es nicht (mehr).",
    "error.uploadName": "Bitte eine Sicherungsdatei wählen, die auf .backup endet.",
    "error.exists": "Eine Sicherung mit diesem Namen liegt schon im Ordner.",
    "error.emergencySheetFirst":
      "Die automatische Sicherung lässt sich erst einschalten, wenn du das Notfallblatt heruntergeladen hast – denn eine Sicherung lässt sich nur mit dem Schlüssel darauf öffnen.",
  },
} as const;
type ServerKey = keyof (typeof SERVER_TEXTS)["en"];

export interface DemoBackupOptions {
  /** Start from this answer instead of `DEMO_BACKUP`. */
  readonly start?: BackupAnswer;
  /** Every request as "METHOD /path". */
  readonly calls?: string[];
  /** The time of runs; default 2026-12-12 10:15 UTC. */
  readonly now?: () => string;
}

/** Answers the backup routes (`/api/backup…`) from memory, as the server would. */
export function demoBackupFetcher(options: DemoBackupOptions = {}): typeof fetch {
  let state: BackupAnswer = structuredClone(options.start ?? DEMO_BACKUP) as BackupAnswer;
  const now = options.now ?? (() => "2026-12-12T09:15:00.000Z");
  const answer = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  return async (input, init) => {
    const url = new URL(String(input), "https://demo.invalid");
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const lang = (headers.get("accept-language") ?? "en").startsWith("de") ? "de" : "en";
    const say = (key: ServerKey, values: Record<string, string | number> = {}): ServerText => ({
      key,
      values,
      text: SERVER_TEXTS[lang][key].replace(/\{(\w+)\}/gu, (w, n: string) =>
        values[n] === undefined ? w : String(values[n]),
      ),
    });
    const body =
      typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    options.calls?.push(`${method} ${url.pathname}`);
    const parts = url.pathname
      .replace(/^\/api\/backup\/?/u, "")
      .split("/")
      .filter(Boolean)
      .map(decodeURIComponent);
    const route = `${method} ${parts.length === 2 ? `:name/${parts[1] ?? ""}` : parts.join("/")}`;
    const name = parts.length === 2 ? (parts[0] ?? "") : "";
    const found = state.list.find((x) => x.name === name);
    const missing = () => answer({ error: say("error.notFound") }, 404);
    const recount = (list: readonly BackupEntry[]) => {
      state = {
        ...state,
        list,
        storage: { ...state.storage, count: list.length, backupsBytes: sum(list) },
      };
    };
    if (method === "PUT" && parts[0] === "upload" && parts.length === 2) {
      // A downloaded file put back (#204): only the file, no metadata until the key fits.
      const file = parts[1] ?? "";
      if (!file.endsWith(".backup")) return answer({ error: say("error.uploadName") }, 422);
      const named = file.slice(0, -".backup".length);
      if (state.list.some((x) => x.name === named))
        return answer({ error: say("error.exists") }, 409);
      const bytes = init?.body instanceof Blob ? init.body.size : 0;
      const made: BackupEntry = { name: named, metadata: null, bytes, fingerprint: FINGERPRINT };
      recount([made, ...state.list]);
      return answer(made, 201);
    }
    switch (route) {
      case "GET ":
        return answer(state);
      case "GET run":
        return answer(state.run);
      case "POST now": {
        const at = now();
        const stamp = `${at.slice(0, 10)}_${at.slice(11, 13)}${at.slice(14, 16)}-manual`;
        const reason = typeof body.reason === "string" ? body.reason : undefined;
        const made = entry(stamp, at, "manual", 1.43 * GB, {}, reason);
        recount([made, ...state.list]);
        const run: BackupRun = {
          kind: "backup",
          title: say("run.manual"),
          status: "done",
          step: say("step.finished"),
          bytes: made.bytes,
          total: made.bytes,
          started: at,
          ended: at,
          result: made.metadata,
        };
        state = {
          ...state,
          run,
          status: {
            ...state.status,
            last: { name: stamp, end: at, kind: "manual" },
          },
        };
        return answer(run, 202);
      }
      case "POST delete": {
        const names = Array.isArray(body.names) ? (body.names as string[]) : [];
        const deleted = names.filter((n) => state.list.some((x) => x.name === n));
        const failed = names
          .filter((n) => !deleted.includes(n))
          .map((n) => ({ name: n, error: say("error.notFound") }));
        recount(state.list.filter((x) => !deleted.includes(x.name)));
        return answer({ deleted, failed });
      }
      case "PUT plan": {
        const next = { ...state.plan, ...body } as BackupPlan;
        if (next.active && !state.plan.active && !state.status.emergencySheet)
          return answer({ error: say("error.emergencySheetFirst") }, 409);
        state = { ...state, plan: next, status: { ...state.status, planActive: next.active } };
        return answer(next);
      }
      case "PUT test-plan": {
        const next = { ...state.testPlan, ...body } as TestPlan;
        state = {
          ...state,
          testPlan: next,
          status: { ...state.status, test: { ...state.status.test, plan: next } },
        };
        return answer(next);
      }
      case "GET test":
      case "GET restore":
        return answer(state.restore);
      case "POST test": {
        const target = state.list[0];
        if (!target) return missing();
        const at = now();
        const info = say("restore.itemsRead", { count: 1_285 });
        const run: RestoreRun = {
          kind: "test",
          backup: target.name,
          by: "sam@example.org",
          status: "done",
          steps: [
            { name: "checksum", status: "ok", info: say("restore.unchanged") },
            { name: "decrypt", status: "ok", info },
            { name: "verify", status: "ok", info: say("restore.testOk") },
            { name: "cleanUp", status: "ok" },
          ],
          bytes: target.bytes,
          total: target.bytes,
          started: at,
          ended: at,
        };
        const test = { at, ok: true, info: info.text ?? "" };
        recount(state.list.map((x) => (x.name === target.name ? { ...x, test } : x)));
        state = {
          ...state,
          restore: run,
          status: {
            ...state.status,
            test: { ...state.status.test, light: "green", last: { ...test, name: target.name } },
          },
        };
        return answer(run, 202);
      }
      case "PUT :name/reason": {
        if (!found?.metadata) return missing();
        const reason =
          typeof body.reason === "string" && body.reason.trim() ? body.reason.trim() : null;
        const { reason: _old, ...rest } = found.metadata;
        const changed = { ...found, metadata: reason ? { ...rest, reason } : rest };
        recount(state.list.map((x) => (x.name === name ? changed : x)));
        return answer({ reason });
      }
      case "POST :name/check": {
        if (!found) return missing();
        const at = now();
        const check = { at, ok: true, checksum: "ok" as const, decrypt: "ok" as const };
        recount(state.list.map((x) => (x.name === name ? { ...x, check } : x)));
        const run: BackupRun = {
          kind: "check",
          title: say("run.check", { name }),
          status: "done",
          step: say("step.finished"),
          bytes: found.bytes,
          total: found.bytes,
          started: at,
          ended: at,
          result: check,
        };
        state = { ...state, run };
        return answer(run, 202);
      }
      case "POST :name/compare": {
        if (!found) return missing();
        const then = found.metadata?.versions ?? {};
        const today: Record<string, string> = {
          app: "0.9.1",
          node: "22.12.0",
          platform: "linux x64",
        };
        const comparison: Comparison = {
          name,
          metadata: found.metadata,
          versions: Object.keys(today).map((what) => ({
            what,
            then: then[what] ?? "–",
            now: today[what] ?? "–",
            same: then[what] === today[what],
          })),
          problems: [],
          notes: [],
          needsKey: false,
        };
        return answer(comparison);
      }
      case "POST :name/restore": {
        if (!found) return missing();
        const at = now();
        const run: RestoreRun = {
          kind: "restore",
          backup: name,
          by: "sam@example.org",
          status: "done",
          steps: [
            ...(body.backupFirst === false
              ? [{ name: "before" as const, status: "skipped" as const }]
              : [{ name: "before" as const, status: "ok" as const }]),
            { name: "checksum", status: "ok", info: say("restore.unchanged") },
            { name: "decrypt", status: "ok", info: say("restore.itemsRead", { count: 1_285 }) },
            { name: "verify", status: "ok" },
            { name: "switch", status: "ok" },
          ],
          bytes: found.bytes,
          total: found.bytes,
          started: at,
          ended: at,
        };
        state = { ...state, restore: run };
        return answer(run, 202);
      }
      default:
        return missing();
    }
  };
}
