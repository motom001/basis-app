/**
 * Made-up backups of the demo house, for tests, screenshots and the showcase (#200): no real data.
 * `demoBackupFetcher` answers the routes of `@basis-app/server`'s backup part from memory, with the
 * server's texts in English or German after the request's `accept-language`; every run finishes at
 * once. It also answers the off-site routes (`/api/backup/offsite…`, #201) with a made-up WebDAV
 * target, and the check of a key from the emergency sheet (#202): the oldest backup was made with an
 * earlier key, `DEMO_SHEET_KEY`.
 */
import type {
  BackupAnswer,
  BackupEntry,
  BackupMetadata,
  BackupPlan,
  BackupRun,
  Comparison,
  RestoreKeyOutcome,
  RestoreRun,
  ServerText,
  TestPlan,
} from "./backup.js";
import type { CopyState, FetchRun, OffsiteAnswer, OffsiteTarget, RemoteBackup } from "./offsite.js";

const MB = 1024 ** 2;
const GB = 1024 ** 3;
const FINGERPRINT = "7Q2M-K9XD-4HPA";
/** Fingerprint of the earlier key the oldest demo backup was made with. */
const EARLIER = "3F8T-W2NC-6JRB";
/** The made-up key on the emergency sheet of the earlier key, as it is printed there. */
export const DEMO_SHEET_KEY = "X80z zYh2 45eP zE_y ZP8q 27eF G58_ Ifwm eWHb wBzp TqC";
/** Any other well-formed key has this fingerprint in the demo. */
const OTHER = "9KZE-R4TM-2VQL";
const plain = (key: unknown) => (typeof key === "string" ? key.replace(/\s+/gu, "") : "");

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
  earlier(
    entry("2026-12-01_0200-automatic", "2026-12-01T01:00:00Z", "automatic", 1.31 * GB, {
      test: { at: "2026-12-06T03:00:00Z", ok: true, info: "1,240 items read and decrypted" },
    }),
  ),
];

/** A backup made with the earlier key. */
function earlier(x: BackupEntry): BackupEntry {
  return {
    ...x,
    fingerprint: EARLIER,
    metadata: x.metadata
      ? { ...x.metadata, encryption: { ...x.metadata.encryption, fingerprint: EARLIER } }
      : null,
  };
}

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

const copied = (start: string, at: string, verified: "size" | "checksum"): CopyState => ({
  status: "copied",
  start,
  since: start,
  at,
  attempts: 1,
  verified,
});

/** The off-site copy of the demo house (#201): a made-up WebDAV storage. */
export const DEMO_OFFSITE: OffsiteAnswer = {
  target: {
    kind: "webdav",
    url: "https://cloud.example.org/remote.php/dav/files/sam/",
    folder: "backups/house",
    user: "sam",
    passwordSet: true,
    enabled: true,
    deleteOld: false,
    retention: { daily: 7, weekly: 4, monthly: 3 },
    verify: "size",
  },
  status: {
    configured: true,
    enabled: true,
    target: "WebDAV https://cloud.example.org/remote.php/dav/files/sam/backups/house",
    last: {
      name: "2026-12-11_1542-manual",
      start: "2026-12-11T14:42:00Z",
      at: "2026-12-11T14:49:00Z",
      verified: "checksum",
    },
    failure: {
      name: "2026-12-11_0200-automatic",
      at: "2026-12-11T09:20:00Z",
      reason: { key: "target.full" },
    },
    tooOld: false,
    keepOnlyNewestPossible: false,
    lastTest: {
      ok: true,
      at: "2026-12-02T18:30:00Z",
      message: { key: "test.ok" },
    },
    fetch: null,
  },
  copies: {
    "2026-12-12_0200-automatic": {
      status: "in-transit",
      start: "2026-12-12T01:00:00Z",
      since: "2026-12-12T01:01:34Z",
      at: "2026-12-12T09:10:00Z",
      attempts: 1,
      bytes: 0.61 * GB,
      total: 1.42 * GB,
    },
    "2026-12-11_1542-manual": copied("2026-12-11T14:42:00Z", "2026-12-11T14:49:00Z", "checksum"),
    "2026-12-11_0200-automatic": {
      status: "failed",
      start: "2026-12-11T01:00:00Z",
      since: "2026-12-11T01:01:34Z",
      at: "2026-12-11T09:20:00Z",
      attempts: 6,
      reason: { key: "target.full" },
    },
    "2026-12-10_0200-automatic": copied("2026-12-10T01:00:00Z", "2026-12-10T01:06:00Z", "size"),
    "2026-12-07_0200-automatic": copied("2026-12-07T01:00:00Z", "2026-12-07T01:05:00Z", "size"),
    "2026-12-01_0200-automatic": copied("2026-12-01T01:00:00Z", "2026-12-01T01:05:00Z", "size"),
  },
};

const slim = (name: string, start: string, bytes: number, fingerprint = FINGERPRINT) => ({
  file: `${name}.backup`,
  size: bytes,
  sha256: "9d1e7c0b5a4f3e2d" + "1c0b9a8f7e6d5c4b".repeat(3),
  start,
  kind: "automatic",
  encryption: { method: "AES-256-GCM", fingerprint },
});

/** What the demo target holds: copies of local backups and older ones only off site. */
export const DEMO_REMOTE: readonly RemoteBackup[] = [
  {
    name: "2026-12-11_1542-manual",
    size: 1.41 * GB,
    metadata: {
      ...slim("2026-12-11_1542-manual", "2026-12-11T14:42:00Z", 1.41 * GB),
      kind: "manual",
    },
    local: true,
  },
  {
    name: "2026-12-10_0200-automatic",
    size: 1.39 * GB,
    metadata: slim("2026-12-10_0200-automatic", "2026-12-10T01:00:00Z", 1.39 * GB),
    local: true,
  },
  {
    name: "2026-12-07_0200-automatic",
    size: 1.36 * GB,
    metadata: slim("2026-12-07_0200-automatic", "2026-12-07T01:00:00Z", 1.36 * GB),
    local: true,
  },
  {
    name: "2026-12-01_0200-automatic",
    size: 1.31 * GB,
    metadata: slim("2026-12-01_0200-automatic", "2026-12-01T01:00:00Z", 1.31 * GB, EARLIER),
    local: true,
  },
  {
    name: "2026-11-24_0200-automatic",
    size: 1.27 * GB,
    metadata: slim("2026-11-24_0200-automatic", "2026-11-24T01:00:00Z", 1.27 * GB, EARLIER),
    local: false,
  },
  {
    name: "2026-11-17_0200-automatic",
    size: 1.22 * GB,
    metadata: slim("2026-11-17_0200-automatic", "2026-11-17T01:00:00Z", 1.22 * GB, EARLIER),
    local: false,
  },
  { name: "2026-11-03_0200-automatic", size: 1.12 * GB, metadata: null, local: false },
];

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
    "error.freshSignIn": "Please sign in again first: this step needs a fresh sign-in.",
    "restore.keyInvalid":
      "The key entered doesn’t have the right form: 43 characters from A–Z, a–z, 0–9, - and _ (spaces don’t count).",
    "restore.keyMismatch":
      "The key entered has the fingerprint {given}; the backup needs {needed}. Use the emergency sheet for this backup.",
    "restore.keyNeeded":
      "This installation’s key doesn’t match the backup (fingerprint {fingerprint}). Enter the key from the emergency sheet.",
    "restore.keyFits": "The key fits this backup (fingerprint {fingerprint}, check word readable).",
    "restore.allReadable": "Every encrypted value can be read.",
    "offsite.test.ok": "Connection works: signed in, folder can be written.",
    "offsite.target.full": "The storage at the target is full.",
    "offsite.error.https":
      "The address must begin with https:// – http:// is only allowed for a device in the home network.",
    "offsite.error.passwordMissing": "Please enter the password.",
    "offsite.error.alreadyLocal": "This backup is already in the backup folder.",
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
    "error.freshSignIn":
      "Bitte melde dich zuerst neu an: dieser Schritt braucht eine frische Anmeldung.",
    "restore.keyInvalid":
      "Der eingegebene Schlüssel hat nicht die richtige Form: 43 Zeichen aus A–Z, a–z, 0–9, - und _ (Leerzeichen zählen nicht).",
    "restore.keyMismatch":
      "Der eingegebene Schlüssel hat den Fingerabdruck {given}; die Sicherung braucht {needed}. Nimm das Notfallblatt zu dieser Sicherung.",
    "restore.keyNeeded":
      "Der Schlüssel dieser Installation passt nicht zur Sicherung (Fingerabdruck {fingerprint}). Gib den Schlüssel vom Notfallblatt ein.",
    "restore.keyFits":
      "Der Schlüssel passt zu dieser Sicherung (Fingerabdruck {fingerprint}, Prüfwort lesbar).",
    "restore.allReadable": "Alle verschlüsselten Werte sind lesbar.",
    "offsite.test.ok": "Verbindung klappt: angemeldet, Ordner beschreibbar.",
    "offsite.target.full": "Der Speicher am Ziel ist voll.",
    "offsite.error.https":
      "Die Adresse muss mit https:// beginnen – http:// geht nur für ein Gerät im Heimnetz.",
    "offsite.error.passwordMissing": "Bitte das Passwort eintragen.",
    "offsite.error.alreadyLocal": "Diese Sicherung liegt schon im Sicherungsordner.",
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
  /** Start the off-site copy from this answer instead of `DEMO_OFFSITE`. */
  readonly offsite?: OffsiteAnswer;
  /** The person signed in long ago: saving the target, checking a key and restoring need a fresh sign-in. */
  readonly notFresh?: boolean;
  /** What the key step reports after a restore with the sheet's key; default every value readable. */
  readonly keyOutcome?: (choice: "adopt" | "reencrypt") => RestoreKeyOutcome;
}

/** The key step after a restore with the demo sheet's key: every value readable. */
const readableOutcome = (choice: "adopt" | "reencrypt"): RestoreKeyOutcome => ({
  choice: choice === "adopt" ? "adopted" : "reencrypted",
  fingerprint: choice === "adopt" ? EARLIER : FINGERPRINT,
  checkWord: true,
  resealed: choice === "adopt" ? 0 : 14,
  previousKeyFile: choice === "adopt" ? "/data/keys/backup.key.2026-12-12" : null,
  readable: true,
  kinds: [
    {
      id: "services",
      label: { en: "Access to connected services", de: "Zugänge zu verbundenen Diensten" },
      count: 6,
      unreadable: 0,
      unencrypted: 0,
      failed: false,
    },
    {
      id: "mail",
      label: { en: "Mail server password", de: "Passwort des Mailservers" },
      count: 1,
      unreadable: 0,
      unencrypted: 0,
      failed: false,
    },
    {
      id: "packages",
      label: { en: "Package settings", de: "Einstellungen der Pakete" },
      count: 7,
      unreadable: 0,
      unencrypted: 0,
      failed: false,
    },
  ],
});

/** Answers the backup routes (`/api/backup…`) from memory, as the server would. */
export function demoBackupFetcher(options: DemoBackupOptions = {}): typeof fetch {
  let state: BackupAnswer = structuredClone(options.start ?? DEMO_BACKUP) as BackupAnswer;
  let away: OffsiteAnswer = structuredClone(options.offsite ?? DEMO_OFFSITE) as OffsiteAnswer;
  let remote: RemoteBackup[] = structuredClone([...DEMO_REMOTE]) as RemoteBackup[];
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
    const notFresh = () => answer({ error: say("error.freshSignIn") }, 403);
    // The server's off-site texts carry their own keys; the demo keeps them apart with "offsite.".
    const sayOffsite = (key: string): ServerText => ({
      key,
      text: say(`offsite.${key}` as ServerKey).text ?? key,
    });
    const withText = (m: ServerText | null | undefined) => (m ? sayOffsite(m.key) : m);
    const offsiteView = (): OffsiteAnswer => ({
      ...away,
      status: {
        ...away.status,
        failure: away.status.failure
          ? { ...away.status.failure, reason: withText(away.status.failure.reason) ?? null }
          : null,
        lastTest: away.status.lastTest
          ? { ...away.status.lastTest, message: sayOffsite(away.status.lastTest.message.key) }
          : null,
      },
      copies: Object.fromEntries(
        Object.entries(away.copies).map(([n, c]) => [
          n,
          c.reason ? { ...c, reason: sayOffsite(c.reason.key) } : c,
        ]),
      ),
    });
    // Downloading asks first whether it may (fresh sign-in, as on the server).
    if (method === "HEAD" && /^\/api\/backup\/[^/]+\/file$/u.test(url.pathname))
      return options.notFresh ? notFresh() : new Response(null, { status: 200 });
    if (url.pathname === "/api/backup/offsite" || url.pathname.startsWith("/api/backup/offsite/")) {
      const what = `${method} ${url.pathname.slice("/api/backup/offsite".length)}`;
      switch (what) {
        case "GET ":
        case "GET /":
          return answer(offsiteView());
        case "PUT /target": {
          if (options.notFresh) return notFresh();
          const address = typeof body.url === "string" ? body.url.trim() : "";
          if (!address.startsWith("https://"))
            return answer({ error: sayOffsite("error.https") }, 422);
          const password = typeof body.password === "string" && body.password !== "";
          if (!password && !away.target?.passwordSet)
            return answer({ error: sayOffsite("error.passwordMissing") }, 422);
          const target = {
            ...(away.target ?? DEMO_OFFSITE.target!),
            ...body,
            url: address,
            passwordSet: true,
          } as OffsiteTarget & { password?: string };
          delete target.password;
          away = {
            ...away,
            target,
            status: {
              ...away.status,
              configured: true,
              enabled: target.enabled,
              target: `WebDAV ${address.replace(/\/$/u, "")}/${target.folder}`,
            },
          };
          return answer(target);
        }
        case "DELETE /target":
          if (options.notFresh) return notFresh();
          away = {
            target: null,
            status: {
              ...away.status,
              configured: false,
              enabled: false,
              target: null,
              failure: null,
            },
            copies: Object.fromEntries(
              Object.entries(away.copies).filter(([, c]) => c.status !== "in-transit"),
            ),
          };
          return answer({ removed: true });
        case "POST /test": {
          const result = { ok: true, at: now(), message: { key: "test.ok" } };
          away = { ...away, status: { ...away.status, lastTest: result } };
          return answer({ ...result, message: sayOffsite("test.ok") });
        }
        case "GET /remote":
          return answer(remote);
        case "POST /copy": {
          const name = String(body.name ?? "");
          const local = state.list.find((x) => x.name === name);
          if (!local) return answer({ error: say("error.notFound") }, 404);
          const start = local.metadata?.start ?? now();
          const copy = copied(start, now(), away.target?.verify ?? "size");
          away = {
            ...away,
            copies: { ...away.copies, [name]: copy },
            status: {
              ...away.status,
              failure: away.status.failure?.name === name ? null : away.status.failure,
            },
          };
          return answer(copy, 202);
        }
        case "GET /fetch":
          return answer(away.status.fetch);
        case "POST /fetch": {
          const name = String(body.name ?? "");
          const found = remote.find((x) => x.name === name);
          if (!found) return answer({ error: say("error.notFound") }, 404);
          if (found.local) return answer({ error: sayOffsite("error.alreadyLocal") }, 409);
          const bytes = found.metadata?.size ?? found.size ?? 0;
          const at = now();
          const run: FetchRun = {
            name,
            status: "done",
            bytes,
            total: bytes,
            started: at,
            ended: at,
          };
          remote = remote.map((x) => (x.name === name ? { ...x, local: true } : x));
          const back: BackupEntry = {
            name,
            metadata: null,
            bytes,
            fingerprint: found.metadata?.encryption.fingerprint ?? null,
          };
          const list = [...state.list, back];
          state = {
            ...state,
            list,
            storage: { ...state.storage, count: list.length, backupsBytes: sum(list) },
          };
          away = { ...away, status: { ...away.status, fetch: run } };
          return answer({ ...run, status: "running" }, 202);
        }
        default:
          return answer({ error: say("error.notFound") }, 404);
      }
    }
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
            // oxlint-disable-next-line unicorn/no-thenable -- a plain field "then" (version then and now), not a promise
            then: then[what] ?? "–",
            now: today[what] ?? "–",
            same: then[what] === today[what],
          })),
          problems: [],
          notes: [],
          needsKey: false,
        };
        if (
          found.fingerprint !== state.status.fingerprint &&
          plain(body.key) !== plain(DEMO_SHEET_KEY)
        )
          return answer({
            ...comparison,
            notes: [say("restore.keyNeeded", { fingerprint: found.fingerprint ?? "?" })],
            needsKey: true,
          });
        return answer(comparison);
      }
      case "POST :name/check-key": {
        if (!found) return missing();
        if (options.notFresh) return notFresh();
        const typed = plain(body.key);
        if (!/^[\w-]{43}$/u.test(typed)) return answer({ error: say("restore.keyInvalid") }, 422);
        const needed = found.fingerprint ?? "?";
        const given = typed === plain(DEMO_SHEET_KEY) ? EARLIER : OTHER;
        if (given !== needed)
          return answer({ error: say("restore.keyMismatch", { given, needed }) }, 422);
        return answer({
          fingerprint: needed,
          checkWord: true,
          note: say("restore.keyFits", { fingerprint: needed }),
        });
      }
      case "POST :name/restore": {
        if (!found) return missing();
        if (options.notFresh) return notFresh();
        const at = now();
        const withKey = found.fingerprint !== state.status.fingerprint;
        const choice = body.keyChoice === "adopt" ? "adopt" : "reencrypt";
        const outcome = withKey ? (options.keyOutcome ?? readableOutcome)(choice) : null;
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
            ...(outcome
              ? [
                  {
                    name: "key" as const,
                    status: outcome.readable ? ("ok" as const) : ("note" as const),
                    ...(outcome.readable ? { info: say("restore.allReadable") } : {}),
                  },
                ]
              : []),
          ],
          bytes: found.bytes,
          total: found.bytes,
          started: at,
          ended: at,
          ...(outcome
            ? {
                result: {
                  backup: name,
                  at,
                  by: "sam@example.org",
                  keyFingerprint: found.fingerprint ?? "",
                  kept: {},
                  notes: [],
                  encryption: outcome,
                },
              }
            : {}),
        };
        state = {
          ...state,
          restore: run,
          ...(outcome?.choice === "adopted"
            ? { status: { ...state.status, fingerprint: outcome.fingerprint } }
            : {}),
        };
        return answer(run, 202);
      }
      default:
        return missing();
    }
  };
}
