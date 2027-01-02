// From Ablago (motom001/dms), server/src/sicherung/datenbankabzug.ts (snapshot of the database) and sicherung-hilfen.ts (dateienUnter).
/**
 * Sources: what goes into a backup. The app registers them; each one dumps its data as items and puts a restored
 * copy back in place. Two come with the package: a SQLite file and a data folder. A PostgreSQL database comes from
 * `postgresSource` of `@basis-app/postgres`.
 *
 * Same point in time: before any item is written, every source takes its snapshot (`dump()`), the SQLite source a
 * consistent copy through `VACUUM INTO`, the folder source the list of its files.
 */
import { createReadStream } from "node:fs";
import { copyFile, cp, mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, normalize, relative, sep } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { BackupError } from "./ports.js";

/** One item of a source in the archive: a file, a database copy, a table … */
export interface BackupItem {
  /** Path relative to the source, with "/" (no "..", not absolute). */
  path: string;
  size?: number;
  /** More about the item for the app's own file format (`BackupFormat.entry`), e.g. the columns of a table. */
  facts?: Record<string, unknown>;
  data: AsyncIterable<Buffer | Uint8Array> | Buffer;
}

export interface SourceDump {
  /** Versions and other facts, readable in the metadata (no user data). */
  info?: Record<string, unknown>;
  /** Counts checked again on restore (e.g. rows per table). May still grow until the last item was handed out. */
  counts?: Record<string, number>;
  items: AsyncIterable<BackupItem>;
  /** Called when the backup is over, also after a failure (e.g. delete a temporary copy). */
  release?(): Promise<void>;
}

/** A source restored into a staging folder: its items lie under `dir` with their paths. */
export interface StagedSource {
  name: string;
  dir: string;
  info: Record<string, unknown>;
  counts: Record<string, number>;
  /** `BackupItem.facts` of the items that have any, by path. */
  facts: Record<string, Record<string, unknown>>;
  /** A test restore: check only, never put in place. */
  test: boolean;
}

/** An item as it comes out of the backup. */
export interface ReceivedItem extends BackupItem {
  data: AsyncIterable<Buffer>;
}

/** What putting a source in place returns: undo it, or make it final. */
export interface RestoreHandle {
  /** Put the previous state back (another source failed after this one). */
  undo(): Promise<void>;
  /** Make it final. `keepPrevious`: keep the previous state next to it; returns where, or null. */
  commit(keepPrevious: boolean): Promise<string | null>;
}

export interface BackupSource {
  /** Unique name, letters, digits and "-". */
  name: string;
  /** Where the data lives: for the "same disk" warning and as the place for the staging folder. */
  path?: string;
  /** Size today in bytes (storage calculation, estimate of the next backup). */
  size(): Promise<number>;
  /** Take the snapshot and hand out the items. `tempDir` is a folder for temporary files. */
  dump(context: { tempDir: string }): Promise<SourceDump>;
  /**
   * Take the items while the backup is read, instead of finding them in the staging folder (e.g. rows straight into
   * a second schema, or files that a test restore only checks). Called before the first item; the function it returns
   * gets one item after the other. Whether the backup is genuine and complete is certain only at `verify`: until then
   * keep everything apart from the current state, and remove it in `discard`.
   */
  receive?(staged: StagedSource): Promise<(item: ReceivedItem) => Promise<void>>;
  /** Check a staged copy (test restore and before a real restore). Throws on a problem; may return a note. */
  verify?(staged: StagedSource): Promise<string | void>;
  /**
   * Put a staged copy in place (real restore only, after every source was verified). The last source of the list comes
   * first: a database listed before the files it points to takes its place only when they are there. In a test restore
   * the items are written to the staging folder only when the source has `verify` and no `receive`.
   */
  restore(staged: StagedSource): Promise<RestoreHandle>;
  /**
   * Remove what `verify` made outside the staging folder (e.g. a second database schema). Called when the copy is
   * not put in place: after every test restore and after a failure, even one before `verify`.
   */
  discard?(staged: StagedSource): Promise<void>;
  /** After a restart: remove what runs that were cut off left outside the staging folder. */
  removeLeftovers?(): Promise<void>;
}

/** Is a relative path inside its folder? */
export const isSafePath = (path: string) => {
  const n = normalize(path);
  return (
    !!path &&
    !n.startsWith("..") &&
    !n.startsWith(sep) &&
    !n.startsWith("/") &&
    !n.includes(`..${sep}`) &&
    !/^[a-zA-Z]:/.test(n)
  );
};

/** All files under a folder, with path relative to it ("/" as separator), sorted; `*.tmp` left out. */
export async function filesUnder(
  root: string,
): Promise<Array<{ path: string; full: string; size: number }>> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true, recursive: true });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const list = entries
    .filter((d) => d.isFile() && !d.name.endsWith(".tmp"))
    .map((d) => join(d.parentPath, d.name))
    .sort();
  const result: Array<{ path: string; full: string; size: number }> = [];
  for (const full of list) {
    const s = await stat(full).catch(() => null);
    if (!s?.isFile()) continue; // deleted meanwhile
    result.push({ path: relative(root, full).split(sep).join("/"), full, size: s.size });
  }
  return result;
}

/** Moves a file or folder; across disks by copying. */
async function move(from: string, to: string) {
  await mkdir(dirname(to), { recursive: true });
  try {
    await rename(from, to);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
    await cp(from, to, { recursive: true, errorOnExist: true, force: false });
    await rm(from, { recursive: true, force: true });
  }
}

/** Moves every entry of one folder into another (the folders themselves stay: they may be mount points). */
async function moveEntries(from: string, to: string) {
  await mkdir(to, { recursive: true });
  for (const n of await readdir(from).catch(() => [] as string[]))
    await move(join(from, n), join(to, n));
}

const stamp = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14);

export interface SqliteSourceOptions {
  /** Name in the archive, default "database". */
  name?: string;
  /** Path of the database file. */
  path: string;
  /** Tables whose rows are counted at backup and checked again on restore. */
  countTables?: string[];
  /** Close the app's connections before the file is replaced (restore). */
  close?(): void | Promise<void>;
  /** Open them again afterwards (also after an undo). */
  reopen?(): void | Promise<void>;
}

const ITEM = "database.sqlite";
const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** Loaded only here: an app without SQLite does not load it, and Node.js prints no warning about it at the start. */
async function openReadOnly(path: string): Promise<DatabaseSync> {
  const { DatabaseSync } = await import("node:sqlite");
  return new DatabaseSync(path, { readOnly: true });
}

function countRows(db: DatabaseSync, tables: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const row = db.prepare(`SELECT count(*) AS n FROM ${quote(t)}`).get() as { n: number };
    counts[t] = Number(row.n);
  }
  return counts;
}

/**
 * A SQLite database file (through `node:sqlite`). The backup is a consistent copy made with `VACUUM INTO` on a
 * read-only connection, while the app keeps writing.
 */
export function sqliteSource(options: SqliteSourceOptions): BackupSource {
  const name = options.name ?? "database";
  const tables = options.countTables ?? [];
  return {
    name,
    path: options.path,
    async size() {
      let bytes = 0;
      for (const end of ["", "-wal"])
        bytes += (await stat(`${options.path}${end}`).catch(() => null))?.size ?? 0;
      return bytes;
    },
    async dump({ tempDir }) {
      await mkdir(tempDir, { recursive: true });
      const copy = join(tempDir, `${name}-${stamp()}-${process.pid}.sqlite`);
      await rm(copy, { force: true });
      const db = await openReadOnly(options.path);
      let info: Record<string, unknown>;
      let counts: Record<string, number>;
      try {
        db.exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`);
        const version = db.prepare("SELECT sqlite_version() AS v").get() as { v: string };
        const user = db.prepare("PRAGMA user_version").get() as { user_version: number };
        info = { sqlite: version.v, userVersion: Number(user.user_version) };
      } finally {
        db.close();
      }
      const snap = await openReadOnly(copy);
      try {
        counts = countRows(snap, tables);
      } finally {
        snap.close();
      }
      const size = (await stat(copy)).size;
      return {
        info,
        counts,
        items: (async function* () {
          yield { path: ITEM, size, data: createReadStream(copy) as AsyncIterable<Buffer> };
        })(),
        release: () => rm(copy, { force: true }),
      };
    },
    async verify(staged) {
      const file = join(staged.dir, ITEM);
      if (!(await stat(file).catch(() => null)))
        throw new BackupError(422, "restore.itemMissing", { source: name });
      const db = await openReadOnly(file);
      try {
        const check = db.prepare("PRAGMA integrity_check").all() as Array<Record<string, unknown>>;
        const result = check.map((r) => String(Object.values(r)[0])).join("; ");
        if (result !== "ok")
          throw new BackupError(422, "restore.databaseDamaged", { source: name, result });
        const counts = countRows(
          db,
          Object.keys(staged.counts).filter((k) => k !== "items" && tables.includes(k)),
        );
        const off = Object.entries(counts).filter(([k, n]) => n !== staged.counts[k]);
        if (off.length)
          throw new BackupError(422, "restore.countMismatch", {
            source: name,
            details: off.map(([k, n]) => `${k} ${n}/${staged.counts[k]}`).join(", "),
          });
        return Object.entries(counts)
          .map(([k, n]) => `${k}: ${n}`)
          .join(", ");
      } finally {
        db.close();
      }
    },
    async restore(staged) {
      const target = options.path;
      const previous = `${target}.before-restore-${stamp()}`;
      const incoming = `${target}.restoring`;
      await rm(incoming, { force: true });
      await copyFile(join(staged.dir, ITEM), incoming);
      await options.close?.();
      const had = !!(await stat(target).catch(() => null));
      let swapped = false;
      try {
        if (had) await rename(target, previous);
        for (const end of ["-wal", "-shm"]) await rm(`${target}${end}`, { force: true });
        await rename(incoming, target);
        swapped = true;
        await options.reopen?.();
      } catch (e) {
        // Also when the app cannot open the restored file, for example one of a newer version.
        if (swapped) {
          // What did not open may not close either; the file has to go back all the same.
          await (async () => options.close?.())().catch(() => {});
          for (const end of ["", "-wal", "-shm"]) await rm(`${target}${end}`, { force: true });
        }
        if (had && !(await stat(target).catch(() => null))) await rename(previous, target);
        await options.reopen?.();
        throw e;
      }
      return {
        async undo() {
          await options.close?.();
          await rm(target, { force: true });
          if (had) await rename(previous, target);
          await options.reopen?.();
        },
        async commit(keepPrevious) {
          if (!had) return null;
          if (keepPrevious) return basename(previous);
          await rm(previous, { force: true });
          return null;
        },
      };
    },
  };
}

export interface FolderSourceOptions {
  /** Name in the archive, default "files". */
  name?: string;
  /** The data folder. */
  path: string;
  /** Leave out a file (path relative to the folder, with "/"). `*.tmp` is always left out. */
  exclude?(path: string): boolean;
}

/**
 * A data folder with all its files. The list of files is fixed when the snapshot is taken; a file deleted before
 * it is read is left out (the end entry of the archive counts what really went in).
 */
export function folderSource(options: FolderSourceOptions): BackupSource {
  const name = options.name ?? "files";
  const list = async () =>
    (await filesUnder(options.path)).filter((f) => !options.exclude?.(f.path));
  return {
    name,
    path: options.path,
    async size() {
      return (await list()).reduce((s, f) => s + f.size, 0);
    },
    async dump() {
      const files = await list();
      return {
        info: {},
        counts: { files: files.length },
        items: (async function* () {
          for (const f of files) {
            const handle = await open(f.full, "r").catch((e: NodeJS.ErrnoException) => {
              if (e.code === "ENOENT") return null;
              throw e;
            });
            if (!handle) continue;
            const stream = handle.createReadStream();
            yield { path: f.path, size: f.size, data: stream as AsyncIterable<Buffer> };
          }
        })(),
      };
    },
    async restore(staged) {
      const target = options.path;
      const previous = `${target}.before-restore-${stamp()}`;
      await mkdir(target, { recursive: true });
      await moveEntries(target, previous);
      try {
        await moveEntries(staged.dir, target);
      } catch (e) {
        await rm(target, { recursive: true, force: true }).catch(() => {});
        await mkdir(target, { recursive: true });
        await moveEntries(previous, target);
        await rm(previous, { recursive: true, force: true });
        throw e;
      }
      return {
        async undo() {
          for (const n of await readdir(target))
            await rm(join(target, n), { recursive: true, force: true });
          await moveEntries(previous, target);
          await rm(previous, { recursive: true, force: true });
        },
        async commit(keepPrevious) {
          if (keepPrevious) return basename(previous);
          await rm(previous, { recursive: true, force: true });
          return null;
        },
      };
    },
  };
}
