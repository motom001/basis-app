/**
 * Sends the log to a log server in the standard Syslog (RFC 5424), which NAS systems, routers and log servers
 * understand: over UDP (RFC 5426), TCP (RFC 6587, each message with its length in front) or TLS (RFC 5425, the
 * certificate is checked).
 *
 * Sending never holds the app up: entries wait in a queue, at most 1000; when the log server is out of reach the
 * connection is tried again after 1 s, 2 s … up to a minute, and the oldest waiting entries are given up.
 */
import { createSocket } from "node:dgram";
import { lookup } from "node:dns/promises";
import { connect as connectTcp, isIP, type Socket } from "node:net";
import { hostname } from "node:os";
import { connect as connectTls } from "node:tls";
import { entryText, type Level, type LogEntry } from "./log.js";
import type { LogProblem, LogServerTarget, LogTrouble } from "./settings.js";

const SEVERITY: Readonly<Record<Level, number>> = {
  trace: 7,
  debug: 7,
  info: 6,
  warn: 4,
  error: 3,
  fatal: 2,
};
/** "local0": programs that are not part of the system. */
const FACILITY = 16;
const WAITING_MAX = 1000;
const CONNECT_MS = 10_000;
const RETRY_MAX_MS = 60_000;
/** What fits into one message; a datagram must not be split on its way. */
const MAX_BYTES = { udp: 1200, tcp: 8192, tls: 8192 } as const;

const field = (text: string, max: number) =>
  text.replace(/[^\u0021-\u007e]/gu, "_").slice(0, max) || "-";

/** One entry as a Syslog message, on one line. */
export function syslogMessage(
  entry: LogEntry,
  from: { readonly app: string; readonly host: string; readonly pid: number },
): string {
  const text = entryText(entry).replace(/\n {2}\| /gu, " | ");
  return `<${String(FACILITY * 8 + SEVERITY[entry.level])}>1 ${entry.at} ${field(from.host, 255)} ${field(
    from.app,
    48,
  )} ${String(from.pid)} ${field(entry.module, 32)} - ${text}`;
}

const cut = (text: string, max: number): Buffer => {
  const bytes = Buffer.from(text, "utf8");
  if (bytes.length <= max) return bytes;
  let end = max;
  // Not in the middle of a character.
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) end -= 1;
  return bytes.subarray(0, end);
};

/** An open way to the log server. */
interface Line {
  /** False: wait for `onDrain`. */
  send(message: Buffer): boolean;
  /** Waits until what was sent has left, at most a second. */
  close(): Promise<void>;
}
interface LineEvents {
  onDrain(): void;
  /** The line is gone; `error` when it broke. */
  onEnd(error?: unknown): void;
}

async function openUdp(target: LogServerTarget, on: LineEvents): Promise<Line> {
  const { address, family } = await lookup(target.host);
  const socket = createSocket(family === 6 ? "udp6" : "udp4");
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject);
    socket.connect(target.port, address, () => {
      socket.off("error", reject);
      resolve();
    });
  });
  let open = true;
  let going = 0;
  const end = (error?: unknown) => {
    if (!open) return;
    open = false;
    socket.close();
    on.onEnd(error);
  };
  // The other machine may say that nobody listens there.
  socket.on("error", end);
  socket.unref();
  return {
    send(message) {
      going += 1;
      socket.send(message, (error) => {
        going -= 1;
        if (error) end(error);
      });
      return true;
    },
    async close() {
      for (let i = 0; i < 20 && going > 0; i += 1) await new Promise((r) => setTimeout(r, 50));
      if (open) {
        open = false;
        socket.close();
      }
    },
  };
}

function openStream(target: LogServerTarget, on: LineEvents): Promise<Line> {
  const { host, port } = target;
  const tls = target.way === "tls";
  return new Promise((resolve, reject) => {
    const socket: Socket = tls
      ? connectTls({ host, port, ...(isIP(host) ? {} : { servername: host }) })
      : connectTcp({ host, port });
    let ready = false;
    let broken: unknown;
    socket.setTimeout(CONNECT_MS, () => {
      socket.destroy(Object.assign(new Error("No answer in time"), { code: "ETIMEDOUT" }));
    });
    socket.on("error", (error) => {
      broken = error;
    });
    socket.on("close", () => {
      if (ready) on.onEnd(broken);
      else reject((broken as Error | undefined) ?? new Error("The connection was closed"));
    });
    socket.on("drain", on.onDrain);
    socket.once(tls ? "secureConnect" : "connect", () => {
      ready = true;
      socket.setTimeout(0);
      socket.setKeepAlive(true, 60_000);
      socket.unref();
      // What the other side says does not matter, but has to be read to see it leave.
      socket.resume();
      resolve({
        send: (message) =>
          socket.write(Buffer.concat([Buffer.from(`${String(message.length)} `), message])),
        close: () =>
          new Promise<void>((done) => {
            const late = setTimeout(() => {
              socket.destroy();
            }, 1000);
            socket.once("close", () => {
              clearTimeout(late);
              done();
            });
            if (socket.destroyed) {
              clearTimeout(late);
              done();
            } else socket.end();
          }),
      });
    });
  });
}

const openLine = (target: LogServerTarget, on: LineEvents) =>
  target.way === "udp" ? openUdp(target, on) : openStream(target, on);

const PROBLEMS: Readonly<Record<string, LogProblem>> = {
  ECONNREFUSED: "refused",
  ENOTFOUND: "not-found",
  EAI_AGAIN: "not-found",
  ETIMEDOUT: "timeout",
  EHOSTUNREACH: "timeout",
  ENETUNREACH: "timeout",
};
export function logServerTrouble(error: unknown): LogTrouble {
  const code = String((error as { code?: unknown } | undefined)?.code ?? "unknown");
  return {
    problem: PROBLEMS[code] ?? (/CERT|SELF_SIGNED|ISSUER/u.test(code) ? "certificate" : "other"),
    code,
  };
}

/** Where entries go besides the memory, the disk and the container log. */
export interface LogSender {
  /** Where to send from now on; `null` = nowhere. */
  target(server: LogServerTarget | null): void;
  send(entry: LogEntry): void;
  /** Sends one entry to this log server, apart from the queue; fails with the error of the connection. */
  test(server: LogServerTarget, entry: LogEntry): Promise<void>;
  /** Sends what waits, when the log server is there, and ends the connection. */
  close(): Promise<void>;
  readonly trouble: LogTrouble | null;
  /** Entries given up since the start. */
  readonly unsent: number;
}

export interface SyslogOptions {
  /** Name of the app in each message. */
  readonly app?: string;
  /** Name of this machine; default the one of the system. */
  readonly host?: string;
  /** Called when the log server is out of reach, and with `null` when it is there again. */
  readonly onTrouble?: (trouble: LogTrouble | null) => void;
}

const same = (a: LogServerTarget | null, b: LogServerTarget | null) =>
  a?.host === b?.host && a?.port === b?.port && a?.way === b?.way;

export function createSyslogSender(options: SyslogOptions = {}): LogSender {
  const from = { app: options.app ?? "app", host: options.host ?? hostname(), pid: process.pid };
  const message = (entry: LogEntry, way: LogServerTarget["way"]) =>
    cut(syslogMessage(entry, from), MAX_BYTES[way]);
  let target: LogServerTarget | null = null;
  let waiting: Buffer[] = [];
  let line: Line | null = null;
  let opening = false;
  let full = false;
  let wait = 1000;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let trouble: LogTrouble | null = null;
  let unsent = 0;
  /** Counts up with every new target, so that late events of an old line do nothing. */
  let round = 0;

  const say = (next: LogTrouble | null) => {
    const changed = (trouble === null) !== (next === null);
    trouble = next;
    if (changed) options.onTrouble?.(next);
  };
  const later = () => {
    if (retry) return;
    retry = setTimeout(() => {
      retry = null;
      pump();
    }, wait);
    retry.unref?.();
    wait = Math.min(wait * 2, RETRY_MAX_MS);
  };

  const open = async (to: LogServerTarget) => {
    const mine = round;
    opening = true;
    try {
      const fresh = await openLine(to, {
        onDrain() {
          if (mine !== round) return;
          full = false;
          pump();
        },
        onEnd(error) {
          if (mine !== round) return;
          line = null;
          full = false;
          // A stream may end because nothing was said for long; opening it again shows whether it works.
          if (error && to.way === "udp") {
            later();
            say(logServerTrouble(error));
          } else if (waiting.length) later();
        },
      });
      if (mine !== round) {
        void fresh.close();
        return;
      }
      line = fresh;
      opening = false;
      const works = () => {
        if (line !== fresh) return;
        wait = 1000;
        say(null);
      };
      // Over UDP a refusal comes only after sending.
      if (to.way === "udp") setTimeout(works, 2000).unref?.();
      else works();
      pump();
    } catch (error) {
      if (mine !== round) return;
      opening = false;
      later();
      say(logServerTrouble(error));
    }
  };

  function pump() {
    if (!target || !waiting.length || opening || retry) return;
    if (!line) {
      void open(target);
      return;
    }
    while (waiting.length && line && !full) full = !line.send(waiting.shift()!);
  }

  return {
    target(server) {
      if (same(server, target)) return;
      round += 1;
      if (line) void line.close();
      if (retry) clearTimeout(retry);
      retry = null;
      line = null;
      opening = false;
      full = false;
      wait = 1000;
      trouble = null;
      waiting = [];
      target = server;
    },
    send(entry) {
      if (!target) return;
      waiting.push(message(entry, target.way));
      if (waiting.length > WAITING_MAX) {
        waiting.shift();
        unsent += 1;
      }
      pump();
    },
    async test(server, entry) {
      let broken: unknown;
      const own = await openLine(server, {
        onDrain() {},
        onEnd(error) {
          broken = error;
        },
      });
      own.send(message(entry, server.way));
      // Over UDP a refusal comes only after sending, if at all.
      if (server.way === "udp") await new Promise((r) => setTimeout(r, 300));
      await own.close();
      if (broken) throw broken;
    },
    async close() {
      round += 1;
      if (retry) clearTimeout(retry);
      const open = line;
      line = null;
      target = null;
      if (!open) return;
      for (const m of waiting) open.send(m);
      waiting = [];
      await open.close();
    },
    get trouble() {
      return trouble;
    },
    get unsent() {
      return unsent;
    },
  };
}
