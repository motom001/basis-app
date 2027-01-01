/**
 * The log on the disk: lines of JSON in files of about 1 MB, so that old entries go by removing whole files.
 * Each file is named after the number of its first entry (`log-<name>-<number>.jsonl`).
 *
 * Entries are written in small batches, warnings and errors at once. When the disk is full or the folder is gone,
 * the app runs on: the log stays in memory, the trouble is shown in the Workbench, and writing is tried again.
 */
import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  type Stats,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { RANK, type LogEntry } from "./log.js";
import type { LogTrouble } from "./settings.js";

export interface LogFileLimits {
  readonly keepMs: number;
  readonly maxBytes: number;
}

/** Where the log keeps its entries besides the memory. */
export interface LogFiles {
  /** Takes up what is there: the newest entries (oldest first, at most `max`) and the last number given. */
  open(
    limits: LogFileLimits,
    max: number,
  ): { readonly last: number; readonly entries: readonly LogEntry[] };
  /** New limits; also removes what is too old by now. */
  limit(limits: LogFileLimits): void;
  write(entry: LogEntry): void;
  /** Entries with a number below `before` that `fits` takes, newest first. */
  older(before: number, fits: (entry: LogEntry) => boolean, max: number): Promise<LogEntry[]>;
  flush(): void;
  /** Removes every file of the log. */
  remove(): void;
  readonly count: number;
  readonly bytes: number;
  readonly trouble: LogTrouble | null;
}

export interface LogFilesOptions {
  /** A folder of its own, e.g. `<data>/log`; made when it is missing. */
  readonly folder: string;
  /** With more than one process each needs its own name, the same after a restart, e.g. "1", "2". */
  readonly name?: string;
  readonly clock?: () => number;
  /** Called when writing starts to fail, and with `null` when it works again. */
  readonly onTrouble?: (trouble: LogTrouble | null) => void;
  /** Size of one file; default 1 MB. */
  readonly fileBytes?: number;
}

interface Piece {
  readonly path: string;
  readonly first: number;
  bytes: number;
  /** When its last entry was written. */
  until: number;
}

const WRITE_MS = 500;
const RETRY_MS = 60_000;
const DAY = 24 * 60 * 60 * 1000;
const FILE = /^log-([\w.]+)-(\d+)\.jsonl$/u;

const parse = (text: string): LogEntry[] => {
  const out: LogEntry[] = [];
  for (const row of text.split("\n")) {
    if (!row) continue;
    try {
      const entry = JSON.parse(row) as LogEntry;
      if (typeof entry.nr === "number" && typeof entry.at === "string") out.push(entry);
    } catch {
      // The last line of a file may be cut off after a power failure.
    }
  }
  return out;
};

const troubleOf = (error: unknown): LogTrouble => {
  const code = (error as { code?: string }).code ?? "unknown";
  return { problem: code === "ENOSPC" || code === "EDQUOT" ? "full" : "other", code };
};

export function createLogFiles(options: LogFilesOptions): LogFiles {
  const { folder } = options;
  const name = (options.name ?? "1").replace(/[^\w.]/gu, "_");
  const clock = options.clock ?? Date.now;
  const fileBytes = options.fileBytes ?? 1024 * 1024;
  let limits: LogFileLimits = { keepMs: DAY, maxBytes: 50 * 1024 * 1024 };
  let pieces: Piece[] = [];
  /** The file written to; a new one after each start. */
  let current: { readonly piece: Piece; readonly since: number } | null = null;
  let waiting: LogEntry[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = 0;
  let trouble: LogTrouble | null = null;
  let pausedUntil = 0;

  const say = (next: LogTrouble | null) => {
    const changed = trouble?.code !== next?.code;
    trouble = next;
    if (changed) options.onTrouble?.(next);
  };
  const drop = (piece: Piece) => {
    rmSync(piece.path, { force: true });
    pieces = pieces.filter((p) => p !== piece);
    if (current?.piece === piece) current = null;
  };
  const tidy = () => {
    const limit = clock() - limits.keepMs;
    for (const piece of [...pieces]) if (piece.until < limit) drop(piece);
    let bytes = pieces.reduce((sum, p) => sum + p.bytes, 0);
    while (bytes > limits.maxBytes && pieces.length > 1) {
      bytes -= pieces[0]!.bytes;
      drop(pieces[0]!);
    }
  };
  /** Files of processes that no longer run go by their age. */
  const tidyOthers = () => {
    const limit = clock() - limits.keepMs;
    for (const file of readdirSync(folder)) {
      const found = FILE.exec(file);
      if (!found || found[1] === name) continue;
      const path = join(folder, file);
      let stat: Stats;
      try {
        stat = statSync(path);
      } catch {
        continue;
      }
      if (stat.mtimeMs < limit) rmSync(path, { force: true });
    }
  };

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!waiting.length || clock() < pausedUntil) return;
    const batch = waiting;
    try {
      // A file covers at most a quarter of the time to keep, so that old entries really go.
      const age = Math.min(DAY, limits.keepMs / 4);
      if (current && (current.piece.bytes >= fileBytes || clock() - current.since > age))
        current = null;
      if (!current) {
        mkdirSync(folder, { recursive: true, mode: 0o700 });
        const first = batch[0]!.nr;
        const path = join(folder, `log-${name}-${String(first).padStart(12, "0")}.jsonl`);
        const piece: Piece = { path, first, bytes: 0, until: clock() };
        pieces.push(piece);
        current = { piece, since: clock() };
      }
      const text = `${batch.map((e) => JSON.stringify(e)).join("\n")}\n`;
      appendFileSync(current.piece.path, text, { mode: 0o600 });
      current.piece.bytes += Buffer.byteLength(text);
      current.piece.until = clock();
      waiting = [];
      tidy();
      say(null);
    } catch (error) {
      pausedUntil = clock() + RETRY_MS;
      // What was written halfway ends this file; the next try starts a new one.
      if (current?.piece.bytes === 0) pieces = pieces.filter((p) => p !== current!.piece);
      current = null;
      say(troubleOf(error));
    }
  };

  return {
    open(next, max) {
      limits = next;
      current = null;
      pieces = [];
      try {
        mkdirSync(folder, { recursive: true, mode: 0o700 });
        for (const file of readdirSync(folder).sort()) {
          const found = FILE.exec(file);
          if (!found || found[1] !== name) continue;
          const path = join(folder, file);
          const stat = statSync(path);
          pieces.push({ path, first: Number(found[2]), bytes: stat.size, until: stat.mtimeMs });
        }
        tidy();
        tidyOthers();
        const entries: LogEntry[] = [];
        last = pieces.at(-1)?.first ?? 0;
        for (let i = pieces.length - 1; i >= 0 && entries.length < max; i -= 1) {
          const own = parse(readFileSync(pieces[i]!.path, "utf8"));
          last = Math.max(last, own.at(-1)?.nr ?? 0);
          entries.unshift(...own);
        }
        say(null);
        return { last, entries: entries.slice(-max) };
      } catch (error) {
        say(troubleOf(error));
        return { last, entries: [] };
      }
    },
    limit(next) {
      limits = next;
      try {
        flush();
        tidy();
        tidyOthers();
      } catch {
        // Writing tells about the trouble.
      }
    },
    write(entry) {
      last = entry.nr;
      waiting.push(entry);
      // While the disk is in trouble only the newest wait.
      if (waiting.length > 1000) waiting = waiting.slice(-1000);
      if (RANK[entry.level] >= RANK.warn) flush();
      else if (!timer) {
        timer = setTimeout(flush, WRITE_MS);
        timer.unref?.();
      }
    },
    async older(before, fits, max) {
      flush();
      const limit = clock() - limits.keepMs;
      const out: LogEntry[] = [];
      for (const piece of [...pieces].reverse()) {
        if (piece.first >= before) continue;
        let text: string;
        try {
          text = await readFile(piece.path, "utf8");
        } catch {
          continue; // just removed
        }
        for (const entry of parse(text).reverse()) {
          if (entry.nr >= before || Date.parse(entry.at) < limit || !fits(entry)) continue;
          out.push(entry);
          if (out.length >= max) return out;
        }
      }
      return out;
    },
    flush,
    remove() {
      if (timer) clearTimeout(timer);
      timer = null;
      waiting = [];
      current = null;
      pieces = [];
      trouble = null;
      pausedUntil = 0;
      try {
        for (const file of readdirSync(folder))
          if (FILE.test(file)) rmSync(join(folder, file), { force: true });
      } catch (error) {
        if ((error as { code?: string }).code !== "ENOENT") trouble = troubleOf(error);
      }
    },
    get count() {
      return pieces.length ? last - pieces[0]!.first + 1 : 0;
    },
    get bytes() {
      return pieces.reduce((sum, p) => sum + p.bytes, 0);
    },
    get trouble() {
      return trouble;
    },
  };
}
