// From Ablago (motom001/dms), server/test/sicherung-extern.test.ts and sicherung-entfernt.test.ts.
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Backups } from "../backups.js";
import { memorySettings, type Actor } from "../ports.js";
import { folderSource } from "../sources.js";
import { CHUNK_MAX, PackageOffsite, type PackageOffsiteOptions } from "./packages.js";
import { readTargetList, type OffsitePackage, type PackagePort } from "./package-target.js";
import type { OffsiteNotice, SlimMetadata } from "./ports.js";

const SAM: Actor = { id: "a1", email: "sam@example.org", role: "admin" };
const DAY = 86_400_000;
const roots: string[] = [];
afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true });
});

/** A target in memory with a package in front of it. */
async function setup(o: Partial<PackageOffsiteOptions> = {}) {
  const root = await mkdtemp(join(tmpdir(), "basis-packages-"));
  roots.push(root);
  await mkdir(join(root, "files"));
  await writeFile(join(root, "files", "big"), randomBytes(200_000));
  const clock = { now: Date.parse("2026-10-31T10:00:00Z") };
  const target = {
    files: new Map<string, Buffer>(),
    metadata: new Map<string, unknown>(),
    broken: false,
    changed: false,
    asked: [] as string[],
    /** Offsets the package was asked to go on from. */
    offsets: [] as number[],
  };
  const webdav: OffsitePackage = {
    id: "webdav",
    name: "WebDAV",
    address: "https://sam:secret@cloud.example.org/backups",
    canFetch: true,
  };
  const packages: OffsitePackage[] = [webdav];
  const told: Array<{ name: string; metadata: SlimMetadata; packages: string[] }> = [];
  const port: PackagePort = {
    installed: async () => packages,
    announce: async (name, metadata, to) => void told.push({ name, metadata, packages: to }),
    list: async (id) => {
      target.asked.push(id);
      if (target.broken) throw new Error("no answer from https://sam:secret@cloud.example.org");
      return {
        target: "WebDAV https://sam:secret@cloud.example.org/backups",
        backups: [...target.files].map(([name, data]) => ({
          name,
          size: data.length,
          metadata: target.metadata.get(name),
        })),
      };
    },
    fetch: async (id, { name, offset }) => {
      target.offsets.push(offset);
      const stored = target.files.get(name)!;
      const data = target.changed ? Buffer.from(stored.map((x) => x ^ 1)) : stored;
      for (let i = 0; i < 2 && offset < data.length; i++)
        offset = (await offsite.receive(id, name, offset, data.subarray(offset, offset + 64_000)))
          .offset;
    },
  };
  const settings = memorySettings();
  const notices: OffsiteNotice[] = [];
  const events: Array<{ action: string; details?: Record<string, unknown> }> = [];
  const log = { record: (e: (typeof events)[number]) => void events.push(e) };
  const folder = join(root, "backups");
  const offsite: PackageOffsite = new PackageOffsite({
    folder,
    settings,
    packages: port,
    clock: () => clock.now,
    log,
    notifyAdmins: async (n) => void notices.push(n),
    ...o,
  });
  const key = randomBytes(32);
  const backups = new Backups({
    folder,
    sources: [folderSource({ path: join(root, "files") })],
    settings,
    backupKey: async () => key,
    emergencySheetDownloaded: async () => true,
    clock: () => clock.now,
    offsite,
    timeZone: "Europe/Berlin",
  });
  const make = async () => {
    clock.now += 120_000;
    const m = (await (await backups.create("manual", SAM, {})).finished)!;
    return m.file.replace(".backup", "");
  };
  const local = async () => (await backups.list()).map((x) => x.name);
  /** The package stores the copy at its target, as it would. */
  const copy = async (name: string) => {
    target.files.set(name, (await offsite.chunk("webdav", name)).data);
    target.metadata.set(name, structuredClone(await offsite.metadata("webdav", name)));
    await offsite.report("webdav", name, {
      status: "verified",
      verification: "checksum",
      target: "WebDAV https://sam:secret@cloud.example.org/backups",
    });
  };
  const leftovers = async () => (await readdir(folder)).filter((n) => n.includes(".fetch"));
  return {
    backups,
    clock,
    copy,
    events,
    folder,
    leftovers,
    local,
    make,
    notices,
    offsite,
    packages,
    port,
    settings,
    target,
    told,
    webdav,
  };
}

const refused = (status: number, key: string) => expect.objectContaining({ status, key });

describe("copies made by packages", () => {
  it("tells a package about every backup without person, counts or versions", async () => {
    const t = await setup();
    const name = await t.make();
    expect(t.told).toHaveLength(1);
    expect(t.told[0]).toMatchObject({ name, packages: ["webdav"] });
    expect(Object.keys(t.told[0]!.metadata).toSorted()).toEqual([
      "encryption",
      "file",
      "format",
      "kind",
      "sha256",
      "size",
      "slim",
      "start",
    ]);
    expect((await t.offsite.copies())[name]?.webdav?.status).toBe("waiting");
    expect(await t.offsite.inTransit(name)).toBe(true);
  });

  it("leaves out a package that still needs settings, and does nothing without one", async () => {
    const t = await setup();
    t.webdav.ready = false;
    await t.make();
    expect(t.told).toEqual([]);
    expect(await t.offsite.status()).toMatchObject({ last: null, failure: null, tooOld: false });
    expect(await t.offsite.remote([])).toMatchObject({ errors: [] });
    expect(t.target.asked).toEqual([]);
    t.packages.length = 0;
    await t.make();
    expect(await t.offsite.status()).toBeNull();
    expect(await t.offsite.remote([])).toBeNull();
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(false);
  });

  it("gives a package only the encrypted file it was told about, in chunks", async () => {
    const t = await setup();
    const name = await t.make();
    const file = await readFile(join(t.folder, `${name}.backup`));
    const first = await t.offsite.chunk("webdav", name, 0, 1000);
    const rest = await t.offsite.chunk("webdav", name, 1000);
    expect(first.size).toBe(file.length);
    expect(Buffer.concat([first.data, rest.data]).equals(file)).toBe(true);
    expect((await t.offsite.chunk("webdav", name, file.length)).data).toHaveLength(0);
    await expect(t.offsite.chunk("s3", name)).rejects.toEqual(refused(403, "packages.notTold"));
    await expect(t.offsite.chunk("webdav", "2020-01-01_0200-manual")).rejects.toEqual(
      refused(404, "error.localMissing"),
    );
    for (const bad of ["../secret", ".hidden", "a/b"])
      await expect(t.offsite.metadata("webdav", bad)).rejects.toEqual(
        refused(422, "error.invalidName"),
      );
    await expect(t.offsite.chunk("webdav", name, -1)).rejects.toThrow("packages.offset");
    await expect(t.offsite.chunk("webdav", name, 0, CHUNK_MAX + 1)).rejects.toThrow(
      "packages.length",
    );
  });

  it("checks every report and removes credentials", async () => {
    const t = await setup();
    const name = await t.make();
    const report = (x: unknown) => t.offsite.report("webdav", name, x);
    const bad: Array<[unknown, string]> = [
      [{ status: "waiting" }, "packages.status"],
      [null, "packages.status"],
      [{ status: "copied", verification: "guess" }, "packages.verification"],
      [{ status: "verified", verification: "size" }, "packages.verifiedHow"],
      [{ status: "copied", verification: "checksum" }, "packages.copiedHow"],
      [{ status: "failed" }, "packages.failedWhy"],
    ];
    for (const [input, key] of bad) await expect(report(input)).rejects.toEqual(refused(422, key));
    expect(await report({ status: "running", bytes: 5, total: 10, target: "x" })).toMatchObject({
      bytes: 5,
      total: 10,
    });
    const failed = await report({
      status: "failed",
      reason: "PUT https://sam:secret@cloud.example.org\n refused",
    });
    expect(failed.reason?.values?.message).toBe("PUT https://cloud.example.org refused");
    expect(failed.target).toBe("x");
    // Failed, and failed again: one failure in the log, without the package's text.
    await report({ status: "failed", reason: "again", final: true });
    expect(t.events.filter((e) => e.action === "backup.offsite.failed")).toEqual([
      { action: "backup.offsite.failed", actor: null, details: { name, package: "webdav" } },
    ]);
  });

  it("reads the answer to the call: report, error, given up", async () => {
    const t = await setup();
    const name = await t.make();
    const state = async () => (await t.offsite.copies())[name]!.webdav!;
    const began = t.clock.now + 1;
    await t.offsite.answered("webdav", name, { ok: true, began });
    expect((await state()).status).toBe("waiting");
    await t.offsite.answered("webdav", name, { ok: false, began, error: "busy" });
    expect(await state()).toMatchObject({
      status: "running",
      reason: { values: { message: "busy" } },
    });
    // Reported during the call: its end changes nothing.
    await t.offsite.answered("webdav", name, { ok: false, began: 0, final: true });
    expect((await state()).status).toBe("running");
    await t.offsite.gaveUp("webdav", name, "no answer");
    expect(await state()).toMatchObject({
      status: "failed",
      final: true,
      reason: { key: "packages.gaveUp", values: { reason: "no answer" } },
    });
    await t.offsite.answered("webdav", name, { ok: true, began, report: { status: "nonsense" } });
    expect((await state()).status).toBe("failed");
    // Tried again and only failed for the moment: no longer final.
    await t.offsite.answered("webdav", name, { ok: false, began: t.clock.now + 1, error: "busy" });
    expect((await state()).status).toBe("running");
    expect(await state()).not.toHaveProperty("final");
    await t.offsite.answered("webdav", name, { ok: true, began, report: { status: "copied" } });
    expect((await state()).status).toBe("copied");
    await t.offsite.gaveUp("webdav", name);
    await t.offsite.answered("webdav", name, { ok: false, began, final: true });
    expect((await state()).status).toBe("copied");
  });

  it("loses no report when several arrive at once", async () => {
    const t = await setup();
    t.packages.push({ id: "s3", name: "S3" });
    const names = [await t.make(), await t.make()];
    await Promise.all(
      names.flatMap((name) =>
        ["webdav", "s3"].map((id) => t.offsite.report(id, name, { status: "copied" })),
      ),
    );
    const states = Object.values(await t.offsite.copies()).flatMap((x) => Object.values(x));
    expect(states.map((s) => s.status)).toEqual(["copied", "copied", "copied", "copied"]);
  });

  it("tells the admins once per incident and names only the target", async () => {
    const t = await setup();
    const name = await t.make();
    await t.offsite.report("webdav", name, { status: "failed", reason: "later" });
    expect(await t.offsite.notify()).toBeNull();
    await t.offsite.report("webdav", name, { status: "failed", reason: "wrong sum", final: true });
    await vi.waitFor(() => expect(t.notices).toHaveLength(1));
    expect(await t.offsite.notify()).toBeNull();
    expect(t.notices[0]?.kind).toBe("offsite-failed");
    expect(t.notices[0]?.body.en).toContain("WebDAV (https://cloud.example.org/backups)");
    expect(t.notices[0]?.body.de).toContain("wrong sum");
    expect(JSON.stringify(t.notices)).not.toContain("secret");
  });

  it("notices when no copy arrived for more than 2 days", async () => {
    const t = await setup();
    const first = await t.make();
    await t.copy(first);
    const second = await t.make();
    await t.offsite.report("webdav", second, { status: "running", bytes: 1 });
    t.clock.now += 3 * DAY;
    expect(await t.offsite.status()).toMatchObject({ last: { name: first }, tooOld: true });
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(false);
    expect(await t.offsite.notify()).toBe(`old:${first}`);
    expect(t.notices[0]?.body.en).toContain("more than 2 days");
    await t.copy(second);
    expect(await t.offsite.status()).toMatchObject({ last: { name: second }, tooOld: false });
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(true);
    // Someone took a file away by hand while its copy was still open: nothing waits any more.
    const third = await t.make();
    await rm(join(t.folder, `${third}.backup`));
    t.clock.now += 3 * DAY;
    expect((await t.offsite.status())?.tooOld).toBe(false);
  });
});

describe("backups that are only off site", () => {
  it("stay in the list after they are gone locally, and still count as the last copy", async () => {
    const t = await setup();
    const name = await t.make();
    await t.copy(name);
    expect((await t.offsite.remote(await t.local()))?.alsoAtTarget).toEqual({ [name]: ["webdav"] });
    const lost = await t.make();
    await t.backups.remove([name, lost], SAM);
    expect(await t.offsite.copies()).toEqual({});
    const state = await t.offsite.remote([]);
    // No copy of the second one arrived: it is gone.
    expect(state?.only.map((b) => b.name)).toEqual([name]);
    expect(state?.only[0]).toMatchObject({
      packageName: "WebDAV",
      target: "WebDAV https://cloud.example.org/backups",
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(state?.only[0]?.notFetchable).toBeUndefined();
    expect(await t.offsite.status()).toMatchObject({ last: { name, status: "verified" } });
    expect(await t.offsite.keepOnlyNewestPossible()).toBe(true);
    // A package that can't list still says where it lies.
    t.webdav.canFetch = false;
    expect((await t.offsite.remote([]))?.only[0]).toMatchObject({
      name,
      notFetchable: "cannotFetch",
      target: "WebDAV https://cloud.example.org/backups",
    });
  });

  it("come back in chunks, checked, and are local backups again", async () => {
    let held = 0;
    const fetched: string[] = [];
    const t = await setup({
      lock: async () => {
        held++;
        return { release: async () => void held-- };
      },
      metadataFile: (m) => JSON.stringify({ from: m.file }),
      fetched: async (name) => void fetched.push(name),
    });
    const name = await t.make();
    await t.copy(name);
    const before = await readFile(join(t.folder, `${name}.backup`));
    await t.backups.remove([name], SAM);
    const { run, finished } = await t.offsite.fetchBack(name, SAM);
    expect([run.status, held]).toEqual(["running", 1]);
    await expect(t.offsite.fetchBack(name, SAM)).rejects.toEqual(refused(409, "error.busy"));
    expect(await finished).toMatchObject({ status: "done", bytes: before.length });
    expect(t.target.offsets).toEqual([0, 128_000]);
    expect((await readFile(join(t.folder, `${name}.backup`))).equals(before)).toBe(true);
    expect(await readFile(join(t.folder, `${name}.json`), "utf8")).toBe(
      `{"from":"${name}.backup"}`,
    );
    expect([held, fetched, await t.leftovers()]).toEqual([0, [name], []]);
    expect((await t.offsite.remote([name]))?.only).toEqual([]);
    await expect(t.offsite.fetchBack(name, SAM)).rejects.toEqual(
      refused(409, "error.alreadyLocal"),
    );
  });

  it("are not taken when the file, the checksum or the delivery is wrong", async () => {
    const t = await setup();
    const name = await t.make();
    await t.copy(name);
    await t.backups.remove([name], SAM);
    t.target.changed = true;
    const wrong = await (await t.offsite.fetchBack(name, SAM)).finished;
    expect(wrong).toMatchObject({ status: "failed", error: { key: "error.checksumMismatch" } });
    expect([await t.local(), await t.leftovers()]).toEqual([[], []]);
    const deliver = t.port.fetch!;
    t.port.fetch = async () => Promise.reject(new Error("https://sam:secret@cloud.example.org"));
    const stuck = await (await t.offsite.fetchBack(name, SAM)).finished;
    expect(stuck.error?.values?.message).toBe("https://cloud.example.org");
    t.port.fetch = async () => {};
    expect((await (await t.offsite.fetchBack(name, SAM)).finished).error?.key).toBe(
      "packages.stuck",
    );
    t.port.fetch = deliver;
    // The target names another checksum than the one we wrote down.
    const own = t.target.metadata.get(name) as SlimMetadata;
    t.target.metadata.set(name, { ...own, sha256: "0".repeat(64) });
    await expect(t.offsite.fetchBack(name, SAM)).rejects.toEqual(
      refused(409, "packages.different"),
    );
    t.target.broken = true;
    expect(await t.offsite.remote([], true)).toMatchObject({
      only: [{ name, notFetchable: "unreachable" }],
      errors: [{ reason: { values: { message: "no answer from https://cloud.example.org" } } }],
    });
    t.target.broken = false;
    t.target.files.clear();
    expect((await t.offsite.remote([], true))?.only[0]?.notFetchable).toBe("notAtTarget");
  });

  it("come back on a new installation that remembers nothing", async () => {
    const old = await setup();
    const name = await old.make();
    await old.copy(name);
    const t = await setup();
    await mkdir(t.folder);
    t.target.files.set(name, old.target.files.get(name)!);
    expect((await t.offsite.remote([]))?.only[0]?.notFetchable).toBe("noChecksum");
    t.target.metadata.set(name, old.target.metadata.get(name));
    expect((await (await t.offsite.fetchBack(name, null, "webdav")).finished).status).toBe("done");
    expect(await t.local()).toEqual([name]);
  });

  it("takes chunks only when asked, only from this package, without gaps and never too much", async () => {
    const t = await setup();
    const name = await t.make();
    await t.copy(name);
    await t.backups.remove([name], SAM);
    const data = Buffer.alloc(10);
    const refusals: unknown[] = [];
    const attempt = (...args: [string, string, number, Buffer]) =>
      t.offsite.receive(...args).catch((e: { key: string }) => refusals.push(e.key));
    await attempt("webdav", name, 0, data);
    t.port.fetch = async (id, { size }) => {
      refusals.length = 0;
      await attempt("s3", name, 0, data);
      await attempt(id, "2020-01-01_0200-manual", 0, data);
      await attempt(id, name, 5, data);
      await attempt(id, name, 0, Buffer.alloc(0));
      await attempt(id, name, 0, Buffer.alloc(size + 1));
    };
    await (
      await t.offsite.fetchBack(name, SAM)
    ).finished;
    expect(refusals).toEqual([
      "packages.notAsked",
      "packages.notAsked",
      "packages.nextOffset",
      "packages.length",
      "packages.tooMuch",
    ]);
    await expect(t.offsite.receive("webdav", "../x", 0, data)).rejects.toEqual(
      refused(422, "error.invalidName"),
    );
  });

  it("ends the run when nothing can be written, so that the next one can start", async () => {
    const t = await setup();
    const name = await t.make();
    await t.copy(name);
    await t.backups.remove([name], SAM);
    await mkdir(join(t.folder, `.${name}.fetch.part`));
    const failed = await (await t.offsite.fetchBack(name, SAM)).finished;
    expect(failed).toMatchObject({ status: "failed", error: { key: "error.other" } });
    await rm(join(t.folder, `.${name}.fetch.part`), { recursive: true });
    expect((await (await t.offsite.fetchBack(name, SAM)).finished).status).toBe("done");
  });

  it("can be taken off the list and shown again; nothing is deleted at the target", async () => {
    const t = await setup();
    const name = await t.make();
    await t.copy(name);
    await expect(t.offsite.hide([name], await t.local(), SAM)).rejects.toEqual(
      refused(409, "packages.hideLocal"),
    );
    await t.backups.remove([name], SAM);
    await expect(t.offsite.hide([], [], SAM)).rejects.toThrow("error.invalidName");
    await expect(t.offsite.hide(["2020-01-01_0200-manual"], [], SAM)).rejects.toEqual(
      refused(404, "error.notAtTarget"),
    );
    expect(await t.offsite.hide([name, name], [], SAM)).toEqual([name]);
    const hidden = async () => {
      const s = await t.offsite.remote([], true);
      return [s?.only.length, s?.hidden.map((b) => [b.name, b.by, b.notFetchable])];
    };
    expect(await hidden()).toEqual([0, [[name, SAM.email, undefined]]]);
    expect(t.target.files.has(name)).toBe(true);
    t.packages[0] = { ...t.webdav, id: "other" };
    t.target.broken = true;
    expect(await hidden()).toEqual([0, [[name, SAM.email, "unreachable"]]]);
    t.packages[0] = t.webdav;
    t.target.broken = false;
    await t.offsite.show(name, SAM);
    expect((await hidden())[0]).toBe(1);
    await expect(t.offsite.show(name, SAM)).rejects.toEqual(refused(404, "error.notAtTarget"));
  });

  it("reads the list of a target strictly", () => {
    const good = { name: "2026-10-31_0200-manual", size: 3 };
    const list = readTargetList(
      {
        target: "a\n b",
        backups: [good, good, null, { name: "../x", size: 1 }, { name: "y", size: -1 }],
      },
      ".backup",
    );
    expect(list).toEqual({ target: "a b", backups: [{ ...good, metadata: null }] });
    for (const bad of [null, "text", {}, { backups: "no" }])
      expect(() => readTargetList(bad, ".backup")).toThrow("target.badList");
    const many = Array.from({ length: 400 }, (_, i) => ({ name: `b${i}`, size: 1 }));
    expect(readTargetList({ backups: many }, ".backup").backups).toHaveLength(150);
  });
});
