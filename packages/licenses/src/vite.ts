/**
 * Plugin for Vite (and Rollup, Rolldown): writes the notices of everything that goes into the page into
 * a file beside it. A build that shrinks the code drops the comments with the licences, so without the
 * file the page would pass on the work of others without a word.
 */
import { existsSync } from "node:fs";
import { join, sep } from "node:path";
import { incomplete, noticeOf, packageOf, writeNotices, type Notice } from "./notices.ts";

/** Only what is used of the bundler, so the package needs none of them. */
interface Bundle {
  getModuleIds(): Iterable<string>;
  emitFile(file: { type: "asset"; fileName: string; source: string }): unknown;
  warn(message: string): void;
}

export interface NoticesOptions {
  /** Name of the app, for the first line. */
  readonly app: string;
  /** Default `third-party-notices.txt`, served beside the page. */
  readonly file?: string;
  /** What the bundler does not see: fonts, pictures or copied code. */
  readonly more?: readonly Notice[];
}

/** The notices of the packages these modules of a build come from. */
export function noticesOfModules(ids: Iterable<string>): Notice[] {
  const folders = new Set<string>();
  for (const id of ids) {
    // "\0" marks modules a plugin made up, "?" what a plugin was asked for.
    const file = id.replace(/^\0/u, "").replace(/\?.*$/u, "");
    if (!existsSync(file)) continue;
    const folder = packageOf(file);
    if (folder) folders.add(folder);
  }
  return [...folders].flatMap((folder) => {
    const notice = noticeOf(folder);
    if (!notice) return [];
    const others = folder.split(sep).includes("node_modules");
    // A package of the repository itself is our own code; what it contains of others counts.
    return others || existsSync(join(folder, "THIRD-PARTY-NOTICES.txt")) ? [notice] : [];
  });
}

export function licenceNotices(options: NoticesOptions) {
  return {
    name: "basis-app-licence-notices",
    apply: "build" as const,
    generateBundle(this: Bundle) {
      const notices = [...noticesOfModules(this.getModuleIds()), ...(options.more ?? [])];
      for (const { name, version } of incomplete(notices))
        this.warn(`${name} ${version} brings no licence or no licence text; look it up.`);
      this.emitFile({
        type: "asset",
        fileName: options.file ?? "third-party-notices.txt",
        source: writeNotices(notices, options.app),
      });
    },
  };
}
