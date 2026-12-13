/**
 * Who may write the data folder of a container (#238). Taken from CustosHome (#42 there), which follows Ablago's
 * start (`deploy/image/start-hilfen.sh` in motom001/dms).
 *
 * Started as root, the container looks at the mounted folder instead of asking for PUID/PGID:
 * - a folder of a normal user is used as that user, unchanged;
 * - a folder of root (by user or by group) or a missing one is created and what belongs to root is handed to the
 *   image's own user;
 * - groups of mounted sockets (Docker …) are added, read from the sockets themselves;
 * - root is dropped for good, then a write test shows whether it worked. If not, the error names the folder, the ids
 *   and the `chown` that fixes it. The app never runs as root.
 *
 * Call {@link startAsDataOwner} first thing in the image's start file, before the app is imported:
 *
 *     import { startAsDataOwner } from "@basis-app/server";
 *     startAsDataOwner({ app: "CustosHome", dir: process.env.APP_DATA_DIR ?? "/data" });
 *     await import("./main.ts");
 *
 * The compose file then allows only what this needs: `cap_drop: [ALL]`, `cap_add: [SETUID, SETGID, CHOWN]`,
 * `no-new-privileges`. Not root at start (`docker run --user`, outside a container): only the write test runs.
 */
import {
  chownSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export interface ProcessUser {
  uid: number;
  gid: number;
}

/** The decision for a data folder: run as `user`; `handOver` means the folder belongs to root and goes to `user`. */
export interface DataOwner {
  user: ProcessUser;
  handOver: boolean;
}

/** The user "node" of the official Node images. */
export const NODE_IMAGE_USER: ProcessUser = { uid: 1000, gid: 1000 };

/** Owner of the folder when it is a normal user; the image's user when user or group of the folder is root. */
export function chooseDataOwner(
  owner: ProcessUser,
  imageUser: ProcessUser = NODE_IMAGE_USER,
): DataOwner {
  if (owner.uid !== 0 && owner.gid !== 0)
    return { user: { uid: owner.uid, gid: owner.gid }, handOver: false };
  return { user: imageUser, handOver: true };
}

/** Hands everything of root inside the folder to the user; entries of other users stay as they are. */
export function handOverData(dir: string, user: ProcessUser): number {
  let changed = 0;
  const walk = (path: string) => {
    const s = lstatSync(path);
    if (s.uid === 0) {
      chownSync(path, user.uid, user.gid);
      changed++;
    }
    if (s.isDirectory()) for (const name of readdirSync(path)) walk(join(path, name));
  };
  walk(dir);
  return changed;
}

/** The groups for the user: its own, and the group of each mounted socket that exists (never group root). */
export function socketGroups(gid: number, sockets: readonly (string | undefined)[]): number[] {
  const groups = [gid];
  for (const path of sockets) {
    if (!path || path === "off") continue;
    try {
      const s = statSync(path);
      if (s.isSocket() && s.gid !== 0 && !groups.includes(s.gid)) groups.push(s.gid);
    } catch {
      /* not mounted */
    }
  }
  return groups;
}

/** The error when the folder cannot be written, with what fixes it. */
export function dataNotWritable(
  app: string,
  dir: string,
  user: ProcessUser,
  cause: unknown,
): Error {
  let owner = "missing";
  try {
    const s = statSync(dir);
    owner = `${s.uid}:${s.gid}, mode ${(s.mode & 0o777).toString(8)}`;
  } catch {
    /* missing */
  }
  const reason = cause instanceof Error ? cause.message : String(cause);
  return new Error(
    [
      `${app} cannot write its data folder ${dir} (${reason}).`,
      `${app} runs as ${user.uid}:${user.gid}; the folder is ${owner}.`,
      `Fix it on the host: sudo chown -R ${user.uid}:${user.gid} <the folder you mounted at ${dir}>`,
      "or use a named Docker volume instead of a folder. No chmod 777 needed.",
    ].join("\n"),
  );
}

/** Creates the folder if needed, writes and removes a small file; throws {@link dataNotWritable} otherwise. */
export function checkDataWritable(app: string, dir: string, user: ProcessUser): void {
  const probe = join(dir, `.write-test-${process.pid}`);
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(probe, "");
    rmSync(probe, { force: true });
  } catch (e) {
    throw dataNotWritable(app, dir, user, e);
  }
}

export interface StartAsDataOwnerOptions {
  /** Name of the app in messages. */
  app: string;
  /** The data folder inside the container. */
  dir: string;
  /** The image's own user; default "node" (1000:1000). */
  imageUser?: ProcessUser;
  /** Mounted sockets whose group the user gets, for example `/var/run/docker.sock`; "off" or missing is skipped. */
  sockets?: readonly (string | undefined)[];
  log?: (message: string) => void;
}

/**
 * Picks the user for the data folder, hands a folder of root over, drops root and checks that the folder can be
 * written. Returns the user the process now runs as; throws {@link dataNotWritable} when it cannot write.
 */
export function startAsDataOwner(o: StartAsDataOwnerOptions): ProcessUser {
  const log = o.log ?? ((m: string) => console.log(m));
  if (process.getuid?.() !== 0) {
    const user = { uid: process.getuid?.() ?? -1, gid: process.getgid?.() ?? -1 };
    checkDataWritable(o.app, o.dir, user);
    return user;
  }
  const imageUser = o.imageUser ?? NODE_IMAGE_USER;
  mkdirSync(o.dir, { recursive: true, mode: 0o700 });
  const s = statSync(o.dir);
  const { user, handOver } = chooseDataOwner({ uid: s.uid, gid: s.gid }, imageUser);
  if (handOver) {
    try {
      const n = handOverData(o.dir, user);
      if (n)
        log(
          `Data folder ${o.dir} belonged to root: handed ${n} entries over to ${user.uid}:${user.gid}.`,
        );
    } catch (e) {
      log(`Could not hand ${o.dir} over to ${user.uid}:${user.gid}: ${(e as Error).message}`);
    }
  } else if (user.uid !== imageUser.uid || user.gid !== imageUser.gid) {
    log(`Data folder ${o.dir} belongs to ${user.uid}:${user.gid}: ${o.app} runs as that user.`);
  }
  process.setgroups!(socketGroups(user.gid, o.sockets ?? []));
  process.setgid!(user.gid);
  process.setuid!(user.uid);
  if (process.getuid() === 0 || process.geteuid!() === 0) throw new Error("Could not drop root.");
  checkDataWritable(o.app, o.dir, user);
  return user;
}
