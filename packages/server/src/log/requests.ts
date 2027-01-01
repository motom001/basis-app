import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { LogEntry, LogInput, Store } from "../store/types.js";
import type { AuditLog } from "./audit.js";
import { hideSecretsInText, looksLikeKey } from "./hide.js";

/**
 * The request log (#338): how much of a tool call is kept besides the bare line of who called what. The line stays
 * in the chained log of who did what (#27); the steps, the raw input, the raw requests to the device (#411) and the
 * raw answer are details beside it, kept
 * only as long and as much as the admin chose, on the disk or only in memory (so that a busy home spares its SSD).
 * A debug mode keeps everything for a while and then falls back by itself. Values under names such as password,
 * token, secret or key are masked before anything is kept.
 */

/** What the request log keeps. */
export interface RequestLogSettings {
  /** A line for every read that went through; changes, refusals and failures always get one. */
  readonly reads: boolean;
  /** The calls to the connection (method, host, status, size), and the run. */
  readonly steps: boolean;
  /** The arguments as the caller sent them. */
  readonly input: boolean;
  /** The requests of the package to its device raw (#411): address, headers, bodies, answers; needs `steps`. */
  readonly requests: boolean;
  /** The answer as the tool gave it. */
  readonly answer: boolean;
  /** `memory`: lost on restart, nothing written to the disk. `disk`: in the store. */
  readonly storage: "memory" | "disk";
  /** Details older than this go away. */
  readonly keepHours: number;
  /** All details together at most this big; the oldest go first. */
  readonly maxMB: number;
  /** An input or an answer longer than this is cut. */
  readonly entryKB: number;
  /** Details only for these callers (account id or connection/key id); empty: all. */
  readonly callers: readonly string[];
  /** Details only for tools of these packages (first part of the rights name); empty: all. */
  readonly packages: readonly string[];
  /** Until then everything is kept for everyone (epoch ms), whatever the rest says. */
  readonly debugUntil: number | null;
}

export const REQUEST_LOG_DEFAULTS: RequestLogSettings = {
  reads: true,
  steps: true,
  input: false,
  requests: false,
  answer: false,
  storage: "disk",
  keepHours: 7 * 24,
  maxMB: 50,
  entryKB: 64,
  callers: [],
  packages: [],
  debugUntil: null,
};

export const REQUEST_LOG_LIMITS = {
  keepHours: [1, 90 * 24],
  maxMB: [1, 1024],
  entryKB: [1, 1024],
  /** The debug mode lasts at most this long. */
  debugMinutes: [1, 24 * 60],
} as const;

/** What is kept of one call besides its line. */
export interface RequestDetails {
  readonly steps?: readonly unknown[];
  readonly input?: unknown;
  readonly answer?: unknown;
  /** Parts that were longer than allowed and are cut. */
  readonly cut?: readonly ("input" | "answer")[];
}

/** Where the details are kept; `sqliteStore` brings one for the disk, {@link memoryRequestDetails} the memory. */
export interface RequestDetailsRepo {
  put(seq: number, at: number, details: RequestDetails): Promise<void>;
  get(seqs: readonly number[]): Promise<Map<number, RequestDetails>>;
  /** Removes details older than `before`, then the oldest beyond `maxBytes`; returns how many went. */
  trim(before: number, maxBytes: number): Promise<number>;
  /** Removes all; returns how many. */
  clear(): Promise<number>;
  /** Replaces every kept detail that `change` changes, leaving nothing of the old one behind; returns how many. */
  rewrite?(change: (details: RequestDetails) => RequestDetails): Promise<number>;
  usage(): Promise<{ count: number; bytes: number }>;
}

const SETTING = "log.requests";
const TICK = "log.requests.tick";
const MASKED = "log.requests.masked";
/** Raise it when more names count as secrets: what is kept already is then masked anew. */
const MASK_VERSION = 1;
const HOUR = 60 * 60 * 1000;

/** Names whose values never get kept. */
const SECRET_NAME =
  /pass(word|phrase)?|secret|token|api[-_]?key|^key$|private|authori[sz]ation|cookie|credential|session|^pin$|otp|psk|passwd|^pwd$|^dsk$|tlvs?$|(?:network|encryption|security|access|auth|shared|wpa|wep)[-_ ]?keys?/iu;
/** `s2_legacy_key`, `keys`: masked where the value looks like a real key; `translation_key` stays readable. */
const KEY_NAME = /(?<!public[-_ ]?)keys?$/iu;
export const MASK = "•••";

/** In a pair such as `{ key: "color", label: "Color", value: "blue" }` these say what `value` is. */
const PAIR_NAMES = ["key", "name", "label"] as const;
/** The name of a field: short, and not a long run of letters and digits as a real key is. */
const isFieldName = (x: unknown): x is string =>
  typeof x === "string" &&
  /^[\p{L}\p{N}_][\p{L}\p{N} _.:/-]{0,63}$/u.test(x) &&
  !/^(?=.*\d)(?=.*\p{L})[\p{L}\p{N}_-]{20,}$/u.test(x);
/** `value` beside this name is masked: the name itself says that it is a secret. */
const hidesValue = (name: unknown) => typeof name === "string" && SECRET_NAME.test(name);

/**
 * Copies a value with every value under a secret-looking name masked; deep, but not endless. `key` alone is mostly
 * the name of a field: it is masked only when it looks like a real key. In a pair with `value` it decides about the
 * value. This is the safety net; a package leaves its secrets out of its answers itself.
 */
export function maskSecrets(value: unknown, depth = 0, keys = false): unknown {
  // `keys`: below a name such as `keys`.
  if (keys && typeof value === "string" && looksLikeKey(value)) return MASK;
  if (value === null || typeof value !== "object") return value;
  // Deeper than anything a tool sends: better nothing than a secret.
  if (depth > 60) return MASK;
  if (Array.isArray(value)) return value.map((v) => maskSecrets(v, depth + 1, keys));
  const o = value as Record<string, unknown>;
  const hidden = "value" in o && PAIR_NAMES.some((n) => hidesValue(o[n]));
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => {
      if (v === null || v === undefined || v === "") return [k, v];
      if (k === "value" && hidden) return [k, MASK];
      if (k === "key" && (typeof v !== "string" || isFieldName(v)))
        return [k, maskSecrets(v, depth + 1, keys)];
      return [k, SECRET_NAME.test(k) ? MASK : maskSecrets(v, depth + 1, keys || KEY_NAME.test(k))];
    }),
  );
}

/** The same rule for pairs in a JSON text that was cut and cannot be parsed any more. */
function maskPairText(text: string): string {
  return text.replace(/\{(?:[^{}"]|"(?:[^"\\]|\\.)*"?)*/gsu, (part) => {
    const names = [...part.matchAll(/"(?:key|name|label)"\s*:\s*"((?:[^"\\]|\\.)*)"/gsu)];
    if (!names.some((m) => hidesValue(m[1]))) return part;
    return part.replace(
      /("value"\s*:\s*)(?:"(?:[^"\\]|\\.)*"?|[^\s,"{}[\]]+)/gsu,
      (_all, before: string) => `${before}"${MASK}"`,
    );
  });
}

/** A kept part as it is handed out: details from an earlier version follow today's rule as well. */
const handedOut = (value: unknown): unknown =>
  typeof value === "string" ? maskText(value) : maskTexts(maskSecrets(value));

/** A text with the secrets in it masked, as the log keeps it. */
export const maskText = (text: string) => hideSecretsInText(maskPairText(text));

/** The texts inside a value: the answer of a tool is mostly `{ text }` with `name: value` lines. */
function maskTexts(value: unknown): unknown {
  if (typeof value === "string") return maskText(value);
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(maskTexts);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskTexts(v)]));
}

/** Details by today's rule. */
const remasked = (d: RequestDetails): RequestDetails => ({
  ...d,
  ...(d.steps ? { steps: d.steps.map((s) => keptStep(s, true, Infinity)) } : {}),
  ...(d.input !== undefined ? { input: handedOut(d.input) } : {}),
  ...(d.answer !== undefined ? { answer: handedOut(d.answer) } : {}),
});

/** A value as it is kept: masked, and as text when it is longer than `maxBytes` (then cut). */
function kept(value: unknown, maxBytes: number): { value: unknown; cut: boolean } {
  const masked = handedOut(value);
  const text = typeof masked === "string" ? masked : (JSON.stringify(masked) ?? "null");
  if (Buffer.byteLength(text) <= maxBytes) return { value: masked, cut: false };
  // Cut on a character, not in the middle of one.
  let end = Math.min(text.length, maxBytes);
  while (end > 0 && Buffer.byteLength(text.slice(0, end)) > maxBytes) end--;
  return { value: `${text.slice(0, end)}…`, cut: true };
}

/** A query value or header under a secret-looking name, masked. */
function maskUrl(url: unknown): string {
  const x = String(url ?? "");
  const q = x.indexOf("?");
  if (q < 0) return x;
  const hash = x.indexOf("#", q);
  const end = hash < 0 ? x.length : hash;
  const query = x
    .slice(q + 1, end)
    .split("&")
    .map((pair) => {
      const at = pair.indexOf("=");
      if (at <= 0 || at === pair.length - 1) return pair;
      return SECRET_NAME.test(pair.slice(0, at)) ? `${pair.slice(0, at)}=${MASK}` : pair;
    })
    .join("&");
  return `${x.slice(0, q + 1)}${query}${x.slice(end)}`;
}

function maskHeaders(h: unknown): Record<string, string> {
  if (!h || typeof h !== "object") return {};
  return Object.fromEntries(
    Object.entries(h as Record<string, unknown>).map(([k, v]) => {
      const value = String(v ?? "");
      if (!SECRET_NAME.test(k)) return [k, value];
      // `Bearer •••` keeps the scheme, which tells how the package signed in.
      const scheme = /^authori[sz]ation$/i.test(k) ? /^(\w+)\s/.exec(value)?.[1] : undefined;
      return [k, scheme ? `${scheme} ${MASK}` : MASK];
    }),
  );
}

/** A raw body as it is kept: its text masked once more (JSON by names) and cut to `maxBytes`. */
function maskBody(b: unknown, maxBytes: number): unknown {
  if (!b || typeof b !== "object") return undefined;
  const body = b as {
    bytes?: unknown;
    text?: unknown;
    cut?: unknown;
    binary?: unknown;
    stream?: unknown;
  };
  const bytes = typeof body.bytes === "number" ? body.bytes : 0;
  if (typeof body.text !== "string")
    return {
      bytes,
      ...(body.binary ? { binary: true } : {}),
      ...(body.stream ? { stream: true } : {}),
    };
  let text = body.text;
  try {
    text = JSON.stringify(maskSecrets(JSON.parse(text)), null, 2);
  } catch {
    // Not whole JSON: the runner masked its pairs.
    text = maskText(text);
  }
  const k = kept(text, maxBytes);
  return { bytes, text: k.value as string, ...(k.cut || body.cut ? { cut: true } : {}) };
}

/** A step as it is kept: a net step keeps its raw requests only when `raw`, masked once more and cut (#411). */
function keptStep(step: unknown, raw: boolean, maxBytes: number): unknown {
  if (!step || typeof step !== "object" || !("raw" in step)) return step;
  const { raw: list, ...line } = step as { raw?: unknown };
  if (!raw || !Array.isArray(list)) return line;
  return {
    ...line,
    raw: list.map((x: Record<string, unknown>) => {
      const req = (x?.request ?? {}) as Record<string, unknown>;
      const ans = x?.answer as Record<string, unknown> | undefined;
      const reqBody = maskBody(req.body, maxBytes);
      const ansBody = ans ? maskBody(ans.body, maxBytes) : undefined;
      return {
        at: x?.at,
        ms: x?.ms,
        request: {
          method: req.method,
          url: maskUrl(req.url),
          headers: maskHeaders(req.headers),
          ...(reqBody ? { body: reqBody } : {}),
        },
        ...(ans
          ? {
              answer: {
                status: ans.status,
                headers: maskHeaders(ans.headers),
                ...(ansBody ? { body: ansBody } : {}),
              },
            }
          : {}),
        ...(typeof x?.error === "string" ? { error: x.error } : {}),
      };
    }),
  };
}

/** Details in memory: gone with the process, nothing on the disk. */
export function memoryRequestDetails(): RequestDetailsRepo {
  const rows = new Map<number, { at: number; size: number; details: RequestDetails }>();
  let bytes = 0;
  const drop = (seq: number) => {
    const row = rows.get(seq);
    if (!row) return;
    bytes -= row.size;
    rows.delete(seq);
  };
  return {
    async put(seq, at, details) {
      drop(seq);
      const size = Buffer.byteLength(JSON.stringify(details));
      rows.set(seq, { at, size, details });
      bytes += size;
    },
    async get(seqs) {
      const found = new Map<number, RequestDetails>();
      for (const seq of seqs) {
        const row = rows.get(seq);
        if (row) found.set(seq, row.details);
      }
      return found;
    },
    async trim(before, maxBytes) {
      let removed = 0;
      // A Map keeps the order of adding, so the oldest come first.
      for (const [seq, row] of rows) {
        if (row.at >= before && bytes <= maxBytes) break;
        drop(seq);
        removed++;
      }
      return removed;
    },
    async clear() {
      const n = rows.size;
      rows.clear();
      bytes = 0;
      return n;
    },
    async usage() {
      return { count: rows.size, bytes };
    },
  };
}

const inRange = (n: unknown, [min, max]: readonly [number, number]) =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
const names = (x: unknown) =>
  Array.isArray(x) &&
  x.length <= 200 &&
  x.every((s) => typeof s === "string" && s.length > 0 && s.length <= 200);

/** A call as the request log takes it. */
export interface RequestCall {
  /** The line for the log of who did what (`tool.call`). */
  readonly line: Omit<LogInput, "at">;
  /** `read` lines may be left out; `write` lines never. */
  readonly kind: "read" | "write";
  readonly steps?: readonly unknown[];
  readonly input?: unknown;
  readonly answer?: unknown;
}

export interface RequestLogOptions {
  /** Details on the disk; default: those of the store. Without any, `disk` keeps them in memory as well. */
  readonly disk?: RequestDetailsRepo;
}

export class RequestLog {
  private readonly memory = memoryRequestDetails();
  private timer: ReturnType<typeof setInterval> | undefined;
  private cached: RequestLogSettings | undefined;
  /** What was kept in memory before this is gone: the start of this process, or the change to memory. */
  private memorySince: number;

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly options: RequestLogOptions = {},
  ) {
    this.memorySince = clock();
  }

  async settings(): Promise<RequestLogSettings> {
    if (!this.cached) {
      const stored = await this.store.settings.get<Partial<RequestLogSettings>>(SETTING);
      this.cached = { ...REQUEST_LOG_DEFAULTS, ...stored };
    }
    return this.cached;
  }

  /** The debug mode is on now. */
  async debugging(): Promise<boolean> {
    const s = await this.settings();
    return s.debugUntil !== null && s.debugUntil > this.clock();
  }

  private get disk(): RequestDetailsRepo | undefined {
    return this.options.disk ?? this.store.requests;
  }

  private repo(s: RequestLogSettings): RequestDetailsRepo {
    return (s.storage === "disk" && this.disk) || this.memory;
  }

  /**
   * Changes the settings (admins). Keeping more than before (a raw part, reads, the debug mode, a longer time) needs a
   * fresh sign-in. Switching to memory removes the details from the disk; the change is logged.
   */
  async save(actor: Actor, patch: Partial<RequestLogSettings>): Promise<RequestLogSettings> {
    if (!isAdmin(actor)) throw new Forbidden();
    const before = await this.settings();
    const next = { ...before, ...patch };
    const L = REQUEST_LOG_LIMITS;
    const ok =
      typeof next.reads === "boolean" &&
      typeof next.steps === "boolean" &&
      typeof next.input === "boolean" &&
      typeof next.requests === "boolean" &&
      typeof next.answer === "boolean" &&
      (next.storage === "memory" || next.storage === "disk") &&
      inRange(next.keepHours, L.keepHours) &&
      inRange(next.maxMB, L.maxMB) &&
      inRange(next.entryKB, L.entryKB) &&
      names(next.callers) &&
      names(next.packages) &&
      (next.debugUntil === null ||
        (typeof next.debugUntil === "number" &&
          next.debugUntil <= this.clock() + L.debugMinutes[1] * 60_000));
    if (!ok) throw new Refused("invalid", "request log");
    const more =
      (next.reads && !before.reads) ||
      (next.steps && !before.steps) ||
      (next.input && !before.input) ||
      (next.requests && !before.requests) ||
      (next.answer && !before.answer) ||
      next.keepHours > before.keepHours ||
      (next.debugUntil !== null &&
        next.debugUntil > this.clock() &&
        next.debugUntil !== before.debugUntil);
    if (more) requireFresh(actor);
    if (before.storage === "disk" && next.storage === "memory") {
      await this.disk?.clear();
      this.memorySince = this.clock();
    }
    if (before.storage === "memory" && next.storage === "disk") await this.memory.clear();
    await this.store.settings.set(SETTING, next);
    this.cached = next;
    const changed = Object.fromEntries(
      Object.keys(next)
        .filter(
          (k) =>
            JSON.stringify(next[k as keyof RequestLogSettings]) !==
            JSON.stringify(before[k as keyof RequestLogSettings]),
        )
        .map((k) => [k, next[k as keyof RequestLogSettings]]),
    );
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "log.requests",
      target: null,
      result: "ok",
      details: changed,
    });
    await this.run();
    return next;
  }

  /** Removes every kept detail now (admins); logged with how many. */
  async empty(actor: Actor): Promise<number> {
    if (!isAdmin(actor)) throw new Forbidden();
    const removed = (await this.memory.clear()) + ((await this.disk?.clear()) ?? 0);
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "log.requests.empty",
      target: null,
      result: "ok",
      details: { removed },
    });
    return removed;
  }

  /** How many details are kept and how big they are. */
  async usage(): Promise<{ count: number; bytes: number }> {
    return this.repo(await this.settings()).usage();
  }

  /**
   * Logs a call as the settings say: the line (a read may be left out), then the details beside it. Returns the
   * line, or null when it was left out.
   */
  async record(call: RequestCall): Promise<LogEntry | null> {
    const s = await this.settings();
    const debug = s.debugUntil !== null && s.debugUntil > this.clock();
    const plain = call.line.result === "ok" && call.kind === "read";
    if (plain && !s.reads && !debug) return null;
    const entry = await this.log.record(call.line);
    const tool = call.line.target ?? "";
    const caller = [call.line.actor, call.line.viaId].filter((x): x is string => !!x);
    const chosen =
      debug ||
      ((s.callers.length === 0 || caller.some((c) => s.callers.includes(c))) &&
        (s.packages.length === 0 || s.packages.includes(tool.split(".")[0] ?? "")));
    if (!chosen) return entry;
    const max = s.entryKB * 1024;
    const cut: ("input" | "answer")[] = [];
    const part = (name: "input" | "answer", on: boolean, value: unknown) => {
      if (!(on || debug) || value === undefined) return {};
      const k = kept(value, max);
      if (k.cut) cut.push(name);
      return { [name]: k.value };
    };
    // The raw requests ride on the steps (#411); without their box they are dropped here, before anything is kept.
    const raw = debug || (s.steps && s.requests);
    const steps = call.steps?.map((step) => keptStep(step, raw, max));
    const details: RequestDetails = {
      ...((s.steps || debug) && steps?.length ? { steps } : {}),
      ...part("input", s.input, call.input),
      ...part("answer", s.answer, call.answer),
    };
    if (cut.length) Object.assign(details, { cut });
    if (Object.keys(details).length > 0) await this.repo(s).put(entry.seq, entry.at, details);
    return entry;
  }

  /** The kept details of these lines. */
  async details(seqs: readonly number[]): Promise<Map<number, RequestDetails>> {
    if (seqs.length === 0) return new Map();
    const found = await this.repo(await this.settings()).get(seqs);
    return new Map([...found].map(([seq, d]): [number, RequestDetails] => [seq, remasked(d)]));
  }

  /**
   * Takes secrets out of the details an earlier version kept, by today's rule: they are written anew, not only hidden
   * when shown. Once per version of the rule; {@link start} calls it. Returns how many details changed.
   */
  async clean(): Promise<number> {
    if ((await this.store.settings.get<number>(MASKED)) === MASK_VERSION) return 0;
    const changed = (await this.disk?.rewrite?.(remasked)) ?? 0;
    await this.store.settings.set(MASKED, MASK_VERSION);
    return changed;
  }

  /** Why a line has no details any more; null when they may never have been kept. */
  private goneBy(s: RequestLogSettings, at: number): "restart" | "age" | null {
    if (!(s.steps || s.input || s.answer)) return null;
    if (at < this.clock() - s.keepHours * HOUR) return "age";
    return this.repo(s) === this.memory && at < this.memorySince ? "restart" : null;
  }

  /**
   * Lines of the log with their details put into `details.steps`, `details.raw`. A line whose details are gone says
   * why in `details.gone`: `restart` (they were only in memory) or `age` (older than they are kept).
   */
  async join<L extends { seq: number; at?: number | string; details: Record<string, unknown> }>(
    lines: readonly L[],
  ): Promise<L[]> {
    const found = await this.details(lines.map((l) => l.seq));
    const s = await this.settings();
    return lines.map((l) => {
      const d = found.get(l.seq);
      if (!d) {
        const gone = l.at === undefined ? null : this.goneBy(s, new Date(l.at).getTime());
        return gone ? { ...l, details: { ...l.details, gone } } : l;
      }
      return {
        ...l,
        details: {
          ...l.details,
          ...(d.steps ? { steps: d.steps } : {}),
          ...(d.input !== undefined || d.answer !== undefined
            ? {
                raw: {
                  ...(d.input !== undefined ? { input: d.input } : {}),
                  ...(d.answer !== undefined ? { answer: d.answer } : {}),
                  ...(d.cut ? { cut: d.cut } : {}),
                },
              }
            : {}),
        },
      };
    });
  }

  /** Removes what is older or more than allowed; ends a debug mode that ran out. Returns how many details went. */
  async run(): Promise<number> {
    const s = await this.settings();
    if (s.debugUntil !== null && s.debugUntil <= this.clock()) {
      this.cached = { ...s, debugUntil: null };
      await this.store.settings.set(SETTING, this.cached);
    }
    return this.repo(s).trim(this.clock() - s.keepHours * HOUR, s.maxMB * 1024 * 1024);
  }

  /** Runs every `intervalMs` (default 5 minutes); with several processes on one store only one trims. */
  start(intervalMs = 5 * 60 * 1000): void {
    if (this.timer) return;
    void this.clean().catch(() => {});
    this.timer = setInterval(() => {
      void (async () => {
        // The memory is this process's own; the disk is trimmed by one of them.
        if (
          (await this.settings()).storage === "memory" ||
          (await this.store.short.claim(TICK, "run", Math.max(intervalMs - 1000, 1000)))
        )
          await this.run();
      })().catch(() => {});
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
