/**
 * Why the common base (the Node.js image on Alpine) holds packages that may only stand beside our code.
 * Settled here once for all apps; an app gives reasons only for what it adds itself.
 */

export interface Reason {
  /** What the package is there for, and why it is fine. */
  readonly reason: string;
  /**
   * The licence it was looked at with. When the package names another one, the reason no longer
   * counts and someone looks again.
   */
  readonly licence: string;
}

const PROGRAM = "A program of its own beside the app; no code of ours contains it.";
const GCC =
  "Node.js needs it. The GCC Runtime Library Exception allows programs under other licences to use it.";

export const BASE_REASONS: Readonly<Record<string, Reason>> = {
  "alpine-baselayout": {
    licence: "GPL-2.0-only",
    reason: `Folders and basic files of Alpine. ${PROGRAM}`,
  },
  "alpine-baselayout-data": {
    licence: "GPL-2.0-only",
    reason: `Basic settings of Alpine, such as users and groups. ${PROGRAM}`,
  },
  "apk-tools": {
    licence: "GPL-2.0-only",
    reason: `The package manager of Alpine, brings security fixes into the image. ${PROGRAM}`,
  },
  busybox: {
    licence: "GPL-2.0-only",
    reason: `Shell and small tools, for the health check and for looking into a container. ${PROGRAM}`,
  },
  "busybox-binsh": {
    licence: "GPL-2.0-only",
    reason: `Makes BusyBox the shell /bin/sh. ${PROGRAM}`,
  },
  "ca-certificates-bundle": {
    licence: "MPL-2.0 AND MIT",
    reason: "Certificates for secure connections, passed on unchanged.",
  },
  libapk: { licence: "GPL-2.0-only", reason: `Part of the package manager of Alpine. ${PROGRAM}` },
  libatomic: { licence: "GPL-2.0-or-later AND LGPL-2.1-or-later", reason: GCC },
  libgcc: { licence: "GPL-2.0-or-later AND LGPL-2.1-or-later", reason: GCC },
  "libstdc++": { licence: "GPL-2.0-or-later AND LGPL-2.1-or-later", reason: GCC },
  "musl-utils": {
    licence: "MIT AND BSD-2-Clause AND GPL-2.0-or-later",
    reason: `Small tools of the C library, needed by Alpine. ${PROGRAM}`,
  },
  scanelf: {
    licence: "GPL-2.0-only",
    reason: `Reads program files, needed by musl-utils. ${PROGRAM}`,
  },
  ssl_client: {
    licence: "GPL-2.0-only",
    reason: `Lets the wget of BusyBox open secure addresses. ${PROGRAM}`,
  },
};
