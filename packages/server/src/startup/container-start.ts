/**
 * The container's start that never just stops (#388). `startAsDataOwner` says what is wrong with
 * the data folder; this shows it at the app's own address, so the person who opens the browser
 * first learns there what to do, not from the log.
 *
 *     import { startContainer } from "@basis-app/server";
 *     await startContainer({ app: "DomusVox", dir: "/data", port: 8080 });
 *     await import("./main.js");
 *
 * - All fine: it returns at once, without opening the port; the app opens it as before.
 * - The data folder cannot be written (or the disk is full): the port answers with the start page,
 *   which names the folder, the ids and the `chown` that fixes it, links the help page and checks
 *   again every few seconds. Once the folder can be written, the port is freed and it returns,
 *   so the app starts without a restart of the container.
 * - Root cannot be dropped (no SETUID/SETGID): the page says which lines the compose file needs.
 *   It never returns, the app is never loaded, so nothing of the app runs as root; only this page
 *   answers. A new start of the container with the capabilities ends it.
 *
 * Nothing here needs more than Node.js, so an image can copy these files without npm packages.
 */
import { listenEarly } from "./early.js";
import {
  NODE_IMAGE_USER,
  type ProcessUser,
  type StartAsDataOwnerOptions,
  checkDataWritable,
  dropRoot,
  startAsDataOwner,
} from "./data-owner.js";
import { type StartProblem, startProblemOf } from "./problems.js";
import { Startup } from "./startup.js";
import type { Locale } from "./texts.js";

export interface StartContainerOptions extends StartAsDataOwnerOptions {
  /** The port the app listens on; the start page answers there while there is a problem. */
  port: number;
  host?: string;
  /** Seconds between two checks of the folder (and reloads of the page); default 10. */
  recheckSeconds?: number;
  /** Help page per language, see `StartupOptions.helpUrl`. */
  helpUrl?: Partial<Record<Locale, string>> | null;
  /** The app's version on the page's status. */
  version?: string | null;
  /** Where problems go besides the page; default `console.error`. */
  logError?: (message: string) => void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Takes over the data folder like {@link startAsDataOwner}, and when that fails keeps the process
 * alive with a start page that explains the problem. Resolves with the user the process runs as,
 * once the app may start.
 */
export async function startContainer(o: StartContainerOptions): Promise<ProcessUser> {
  const logError = o.logError ?? ((m: string) => console.error(m));
  let problem: StartProblem;
  try {
    return startAsDataOwner(o);
  } catch (e) {
    problem = startProblemOf(e) ?? (e as StartProblem);
  }
  logError(`✗ ${problem.message}`);
  // Never go on as root, whatever went wrong: switch to the image's user if still root.
  let user: ProcessUser = { uid: process.getuid?.() ?? -1, gid: process.getgid?.() ?? -1 };
  if (user.uid === 0) {
    try {
      dropRoot(o.app, o.imageUser ?? NODE_IMAGE_USER);
      user = o.imageUser ?? NODE_IMAGE_USER;
    } catch (e) {
      const before = problem.code;
      problem = e as StartProblem;
      if (problem.code !== before) logError(`✗ ${problem.message}`);
    }
  }
  const recheck = o.recheckSeconds ?? 10;
  const startup = new Startup({
    appName: o.app,
    version: o.version ?? null,
    steps: [{ key: "data" }],
    failedReloadSeconds: recheck,
    ...(o.helpUrl !== undefined ? { helpUrl: o.helpUrl } : {}),
  });
  startup.fail(problem);
  const early = await listenEarly(startup, { port: o.port, ...(o.host ? { host: o.host } : {}) });
  logError(`  The page at port ${early.port} explains it and how to fix it.`);
  if (problem.code === "cannot-leave-root") await new Promise(() => {});
  for (;;) {
    await sleep(recheck * 1000);
    try {
      checkDataWritable(o.app, o.dir, user);
    } catch (e) {
      const now = startProblemOf(e);
      if (now && now.code !== startup.problem?.code) {
        startup.retry();
        startup.fail(now);
      }
      continue;
    }
    (o.log ?? console.log)(`✓ ${o.dir} can be written now; ${o.app} starts.`);
    await early.close(1000);
    return user;
  }
}
