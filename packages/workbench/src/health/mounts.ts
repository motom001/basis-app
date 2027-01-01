/**
 * System health → mounted folders (#724): what the person mounted into the container, from
 * `/proc/self/mountinfo`. The app does not have to name them.
 */
import { fileReader, type Reader } from "./load.js";

/** Not on a disk, or part of the container itself. */
const NOT_A_DISK = new Set([
  "autofs",
  "binfmt_misc",
  "bpf",
  "cgroup",
  "cgroup2",
  "configfs",
  "debugfs",
  "devpts",
  "devtmpfs",
  "fuse.lxcfs",
  "fusectl",
  "hugetlbfs",
  "mqueue",
  "nsfs",
  "overlay",
  "proc",
  "pstore",
  "ramfs",
  "rootfs",
  "securityfs",
  "squashfs",
  "sysfs",
  "tmpfs",
  "tracefs",
]);
/** Folders of the system: Docker mounts single files there, such as /etc/hosts. */
const SYSTEM = /^\/(?:boot|dev|etc|lib|lib64|proc|run|sbin|bin|sys|usr|var\/run)(?:\/|$)/u;

export interface Mount {
  readonly path: string;
  /** The app cannot write there, so how full it is does not matter to it. */
  readonly readOnly: boolean;
}

/** The mounted folders in the order of their names. */
export function readMounts(text: string | null): Mount[] {
  const found = new Map<string, Mount>();
  for (const line of (text ?? "").split("\n")) {
    const [before, after] = line.split(" - ", 2);
    // Spaces and the like stand as \040 in a path.
    const path = before
      ?.split(" ")[4]
      ?.replace(/\\([0-7]{3})/gu, (_, code: string) => String.fromCharCode(parseInt(code, 8)));
    const type = after?.split(" ")[0];
    if (!path || !type || path === "/" || NOT_A_DISK.has(type) || SYSTEM.test(path)) continue;
    const readOnly = before?.split(" ")[5]?.split(",").includes("ro") === true;
    found.set(path, { path, readOnly });
  }
  return [...found.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export const mountedFolders =
  (read: Reader = fileReader) =>
  () =>
    readMounts(read("/proc/self/mountinfo"));
