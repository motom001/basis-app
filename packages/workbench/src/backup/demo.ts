/**
 * Made-up backups of the demo house, for tests, screenshots and the showcase: no real data. The
 * fetcher answers the routes of `@basis-app/server`'s backup in memory, so the page can be tried
 * without a server.
 */
import type {
  BackupAnswer,
  BackupComparison,
  BackupEntry,
  BackupMetadata,
  BackupPlan,
  TestPlan,
} from "./backup.js";

const MB = 1024 ** 2;
const GB = 1024 ** 3;
const FINGERPRINT = "3f9a c21e 7b04 d58f";

function metadata(
  name: string,
  start: string,
  kind: BackupMetadata["kind"],
  bytes: number,
  extra: Partial<BackupMetadata> = {},
): BackupMetadata {
  return {
    file: `${name}.backup`,
    versions: { app: "1.4.0", node: "24.11.0", sqlite: "3.50.4" },
    kind,
    startedBy: kind === "automatic" ? "schedule" : "sam@example.org",
    start,
    end: start.replace(/:00Z$/u, ":42Z"),
    durationSeconds: 42,
    sources: [
      {
        name: "database",
        info: { sqlite: "3.50.4" },
        counts: { rooms: 14, notes: 212 },
        bytes: 38 * MB,
      },
      { name: "files", info: {}, counts: { files: 1_284 }, bytes: bytes - 38 * MB },
    ],
    sizes: { sourcesBytes: bytes * 1.3, archiveBytes: bytes },
    encryption: { method: "AES-256-GCM", fingerprint: FINGERPRINT },
    sha256: "9c2d0e1f4b7a6c3d8e5f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d",
    ...extra,
  };
}

const LIST: BackupEntry[] = [
  {
    name: "2026-12-12_0200-automatic",
    metadata: metadata("2026-12-12_0200-automatic", "2026-12-12T01:00:00Z", "automatic", 412 * MB),
    bytes: 412 * MB,
    fingerprint: FINGERPRINT,
    check: { at: "2026-12-12T08:15:00Z", ok: true, checksum: "ok", decrypt: "ok" },
  },
  {
    name: "2026-12-10_1730-manual",
    metadata: metadata("2026-12-10_1730-manual", "2026-12-10T16:30:00Z", "manual", 409 * MB, {
      reason: "Before the big update",
    }),
    bytes: 409 * MB,
    fingerprint: FINGERPRINT,
  },
  {
    name: "2026-12-07_0200-automatic",
    metadata: metadata("2026-12-07_0200-automatic", "2026-12-07T01:00:00Z", "automatic", 401 * MB),
    bytes: 401 * MB,
    fingerprint: FINGERPRINT,
    test: { at: "2026-12-07T03:00:00Z", ok: true, info: "2 parts, 1,298 items checked" },
  },
  {
    name: "2026-11-02_0915-manual",
    metadata: null,
    bytes: 377 * MB,
    fingerprint: "71be 04ac 9d2f 3e18",
  },
];

const PLAN: BackupPlan = {
  active: true,
  time: "02:00",
  frequency: "daily",
  weekday: 7,
  retention: { daily: 7, weekly: 4, monthly: 3 },
  minimumFreeGB: 1,
  activeSince: "2026-10-01T10:00:00Z",
  keepOnlyNewest: false,
};

const TEST_PLAN: TestPlan = { active: true, weekday: 7, time: "04:00" };

export const DEMO_BACKUP: BackupAnswer = {
  run: null,
  restore: null,
  list: LIST,
  plan: PLAN,
  testPlan: TEST_PLAN,
  storage: {
    sources: { database: 38 * MB, files: 512 * MB },
    sourcesBytes: 550 * MB,
    backupsBytes: LIST.reduce((s, e) => s + e.bytes, 0),
    count: LIST.length,
    free: 22.4 * GB,
    total: 64 * GB,
    projection: 14 * 412 * MB,
    minimumBytes: GB,
    low: false,
  },
  status: {
    last: { name: "2026-12-12_0200-automatic", end: "2026-12-12T01:00:42Z", kind: "automatic" },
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
        name: "2026-12-07_0200-automatic",
        at: "2026-12-07T03:00:00Z",
        ok: true,
        info: "2 parts, 1,298 items checked",
      },
      plan: TEST_PLAN,
    },
    keepOnlyNewest: { set: false, possible: false, effective: false },
  },
};

export const DEMO_COMPARISON: BackupComparison = {
  name: "2026-12-10_1730-manual",
  metadata: LIST[1]?.metadata ?? null,
  versions: [
    { what: "app", then: "1.4.0", now: "1.5.0", same: false },
    { what: "node", then: "24.11.0", now: "24.11.0", same: true },
    { what: "sqlite", then: "3.50.4", now: "3.50.4", same: true },
  ],
  problems: [],
  notes: [],
  needsKey: false,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

/**
 * A fetcher that answers `<api>/…` with the demo backups and keeps changes (delete, schedule, what
 * for?) in memory. "Back up now" finishes at once with a new entry.
 */
export function demoBackupFetcher(api = "/api/backup"): typeof fetch {
  let state: BackupAnswer = structuredClone(DEMO_BACKUP);
  const base = api.replace(/\/$/u, "");
  return async (input, init) => {
    const url = new URL(
      String(input instanceof Request ? input.url : input),
      "http://demo.invalid",
    );
    const method = init?.method ?? "GET";
    const rest = url.pathname.slice(base.length).split("/").filter(Boolean).map(decodeURIComponent);
    const body = (): Record<string, unknown> => {
      try {
        return typeof init?.body === "string"
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : {};
      } catch {
        return {};
      }
    };
    if (!url.pathname.startsWith(base)) return json({ error: { key: "notFound" } }, 404);
    if (rest.length === 0 && method === "GET") return json(state);
    const [first, second] = rest;
    if (first === "now" && method === "POST") {
      const reason = typeof body().reason === "string" ? String(body().reason) : undefined;
      const name = "2026-12-12_1015-manual";
      const entry: BackupEntry = {
        name,
        metadata: metadata(
          name,
          "2026-12-12T09:15:00Z",
          "manual",
          413 * MB,
          reason ? { reason } : {},
        ),
        bytes: 413 * MB,
        fingerprint: FINGERPRINT,
      };
      state = {
        ...state,
        list: [entry, ...state.list.filter((e) => e.name !== name)],
        run: {
          kind: "backup",
          title: { key: "run.backup", text: "Backup" },
          status: "done",
          step: { key: "step.done", text: "done" },
          bytes: entry.bytes,
          total: entry.bytes,
          started: "2026-12-12T09:15:00Z",
          ended: "2026-12-12T09:15:42Z",
        },
        status: { ...state.status, last: { name, end: "2026-12-12T09:15:42Z", kind: "manual" } },
      };
      return json(state.run, 202);
    }
    if (first === "delete" && method === "POST") {
      const names = Array.isArray(body().names) ? (body().names as string[]) : [];
      state = { ...state, list: state.list.filter((e) => !names.includes(e.name)) };
      return json({ deleted: names, failed: [] });
    }
    if (first === "plan" && method === "PUT") {
      state = { ...state, plan: { ...state.plan, ...(body() as Partial<BackupPlan>) } };
      return json(state.plan);
    }
    if (first === "test-plan" && method === "PUT") {
      state = { ...state, testPlan: { ...state.testPlan, ...(body() as Partial<TestPlan>) } };
      return json(state.testPlan);
    }
    if (first === "upload" && second && method === "PUT") {
      const name = second.replace(/\.backup$/u, "");
      const entry: BackupEntry = {
        name,
        metadata: null,
        bytes: 377 * MB,
        fingerprint: FINGERPRINT,
      };
      state = { ...state, list: [...state.list, entry] };
      return json(entry, 201);
    }
    if (second === "compare" && method === "POST") {
      const found = state.list.find((e) => e.name === first);
      if (found?.metadata)
        return json({ ...DEMO_COMPARISON, name: first, metadata: found.metadata });
      return json({
        ...DEMO_COMPARISON,
        name: first,
        metadata: null,
        needsKey: true,
        versions: [],
        notes: [
          {
            key: "restore.keyNeeded",
            text: "This backup was made with another key: enter the key from its emergency sheet.",
          },
        ],
      });
    }
    if (second === "check" && method === "POST") {
      state = {
        ...state,
        list: state.list.map((e) =>
          e.name === first
            ? {
                ...e,
                check: { at: "2026-12-12T09:20:00Z", ok: true, checksum: "ok", decrypt: "ok" },
              }
            : e,
        ),
      };
      return json({ kind: "check", status: "done" }, 202);
    }
    return json({ error: { key: "demo", text: "Not in the demo." } }, 404);
  };
}
