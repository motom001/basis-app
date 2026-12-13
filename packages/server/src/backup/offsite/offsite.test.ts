// Tests of the off-site copy with a small fake WebDAV server (node:http) in this file.
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Actor as AccountActor } from "../../accounts/accounts.js";
import type { Account } from "../../store/types.js";
import { Backups } from "../backups.js";
import { backupRoutes } from "../http.js";
import { memorySettings, type Actor } from "../ports.js";
import { folderSource } from "../sources.js";
import { Offsite, OFFSITE_KEYS, RETRY_MINUTES } from "./offsite.js";
import { cleanSlim, OffsiteError, withoutCredentials, type OffsiteNotice } from "./ports.js";
import { offsiteRoutes } from "./routes.js";
import { texts } from "./texts.js";
import { parseMultistatus, webdavFolderUrl, WebdavTarget } from "./webdav.js";

interface FakeWebdav {
  url: string;
  files: Map<string, Buffer>;
  folders: Set<string>;
  requests: string[];
  /** Answer the next n requests of a method with this status. */
  failNext(method: string, status: number, times?: number): void;
  close(): Promise<void>;
}

const read = async (req: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
};

async function fakeWebdav(user = "sam", password = "secret-1"): Promise<FakeWebdav> {
  const files = new Map<string, Buffer>();
  const folders = new Set<string>(["/dav/"]);
  const requests: string[] = [];
  const failures: Array<{ method: string; status: number }> = [];
  const expected = `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
  const server: Server = createServer((req, res) => {
    void (async () => {
      const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
      requests.push(`${req.method} ${path}`);
      const body = await read(req);
      const failure = failures.findIndex((f) => f.method === req.method);
      if (failure >= 0) {
        res.statusCode = failures.splice(failure, 1)[0]!.status;
        return res.end();
      }
      if (req.headers.authorization !== expected) {
        res.statusCode = 401;
        res.setHeader("www-authenticate", 'Basic realm="dav"');
        return res.end();
      }
      const parent = path.replace(/[^/]+\/?$/, "");
      switch (req.method) {
        case "MKCOL":
          if (folders.has(path)) res.statusCode = 405;
          else if (!folders.has(parent)) res.statusCode = 409;
          else {
            folders.add(path);
            res.statusCode = 201;
          }
          return res.end();
        case "PUT":
          if (!folders.has(parent)) res.statusCode = 409;
          else {
            files.set(path, body);
            res.statusCode = 201;
          }
          return res.end();
        case "GET": {
          const f = files.get(path);
          if (!f) res.statusCode = 404;
          else res.setHeader("content-length", String(f.length));
          return res.end(f);
        }
        case "DELETE":
          res.statusCode = files.delete(path) ? 204 : 404;
          return res.end();
        case "PROPFIND": {
          if (!folders.has(path)) {
            res.statusCode = 404;
            return res.end();
          }
          const entries = [
            `<d:response><d:href>${encodeURI(path)}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
          ];
          if (req.headers.depth === "1") {
            for (const [p, f] of files)
              if (p.startsWith(path) && !p.slice(path.length).includes("/"))
                entries.push(
                  `<d:response><d:href>${encodeURI(p).replace(/&/g, "&amp;")}</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>${f.length}</d:getcontentlength><d:getlastmodified>Thu, 29 Oct 2026 02:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
                );
            for (const p of folders)
              if (p !== path && p.startsWith(path) && !p.slice(path.length, -1).includes("/"))
                entries.push(
                  `<d:response><d:href>${encodeURI(p)}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
                );
          }
          res.statusCode = 207;
          res.setHeader("content-type", "application/xml; charset=utf-8");
          return res.end(
            `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">${entries.join("")}</d:multistatus>`,
          );
        }
        default:
          res.statusCode = 405;
          return res.end();
      }
    })();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/dav/`,
    files,
    folders,
    requests,
    failNext(method, status, times = 1) {
      for (let i = 0; i < times; i++) failures.push({ method, status });
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

const ADMIN: Actor = { id: "a1", email: "sam@example.org", role: "admin" };
const BERLIN = "Europe/Berlin";
const PASSWORD = "secret-1";
const secrets = {
  seal: (p: string) => `sealed:${Buffer.from(p).toString("base64")}`,
  unseal: (s: string) => Buffer.from(s.slice(7), "base64").toString(),
};

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

async function setup(o: { password?: string; folder?: string } = {}) {
  const dav = await fakeWebdav("sam", PASSWORD);
  const root = await mkdtemp(join(tmpdir(), "basis-offsite-"));
  cleanups.push(async () => {
    await dav.close();
    await rm(root, { recursive: true, force: true });
  });
  const files = join(root, "files");
  await mkdir(files, { recursive: true });
  await writeFile(join(files, "note"), "Content of a made-up note");
  const settings = memorySettings();
  const notices: OffsiteNotice[] = [];
  const events: Array<{ action: string; details?: Record<string, unknown> }> = [];
  let now = Date.parse("2026-10-29T01:00:00Z");
  const clock = () => now;
  const folder = join(root, "backups");
  const offsite = new Offsite({
    folder,
    settings,
    secrets,
    notifyAdmins: async (n) => void notices.push(n),
    clock,
    timeZone: BERLIN,
    log: { record: (e) => void events.push(e) },
  });
  const key = randomBytes(32);
  const backups = new Backups({
    folder,
    sources: [folderSource({ path: files })],
    settings,
    backupKey: async () => key,
    emergencySheetDownloaded: async () => true,
    offsite,
    clock,
    timeZone: BERLIN,
  });
  await offsite.saveConfig(
    {
      url: dav.url,
      folder: o.folder ?? "backups/app",
      user: "sam",
      password: o.password ?? PASSWORD,
    },
    ADMIN,
  );
  /** A backup by hand, then wait for its copy. */
  const backup = async () => {
    const { finished } = await backups.create("manual", ADMIN);
    const m = (await finished)!;
    now += 60_000;
    await offsite.kick();
    return m.file.replace(/\.backup$/, "");
  };
  return {
    dav,
    root,
    folder,
    settings,
    notices,
    events,
    offsite,
    backups,
    backup,
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

describe("WebDAV target", () => {
  it("needs https outside the home network and no credentials in the address", () => {
    expect(() => webdavFolderUrl("http://cloud.example.org/dav/")).toThrow(OffsiteError);
    expect(webdavFolderUrl("http://192.168.1.5/dav", "backups/app").href).toBe(
      "http://192.168.1.5/dav/backups/app/",
    );
    expect(webdavFolderUrl("http://nas.local/dav/").href).toBe("http://nas.local/dav/");
    expect(webdavFolderUrl("https://cloud.example.org/remote.php/dav/files/sam").href).toBe(
      "https://cloud.example.org/remote.php/dav/files/sam/",
    );
    const key = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return (e as OffsiteError).key;
      }
      return null;
    };
    expect(key(() => webdavFolderUrl("http://cloud.example.org/"))).toBe("error.https");
    expect(key(() => webdavFolderUrl("https://sam:pw@cloud.example.org/"))).toBe(
      "error.urlCredentials",
    );
    expect(key(() => webdavFolderUrl("https://cloud.example.org/", "a/../b"))).toBe("error.folder");
    expect(key(() => webdavFolderUrl("ftp://cloud.example.org/"))).toBe("error.url");
  });

  it("reads a multistatus with any prefix, skips folders and other paths", () => {
    const folder = new URL("https://cloud.example.org/dav/b%20u/");
    const xml = `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">
      <D:response><D:href>/dav/b%20u/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response>
      <D:response><D:href>https://cloud.example.org/dav/b%20u/a%26b.backup</D:href><D:propstat><D:prop><D:resourcetype/><D:getcontentlength>12</D:getcontentlength><D:getlastmodified>Thu, 29 Oct 2026 02:00:00 GMT</D:getlastmodified></D:prop></D:propstat></D:response>
      <D:response><D:href>/dav/b%20u/sub/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response>
      <D:response><D:href>/dav/other/x.backup</D:href><D:propstat><D:prop><D:getcontentlength>1</D:getcontentlength></D:prop></D:propstat></D:response>
      <D:response><D:href>/dav/b%20u/x.json</D:href><D:propstat><D:prop/></D:propstat></D:response>
    </D:multistatus>`;
    expect(parseMultistatus(xml, folder)).toEqual([
      { name: "a&b.backup", size: 12, modified: "2026-10-29T02:00:00.000Z" },
      { name: "x.json", size: null },
    ]);
    expect(() => parseMultistatus("<html/>", folder)).toThrow(OffsiteError);
  });

  it("creates the folder, stores, lists, reads back and deletes; never follows a redirect", async () => {
    const dav = await fakeWebdav();
    cleanups.push(() => dav.close());
    const t = new WebdavTarget({ url: dav.url, folder: "a/b", user: "sam", password: PASSWORD });
    expect(t.describe()).toBe(`WebDAV ${dav.url}a/b/`);
    await t.test();
    expect(dav.folders.has("/dav/a/b/")).toBe(true);
    expect([...dav.files.keys()]).toEqual([]);
    await t.upload("x.backup", new Uint8Array([1, 2, 3]), 3);
    expect(await t.list()).toEqual([
      { name: "x.backup", size: 3, modified: "2026-10-29T02:00:00.000Z" },
    ]);
    const back = await t.download("x.backup");
    expect([...new Uint8Array(await new Response(back.body).arrayBuffer())]).toEqual([1, 2, 3]);
    await t.remove("x.backup");
    await t.remove("x.backup");
    expect(await t.list()).toEqual([]);
    dav.failNext("PROPFIND", 301);
    await expect(t.list()).rejects.toMatchObject({ key: "target.redirect", final: true });
    dav.failNext("PUT", 507);
    await expect(t.upload("y.backup", new Uint8Array([1]), 1)).rejects.toMatchObject({
      key: "target.full",
      final: false,
    });
    const wrong = new WebdavTarget({ url: dav.url, user: "sam", password: "wrong" });
    await expect(wrong.test()).rejects.toMatchObject({ key: "target.auth", final: true });
    const away = new WebdavTarget({ url: "http://127.0.0.1:9/dav/", user: "sam", password: "x" });
    await expect(away.list()).rejects.toMatchObject({ key: "target.network" });
  });
});

describe("off-site copy", () => {
  it("copies every backup with slim metadata, checks the size, keeps the password sealed", async () => {
    const t = await setup();
    const stored = await t.settings.get<{ password: string }>(OFFSITE_KEYS.target);
    expect(stored!.password.startsWith("sealed:")).toBe(true);
    expect(JSON.stringify(stored)).not.toContain(PASSWORD);
    expect(JSON.stringify(await t.offsite.view())).not.toContain("sealed:");
    expect((await t.offsite.view())!.passwordSet).toBe(true);
    const name = await t.backup();
    const archive = t.dav.files.get(`/dav/backups/app/${name}.backup`);
    expect(archive?.length).toBeGreaterThan(0);
    const slim = JSON.parse(
      t.dav.files.get(`/dav/backups/app/${name}.json`)!.toString(),
    ) as unknown;
    expect(cleanSlim(slim, `${name}.backup`, archive!.length)).not.toBeNull();
    expect(JSON.stringify(slim)).not.toContain("sam@example.org");
    const state = (await t.offsite.copies())[name]!;
    expect(state).toMatchObject({ status: "copied", attempts: 1, verified: "size" });
    expect(await t.offsite.inTransit(name)).toBe(false);
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(true);
    expect((await t.backups.status()).keepOnlyNewest.possible).toBe(true);
    const s = await t.offsite.status();
    expect(s).toMatchObject({ configured: true, enabled: true, failure: null, tooOld: false });
    expect(s.last?.name).toBe(name);
    expect(t.events.map((e) => e.action)).toContain("backup.offsite.copied");
    expect(JSON.stringify(t.events)).not.toContain(PASSWORD);
  });

  it("reads the copy back when asked to check the checksum", async () => {
    const t = await setup();
    await t.offsite.saveConfig({ verify: "checksum" }, ADMIN);
    const name = await t.backup();
    expect((await t.offsite.copies())[name]).toMatchObject({
      status: "copied",
      verified: "checksum",
    });
    expect(t.dav.requests.filter((r) => r.startsWith("GET")).length).toBe(1);
  });

  it("retries after 1, 5, 30 minutes, 2 and 6 hours, then fails with one notice", async () => {
    const t = await setup();
    t.dav.failNext("PUT", 503, 1);
    const name = await t.backup();
    let s = (await t.offsite.copies())[name]!;
    expect(s).toMatchObject({
      status: "in-transit",
      attempts: 1,
      reason: { key: "target.status" },
    });
    expect(Date.parse(s.nextTry!) - t.now()).toBe(60_000);
    expect(await t.offsite.inTransit(name)).toBe(true);
    // Retention keeps a backup whose copy is on its way.
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(false);
    await t.offsite.tick();
    expect((await t.offsite.copies())[name]!.status).toBe("in-transit");
    t.advance(60_000);
    await t.offsite.tick();
    expect((await t.offsite.copies())[name]!.status).toBe("copied");
    expect(t.notices).toEqual([]);

    t.dav.failNext("PUT", 500, RETRY_MINUTES.length + 1);
    const second = await t.backup();
    for (const minutes of RETRY_MINUTES) {
      s = (await t.offsite.copies())[second]!;
      expect(s.status).toBe("in-transit");
      t.advance(minutes * 60_000);
      await t.offsite.tick();
    }
    s = (await t.offsite.copies())[second]!;
    expect(s).toMatchObject({ status: "failed", attempts: RETRY_MINUTES.length + 1 });
    expect(t.notices.map((n) => n.kind)).toEqual(["offsite-failed"]);
    expect(t.notices[0]!.body.de).toContain(second);
    expect(t.notices[0]!.body.de).not.toContain(PASSWORD);
    await t.offsite.tick();
    expect(t.notices.length).toBe(1);
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(false);
    // Copy again by hand.
    await t.offsite.copy(second, ADMIN);
    await t.offsite.kick();
    expect((await t.offsite.copies())[second]!.status).toBe("copied");
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(true);
  });

  it("fails at once when the sign-in is refused", async () => {
    const t = await setup({ password: "wrong" });
    const name = await t.backup();
    expect((await t.offsite.copies())[name]).toMatchObject({
      status: "failed",
      attempts: 1,
      reason: { key: "target.auth" },
    });
    expect(t.notices.map((n) => n.kind)).toEqual(["offsite-failed"]);
    expect((await t.offsite.test(ADMIN)).ok).toBe(false);
  });

  it("reports once when no copy arrived for more than 2 days", async () => {
    const t = await setup();
    const name = await t.backup();
    const since = new Date(t.now() + 60_000).toISOString();
    await t.settings.set(OFFSITE_KEYS.copies, {
      ...(await t.settings.get<Record<string, unknown>>(OFFSITE_KEYS.copies)),
      "2026-10-29_0300-manual": {
        status: "in-transit",
        start: since,
        since,
        at: since,
        attempts: 3,
        nextTry: new Date(t.now() + 10 * 86_400_000).toISOString(),
        reason: { key: "target.full" },
      },
    });
    expect(await t.offsite.notify()).toBeNull();
    t.advance(3 * 86_400_000);
    expect(await t.offsite.notify()).toBe(`old:${name}`);
    expect(t.notices.map((n) => n.kind)).toEqual(["offsite-too-old"]);
    expect(t.notices[0]!.body.en).toContain("The storage at the target is full.");
    expect(await t.offsite.notify()).toBeNull();
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(false);
  });

  it("allows “keep only the newest locally” only once a copy succeeded", async () => {
    const t = await setup();
    await expect(t.backups.savePlan({ keepOnlyNewest: true }, ADMIN)).rejects.toMatchObject({
      key: "error.keepOnlyNewestWithoutOffsite",
    });
    await t.backup();
    expect((await t.backups.savePlan({ keepOnlyNewest: true }, ADMIN)).keepOnlyNewest).toBe(true);
    await t.offsite.saveConfig({ enabled: false }, ADMIN);
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(false);
  });

  it("lists the backups at the target and fetches one back, checked by size and checksum", async () => {
    const t = await setup();
    const name = await t.backup();
    await t.backups.remove([name], ADMIN);
    const remote = await t.offsite.remote();
    expect(remote).toHaveLength(1);
    expect(remote[0]).toMatchObject({ name, local: false });
    expect(remote[0]!.metadata?.sha256).toMatch(/^[0-9a-f]{64}$/);
    const { finished } = await t.offsite.fetchBack(name, ADMIN);
    expect(await finished).toMatchObject({ status: "done" });
    expect((await t.backups.list()).map((x) => x.name)).toEqual([name]);
    await expect(t.offsite.fetchBack(name, ADMIN)).rejects.toMatchObject({
      key: "error.alreadyLocal",
    });
    // The normal check works on it: decrypted with the key.
    expect(await t.backups.check(name, ADMIN).finished).toMatchObject({ ok: true, decrypt: "ok" });

    // Changed at the target: refused, nothing left behind.
    await t.backups.remove([name], ADMIN);
    const file = t.dav.files.get(`/dav/backups/app/${name}.backup`)!;
    file[file.length - 1]! ^= 1;
    const changed = await (await t.offsite.fetchBack(name, ADMIN)).finished;
    expect(changed).toMatchObject({ status: "failed", error: { key: "error.checksumMismatch" } });
    expect((await readdir(t.folder)).filter((n) => n.includes(name))).toEqual([]);
    // Without metadata at the target: refused.
    t.dav.files.delete(`/dav/backups/app/${name}.json`);
    await expect(t.offsite.fetchBack(name, ADMIN)).rejects.toMatchObject({
      key: "error.noChecksum",
    });
    await expect(t.offsite.fetchBack("nothing", ADMIN)).rejects.toMatchObject({
      key: "error.notAtTarget",
    });
  });

  it("deletes nothing at the target by default; with “delete old” the retention applies there", async () => {
    const t = await setup({ folder: "" });
    const days = ["01", "02", "03", "04", "05"];
    for (const d of days) {
      const name = `2026-10-${d}_0200-automatic`;
      t.dav.files.set(`/dav/${name}.backup`, Buffer.from("x"));
      t.dav.files.set(
        `/dav/${name}.json`,
        Buffer.from(
          JSON.stringify({
            format: 1,
            slim: true,
            file: `${name}.backup`,
            size: 1,
            sha256: "0".repeat(64),
            start: `2026-10-${d}T01:00:00.000Z`,
            kind: "automatic",
            encryption: { method: "AES-256-GCM", fingerprint: "f" },
          }),
        ),
      );
    }
    t.dav.files.set("/dav/2026-10-01_0300-manual.backup", Buffer.from("x"));
    await t.backup();
    expect([...t.dav.files.keys()].filter((k) => k.endsWith(".backup")).length).toBe(7);
    const config = (await t.offsite.config())!;
    const gone = await t.offsite.cleanUp((await t.offsite.target())!, {
      ...config,
      deleteOld: true,
      retention: { daily: 2, weekly: 0, monthly: 0 },
    });
    expect(gone.sort()).toEqual([
      "2026-10-01_0200-automatic",
      "2026-10-02_0200-automatic",
      "2026-10-03_0200-automatic",
    ]);
    expect(t.dav.files.has("/dav/2026-10-01_0300-manual.backup")).toBe(true);
    expect(t.dav.files.has("/dav/2026-10-01_0200-automatic.json")).toBe(false);
  });

  it("checks the settings of the target", async () => {
    const t = await setup();
    await expect(
      t.offsite.saveConfig({ url: "http://cloud.example.org/" }, ADMIN),
    ).rejects.toMatchObject({
      key: "error.https",
    });
    await expect(t.offsite.saveConfig({ retention: { daily: -1 } }, ADMIN)).rejects.toMatchObject({
      key: "error.retention",
    });
    await expect(t.offsite.saveConfig({ verify: "maybe" }, ADMIN)).rejects.toMatchObject({
      key: "error.verify",
    });
    await t.offsite.removeConfig(ADMIN);
    await expect(
      t.offsite.saveConfig({ url: "https://cloud.example.org/dav/", user: "sam" }, ADMIN),
    ).rejects.toMatchObject({ key: "error.passwordMissing" });
    expect(await t.offsite.status()).toMatchObject({
      configured: false,
      keepOnlyNewestPossible: false,
    });
  });
});

describe("routes", () => {
  const account = (role: string) =>
    ({
      id: "a1",
      email: "sam@example.org",
      name: "Sam",
      role,
      locked: false,
      locale: null,
      lastSignInAt: null,
      createdAt: 0,
      updatedAt: 0,
    }) as unknown as Account;
  const session = (fresh: boolean, role = "admin"): AccountActor => ({
    account: account(role),
    via: "session",
    viaId: "s1",
    fresh,
  });

  it("only for admins; changing the target needs a fresh sign-in; reachable through the backup routes", async () => {
    const t = await setup();
    let who: AccountActor | null = null;
    const offsite = offsiteRoutes({ offsite: t.offsite, authenticate: async () => who });
    const routes = backupRoutes({
      backups: t.backups,
      authenticate: async () => ADMIN,
      offsite,
    });
    const req = async (path: string, init: RequestInit = {}) =>
      (await routes.handle(new Request(`http://example.org${path}`, init)))!;
    expect((await req("/api/backup/offsite")).status).toBe(401);
    who = session(true, "person");
    expect((await req("/api/backup/offsite")).status).toBe(403);
    who = session(false);
    const overview = (await (await req("/api/backup/offsite")).json()) as {
      target: Record<string, unknown>;
      status: { configured: boolean };
    };
    expect(overview.status.configured).toBe(true);
    expect(overview.target.passwordSet).toBe(true);
    expect(JSON.stringify(overview)).not.toContain("sealed:");
    const put = (body: unknown) =>
      req("/api/backup/offsite/target", {
        method: "PUT",
        headers: { "accept-language": "de" },
        body: JSON.stringify(body),
      });
    const stale = await put({ deleteOld: true });
    expect(stale.status).toBe(403);
    expect(((await stale.json()) as { error: { text: string } }).error.text).toContain("erneut an");
    who = session(true);
    expect((await put({ deleteOld: true })).status).toBe(200);
    const bad = await put({ url: "http://cloud.example.org/" });
    expect(bad.status).toBe(422);
    expect(((await bad.json()) as { error: { text: string } }).error.text).toContain("Heimnetz");
    const test = (await (await req("/api/backup/offsite/test", { method: "POST" })).json()) as {
      ok: boolean;
      message: { text: string };
    };
    expect(test).toMatchObject({
      ok: true,
      message: { text: "Connection works: signed in, folder can be written." },
    });
    const name = await t.backup();
    const remote = (await (await req("/api/backup/offsite/remote")).json()) as Array<{
      name: string;
    }>;
    expect(remote.map((r) => r.name)).toEqual([name]);
    await t.backups.remove([name], ADMIN);
    const fetch = await req("/api/backup/offsite/fetch", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    expect(fetch.status).toBe(202);
    await new Promise((r) => setTimeout(r, 50));
    while (t.offsite.currentFetch()?.status === "running")
      await new Promise((r) => setTimeout(r, 20));
    expect(t.offsite.currentFetch()?.status).toBe("done");
    expect((await req("/api/backup/offsite/copy", { method: "POST", body: "{}" })).status).toBe(
      422,
    );
    expect((await req("/api/backup/offsite/target", { method: "DELETE" })).status).toBe(200);
    expect(await t.offsite.config()).toBeNull();
    // Other backup routes still answer.
    expect((await req("/api/backup")).status).toBe(200);
  });
});

describe("texts", () => {
  it("has the same keys in English and German", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
  });
  it("removes credentials from addresses", () => {
    expect(withoutCredentials("see https://sam:pw@cloud.example.org/dav")).toBe(
      "see https://cloud.example.org/dav",
    );
  });
});
