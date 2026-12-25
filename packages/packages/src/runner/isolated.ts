/**
 * Starts a file as a process of its own with few rights and keeps it running.
 * From Ablago (motom001/dms), path server/src/laeufer/verwaltung-pakete.ts (starteKind).
 *
 * With Node's permission model the process reads only the folders named here and may start worker threads: no writing,
 * no other processes, no keys and data of the app. Its environment holds nothing but `NODE_ENV` and `PATH`.
 */
import { fork, type ChildProcess } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** Pause before a restart (ms): doubles with every crash in a row up to the maximum. */
export const RESTART_MS = 1_000;
export const RESTART_MAX_MS = 60_000;
/** What the process wrote last, kept for the reason of a crash (characters). */
const OUTPUT_MAX = 600;

export interface ProcessExit {
  code: number | null;
  signal: NodeJS.Signals | null;
  /** The last lines on stderr. */
  output: string;
  /** Crashes in a row before this one. */
  restarts: number;
}

export interface IsolatedProcessOptions<In> {
  /** The file to start. As `.mjs` it needs no package.json; as `.js` name that file in `read`. */
  file: URL;
  /** What the process may read. Default: the folder of the file. */
  read?: readonly string[];
  /** May the process open network connections itself? Node restricts this since version 25. Default no. */
  network?: boolean;
  /** Without the permission model, for running from source. Default no. */
  unrestricted?: boolean;
  /** More Node options, e.g. a loader when running from source. */
  execArgv?: readonly string[];
  /** A message of the process. */
  message: (m: In) => void;
  /** The process started, e.g. to lower its priority. */
  started?: (pid: number) => void;
  /** The process ended although nobody stopped it. */
  crashed?: (exit: ProcessExit) => void;
  /** Start again after a crash? Asked when the pause is over. Default yes. */
  restart?: () => boolean;
  /** Something the process wrote. */
  output?: (text: string, stream: "stdout" | "stderr") => void;
}

/** Node options that take all rights but reading `read` and starting workers. */
export function restrictedArgv(
  read: readonly string[],
  { network = false }: { network?: boolean } = {},
  known: ReadonlySet<string> = process.allowedNodeEnvironmentFlags,
): string[] {
  return [
    known.has("--permission") ? "--permission" : "--experimental-permission",
    "--allow-worker",
    ...read.map((folder) => `--allow-fs-read=${folder}`),
    ...(network && known.has("--allow-net") ? ["--allow-net"] : []),
    "--disable-warning=SecurityWarning",
    "--disable-warning=ExperimentalWarning",
  ];
}

/** `Out` goes to the process, `In` comes from it. */
export class IsolatedProcess<Out extends object, In> {
  private child: ChildProcess | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private restarts = 0;

  constructor(private readonly o: IsolatedProcessOptions<In>) {}

  get pid(): number | null {
    return this.child?.pid ?? null;
  }

  /** Starts the process unless it runs. */
  start(): void {
    if (this.child) return;
    this.clearTimer();
    const { o } = this;
    const file = fileURLToPath(o.file);
    const child = fork(file, [], {
      // Node 22 and 24 let worker threads read the working directory too, so it is the folder of the file.
      cwd: dirname(file),
      serialization: "advanced",
      execArgv: [
        ...(o.execArgv ?? []),
        ...(o.unrestricted
          ? []
          : restrictedArgv(o.read ?? [dirname(file)], { network: o.network ?? false })),
      ],
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      env: { NODE_ENV: process.env.NODE_ENV ?? "production", PATH: process.env.PATH ?? "" },
    });
    this.child = child;
    let last = "";
    child.stdout?.on("data", (d: Buffer) => o.output?.(d.toString("utf8"), "stdout"));
    child.stderr?.on("data", (d: Buffer) => {
      const text = d.toString("utf8");
      last = (last + text).slice(-OUTPUT_MAX);
      o.output?.(text, "stderr");
    });
    child.on("message", (m) => {
      if (this.child === child) o.message(m as In);
    });
    let gone = false;
    const ended = (code: number | null, signal: NodeJS.Signals | null) => {
      if (gone || this.child !== child) return;
      gone = true;
      this.child = null;
      const restarts = this.restarts++;
      const pause = Math.min(RESTART_MAX_MS, RESTART_MS * 2 ** Math.min(restarts, 6));
      this.timer = setTimeout(() => {
        this.timer = null;
        if (o.restart?.() ?? true) this.start();
      }, pause);
      this.timer.unref();
      o.crashed?.({ code, signal, output: last.trim(), restarts });
    };
    child.on("exit", ended);
    // Not started at all: there is no "exit" then.
    child.on("error", (e) => {
      last = (last + e.message).slice(-OUTPUT_MAX);
      if (child.pid === undefined) ended(null, null);
    });
    if (child.pid !== undefined) o.started?.(child.pid);
  }

  /** The process works: the next crash counts as the first again. */
  settled(): void {
    this.restarts = 0;
  }

  /** Sends a message; false when there is no process to take it. Throws when the message cannot be copied. */
  send(m: Out): boolean {
    if (!this.child?.connected) return false;
    // An error here means the process is going; its exit tells the rest.
    this.child.send(m, () => {});
    return true;
  }

  /** Ends the process at once; it counts as crashed and starts again. */
  kill(): void {
    this.child?.kill("SIGKILL");
  }

  /** Ends the process for good, until the next `start`. */
  stop(): void {
    this.clearTimer();
    this.restarts = 0;
    const child = this.child;
    this.child = null;
    child?.kill("SIGKILL");
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
